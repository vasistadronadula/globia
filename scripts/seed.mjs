#!/usr/bin/env node
// Seed the Neon Lakebase Postgres database with initial tables, indexes, and
// baseline rating config so Globia is ready to run.
// Usage:  node scripts/seed.mjs
//
// Requires: DATABASE_URL (and optionally DATABASE_URL_UNPOOLED) in .env.
// Safe to run multiple times -- idempotent DDL and upsert only.

import 'dotenv/config';
import mongoose from '../serverUtils/neonAdapter.js';
import { leaguesV2 } from '../components/utils/leagues.js';

// Import all models so ensureSchema creates every table and index.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modelsDir = path.join(root, 'models');
for (const file of fs.readdirSync(modelsDir).filter((f) => f.endsWith('.js')).sort()) {
  await import(pathToFileURL(path.join(modelsDir, file)).href);
}

import RatingConfig from '../models/RatingConfig.js';

async function seed() {
  const uri = process.env.DATABASE_URL || process.env.DATABASE_URL_UNPOOLED;
  if (!uri) {
    throw new Error('DATABASE_URL is not set. Add your Neon connection string to .env first.');
  }

  await mongoose.connect(uri);
  const host = (() => {
    try { return new URL(uri).host; } catch { return 'neon-postgres'; }
  })();
  console.log(`Connected to Neon Postgres (${host})`);

  const modelNames = Object.keys(mongoose.models).sort();
  console.log(`Ensured ${modelNames.length} tables and indexes.`);

  // Preserve any local changes to league thresholds on subsequent runs.
  await RatingConfig.updateOne(
    { key: 'leagues' },
    { $setOnInsert: { key: 'leagues', tiers: Object.values(leaguesV2), updatedAt: new Date() } },
    { upsert: true }
  );
  console.log('Seeded ratingconfigs baseline (leagues).');

  console.log('Done. You can run `pnpm dev` now.');
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
