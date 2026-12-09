import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { SessionUser } from './types';

// Tokens live in the OS keychain/keystore (SecureStore). The access token is also kept in memory.
const K_URL = 'st_api_url';
const K_REFRESH = 'st_refresh';

export const defaultUrl = Platform.OS === 'android' ? 'http://10.0.2.2:3000/v1' : 'http://localhost:3000/v1';

let apiUrl = defaultUrl;
let access: string | null = null;
let refresh: string | null = null;
let onExpired: () => void = () => {};
let refreshing: Promise<SessionUser | null> | null = null;

export const setExpiredHandler = (fn: () => void) => { onExpired = fn; };
export const getApiUrl = () => apiUrl;

export class ApiError extends Error {
  constructor(public status: number, public data: any) { super(message(data, status)); }
}
function message(d: any, status: number) {
  const m = d?.message;
  if (Array.isArray(m)) return m.join(', ');
  if (d?.issues?.length) return d.issues.map((i: any) => `${i.path}: ${i.message}`).join(', ');
  if (typeof m === 'string' && m) return m;
  if (status === 0) return 'Cannot reach the server. Check the Server URL and your connection.';
  if (status === 403) return 'You do not have permission to do that';
  if (status === 401) return 'Session expired, please sign in again';
  return `Request failed (${status})`;
}
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

export async function loadConfig() {
  try { apiUrl = (await SecureStore.getItemAsync(K_URL)) || defaultUrl; } catch { apiUrl = defaultUrl; }
  return apiUrl;
}
export async function saveApiUrl(url: string) {
  let u: URL;
  try { u = new URL(url.trim()); } catch { throw new Error('That is not a valid URL'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('URL must start with http:// or https://');
  apiUrl = u.toString().replace(/\/+$/, '');
  await SecureStore.setItemAsync(K_URL, apiUrl);
  return apiUrl;
}

async function raw(method: string, path: string, body?: unknown, token?: string | null) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    const res = await fetch(apiUrl + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
    clearTimeout(t);
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: res.status, data };
  } catch {
    return { status: 0, data: null };
  }
}

async function adopt(data: any): Promise<SessionUser | null> {
  if (!data?.accessToken || !data?.refreshToken || !data?.user) return null;
  access = data.accessToken; refresh = data.refreshToken;
  await SecureStore.setItemAsync(K_REFRESH, data.refreshToken);
  return data.user as SessionUser;
}
async function clear() {
  access = refresh = null;
  try { await SecureStore.deleteItemAsync(K_REFRESH); } catch {}
}

// Refresh tokens rotate and are single-use, so parallel 401s must share one refresh call.
function doRefresh(): Promise<SessionUser | null> {
  refreshing ??= (async () => {
    if (!refresh) return null;
    const r = await raw('POST', '/auth/refresh', { refreshToken: refresh });
    if (r.status === 200) return adopt(r.data);
    if (r.status === 401 || r.status === 403) { await clear(); onExpired(); }
    return null;
  })().finally(() => { refreshing = null; });
  return refreshing;
}

/** Called once at startup: resume a saved session if the refresh token is still valid. */
export async function restore(): Promise<SessionUser | null> {
  try { refresh = await SecureStore.getItemAsync(K_REFRESH); } catch { refresh = null; }
  if (!refresh) return null;
  return doRefresh();
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let r = await raw(method, path, body, access);
  if (r.status === 401 && refresh && (await doRefresh())) r = await raw(method, path, body, access);
  if (r.status >= 200 && r.status < 300) return r.data as T;
  throw new ApiError(r.status, r.data);
}
export const api = {
  get: <T>(p: string) => call<T>('GET', p),
  post: <T>(p: string, b?: unknown) => call<T>('POST', p, b ?? {}),
  patch: <T>(p: string, b: unknown) => call<T>('PATCH', p, b),
};

// ───────── sign-in ─────────
async function expect<T>(r: { status: number; data: any }): Promise<T> {
  if (r.status >= 200 && r.status < 300) return r.data as T;
  throw new ApiError(r.status, r.data);
}

/** Manager / Waiter: password only. */
export async function staffLogin(restaurantCode: string, username: string, password: string) {
  const user = await adopt(await expect(await raw('POST', '/auth/staff/login', { restaurantCode, username, password })));
  if (!user) throw new Error('Unexpected response from the server');
  return user;
}

// Owner (Counter): 3 steps, same as the desktop app.
export interface Captcha { id: string; svg: string; devAnswer?: string }
export interface OwnerStart { step: 'otp'; challengeId: string; maskedEmail: string; captcha: Captcha }
export interface OtpSent { sent: true; maskedEmail: string; expiresInSeconds: number; resendAfterSeconds: number; captcha: Captcha }

export const ownerStart = async (restaurantCode: string, username: string, password: string) =>
  expect<OwnerStart>(await raw('POST', '/auth/counter/login', { restaurantCode, username, password }));
export const newCaptcha = async () => expect<Captcha>(await raw('POST', '/auth/captcha', {}));
export const ownerSendOtp = async (challengeId: string, captchaId: string, captchaAnswer: string) =>
  expect<OtpSent>(await raw('POST', '/auth/counter/otp/send', { challengeId, captchaId, captchaAnswer }));
export async function ownerVerify(challengeId: string, otp: string) {
  const user = await adopt(await expect(await raw('POST', '/auth/counter/otp/verify', { challengeId, otp })));
  if (!user) throw new Error('Unexpected response from the server');
  return user;
}

export async function logout() {
  const t = refresh;
  await clear();
  if (t) await raw('POST', '/auth/logout', { refreshToken: t });
}

export const money = (minor: number) => '₹' + (minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function timeAgo(iso: string) {
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ago`;
}
