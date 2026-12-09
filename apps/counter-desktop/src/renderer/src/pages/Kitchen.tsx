import { api, mmss } from '../api';
import { usePoll, useTick } from '../hooks';
import { Banner, Empty } from '../ui';
import type { KitchenItem } from '../types';

const COLS = [
  { id: 'ACCEPTED', label: 'New' },
  { id: 'PREPARING', label: 'Preparing' },
  { id: 'READY', label: 'Ready (waiting for waiter)' },
  { id: 'SERVED', label: 'Served' },
] as const;

// Read-only monitor. Only Kitchen staff change item status.
export default function Kitchen() {
  const q = usePoll(() => api.get<KitchenItem[]>('/kitchen/queue'), 3000);
  useTick();
  const items = q.data ?? [];
  const late = items.filter((i) => i.isDelayed);

  return (
    <>
      {q.error && <Banner>{q.error}</Banner>}
      {late.length > 0 && <Banner>{late.length} item(s) are over their preparation target.</Banner>}
      {items.length === 0 && !q.error ? <Empty>Nothing in the kitchen right now</Empty> : (
        <div className="kcols">
          {COLS.map((c) => {
            const col = items.filter((i) => i.status === c.id);
            return (
              <div key={c.id} className="kcol">
                <h3><span>{c.label}</span><span className="muted">{col.length}</span></h3>
                {col.map((i) => {
                  const live = c.id === 'SERVED' ? i.elapsedSeconds : Math.floor((Date.now() - new Date(i.sentToKitchenAt).getTime()) / 1000);
                  return (
                    <div key={i.itemId} className={'kcard' + (i.isDelayed ? ' late' : '')}>
                      <b>{i.quantity} × {i.name}</b>
                      <span className="muted">#{i.orderNo} · {i.tableLabel}</span>
                      {i.specialInstructions && <div style={{ color: 'var(--amber)' }}>Note: {i.specialInstructions}</div>}
                      <div className="row spread muted"><span>{mmss(Math.max(0, live))}</span><span>target {i.prepTargetMinutes}m{i.isDelayed ? ' · LATE' : ''}</span></div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
