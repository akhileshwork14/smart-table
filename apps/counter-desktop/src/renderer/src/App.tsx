import { useEffect, useState } from 'react';
import Login from './Login';
import Shell from './Shell';
import type { SessionUser } from './types';

export default function App() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    window.desktop.restore().then((u) => setUser(u)).finally(() => setBooting(false));
    return window.desktop.onSessionExpired(() => setUser(null));
  }, []);

  if (booting) return <div className="login-wrap"><div className="login"><p>Loading…</p></div></div>;
  if (!user) return <Login onSignedIn={setUser} />;
  return <Shell user={user} onSignedOut={() => setUser(null)} />;
}
