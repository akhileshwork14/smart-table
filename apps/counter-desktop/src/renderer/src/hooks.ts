import { useCallback, useEffect, useRef, useState } from 'react';
import { errMsg } from './api';

/** Fetches now and then every `ms` while the window is visible. Realtime push replaces this in Phase 5. */
export function usePoll<T>(fn: () => Promise<T>, ms = 5000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef(fn);
  ref.current = fn;

  const reload = useCallback(async () => {
    try { setData(await ref.current()); setError(null); }
    catch (e) { setError(errMsg(e)); }
  }, []);

  useEffect(() => {
    reload();
    const id = setInterval(() => { if (!document.hidden) reload(); }, ms);
    return () => clearInterval(id);
  }, [reload, ms]);

  return { data, error, reload };
}

/** Re-renders every second so elapsed timers tick. */
export function useTick(ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => { const id = setInterval(() => set((n) => n + 1), ms); return () => clearInterval(id); }, [ms]);
}
