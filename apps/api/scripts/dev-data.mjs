// Dev-only helper. Talks to a RUNNING API over HTTP (no extra dependencies, Node 22+).
//
//   seed : creates a demo restaurant with staff, tables and a menu, and prints logins + QR links
//   test : runs the whole workflow against a throw-away restaurant and prints PASS/FAIL per check
//
// Run from apps/api:   pnpm seed      |      pnpm test:api
// Needs PLATFORM_ADMIN_KEY (from .env). Refuses non-local APIs unless ALLOW_REMOTE=true.
// This is NOT part of the product: nothing here runs in production.

const API = (process.env.API_URL ?? 'http://localhost:3000/v1').replace(/\/$/, '');
const KEY = process.env.PLATFORM_ADMIN_KEY;
const WEB = process.env.CUSTOMER_WEB_URL ?? 'http://localhost:5173';
const PASS = 'Demo@12345678';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!KEY) { console.error('PLATFORM_ADMIN_KEY is not set (run with --env-file=../../.env)'); process.exit(1); }
if (!/^https?:\/\/(localhost|127\.0\.0\.1)/.test(API) && process.env.ALLOW_REMOTE !== 'true') {
  console.error(`Refusing to write dummy data to ${API}. Set ALLOW_REMOTE=true if you really mean it.`);
  process.exit(1);
}

async function call(method, path, { token, body, headers } = {}) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(API + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 429) {
      const wait = Number(res.headers.get('retry-after') ?? '5');
      console.log(`  (rate limited, waiting ${wait + 1}s)`);
      await sleep((wait + 1) * 1000);
      continue;
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: res.status, data };
  }
  throw new Error('rate limited repeatedly');
}

const OWNER_EMAIL = process.env.SEED_EMAIL ?? 'owner@example.com';
const onboard = (code, name) =>
  call('POST', '/platform/restaurants', {
    headers: { 'x-platform-key': KEY },
    body: { code, name, counter: { username: 'owner', fullName: 'Demo Owner', password: PASS, email: OWNER_EMAIL } },
  });

// Counter sign-in is 3 steps (password, captcha + emailed code, code). In dev the API returns the captcha
// answer and the code when DEV_EXPOSE_SECRETS=true, so scripts can complete the flow.
async function counterLogin(code, username, password = PASS) {
  const a = await call('POST', '/auth/counter/login', { body: { restaurantCode: code, username, password } });
  if (a.status !== 200) throw new Error(`counter login step 1 failed: ${a.status} ${JSON.stringify(a.data)}`);
  if (!a.data.captcha?.devAnswer) throw new Error('API did not return the dev captcha answer. Set DEV_EXPOSE_SECRETS=true in .env (development only).');
  const b = await call('POST', '/auth/counter/otp/send', { body: { challengeId: a.data.challengeId, captchaId: a.data.captcha.id, captchaAnswer: a.data.captcha.devAnswer } });
  if (b.status !== 200 || !b.data.devOtp) throw new Error(`counter login step 2 failed: ${b.status} ${JSON.stringify(b.data)}`);
  const c = await call('POST', '/auth/counter/otp/verify', { body: { challengeId: a.data.challengeId, otp: b.data.devOtp } });
  if (c.status !== 200) throw new Error(`counter login step 3 failed: ${c.status} ${JSON.stringify(c.data)}`);
  return c.data;
}
const loginRaw = (portal, code, username, password = PASS) =>
  call('POST', `/auth/${portal}/login`, { body: { restaurantCode: code, username, password } });
async function login(portal, code, username) {
  if (portal === 'counter') { const d = await counterLogin(code, username); return { token: d.accessToken, id: d.user.id }; }
  const r = await loginRaw(portal, code, username);
  if (r.status !== 200) throw new Error(`login ${portal}/${username} failed: ${r.status} ${JSON.stringify(r.data)}`);
  return { token: r.data.accessToken, id: r.data.user.id };
}
async function must(promise, expected, label) {
  const r = await promise;
  if (r.status !== expected) throw new Error(`${label}: expected ${expected}, got ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
}

const MENU = [
  { name: 'Starters', items: [
    { name: 'Paneer Tikka', description: 'Char-grilled cottage cheese', priceMinor: 28000, prep: 15 },
    { name: 'Veg Spring Roll', description: 'Crispy rolls with sweet chilli', priceMinor: 18000, prep: 10 } ] },
  { name: 'Mains', items: [
    { name: 'Masala Dosa', description: 'Crisp dosa with potato masala', priceMinor: 15000, prep: 12 },
    { name: 'Paneer Butter Masala', description: 'Creamy tomato gravy', priceMinor: 32000, prep: 20 } ] },
  { name: 'Drinks', items: [
    { name: 'Cold Coffee', description: 'Iced and blended', priceMinor: 12000, prep: 5 },
    { name: 'Masala Chai', description: 'Spiced milk tea', priceMinor: 5000, prep: 5 },
    { name: 'Fresh Lime Soda', description: 'Sweet or salted', priceMinor: 9000, prep: 3 } ] },
];

// ───────────────────────────── seed ─────────────────────────────
async function seed() {
  const code = process.env.SEED_CODE ?? 'demo';
  const o = await onboard(code, 'Demo Restaurant');
  if (o.status === 201) console.log(`Created restaurant "${code}"`);
  else if (o.status === 409) {
    console.log(`Restaurant "${code}" already exists, topping it up`);
    // Owners created before two-factor sign-in have no email; set it so the owner can sign in.
    await must(call('PATCH', `/platform/restaurants/${code}/counter-email`, { headers: { 'x-platform-key': KEY }, body: { email: OWNER_EMAIL } }), 200, 'set owner email');
  }
  else throw new Error(`onboard failed: ${o.status} ${JSON.stringify(o.data)}`);

  const counter = (await login('counter', code, 'owner')).token;
  const people = [
    ['MANAGER', 'manager1', 'Meera Manager'], ['WAITER', 'waiter1', 'Asha Waiter'],
    ['WAITER', 'waiter2', 'Ben Waiter'], ['WAITER', 'waiter3', 'Chitra Waiter'], ['KITCHEN', 'kitchen1', 'Kiran Kitchen'],
  ];
  for (const [role, username, fullName] of people) {
    const r = await call('POST', '/users', { token: counter, body: { role, username, fullName, password: PASS } });
    if (![201, 409].includes(r.status)) throw new Error(`create ${username}: ${r.status} ${JSON.stringify(r.data)}`);
  }
  for (let i = 1; i <= 6; i++) {
    const r = await call('POST', '/tables', { token: counter, body: { code: `T${i}`, label: `Table ${i}`, capacity: i <= 4 ? 4 : 6 } });
    if (![201, 409].includes(r.status)) throw new Error(`create table ${i}: ${r.status}`);
  }
  const existing = await must(call('GET', '/menu', { token: counter }), 200, 'menu');
  if (!existing.length) {
    let order = 0;
    for (const cat of MENU) {
      const c = await must(call('POST', '/menu/categories', { token: counter, body: { name: cat.name, sortOrder: order++ } }), 201, 'category');
      for (const it of cat.items) {
        await must(call('POST', '/menu/items', { token: counter, body: {
          categoryId: c.id, name: it.name, description: it.description, priceMinor: it.priceMinor, prepTargetMinutes: it.prep } }), 201, 'item');
      }
    }
  }
  for (const w of ['waiter1', 'waiter2', 'waiter3']) {
    const { token } = await login('staff', code, w);
    await must(call('PATCH', '/me/availability', { token, body: { status: 'AVAILABLE' } }), 200, 'availability');
  }

  console.log(`\nAll passwords: ${PASS}\n`);
  console.log('Portal           restaurantCode  username');
  console.log(`counter          ${code}            owner   (3-step sign-in: password, captcha + emailed code, code; OTP email: ${OWNER_EMAIL})`);
  console.log(`staff (mgr/wtr)  ${code}            manager1, waiter1, waiter2, waiter3`);
  console.log(`kitchen          ${code}            kitchen1\n`);
  console.log('Customer QR links (open in a browser once the customer web exists, or POST the same values to /public/sessions):');
  const tables = await must(call('GET', '/tables', { token: counter }), 200, 'tables');
  for (const t of tables) {
    const qr = await must(call('GET', `/tables/${t.id}/qr`, { token: counter }), 200, 'qr');
    console.log(`  ${t.label.padEnd(8)} ${WEB}${qr.path}`);
    console.log(`           restaurantCode=${qr.restaurantCode} qrToken=${qr.qrToken}`);
  }
}

// ───────────────────────────── test ─────────────────────────────
let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name}${extra !== undefined ? '  ' + JSON.stringify(extra).slice(0, 300) : ''}`); }
}
const section = (s) => console.log(`\n${s}`);

async function test() {
  const rand = Math.random().toString(36).slice(2, 8);
  const code = `t-${rand}`;

  section('1. Onboarding and login portals');
  let r = await call('POST', '/platform/restaurants', { body: { code, name: 'X', counter: { username: 'owner', fullName: 'Owner', password: PASS } } });
  check('onboarding without platform key is rejected', r.status === 401, r.status);
  r = await onboard(code, 'Test Restaurant');
  check('onboard restaurant', r.status === 201, r);
  r = await onboard(code, 'Again');
  check('duplicate restaurant code is rejected', r.status === 409, r.status);
  const counter = await login('counter', code, 'owner');
  r = await loginRaw('staff', code, 'owner');
  check('counter cannot log in through the staff portal', r.status === 401, r.status);
  r = await loginRaw('counter', code, 'owner', 'wrong-password-1');
  check('wrong password is rejected', r.status === 401, r.status);

  section('2. Staff, tables, menu');
  const mk = (role, username) => call('POST', '/users', { token: counter.token, body: { role, username, fullName: username.toUpperCase(), password: PASS } });
  check('create manager', (await mk('MANAGER', 'mgr')).status === 201);
  check('create waiter w1', (await mk('WAITER', 'wtr1')).status === 201);
  check('create waiter w2', (await mk('WAITER', 'wtr2')).status === 201);
  check('create kitchen user', (await mk('KITCHEN', 'kit')).status === 201);
  check('duplicate username is rejected', (await mk('WAITER', 'wtr1')).status === 409);
  const mgr = await login('staff', code, 'mgr');
  const w1 = await login('staff', code, 'wtr1');
  const w2 = await login('staff', code, 'wtr2');
  const kit = await login('kitchen', code, 'kit');
  const byId = { [w1.id]: w1, [w2.id]: w2 };
  r = await loginRaw('kitchen', code, 'wtr1');
  check('waiter cannot log in through the kitchen portal', r.status === 401, r.status);
  check('waiter cannot create users', (await call('POST', '/users', { token: w1.token, body: { role: 'WAITER', username: 'zzz', fullName: 'Zed', password: PASS } })).status === 403);
  check('waiter cannot see the staff list', (await call('GET', '/users', { token: w1.token })).status === 403);
  check('kitchen cannot list orders', (await call('GET', '/orders', { token: kit.token })).status === 403);
  check('no token is rejected', (await call('GET', '/tables')).status === 401);

  const tableIds = {};
  for (const c of ['T1', 'T2', 'T3']) {
    r = await call('POST', '/tables', { token: counter.token, body: { code: c, label: `Table ${c}`, capacity: 4 } });
    check(`create table ${c}`, r.status === 201, r);
    tableIds[c] = r.data?.id;
  }
  check('duplicate table code is rejected', (await call('POST', '/tables', { token: counter.token, body: { code: 'T1', label: 'dup' } })).status === 409);
  const cat = (await call('POST', '/menu/categories', { token: counter.token, body: { name: 'Food' } })).data;
  const itemA = (await call('POST', '/menu/items', { token: counter.token, body: { categoryId: cat.id, name: 'Paneer Tikka', priceMinor: 28000 } })).data;
  const itemB = (await call('POST', '/menu/items', { token: counter.token, body: { categoryId: cat.id, name: 'Masala Dosa', priceMinor: 15000 } })).data;
  check('create menu items', !!itemA?.id && !!itemB?.id);
  check('manager cannot edit the menu', (await call('POST', '/menu/categories', { token: mgr.token, body: { name: 'Nope' } })).status === 403);
  check('manager can view the menu', (await call('GET', '/menu', { token: mgr.token })).status === 200);

  section('3. Customer QR session and automatic assignment');
  for (const w of [w1, w2]) check('waiter sets AVAILABLE', (await call('PATCH', '/me/availability', { token: w.token, body: { status: 'AVAILABLE' } })).status === 200);
  const qr = {};
  for (const c of ['T1', 'T2', 'T3']) qr[c] = (await call('GET', `/tables/${tableIds[c]}/qr`, { token: counter.token })).data;
  r = await call('POST', '/public/sessions', { body: { restaurantCode: code, qrToken: '0'.repeat(32) } });
  check('wrong QR token is rejected', r.status === 404, r.status);
  const join = (c) => call('POST', '/public/sessions', { body: { restaurantCode: code, qrToken: qr[c].qrToken } });
  const j1 = (await join('T1')).data;
  const j1again = (await join('T1')).data;
  check('scanning twice joins the same session', j1.sessionId === j1again.sessionId);
  const j2 = (await join('T2')).data;
  const j3 = (await join('T3')).data;
  const tablesNow = (await call('GET', '/tables', { token: counter.token })).data;
  const rowOf = (c) => tablesNow.find((t) => t.code === c);
  check('T1 auto-assigned to a waiter', !!rowOf('T1').waiterId, rowOf('T1'));
  check('T2 went to the other (less busy) waiter', rowOf('T2').waiterId && rowOf('T2').waiterId !== rowOf('T1').waiterId, [rowOf('T1').waiterId, rowOf('T2').waiterId]);
  check('T3 is assigned too', !!rowOf('T3').waiterId);
  const wl = (await call('GET', '/assignments/workload', { token: mgr.token })).data;
  check('workload is 2 and 1 tables', JSON.stringify(wl.map((w) => w.activeTables).sort()) === '[1,2]', wl.map((w) => w.activeTables));
  check('waiter cannot view workload', (await call('GET', '/assignments/workload', { token: w1.token })).status === 403);
  const owner = byId[rowOf('T1').waiterId];
  const other = owner === w1 ? w2 : w1;

  section('4. Customer ordering');
  const cust1 = j1.token, cust2 = j2.token;
  check('customer menu is visible', (await call('GET', '/public/menu', { token: cust1 })).data?.[0]?.items?.length === 2);
  check('menu without a token is rejected', (await call('GET', '/public/menu')).status === 401);
  r = await call('POST', '/public/orders', { token: cust1, body: { items: [{ menuItemId: crypto.randomUUID(), quantity: 1 }] } });
  check('unknown item is rejected', r.status === 400, r.status);
  check('empty order is rejected', (await call('POST', '/public/orders', { token: cust1, body: { items: [] } })).status === 400);
  r = await call('POST', '/public/orders', { token: cust1, body: { items: [
    { menuItemId: itemA.id, quantity: 2 }, { menuItemId: itemB.id, quantity: 1, specialInstructions: 'less spicy' }] } });
  check('place order', r.status === 201, r);
  const order = r.data;
  check('server computed the total (2x280 + 150 = 710.00)', order.totalMinor === 71000, order.totalMinor);
  check('new order is PENDING_ACCEPTANCE', order.status === 'PENDING_ACCEPTANCE');
  const [iA, iB] = [order.items.find((i) => i.name === 'Paneer Tikka'), order.items.find((i) => i.name === 'Masala Dosa')];
  check('customer sees only their own table orders', (await call('GET', '/public/orders', { token: cust2 })).data.length === 0);
  check('customer sees their order', (await call('GET', '/public/orders', { token: cust1 })).data.length === 1);

  section('5. Waiter visibility');
  const ownerOrders = (await call('GET', '/orders', { token: owner.token })).data;
  const otherOrders = (await call('GET', '/orders', { token: other.token })).data;
  check('assigned waiter sees the order', ownerOrders.some((o) => o.id === order.id));
  check('other waiter does NOT see it', !otherOrders.some((o) => o.id === order.id));
  check('other waiter does NOT see the table', !(await call('GET', '/tables', { token: other.token })).data.some((t) => t.code === 'T1'));
  check('assigned waiter sees the table', (await call('GET', '/tables', { token: owner.token })).data.some((t) => t.code === 'T1'));

  section('6. Acceptance');
  check('pending order is not in the kitchen queue', (await call('GET', '/kitchen/queue', { token: kit.token })).data.length === 0);
  check('kitchen cannot start a pending item', (await call('POST', `/order-items/${iA.id}/start`, { token: kit.token })).status === 409);
  check('waiter cannot accept (setting is off)', (await call('POST', `/orders/${order.id}/accept`, { token: owner.token })).status === 403);
  r = await call('POST', `/orders/${order.id}/accept`, { token: mgr.token });
  check('manager accepts', r.status === 200 && r.data.status === 'ACCEPTED', r);
  check('second accept is rejected (no duplicates)', (await call('POST', `/orders/${order.id}/accept`, { token: counter.token })).status === 409);
  check('cannot reject an accepted order', (await call('POST', `/orders/${order.id}/reject`, { token: counter.token, body: { reason: 'too late' } })).status === 409);
  check('kitchen queue now has the 2 new items', (await call('GET', '/kitchen/queue?section=new', { token: kit.token })).data.length === 2);

  section('7. Kitchen and serving workflow (Table T1)');
  check('waiter cannot start food', (await call('POST', `/order-items/${iA.id}/start`, { token: owner.token })).status === 403);
  check('kitchen cannot mark READY before PREPARING', (await call('POST', `/order-items/${iA.id}/ready`, { token: kit.token })).status === 409);
  r = await call('POST', `/order-items/${iA.id}/start`, { token: kit.token });
  check('kitchen starts Paneer Tikka', r.status === 200 && r.data.item.status === 'PREPARING', r);
  check('LED is blinking red', r.data?.led === 'RED_BLINK', r.data?.led);
  check('kitchen starts Masala Dosa', (await call('POST', `/order-items/${iB.id}/start`, { token: kit.token })).status === 200);
  check('waiter cannot serve food that is not READY', (await call('POST', `/order-items/${iA.id}/serve`, { token: owner.token })).status === 409);
  r = await call('POST', `/order-items/${iA.id}/ready`, { token: kit.token });
  check('kitchen marks Paneer Tikka READY', r.status === 200 && r.data.item.status === 'READY', r);
  check('LED is green', r.data?.led === 'GREEN', r.data?.led);
  check('order is NOT marked READY while another item is preparing', r.data?.orderStatus === 'PREPARING', r.data?.orderStatus);
  check('kitchen cannot serve', (await call('POST', `/order-items/${iA.id}/serve`, { token: kit.token })).status === 403);
  check('another waiter cannot serve this table', (await call('POST', `/order-items/${iA.id}/serve`, { token: other.token })).status === 404);
  r = await call('POST', `/order-items/${iA.id}/serve`, { token: owner.token });
  check('assigned waiter serves Paneer Tikka', r.status === 200 && r.data.item.status === 'SERVED', r);
  check('servedBy is recorded', r.data?.item?.servedBy === owner.id && !!r.data?.item?.servedAt, r.data?.item);
  check('LED goes back to blinking red (Dosa still cooking)', r.data?.led === 'RED_BLINK', r.data?.led);
  check('serving twice is rejected', (await call('POST', `/order-items/${iA.id}/serve`, { token: owner.token })).status === 409);
  const seen = (await call('GET', '/public/orders', { token: cust1 })).data[0];
  check('customer sees item-level statuses', seen.items.find((i) => i.name === 'Paneer Tikka').status === 'SERVED' && seen.items.find((i) => i.name === 'Masala Dosa').status === 'PREPARING', seen.items);
  await call('POST', `/order-items/${iB.id}/ready`, { token: kit.token });
  r = await call('POST', `/order-items/${iB.id}/serve`, { token: counter.token });
  check('counter can override and serve', r.status === 200 && r.data.orderStatus === 'SERVED', r);
  check('LED stays green after everything is served', r.data?.led === 'GREEN', r.data?.led);
  check('kitchen "served" section shows both items', (await call('GET', '/kitchen/queue?section=served', { token: kit.token })).data.length === 2);

  section('8. Rejection');
  r = await call('POST', '/public/orders', { token: cust1, body: { items: [{ menuItemId: itemB.id, quantity: 1 }] } });
  const o2 = r.data;
  check('second order placed', r.status === 201);
  check('reject needs a reason', (await call('POST', `/orders/${o2.id}/reject`, { token: counter.token, body: {} })).status === 400);
  r = await call('POST', `/orders/${o2.id}/reject`, { token: counter.token, body: { reason: 'Item sold out' } });
  check('counter rejects with a reason', r.status === 200 && r.data.status === 'REJECTED', r);
  check('rejecting twice is refused', (await call('POST', `/orders/${o2.id}/reject`, { token: counter.token, body: { reason: 'again' } })).status === 409);
  check('waiter cannot reject', (await call('POST', `/orders/${o2.id}/reject`, { token: owner.token, body: { reason: 'nope nope' } })).status === 403);

  section('9. Manual reassignment');
  check('waiter cannot reassign', (await call('POST', '/assignments/manual', { token: owner.token, body: { sessionId: j1.sessionId, waiterId: other.id } })).status === 403);
  r = await call('POST', '/assignments/manual', { token: mgr.token, body: { sessionId: j1.sessionId, waiterId: other.id, reason: 'rebalance' } });
  check('manager reassigns T1', r.status === 200 && r.data.previousWaiterId === owner.id && r.data.assignmentType === 'MANUAL', r);
  check('reassigning to the same waiter is refused', (await call('POST', '/assignments/manual', { token: mgr.token, body: { sessionId: j1.sessionId, waiterId: other.id } })).status === 409);
  check('previous waiter lost the table', !(await call('GET', '/tables', { token: owner.token })).data.some((t) => t.code === 'T1'));
  check('new waiter gained the table', (await call('GET', '/tables', { token: other.token })).data.some((t) => t.code === 'T1'));
  const hist = (await call('GET', `/assignments/history?sessionId=${j1.sessionId}`, { token: mgr.token })).data;
  check('history keeps both the AUTOMATIC and MANUAL entries', hist.length === 2 && hist.some((h) => h.assignmentType === 'MANUAL') && hist.some((h) => h.assignmentType === 'AUTOMATIC'), hist);

  section('10. Closing tables');
  const o3 = (await call('POST', '/public/orders', { token: cust2, body: { items: [{ menuItemId: itemA.id, quantity: 1 }] } })).data;
  await call('POST', `/orders/${o3.id}/accept`, { token: counter.token });
  await call('POST', `/order-items/${o3.items[0].id}/start`, { token: kit.token });
  check('cannot close a table while food is in progress', (await call('POST', `/sessions/${j2.sessionId}/close`, { token: counter.token })).status === 409);
  await call('POST', `/order-items/${o3.items[0].id}/ready`, { token: kit.token });
  await call('POST', `/order-items/${o3.items[0].id}/serve`, { token: counter.token });
  await call('POST', '/public/orders', { token: cust2, body: { items: [{ menuItemId: itemB.id, quantity: 1 }] } }); // left pending
  check('waiter cannot close a table', (await call('POST', `/sessions/${j2.sessionId}/close`, { token: byId[rowOf('T2').waiterId].token })).status === 403);
  r = await call('POST', `/sessions/${j2.sessionId}/close`, { token: mgr.token });
  check('manager closes T2 (pending order is cancelled)', r.status === 200, r);
  check('customer token stops working after close', (await call('GET', '/public/orders', { token: cust2 })).status === 401);
  const t2 = (await call('GET', '/tables', { token: counter.token })).data.find((t) => t.code === 'T2');
  check('T2 is AVAILABLE with solid-red LED and no session', t2.state === 'AVAILABLE' && t2.led === 'RED_SOLID' && !t2.sessionId, t2);
  check('closing twice is refused', (await call('POST', `/sessions/${j2.sessionId}/close`, { token: mgr.token })).status === 409);

  section('11. No waiter available, then pick-up');
  for (const w of [w1, w2]) await call('PATCH', '/me/availability', { token: w.token, body: { status: 'OFFLINE' } });
  const j2b = (await join('T2')).data;
  const un = (await call('GET', '/assignments/unassigned', { token: mgr.token })).data;
  check('table with no available waiter stays UNASSIGNED', un.some((u) => u.sessionId === j2b.sessionId), un);
  r = await call('PATCH', '/me/availability', { token: w1.token, body: { status: 'AVAILABLE' } });
  check('a waiter coming online picks up waiting tables', r.status === 200 && r.data.pickedUpTables >= 1, r);
  check('nothing left unassigned', (await call('GET', '/assignments/unassigned', { token: mgr.token })).data.length === 0);

  section('12. Restaurant isolation');
  const code2 = `t-${rand}b`;
  check('onboard second restaurant', (await onboard(code2, 'Other Place')).status === 201);
  const c2 = await login('counter', code2, 'owner');
  check('other restaurant sees none of our tables', (await call('GET', '/tables', { token: c2.token })).data.length === 0);
  check('other restaurant sees none of our orders', (await call('GET', '/orders', { token: c2.token })).data.length === 0);
  check('cannot edit another restaurant\'s table', (await call('PATCH', `/tables/${tableIds.T1}`, { token: c2.token, body: { label: 'hacked' } })).status === 404);
  check('cannot assign another restaurant\'s session', (await call('POST', '/assignments/manual', { token: c2.token, body: { sessionId: j2b.sessionId, waiterId: w1.id } })).status === 404);
  check('cannot close another restaurant\'s session', (await call('POST', `/sessions/${j2b.sessionId}/close`, { token: c2.token })).status === 404);
  check('other restaurant cannot use our QR token', (await call('POST', '/public/sessions', { body: { restaurantCode: code2, qrToken: qr.T1.qrToken } })).status === 404);

  await twoFactorTests(rand);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

async function twoFactorTests(rand) {
  section('13. Counter two-factor sign-in, captcha and account lock');
  const start = (code, username = 'owner', password = PASS) => call('POST', '/auth/counter/login', { body: { restaurantCode: code, username, password } });
  const send = (challengeId, captcha, answer) => call('POST', '/auth/counter/otp/send', { body: { challengeId, captchaId: captcha.id, captchaAnswer: answer ?? captcha.devAnswer } });
  const verify = (challengeId, otp) => call('POST', '/auth/counter/otp/verify', { body: { challengeId, otp } });

  const c3 = `t-${rand}c`;
  check('onboarding requires the owner email', (await call('POST', '/platform/restaurants', { headers: { 'x-platform-key': KEY }, body: { code: `${c3}x`, name: 'X', counter: { username: 'owner', fullName: 'Owner', password: PASS } } })).status === 400);
  check('onboard restaurant for 2FA tests', (await onboard(c3, 'Two Factor')).status === 201);

  let r = await start(c3);
  check('password step returns a challenge and captcha, but NO tokens', r.status === 200 && r.data.step === 'otp' && !r.data.accessToken && !r.data.refreshToken && !!r.data.challengeId, r.data);
  check('captcha is an SVG image', typeof r.data.captcha?.svg === 'string' && r.data.captcha.svg.startsWith('<svg'));
  check('email is masked, not shown in full', r.data.maskedEmail && !r.data.maskedEmail.includes('owner@'), r.data.maskedEmail);
  const ch = r.data.challengeId;
  const cap1 = r.data.captcha;

  r = await verify(ch, '123456');
  check('cannot verify a code that was never requested', r.status === 400, r.status);
  r = await send(ch, cap1, 'WRONG');
  check('wrong captcha is rejected and a fresh one is returned', r.status === 400 && !!r.data.captcha?.id && r.data.captcha.id !== cap1.id, r.data);
  r = await send(ch, cap1);
  check('a used captcha cannot be reused (even with the right answer)', r.status === 400, r.status);
  const cap2 = (await call('POST', '/auth/captcha', { body: {} })).data;
  check('captcha endpoint returns a new image', !!cap2.id && cap2.svg.startsWith('<svg'));
  r = await send(ch, cap2);
  check('correct captcha sends the code', r.status === 200 && /^\d{6}$/.test(r.data.devOtp ?? ''), r.data);
  const otp = r.data.devOtp;
  const cap3 = r.data.captcha;
  r = await send(ch, cap3);
  check('requesting another code right away is refused (60 s cooldown)', r.status === 409 && r.data.retryAfterSeconds > 0, r.data);
  r = await verify(ch, otp === '000000' ? '111111' : '000000');
  check('wrong code is rejected and shows attempts left', r.status === 401 && r.data.attemptsRemaining === 2, r.data);
  r = await verify(ch, otp);
  check('correct code signs in and returns tokens', r.status === 200 && !!r.data.accessToken && r.data.user.role === 'COUNTER', r.data);
  const tok = r.data.accessToken;
  const ownerRefresh = r.data.refreshToken;
  check('the new token works', (await call('GET', '/tables', { token: tok })).status === 200);
  r = await verify(ch, otp);
  check('the same code cannot be used twice', r.status === 410, r.status);

  // Lock: 3 wrong passwords -> 15 minutes
  const c4 = `t-${rand}d`;
  await onboard(c4, 'Lock Test');
  r = await start(c4, 'owner', 'wrong-password-1');
  check('wrong password #1: 401 with 2 attempts left', r.status === 401 && r.data.attemptsRemaining === 2, r.data);
  r = await start(c4, 'owner', 'wrong-password-2');
  check('wrong password #2: 401 with 1 attempt left', r.status === 401 && r.data.attemptsRemaining === 1, r.data);
  r = await start(c4, 'owner', 'wrong-password-3');
  check('wrong password #3 locks the account for 15 minutes (423)', r.status === 423 && r.data.retryAfterSeconds > 14 * 60 && r.data.retryAfterSeconds <= 15 * 60, r.data);
  r = await start(c4, 'owner', PASS);
  check('even the CORRECT password is refused while locked', r.status === 423, r.status);
  check('a different restaurant is not affected by the lock', (await start(c3)).status === 200);

  // No account enumeration: an unknown username locks the same way
  const ghost = [];
  for (let i = 1; i <= 3; i++) ghost.push((await start(c4, 'ghostuser', `wrong-password-${i}`)).status);
  check('unknown username behaves identically (401, 401, 423)', JSON.stringify(ghost) === '[401,401,423]', ghost);

  // Wrong codes count toward the same lock
  const c5 = `t-${rand}e`;
  await onboard(c5, 'Otp Lock');
  const s5 = (await start(c5)).data;
  const o5 = (await send(s5.challengeId, s5.captcha)).data.devOtp;
  const wrong = o5 === '000000' ? '111111' : '000000';
  const codes = [];
  for (let i = 0; i < 3; i++) codes.push((await verify(s5.challengeId, wrong)).status);
  check('3 wrong codes: 401, 401, then locked (423)', JSON.stringify(codes) === '[401,401,423]', codes);
  r = await verify(s5.challengeId, o5);
  check('the right code no longer works after the lock', [410, 423].includes(r.status), r.status);
  r = await start(c5);
  check('password step is blocked while locked', r.status === 423, r.status);

  // Platform admin controls
  r = await call('PATCH', `/platform/restaurants/${c3}/counter-email`, { body: { email: 'new@example.com' } });
  check('changing the owner email needs the platform key', r.status === 401, r.status);
  r = await call('PATCH', `/platform/restaurants/${c3}/counter-email`, { headers: { 'x-platform-key': KEY }, body: { email: 'new@example.com' } });
  check('platform admin can set the owner email (and ends active sessions)', r.status === 200, r);
  check('the owner\'s existing session is revoked after the email change', (await call('POST', '/auth/refresh', { body: { refreshToken: ownerRefresh } })).status === 401);
}

const mode = process.argv[2];
(mode === 'seed' ? seed() : mode === 'test' ? test() : Promise.reject(new Error('usage: dev-data.mjs seed|test')))
  .catch((e) => { console.error('\n' + (e.cause?.code === 'ECONNREFUSED' || /fetch failed/.test(e.message) ? `Cannot reach the API at ${API}. Is it running?` : e.message)); process.exit(1); });
