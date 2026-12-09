import { app, BrowserWindow, ipcMain, session } from 'electron';
import { join } from 'node:path';
import * as bridge from './api';

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 1100,
    minHeight: 700,
    title: 'Smart Table Counter',
    backgroundColor: '#f3f4f6',
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  bridge.onSessionExpired(() => { if (!win.isDestroyed()) win.webContents.send('session-expired'); });

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  else win.loadFile(join(__dirname, '../renderer/index.html'));
}

// One window only; a second launch focuses the first.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });

  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));

    ipcMain.handle('api:request', (_e, method, path, body) => bridge.request(method, path, body));
    ipcMain.handle('auth:start', (_e, code, user, pass) => bridge.loginStart(code, user, pass));
    ipcMain.handle('auth:captcha', () => bridge.newCaptcha());
    ipcMain.handle('auth:otp-send', (_e, cid, capId, ans) => bridge.otpSend(cid, capId, ans));
    ipcMain.handle('auth:otp-verify', (_e, cid, otp) => bridge.otpVerify(cid, otp));
    ipcMain.handle('auth:restore', () => bridge.restore());
    ipcMain.handle('auth:logout', () => bridge.logout());
    ipcMain.handle('config:get', () => bridge.getConfig());
    ipcMain.handle('config:set', (_e, cfg) => {
      try { return { ok: true, config: bridge.setConfig(cfg ?? {}) }; }
      catch (e) { return { ok: false, message: (e as Error).message }; }
    });

    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });

  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
