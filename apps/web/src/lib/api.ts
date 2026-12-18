export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  const isForm = init?.body instanceof FormData;
  const headers: Record<string, string> = isForm ? {} : { 'Content-Type': 'application/json' };
  const res = await fetch(path, {
    credentials: 'include',
    ...init,
    headers: {
      ...headers,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function initials(name?: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function formatShortDate(epoch?: number | null): string {
  if (!epoch) return '—';
  return new Date(epoch).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function avatarUrlFor(userId?: string | null, avatarKey?: string | null): string | null {
  if (!userId || !avatarKey) return null;
  return `/api/auth/avatar/${encodeURIComponent(userId)}?v=${encodeURIComponent(avatarKey)}`;
}
