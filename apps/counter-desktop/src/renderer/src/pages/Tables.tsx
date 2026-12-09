import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { api, errMsg } from '../api';
import { usePoll } from '../hooks';
import { Banner, Empty, Field, Modal, Toggle } from '../ui';
import type { TableRow } from '../types';

export default function Tables() {
  const t = usePoll(() => api.get<TableRow[]>('/tables'), 6000);
  const [edit, setEdit] = useState<TableRow | 'new' | null>(null);
  const [qr, setQr] = useState<TableRow | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function toggleActive(x: TableRow) {
    setErr(null);
    try { await api.patch(`/tables/${x.id}`, { isActive: !x.isActive }); } catch (e) { setErr(errMsg(e)); }
    t.reload();
  }

  return (
    <>
      {(err || t.error) && <Banner>{err ?? t.error}</Banner>}
      <div className="row spread" style={{ marginBottom: 14 }}>
        <span className="muted">A table with a live session cannot be edited or deactivated.</span>
        <button className="btn primary" onClick={() => setEdit('new')}>Add table</button>
      </div>
      {(t.data ?? []).length === 0 ? <Empty>No tables yet</Empty> : (
        <table className="data">
          <thead><tr><th>Code</th><th>Name</th><th>Seats</th><th>State</th><th>Active</th><th /></tr></thead>
          <tbody>
            {t.data!.map((x) => (
              <tr key={x.id} className={x.isActive ? '' : 'inactive'}>
                <td><b>{x.code}</b></td><td>{x.label}</td><td>{x.capacity}</td><td>{x.state}</td>
                <td><Toggle checked={x.isActive} onChange={() => toggleActive(x)} /></td>
                <td className="row" style={{ justifyContent: 'flex-end' }}>
                  <button className="btn sm" onClick={() => setQr(x)}>QR code</button>
                  <button className="btn sm" onClick={() => setEdit(x)}>Edit</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {edit && <TableForm table={edit === 'new' ? null : edit} onClose={() => { setEdit(null); t.reload(); }} />}
      {qr && <QrModal table={qr} onClose={() => setQr(null)} />}
    </>
  );
}

function TableForm({ table, onClose }: { table: TableRow | null; onClose: () => void }) {
  const [code, setCode] = useState(table?.code ?? '');
  const [label, setLabel] = useState(table?.label ?? '');
  const [capacity, setCapacity] = useState(String(table?.capacity ?? 4));
  const [reserved, setReserved] = useState(table?.state === 'RESERVED');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true); setErr(null);
    try {
      const cap = Number(capacity);
      if (table) await api.patch(`/tables/${table.id}`, { label, capacity: cap, state: reserved ? 'RESERVED' : 'AVAILABLE' });
      else await api.post('/tables', { code, label, capacity: cap });
      onClose();
    } catch (e) { setErr(errMsg(e)); setBusy(false); }
  }

  return (
    <Modal title={table ? `Edit ${table.label}` : 'Add table'} onClose={onClose}>
      {err && <Banner>{err}</Banner>}
      {!table && <Field label="Code" hint="Short unique code, e.g. T7"><input value={code} onChange={(e) => setCode(e.target.value)} autoFocus /></Field>}
      <Field label="Display name"><input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Table 7" /></Field>
      <Field label="Seats"><input type="number" min={1} max={50} value={capacity} onChange={(e) => setCapacity(e.target.value)} /></Field>
      {table && <div className="row" style={{ marginBottom: 12 }}><Toggle checked={reserved} onChange={setReserved} /><span>Reserved</span></div>}
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={busy || !label || (!table && !code)} onClick={save}>Save</button>
      </div>
    </Modal>
  );
}

function QrModal({ table, onClose }: { table: TableRow; onClose: () => void }) {
  const [img, setImg] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [qr, cfg] = await Promise.all([
          api.get<{ path: string }>(`/tables/${table.id}/qr`),
          window.desktop.getConfig(),
        ]);
        const url = cfg.customerWebUrl + qr.path;
        setLink(url);
        setImg(await QRCode.toDataURL(url, { width: 520, margin: 2, errorCorrectionLevel: 'M' }));
      } catch (e) { setErr(errMsg(e)); }
    })();
  }, [table.id]);

  return (
    <Modal title={`QR code: ${table.label}`} onClose={onClose}>
      {err && <Banner>{err}</Banner>}
      {img && (
        <div className="qr-box print-area">
          <h2>{table.label}</h2>
          <img src={img} alt={`QR code for ${table.label}`} />
          <p>Scan to view the menu and order</p>
        </div>
      )}
      <p className="muted" style={{ wordBreak: 'break-all' }}>{link}</p>
      <p className="muted">Anyone with this QR can open this table's session. Reprint only if it is lost.</p>
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>Close</button>
        <button className="btn primary" disabled={!img} onClick={() => window.print()}>Print</button>
      </div>
    </Modal>
  );
}
