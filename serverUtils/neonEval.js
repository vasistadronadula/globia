import crypto from 'node:crypto';

// ---------------------------------------------------------------------------
// ObjectId (24-char lowercase hex compatible with Mongoose ObjectId)
// ---------------------------------------------------------------------------
const HEX24_RE = /^[0-9a-fA-F]{24}$/;

let oidCounter = crypto.randomBytes(3).readUIntBE(0, 3);
const OID_PROCESS = crypto.randomBytes(5);

function generateHex24() {
  const buf = Buffer.allocUnsafe(12);
  buf.writeUInt32BE(Math.floor(Date.now() / 1000) >>> 0, 0);
  OID_PROCESS.copy(buf, 4);
  oidCounter = (oidCounter + 1) & 0xffffff;
  buf.writeUIntBE(oidCounter, 9, 3);
  return buf.toString('hex');
}

export class ObjectId {
  constructor(value) {
    if (value instanceof ObjectId) {
      this._hex = value._hex;
    } else if (typeof value === 'string') {
      const s = value.trim();
      if (!HEX24_RE.test(s)) {
        throw new TypeError(`Invalid ObjectId hex string: "${value}"`);
      }
      this._hex = s.toLowerCase();
    } else if (value === undefined || value === null) {
      this._hex = generateHex24();
    } else if (typeof value === 'object' && typeof value.toHexString === 'function') {
      const h = value.toHexString();
      if (!HEX24_RE.test(h)) throw new TypeError(`Invalid ObjectId: "${h}"`);
      this._hex = h.toLowerCase();
    } else if (typeof value === 'object' && typeof value.toString === 'function' && HEX24_RE.test(value.toString())) {
      this._hex = value.toString().toLowerCase();
    } else {
      throw new TypeError(`Invalid ObjectId input: ${String(value)}`);
    }
  }

  static isValid(value) {
    if (value instanceof ObjectId) return true;
    if (typeof value === 'string') return HEX24_RE.test(value);
    if (value && typeof value === 'object' && typeof value.toHexString === 'function') {
      return HEX24_RE.test(value.toHexString());
    }
    return false;
  }

  static createFromHexString(hex) {
    return new ObjectId(hex);
  }

  get id() {
    return this._hex;
  }

  toHexString() {
    return this._hex;
  }

  toString() {
    return this._hex;
  }

  toJSON() {
    return this._hex;
  }

  valueOf() {
    return this._hex;
  }

  getTimestamp() {
    return new Date(parseInt(this._hex.slice(0, 8), 16) * 1000);
  }

  equals(other) {
    if (other == null) return false;
    const s = other instanceof ObjectId ? other._hex : String(other).toLowerCase();
    return this._hex === s;
  }
}

export function isValidObjectId(v) {
  return ObjectId.isValid(v);
}

// ---------------------------------------------------------------------------
// Value normalization & deep cloning
// ---------------------------------------------------------------------------
export function toComparable(val) {
  if (val instanceof ObjectId) return val._hex;
  if (val instanceof Date) return val.getTime();
  return val;
}

export function toPlainJson(val) {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (val instanceof ObjectId) return val._hex;
  if (val instanceof Date) return Number.isNaN(val.getTime()) ? null : val.toISOString();
  if (val instanceof Map) {
    const out = {};
    for (const [k, v] of val.entries()) {
      const pv = toPlainJson(v);
      if (pv !== undefined) out[String(k)] = pv;
    }
    return out;
  }
  if (Array.isArray(val)) return val.map((v) => (v === undefined ? null : toPlainJson(v)));
  if (typeof val === 'object') {
    if (val instanceof RegExp) return val.toString();
    if (typeof val.toObject === 'function' && val._isNeonDoc) {
      return toPlainJson(val._data);
    }
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (v === undefined) continue;
      out[k] = toPlainJson(v);
    }
    return out;
  }
  if (typeof val === 'number' && !Number.isFinite(val)) return null;
  return val;
}

export function cloneValue(val) {
  if (val === null || val === undefined || typeof val !== 'object') return val;
  if (val instanceof ObjectId) return new ObjectId(val._hex);
  if (val instanceof Date) return new Date(val.getTime());
  if (val instanceof RegExp) return new RegExp(val.source, val.flags);
  if (val instanceof Map) {
    const m = new Map();
    for (const [k, v] of val.entries()) m.set(k, cloneValue(v));
    return m;
  }
  if (Array.isArray(val)) return val.map(cloneValue);
  const out = {};
  for (const [k, v] of Object.entries(val)) {
    out[k] = cloneValue(v);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Dot-path utilities (Mongo-aware array traversal for reads)
// ---------------------------------------------------------------------------
export function getPathRaw(obj, path) {
  if (obj == null || !path) return undefined;
  if (typeof path === 'string' && Object.prototype.hasOwnProperty.call(obj, path)) {
    return obj[path];
  }
  const parts = Array.isArray(path) ? path : String(path).split('.');
  let cur = obj;
  for (let i = 0; i < parts.length; i++) {
    if (cur == null) return undefined;
    const key = parts[i];
    if (cur instanceof Map) {
      cur = cur.get(key);
    } else if (Array.isArray(cur)) {
      if (/^\d+$/.test(key)) {
        cur = cur[Number(key)];
      } else {
        // Fan out over array elements like MongoDB dot notation
        const rest = parts.slice(i);
        const collected = [];
        for (const item of cur) {
          const val = getPathRaw(item, rest);
          if (val !== undefined) {
            if (Array.isArray(val)) collected.push(...val);
            else collected.push(val);
          }
        }
        return collected.length ? collected : undefined;
      }
    } else if (typeof cur === 'object') {
      cur = cur[key];
    } else {
      return undefined;
    }
  }
  return cur;
}

export function hasPath(obj, path) {
  if (obj == null || !path) return false;
  const parts = Array.isArray(path) ? path : String(path).split('.');
  let cur = obj;
  for (let i = 0; i < parts.length; i++) {
    if (cur == null) return false;
    const key = parts[i];
    if (cur instanceof Map) {
      if (!cur.has(key)) return false;
      cur = cur.get(key);
    } else if (Array.isArray(cur)) {
      if (/^\d+$/.test(key)) {
        const idx = Number(key);
        if (idx >= cur.length) return false;
        cur = cur[idx];
      } else {
        const rest = parts.slice(i);
        return cur.some((item) => hasPath(item, rest));
      }
    } else if (typeof cur === 'object') {
      if (!Object.prototype.hasOwnProperty.call(cur, key)) return false;
      cur = cur[key];
    } else {
      return false;
    }
  }
  return true;
}

export function getExactPath(obj, path) {
  if (obj == null || !path) return undefined;
  const parts = Array.isArray(path) ? path : String(path).split('.');
  let cur = obj;
  for (const key of parts) {
    if (cur == null) return undefined;
    if (cur instanceof Map) cur = cur.get(key);
    else if (Array.isArray(cur) && /^\d+$/.test(key)) cur = cur[Number(key)];
    else if (typeof cur === 'object') cur = cur[key];
    else return undefined;
  }
  return cur;
}

export function setPath(obj, path, value) {
  const parts = Array.isArray(path) ? path : String(path).split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    const nextIsIndex = /^\d+$/.test(parts[i + 1]);
    if (cur instanceof Map) {
      if (!cur.has(key) || cur.get(key) == null || typeof cur.get(key) !== 'object') {
        cur.set(key, nextIsIndex ? [] : {});
      }
      cur = cur.get(key);
    } else {
      if (cur[key] == null || typeof cur[key] !== 'object') {
        cur[key] = nextIsIndex ? [] : {};
      }
      cur = cur[key];
    }
  }
  const last = parts[parts.length - 1];
  if (cur instanceof Map) cur.set(last, value);
  else if (Array.isArray(cur) && /^\d+$/.test(last)) cur[Number(last)] = value;
  else cur[last] = value;
}

export function unsetPath(obj, path) {
  const parts = Array.isArray(path) ? path : String(path).split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (cur == null) return;
    const key = parts[i];
    if (cur instanceof Map) cur = cur.get(key);
    else cur = cur[key];
  }
  if (cur == null) return;
  const last = parts[parts.length - 1];
  if (cur instanceof Map) cur.delete(last);
  else if (Array.isArray(cur) && /^\d+$/.test(last)) {
    cur[Number(last)] = null;
  } else if (typeof cur === 'object') {
    delete cur[last];
  }
}

// ---------------------------------------------------------------------------
// Comparison & equality (Mongo BSON-inspired ordering)
// ---------------------------------------------------------------------------
function typeRank(v) {
  if (v === undefined) return 0;
  if (v === null) return 1;
  if (typeof v === 'number') return Number.isNaN(v) ? 2 : 3;
  if (typeof v === 'string') return 4;
  if (v instanceof ObjectId) return 4;
  if (typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v)) return 5;
  if (Array.isArray(v)) return 6;
  if (typeof v === 'boolean') return 7;
  if (v instanceof Date) return 8;
  return 9;
}

function isCaseInsensitive(collation) {
  return Boolean(collation && typeof collation.strength === 'number' && collation.strength <= 2);
}

export function mongoTypeName(val) {
  if (val === undefined) return 'missing';
  if (val === null) return 'null';
  if (typeof val === 'boolean') return 'bool';
  if (typeof val === 'number') return Number.isInteger(val) ? 'int' : 'double';
  if (typeof val === 'string') return 'string';
  if (val instanceof ObjectId) return 'objectId';
  if (val instanceof Date) return 'date';
  if (val instanceof RegExp) return 'regex';
  if (Array.isArray(val)) return 'array';
  return 'object';
}

function matchesBsonType(val, expected) {
  if (expected === 'number') return typeof val === 'number' && Number.isFinite(val);
  if (expected === 'int' || expected === 'long') return typeof val === 'number' && Number.isInteger(val);
  if (expected === 'double' || expected === 'decimal') return typeof val === 'number';
  if (expected === 'objectId') return val instanceof ObjectId || (typeof val === 'string' && HEX24_RE.test(val));
  if (expected === 'date') return val instanceof Date || (typeof val === 'string' && !Number.isNaN(Date.parse(val)));
  return mongoTypeName(val) === expected;
}

function tryDateMs(v) {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(v)) {
    const ms = Date.parse(v);
    return Number.isNaN(ms) ? null : ms;
  }
  return null;
}

export function valuesEqual(a, b, collation) {
  if (a === b) return true;
  if (a == null && b == null) return a === b || (a === undefined && b === null) || (a === null && b === undefined);
  if (a == null || b == null) return false;
  if (a instanceof ObjectId || b instanceof ObjectId) {
    return String(a).toLowerCase() === String(b).toLowerCase();
  }
  if (a instanceof Date || b instanceof Date) {
    const am = tryDateMs(a);
    const bm = tryDateMs(b);
    return am !== null && bm !== null && am === bm;
  }
  if (typeof a === 'string' && typeof b === 'string') {
    if (isCaseInsensitive(collation)) {
      return a.localeCompare(b, collation.locale || 'en', { sensitivity: collation.strength === 1 ? 'base' : 'accent' }) === 0;
    }
    return a === b;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((v, i) => valuesEqual(v, b[i], collation));
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && valuesEqual(a[k], b[k], collation));
  }
  return false;
}

export function compareValues(a, b, collation) {
  if (valuesEqual(a, b, collation)) return 0;
  // Normalize ObjectId/string and Date/ISO string for ordering
  if (a instanceof ObjectId && typeof b === 'string') a = a._hex;
  if (b instanceof ObjectId && typeof a === 'string') b = b._hex;
  if (a instanceof Date || b instanceof Date) {
    const am = tryDateMs(a);
    const bm = tryDateMs(b);
    if (am !== null && bm !== null) return am < bm ? -1 : am > bm ? 1 : 0;
    if (am !== null && b == null) return 1;
    if (bm !== null && a == null) return -1;
  }
  const ra = typeRank(a);
  const rb = typeRank(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (typeof a === 'number' && typeof b === 'number') {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (typeof a === 'string' && typeof b === 'string') {
    if (isCaseInsensitive(collation)) {
      return a.localeCompare(b, collation.locale || 'en', { sensitivity: collation.strength === 1 ? 'base' : 'accent' });
    }
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return a === b ? 0 : a ? 1 : -1;
  }
  if (a instanceof Date && b instanceof Date) {
    return a.getTime() < b.getTime() ? -1 : a.getTime() > b.getTime() ? 1 : 0;
  }
  const sa = JSON.stringify(toPlainJson(a));
  const sb = JSON.stringify(toPlainJson(b));
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

function sameCategoryCompare(a, b, collation) {
  if (a == null || b == null) return null;
  if (a instanceof Date || b instanceof Date) {
    const am = tryDateMs(a);
    const bm = tryDateMs(b);
    if (am === null || bm === null) return null;
    return am < bm ? -1 : am > bm ? 1 : 0;
  }
  if (a instanceof ObjectId || b instanceof ObjectId) {
    const sa = String(a).toLowerCase();
    const sb = String(b).toLowerCase();
    return sa < sb ? -1 : sa > sb ? 1 : 0;
  }
  if (typeof a === 'number' && typeof b === 'number') {
    if (Number.isNaN(a) || Number.isNaN(b)) return null;
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (typeof a === 'string' && typeof b === 'string') {
    if (isCaseInsensitive(collation)) {
      return a.localeCompare(b, collation.locale || 'en', { sensitivity: collation.strength === 1 ? 'base' : 'accent' });
    }
    return a < b ? -1 : a > b ? 1 : 0;
  }
  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return a === b ? 0 : a ? 1 : -1;
  }
  return null;
}

function isPlainOperatorObject(val) {
  if (!val || typeof val !== 'object' || Array.isArray(val) || val instanceof Date || val instanceof RegExp || val instanceof ObjectId) {
    return false;
  }
  const keys = Object.keys(val);
  return keys.length > 0 && keys.some((k) => k.startsWith('$'));
}

function matchScalarOrRegex(val, target, collation) {
  if (target instanceof RegExp) {
    if (typeof val === 'string') return target.test(val);
    if (Array.isArray(val)) return val.some((el) => typeof el === 'string' && target.test(el));
    return false;
  }
  if (Array.isArray(val) && !Array.isArray(target)) {
    if (val.some((el) => valuesEqual(el, target, collation))) return true;
  }
  return valuesEqual(val, target, collation);
}

function matchFieldCondition(doc, path, cond, collation) {
  const exists = hasPath(doc, path);
  const val = exists ? getPathRaw(doc, path) : undefined;

  if (!isPlainOperatorObject(cond)) {
    if (cond === null) {
      if (!exists || val === null || val === undefined) return true;
      if (Array.isArray(val)) return val.some((el) => el === null || el === undefined);
      return false;
    }
    return matchScalarOrRegex(val, cond, collation);
  }

  for (const [op, arg] of Object.entries(cond)) {
    if (op === '$options') continue;
    switch (op) {
      case '$eq':
        if (arg === null) {
          if (exists && val !== null && val !== undefined && !(Array.isArray(val) && val.some((e) => e == null))) return false;
        } else if (!matchScalarOrRegex(val, arg, collation)) {
          return false;
        }
        break;
      case '$ne':
        if (arg === null) {
          if (!exists || val === null || val === undefined) return false;
        } else if (matchScalarOrRegex(val, arg, collation)) {
          return false;
        }
        break;
      case '$in': {
        const list = Array.isArray(arg) ? arg : [];
        const ok = list.some((item) => {
          if (item === null) return !exists || val == null || (Array.isArray(val) && val.some((e) => e == null));
          return matchScalarOrRegex(val, item, collation);
        });
        if (!ok) return false;
        break;
      }
      case '$nin': {
        const list = Array.isArray(arg) ? arg : [];
        const hit = list.some((item) => {
          if (item === null) return !exists || val == null || (Array.isArray(val) && val.some((e) => e == null));
          return matchScalarOrRegex(val, item, collation);
        });
        if (hit) return false;
        break;
      }
      case '$gt':
      case '$gte':
      case '$lt':
      case '$lte': {
        const check = (v) => {
          const c = sameCategoryCompare(v, arg, collation);
          if (c === null) return false;
          if (op === '$gt') return c > 0;
          if (op === '$gte') return c >= 0;
          if (op === '$lt') return c < 0;
          return c <= 0;
        };
        if (Array.isArray(val) && !Array.isArray(arg)) {
          if (!val.some(check)) return false;
        } else if (!check(val)) {
          return false;
        }
        break;
      }
      case '$exists':
        if (Boolean(arg) !== exists) return false;
        break;
      case '$regex': {
        const re = arg instanceof RegExp ? new RegExp(arg.source, cond.$options ?? arg.flags) : new RegExp(arg, cond.$options || '');
        if (!matchScalarOrRegex(val, re, collation)) return false;
        break;
      }
      case '$type': {
        const types = Array.isArray(arg) ? arg : [arg];
        const ok = types.some((t) => matchesBsonType(val, t) || (Array.isArray(val) && val.some((el) => matchesBsonType(el, t))));
        if (!ok) return false;
        break;
      }
      case '$size':
        if (!Array.isArray(val) || val.length !== arg) return false;
        break;
      case '$all':
        if (!Array.isArray(val) || !Array.isArray(arg)) return false;
        if (!arg.every((req) => val.some((el) => valuesEqual(el, req, collation)))) return false;
        break;
      case '$elemMatch': {
        if (!Array.isArray(val)) return false;
        const ok = val.some((el) => {
          if (isPlainOperatorObject(arg)) {
            return matchFieldCondition({ _: el }, '_', arg, collation);
          }
          if (el && typeof el === 'object') return matchesFilter(el, arg, { collation });
          return valuesEqual(el, arg, collation);
        });
        if (!ok) return false;
        break;
      }
      case '$not': {
        if (arg instanceof RegExp) {
          if (matchScalarOrRegex(val, arg, collation)) return false;
        } else if (matchFieldCondition(doc, path, arg, collation)) {
          return false;
        }
        break;
      }
      default:
        break;
    }
  }
  return true;
}

export function matchesFilter(doc, filter, options = {}) {
  if (!filter || typeof filter !== 'object' || Object.keys(filter).length === 0) return true;
  const collation = options.collation;
  for (const [key, val] of Object.entries(filter)) {
    if (key === '$and') {
      if (!Array.isArray(val) || !val.every((sub) => matchesFilter(doc, sub, options))) return false;
    } else if (key === '$or') {
      if (!Array.isArray(val) || !val.some((sub) => matchesFilter(doc, sub, options))) return false;
    } else if (key === '$nor') {
      if (!Array.isArray(val) || val.some((sub) => matchesFilter(doc, sub, options))) return false;
    } else if (key === '$expr') {
      if (!evalExpr(val, doc, {}, options.now || new Date())) return false;
    } else if (key === '$comment') {
      continue;
    } else {
      if (!matchFieldCondition(doc, key, val, collation)) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------------------
// Sort
// ---------------------------------------------------------------------------
export function normalizeSortSpec(sort) {
  if (!sort) return [];
  if (typeof sort === 'string') {
    return sort
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((tok) => (tok.startsWith('-') ? [tok.slice(1), -1] : [tok.replace(/^\+/, ''), 1]));
  }
  if (Array.isArray(sort)) {
    return sort.map(([k, d]) => [k, d === 'desc' || d === 'descending' || d === -1 ? -1 : 1]);
  }
  if (typeof sort === 'object') {
    return Object.entries(sort).map(([k, d]) => [k, d === 'desc' || d === 'descending' || d === -1 ? -1 : 1]);
  }
  return [];
}

export function compareDocs(a, b, sortSpec, collation) {
  const entries = Array.isArray(sortSpec) ? sortSpec : normalizeSortSpec(sortSpec);
  for (const [key, dir] of entries) {
    let va = getPathRaw(a, key);
    let vb = getPathRaw(b, key);
    if (Array.isArray(va) && va.length) {
      va = dir >= 0
        ? va.reduce((min, x) => (compareValues(x, min, collation) < 0 ? x : min), va[0])
        : va.reduce((max, x) => (compareValues(x, max, collation) > 0 ? x : max), va[0]);
    }
    if (Array.isArray(vb) && vb.length) {
      vb = dir >= 0
        ? vb.reduce((min, x) => (compareValues(x, min, collation) < 0 ? x : min), vb[0])
        : vb.reduce((max, x) => (compareValues(x, max, collation) > 0 ? x : max), vb[0]);
    }
    const cmp = compareValues(va, vb, collation);
    if (cmp !== 0) return cmp * (dir >= 0 ? 1 : -1);
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Aggregation & Pipeline-Update Expression Evaluator
// ---------------------------------------------------------------------------
function toNumber(v) {
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = Number(v);
  return Number.isNaN(n) ? 0 : n;
}

function toDateObj(v) {
  if (v instanceof Date) return v;
  if (typeof v === 'number') return new Date(v);
  if (typeof v === 'string') {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function datePartsInTz(dateInput, tz) {
  const d = toDateObj(dateInput);
  if (!d) return null;
  if (!tz || tz === 'UTC') {
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
    };
  }
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  });
  const parts = Object.fromEntries(fmt.formatToParts(d).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
  };
}

export function evalExpr(expr, doc, vars = {}, now = new Date()) {
  if (expr === null || expr === undefined) return expr;
  if (typeof expr === 'string') {
    if (expr === '$$NOW') return now;
    if (expr === '$$ROOT') return doc;
    if (expr === '$$REMOVE') return undefined;
    if (expr.startsWith('$$')) {
      const rest = expr.slice(2);
      const dot = rest.indexOf('.');
      if (dot === -1) return vars[rest];
      return getPathRaw(vars[rest.slice(0, dot)], rest.slice(dot + 1));
    }
    if (expr.startsWith('$')) {
      return getPathRaw(doc, expr.slice(1));
    }
    return expr;
  }
  if (typeof expr !== 'object' || expr instanceof Date || expr instanceof ObjectId || expr instanceof RegExp) {
    return expr;
  }
  if (Array.isArray(expr)) {
    return expr.map((item) => evalExpr(item, doc, vars, now));
  }

  const keys = Object.keys(expr);
  if (keys.length === 1 && keys[0].startsWith('$')) {
    const op = keys[0];
    const arg = expr[op];
    switch (op) {
      case '$literal':
        return arg;
      case '$ifNull': {
        const arr = Array.isArray(arg) ? arg : [arg];
        for (const candidate of arr) {
          const v = evalExpr(candidate, doc, vars, now);
          if (v !== null && v !== undefined) return v;
        }
        return null;
      }
      case '$cond': {
        if (Array.isArray(arg)) {
          return evalExpr(arg[0], doc, vars, now)
            ? evalExpr(arg[1], doc, vars, now)
            : evalExpr(arg[2], doc, vars, now);
        }
        return evalExpr(arg.if, doc, vars, now)
          ? evalExpr(arg.then, doc, vars, now)
          : evalExpr(arg.else, doc, vars, now);
      }
      case '$and':
        return (Array.isArray(arg) ? arg : [arg]).every((x) => Boolean(evalExpr(x, doc, vars, now)));
      case '$or':
        return (Array.isArray(arg) ? arg : [arg]).some((x) => Boolean(evalExpr(x, doc, vars, now)));
      case '$not': {
        const target = Array.isArray(arg) ? arg[0] : arg;
        return !evalExpr(target, doc, vars, now);
      }
      case '$eq':
        return valuesEqual(evalExpr(arg[0], doc, vars, now), evalExpr(arg[1], doc, vars, now));
      case '$ne':
        return !valuesEqual(evalExpr(arg[0], doc, vars, now), evalExpr(arg[1], doc, vars, now));
      case '$gt':
        return compareValues(evalExpr(arg[0], doc, vars, now), evalExpr(arg[1], doc, vars, now)) > 0;
      case '$gte':
        return compareValues(evalExpr(arg[0], doc, vars, now), evalExpr(arg[1], doc, vars, now)) >= 0;
      case '$lt':
        return compareValues(evalExpr(arg[0], doc, vars, now), evalExpr(arg[1], doc, vars, now)) < 0;
      case '$lte':
        return compareValues(evalExpr(arg[0], doc, vars, now), evalExpr(arg[1], doc, vars, now)) <= 0;
      case '$in': {
        const needle = evalExpr(arg[0], doc, vars, now);
        const hay = evalExpr(arg[1], doc, vars, now);
        if (!Array.isArray(hay)) return false;
        return hay.some((el) => valuesEqual(el, needle));
      }
      case '$add': {
        const vals = arg.map((x) => evalExpr(x, doc, vars, now));
        if (vals.some((v) => v == null)) return null;
        if (vals.some((v) => v instanceof Date)) {
          return new Date(vals.reduce((acc, v) => acc + toNumber(v), 0));
        }
        return vals.reduce((acc, v) => acc + toNumber(v), 0);
      }
      case '$subtract': {
        const a = evalExpr(arg[0], doc, vars, now);
        const b = evalExpr(arg[1], doc, vars, now);
        if (a == null || b == null) return null;
        if (a instanceof Date && !(b instanceof Date)) return new Date(a.getTime() - toNumber(b));
        return toNumber(a) - toNumber(b);
      }
      case '$multiply':
        return arg.reduce((acc, x) => acc * toNumber(evalExpr(x, doc, vars, now)), 1);
      case '$divide': {
        const a = toNumber(evalExpr(arg[0], doc, vars, now));
        const b = toNumber(evalExpr(arg[1], doc, vars, now));
        return b === 0 ? null : a / b;
      }
      case '$max': {
        const items = (Array.isArray(arg) ? arg.map((x) => evalExpr(x, doc, vars, now)) : evalExpr(arg, doc, vars, now));
        const list = (Array.isArray(items) ? items : [items]).filter((v) => v !== null && v !== undefined);
        if (!list.length) return null;
        return list.reduce((best, x) => (compareValues(x, best) > 0 ? x : best), list[0]);
      }
      case '$min': {
        const items = (Array.isArray(arg) ? arg.map((x) => evalExpr(x, doc, vars, now)) : evalExpr(arg, doc, vars, now));
        const list = (Array.isArray(items) ? items : [items]).filter((v) => v !== null && v !== undefined);
        if (!list.length) return null;
        return list.reduce((best, x) => (compareValues(x, best) < 0 ? x : best), list[0]);
      }
      case '$round': {
        const arr = Array.isArray(arg) ? arg : [arg, 0];
        const v = evalExpr(arr[0], doc, vars, now);
        const p = arr[1] ? evalExpr(arr[1], doc, vars, now) : 0;
        if (v == null) return null;
        const f = 10 ** p;
        return Math.round(v * f) / f;
      }
      case '$size': {
        const arr = evalExpr(arg, doc, vars, now);
        return Array.isArray(arr) ? arr.length : 0;
      }
      case '$arrayElemAt': {
        const arr = evalExpr(arg[0], doc, vars, now);
        const idx = evalExpr(arg[1], doc, vars, now);
        if (!Array.isArray(arr) || typeof idx !== 'number') return undefined;
        const resolved = idx < 0 ? arr.length + idx : idx;
        return resolved >= 0 && resolved < arr.length ? arr[resolved] : undefined;
      }
      case '$first': {
        const arr = evalExpr(arg, doc, vars, now);
        return Array.isArray(arr) ? arr[0] : undefined;
      }
      case '$last': {
        const arr = evalExpr(arg, doc, vars, now);
        return Array.isArray(arr) && arr.length ? arr[arr.length - 1] : undefined;
      }
      case '$concatArrays': {
        const out = [];
        for (const item of arg) {
          const v = evalExpr(item, doc, vars, now);
          if (v == null) return null;
          if (Array.isArray(v)) out.push(...v);
        }
        return out;
      }
      case '$setDifference': {
        const a = evalExpr(arg[0], doc, vars, now);
        const b = evalExpr(arg[1], doc, vars, now);
        if (!Array.isArray(a) || !Array.isArray(b)) return [];
        const unique = [];
        for (const item of a) {
          if (!b.some((x) => valuesEqual(x, item)) && !unique.some((x) => valuesEqual(x, item))) {
            unique.push(item);
          }
        }
        return unique;
      }
      case '$filter': {
        const input = evalExpr(arg.input, doc, vars, now);
        if (!Array.isArray(input)) return [];
        const asName = arg.as || 'this';
        return input.filter((item) => Boolean(evalExpr(arg.cond, doc, { ...vars, [asName]: item }, now)));
      }
      case '$map': {
        const input = evalExpr(arg.input, doc, vars, now);
        if (!Array.isArray(input)) return [];
        const asName = arg.as || 'this';
        return input.map((item) => evalExpr(arg.in, doc, { ...vars, [asName]: item }, now));
      }
      case '$let': {
        const nextVars = { ...vars };
        for (const [k, v] of Object.entries(arg.vars || {})) {
          nextVars[k] = evalExpr(v, doc, vars, now);
        }
        return evalExpr(arg.in, doc, nextVars, now);
      }
      case '$reduce': {
        const input = evalExpr(arg.input, doc, vars, now);
        if (!Array.isArray(input)) return evalExpr(arg.initialValue, doc, vars, now);
        let acc = evalExpr(arg.initialValue, doc, vars, now);
        for (const item of input) {
          acc = evalExpr(arg.in, doc, { ...vars, value: acc, this: item }, now);
        }
        return acc;
      }
      case '$convert': {
        const input = evalExpr(arg.input, doc, vars, now);
        const to = arg.to;
        const onError = Object.prototype.hasOwnProperty.call(arg, 'onError') ? evalExpr(arg.onError, doc, vars, now) : undefined;
        const onNull = Object.prototype.hasOwnProperty.call(arg, 'onNull') ? evalExpr(arg.onNull, doc, vars, now) : null;
        if (input === null || input === undefined) return onNull;
        try {
          if (to === 'objectId') return new ObjectId(String(input));
          if (to === 'string') return String(input);
          if (to === 'int') {
            const n = parseInt(input, 10);
            if (!Number.isFinite(n)) throw new Error('NaN');
            return n;
          }
          if (to === 'double' || to === 'decimal') {
            const n = Number(input);
            if (!Number.isFinite(n)) throw new Error('NaN');
            return n;
          }
          if (to === 'bool') return Boolean(input);
          if (to === 'date') {
            const d = toDateObj(input);
            if (!d) throw new Error('Invalid date');
            return d;
          }
          return input;
        } catch {
          if (onError !== undefined) return onError;
          return null;
        }
      }
      case '$year': {
        const input = typeof arg === 'object' && !(arg instanceof Date) && arg.date ? arg.date : arg;
        const tz = typeof arg === 'object' && !(arg instanceof Date) ? arg.timezone : undefined;
        return datePartsInTz(evalExpr(input, doc, vars, now), tz)?.year ?? null;
      }
      case '$month': {
        const input = typeof arg === 'object' && !(arg instanceof Date) && arg.date ? arg.date : arg;
        const tz = typeof arg === 'object' && !(arg instanceof Date) ? arg.timezone : undefined;
        return datePartsInTz(evalExpr(input, doc, vars, now), tz)?.month ?? null;
      }
      case '$dayOfMonth': {
        const input = typeof arg === 'object' && !(arg instanceof Date) && arg.date ? arg.date : arg;
        const tz = typeof arg === 'object' && !(arg instanceof Date) ? arg.timezone : undefined;
        return datePartsInTz(evalExpr(input, doc, vars, now), tz)?.day ?? null;
      }
      default:
        break;
    }
  }

  // Plain object expression: recursively evaluate each field
  const out = {};
  for (const [k, v] of Object.entries(expr)) {
    const evaluated = evalExpr(v, doc, vars, now);
    if (evaluated !== undefined) out[k] = evaluated;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Projection (find().select() / $project)
// ---------------------------------------------------------------------------
export function parseProjection(proj) {
  if (!proj) return null;
  if (typeof proj === 'string') {
    const out = {};
    for (const tok of proj.trim().split(/\s+/)) {
      if (!tok) continue;
      if (tok.startsWith('+')) out[tok.slice(1)] = 1;
      else if (tok.startsWith('-')) out[tok.slice(1)] = 0;
      else out[tok] = 1;
    }
    return out;
  }
  if (typeof proj === 'object') return { ...proj };
  return null;
}

export function applyProjection(doc, rawProjection, selectFalsePaths = []) {
  const result = cloneValue(doc);
  const proj = parseProjection(rawProjection);

  // Determine whether caller explicitly asked for any select:false field
  const requestedHidden = new Set();
  if (proj) {
    for (const [k, v] of Object.entries(proj)) {
      if (v && v !== 0) requestedHidden.add(k);
    }
  }

  if (!proj || Object.keys(proj).length === 0) {
    for (const hidden of selectFalsePaths) {
      unsetPath(result, hidden);
    }
    return result;
  }

  const keys = Object.keys(proj).filter((k) => k !== '_id');
  const onlyPlusHidden = keys.length > 0 && keys.every((k) => selectFalsePaths.includes(k) && proj[k] === 1);
  if (onlyPlusHidden) {
    for (const hidden of selectFalsePaths) {
      if (!requestedHidden.has(hidden)) unsetPath(result, hidden);
    }
    if (proj._id === 0) delete result._id;
    return result;
  }

  const hasInclude = keys.some((k) => Boolean(proj[k]) && proj[k] !== 0);
  const hasExclude = keys.some((k) => proj[k] === 0 || proj[k] === false);

  if (!hasInclude && hasExclude) {
    // Exclusion projection
    for (const [k, v] of Object.entries(proj)) {
      if (v === 0 || v === false) {
        removePathWithArraySupport(result, k);
      }
    }
    for (const hidden of selectFalsePaths) {
      if (!requestedHidden.has(hidden)) unsetPath(result, hidden);
    }
    return result;
  }

  // Inclusion projection
  const out = {};
  if (proj._id !== 0 && proj._id !== false && result._id !== undefined) {
    out._id = result._id;
  }
  for (const [k, v] of Object.entries(proj)) {
    if (k === '_id' || v === 0 || v === false) continue;
    if (v === 1 || v === true) {
      copyPathInto(result, out, k);
    } else {
      const evaluated = evalExpr(v, result);
      if (evaluated !== undefined) setPath(out, k, evaluated);
    }
  }
  return out;
}

function removePathWithArraySupport(obj, path) {
  const parts = String(path).split('.');
  function recurse(cur, idx) {
    if (cur == null) return;
    if (Array.isArray(cur) && !/^\d+$/.test(parts[idx])) {
      for (const el of cur) recurse(el, idx);
      return;
    }
    const key = parts[idx];
    if (idx === parts.length - 1) {
      if (cur instanceof Map) cur.delete(key);
      else if (typeof cur === 'object') delete cur[key];
      return;
    }
    recurse(cur instanceof Map ? cur.get(key) : cur[key], idx + 1);
  }
  recurse(obj, 0);
}

function copyPathInto(src, dst, path) {
  const parts = String(path).split('.');
  function copyRec(s, d, idx) {
    if (s == null) return;
    const key = parts[idx];
    if (Array.isArray(s) && !/^\d+$/.test(key)) {
      if (!Array.isArray(d)) return;
      for (let i = 0; i < s.length; i++) {
        if (s[i] != null && typeof s[i] === 'object') {
          if (d[i] === undefined) d[i] = Array.isArray(s[i]) ? [] : {};
          copyRec(s[i], d[i], idx);
        }
      }
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(s, key) && !(s instanceof Map && s.has(key))) return;
    const val = s instanceof Map ? s.get(key) : s[key];
    if (idx === parts.length - 1) {
      d[key] = cloneValue(val);
    } else if (Array.isArray(val)) {
      if (!Array.isArray(d[key])) d[key] = val.map((el) => (Array.isArray(el) ? [] : el && typeof el === 'object' ? {} : el));
      copyRec(val, d[key], idx + 1);
    } else if (val && typeof val === 'object') {
      if (!d[key] || typeof d[key] !== 'object') d[key] = {};
      copyRec(val, d[key], idx + 1);
    }
  }
  copyRec(src, dst, 0);
}

// ---------------------------------------------------------------------------
// Update Operators & Pipeline Updates
// ---------------------------------------------------------------------------
export function applyUpdate(target, update, { isInsert = false, now = new Date() } = {}) {
  const doc = cloneValue(target || {});

  // Aggregation-pipeline style update: [ { $set: ... }, ... ]
  if (Array.isArray(update)) {
    let cur = doc;
    for (const stage of update) {
      if (stage.$set || stage.$addFields) {
        const spec = stage.$set || stage.$addFields;
        const next = cloneValue(cur);
        for (const [path, expr] of Object.entries(spec)) {
          const val = evalExpr(expr, cur, {}, now);
          if (val === undefined) unsetPath(next, path);
          else setPath(next, path, val);
        }
        cur = next;
      } else if (stage.$unset) {
        const fields = Array.isArray(stage.$unset) ? stage.$unset : [stage.$unset];
        for (const f of fields) unsetPath(cur, f);
      } else if (stage.$project) {
        cur = applyProjection(cur, stage.$project);
      }
    }
    return cur;
  }

  if (!update || typeof update !== 'object') return doc;
  const hasOps = Object.keys(update).some((k) => k.startsWith('$'));
  if (!hasOps) {
    // Plain object acts as $set in Mongoose updates
    for (const [k, v] of Object.entries(update)) {
      if (k === '_id') continue;
      setPath(doc, k, cloneValue(v));
    }
    return doc;
  }

  for (const [op, spec] of Object.entries(update)) {
    if (!spec || typeof spec !== 'object') continue;
    switch (op) {
      case '$set':
        for (const [path, val] of Object.entries(spec)) {
          if (path === '_id') continue;
          setPath(doc, path, cloneValue(val));
        }
        break;
      case '$setOnInsert':
        if (isInsert) {
          for (const [path, val] of Object.entries(spec)) {
            if (path === '_id') continue;
            setPath(doc, path, cloneValue(val));
          }
        }
        break;
      case '$unset':
        for (const path of Object.keys(spec)) {
          unsetPath(doc, path);
        }
        break;
      case '$inc':
        for (const [path, delta] of Object.entries(spec)) {
          const cur = getExactPath(doc, path);
          const next = (typeof cur === 'number' ? cur : 0) + Number(delta || 0);
          setPath(doc, path, next);
        }
        break;
      case '$mul':
        for (const [path, factor] of Object.entries(spec)) {
          const cur = getExactPath(doc, path);
          setPath(doc, path, (typeof cur === 'number' ? cur : 0) * Number(factor));
        }
        break;
      case '$min':
        for (const [path, val] of Object.entries(spec)) {
          const cur = getExactPath(doc, path);
          if (cur === undefined || compareValues(val, cur) < 0) {
            setPath(doc, path, cloneValue(val));
          }
        }
        break;
      case '$max':
        for (const [path, val] of Object.entries(spec)) {
          const cur = getExactPath(doc, path);
          if (cur === undefined || compareValues(val, cur) > 0) {
            setPath(doc, path, cloneValue(val));
          }
        }
        break;
      case '$push':
        for (const [path, specVal] of Object.entries(spec)) {
          const existing = getExactPath(doc, path);
          const arr = Array.isArray(existing) ? existing.slice() : [];
          if (specVal && typeof specVal === 'object' && !Array.isArray(specVal) && !(specVal instanceof Date) && !(specVal instanceof ObjectId) && Object.prototype.hasOwnProperty.call(specVal, '$each')) {
            const items = (specVal.$each || []).map(cloneValue);
            if (typeof specVal.$position === 'number') arr.splice(specVal.$position, 0, ...items);
            else arr.push(...items);
            if (specVal.$sort) {
              if (typeof specVal.$sort === 'number') {
                arr.sort((a, b) => compareValues(a, b) * specVal.$sort);
              } else {
                const sortSpec = normalizeSortSpec(specVal.$sort);
                arr.sort((a, b) => compareDocs(a, b, sortSpec));
              }
            }
            if (typeof specVal.$slice === 'number') {
              if (specVal.$slice === 0) arr.length = 0;
              else if (specVal.$slice > 0) arr.splice(specVal.$slice);
              else arr.splice(0, Math.max(0, arr.length + specVal.$slice));
            }
          } else {
            arr.push(cloneValue(specVal));
          }
          setPath(doc, path, arr);
        }
        break;
      case '$addToSet':
        for (const [path, specVal] of Object.entries(spec)) {
          const existing = getExactPath(doc, path);
          const arr = Array.isArray(existing) ? existing.slice() : [];
          const items = (specVal && typeof specVal === 'object' && !Array.isArray(specVal) && !(specVal instanceof Date) && !(specVal instanceof ObjectId) && Object.prototype.hasOwnProperty.call(specVal, '$each'))
            ? specVal.$each
            : [specVal];
          for (const item of items) {
            if (!arr.some((el) => valuesEqual(el, item))) arr.push(cloneValue(item));
          }
          setPath(doc, path, arr);
        }
        break;
      case '$pull':
        for (const [path, cond] of Object.entries(spec)) {
          const existing = getExactPath(doc, path);
          if (!Array.isArray(existing)) continue;
          const next = existing.filter((el) => {
            if (isPlainOperatorObject(cond)) {
              return !matchFieldCondition({ _: el }, '_', cond);
            }
            if (cond && typeof cond === 'object' && !(cond instanceof ObjectId) && !(cond instanceof Date) && !(cond instanceof RegExp)) {
              return el && typeof el === 'object' ? !matchesFilter(el, cond) : true;
            }
            return !valuesEqual(el, cond);
          });
          setPath(doc, path, next);
        }
        break;
      case '$pullAll':
        for (const [path, list] of Object.entries(spec)) {
          const existing = getExactPath(doc, path);
          if (!Array.isArray(existing)) continue;
          setPath(doc, path, existing.filter((el) => !(list || []).some((x) => valuesEqual(el, x))));
        }
        break;
      case '$pop':
        for (const [path, dir] of Object.entries(spec)) {
          const existing = getExactPath(doc, path);
          if (!Array.isArray(existing)) continue;
          const next = existing.slice();
          if (dir === -1) next.shift();
          else next.pop();
          setPath(doc, path, next);
        }
        break;
      case '$rename':
        for (const [oldPath, newPath] of Object.entries(spec)) {
          if (hasPath(doc, oldPath)) {
            const val = getExactPath(doc, oldPath);
            unsetPath(doc, oldPath);
            setPath(doc, newPath, val);
          }
        }
        break;
      case '$currentDate':
        for (const path of Object.keys(spec)) {
          setPath(doc, path, new Date(now.getTime()));
        }
        break;
      default:
        break;
    }
  }
  return doc;
}

// ---------------------------------------------------------------------------
// Aggregation Pipeline Execution Engine
// ---------------------------------------------------------------------------
function approxMedian(values) {
  const nums = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

function evalAccumulator(spec, groupDocs, now) {
  if (!spec || typeof spec !== 'object') return null;
  const op = Object.keys(spec)[0];
  const arg = spec[op];
  switch (op) {
    case '$sum': {
      let sum = 0;
      for (const d of groupDocs) {
        const v = evalExpr(arg, d, {}, now);
        if (typeof v === 'number' && Number.isFinite(v)) sum += v;
      }
      return sum;
    }
    case '$avg': {
      let sum = 0;
      let count = 0;
      for (const d of groupDocs) {
        const v = evalExpr(arg, d, {}, now);
        if (typeof v === 'number' && Number.isFinite(v)) {
          sum += v;
          count++;
        }
      }
      return count ? sum / count : null;
    }
    case '$min': {
      let best = null;
      for (const d of groupDocs) {
        const v = evalExpr(arg, d, {}, now);
        if (v === null || v === undefined) continue;
        if (best === null || compareValues(v, best) < 0) best = v;
      }
      return best;
    }
    case '$max': {
      let best = null;
      for (const d of groupDocs) {
        const v = evalExpr(arg, d, {}, now);
        if (v === null || v === undefined) continue;
        if (best === null || compareValues(v, best) > 0) best = v;
      }
      return best;
    }
    case '$first':
      return groupDocs.length ? evalExpr(arg, groupDocs[0], {}, now) : null;
    case '$last':
      return groupDocs.length ? evalExpr(arg, groupDocs[groupDocs.length - 1], {}, now) : null;
    case '$push':
      return groupDocs.map((d) => evalExpr(arg, d, {}, now));
    case '$addToSet': {
      const out = [];
      for (const d of groupDocs) {
        const v = evalExpr(arg, d, {}, now);
        if (v !== undefined && !out.some((x) => valuesEqual(x, v))) out.push(v);
      }
      return out;
    }
    case '$top': {
      const sortSpec = normalizeSortSpec(arg.sortBy);
      const sorted = groupDocs.slice().sort((a, b) => compareDocs(a, b, sortSpec));
      return sorted.length ? evalExpr(arg.output, sorted[0], {}, now) : null;
    }
    case '$bottom': {
      const sortSpec = normalizeSortSpec(arg.sortBy);
      const sorted = groupDocs.slice().sort((a, b) => compareDocs(a, b, sortSpec));
      return sorted.length ? evalExpr(arg.output, sorted[sorted.length - 1], {}, now) : null;
    }
    case '$median': {
      const vals = groupDocs.map((d) => evalExpr(arg.input, d, {}, now));
      return approxMedian(vals);
    }
    default:
      return null;
  }
}

export async function runPipeline(initialDocs, pipeline, { lookupFn, collation } = {}) {
  let docs = initialDocs.slice();
  const now = new Date();

  for (const stage of pipeline || []) {
    const op = Object.keys(stage)[0];
    const spec = stage[op];

    switch (op) {
      case '$match':
        docs = docs.filter((d) => matchesFilter(d, spec, { collation, now }));
        break;
      case '$project':
        docs = docs.map((d) => applyProjection(d, spec));
        break;
      case '$addFields':
      case '$set':
        docs = docs.map((d) => {
          const next = cloneValue(d);
          for (const [k, v] of Object.entries(spec)) {
            const val = evalExpr(v, d, {}, now);
            if (val === undefined) unsetPath(next, k);
            else setPath(next, k, val);
          }
          return next;
        });
        break;
      case '$unset': {
        const fields = Array.isArray(spec) ? spec : [spec];
        docs = docs.map((d) => {
          const next = cloneValue(d);
          for (const f of fields) unsetPath(next, f);
          return next;
        });
        break;
      }
      case '$sort': {
        const sortSpec = normalizeSortSpec(spec);
        docs = docs.slice().sort((a, b) => compareDocs(a, b, sortSpec, collation));
        break;
      }
      case '$skip':
        docs = docs.slice(Math.max(0, Number(spec) || 0));
        break;
      case '$limit':
        docs = docs.slice(0, Math.max(0, Number(spec) || 0));
        break;
      case '$count':
        docs = docs.length ? [{ [spec]: docs.length }] : [];
        break;
      case '$unwind': {
        const path = (typeof spec === 'string' ? spec : spec.path).replace(/^\$/, '');
        const preserve = typeof spec === 'object' && Boolean(spec.preserveNullAndEmptyArrays);
        const includeIdx = typeof spec === 'object' ? spec.includeArrayIndex : null;
        const out = [];
        for (const d of docs) {
          const val = getExactPath(d, path);
          if (Array.isArray(val) && val.length > 0) {
            for (let i = 0; i < val.length; i++) {
              const next = cloneValue(d);
              setPath(next, path, cloneValue(val[i]));
              if (includeIdx) setPath(next, includeIdx, i);
              out.push(next);
            }
          } else if (preserve) {
            const next = cloneValue(d);
            unsetPath(next, path);
            if (includeIdx) setPath(next, includeIdx, null);
            out.push(next);
          }
        }
        docs = out;
        break;
      }
      case '$group': {
        const groups = new Map();
        for (const d of docs) {
          const idVal = spec._id === null ? null : evalExpr(spec._id, d, {}, now);
          const groupKey = JSON.stringify(toPlainJson(idVal) ?? null);
          if (!groups.has(groupKey)) groups.set(groupKey, { _id: idVal, docs: [] });
          groups.get(groupKey).docs.push(d);
        }
        const out = [];
        for (const { _id, docs: groupDocs } of groups.values()) {
          const row = { _id };
          for (const [k, accSpec] of Object.entries(spec)) {
            if (k === '_id') continue;
            row[k] = evalAccumulator(accSpec, groupDocs, now);
          }
          out.push(row);
        }
        docs = out;
        break;
      }
      case '$replaceWith':
        docs = docs.map((d) => {
          const v = evalExpr(spec, d, {}, now);
          return v && typeof v === 'object' ? v : {};
        });
        break;
      case '$replaceRoot':
        docs = docs.map((d) => {
          const v = evalExpr(spec.newRoot, d, {}, now);
          return v && typeof v === 'object' ? v : {};
        });
        break;
      case '$facet': {
        const out = {};
        for (const [facetName, subPipeline] of Object.entries(spec)) {
          out[facetName] = await runPipeline(docs, subPipeline, { lookupFn, collation });
        }
        docs = [out];
        break;
      }
      case '$lookup': {
        if (!lookupFn) throw new Error('$lookup requires lookupFn');
        const foreignDocs = await lookupFn(spec.from);
        const out = [];
        for (const d of docs) {
          const localVal = getPathRaw(d, spec.localField);
          const matched = foreignDocs.filter((f) => {
            const fVal = getPathRaw(f, spec.foreignField);
            if (Array.isArray(localVal)) {
              return localVal.some((lv) => valuesEqual(lv, fVal, collation));
            }
            return valuesEqual(localVal, fVal, collation);
          });
          const next = cloneValue(d);
          next[spec.as] = matched.map(cloneValue);
          out.push(next);
        }
        docs = out;
        break;
      }
      default:
        throw new Error(`Unsupported aggregation stage: ${op}`);
    }
  }
  return docs;
}
