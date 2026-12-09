import { useEffect, useState } from 'react';
import { api, errMsg } from '../api';
import { usePoll } from '../hooks';
import { Banner, Field, Toggle } from '../ui';
import type { Settings as SettingsT } from '../types';

export default function Settings() {
  const s = usePoll(() => api.get<SettingsT>('/settings'), 30000);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [prep, setPrep] = useState('15');
  const [apiUrl, setApiUrl] = useState('');
  const [webUrl, setWebUrl] = useState('');

  useEffect(() => { if (s.data) setPrep(String(s.data.defaultPrepTargetMinutes)); }, [s.data]);
  useEffect(() => { window.desktop.getConfig().then((c) => { setApiUrl(c.apiUrl); setWebUrl(c.customerWebUrl); }); }, []);

  async function save(body: Partial<SettingsT>) {
    try { await api.patch('/settings', body); setMsg({ kind: 'ok', text: 'Saved' }); } catch (e) { setMsg({ kind: 'error', text: errMsg(e) }); }
    s.reload();
  }
  async function saveLocal() {
    const r = await window.desktop.setConfig({ apiUrl, customerWebUrl: webUrl });
    setMsg(r.ok ? { kind: 'ok', text: 'Server settings saved. Sign out and in again to use a different server.' } : { kind: 'error', text: r.message ?? 'Invalid' });
  }

  return (
    <div style={{ maxWidth: 640 }}>
      {msg && <Banner kind={msg.kind}>{msg.text}</Banner>}
      {s.error && <Banner>{s.error}</Banner>}
      <div className="card" style={{ marginBottom: 16 }}>
        <h3>Restaurant</h3>
        <div className="row spread" style={{ marginBottom: 14 }}>
          <div><b>Waiters can accept orders</b><div className="muted">When off, only the Counter and Managers can accept or reject.</div></div>
          <Toggle checked={s.data?.waiterCanAcceptOrders ?? false} disabled={!s.data} onChange={(v) => save({ waiterCanAcceptOrders: v })} />
        </div>
        <div className="row">
          <div className="grow"><Field label="Default preparation target (minutes)" hint="Used when you add new menu items"><input type="number" min={1} max={240} value={prep} onChange={(e) => setPrep(e.target.value)} /></Field></div>
          <button className="btn" disabled={!s.data} onClick={() => save({ defaultPrepTargetMinutes: Number(prep) })}>Save</button>
        </div>
      </div>
      <div className="card">
        <h3>This computer</h3>
        <Field label="Server URL"><input value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} /></Field>
        <Field label="Customer web URL" hint="Used in table QR codes"><input value={webUrl} onChange={(e) => setWebUrl(e.target.value)} /></Field>
        <button className="btn" onClick={saveLocal}>Save</button>
      </div>
    </div>
  );
}
