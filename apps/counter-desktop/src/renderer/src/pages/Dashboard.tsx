import { useState } from 'react';
import { api, errMsg, money } from '../api';
import { usePoll } from '../hooks';
import { Banner, Empty, Modal, StatusChip } from '../ui';
import type { Order, TableRow, Unassigned, WaiterLoad } from '../types';

const LIVE = new Set(['PENDING_ACCEPTANCE', 'ACCEPTED', 'PREPARING', 'READY']);

export default function Dashboard({ go }: { go: (page: string) => void }) {
  const tables = usePoll(() => api.get<TableRow[]>('/tables'), 4000);
  const orders = usePoll(() => api.get<Order[]>('/orders'), 4000);
  const waiters = usePoll(() => api.get<WaiterLoad[]>('/assignments/workload'), 6000);
  const [open, setOpen] = useState<TableRow | null>(null);

  const t = (tables.data ?? []).filter((x) => x.isActive);
  const o = orders.data ?? [];
  const count = (s: string[]) => o.filter((x) => s.includes(x.status)).length;
  const servedValue = o.filter((x) => x.status === 'SERVED').reduce((n, x) => n + x.totalMinor, 0);
  const waiterName = (id?: string | null) => waiters.data?.find((w) => w.waiterId === id)?.fullName;

  const sessionTotal = (sessionId?: string | null) =>
    o.filter((x) => x.sessionId === sessionId && x.status !== 'REJECTED' && x.status !== 'CANCELLED').reduce((n, x) => n + x.totalMinor, 0);

  return (
    <>
      {(tables.error || orders.error) && <Banner>{tables.error ?? orders.error}</Banner>}
      <div className="stats">
        <div className="stat"><span>Total tables</span><b>{t.length}</b></div>
        <div className="stat green"><span>Available</span><b>{t.filter((x) => x.state === 'AVAILABLE').length}</b></div>
        <div className="stat accent"><span>Occupied</span><b>{t.filter((x) => x.state === 'OCCUPIED').length}</b></div>
        <div className="stat blue"><span>Reserved</span><b>{t.filter((x) => x.state === 'RESERVED').length}</b></div>
        <div className="stat amber"><span>Pending orders</span><b>{count(['PENDING_ACCEPTANCE'])}</b></div>
        <div className="stat accent"><span>Active orders</span><b>{count(['ACCEPTED', 'PREPARING', 'READY'])}</b></div>
        <div className="stat"><span>Preparing</span><b>{count(['PREPARING'])}</b></div>
        <div className="stat green"><span>Ready</span><b>{count(['READY'])}</b></div>
        <div className="stat"><span>Completed</span><b>{count(['SERVED'])}</b></div>
        <div className="stat green"><span>Served order value</span><b>{money(servedValue)}</b></div>
      </div>
      <p className="muted" style={{ marginTop: -8 }}>
        Payments and tax-inclusive sales reports are not built yet. The value above is the total of served orders (latest 200 orders).
      </p>

      <div className="row spread" style={{ margin: '14px 0 4px' }}>
        <h3>Floor view</h3>
        <button className="btn sm" onClick={() => go('orders')}>Go to orders</button>
      </div>
      <div className="legend">
        <span><i style={{ background: '#bbf7d0' }} />Available</span>
        <span><i style={{ background: '#fdba74' }} />Occupied</span>
        <span><i style={{ background: '#bfdbfe' }} />Reserved</span>
        <span>Dot = table LED (red steady: idle, blinking: preparing, green: ready/served)</span>
      </div>
      {t.length === 0 ? <Empty>No tables yet. Add tables in the Tables page.</Empty> : (
        <div className="floor">
          {t.map((x) => {
            const live = o.filter((y) => y.sessionId === x.sessionId && LIVE.has(y.status)).length;
            return (
              <button key={x.id} className={`tbl ${x.state}`} onClick={() => setOpen(x)}>
                <span className={`led ${x.led}`} />
                <div className="name">{x.label}</div>
                <div className="meta">{x.state === 'OCCUPIED' ? (waiterName(x.waiterId) ?? '') : `${x.capacity} seats`}</div>
                {x.state === 'OCCUPIED' && <>
                  <div className="amt">{money(sessionTotal(x.sessionId))}</div>
                  <div className="meta">{live} live order{live === 1 ? '' : 's'}</div>
                  {!x.waiterId && <span className="flag">No waiter</span>}
                </>}
              </button>
            );
          })}
        </div>
      )}
      {open && <TableModal table={open} orders={o} waiters={waiters.data ?? []} onClose={() => { setOpen(null); tables.reload(); orders.reload(); waiters.reload(); }} />}
    </>
  );
}

function TableModal({ table, orders, waiters, onClose }: { table: TableRow; orders: Order[]; waiters: WaiterLoad[]; onClose: () => void }) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState('');
  const mine = orders.filter((x) => x.sessionId === table.sessionId);
  const unassigned = useUnassignedCheck();

  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setErr(null);
    try { await fn(); onClose(); } catch (e) { setErr(errMsg(e)); setBusy(false); }
  }

  return (
    <Modal title={table.label} onClose={onClose} wide>
      {err && <Banner>{err}</Banner>}
      {table.state !== 'OCCUPIED' ? <Empty>No active session. A session starts when a customer scans this table's QR code.</Empty> : (
        <>
          <div className="row wrap" style={{ marginBottom: 14 }}>
            <span className="muted">Waiter:</span>
            <b>{waiters.find((w) => w.waiterId === table.waiterId)?.fullName ?? 'Unassigned'}</b>
            {table.assignmentType && <span className="chip">{table.assignmentType}</span>}
            <span className="grow" />
            <select value={pick} onChange={(e) => setPick(e.target.value)} style={{ width: 230 }}>
              <option value="">Assign / reassign to…</option>
              {waiters.filter((w) => w.waiterId !== table.waiterId).map((w) => (
                <option key={w.waiterId} value={w.waiterId}>{w.fullName} ({w.activeTables} tables, {w.availability.toLowerCase()})</option>
              ))}
            </select>
            <button className="btn primary" disabled={!pick || busy}
              onClick={() => run(() => api.post('/assignments/manual', { sessionId: table.sessionId, waiterId: pick, reason: 'Counter' }))}>Assign</button>
          </div>
          {unassigned}
          <h3 style={{ margin: '8px 0' }}>Orders</h3>
          {mine.length === 0 ? <Empty>No orders yet</Empty> : mine.map((x) => (
            <div key={x.id} className="card" style={{ marginBottom: 8 }}>
              <div className="row spread"><b>Order #{x.orderNo}</b><StatusChip status={x.status} /></div>
              {x.items.map((i) => <div key={i.id} className="row spread"><span>{i.quantity} × {i.name}</span><StatusChip status={i.status} /></div>)}
              <div className="row spread" style={{ marginTop: 6 }}><span className="muted">Total</span><b>{money(x.totalMinor)}</b></div>
            </div>
          ))}
          <div className="modal-actions">
            <button className="btn danger" disabled={busy}
              onClick={() => { if (window.confirm(`Close ${table.label}? Unaccepted orders will be cancelled.`)) run(() => api.post(`/sessions/${table.sessionId}/close`)); }}>
              Close table
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}

// Small hint shown when some tables currently have no waiter at all.
function useUnassignedCheck() {
  const u = usePoll(() => api.get<Unassigned[]>('/assignments/unassigned'), 8000);
  if (!u.data?.length) return null;
  return <Banner kind="info">{u.data.length} table(s) are waiting for a waiter. A waiter marking themselves available picks them up, or assign one manually.</Banner>;
}
