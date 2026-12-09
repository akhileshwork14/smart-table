import { contextBridge, ipcRenderer } from 'electron';

// The ONLY surface the web UI can use. No Node, no raw network, no tokens.
contextBridge.exposeInMainWorld('desktop', {
  platform: process.platform,
  request: (method: string, path: string, body?: unknown) => ipcRenderer.invoke('api:request', method, path, body),
  loginStart: (code: string, username: string, password: string) => ipcRenderer.invoke('auth:start', code, username, password),
  newCaptcha: () => ipcRenderer.invoke('auth:captcha'),
  otpSend: (challengeId: string, captchaId: string, answer: string) => ipcRenderer.invoke('auth:otp-send', challengeId, captchaId, answer),
  otpVerify: (challengeId: string, otp: string) => ipcRenderer.invoke('auth:otp-verify', challengeId, otp),
  restore: () => ipcRenderer.invoke('auth:restore'),
  logout: () => ipcRenderer.invoke('auth:logout'),
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (cfg: unknown) => ipcRenderer.invoke('config:set', cfg),
  onSessionExpired: (cb: () => void) => {
    const h = () => cb();
    ipcRenderer.on('session-expired', h);
    return () => ipcRenderer.removeListener('session-expired', h);
  },
});
