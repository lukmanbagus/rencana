#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');

const res = spawnSync(
  'npx',
  ['wrangler', 'd1', 'migrations', 'apply', 'rencana-db', '--local', '--persist-to', '.wrangler/state'],
  {
    cwd: ROOT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, CI: 'true' },
  }
);

process.exit(res.status ?? 1);
