export class ApiError extends Error {
  constructor(public status: number, public data: any) {
    super(extractMessage(data, status));
  }
}

function extractMessage(data: any, status: number): string {
  const m = data?.message;
  if (Array.isArray(m)) return m.join(', ');
  if (data?.issues?.length) return data.issues.map((i: any) => `${i.path}: ${i.message}`).join(', ');
  if (typeof m === 'string' && m) return m;
  if (status === 403) return 'You do not have permission to do that';
  if (status === 401) return 'Session expired, please sign in again';
  return `Request failed (${status})`;
}

async function call<T>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<T> {
  const r = await window.desktop.request(method, path, body);
  if (r.status >= 200 && r.status < 300) return r.data as T;
  throw new ApiError(r.status, r.data);
}

export const api = {
  get: <T>(path: string) => call<T>('GET', path),
  post: <T>(path: string, body?: unknown) => call<T>('POST', path, body ?? {}),
  patch: <T>(path: string, body: unknown) => call<T>('PATCH', path, body),
};

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

export const money = (minor: number) =>
  '₹' + (minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function timeAgo(iso: string): string {
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ago`;
}

export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
