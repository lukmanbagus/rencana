import type { EmailProvider } from '@rencana/shared';
import type { Env } from '../types';
import { decryptSecret, encryptSecret } from './crypto';

export interface EmailConfig {
  provider: EmailProvider;
  apiKey?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpUsername?: string;
  smtpPassword?: string;
  smtpEncryption?: 'tls' | 'starttls';
  fromName: string;
  fromEmail: string;
  replyTo?: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

const EMAIL_SETTINGS_KEY = 'email_config';

function getEncryptionKey(env: Env): string {
  return env.ENCRYPTION_KEY || env.SESSION_SECRET || 'rencana-default-dev-key-change-in-prod';
}

export async function loadEmailConfig(env: Env): Promise<EmailConfig | null> {
  const row = await env.DB.prepare('SELECT value, is_encrypted FROM settings WHERE key = ?')
    .bind(EMAIL_SETTINGS_KEY)
    .first<{ value: string; is_encrypted: number }>();

  if (row) {
    try {
      const raw = row.is_encrypted ? await decryptSecret(row.value, getEncryptionKey(env)) : row.value;
      return JSON.parse(raw) as EmailConfig;
    } catch {
      return null;
    }
  }

  // Fallback to Cloudflare env/secrets (PRD EML-6)
  if (env.EMAIL_PROVIDER && env.EMAIL_API_KEY && env.EMAIL_FROM) {
    return {
      provider: env.EMAIL_PROVIDER as EmailProvider,
      apiKey: env.EMAIL_API_KEY,
      fromEmail: env.EMAIL_FROM,
      fromName: env.EMAIL_FROM_NAME || env.APP_NAME || 'Rencana',
    };
  }
  return null;
}

export async function saveEmailConfig(env: Env, config: EmailConfig, updatedBy: string): Promise<void> {
  const existing = await loadEmailConfig(env);
  const merged: EmailConfig = {
    ...config,
    apiKey: config.apiKey && !config.apiKey.includes('••••') ? config.apiKey : existing?.apiKey,
    smtpPassword:
      config.smtpPassword && !config.smtpPassword.includes('••••') ? config.smtpPassword : existing?.smtpPassword,
  };
  const encrypted = await encryptSecret(JSON.stringify(merged), getEncryptionKey(env));
  await env.DB.prepare(
    `INSERT INTO settings (key, value, is_encrypted, updated_by, updated_at)
     VALUES (?, ?, 1, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, is_encrypted = 1, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
  )
    .bind(EMAIL_SETTINGS_KEY, encrypted, updatedBy, Date.now())
    .run();
}

export function maskEmailConfig(cfg: EmailConfig | null): Record<string, unknown> | null {
  if (!cfg) return null;
  return {
    provider: cfg.provider,
    hasApiKey: Boolean(cfg.apiKey),
    apiKeyMasked: cfg.apiKey ? `${cfg.apiKey.slice(0, 4)}••••••••${cfg.apiKey.slice(-4)}` : '',
    smtpHost: cfg.smtpHost || '',
    smtpPort: cfg.smtpPort || 587,
    smtpUsername: cfg.smtpUsername || '',
    hasSmtpPassword: Boolean(cfg.smtpPassword),
    smtpEncryption: cfg.smtpEncryption || 'starttls',
    fromName: cfg.fromName,
    fromEmail: cfg.fromEmail,
    replyTo: cfg.replyTo || '',
  };
}

export async function sendEmail(
  env: Env,
  msg: EmailMessage,
  overrideConfig?: EmailConfig
): Promise<{ ok: boolean; provider: string; latencyMs: number; error?: string; emergencyLogged?: boolean }> {
  const started = Date.now();
  const cfg = overrideConfig || (await loadEmailConfig(env));

  if (!cfg) {
    // PRD EML-9: Emergency mode logs OTP/email cleanly to Worker Logs when email isn't configured yet
    console.log(`[RENCANA EMAIL EMERGENCY LOG] To: ${msg.to} | Subject: ${msg.subject}\n${msg.text}`);
    return {
      ok: true,
      provider: 'console-emergency',
      latencyMs: Date.now() - started,
      emergencyLogged: true,
    };
  }

  try {
    if (cfg.provider === 'resend') {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: `${cfg.fromName} <${cfg.fromEmail}>`,
          to: [msg.to],
          reply_to: cfg.replyTo || undefined,
          subject: msg.subject,
          html: msg.html,
          text: msg.text,
        }),
      });
      if (!res.ok) {
        const errBody = await res.text();
        return { ok: false, provider: 'resend', latencyMs: Date.now() - started, error: `Resend ${res.status}: ${errBody}` };
      }
      return { ok: true, provider: 'resend', latencyMs: Date.now() - started };
    }

    if (cfg.provider === 'brevo') {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': cfg.apiKey || '',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: cfg.fromName, email: cfg.fromEmail },
          to: [{ email: msg.to }],
          replyTo: cfg.replyTo ? { email: cfg.replyTo } : undefined,
          subject: msg.subject,
          htmlContent: msg.html,
          textContent: msg.text,
        }),
      });
      if (!res.ok) {
        const errBody = await res.text();
        return { ok: false, provider: 'brevo', latencyMs: Date.now() - started, error: `Brevo ${res.status}: ${errBody}` };
      }
      return { ok: true, provider: 'brevo', latencyMs: Date.now() - started };
    }

    if (cfg.provider === 'smtp') {
      if (!cfg.smtpHost || !cfg.smtpPort) {
        return { ok: false, provider: 'smtp', latencyMs: Date.now() - started, error: 'SMTP host and port are required' };
      }
      if (cfg.smtpPort === 25) {
        return {
          ok: false,
          provider: 'smtp',
          latencyMs: Date.now() - started,
          error: 'Port 25 is blocked on Cloudflare Workers. Use port 465 (TLS) or 587 (STARTTLS).',
        };
      }
      await sendViaSmtpSocket(cfg, msg);
      return { ok: true, provider: 'smtp', latencyMs: Date.now() - started };
    }

    return { ok: false, provider: cfg.provider, latencyMs: Date.now() - started, error: 'Unsupported email provider' };
  } catch (err) {
    return {
      ok: false,
      provider: cfg.provider,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

async function sendViaSmtpSocket(cfg: EmailConfig, msg: EmailMessage): Promise<void> {
  // Dynamic import so local Node/Vitest tests don't fail on cloudflare:sockets
  const { connect } = (await import('cloudflare:sockets' as string)) as {
    connect: (addr: { hostname: string; port: number }, opts?: { secureTransport?: string }) => {
      readable: ReadableStream<Uint8Array>;
      writable: WritableStream<Uint8Array>;
      close: () => Promise<void>;
    };
  };

  const secureTransport = cfg.smtpEncryption === 'tls' || cfg.smtpPort === 465 ? 'on' : 'starttls';
  const socket = connect({ hostname: cfg.smtpHost!, port: cfg.smtpPort! }, { secureTransport });
  const reader = socket.readable.getReader();
  const writer = socket.writable.getWriter();
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  const readResp = async () => {
    const { value } = await reader.read();
    return value ? dec.decode(value) : '';
  };
  const cmd = async (line: string) => {
    await writer.write(enc.encode(`${line}\r\n`));
    return readResp();
  };

  try {
    await readResp(); // 220 banner
    await cmd(`EHLO rencana.local`);
    if (cfg.smtpUsername && cfg.smtpPassword) {
      await cmd('AUTH LOGIN');
      await cmd(btoa(cfg.smtpUsername));
      const authResp = await cmd(btoa(cfg.smtpPassword));
      if (!authResp.startsWith('235')) throw new Error(`SMTP auth failed: ${authResp.trim()}`);
    }
    await cmd(`MAIL FROM:<${cfg.fromEmail}>`);
    await cmd(`RCPT TO:<${msg.to}>`);
    await cmd('DATA');
    const mime = [
      `From: ${cfg.fromName} <${cfg.fromEmail}>`,
      `To: <${msg.to}>`,
      `Subject: ${msg.subject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8',
      '',
      msg.text,
      '.',
    ].join('\r\n');
    const dataResp = await cmd(mime);
    if (!dataResp.startsWith('250')) throw new Error(`SMTP delivery failed: ${dataResp.trim()}`);
    await cmd('QUIT');
  } finally {
    reader.releaseLock();
    writer.releaseLock();
    await socket.close();
  }
}

export function renderOtpEmail(code: string, locale = 'en', appName = 'Rencana'): EmailMessage {
  if (locale === 'id') {
    return {
      to: '',
      subject: `[${appName}] Kode login Anda: ${code}`,
      text: `Kode OTP login Anda adalah: ${code}\n\nBerlaku selama 10 menit. Abaikan email ini jika Anda tidak memintanya.`,
      html: `<div style="font-family:Inter,sans-serif;max-width:440px;margin:0 auto;padding:24px"><h2 style="color:#111827">Masuk ke ${appName}</h2><p style="color:#4B5563">Gunakan kode 6 digit berikut untuk masuk:</p><div style="font-size:32px;font-weight:700;letter-spacing:8px;background:#F3F1EE;padding:16px;border-radius:14px;text-align:center;color:#D14200">${code}</div><p style="color:#6B7280;font-size:12px;margin-top:16px">Berlaku 10 menit.</p></div>`,
    };
  }
  return {
    to: '',
    subject: `[${appName}] Your sign-in code: ${code}`,
    text: `Your one-time sign-in code is: ${code}\n\nThis code expires in 10 minutes. Ignore this email if you didn't request it.`,
    html: `<div style="font-family:Inter,sans-serif;max-width:440px;margin:0 auto;padding:24px"><h2 style="color:#111827">Sign in to ${appName}</h2><p style="color:#4B5563">Enter this 6-digit code to continue:</p><div style="font-size:32px;font-weight:700;letter-spacing:8px;background:#F3F1EE;padding:16px;border-radius:14px;text-align:center;color:#D14200">${code}</div><p style="color:#6B7280;font-size:12px;margin-top:16px">Expires in 10 minutes.</p></div>`,
  };
}

export function renderInviteEmail(
  workspaceName: string,
  inviterName: string,
  role: string,
  inviteUrl: string,
  locale = 'en'
): EmailMessage {
  if (locale === 'id') {
    return {
      to: '',
      subject: `Undangan bergabung ke workspace ${workspaceName}`,
      text: `${inviterName} mengundang Anda bergabung ke ${workspaceName} sebagai ${role}.\n\nTerima undangan: ${inviteUrl}`,
      html: `<div style="font-family:Inter,sans-serif;max-width:480px;margin:0 auto;padding:24px"><h2>Undangan ke ${workspaceName}</h2><p>${inviterName} mengundang Anda sebagai <b>${role}</b>.</p><a href="${inviteUrl}" style="display:inline-block;background:#D14200;color:#fff;padding:12px 24px;border-radius:999px;text-decoration:none;font-weight:600">Terima Undangan</a></div>`,
    };
  }
  return {
    to: '',
    subject: `You're invited to join ${workspaceName} on Rencana`,
    text: `${inviterName} invited you to join ${workspaceName} as ${role}.\n\nAccept invitation: ${inviteUrl}`,
    html: `<div style="font-family:Inter,sans-serif;max-width:480px;margin:0 auto;padding:24px"><h2>Join ${workspaceName}</h2><p>${inviterName} invited you as <b>${role}</b>.</p><a href="${inviteUrl}" style="display:inline-block;background:#D14200;color:#fff;padding:12px 24px;border-radius:999px;text-decoration:none;font-weight:600">Accept Invitation</a></div>`,
  };
}
