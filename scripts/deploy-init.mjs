#!/usr/bin/env node
import { execSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const WRANGLER_TEMPLATE = resolve(ROOT, 'wrangler.jsonc');
const WRANGLER_LOCAL = resolve(ROOT, 'wrangler.local.jsonc');
const DB_NAME = 'rencana-db';
const BUCKET_NAME = 'rencana-files';
const CFG_FLAG = '--config wrangler.local.jsonc';

function step(msg) {
  console.log(`\n\x1b[33m▶\x1b[0m ${msg}`);
}

function ok(msg) {
  console.log(`\x1b[32m✓\x1b[0m ${msg}`);
}

function run(cmd, opts = {}) {
  const res = spawnSync(cmd, {
    cwd: ROOT,
    shell: true,
    stdio: opts.capture ? 'pipe' : 'inherit',
    encoding: 'utf-8',
    input: opts.input,
  });
  if (res.status !== 0 && !opts.allowFail) {
    if (opts.capture && res.stderr) console.error(res.stderr);
    process.exit(res.status || 1);
  }
  return res;
}

console.log('\x1b[1mRencana — One-Command Cloudflare Deployment\x1b[0m');

// 1. Check Cloudflare login
step('Checking Cloudflare authentication...');
const whoami = run('npx wrangler whoami', { capture: true, allowFail: true });
if (whoami.status !== 0 || /not authenticated|login/i.test(whoami.stdout + whoami.stderr)) {
  console.log('Opening Cloudflare login in your browser...');
  run('npx wrangler login');
} else {
  ok('Authenticated with Cloudflare.');
}

// 2. Ensure D1 database exists and write gitignored wrangler.local.jsonc
step(`Ensuring D1 database "${DB_NAME}" exists...`);
function findDbId() {
  const list = run('npx wrangler d1 list --json', { capture: true, allowFail: true });
  if (list.status === 0 && list.stdout) {
    try {
      const dbs = JSON.parse(list.stdout);
      const match = dbs.find((d) => d.name === DB_NAME);
      if (match?.uuid) return match.uuid;
    } catch {
      // ignore parse error
    }
  }
  return null;
}

let dbId = findDbId();
if (!dbId) {
  const created = run(`npx wrangler d1 create ${DB_NAME}`, { capture: true });
  const m = (created.stdout + created.stderr).match(/"database_id"\s*:\s*"([0-9a-f-]{36})"/i);
  dbId = m?.[1] || findDbId();
  if (!dbId) {
    console.error('Could not determine D1 database_id. Please check `npx wrangler d1 list`.');
    process.exit(1);
  }
  ok(`Created D1 database ${DB_NAME} (${dbId}).`);
} else {
  ok(`Using existing D1 database ${DB_NAME} (${dbId}).`);
}

const templateContent = readFileSync(WRANGLER_TEMPLATE, 'utf-8');
const localConfig = templateContent.replace(/"database_id"\s*:\s*"[^"]*"/, `"database_id": "${dbId}"`);
writeFileSync(WRANGLER_LOCAL, localConfig, 'utf-8');
ok('Wrote gitignored wrangler.local.jsonc (wrangler.jsonc stays untouched).');

// 3. Ensure R2 bucket exists
step(`Ensuring R2 bucket "${BUCKET_NAME}" exists...`);
const r2 = run(`npx wrangler r2 bucket create ${BUCKET_NAME}`, { capture: true, allowFail: true });
if (r2.status === 0) {
  ok(`Created R2 bucket ${BUCKET_NAME}.`);
} else if (/already exists/i.test(r2.stdout + r2.stderr)) {
  ok(`Using existing R2 bucket ${BUCKET_NAME}.`);
} else {
  console.warn('Note: R2 bucket check returned:', (r2.stderr || r2.stdout || '').trim());
  console.warn('Make sure R2 is enabled in your Cloudflare Dashboard (free tier supported).');
}

// 4. Build frontend SPA
step('Building Rencana web app...');
run('pnpm run build');
ok('Web bundle built.');

// 5. Apply remote D1 migrations
step('Applying remote D1 migrations...');
run(`npx wrangler d1 migrations apply ${DB_NAME} --remote ${CFG_FLAG}`, { input: 'y\n' });
ok('Remote D1 migrations applied.');

// 6. Deploy Worker
step('Deploying Worker to Cloudflare...');
run(`npx wrangler deploy ${CFG_FLAG}`);
ok('Worker deployed.');

// 7. Auto-generate & set production secrets if missing (no .env file needed!)
step('Configuring Cloudflare Secrets (SESSION_SECRET & ENCRYPTION_KEY)...');
let existingSecrets = new Set();
try {
  const secList = execSync(`npx wrangler secret list --format json ${CFG_FLAG}`, {
    cwd: ROOT,
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const parsed = JSON.parse(secList);
  for (const s of parsed) {
    if (s?.name) existingSecrets.add(s.name);
  }
} catch {
  // proceed to set both if list fails
}

const secretsToSet = {};
if (!existingSecrets.has('SESSION_SECRET')) {
  secretsToSet.SESSION_SECRET = randomBytes(32).toString('hex');
}
if (!existingSecrets.has('ENCRYPTION_KEY')) {
  secretsToSet.ENCRYPTION_KEY = randomBytes(32).toString('hex');
}

if (Object.keys(secretsToSet).length > 0) {
  run(`npx wrangler secret bulk ${CFG_FLAG}`, { input: JSON.stringify(secretsToSet) });
  ok(`Generated & stored secrets in Cloudflare: ${Object.keys(secretsToSet).join(', ')}.`);
} else {
  ok('Secrets SESSION_SECRET and ENCRYPTION_KEY are already configured.');
}

console.log('\n\x1b[32m\x1b[1mDone! Rencana is live on Cloudflare.\x1b[0m');
console.log('Open your deployed *.workers.dev URL (or custom domain) to complete the one-time Setup Wizard.\n');
