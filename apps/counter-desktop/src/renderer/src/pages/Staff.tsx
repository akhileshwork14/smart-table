import { useState } from 'react';
import { api, errMsg } from '../api';
import { usePoll } from '../hooks';
import { Banner, Empty, Field, Modal, Toggle } from '../ui';
import type { StaffUser } from '../types';

const ROLES = ['MANAGER', 'WAITER', 'KITCHEN'] as const;

export default function Staff() {
  const users = usePoll(() => api.get<StaffUser[]>('/users'), 8000);
  const [adding, setAdding] = useState(false);
  const [reset, setReset] = useState<StaffUser | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function toggle(u: StaffUser) {
    setErr(null);
    if (u.isActive && !window.confirm(`Deactivate ${u.fullName}? They are signed out immediately.`)) return;
    try { await api.patch(`/users/${u.id}`, { isActive: !u.isActive }); } catch (e) { setErr(errMsg(e)); }
    users.reload();
  }

  return (
    <>
      {(err || users.error) && <Banner>{err ?? users.error}</Banner>}
      <div className="row spread" style={{ marginBottom: 14 }}>
        <span className="muted">Managers and waiters use the mobile app. Kitchen staff use the kitchen screen.</span>
        <button className="btn primary" onClick={() => setAdding(true)}>Add staff</button>
      </div>
      {(users.data ?? []).length === 0 ? <Empty>No staff yet</Empty> : (
        <table className="data">
          <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Status</th><th>Active</th><th /></tr></thead>
          <tbody>
            {users.data!.map((u) => (
              <tr key={u.id} className={u.isActive ? '' : 'inactive'}>
                <td><b>{u.fullName}</b></td><td>{u.username}</td><td>{u.role}</td>
                <td>{u.role === 'WAITER' && u.availability ? <span className={`avail ${u.availability}`}>{u.availability.replace('_', ' ')}</span> : '—'}</td>
                <td><Toggle checked={u.isActive} onChange={() => toggle(u)} /></td>
                <td style={{ textAlign: 'right' }}><button className="btn sm" onClick={() => setReset(u)}>Reset password</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {adding && <AddStaff onClose={() => { setAdding(false); users.reload(); }} />}
      {reset && <ResetPassword user={reset} onClose={() => setReset(null)} />}
    </>
  );
}

function AddStaff({ onClose }: { onClose: () => void }) {
  const [role, setRole] = useState<(typeof ROLES)[number]>('WAITER');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    try { await api.post('/users', { role, fullName, username, password }); onClose(); } catch (e) { setErr(errMsg(e)); }
  }
  return (
    <Modal title="Add staff" onClose={onClose}>
      {err && <Banner>{err}</Banner>}
      <Field label="Role"><select value={role} onChange={(e) => setRole(e.target.value as typeof role)}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></Field>
      <Field label="Full name"><input value={fullName} onChange={(e) => setFullName(e.target.value)} autoFocus /></Field>
      <Field label="Username" hint="Letters, digits, dot, underscore, dash (3+ characters)"><input value={username} onChange={(e) => setUsername(e.target.value)} /></Field>
      <Field label="Password" hint="At least 10 characters"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" /></Field>
      <div className="modal-actions"><button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={fullName.trim().length < 2 || username.length < 3 || password.length < 10} onClick={save}>Create</button></div>
    </Modal>
  );
}

function ResetPassword({ user, onClose }: { user: StaffUser; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  async function save() {
    try { await api.patch(`/users/${user.id}`, { password }); setDone(true); } catch (e) { setErr(errMsg(e)); }
  }
  return (
    <Modal title={`Reset password: ${user.fullName}`} onClose={onClose}>
      {err && <Banner>{err}</Banner>}
      {done ? <Banner kind="ok">Password changed. The user was signed out of all devices.</Banner> : (
        <Field label="New password" hint="At least 10 characters"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" autoFocus /></Field>
      )}
      <div className="modal-actions"><button className="btn" onClick={onClose}>{done ? 'Close' : 'Cancel'}</button>
        {!done && <button className="btn primary" disabled={password.length < 10} onClick={save}>Change password</button>}</div>
    </Modal>
  );
}
