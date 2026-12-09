import { useState } from 'react';
import { api, errMsg, money, timeAgo } from '../api';
import { usePoll, useTick } from '../hooks';
import { Banner, Empty, Field, Modal, StatusChip } from '../ui';
import type { Order } from '../types';

const TABS = [
  { id: 'pending', label: 'Pending', match: ['PENDING_ACCEPTANCE'] },
  { id: 'active', label: 'Active', match: ['ACCEPTED', 'PREPARING', 'READY'] },
  { id: 'done', label: 'Completed', match: ['SERVED'] },
  { id: 'rejected', label: 'Rejected / Cancelled', match: ['REJECTED', 'CANCELLED'] },
] as const;

export default function Orders() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('pending');
  const [err, setErr] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Order | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const orders = usePoll(() => api.get<Order[]>('/orders'), 3000);
  useTick(10_000);

  const list = orders.data ?? [];
  const cur = TABS.find((t) => t.id === tab)!;
  const shown = list.filter((o) => (cur.match as readonly string[]).includes(o.status));

  async function accept(o: Order) {
    setBusy(o.id); setErr(null);
    try { await api.post(`/orders/${o.id}/accept`); } catch (e) { setErr(errMsg(e)); }
    setBusy(null); orders.reload();
  }

  return (
    <>
      {(err || orders.error) && <Banner>{err ?? orders.error}</Banner>}
      <div className="tabs">
        {TABS.map((t) => {
          const n = list.filter((o) => (t.match as readonly string[]).includes(o.status)).length;
          return <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>{t.label} ({n})</button>;
        })}
      </div>
      {shown.length === 0 ? <Empty>No orders here</Empty> : (
        <div className="orders">
          {shown.map((o) => (
            <div key={o.id} className={`kot ${o.status}`}>
              <div className="kot-head">
                <b>#{o.orderNo} · {o.tableLabel}</b>
                <span className="muted">{timeAgo(o.createdAt)}</span>
              </div>
              <div className="kot-items">
                {o.items.map((i) => (
                  <div key={i.id} className="kot-item">
                    <span>{i.quantity} × {i.name}{i.specialInstructions && <small>Note: {i.specialInstructions}</small>}</span>
                    <StatusChip status={i.status} />
                  </div>
                ))}
                {o.rejectReason && <p className="muted">Reason: {o.rejectReason}</p>}
              </div>
              <div className="kot-foot">
                <b>{money(o.totalMinor)}</b>
                {o.status === 'PENDING_ACCEPTANCE' ? (
                  <div className="row">
                    <button className="btn danger sm" disabled={busy === o.id} onClick={() => setRejecting(o)}>Reject</button>
                    <button className="btn green sm" disabled={busy === o.id} onClick={() => accept(o)}>Accept</button>
                  </div>
                ) : <StatusChip status={o.status} />}
              </div>
            </div>
          ))}
        </div>
      )}
      {rejecting && <RejectModal order={rejecting} onClose={() => { setRejecting(null); orders.reload(); }} />}
    </>
  );
}

function RejectModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    try { await api.post(`/orders/${order.id}/reject`, { reason }); onClose(); } catch (e) { setErr(errMsg(e)); setBusy(false); }
  }
  return (
    <Modal title={`Reject order #${order.orderNo}`} onClose={onClose}>
      {err && <Banner>{err}</Banner>}
      <Field label="Reason (shown to the customer)"><textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Item sold out" autoFocus /></Field>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn danger" disabled={busy || reason.trim().length < 3} onClick={submit}>Reject order</button>
      </div>
    </Modal>
  );
}
