import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { usePoll } from './hooks';
import type { Order, SessionUser } from './types';
import Dashboard from './pages/Dashboard';
import Orders from './pages/Orders';
import Kitchen from './pages/Kitchen';
import Tables from './pages/Tables';
import Menu from './pages/Menu';
import Staff from './pages/Staff';
import Waiters from './pages/Waiters';
import Settings from './pages/Settings';

const PAGES = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'orders', label: 'Orders' },
  { id: 'kitchen', label: 'Kitchen' },
  { id: 'waiters', label: 'Waiters & Assignment' },
  { id: 'tables', label: 'Tables' },
  { id: 'menu', label: 'Menu & Prices' },
  { id: 'staff', label: 'Staff' },
  { id: 'settings', label: 'Settings' },
] as const;
type PageId = (typeof PAGES)[number]['id'];

function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination); o.frequency.value = 880; g.gain.value = 0.15;
    o.start(); o.stop(ctx.currentTime + 0.25);
    setTimeout(() => ctx.close(), 500);
  } catch { /* audio unavailable */ }
}

export default function Shell({ user, onSignedOut }: { user: SessionUser; onSignedOut: () => void }) {
  const [page, setPage] = useState<PageId>('dashboard');
  const [restaurant, setRestaurant] = useState('');
  const pending = usePoll(() => api.get<Order[]>('/orders?status=PENDING_ACCEPTANCE'), 4000);
  const count = pending.data?.length ?? 0;
  const prev = useRef<number | null>(null);

  // Sound alert when a new order is waiting for acceptance.
  useEffect(() => {
    if (pending.data && prev.current !== null && count > prev.current) beep();
    if (pending.data) prev.current = count;
  }, [count, pending.data]);

  useEffect(() => { try { setRestaurant(localStorage.getItem('restaurantCode') ?? ''); } catch { /* ignore */ } }, []);

  async function signOut() { await window.desktop.logout(); onSignedOut(); }

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">Smart Table<small>{restaurant || 'Counter'}</small></div>
        <nav className="nav">
          {PAGES.map((p) => (
            <button key={p.id} className={page === p.id ? 'active' : ''} onClick={() => setPage(p.id)}>
              <span>{p.label}</span>
              {p.id === 'orders' && count > 0 && <span className="count">{count}</span>}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          Signed in as<br /><b>{user.fullName}</b>
          <button className="btn sm" onClick={signOut}>Sign out</button>
        </div>
      </aside>
      <main className="main">
        <div className="topbar">
          <h2>{PAGES.find((p) => p.id === page)!.label}</h2>
          <div className="live"><span className={'dot' + (pending.error ? ' off' : '')} />{pending.error ? 'Offline' : 'Live (updates every few seconds)'}</div>
        </div>
        <div className="content">
          {page === 'dashboard' && <Dashboard go={(p) => setPage(p as PageId)} />}
          {page === 'orders' && <Orders />}
          {page === 'kitchen' && <Kitchen />}
          {page === 'waiters' && <Waiters />}
          {page === 'tables' && <Tables />}
          {page === 'menu' && <Menu />}
          {page === 'staff' && <Staff />}
          {page === 'settings' && <Settings />}
        </div>
      </main>
    </div>
  );
}
