#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const hasLocal = existsSync(resolve(ROOT, 'wrangler.local.jsonc'));
const cfgFlag = hasLocal ? '--config wrangler.local.jsonc' : '';

function run(cmd, input) {
  const res = spawnSync(cmd, { cwd: ROOT, shell: true, stdio: input ? ['pipe', 'inherit', 'inherit'] : 'inherit', input });
  if (res.status !== 0) process.exit(res.status || 1);
}

run('pnpm run build');
run(`npx wrangler d1 migrations apply rencana-db --remote ${cfgFlag}`, 'y\n');
run(`npx wrangler deploy ${cfgFlag}`);
