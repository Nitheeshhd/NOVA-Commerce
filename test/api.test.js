import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const testDbPath = path.join(rootDir, 'data', 'test_nova.sqlite');
const PORT = 3456;
const BASE = `http://127.0.0.1:${PORT}`;

let serverProc;

async function waitForHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server failed to start within timeout');
}

test.before(async () => {
  for (const suffix of ['', '-wal', '-shm']) {
    const f = testDbPath + suffix;
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
  serverProc = spawn(process.execPath, ['server.js'], {
    cwd: rootDir,
    env: { ...process.env, PORT: String(PORT), NOVA_DB_PATH: testDbPath },
    stdio: 'pipe'
  });
  await waitForHealth();
});

test.after(() => {
  if (serverProc) serverProc.kill();
  for (const suffix of ['', '-wal', '-shm']) {
    const f = testDbPath + suffix;
    if (fs.existsSync(f)) {
      try { fs.unlinkSync(f); } catch {}
    }
  }
});

test('serves all frontend HTML pages and seeded products', async () => {
  for (const page of ['/index.html', '/product.html', '/auth.html', '/orders.html', '/dashboard.html']) {
    const res = await fetch(`${BASE}${page}`);
    assert.equal(res.status, 200, `Expected 200 for ${page}`);
  }

  const prodRes = await fetch(`${BASE}/api/products?category=Seating`);
  const prodData = await prodRes.json();
  assert.equal(prodRes.status, 200);
  assert.equal(prodData.products.length, 2);
  assert.ok(prodData.categories.find((c) => c.category === 'All' && c.count === 8));
});

test('product details returns specs, variants, reviews, and related products', async () => {
  const res = await fetch(`${BASE}/api/products/solis-boucle-lounge-chair`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.product.sku, 'NC-SEA-001');
  assert.ok(Array.isArray(data.product.variants) && data.product.variants.length >= 2);
  assert.ok(data.reviews.length >= 3);
  assert.ok(data.related.length >= 1);
});

test('user registration, login, cart persistence, promo, and transactional order processing', async () => {
  const email = `testuser_${Date.now()}@novacommerce.co`;
  const regRes = await fetch(`${BASE}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Test Collector', email, password: 'Password123' })
  });
  assert.equal(regRes.status, 201);
  const regData = await regRes.json();
  assert.equal(regData.user.email, email);
  const authHeader = { Authorization: `Bearer ${regData.token}`, 'Content-Type': 'application/json' };

  // Add item to persistent SQLite cart
  const addRes = await fetch(`${BASE}/api/cart`, {
    method: 'POST',
    headers: authHeader,
    body: JSON.stringify({ productId: 1, variant: 'Chalk Boucle', quantity: 2 })
  });
  assert.equal(addRes.status, 201);
  const cartData = await addRes.json();
  assert.equal(cartData.count, 2);
  assert.equal(cartData.subtotal, 1360);

  // Validate promo
  const promoRes = await fetch(`${BASE}/api/promo/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: 'NOVA10' })
  });
  assert.equal(promoRes.status, 200);

  // Place order
  const orderRes = await fetch(`${BASE}/api/orders`, {
    method: 'POST',
    headers: authHeader,
    body: JSON.stringify({
      shipping_address: '100 Gallery Way',
      shipping_city: 'Seattle, WA',
      shipping_postal: '98101',
      payment_method: 'Credit Card',
      promo_code: 'NOVA10'
    })
  });
  assert.equal(orderRes.status, 201);
  const { order } = await orderRes.json();
  assert.ok(order.order_number.startsWith('#NC-'));
  assert.equal(order.discount, 136);
  assert.equal(order.status, 'Paid');

  // Verify cart cleared and stock decremented (24 -> 22)
  const postCart = await (await fetch(`${BASE}/api/cart`, { headers: authHeader })).json();
  assert.equal(postCart.count, 0);

  const postProd = await (await fetch(`${BASE}/api/products/1`)).json();
  assert.equal(postProd.product.stock, 22);

  // Verify non-admin cannot change order status
  const forbiddenRes = await fetch(`${BASE}/api/orders/${order.id}/status`, {
    method: 'PATCH',
    headers: authHeader,
    body: JSON.stringify({ status: 'Shipped' })
  });
  assert.equal(forbiddenRes.status, 403);
});

test('admin login, order status update, and live dashboard analytics', async () => {
  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@novacommerce.co', password: 'Admin123!' })
  });
  assert.equal(loginRes.status, 200);
  const { token } = await loginRes.json();
  const adminHeader = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const analyticsRes = await fetch(`${BASE}/api/analytics`);
  assert.equal(analyticsRes.status, 200);
  const analytics = await analyticsRes.json();
  assert.ok(analytics.kpis.revenue > 0);
  assert.ok(analytics.monthlySales.length >= 6);
  assert.ok(analytics.topProducts.length === 4);

  const targetOrder = analytics.recentOrders[0];
  const patchRes = await fetch(`${BASE}/api/orders/${targetOrder.id}/status`, {
    method: 'PATCH',
    headers: adminHeader,
    body: JSON.stringify({ status: 'Delivered' })
  });
  assert.equal(patchRes.status, 200);
  const patched = await patchRes.json();
  assert.equal(patched.order.status, 'Delivered');
});
