import type { SessionUser } from './types';

export interface Config { apiUrl: string; customerWebUrl: string }

export interface Desktop {
  platform: string;
  request(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<{ status: number; data: any }>;
  loginStart(code: string, username: string, password: string): Promise<{ status: number; data: any }>;
  newCaptcha(): Promise<{ status: number; data: any }>;
  otpSend(challengeId: string, captchaId: string, answer: string): Promise<{ status: number; data: any }>;
  otpVerify(challengeId: string, otp: string): Promise<{ ok: boolean; user?: SessionUser | null; status: number; data?: any }>;
  restore(): Promise<SessionUser | null>;
  logout(): Promise<void>;
  getConfig(): Promise<Config>;
  setConfig(cfg: Partial<Config>): Promise<{ ok: boolean; config?: Config; message?: string }>;
  onSessionExpired(cb: () => void): () => void;
}

declare global {
  interface Window { desktop: Desktop }
}
