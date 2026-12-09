import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { errMsg } from './api';

/** Polls while the app is in the foreground. Realtime (Socket.IO / push) arrives in Phase 5. */
export function usePoll<T>(fn: () => Promise<T>, ms = 4000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const ref = useRef(fn); ref.current = fn;

  const load = useCallback(async () => {
    try { setData(await ref.current()); setError(null); }
    catch (e) { setError(errMsg(e)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    load();
    let timer: ReturnType<typeof setInterval> | null = setInterval(load, ms);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') { load(); if (!timer) timer = setInterval(load, ms); }
      else if (timer) { clearInterval(timer); timer = null; }
    });
    return () => { if (timer) clearInterval(timer); sub.remove(); };
  }, [load, ms]);

  return { data, error, loading, reload: load };
}
