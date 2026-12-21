import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';
import cors from 'cors';
import bodyParser from 'body-parser';
import mongoose, { cachegoose } from '../serverUtils/neonAdapter.js';
import { loadLeagueConfig } from '../serverUtils/loadLeagueConfig.js';
import MapModel from '../models/Map.js';
import shuffle from '../utils/shuffle.js';
import countries from '../public/countries.json' with { type: 'json' };
import countryMaxDists from '../public/countryMaxDists.json' with { type: 'json' };
import { ENDPOINT_ROUTES } from '../endpoints/_manifest.js';

cachegoose(mongoose, { engine: 'memory' });

let dbConnectPromise = null;
let leagueLoaded = false;

async function ensureDbReady() {
  if (mongoose.connection.readyState === 1) return true;
  const connStr = process.env.DATABASE_URL || process.env.DATABASE_URL_UNPOOLED;
  if (!connStr) return false;
  if (!dbConnectPromise) {
    dbConnectPromise = mongoose.connect(connStr)
      .then(async () => {
        if (!leagueLoaded) {
          leagueLoaded = true;
          await loadLeagueConfig('vercel-api');
        }
        return true;
      })
      .catch((err) => {
        dbConnectPromise = null;
        console.error('[vercel-api] Database connection failed:', err?.message || err);
        return false;
      });
  }
  return dbConnectPromise;
}

const FALLBACK_LOCATIONS = [
  { lat: -19.879842659309492, long: -43.670413454248006, country: 'BR', heading: 295 },
  { lat: 20.135314104756286, long: -100.29356734837116, country: 'MX', heading: 229 },
  { lat: 33.78837496994207, long: 132.71083343539289, country: 'JP', heading: 94 },
  { lat: 40.06074748102191, long: 22.56026917707304, country: 'GR', heading: 352 },
  { lat: 51.15896475413572, long: 3.731268442956184, country: 'BE', heading: 328 },
  { lat: 43.61140651962714, long: -72.97280304214556, country: 'US', heading: 351 },
  { lat: 48.724681302129596, long: -1.1660591321220115, country: 'FR', heading: 92 },
  { lat: 57.75493145744408, long: -3.911952457355695, country: 'GB', heading: 29 },
];

let worldMainCache = null;
let worldByCountryCache = null;
let rawOverridesCache = null;
let chinaPoolCache = null;

function mapWorldRow(row) {
  const entry = { lat: row.lat, long: row.lng, country: row.country };
  if (row.heading !== undefined && row.heading !== null) entry.heading = row.heading;
  if (row.pitch !== undefined && row.pitch !== null) entry.pitch = row.pitch;
  if (row.panoId) entry.panoId = row.panoId;
  return entry;
}

function getWorldMain() {
  if (worldMainCache !== null) return worldMainCache;
  try {
    const filePath = path.join(process.cwd(), 'data', 'world-main.json');
    if (fs.existsSync(filePath)) {
      worldMainCache = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return worldMainCache;
    }
  } catch (err) {
    console.error('[vercel-api] world-main load failed:', err?.message || err);
  }
  worldMainCache = [];
  return worldMainCache;
}

function getWorldByCountry() {
  if (worldByCountryCache !== null) return worldByCountryCache;
  const grouped = Object.create(null);
  for (const row of getWorldMain()) {
    if (!row?.country) continue;
    if (!grouped[row.country]) grouped[row.country] = [];
    grouped[row.country].push(row);
  }
  worldByCountryCache = grouped;
  return worldByCountryCache;
}

function getOverrides() {
  if (rawOverridesCache !== null) return rawOverridesCache;
  const overrides = Object.create(null);
  try {
    const dir = path.join(process.cwd(), 'data', 'mapOverrides');
    if (fs.existsSync(dir)) {
      for (const file of fs.readdirSync(dir)) {
        if (!file.endsWith('.json')) continue;
        overrides[file.replace('.json', '')] = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      }
    }
  } catch (err) {
    console.error('[vercel-api] mapOverrides load failed:', err?.message || err);
  }
  rawOverridesCache = overrides;
  return rawOverridesCache;
}

function getChinaPool() {
  if (chinaPoolCache !== null) return chinaPoolCache;
  try {
    const filePath = path.join(process.cwd(), 'data', 'china-baidu.json');
    if (fs.existsSync(filePath)) {
      chinaPoolCache = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return chinaPoolCache;
    }
  } catch (err) {
    console.error('[vercel-api] china-baidu load failed:', err?.message || err);
  }
  chinaPoolCache = [];
  return chinaPoolCache;
}

let allCountriesSnapshot = null;
let allCountriesSnapshotAt = 0;

function sampleWorldLocations(limit = 2000) {
  const pool = getWorldMain();
  if (!pool.length) return FALLBACK_LOCATIONS;
  const count = Math.min(limit, pool.length);
  const picked = new Set();
  while (picked.size < count) {
    picked.add(Math.floor(Math.random() * pool.length));
  }
  const locations = [];
  for (const idx of picked) {
    locations.push(mapWorldRow(pool[idx]));
  }
  return locations;
}

const app = express();
app.use(cors());
app.use(bodyParser.json({ limit: '50mb' }));
app.use(bodyParser.urlencoded({ limit: '50mb', extended: true, parameterLimit: 50000 }));

app.use(async (req, _res, next) => {
  try {
    await ensureDbReady();
  } catch (err) {
    console.error('[vercel-api] ensureDbReady unexpected error:', err);
  }
  next();
});

app.get(['/', '/api', '/api/index', '/api/health'], (_req, res) => {
  res.status(200).json({
    ok: true,
    service: 'globia-api',
    db: mongoose.connection.readyState === 1,
  });
});

app.get('/allCountries.json', (req, res) => {
  const now = Date.now();
  if (!allCountriesSnapshot || now - allCountriesSnapshotAt >= 15000) {
    const locations = sampleWorldLocations(2000);
    const body = JSON.stringify({ ready: locations.length > 0, locations });
    allCountriesSnapshot = { body, gzip: zlib.gzipSync(body) };
    allCountriesSnapshotAt = now;
  }
  res.set('Cache-Control', 'public, max-age=0, s-maxage=15');
  res.set('Vary', 'Accept-Encoding');
  res.type('application/json');
  if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    res.set('Content-Encoding', 'gzip');
    return res.end(allCountriesSnapshot.gzip);
  }
  return res.end(allCountriesSnapshot.body);
});

const countrySet = new Set(countries);

app.get('/countryLocations/:country', (req, res) => {
  const country = req.params.country;
  res.set('Cache-Control', 'public, max-age=0, s-maxage=15');
  if (!countrySet.has(country)) {
    return res.status(404).json({ message: 'Country not found' });
  }
  const overrides = getOverrides();
  if (overrides[country]?.customCoordinates?.length) {
    const locations = shuffle([...overrides[country].customCoordinates])
      .slice(0, 1000)
      .map((loc) => ({
        ...mapWorldRow(loc),
        country,
      }));
    return res.json({ ready: locations.length > 0, locations });
  }
  const byCountry = getWorldByCountry()[country] || [];
  const locations = shuffle([...byCountry])
    .slice(0, 1000)
    .map((loc) => ({
      ...mapWorldRow(loc),
      country,
    }));
  return res.json({ ready: locations.length > 0, locations });
});

app.get('/chinaLocations', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=60, s-maxage=60');
  const pool = getChinaPool();
  res.json({
    ready: pool.length > 0,
    name: 'ChinaGuessr',
    official: true,
    maxDist: countryMaxDists.CN,
    locations: shuffle([...pool]).slice(0, 1000).map((l) => ({
      lat: l.lat,
      long: l.lng,
      panoId: l.panoId,
      country: l.country,
      provider: 'baidu',
    })),
  });
});

app.get('/mapLocations/:slug', async (req, res) => {
  const slug = req.params.slug;
  const map = await MapModel.findOne({ slug }).cache(10000, `mapLocations_${slug}`);
  res.set('Cache-Control', 'public, max-age=0, s-maxage=60');
  if (!map) {
    return res.status(404).json({ message: 'Map not found' });
  }
  return res.json({
    ready: true,
    locations: map.data,
    name: map.name,
    official: map.official,
    maxDist: map.maxDist,
  });
});

app.post('/mapPlay/:slug', async (req, res) => {
  const slug = req.params.slug;
  if (mongoose.connection.readyState === 1 && slug) {
    await MapModel.updateOne({ slug, accepted: true }, { $inc: { plays: 1 } }).catch(() => {});
  }
  return res.send('ok');
});

for (const [webPath, handler] of ENDPOINT_ROUTES) {
  app.all(webPath, (req, res) => {
    Promise.resolve(handler(req, res)).catch((err) => {
      console.error(`[vercel-api] handler crash on ${req.method} ${webPath}:`, err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Server error' });
      }
    });
  });
}

export default app;
