import { app, safeStorage } from 'electron';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';

export interface Config { apiUrl: string; customerWebUrl: string }
export interface SessionUser { id: string; role: string; fullName: string; restaurantId: string }
export interface ApiResult { status: number; data: unknown }

const DEFAULTS: Config = { apiUrl: 'http://localhost:3000/v1', customerWebUrl: 'http://localhost:3000' };

/** A phone cannot open this computer's localhost. QR links use the LAN address instead. */
function phoneHost(url: string): string {
  let u: URL;
  try { u = new URL(url); } catch { return url; }
  if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') return url.replace(/\/+$/, '');
  let lan: string | null = null;
  for (const addrs of Object.values(networkInterfaces())) {
    for (const a of addrs ?? []) {
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal && !a.address.startsWith('169.254.')) lan = a.address;
    }
  }
  if (!lan) return url.replace(/\/+$/, '');
  u.hostname = lan;
  return u.toString().replace(/\/+$/, '');
}

// Tokens live only in this process. The renderer never sees them.
let accessToken: string | null = null;
let refreshToken: string | null = null;
let currentUser: SessionUser | null = null;
let notifyExpired: () => void = () => {};
let refreshing: Promise<boolean> | null = null;

export const onSessionExpired = (fn: () => void) => { notifyExpired = fn; };

const cfgPath = () => join(app.getPath('userData'), 'config.json');
const sessPath = () => join(app.getPath('userData'), 'session.bin');

// ───────── config ─────────
function isPrivateHost(h: string) {
  return h === 'localhost' || h === '127.0.0.1' || /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h);
}
function cleanUrl(value: unknown, label: string): string {
  let u: URL;
  try { u = new URL(String(value)); } catch { throw new Error(`${label} is not a valid URL`); }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && isPrivateHost(u.hostname))) {
    throw new Error(`${label} must use https (http is allowed only for localhost or a private network)`);
  }
  return u.toString().replace(/\/+$/, '');
}
export function getConfig(): Config {
  let cfg: Config;
  try { cfg = { ...DEFAULTS, ...JSON.parse(readFileSync(cfgPath(), 'utf8')) }; } catch { cfg = { ...DEFAULTS }; }
  return { ...cfg, customerWebUrl: phoneHost(cfg.customerWebUrl) };
}
export function setConfig(input: Partial<Config>): Config {
  const next = { ...getConfig() };
  if (input.apiUrl !== undefined) next.apiUrl = cleanUrl(input.apiUrl, 'Server URL');
  if (input.customerWebUrl !== undefined) next.customerWebUrl = cleanUrl(input.customerWebUrl, 'Customer web URL');
  writeFileSync(cfgPath(), JSON.stringify(next, null, 2));
  return next;
}

// ───────── session persistence (encrypted with the OS keychain: Keychain / DPAPI) ─────────
function persist() {
  if (!refreshToken || !safeStorage.isEncryptionAvailable()) return;
  writeFileSync(sessPath(), safeStorage.encryptString(refreshToken));
}
function clearSession(removeFile = true) {
  accessToken = refreshToken = null;
  currentUser = null;
  if (removeFile && existsSync(sessPath())) rmSync(sessPath());
}
function adopt(data: any): boolean {
  if (!data?.accessToken || !data?.refreshToken || data?.user?.role !== 'COUNTER') return false;
  accessToken = data.accessToken;
  refreshToken = data.refreshToken;
  currentUser = data.user;
  persist();
  return true;
}

// ───────── HTTP ─────────
async function send(method: string, path: string, body: unknown, token: string | null): Promise<ApiResult> {
  try {
    const res = await fetch(getConfig().apiUrl + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    let data: unknown = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: res.status, data };
  } catch {
    return { status: 0, data: { message: 'Cannot reach the server. Check your connection and the Server URL.' } };
  }
}

function refreshSession(): Promise<boolean> {
  // Single-flight: parallel 401s trigger one refresh, because refresh tokens rotate and can only be used once.
  refreshing ??= (async () => {
    if (!refreshToken) return false;
    const r = await send('POST', '/auth/refresh', { refreshToken }, null);
    if (r.status === 200 && adopt(r.data)) return true;
    if (r.status === 401 || r.status === 403) { clearSession(); notifyExpired(); }
    return false;
  })().finally(() => { refreshing = null; });
  return refreshing;
}

const PATH_OK = /^\/[A-Za-z0-9/_\-.?=&%:,]*$/;

export async function request(method: unknown, path: unknown, body?: unknown): Promise<ApiResult> {
  if (typeof method !== 'string' || !['GET', 'POST', 'PATCH'].includes(method)) throw new Error('Method not allowed');
  if (typeof path !== 'string' || !PATH_OK.test(path) || path.includes('..')) throw new Error('Bad path');
  if (path.startsWith('/auth') || path.startsWith('/platform') || path.startsWith('/public')) throw new Error('Path not allowed');
  if (!accessToken) return { status: 401, data: { message: 'Not signed in' } };
  const first = await send(method, path, body, accessToken);
  if (first.status === 401 && refreshToken && (await refreshSession())) return send(method, path, body, accessToken);
  return first;
}

const str = (v: unknown, max = 200): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

// Step 1: username + password. The server answers with a challenge and a captcha, never with tokens.
export async function loginStart(code: unknown, username: unknown, password: unknown): Promise<ApiResult> {
  if (!str(code, 40) || !str(username, 40) || !str(password, 128)) return { status: 400, data: { message: 'Fill in all fields' } };
  return send('POST', '/auth/counter/login', { restaurantCode: code, username, password }, null);
}

export async function newCaptcha(): Promise<ApiResult> {
  return send('POST', '/auth/captcha', {}, null);
}

// Step 2: solve the captcha and ask for the emailed code.
export async function otpSend(challengeId: unknown, captchaId: unknown, captchaAnswer: unknown): Promise<ApiResult> {
  if (!str(challengeId, 64) || !str(captchaId, 64) || !str(captchaAnswer, 10)) return { status: 400, data: { message: 'Enter the captcha text' } };
  return send('POST', '/auth/counter/otp/send', { challengeId, captchaId, captchaAnswer }, null);
}

// Step 3: enter the code. Only here do tokens arrive, and they stay in this process.
export async function otpVerify(challengeId: unknown, otp: unknown): Promise<{ ok: boolean; user?: SessionUser | null; status: number; data?: unknown }> {
  if (!str(challengeId, 64) || !str(otp, 6)) return { ok: false, status: 400, data: { message: 'Enter the 6-digit code' } };
  const r = await send('POST', '/auth/counter/otp/verify', { challengeId, otp }, null);
  if (r.status === 200 && adopt(r.data)) return { ok: true, user: currentUser, status: 200 };
  return { ok: false, status: r.status, data: r.data };
}

export async function restore() {
  if (!existsSync(sessPath()) || !safeStorage.isEncryptionAvailable()) return null;
  try { refreshToken = safeStorage.decryptString(readFileSync(sessPath())); } catch { clearSession(); return null; }
  return (await refreshSession()) ? currentUser : null;
}

export async function logout() {
  if (refreshToken) await send('POST', '/auth/logout', { refreshToken }, null);
  clearSession();
}
