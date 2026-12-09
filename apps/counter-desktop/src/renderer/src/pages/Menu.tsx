import { useState } from 'react';
import { api, errMsg, money } from '../api';
import { usePoll } from '../hooks';
import { Banner, Empty, Field, Modal, Toggle } from '../ui';
import type { MenuCategory, MenuItem } from '../types';

export default function Menu() {
  const menu = usePoll(() => api.get<MenuCategory[]>('/menu'), 10000);
  const [catId, setCatId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [catForm, setCatForm] = useState<MenuCategory | 'new' | null>(null);
  const [itemForm, setItemForm] = useState<MenuItem | 'new' | null>(null);

  const cats = menu.data ?? [];
  const cat = cats.find((c) => c.id === catId) ?? cats[0];

  async function patchItem(id: string, body: object) {
    setErr(null);
    try { await api.patch(`/menu/items/${id}`, body); } catch (e) { setErr(errMsg(e)); }
    menu.reload();
  }

  return (
    <>
      {(err || menu.error) && <Banner>{err ?? menu.error}</Banner>}
      <div className="split">
        <div className="card">
          <div className="row spread" style={{ marginBottom: 8 }}><h3 style={{ margin: 0 }}>Categories</h3><button className="btn sm primary" onClick={() => setCatForm('new')}>Add</button></div>
          <div className="catlist">
            {cats.map((c) => (
              <button key={c.id} className={c.id === cat?.id ? 'active' : ''} onClick={() => setCatId(c.id)}>
                <span style={{ opacity: c.isActive ? 1 : 0.5 }}>{c.name}</span><span className="muted">{c.items.length}</span>
              </button>
            ))}
            {cats.length === 0 && <Empty>Add your first category</Empty>}
          </div>
        </div>
        <div>
          {cat && (
            <>
              <div className="row spread" style={{ marginBottom: 12 }}>
                <div className="row"><h3>{cat.name}</h3>
                  <button className="btn sm" onClick={() => setCatForm(cat)}>Rename</button>
                  <span className="row muted"><Toggle checked={cat.isActive} onChange={(v) => api.patch(`/menu/categories/${cat.id}`, { isActive: v }).then(menu.reload).catch((e) => setErr(errMsg(e)))} /> Visible to customers</span>
                </div>
                <button className="btn primary" onClick={() => setItemForm('new')}>Add item</button>
              </div>
              {cat.items.length === 0 ? <Empty>No items in this category</Empty> : (
                <table className="data">
                  <thead><tr><th>Item</th><th>Price</th><th>Prep target</th><th>Available</th><th /></tr></thead>
                  <tbody>
                    {cat.items.map((i) => (
                      <tr key={i.id} className={i.isActive ? '' : 'inactive'}>
                        <td><b>{i.name}</b>{i.description && <div className="muted">{i.description}</div>}</td>
                        <td>{money(i.priceMinor)}</td><td>{i.prepTargetMinutes} min</td>
                        <td><Toggle checked={i.isActive} onChange={(v) => patchItem(i.id, { isActive: v })} /></td>
                        <td style={{ textAlign: 'right' }}><button className="btn sm" onClick={() => setItemForm(i)}>Edit</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </div>
      </div>
      {catForm && <CategoryForm cat={catForm === 'new' ? null : catForm} onClose={(id) => { setCatForm(null); if (id) setCatId(id); menu.reload(); }} />}
      {itemForm && cat && <ItemForm item={itemForm === 'new' ? null : itemForm} categoryId={cat.id} onClose={() => { setItemForm(null); menu.reload(); }} />}
    </>
  );
}

function CategoryForm({ cat, onClose }: { cat: MenuCategory | null; onClose: (newId?: string) => void }) {
  const [name, setName] = useState(cat?.name ?? '');
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    try {
      if (cat) { await api.patch(`/menu/categories/${cat.id}`, { name }); onClose(); }
      else { const c = await api.post<{ id: string }>('/menu/categories', { name }); onClose(c.id); }
    } catch (e) { setErr(errMsg(e)); }
  }
  return (
    <Modal title={cat ? 'Rename category' : 'Add category'} onClose={() => onClose()}>
      {err && <Banner>{err}</Banner>}
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
      <div className="modal-actions"><button className="btn" onClick={() => onClose()}>Cancel</button><button className="btn primary" disabled={!name.trim()} onClick={save}>Save</button></div>
    </Modal>
  );
}

function ItemForm({ item, categoryId, onClose }: { item: MenuItem | null; categoryId: string; onClose: () => void }) {
  const [name, setName] = useState(item?.name ?? '');
  const [desc, setDesc] = useState(item?.description ?? '');
  const [price, setPrice] = useState(item ? String(item.priceMinor / 100) : '');
  const [prep, setPrep] = useState(String(item?.prepTargetMinutes ?? 15));
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    const priceMinor = Math.round(Number(price) * 100);
    if (!Number.isFinite(priceMinor) || priceMinor < 0) return setErr('Enter a valid price');
    const body = { name, description: desc.trim() || undefined, priceMinor, prepTargetMinutes: Number(prep) };
    try {
      if (item) await api.patch(`/menu/items/${item.id}`, { ...body, description: desc.trim() });
      else await api.post('/menu/items', { ...body, categoryId });
      onClose();
    } catch (e) { setErr(errMsg(e)); }
  }

  return (
    <Modal title={item ? `Edit ${item.name}` : 'Add item'} onClose={onClose}>
      {err && <Banner>{err}</Banner>}
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
      <Field label="Description"><input value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
      <div className="row">
        <div className="grow"><Field label="Price (₹)"><input type="number" min={0} step="0.5" value={price} onChange={(e) => setPrice(e.target.value)} /></Field></div>
        <div className="grow"><Field label="Prep target (min)"><input type="number" min={1} max={240} value={prep} onChange={(e) => setPrep(e.target.value)} /></Field></div>
      </div>
      <div className="modal-actions"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!name.trim() || price === ''} onClick={save}>Save</button></div>
    </Modal>
  );
}
