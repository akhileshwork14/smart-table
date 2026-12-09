import { useState } from 'react';
import { api, errMsg } from '../api';
import { usePoll } from '../hooks';
import { Banner, Empty } from '../ui';
import type { HistoryRow, Unassigned, WaiterLoad } from '../types';

export default function Waiters() {
  const work = usePoll(() => api.get<WaiterLoad[]>('/assignments/workload'), 4000);
  const un = usePoll(() => api.get<Unassigned[]>('/assignments/unassigned'), 4000);
  const hist = usePoll(() => api.get<HistoryRow[]>('/assignments/history?limit=30'), 10000);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);

  async function assign(sessionId: string) {
    setErr(null);
    try { await api.post('/assignments/manual', { sessionId, waiterId: pick[sessionId], reason: 'Counter' }); }
    catch (e) { setErr(errMsg(e)); }
    work.reload(); un.reload(); hist.reload();
  }

  return (
    <>
      {(err || work.error) && <Banner>{err ?? work.error}</Banner>}
      <h3 style={{ marginBottom: 10 }}>Waiter workload</h3>
      {(work.data ?? []).length === 0 ? <Empty>No waiters yet. Add waiters in Staff.</Empty> : (
        <div className="workload">
          {work.data!.map((w) => (
            <div key={w.waiterId} className="card">
              <div className="row spread"><b>{w.fullName}</b><span className={`avail ${w.availability}`}>{w.availability.replace('_', ' ')}</span></div>
              <div style={{ fontSize: 26, fontWeight: 700, margin: '6px 0' }}>{w.activeTables}<span className="muted" style={{ fontSize: 13, fontWeight: 400 }}> active table{w.activeTables === 1 ? '' : 's'}</span></div>
              <div className="muted">{w.tables.map((t) => t.code).join(', ') || 'No tables'}</div>
            </div>
          ))}
        </div>
      )}

      <h3 style={{ margin: '8px 0 10px' }}>Tables waiting for a waiter</h3>
      {(un.data ?? []).length === 0 ? <p className="muted">None. Every occupied table has a waiter.</p> : (
        <table className="data" style={{ marginBottom: 20 }}>
          <tbody>
            {un.data!.map((u) => (
              <tr key={u.sessionId}>
                <td><b>{u.label}</b></td>
                <td style={{ width: 260 }}>
                  <select value={pick[u.sessionId] ?? ''} onChange={(e) => setPick({ ...pick, [u.sessionId]: e.target.value })}>
                    <option value="">Choose waiter…</option>
                    {(work.data ?? []).map((w) => <option key={w.waiterId} value={w.waiterId}>{w.fullName} ({w.activeTables})</option>)}
                  </select>
                </td>
                <td style={{ textAlign: 'right' }}><button className="btn primary sm" disabled={!pick[u.sessionId]} onClick={() => assign(u.sessionId)}>Assign</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3 style={{ margin: '8px 0 10px' }}>Assignment history</h3>
      {(hist.data ?? []).length === 0 ? <Empty>No assignments yet</Empty> : (
        <table className="data">
          <thead><tr><th>When</th><th>Table</th><th>From</th><th>To</th><th>Method</th><th>By</th></tr></thead>
          <tbody>
            {hist.data!.map((h) => (
              <tr key={h.id}>
                <td>{new Date(h.createdAt).toLocaleString()}</td><td>{h.tableCode}</td><td>{h.fromWaiter ?? '—'}</td><td>{h.toWaiter ?? '—'}</td>
                <td><span className="chip">{h.assignmentType}</span></td><td>{h.assignedBy ?? 'System'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
