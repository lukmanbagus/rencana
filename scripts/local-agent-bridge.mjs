#!/usr/bin/env node
/**
 * Rencana Local Agent CLI Bridge
 * Exposes a localhost-only HTTP bridge (default http://127.0.0.1:8788) so the Rencana Web UI
 * can invoke locally installed Agent CLIs (claude, codex, gemini, opencode, ollama, or custom).
 *
 * Usage:
 *   pnpm agent:bridge
 *   BRIDGE_PORT=8788 BRIDGE_TOKEN=secret node scripts/local-agent-bridge.mjs
 */

import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';

const PORT = Number(process.env.BRIDGE_PORT || 8788);
const HOST = '127.0.0.1';
const TOKEN = (process.env.BRIDGE_TOKEN || '').trim();
const TIMEOUT_MS = Number(process.env.BRIDGE_TIMEOUT_MS || 90_000);

const KNOWN_CLIS = ['claude', 'codex', 'gemini', 'opencode', 'ollama'];

function isBinaryAvailable(cmd) {
  const checker = process.platform === 'win32' ? 'where' : 'which';
  const res = spawnSync(checker, [cmd], { stdio: 'ignore' });
  return res.status === 0;
}

function detectClis() {
  return KNOWN_CLIS.filter(isBinaryAvailable);
}

function setCors(req, res) {
  const origin = req.headers.origin || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 512_000) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function buildCliInvocation(cliTool, prompt, model, customCommand) {
  switch (cliTool) {
    case 'claude': {
      const args = ['-p', prompt];
      if (model) args.push('--model', model);
      return { cmd: 'claude', args, stdin: null };
    }
    case 'codex': {
      const args = ['exec'];
      if (model) args.push('-m', model);
      args.push(prompt);
      return { cmd: 'codex', args, stdin: null };
    }
    case 'gemini': {
      const args = ['-p', prompt];
      if (model) args.push('-m', model);
      return { cmd: 'gemini', args, stdin: null };
    }
    case 'opencode': {
      const args = ['run', prompt];
      if (model) args.push('-m', model);
      return { cmd: 'opencode', args, stdin: null };
    }
    case 'ollama': {
      return { cmd: 'ollama', args: ['run', model || 'llama3.2'], stdin: prompt };
    }
    case 'custom': {
      const trimmed = String(customCommand || '').trim();
      if (!trimmed) throw new Error('Custom CLI command is required (e.g. "claude -p")');
      const parts = trimmed.split(/\s+/).filter(Boolean);
      const cmd = parts[0];
      const args = parts.slice(1);
      if (args.some((a) => a.includes('{{prompt}}'))) {
        return {
          cmd,
          args: args.map((a) => a.replaceAll('{{prompt}}', prompt)),
          stdin: null,
        };
      }
      return { cmd, args, stdin: prompt };
    }
    default:
      throw new Error(`Unsupported CLI tool: ${cliTool}`);
  }
}

function runLocalCli({ cliTool, prompt, model, customCommand }) {
  return new Promise((resolve, reject) => {
    let spec;
    try {
      spec = buildCliInvocation(cliTool, prompt, model, customCommand);
    } catch (err) {
      reject(err);
      return;
    }

    const started = Date.now();
    const child = spawn(spec.cmd, spec.args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: process.env,
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGTERM');
        reject(new Error(`Local CLI "${spec.cmd}" timed out after ${Math.round(TIMEOUT_MS / 1000)}s`));
      }
    }, TIMEOUT_MS);

    child.stdout.on('data', (d) => {
      stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`Could not launch "${spec.cmd}": ${err.message}. Is it installed in PATH?`));
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const output = stdout.trim();
      if (code !== 0 && !output) {
        reject(new Error(stderr.trim() || `CLI "${spec.cmd}" exited with code ${code}`));
        return;
      }
      resolve({
        text: output,
        cli: spec.cmd,
        latencyMs: Date.now() - started,
      });
    });

    if (spec.stdin !== null) {
      child.stdin.write(spec.stdin);
    }
    child.stdin.end();
  });
}

const server = http.createServer(async (req, res) => {
  setCors(req, res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (TOKEN) {
    const auth = req.headers.authorization || '';
    if (auth !== `Bearer ${TOKEN}`) {
      json(res, 401, { ok: false, error: 'Unauthorized: invalid bridge token' });
      return;
    }
  }

  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    const availableClis = detectClis();
    json(res, 200, {
      ok: true,
      service: 'rencana-local-agent-bridge',
      host: HOST,
      port: PORT,
      availableClis,
      timestamp: Date.now(),
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/generate') {
    try {
      const body = await readJson(req);
      const cliTool = String(body.cliTool || 'claude');
      const prompt = String(body.prompt || '').trim();
      const model = body.model ? String(body.model).trim() : '';
      const customCommand = body.customCommand ? String(body.customCommand).trim() : '';

      if (!prompt) {
        json(res, 400, { ok: false, error: 'prompt is required' });
        return;
      }

      const result = await runLocalCli({ cliTool, prompt, model, customCommand });
      json(res, 200, { ok: true, ...result });
    } catch (err) {
      json(res, 500, { ok: false, error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  json(res, 404, { ok: false, error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  const detected = detectClis();
  console.log(`\n⚡ Rencana Local Agent CLI Bridge running at http://${HOST}:${PORT}`);
  console.log(`   Detected local CLIs: ${detected.length ? detected.join(', ') : 'none found in PATH'}`);
  if (TOKEN) console.log('   Auth: Bearer token required (BRIDGE_TOKEN)');
  console.log('   Press Ctrl+C to stop.\n');
});
