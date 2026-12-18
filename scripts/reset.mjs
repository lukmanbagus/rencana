#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const DB_NAME = 'rencana-db';
const BUCKET_NAME = 'rencana-files';

const args = new Set(process.argv.slice(2));
const isRemote = args.has('--remote');
const isFull = args.has('--full');
const isReinstall = args.has('--reinstall');
const autoYes = args.has('--yes');

const hasLocalCfg = existsSync(resolve(ROOT, 'wrangler.local.jsonc'));
const cfgFlag = hasLocalCfg ? '--config wrangler.local.jsonc' : '';

const ALL_TABLES = [
  'rate_limits',
  'notifications',
  'settings',
  'webhook_deliveries',
  'webhooks',
  'api_keys',
  'agent_runs',
  'agents',
  'saved_views',
  'activity',
  'attachments',
  'comments',
  'issue_relations',
  'issue_labels',
  'labels',
  'issues',
  'cycles',
  'states',
  'project_members',
  'projects',
  'invitations',
  'workspace_members',
  'workspaces',
  'login_codes',
  'sessions',
  'webauthn_challenges',
  'passkeys',
  'users',
  'd1_migrations',
];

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

async function confirm(promptText, expected) {
  if (autoYes) return true;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question(promptText)).trim();
    return answer === expected;
  } finally {
    rl.close();
  }
}

async function main() {
  if (!isRemote) {
    // --- LOCAL RESET ---
    console.log('\x1b[1mRencana — Local Reset\x1b[0m');
    step('Removing local .wrangler state...');
    const wranglerDir = resolve(ROOT, '.wrangler');
    if (existsSync(wranglerDir)) {
      rmSync(wranglerDir, { recursive: true, force: true });
    }
    ok('Cleared local D1 & R2 state.');

    step('Re-applying local D1 migrations...');
    run(`npx wrangler d1 migrations apply ${DB_NAME} --local`, { input: 'y\n' });
    ok('Local database is fresh! Run `pnpm dev` to start from the Setup Wizard.');
    return;
  }

  // --- REMOTE RESET / REINSTALL ---
  console.log('\x1b[1m\x1b[31mRencana — Remote Cloudflare Reset\x1b[0m');
  console.log(
    isFull
      ? `This will DELETE the Cloudflare Worker, D1 database (${DB_NAME}), R2 bucket (${BUCKET_NAME}), and wrangler.local.jsonc.`
      : `This will WIPE ALL DATA in remote D1 database (${DB_NAME}) and unlock the Setup Wizard again.`
  );

  const confirmed = await confirm('\nType RESET to continue (anything else to cancel): ', 'RESET');
  if (!confirmed) {
    console.log('Canceled. No changes were made.');
    process.exit(0);
  }

  if (isFull) {
    step('Deleting Cloudflare Worker...');
    run(`npx wrangler delete --force ${cfgFlag}`, { allowFail: true });
    step(`Deleting remote D1 database (${DB_NAME})...`);
    run(`npx wrangler d1 delete ${DB_NAME} --skip-confirmation`, { allowFail: true });
    step(`Deleting remote R2 bucket (${BUCKET_NAME})...`);
    run(`npx wrangler r2 bucket delete ${BUCKET_NAME}`, { allowFail: true });
    const localCfgPath = resolve(ROOT, 'wrangler.local.jsonc');
    if (existsSync(localCfgPath)) {
      rmSync(localCfgPath, { force: true });
      ok('Removed wrangler.local.jsonc.');
    }
    ok('Remote resources removed.');
  } else {
    step(`Dropping all tables in remote D1 (${DB_NAME})...`);
    const dropSql = ['PRAGMA foreign_keys = OFF;', ...ALL_TABLES.map((t) => `DROP TABLE IF EXISTS ${t};`), 'PRAGMA foreign_keys = ON;'].join(' ');
    run(`npx wrangler d1 execute ${DB_NAME} --remote ${cfgFlag} --command "${dropSql}"`);
    ok('Remote D1 wiped cleanly.');

    step('Re-applying remote D1 migrations...');
    run(`npx wrangler d1 migrations apply ${DB_NAME} --remote ${cfgFlag}`, { input: 'y\n' });
    ok('Fresh schema applied. Setup Wizard is now unlocked!');
  }

  if (isReinstall) {
    step('Running fresh deploy:init...');
    run('node scripts/deploy-init.mjs');
  }
}

main();
