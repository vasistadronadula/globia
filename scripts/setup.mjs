#!/usr/bin/env node
// One-command setup for Globia developers and coding agents.
// Usage:  node scripts/setup.mjs
//
// What it does:
//   1. Checks Node >= 20
//   2. Installs dependencies (pnpm@9.15.9)
//   3. Copies .env.example to .env (if .env doesn't exist)
//   4. Seeds the Neon Lakebase Postgres schema & baseline config (if DATABASE_URL is set)
//
// After this, run `pnpm dev` and open http://localhost:3000.

import { execSync } from 'child_process';
import { existsSync, copyFileSync, readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

function run(cmd, opts = {}) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { stdio: 'inherit', cwd: root, ...opts });
}

// ── 1. Node version ─────────────────────────────────────────────────
const major = Number(process.version.slice(1).split('.')[0]);
if (major < 20) {
  console.error(`Node ${process.version} detected. Node 20+ is required.`);
  process.exit(1);
}
console.log(`Node ${process.version} OK`);

// ── 2. Install dependencies ─────────────────────────────────────────
console.log('\nInstalling dependencies...');
run('npx -y pnpm@9.15.9 install');

// ── 3. Copy .env ────────────────────────────────────────────────────
const envPath = resolve(root, '.env');
const examplePath = resolve(root, '.env.example');
if (existsSync(envPath)) {
  console.log('\n.env already exists, skipping copy.');
} else {
  copyFileSync(examplePath, envPath);
  console.log('\nCopied .env.example to .env');
  console.log('NOTE: Edit .env to add your Neon DATABASE_URL and Google OAuth credentials.');
}

// ── 4. Seed database ────────────────────────────────────────────────
const envText = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';
const hasDbUrl = /^DATABASE_URL=.+/m.test(envText) && !/your-neon-host/.test(envText);
if (hasDbUrl) {
  console.log('\nInitializing Neon Postgres tables and seeding baseline data...');
  run('node scripts/seed.mjs');
} else {
  console.log('\nSkipping seed: set DATABASE_URL in .env to your Neon Postgres URL, then run `node scripts/seed.mjs`.');
}

console.log('\n──────────────────────────────────────');
console.log('Setup complete! Run:  pnpm dev');
console.log('Then open:  http://localhost:3000');
console.log('──────────────────────────────────────\n');
