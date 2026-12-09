const [, , code, qrToken] = location.pathname.split('/');
const money = (minor) => '₹' + (minor / 100).toFixed(2);
const $ = (id) => document.getElementById(id);
const key = 'st:' + code + ':' + qrToken;
let token = sessionStorage.getItem(key);
const cart = new Map();

function showError(message) {
  const el = $('error');
  el.hidden = false;
  el.textContent = message;
}

async function api(path, options = {}) {
  const res = await fetch('/v1' + path, {
    method: options.method || 'GET',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data && data.message) || 'Could not reach the restaurant');
  return data;
}

function renderCart() {
  let count = 0;
  let total = 0;
  for (const line of cart.values()) {
    count += line.quantity;
    total += line.quantity * line.priceMinor;
  }
  const bar = $('cart');
  bar.hidden = count === 0;
  $('order').textContent = count ? 'Place order · ' + count + ' · ' + money(total) : 'Place order';
}

function renderMenu(categories) {
  $('menu').replaceChildren();
  for (const category of categories) {
    if (!category.items?.length) continue;
    const section = document.createElement('section');
    section.className = 'cat';
    const heading = document.createElement('h2');
    heading.textContent = category.name;
    section.append(heading);
    for (const item of category.items) {
      const row = document.createElement('article');
      row.className = 'item';
      const info = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = item.name;
      const price = document.createElement('div');
      price.className = 'price';
      price.textContent = money(item.priceMinor);
      info.append(name, price);
      if (item.description) {
        const desc = document.createElement('p');
        desc.textContent = item.description;
        info.append(desc);
      }
      const qty = document.createElement('div');
      qty.className = 'qty';
      const minus = document.createElement('button');
      minus.type = 'button';
      minus.textContent = '−';
      const count = document.createElement('span');
      count.textContent = '0';
      const plus = document.createElement('button');
      plus.type = 'button';
      plus.textContent = '+';
      const sync = () => { count.textContent = String(cart.get(item.id)?.quantity || 0); };
      minus.onclick = () => {
        const line = cart.get(item.id);
        if (!line) return;
        line.quantity -= 1;
        if (line.quantity <= 0) cart.delete(item.id);
        sync();
        renderCart();
      };
      plus.onclick = () => {
        const line = cart.get(item.id) || { menuItemId: item.id, quantity: 0, priceMinor: item.priceMinor };
        if (line.quantity >= 20) return;
        line.quantity += 1;
        cart.set(item.id, line);
        sync();
        renderCart();
      };
      qty.append(minus, count, plus);
      row.append(info, qty);
      section.append(row);
    }
    $('menu').append(section);
  }
}

function renderOrders(orders) {
  const box = $('orders');
  const list = $('order-list');
  list.replaceChildren();
  box.hidden = !orders.length;
  for (const order of orders) {
    const card = document.createElement('article');
    card.className = 'order';
    const title = document.createElement('div');
    const status = document.createElement('strong');
    status.textContent = String(order.status || '').replaceAll('_', ' ');
    title.append(status, document.createTextNode('Order'));
    card.append(title);
    for (const item of order.items || []) {
      const line = document.createElement('p');
      line.textContent = item.quantity + ' × ' + item.name + ' · ' + String(item.status || '').replaceAll('_', ' ');
      card.append(line);
    }
    list.append(card);
  }
}

async function refreshOrders() {
  try { renderOrders(await api('/public/orders')); } catch { /* session may have just closed */ }
}

async function start() {
  try {
    if (!token) {
      const session = await api('/public/sessions', { method: 'POST', body: { restaurantCode: code, qrToken } });
      token = session.token;
      sessionStorage.setItem(key, token);
      $('title').textContent = session.restaurantName || 'Menu';
      $('place').textContent = session.tableLabel || 'Your table';
    }
    const menu = await api('/public/menu');
    if (!$('title').textContent || $('title').textContent === 'Menu') $('title').textContent = 'Menu';
    $('place').textContent = $('place').textContent === 'Loading menu…' ? 'Your table' : $('place').textContent;
    renderMenu(menu);
    await refreshOrders();
    setInterval(refreshOrders, 4000);
  } catch (e) {
    showError(e.message || 'This QR code could not be opened. Check that the phone is on the same Wi-Fi.');
  }
}

$('order').onclick = async () => {
  const button = $('order');
  button.disabled = true;
  try {
    await api('/public/orders', {
      method: 'POST',
      body: { items: [...cart.values()].map((line) => ({ menuItemId: line.menuItemId, quantity: line.quantity })) },
    });
    cart.clear();
    document.querySelectorAll('.qty span').forEach((el) => { el.textContent = '0'; });
    renderCart();
    await refreshOrders();
  } catch (e) {
    showError(e.message);
  } finally {
    button.disabled = false;
  }
};

start();
