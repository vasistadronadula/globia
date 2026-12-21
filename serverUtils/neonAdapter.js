import pg from 'pg';
import {
  ObjectId,
  isValidObjectId,
  toPlainJson,
  cloneValue,
  getExactPath,
  setPath,
  unsetPath,
  matchesFilter,
  normalizeSortSpec,
  compareDocs,
  applyProjection,
  applyUpdate,
  runPipeline,
} from './neonEval.js';

const { Pool } = pg;

// ---------------------------------------------------------------------------
// Connection Pool Management (Neon Lakebase Postgres)
// ---------------------------------------------------------------------------
// Use DATABASE_URL (pooled `-pooler` endpoint) for app traffic, and
// DATABASE_URL_UNPOOLED (direct endpoint) for DDL/migrations when available.
function getAppConnectionString(explicitUri) {
  return explicitUri || process.env.DATABASE_URL || process.env.DATABASE_URL_UNPOOLED || '';
}

function getDirectConnectionString(explicitUri) {
  return process.env.DATABASE_URL_UNPOOLED || explicitUri || process.env.DATABASE_URL || '';
}

let pool = null;
let connectedUri = null;
let schemaReady = false;
let schemaPromise = null;
const ensuredTables = new Set();

function makePool(connectionString) {
  const isLocal = /localhost|127\.0\.0\.1/.test(connectionString);
  return new Pool({
    connectionString,
    max: Number(process.env.PG_POOL_MAX || 10),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
    ssl: isLocal ? false : { rejectUnauthorized: true },
  });
}

function normalizePgError(err, tableName) {
  if (err && err.code === '23505') {
    const wrapped = new Error(`E11000 duplicate key error collection: ${tableName} ${err.detail || err.message}`);
    wrapped.code = 11000;
    wrapped.pgCode = '23505';
    wrapped.detail = err.detail;
    wrapped.constraint = err.constraint;
    const m = err.detail && err.detail.match(/Key \(([^)]+)\)=\(([^)]*)\)/);
    if (m) {
      wrapped.keyPattern = { [m[1].replace(/["']/g, '')]: 1 };
      wrapped.keyValue = { [m[1].replace(/["']/g, '')]: m[2] };
    }
    return wrapped;
  }
  return err;
}

// ---------------------------------------------------------------------------
// Built-in LRU / TTL Query Cache (replaces recachegoose)
// ---------------------------------------------------------------------------
const MAX_CACHE_ENTRIES = 5000;
const queryCache = new Map(); // key -> { value, expiresAt }

function cacheGet(key) {
  const entry = queryCache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    queryCache.delete(key);
    return undefined;
  }
  queryCache.delete(key);
  queryCache.set(key, entry);
  return cloneValue(entry.value);
}

function cacheSet(key, value, ttlSeconds) {
  const ttl = Number(ttlSeconds);
  if (!Number.isFinite(ttl) || ttl <= 0) return;
  queryCache.delete(key);
  queryCache.set(key, { value: cloneValue(value), expiresAt: Date.now() + ttl * 1000 });
  if (queryCache.size > MAX_CACHE_ENTRIES) {
    queryCache.delete(queryCache.keys().next().value);
  }
}

export function cachegoose(_mongooseInstance, _opts) {
  return cachegoose;
}
cachegoose._cache = {
  _cache: {
    _engine: {
      client: {
        get size() {
          return queryCache.size;
        },
        keys: () => Array.from(queryCache.keys()),
      },
    },
  },
};
cachegoose.clearCache = function clearCache(key, cb) {
  try {
    if (key) queryCache.delete(String(key));
    else queryCache.clear();
    if (typeof cb === 'function') cb(null);
  } catch (err) {
    if (typeof cb === 'function') cb(err);
  }
};

// ---------------------------------------------------------------------------
// Schema Definition & Field Metadata
// ---------------------------------------------------------------------------
const SchemaTypes = {
  ObjectId,
  Mixed: function Mixed() {},
  Map,
  Array,
  String,
  Number,
  Boolean,
  Date,
};

function pluralizeCollection(modelName) {
  const lower = String(modelName).toLowerCase();
  if (lower.endsWith('s')) return lower;
  if (lower.endsWith('y') && !/[aeiou]y$/.test(lower)) return lower.slice(0, -1) + 'ies';
  return lower + 's';
}

function isFieldDescriptor(spec) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return false;
  if (spec instanceof Schema) return false;
  return Object.prototype.hasOwnProperty.call(spec, 'type');
}

function getTypeName(typeDef) {
  if (typeDef === ObjectId) return 'ObjectId';
  if (typeDef === SchemaTypes.Mixed) return 'Mixed';
  if (typeDef === Date) return 'Date';
  if (typeDef === Boolean) return 'Boolean';
  if (typeDef === Number) return 'Number';
  if (typeDef === String) return 'String';
  if (typeDef === Map) return 'Map';
  if (typeDef === Array || Array.isArray(typeDef)) return 'Array';
  if (typeDef instanceof Schema) return 'Schema';
  if (typeDef === Object) return 'Object';
  return 'Mixed';
}

function parseSchemaFields(def, prefix = '', out = { paths: {}, datePaths: [], mapPaths: [], selectFalsePaths: [], uniqueFields: [], defaults: [], validators: [], enums: {} }) {
  if (!def || typeof def !== 'object') return out;
  for (const [key, raw] of Object.entries(def)) {
    const fullPath = prefix ? `${prefix}.${key}` : key;
    if (raw instanceof Schema) {
      parseSchemaFields(raw.definition, fullPath, out);
      continue;
    }
    if (Array.isArray(raw)) {
      const el = raw[0];
      const info = {
        path: fullPath,
        instance: 'Array',
        options: { type: raw },
        default: [],
        elementType: el instanceof Schema ? 'Schema' : isFieldDescriptor(el) ? getTypeName(el.type) : getTypeName(el),
      };
      out.paths[fullPath] = info;
      out.defaults.push({ path: fullPath, value: () => [] });
      continue;
    }
    if (isFieldDescriptor(raw)) {
      const typeVal = raw.type;
      if (typeVal instanceof Schema) {
        if (Object.prototype.hasOwnProperty.call(raw, 'default')) {
          out.defaults.push({ path: fullPath, value: raw.default });
        }
        parseSchemaFields(typeVal.definition, fullPath, out);
        continue;
      }
      const instance = Array.isArray(typeVal) ? 'Array' : getTypeName(typeVal);
      const enumValues = Array.isArray(raw.enum) ? raw.enum : (raw.enum && Array.isArray(raw.enum.values) ? raw.enum.values : undefined);
      const info = { path: fullPath, instance, options: raw, enumValues };
      out.paths[fullPath] = info;
      if (enumValues) out.enums[fullPath] = enumValues;
      if (instance === 'Date') out.datePaths.push(fullPath);
      if (instance === 'Map') out.mapPaths.push(fullPath);
      if (raw.select === false) out.selectFalsePaths.push(fullPath);
      if (raw.unique === true) {
        out.uniqueFields.push({ fields: { [fullPath]: 1 }, options: { unique: true, sparse: Boolean(raw.sparse) } });
      }
      if (Object.prototype.hasOwnProperty.call(raw, 'default')) {
        out.defaults.push({ path: fullPath, value: raw.default });
      }
      if (raw.validate || raw.enum || raw.min !== undefined || raw.max !== undefined) {
        out.validators.push({ path: fullPath, options: raw, enumValues });
      }
      continue;
    }
    if (raw && typeof raw === 'object' && raw !== Object && raw !== Date && raw !== String && raw !== Number && raw !== Boolean && raw !== Map && raw !== Array) {
      parseSchemaFields(raw, fullPath, out);
      continue;
    }
    const instance = getTypeName(raw);
    out.paths[fullPath] = { path: fullPath, instance, options: { type: raw } };
    if (instance === 'Date') out.datePaths.push(fullPath);
    if (instance === 'Map') out.mapPaths.push(fullPath);
  }
  return out;
}

export class Schema {
  constructor(definition = {}, options = {}) {
    this.definition = definition;
    this.options = options;
    this.indexes = [];
    this.ttlIndexes = [];
    this.methods = {};
    this.statics = {};
    this.virtuals = {};
    this.preHooks = { save: [] };
    this.postHooks = { save: [] };
    this.meta = parseSchemaFields(definition);
    if (options.timestamps) {
      const createdKey = typeof options.timestamps === 'object' && options.timestamps.createdAt ? options.timestamps.createdAt : 'createdAt';
      const updatedKey = typeof options.timestamps === 'object' && options.timestamps.updatedAt ? options.timestamps.updatedAt : 'updatedAt';
      this.meta.datePaths.push(createdKey, updatedKey);
    }
    for (const uf of this.meta.uniqueFields) {
      this.indexes.push(uf);
    }
  }

  index(fields, options = {}) {
    this.indexes.push({ fields, options });
    if (typeof options.expireAfterSeconds === 'number') {
      const field = Object.keys(fields)[0];
      this.ttlIndexes.push({ field, expireAfterSeconds: options.expireAfterSeconds });
    }
    return this;
  }

  pre(hook, fn) {
    if (!this.preHooks[hook]) this.preHooks[hook] = [];
    this.preHooks[hook].push(fn);
    return this;
  }

  post(hook, fn) {
    if (!this.postHooks[hook]) this.postHooks[hook] = [];
    this.postHooks[hook].push(fn);
    return this;
  }

  virtual(name) {
    const v = { name, getFn: null, setFn: null };
    this.virtuals[name] = v;
    const api = {
      get(fn) {
        v.getFn = fn;
        return api;
      },
      set(fn) {
        v.setFn = fn;
        return api;
      },
    };
    return api;
  }

  path(name) {
    return this.meta.paths[name] || null;
  }
}
Schema.Types = SchemaTypes;

// ---------------------------------------------------------------------------
// Document Hydration, Defaults, Coercion, & Validation
// ---------------------------------------------------------------------------
function coerceValue(instance, val, forLean) {
  if (val === undefined || val === null) return val;
  if (instance === 'Date') {
    if (val instanceof Date) return val;
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? val : d;
  }
  if (instance === 'ObjectId') {
    if (val instanceof ObjectId) return val;
    return ObjectId.isValid(val) ? new ObjectId(val) : val;
  }
  if (instance === 'Map') {
    if (forLean) {
      if (val instanceof Map) return Object.fromEntries(val.entries());
      return typeof val === 'object' ? { ...val } : {};
    }
    if (val instanceof Map) return val;
    if (typeof val === 'object') return new Map(Object.entries(val));
    return new Map();
  }
  return val;
}

function applyDefaultsAndCoerce(schema, rawInput, { isNew = false, forLean = false } = {}) {
  const data = cloneValue(rawInput || {});
  if (isNew) {
    for (const { path, value } of schema.meta.defaults) {
      if (getExactPath(data, path) === undefined) {
        const def = typeof value === 'function' ? value.call(data) : cloneValue(value);
        if (def !== undefined) setPath(data, path, def);
      }
    }
    if (schema.options.timestamps) {
      const now = new Date();
      const createdKey = typeof schema.options.timestamps === 'object' && schema.options.timestamps.createdAt ? schema.options.timestamps.createdAt : 'createdAt';
      const updatedKey = typeof schema.options.timestamps === 'object' && schema.options.timestamps.updatedAt ? schema.options.timestamps.updatedAt : 'updatedAt';
      if (data[createdKey] === undefined) data[createdKey] = now;
      if (data[updatedKey] === undefined) data[updatedKey] = now;
    }
  }
  for (const [path, info] of Object.entries(schema.meta.paths)) {
    const val = getExactPath(data, path);
    if (val !== undefined) {
      const coerced = coerceValue(info.instance, val, forLean);
      if (coerced !== val) setPath(data, path, coerced);
    }
  }
  for (const datePath of schema.meta.datePaths) {
    const val = getExactPath(data, datePath);
    if (val !== undefined && val !== null && !(val instanceof Date)) {
      const d = new Date(val);
      if (!Number.isNaN(d.getTime())) setPath(data, datePath, d);
    }
  }
  if (data._id !== undefined && ObjectId.isValid(data._id)) {
    data._id = new ObjectId(data._id);
  }
  return data;
}

function hydrateRow(ModelClass, row, { lean = false, projection = null } = {}) {
  if (!row) return null;
  const schema = ModelClass.schema;
  const raw = cloneValue(row.data || {});
  raw._id = new ObjectId(row.id);

  // Coerce Dates and Maps/ObjectIds according to schema
  for (const datePath of schema.meta.datePaths) {
    const v = getExactPath(raw, datePath);
    if (typeof v === 'string' || typeof v === 'number') {
      const d = new Date(v);
      if (!Number.isNaN(d.getTime())) setPath(raw, datePath, d);
    }
  }
  for (const mapPath of schema.meta.mapPaths) {
    const v = getExactPath(raw, mapPath);
    if (v !== undefined) {
      setPath(raw, mapPath, coerceValue('Map', v, lean));
    } else if (!lean) {
      setPath(raw, mapPath, new Map());
    }
  }
  // Apply projection + select:false rules
  const projected = applyProjection(raw, projection, schema.meta.selectFalsePaths);
  if (lean) {
    return projected;
  }
  return ModelClass._wrapDocument(projected, false);
}

function serializeDocForDb(data) {
  const plain = toPlainJson(data) || {};
  const id = plain._id ? String(plain._id).toLowerCase() : new ObjectId()._hex;
  delete plain._id;
  return { id, json: plain };
}

function makeValidationError(path, message) {
  const err = new Error(`Validation failed: ${path}: ${message}`);
  err.name = 'ValidationError';
  err.errors = { [path]: { message, path } };
  return err;
}

function validateDoc(schema, doc) {
  for (const { path, options, enumValues } of schema.meta.validators) {
    const val = getExactPath(doc, path);
    if (val === undefined || val === null) continue;
    if (enumValues && !enumValues.includes(val)) {
      throw makeValidationError(path, `"${val}" is not a valid enum value`);
    }
    if (options.min !== undefined && typeof val === 'number' && val < options.min) {
      throw makeValidationError(path, `value ${val} is less than minimum allowed value (${options.min})`);
    }
    if (options.max !== undefined && typeof val === 'number' && val > options.max) {
      throw makeValidationError(path, `value ${val} is greater than maximum allowed value (${options.max})`);
    }
    if (options.validate && typeof options.validate.validator === 'function') {
      const ok = options.validate.validator.call(doc, val);
      if (!ok) {
        const msg = typeof options.validate.message === 'function'
          ? options.validate.message({ value: val, path })
          : (options.validate.message || 'invalid value');
        throw makeValidationError(path, msg);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// SQL Helper Generation (Index-aware Postgres JSONB expressions & WHERE pushdown)
// ---------------------------------------------------------------------------
const SAFE_IDENT_RE = /^[a-z0-9_]+$/;
function quoteIdent(name) {
  if (!SAFE_IDENT_RE.test(name)) {
    return '"' + String(name).replace(/"/g, '""') + '"';
  }
  return `"${name}"`;
}

function jsonbTextExpr(path) {
  const parts = String(path).split('.');
  if (parts.length === 1) {
    return `(data->>'${parts[0].replace(/'/g, "''")}')`;
  }
  const pgPath = parts.map((p) => p.replace(/'/g, "''")).join(',');
  return `(data#>>'{${pgPath}}')`;
}

function jsonbValExpr(path) {
  const parts = String(path).split('.');
  if (parts.length === 1) {
    return `(data->'${parts[0].replace(/'/g, "''")}')`;
  }
  const pgPath = parts.map((p) => p.replace(/'/g, "''")).join(',');
  return `(data#>'{${pgPath}}')`;
}

function buildSqlIndexStatement(tableName, idx, idxNum) {
  const fields = Object.entries(idx.fields || {});
  if (!fields.length) return null;
  const opts = idx.options || {};
  const unique = opts.unique ? 'UNIQUE ' : '';
  const ci = opts.collation && typeof opts.collation.strength === 'number' && opts.collation.strength <= 2;
  const safeName = `${tableName}_${opts.name || 'idx_' + idxNum}`.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 60);

  // Use GIN index for single array-typed field lookups (e.g. friends, sentReq, receivedReq, cosmetics.owned)
  if (!unique && fields.length === 1 && !opts.partialFilterExpression) {
    const [p] = fields[0];
    if (['friends', 'sentReq', 'receivedReq', 'cosmetics.owned', 'players.accountId', 'rounds.playerGuesses.accountId'].includes(p)) {
      return `CREATE INDEX IF NOT EXISTS ${quoteIdent(safeName)} ON ${quoteIdent(tableName)} USING GIN (${jsonbValExpr(p)})`;
    }
  }

  const exprs = fields.map(([field, dir]) => {
    if (field === '_id') return `id ${dir === -1 ? 'DESC' : 'ASC'}`;
    const order = dir === -1 ? 'DESC' : 'ASC';
    const text = jsonbTextExpr(field);
    if (ci) return `LOWER(${text}) ${order}`;
    return `${text} ${order}`;
  });

  const whereParts = [];
  if (opts.sparse && fields.length === 1) {
    whereParts.push(`${jsonbTextExpr(fields[0][0])} IS NOT NULL`);
  }
  if (opts.partialFilterExpression && typeof opts.partialFilterExpression === 'object') {
    for (const [k, cond] of Object.entries(opts.partialFilterExpression)) {
      if (cond && typeof cond === 'object' && cond.$exists === true) {
        whereParts.push(`${jsonbValExpr(k)} IS NOT NULL`);
      } else if (cond && typeof cond === 'object' && cond.$type === 'number') {
        whereParts.push(`jsonb_typeof(${jsonbValExpr(k)}) = 'number'`);
      } else if (cond && typeof cond === 'object' && typeof cond.$gt === 'string') {
        whereParts.push(`${jsonbTextExpr(k)} > '${cond.$gt.replace(/'/g, "''")}'`);
      }
    }
  }
  const whereSql = whereParts.length ? ` WHERE ${whereParts.join(' AND ')}` : '';
  return `CREATE ${unique}INDEX IF NOT EXISTS ${quoteIdent(safeName)} ON ${quoteIdent(tableName)} (${exprs.join(', ')})${whereSql}`;
}

function buildSqlWhere(filter, collation, schema) {
  const params = [];
  const clauses = [];
  let fullyPushed = true;
  const ci = collation && typeof collation.strength === 'number' && collation.strength <= 2;

  const isArrayAncestor = (path) => {
    const parts = path.split('.');
    for (let i = 1; i <= parts.length; i++) {
      const prefix = parts.slice(0, i).join('.');
      if (schema?.meta?.paths?.[prefix]?.instance === 'Array') return true;
    }
    return false;
  };

  const pushParam = (val) => {
    params.push(val);
    return `$${params.length}`;
  };

  function compileFilter(obj) {
    if (!obj || typeof obj !== 'object') return [];
    const out = [];
    for (const [key, val] of Object.entries(obj)) {
      if (key === '$and' && Array.isArray(val)) {
        const subClauses = val.flatMap((s) => compileFilter(s));
        if (subClauses.length) out.push(`(${subClauses.join(' AND ')})`);
        continue;
      }
      if (key === '$or' || key === '$nor' || key === '$expr') {
        fullyPushed = false;
        continue;
      }
      if (key === '_id') {
        if (ObjectId.isValid(val) || typeof val === 'string') {
          out.push(`id = ${pushParam(String(val).toLowerCase())}`);
        } else if (val && typeof val === 'object' && Array.isArray(val.$in)) {
          const ids = val.$in.filter((x) => x != null).map((x) => String(x).toLowerCase());
          if (ids.length === 0) out.push('FALSE');
          else out.push(`id = ANY(${pushParam(ids)}::text[])`);
        } else if (val && typeof val === 'object' && Array.isArray(val.$nin)) {
          const ids = val.$nin.filter((x) => x != null).map((x) => String(x).toLowerCase());
          if (ids.length) out.push(`NOT (id = ANY(${pushParam(ids)}::text[]))`);
        } else if (val && typeof val === 'object' && val.$ne !== undefined && (ObjectId.isValid(val.$ne) || typeof val.$ne === 'string')) {
          out.push(`id <> ${pushParam(String(val.$ne).toLowerCase())}`);
        } else {
          fullyPushed = false;
        }
        continue;
      }
      if (isArrayAncestor(key)) {
        // Array fields (e.g. players.accountId) are filtered safely in JS
        // after optional JSONB containment hint so semantics match Mongo 100%.
        fullyPushed = false;
        continue;
      }
      const txt = jsonbTextExpr(key);
      const raw = jsonbValExpr(key);
      const isDateField = schema?.meta?.datePaths?.includes(key);

      if (val === null) {
        out.push(`(${raw} IS NULL OR jsonb_typeof(${raw}) = 'null')`);
      } else if (typeof val === 'string' || val instanceof ObjectId) {
        const s = String(val);
        if (ci) out.push(`LOWER(${txt}) = LOWER(${pushParam(s)})`);
        else out.push(`${txt} = ${pushParam(s)}`);
      } else if (typeof val === 'number' && Number.isFinite(val)) {
        out.push(`wg_jsonb_num(${raw}) = ${pushParam(val)}`);
      } else if (typeof val === 'boolean') {
        out.push(`${txt} = ${pushParam(val ? 'true' : 'false')}`);
      } else if (val instanceof Date) {
        out.push(`${txt} = ${pushParam(val.toISOString())}`);
      } else if (val instanceof RegExp) {
        out.push(`${txt} ${val.ignoreCase ? '~*' : '~'} ${pushParam(val.source)}`);
      } else if (val && typeof val === 'object' && !Array.isArray(val)) {
        for (const [op, arg] of Object.entries(val)) {
          if (op === '$options') continue;
          if (op === '$eq') {
            if (arg === null) out.push(`(${raw} IS NULL OR jsonb_typeof(${raw}) = 'null')`);
            else if (typeof arg === 'boolean') out.push(`${txt} = ${pushParam(arg ? 'true' : 'false')}`);
            else if (typeof arg === 'number') out.push(`wg_jsonb_num(${raw}) = ${pushParam(arg)}`);
            else if (arg instanceof Date) out.push(`${txt} = ${pushParam(arg.toISOString())}`);
            else if (ci) out.push(`LOWER(${txt}) = LOWER(${pushParam(String(arg))})`);
            else out.push(`${txt} = ${pushParam(String(arg))}`);
          } else if (op === '$ne') {
            if (arg === null) out.push(`(${raw} IS NOT NULL AND jsonb_typeof(${raw}) <> 'null')`);
            else if (typeof arg === 'boolean') out.push(`COALESCE(${txt}, '') <> ${pushParam(arg ? 'true' : 'false')}`);
            else if (typeof arg === 'number') out.push(`(wg_jsonb_num(${raw}) IS NULL OR wg_jsonb_num(${raw}) <> ${pushParam(arg)})`);
            else if (arg instanceof Date) out.push(`(${txt} IS NULL OR ${txt} <> ${pushParam(arg.toISOString())})`);
            else out.push(`(${txt} IS NULL OR ${txt} <> ${pushParam(String(arg))})`);
          } else if (op === '$in' && Array.isArray(arg)) {
            if (arg.length === 0) out.push('FALSE');
            else if (arg.every((x) => typeof x === 'string' || x instanceof ObjectId)) {
              const vals = arg.map(String);
              if (ci) out.push(`LOWER(${txt}) = ANY(${pushParam(vals.map((v) => v.toLowerCase()))}::text[])`);
              else out.push(`${txt} = ANY(${pushParam(vals)}::text[])`);
            } else {
              fullyPushed = false;
            }
          } else if (op === '$exists') {
            out.push(arg ? `${raw} IS NOT NULL` : `${raw} IS NULL`);
          } else if (['$gt', '$gte', '$lt', '$lte'].includes(op)) {
            const sqlOp = op === '$gt' ? '>' : op === '$gte' ? '>=' : op === '$lt' ? '<' : '<=';
            if (typeof arg === 'number' && Number.isFinite(arg) && !isDateField) {
              out.push(`wg_jsonb_num(${raw}) ${sqlOp} ${pushParam(arg)}`);
            } else if (arg instanceof Date) {
              out.push(`${txt} ${sqlOp} ${pushParam(arg.toISOString())}`);
            } else if (typeof arg === 'string') {
              out.push(`${txt} ${sqlOp} ${pushParam(arg)}`);
            } else {
              fullyPushed = false;
            }
          } else if (op === '$regex') {
            const pattern = arg instanceof RegExp ? arg.source : String(arg);
            const insensitive = (arg instanceof RegExp && arg.ignoreCase) || String(val.$options || '').includes('i');
            out.push(`${txt} ${insensitive ? '~*' : '~'} ${pushParam(pattern)}`);
          } else {
            fullyPushed = false;
          }
        }
      } else {
        fullyPushed = false;
      }
    }
    return out;
  }

  clauses.push(...compileFilter(filter));
  const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return { whereSql, params, fullyPushed };
}

function buildSqlOrderBy(sortSpec, collation, schema) {
  const entries = normalizeSortSpec(sortSpec);
  if (!entries.length) return { sql: '', pushed: true };
  const ci = collation && typeof collation.strength === 'number' && collation.strength <= 2;
  const parts = [];
  for (const [field, dir] of entries) {
    if (field === '_id') {
      parts.push(`id ${dir === -1 ? 'DESC' : 'ASC'}`);
      continue;
    }
    const info = schema?.meta?.paths?.[field];
    if (info?.instance === 'Array') return { sql: '', pushed: false };
    const direction = dir === -1 ? 'DESC' : 'ASC';
    const nulls = dir === -1 ? 'NULLS LAST' : 'NULLS FIRST';
    if (info?.instance === 'Number') {
      parts.push(`wg_jsonb_num(${jsonbValExpr(field)}) ${direction} ${nulls}`);
    } else if (info?.instance === 'Date' || schema?.meta?.datePaths?.includes(field)) {
      parts.push(`${jsonbTextExpr(field)} ${direction} ${nulls}`);
    } else if (ci) {
      parts.push(`LOWER(${jsonbTextExpr(field)}) ${direction} ${nulls}`);
    } else {
      parts.push(`${jsonbTextExpr(field)} ${direction} ${nulls}`);
    }
  }
  return { sql: `ORDER BY ${parts.join(', ')}`, pushed: true };
}

// ---------------------------------------------------------------------------
// Schema Bootstrap (Tables + IMMUTABLE helper + Indexes)
// ---------------------------------------------------------------------------
async function runDdl(client, tableName, schema) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${quoteIdent(tableName)} (
      id TEXT PRIMARY KEY,
      data JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  for (let i = 0; i < schema.indexes.length; i++) {
    const stmt = buildSqlIndexStatement(tableName, schema.indexes[i], i);
    if (!stmt) continue;
    try {
      await client.query(stmt);
    } catch (err) {
      // Non-fatal warning for duplicate or incompatible index name across runs
      if (err.code !== '42P07' && err.code !== '42710') {
        console.warn(`[neon] index warning on ${tableName}:`, err.message);
      }
    }
  }
  ensuredTables.add(tableName);
}

async function ensureHelpers(client) {
  await client.query(`
    CREATE OR REPLACE FUNCTION wg_jsonb_num(val jsonb) RETURNS double precision AS $$
    BEGIN
      IF val IS NULL OR jsonb_typeof(val) <> 'number' THEN
        RETURN NULL;
      END IF;
      RETURN (val #>> '{}')::double precision;
    END;
    $$ LANGUAGE plpgsql IMMUTABLE;
  `);
}

function getPool() {
  if (!pool) {
    const uri = getAppConnectionString();
    if (!uri) {
      throw new Error('DATABASE_URL is not configured. Set DATABASE_URL in .env to connect to Neon Postgres.');
    }
    pool = makePool(uri);
    connectedUri = uri;
  }
  return pool;
}

export async function ensureSchema(explicitUri) {
  if (schemaPromise) return schemaPromise;
  schemaPromise = (async () => {
    const directUri = getDirectConnectionString(explicitUri);
    const appUri = getAppConnectionString(explicitUri);
    if (!directUri && !appUri) return;

    let ddlPool = null;
    const useSeparateDirect = directUri && directUri !== appUri;
    try {
      ddlPool = useSeparateDirect ? makePool(directUri) : getPool();
      const client = await ddlPool.connect();
      try {
        await ensureHelpers(client);
        for (const ModelClass of Object.values(models)) {
          await runDdl(client, ModelClass.collection.name, ModelClass.schema);
        }
        schemaReady = true;
      } finally {
        client.release();
      }
    } finally {
      if (useSeparateDirect && ddlPool) {
        await ddlPool.end().catch(() => {});
      }
      schemaPromise = null;
    }
  })();
  return schemaPromise;
}

async function ensureTable(tableName, schema) {
  if (ensuredTables.has(tableName)) return;
  const p = getPool();
  const client = await p.connect();
  try {
    await ensureHelpers(client);
    await runDdl(client, tableName, schema);
  } finally {
    client.release();
  }
}

// ---------------------------------------------------------------------------
// Query & Aggregate Builders (Mongoose-compatible Thenables)
// ---------------------------------------------------------------------------
class NeonQuery {
  constructor(ModelClass, op, filter = {}, projection = null, options = {}) {
    this._model = ModelClass;
    this._op = op;
    this._filter = filter || {};
    this._projection = projection || options.projection || null;
    this._update = options.update;
    this._options = { ...options };
    this._sort = options.sort || null;
    this._skip = options.skip || 0;
    this._limit = options.limit || null;
    this._lean = Boolean(options.lean);
    this._collation = options.collation || null;
    this._distinctField = options.distinctField || null;
    this._cacheOpts = null;
  }

  select(sel) {
    this._projection = sel;
    return this;
  }

  sort(s) {
    this._sort = s;
    return this;
  }

  skip(n) {
    this._skip = Number(n) || 0;
    return this;
  }

  limit(n) {
    this._limit = Number(n);
    return this;
  }

  lean(val = true) {
    this._lean = val !== false;
    return this;
  }

  collation(c) {
    this._collation = c;
    return this;
  }

  hint(_h) {
    return this;
  }

  maxTimeMS(ms) {
    this._options.maxTimeMS = ms;
    return this;
  }

  option(opts) {
    Object.assign(this._options, opts);
    return this;
  }

  allowDiskUse(_val) {
    return this;
  }

  populate(_spec) {
    return this;
  }

  cache(ttlSeconds = 60, customKey = null) {
    const key = customKey || `${this._model.collection.name}:${this._op}:${JSON.stringify(toPlainJson(this._filter))}:${JSON.stringify(this._sort)}:${this._skip}:${this._limit}:${JSON.stringify(this._projection)}`;
    this._cacheOpts = { ttlSeconds, key };
    return this;
  }

  async exec() {
    if (this._cacheOpts) {
      const hit = cacheGet(this._cacheOpts.key);
      if (hit !== undefined) {
        if (this._op === 'find' && Array.isArray(hit) && !this._lean) {
          return hit.map((r) => hydrateRow(this._model, { id: String(r._id), data: r }, { lean: false, projection: this._projection }));
        }
        if ((this._op === 'findOne' || this._op === 'findById') && hit && !this._lean) {
          return hydrateRow(this._model, { id: String(hit._id), data: hit }, { lean: false, projection: this._projection });
        }
        return hit;
      }
    }

    const result = await this._run();

    if (this._cacheOpts) {
      const storable = (Array.isArray(result)
        ? result.map((x) => (x && x._isNeonDoc ? x.toObject({ flattenMaps: true }) : x))
        : (result && result._isNeonDoc ? result.toObject({ flattenMaps: true }) : result));
      cacheSet(this._cacheOpts.key, storable, this._cacheOpts.ttlSeconds);
    }
    return result;
  }

  async _run() {
    const table = this._model.collection.name;
    const schema = this._model.schema;
    await ensureTable(table, schema);
    const p = getPool();

    if (this._op === 'find' || this._op === 'findOne' || this._op === 'findById' || this._op === 'exists') {
      const { whereSql, params, fullyPushed } = buildSqlWhere(this._filter, this._collation, schema);
      const { sql: orderSql, pushed: sortPushed } = buildSqlOrderBy(this._sort, this._collation, schema);

      let sql = `SELECT id, data FROM ${quoteIdent(table)} ${whereSql}`;
      const queryParams = [...params];
      const canLimitInSql = fullyPushed && (sortPushed || !this._sort);
      if (canLimitInSql && orderSql) sql += ` ${orderSql}`;
      if (canLimitInSql) {
        if (this._op === 'findOne' || this._op === 'findById' || this._op === 'exists') {
          sql += ' LIMIT 1';
        } else {
          if (this._limit != null && this._limit > 0) {
            queryParams.push(this._limit);
            sql += ` LIMIT $${queryParams.length}`;
          }
          if (this._skip > 0) {
            queryParams.push(this._skip);
            sql += ` OFFSET $${queryParams.length}`;
          }
        }
      }

      const { rows } = await p.query(sql, queryParams);
      let docs = rows.map((row) => ({ id: row.id, doc: hydrateRow(this._model, row, { lean: true, projection: null }) }));

      if (!fullyPushed) {
        docs = docs.filter(({ doc }) => matchesFilter(doc, this._filter, { collation: this._collation }));
      }
      if (!canLimitInSql && this._sort) {
        docs.sort((a, b) => compareDocs(a.doc, b.doc, this._sort, this._collation));
      }

      if (this._op === 'exists') {
        return docs.length ? { _id: new ObjectId(docs[0].id) } : null;
      }
      if (this._op === 'findOne' || this._op === 'findById') {
        if (!docs.length) return null;
        return hydrateRow(this._model, { id: docs[0].id, data: docs[0].doc }, { lean: this._lean, projection: this._projection });
      }
      if (!canLimitInSql) {
        const start = Math.max(0, this._skip || 0);
        docs = this._limit != null && this._limit > 0 ? docs.slice(start, start + this._limit) : docs.slice(start);
      }
      return docs.map(({ id, doc }) => hydrateRow(this._model, { id, data: doc }, { lean: this._lean, projection: this._projection }));
    }

    if (this._op === 'countDocuments') {
      const { whereSql, params, fullyPushed } = buildSqlWhere(this._filter, this._collation, schema);
      if (fullyPushed) {
        const { rows } = await p.query(`SELECT COUNT(*)::int AS cnt FROM ${quoteIdent(table)} ${whereSql}`, params);
        return rows[0]?.cnt ?? 0;
      }
      const { rows } = await p.query(`SELECT id, data FROM ${quoteIdent(table)} ${whereSql}`, params);
      let count = 0;
      for (const row of rows) {
        const doc = hydrateRow(this._model, row, { lean: true });
        if (matchesFilter(doc, this._filter, { collation: this._collation })) count++;
      }
      return count;
    }

    if (this._op === 'distinct') {
      const { whereSql, params, fullyPushed } = buildSqlWhere(this._filter, this._collation, schema);
      const { rows } = await p.query(`SELECT id, data FROM ${quoteIdent(table)} ${whereSql}`, params);
      const out = [];
      const seen = new Set();
      for (const row of rows) {
        const doc = hydrateRow(this._model, row, { lean: true });
        if (!fullyPushed && !matchesFilter(doc, this._filter, { collation: this._collation })) continue;
        const val = getExactPath(doc, this._distinctField);
        const vals = Array.isArray(val) ? val : val !== undefined ? [val] : [];
        for (const item of vals) {
          const key = JSON.stringify(toPlainJson(item) ?? null);
          if (!seen.has(key)) {
            seen.add(key);
            out.push(item);
          }
        }
      }
      return out;
    }

    if (this._op === 'updateOne' || this._op === 'updateMany' || this._op === 'findOneAndUpdate' || this._op === 'findOneAndDelete' || this._op === 'deleteOne' || this._op === 'deleteMany') {
      return this._model._execWrite(this._op, this._filter, this._update, {
        ...this._options,
        sort: this._sort,
        projection: this._projection,
        lean: this._lean,
        collation: this._collation,
      });
    }

    return null;
  }

  then(onFulfilled, onRejected) {
    return this.exec().then(onFulfilled, onRejected);
  }

  catch(onRejected) {
    return this.exec().catch(onRejected);
  }

  finally(onFinally) {
    return this.exec().finally(onFinally);
  }
}

class NeonAggregate {
  constructor(ModelClass, pipeline = []) {
    this._model = ModelClass;
    this._pipeline = pipeline;
    this._options = {};
    this._collation = null;
  }

  option(opts) {
    Object.assign(this._options, opts);
    return this;
  }

  allowDiskUse(_val) {
    return this;
  }

  collation(c) {
    this._collation = c;
    return this;
  }

  async exec() {
    const table = this._model.collection.name;
    const schema = this._model.schema;
    await ensureTable(table, schema);
    const p = getPool();

    let pipeline = this._pipeline.slice();
    let whereSql = '';
    let params = [];
    if (pipeline.length && pipeline[0].$match) {
      const built = buildSqlWhere(pipeline[0].$match, this._collation, schema);
      whereSql = built.whereSql;
      params = built.params;
      if (built.fullyPushed) pipeline = pipeline.slice(1);
    }

    const { rows } = await p.query(`SELECT id, data FROM ${quoteIdent(table)} ${whereSql}`, params);
    const docs = rows.map((row) => hydrateRow(this._model, row, { lean: true }));

    const lookupFn = async (fromTable) => {
      const targetModel = Object.values(models).find((m) => m.collection.name === fromTable);
      if (targetModel) {
        await ensureTable(targetModel.collection.name, targetModel.schema);
        const r = await p.query(`SELECT id, data FROM ${quoteIdent(targetModel.collection.name)}`);
        return r.rows.map((row) => hydrateRow(targetModel, row, { lean: true }));
      }
      const r = await p.query(`SELECT id, data FROM ${quoteIdent(fromTable)}`);
      return r.rows.map((row) => ({ ...cloneValue(row.data), _id: new ObjectId(row.id) }));
    };

    return runPipeline(docs, pipeline, { lookupFn, collation: this._collation });
  }

  then(onFulfilled, onRejected) {
    return this.exec().then(onFulfilled, onRejected);
  }

  catch(onRejected) {
    return this.exec().catch(onRejected);
  }
}

// ---------------------------------------------------------------------------
// Model Factory
// ---------------------------------------------------------------------------
export const models = {};

function createModel(modelName, schema, explicitCollection) {
  const tableName = explicitCollection || schema.options?.collection || pluralizeCollection(modelName);

  function NeonDocument(initialData = {}, isNew = true) {
    if (!(this instanceof NeonDocument)) {
      return new NeonDocument(initialData, isNew);
    }
    const prepared = applyDefaultsAndCoerce(schema, initialData, { isNew, forLean: false });
    if (!prepared._id) prepared._id = new ObjectId();
    Object.defineProperty(this, '_isNeonDoc', { value: true, enumerable: false });
    Object.defineProperty(this, '_isNew', { value: isNew, writable: true, enumerable: false });
    Object.defineProperty(this, '_model', { value: NeonDocument, enumerable: false });
    Object.defineProperty(this, '_modified', { value: new Set(), enumerable: false });
    Object.assign(this, prepared);

    for (const [vName, vDef] of Object.entries(schema.virtuals)) {
      Object.defineProperty(this, vName, {
        configurable: true,
        enumerable: false,
        get: vDef.getFn ? () => vDef.getFn.call(this) : undefined,
        set: vDef.setFn ? (v) => vDef.setFn.call(this, v) : undefined,
      });
    }
  }

  Object.defineProperty(NeonDocument.prototype, 'id', {
    configurable: true,
    enumerable: false,
    get() {
      return this._id ? String(this._id) : undefined;
    },
  });

  Object.defineProperty(NeonDocument.prototype, 'isNew', {
    configurable: true,
    get() {
      return this._isNew;
    },
    set(v) {
      this._isNew = Boolean(v);
    },
  });

  Object.defineProperty(NeonDocument.prototype, 'constructor', {
    value: NeonDocument,
    configurable: true,
    writable: true,
  });

  NeonDocument.prototype.markModified = function markModified(path) {
    this._modified.add(path);
  };

  NeonDocument.prototype.isModified = function isModified(path) {
    if (!path) return this._modified.size > 0;
    return this._modified.has(path);
  };

  NeonDocument.prototype.get = function get(path) {
    return getExactPath(this, path);
  };

  NeonDocument.prototype.set = function set(path, val) {
    if (typeof path === 'object' && path !== null) {
      for (const [k, v] of Object.entries(path)) setPath(this, k, v);
    } else {
      setPath(this, path, val);
    }
    return this;
  };

  NeonDocument.prototype.validate = async function validate() {
    validateDoc(schema, this);
  };

  NeonDocument.prototype.validateSync = function validateSync() {
    try {
      validateDoc(schema, this);
      return undefined;
    } catch (err) {
      return err;
    }
  };

  NeonDocument.prototype.toObject = function toObject(opts = {}) {
    const out = {};
    for (const [k, v] of Object.entries(this)) {
      if (v instanceof Map) {
        out[k] = opts.flattenMaps ? Object.fromEntries(Array.from(v.entries()).map(([mk, mv]) => [mk, cloneValue(mv)])) : cloneValue(v);
      } else {
        out[k] = cloneValue(v);
      }
    }
    if (!opts.virtuals) {
      // virtuals are non-enumerable, already omitted
    } else {
      for (const vName of Object.keys(schema.virtuals)) {
        out[vName] = this[vName];
      }
    }
    return out;
  };

  NeonDocument.prototype.toJSON = function toJSON(opts = {}) {
    return toPlainJson(this.toObject({ flattenMaps: true, ...opts }));
  };

  NeonDocument.prototype.save = async function save() {
    await ensureTable(tableName, schema);

    for (const fn of schema.preHooks.save || []) {
      await new Promise((resolve, reject) => {
        if (fn.length >= 1) {
          try {
            const ret = fn.call(this, (err) => (err ? reject(err) : resolve()));
            if (ret && typeof ret.then === 'function') ret.then(resolve, reject);
          } catch (e) {
            reject(e);
          }
        } else {
          Promise.resolve(fn.call(this)).then(resolve, reject);
        }
      });
    }

    if (schema.options.timestamps) {
      const updatedKey = typeof schema.options.timestamps === 'object' && schema.options.timestamps.updatedAt ? schema.options.timestamps.updatedAt : 'updatedAt';
      this[updatedKey] = new Date();
    }

    validateDoc(schema, this);

    const { id, json } = serializeDocForDb(this.toObject({ flattenMaps: true }));
    const p = getPool();
    try {
      if (this._isNew) {
        await p.query(
          `INSERT INTO ${quoteIdent(tableName)} (id, data, created_at, updated_at) VALUES ($1, $2::jsonb, NOW(), NOW())`,
          [id, JSON.stringify(json)]
        );
        this._isNew = false;
      } else {
        const res = await p.query(
          `INSERT INTO ${quoteIdent(tableName)} (id, data, created_at, updated_at)
           VALUES ($1, $2::jsonb, NOW(), NOW())
           ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
          [id, JSON.stringify(json)]
        );
        void res;
      }
    } catch (err) {
      throw normalizePgError(err, tableName);
    }

    for (const fn of schema.postHooks.save || []) {
      try {
        await fn.call(this, this);
      } catch (e) {
        console.warn(`[neon] post-save hook error on ${modelName}:`, e.message);
      }
    }
    return this;
  };

  NeonDocument.prototype.deleteOne = async function deleteOne() {
    await ensureTable(tableName, schema);
    const p = getPool();
    const res = await p.query(`DELETE FROM ${quoteIdent(tableName)} WHERE id = $1`, [String(this._id).toLowerCase()]);
    return { acknowledged: true, deletedCount: res.rowCount || 0 };
  };

  NeonDocument.prototype.remove = NeonDocument.prototype.deleteOne;

  for (const [mName, fn] of Object.entries(schema.methods || {})) {
    NeonDocument.prototype[mName] = fn;
  }

  NeonDocument.modelName = modelName;
  NeonDocument.schema = schema;

  NeonDocument._wrapDocument = (data, isNew = false) => new NeonDocument(data, isNew);

  NeonDocument._execWrite = async (op, filter = {}, update = null, options = {}) => {
    await ensureTable(tableName, schema);
    const p = getPool();
    const client = await p.connect();
    try {
      await client.query('BEGIN');
      const { whereSql, params, fullyPushed } = buildSqlWhere(filter, options.collation, schema);
      const { sql: orderSql } = buildSqlOrderBy(options.sort, options.collation, schema);
      const forUpdateSql = `SELECT id, data FROM ${quoteIdent(tableName)} ${whereSql} ${orderSql} FOR UPDATE`;
      const { rows } = await client.query(forUpdateSql, params);
      let matches = rows.map((row) => ({ id: row.id, doc: hydrateRow(NeonDocument, row, { lean: true }) }));
      if (!fullyPushed) {
        matches = matches.filter(({ doc }) => matchesFilter(doc, filter, { collation: options.collation }));
      }
      if (options.sort) {
        matches.sort((a, b) => compareDocs(a.doc, b.doc, options.sort, options.collation));
      }

      const now = new Date();
      if (op === 'deleteOne' || op === 'findOneAndDelete') {
        if (!matches.length) {
          await client.query('COMMIT');
          return op === 'deleteOne' ? { acknowledged: true, deletedCount: 0 } : null;
        }
        const target = matches[0];
        await client.query(`DELETE FROM ${quoteIdent(tableName)} WHERE id = $1`, [target.id]);
        await client.query('COMMIT');
        if (op === 'deleteOne') return { acknowledged: true, deletedCount: 1 };
        return hydrateRow(NeonDocument, { id: target.id, data: target.doc }, { lean: options.lean, projection: options.projection });
      }

      if (op === 'deleteMany') {
        if (!matches.length) {
          await client.query('COMMIT');
          return { acknowledged: true, deletedCount: 0 };
        }
        const ids = matches.map((m) => m.id);
        const res = await client.query(`DELETE FROM ${quoteIdent(tableName)} WHERE id = ANY($1::text[])`, [ids]);
        await client.query('COMMIT');
        return { acknowledged: true, deletedCount: res.rowCount || 0 };
      }

      if (op === 'updateOne' || op === 'findOneAndUpdate') {
        if (!matches.length) {
          if (options.upsert) {
            const seed = {};
            for (const [k, v] of Object.entries(filter || {})) {
              if (!k.startsWith('$') && (typeof v !== 'object' || v === null || v instanceof Date || v instanceof ObjectId)) {
                setPath(seed, k, v);
              }
            }
            const withDefaults = applyDefaultsAndCoerce(schema, seed, { isNew: true, forLean: true });
            const nextDoc = applyUpdate(withDefaults, update, { isInsert: true, now });
            if (schema.options.timestamps) {
              const updatedKey = typeof schema.options.timestamps === 'object' && schema.options.timestamps.updatedAt ? schema.options.timestamps.updatedAt : 'updatedAt';
              nextDoc[updatedKey] = now;
            }
            const { id, json } = serializeDocForDb(nextDoc);
            await client.query(
              `INSERT INTO ${quoteIdent(tableName)} (id, data, created_at, updated_at) VALUES ($1, $2::jsonb, NOW(), NOW())`,
              [id, JSON.stringify(json)]
            );
            await client.query('COMMIT');
            if (op === 'updateOne') {
              return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 1, upsertedId: new ObjectId(id) };
            }
            if (options.new || options.returnDocument === 'after') {
              return hydrateRow(NeonDocument, { id, data: json }, { lean: options.lean, projection: options.projection });
            }
            return null;
          }
          await client.query('COMMIT');
          if (op === 'updateOne') {
            return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 0, upsertedId: null };
          }
          return null;
        }

        const target = matches[0];
        const beforeDoc = cloneValue(target.doc);
        const updatedDoc = applyUpdate(beforeDoc, update, { isInsert: false, now });
        if (schema.options.timestamps) {
          const updatedKey = typeof schema.options.timestamps === 'object' && schema.options.timestamps.updatedAt ? schema.options.timestamps.updatedAt : 'updatedAt';
          updatedDoc[updatedKey] = now;
        }
        const { id, json } = serializeDocForDb({ ...updatedDoc, _id: target.id });
        await client.query(
          `UPDATE ${quoteIdent(tableName)} SET data = $2::jsonb, updated_at = NOW() WHERE id = $1`,
          [id, JSON.stringify(json)]
        );
        await client.query('COMMIT');
        if (op === 'updateOne') {
          return { acknowledged: true, matchedCount: 1, modifiedCount: 1, upsertedCount: 0, upsertedId: null };
        }
        const retData = (options.new || options.returnDocument === 'after') ? json : beforeDoc;
        return hydrateRow(NeonDocument, { id, data: retData }, { lean: options.lean, projection: options.projection });
      }

      if (op === 'updateMany') {
        let modified = 0;
        for (const target of matches) {
          const updatedDoc = applyUpdate(target.doc, update, { isInsert: false, now });
          if (schema.options.timestamps) {
            const updatedKey = typeof schema.options.timestamps === 'object' && schema.options.timestamps.updatedAt ? schema.options.timestamps.updatedAt : 'updatedAt';
            updatedDoc[updatedKey] = now;
          }
          const { id, json } = serializeDocForDb({ ...updatedDoc, _id: target.id });
          await client.query(
            `UPDATE ${quoteIdent(tableName)} SET data = $2::jsonb, updated_at = NOW() WHERE id = $1`,
            [id, JSON.stringify(json)]
          );
          modified++;
        }
        await client.query('COMMIT');
        return { acknowledged: true, matchedCount: matches.length, modifiedCount: modified, upsertedCount: 0, upsertedId: null };
      }

      await client.query('COMMIT');
      return null;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw normalizePgError(err, tableName);
    } finally {
      client.release();
    }
  };

  // Static query/CRUD API
  NeonDocument.find = (filter, projection, options) => new NeonQuery(NeonDocument, 'find', filter, projection, options);
  NeonDocument.findOne = (filter, projection, options) => new NeonQuery(NeonDocument, 'findOne', filter, projection, options);
  NeonDocument.findById = (id, projection, options) => {
    if (id == null) return new NeonQuery(NeonDocument, 'findById', { _id: '__none__' }, projection, options);
    return new NeonQuery(NeonDocument, 'findById', { _id: id }, projection, options);
  };
  NeonDocument.exists = (filter) => new NeonQuery(NeonDocument, 'exists', filter);
  NeonDocument.countDocuments = (filter, options) => new NeonQuery(NeonDocument, 'countDocuments', filter, null, options);
  NeonDocument.estimatedDocumentCount = () => new NeonQuery(NeonDocument, 'countDocuments', {});
  NeonDocument.distinct = (field, filter) => new NeonQuery(NeonDocument, 'distinct', filter, null, { distinctField: field });
  NeonDocument.updateOne = (filter, update, options) => new NeonQuery(NeonDocument, 'updateOne', filter, null, { ...options, update });
  NeonDocument.updateMany = (filter, update, options) => new NeonQuery(NeonDocument, 'updateMany', filter, null, { ...options, update });
  NeonDocument.findOneAndUpdate = (filter, update, options) => new NeonQuery(NeonDocument, 'findOneAndUpdate', filter, options?.projection, { ...options, update });
  NeonDocument.findByIdAndUpdate = (id, update, options) => new NeonQuery(NeonDocument, 'findOneAndUpdate', { _id: id }, options?.projection, { ...options, update });
  NeonDocument.findOneAndDelete = (filter, options) => new NeonQuery(NeonDocument, 'findOneAndDelete', filter, options?.projection, options);
  NeonDocument.findByIdAndDelete = (id, options) => new NeonQuery(NeonDocument, 'findOneAndDelete', { _id: id }, options?.projection, options);
  NeonDocument.deleteOne = (filter, options) => new NeonQuery(NeonDocument, 'deleteOne', filter, null, options);
  NeonDocument.deleteMany = (filter, options) => new NeonQuery(NeonDocument, 'deleteMany', filter, null, options);
  NeonDocument.aggregate = (pipeline) => new NeonAggregate(NeonDocument, pipeline);

  NeonDocument.create = async (input) => {
    if (Array.isArray(input)) {
      const saved = [];
      for (const item of input) {
        const doc = new NeonDocument(item, true);
        await doc.save();
        saved.push(doc);
      }
      return saved;
    }
    const doc = new NeonDocument(input, true);
    await doc.save();
    return doc;
  };

  NeonDocument.insertMany = async (docs, options = {}) => {
    await ensureTable(tableName, schema);
    const saved = [];
    for (const raw of docs || []) {
      const doc = new NeonDocument(raw, true);
      try {
        await doc.save();
        saved.push(doc);
      } catch (err) {
        if (options.ordered === false) continue;
        throw err;
      }
    }
    return saved;
  };

  NeonDocument.bulkWrite = async (ops, options = {}) => {
    let matchedCount = 0;
    let modifiedCount = 0;
    let insertedCount = 0;
    let deletedCount = 0;
    let upsertedCount = 0;
    for (const op of ops || []) {
      try {
        if (op.insertOne) {
          await NeonDocument.create(op.insertOne.document);
          insertedCount++;
        } else if (op.updateOne) {
          const r = await NeonDocument._execWrite('updateOne', op.updateOne.filter, op.updateOne.update, { upsert: Boolean(op.updateOne.upsert) });
          matchedCount += r.matchedCount || 0;
          modifiedCount += r.modifiedCount || 0;
          upsertedCount += r.upsertedCount || 0;
        } else if (op.updateMany) {
          const r = await NeonDocument._execWrite('updateMany', op.updateMany.filter, op.updateMany.update, { upsert: Boolean(op.updateMany.upsert) });
          matchedCount += r.matchedCount || 0;
          modifiedCount += r.modifiedCount || 0;
        } else if (op.deleteOne) {
          const r = await NeonDocument._execWrite('deleteOne', op.deleteOne.filter);
          deletedCount += r.deletedCount || 0;
        } else if (op.deleteMany) {
          const r = await NeonDocument._execWrite('deleteMany', op.deleteMany.filter);
          deletedCount += r.deletedCount || 0;
        }
      } catch (err) {
        if (options.ordered === false) continue;
        throw err;
      }
    }
    return { ok: 1, matchedCount, modifiedCount, insertedCount, deletedCount, upsertedCount };
  };

  NeonDocument.ensureIndexes = () => ensureTable(tableName, schema);

  // Raw collection shim (supports Model.collection.name & basic raw calls)
  NeonDocument.collection = {
    name: tableName,
    collectionName: tableName,
    async countDocuments(filter = {}) {
      return NeonDocument.countDocuments(filter);
    },
    async findOne(filter = {}) {
      return NeonDocument.findOne(filter).lean();
    },
    find(filter = {}) {
      return NeonDocument.find(filter).lean();
    },
    async insertOne(doc) {
      const created = await NeonDocument.create(doc);
      return { acknowledged: true, insertedId: created._id };
    },
    async updateOne(filter, update, opts) {
      return NeonDocument._execWrite('updateOne', filter, update, opts);
    },
    async updateMany(filter, update, opts) {
      return NeonDocument._execWrite('updateMany', filter, update, opts);
    },
    async deleteOne(filter) {
      return NeonDocument._execWrite('deleteOne', filter);
    },
    async deleteMany(filter) {
      return NeonDocument._execWrite('deleteMany', filter);
    },
  };

  for (const [sName, fn] of Object.entries(schema.statics || {})) {
    NeonDocument[sName] = fn;
  }

  models[modelName] = NeonDocument;
  return NeonDocument;
}

// ---------------------------------------------------------------------------
// Connection Object & Top-Level Mongoose-Compatible Export
// ---------------------------------------------------------------------------
const rawDbShim = {
  async listCollections() {
    return {
      async toArray() {
        const p = getPool();
        const { rows } = await p.query(
          `SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public'`
        );
        return rows;
      },
    };
  },
  async createCollection(name) {
    const p = getPool();
    const tableName = String(name).toLowerCase();
    await p.query(`
      CREATE TABLE IF NOT EXISTS ${quoteIdent(tableName)} (
        id TEXT PRIMARY KEY,
        data JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    ensuredTables.add(tableName);
    return rawDbShim.collection(tableName);
  },
  collection(name) {
    const tableName = String(name).toLowerCase();
    return {
      name: tableName,
      async updateOne(filter, update, options = {}) {
        const tempSchema = new Schema({});
        await ensureTable(tableName, tempSchema);
        const tempModel = {
          collection: { name: tableName },
          schema: tempSchema,
        };
        const p = getPool();
        const client = await p.connect();
        try {
          await client.query('BEGIN');
          const { whereSql, params, fullyPushed } = buildSqlWhere(filter, null, tempSchema);
          const { rows } = await client.query(`SELECT id, data FROM ${quoteIdent(tableName)} ${whereSql} FOR UPDATE`, params);
          let matches = rows.map((r) => ({ id: r.id, doc: { ...cloneValue(r.data), _id: new ObjectId(r.id) } }));
          if (!fullyPushed) matches = matches.filter(({ doc }) => matchesFilter(doc, filter));
          if (!matches.length) {
            if (options.upsert) {
              const seed = {};
              for (const [k, v] of Object.entries(filter || {})) {
                if (!k.startsWith('$')) setPath(seed, k, v);
              }
              const nextDoc = applyUpdate(seed, update, { isInsert: true, now: new Date() });
              const { id, json } = serializeDocForDb(nextDoc);
              await client.query(
                `INSERT INTO ${quoteIdent(tableName)} (id, data, created_at, updated_at) VALUES ($1, $2::jsonb, NOW(), NOW())`,
                [id, JSON.stringify(json)]
              );
              await client.query('COMMIT');
              return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 1, upsertedId: new ObjectId(id) };
            }
            await client.query('COMMIT');
            return { acknowledged: true, matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
          }
          const updated = applyUpdate(matches[0].doc, update, { isInsert: false, now: new Date() });
          const { id, json } = serializeDocForDb({ ...updated, _id: matches[0].id });
          await client.query(`UPDATE ${quoteIdent(tableName)} SET data = $2::jsonb, updated_at = NOW() WHERE id = $1`, [id, JSON.stringify(json)]);
          await client.query('COMMIT');
          return { acknowledged: true, matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
        } catch (err) {
          await client.query('ROLLBACK').catch(() => {});
          throw normalizePgError(err, tableName);
        } finally {
          client.release();
        }
      },
      async findOne(filter = {}) {
        const tempSchema = new Schema({});
        await ensureTable(tableName, tempSchema);
        const p = getPool();
        const { whereSql, params, fullyPushed } = buildSqlWhere(filter, null, tempSchema);
        const { rows } = await p.query(`SELECT id, data FROM ${quoteIdent(tableName)} ${whereSql}`, params);
        for (const r of rows) {
          const doc = { ...cloneValue(r.data), _id: new ObjectId(r.id) };
          if (fullyPushed || matchesFilter(doc, filter)) return doc;
        }
        return null;
      },
      async deleteMany(filter = {}) {
        const tempSchema = new Schema({});
        await ensureTable(tableName, tempSchema);
        const p = getPool();
        if (!filter || Object.keys(filter).length === 0) {
          const res = await p.query(`DELETE FROM ${quoteIdent(tableName)}`);
          return { acknowledged: true, deletedCount: res.rowCount || 0 };
        }
        const { whereSql, params, fullyPushed } = buildSqlWhere(filter, null, tempSchema);
        if (fullyPushed) {
          const res = await p.query(`DELETE FROM ${quoteIdent(tableName)} ${whereSql}`, params);
          return { acknowledged: true, deletedCount: res.rowCount || 0 };
        }
        const { rows } = await p.query(`SELECT id, data FROM ${quoteIdent(tableName)} ${whereSql}`, params);
        const ids = rows.filter((r) => matchesFilter({ ...cloneValue(r.data), _id: new ObjectId(r.id) }, filter)).map((r) => r.id);
        if (!ids.length) return { acknowledged: true, deletedCount: 0 };
        const res = await p.query(`DELETE FROM ${quoteIdent(tableName)} WHERE id = ANY($1::text[])`, [ids]);
        return { acknowledged: true, deletedCount: res.rowCount || 0 };
      },
    };
    void tempModel;
  },
  async collections() {
    const list = await (await rawDbShim.listCollections()).toArray();
    return list.map((r) => rawDbShim.collection(r.name));
  },
};

export const connection = {
  readyState: 0,
  db: rawDbShim,
  name: 'neondb',
  on() { return connection; },
  once() { return connection; },
  off() { return connection; },
  async dropDatabase() {
    // Safety guard: never drop production Neon DB accidentally.
    throw new Error('dropDatabase() is disabled on Neon Postgres.');
  },
};

export async function connect(uri) {
  const connStr = getAppConnectionString(uri);
  if (!connStr) {
    throw new Error('DATABASE_URL is not set.');
  }
  if (!pool || connectedUri !== connStr) {
    if (pool) await pool.end().catch(() => {});
    pool = makePool(connStr);
    connectedUri = connStr;
  }
  await pool.query('SELECT 1');
  try {
    const parsed = new URL(connStr);
    connection.name = parsed.pathname.replace(/^\//, '') || 'neondb';
  } catch {
    connection.name = 'neondb';
  }
  connection.readyState = 1;
  await ensureSchema(connStr);
  return neonMongoose;
}

export async function disconnect() {
  if (pool) {
    await pool.end().catch(() => {});
    pool = null;
  }
  connectedUri = null;
  connection.readyState = 0;
  schemaReady = false;
  ensuredTables.clear();
}

export async function runTtlCleanup() {
  if (connection.readyState !== 1) return 0;
  let removed = 0;
  const p = getPool();
  for (const ModelClass of Object.values(models)) {
    for (const { field, expireAfterSeconds } of ModelClass.schema.ttlIndexes || []) {
      const cutoff = new Date(Date.now() - expireAfterSeconds * 1000).toISOString();
      const table = ModelClass.collection.name;
      try {
        const res = await p.query(
          `DELETE FROM ${quoteIdent(table)} WHERE ${jsonbTextExpr(field)} IS NOT NULL AND ${jsonbTextExpr(field)} <= $1`,
          [cutoff]
        );
        removed += res.rowCount || 0;
      } catch (err) {
        console.warn(`[neon] TTL cleanup failed for ${table}.${field}:`, err.message);
      }
    }
  }
  return removed;
}

export function getPgPool() {
  return getPool();
}

export function isSchemaReady() {
  return schemaReady;
}

export function model(name, schema, collection) {
  if (!schema) return models[name];
  if (models[name]) return models[name];
  return createModel(name, schema, collection);
}

const neonMongoose = {
  Schema,
  model,
  models,
  Types: SchemaTypes,
  isValidObjectId,
  connection,
  connect,
  disconnect,
  ensureSchema,
  runTtlCleanup,
  getPgPool,
  cachegoose,
  set() {},
};

export default neonMongoose;
