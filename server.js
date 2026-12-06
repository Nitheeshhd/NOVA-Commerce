import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, initDatabase } from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || randomBytes(32).toString('hex');

initDatabase();

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// ─── Helpers ────────────────────────────────────────────────────────────────
function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, name: user.name, role: user.role },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function getAuthUser(req) {
  const bearer = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7)
    : null;
  const token = req.cookies?.nova_token || bearer;
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = db.prepare(
      'SELECT id, name, email, role, avatar_color, created_at FROM users WHERE id = ?'
    ).get(decoded.id);
    return user || null;
  } catch {
    return null;
  }
}

function requireAuth(req, res, next) {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  if (user.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
  req.user = user;
  next();
}

function formatProduct(row) {
  if (!row) return null;
  return {
    ...row,
    gallery: JSON.parse(row.gallery_json || '[]'),
    variants: JSON.parse(row.variants_json || '[]'),
    specs: JSON.parse(row.specs_json || '{}'),
    featured: Boolean(row.featured)
  };
}

const PROMO_CODES = {
  NOVA10: { rate: 0.10, label: '10% Studio Welcome' },
  WELCOME15: { rate: 0.15, label: '15% First Order' },
  CURATED20: { rate: 0.20, label: '20% Trade Tier' }
};

// ─── Health ─────────────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'nova-commerce', timestamp: new Date().toISOString() });
});

// ─── Auth Routes ────────────────────────────────────────────────────────────
app.post('/api/auth/register', (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (name.length < 2) return res.status(400).json({ error: 'Please enter your full name.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const palette = ['#2F3B1F', '#4E5D33', '#6E7A48', '#8C7A5B', '#3B4A28'];
  const avatarColor = palette[Math.floor(Math.random() * palette.length)];
  const passwordHash = bcrypt.hashSync(password, 10);

  const result = db.prepare(
    'INSERT INTO users (name, email, password_hash, role, avatar_color) VALUES (?, ?, ?, ?, ?)'
  ).run(name, email, passwordHash, 'customer', avatarColor);

  const user = db.prepare(
    'SELECT id, name, email, role, avatar_color, created_at FROM users WHERE id = ?'
  ).get(result.lastInsertRowid);

  const token = signToken(user);
  res.cookie('nova_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
  res.status(201).json({ user, token });
});

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const user = {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    avatar_color: row.avatar_color,
    created_at: row.created_at
  };

  const token = signToken(user);
  res.cookie('nova_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
  res.json({ user, token });
});

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('nova_token');
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  const user = getAuthUser(req);
  res.json({ user });
});

// ─── Product Routes ─────────────────────────────────────────────────────────
app.get('/api/products', (req, res) => {
  const { category, search, sort = 'featured', featured } = req.query;
  const conditions = [];
  const params = [];

  if (category && category !== 'All') {
    conditions.push('category = ?');
    params.push(category);
  }
  if (search) {
    conditions.push('(LOWER(name) LIKE ? OR LOWER(subtitle) LIKE ? OR LOWER(category) LIKE ?)');
    const q = `%${String(search).trim().toLowerCase()}%`;
    params.push(q, q, q);
  }
  if (featured === '1' || featured === 'true') {
    conditions.push('featured = 1');
  }

  let orderBy = 'featured DESC, units_sold DESC';
  if (sort === 'price-asc') orderBy = 'price ASC';
  else if (sort === 'price-desc') orderBy = 'price DESC';
  else if (sort === 'bestselling') orderBy = 'units_sold DESC';
  else if (sort === 'rating') orderBy = 'rating DESC, reviews_count DESC';
  else if (sort === 'newest') orderBy = 'id DESC';

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT * FROM products ${whereClause} ORDER BY ${orderBy}`).all(...params);
  const categoryRows = db.prepare(
    'SELECT category, COUNT(*) AS count FROM products GROUP BY category ORDER BY category ASC'
  ).all();
  const totalCount = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;

  res.json({
    products: rows.map(formatProduct),
    categories: [{ category: 'All', count: totalCount }, ...categoryRows]
  });
});

app.get('/api/products/:idOrSlug', (req, res) => {
  const key = req.params.idOrSlug;
  const row = /^\d+$/.test(key)
    ? db.prepare('SELECT * FROM products WHERE id = ?').get(Number(key))
    : db.prepare('SELECT * FROM products WHERE slug = ?').get(key);

  if (!row) return res.status(404).json({ error: 'Product not found' });

  const reviews = db.prepare(
    'SELECT id, author_name, rating, title, comment, created_at FROM reviews WHERE product_id = ? ORDER BY id DESC'
  ).all(row.id);

  const relatedRows = db.prepare(
    'SELECT * FROM products WHERE id != ? AND (category = ? OR featured = 1) ORDER BY CASE WHEN category = ? THEN 0 ELSE 1 END, units_sold DESC LIMIT 4'
  ).all(row.id, row.category, row.category);

  res.json({
    product: formatProduct(row),
    reviews,
    related: relatedRows.map(formatProduct)
  });
});

app.post('/api/products/:id/reviews', requireAuth, (req, res) => {
  const productId = Number(req.params.id);
  const product = db.prepare('SELECT id FROM products WHERE id = ?').get(productId);
  if (!product) return res.status(404).json({ error: 'Product not found' });

  const rating = Number(req.body.rating);
  const title = String(req.body.title || '').trim();
  const comment = String(req.body.comment || '').trim();

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Rating must be between 1 and 5.' });
  }
  if (title.length < 2 || comment.length < 5) {
    return res.status(400).json({ error: 'Please include a review title and comment.' });
  }

  db.prepare(
    'INSERT INTO reviews (product_id, user_id, author_name, rating, title, comment) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(productId, req.user.id, req.user.name, rating, title, comment);

  const stats = db.prepare(
    'SELECT COUNT(*) AS count, ROUND(AVG(rating), 1) AS avg_rating FROM reviews WHERE product_id = ?'
  ).get(productId);

  db.prepare('UPDATE products SET rating = ?, reviews_count = ? WHERE id = ?')
    .run(stats.avg_rating || rating, stats.count, productId);

  const reviews = db.prepare(
    'SELECT id, author_name, rating, title, comment, created_at FROM reviews WHERE product_id = ? ORDER BY id DESC'
  ).all(productId);

  res.status(201).json({ reviews, rating: stats.avg_rating, reviews_count: stats.count });
});

app.post('/api/products', requireAdmin, (req, res) => {
  const name = String(req.body.name || '').trim();
  const subtitle = String(req.body.subtitle || 'Curated modern living piece').trim();
  const description = String(req.body.description || subtitle).trim();
  const category = String(req.body.category || 'Seating').trim();
  const price = Number(req.body.price);
  const stock = Number(req.body.stock ?? 20);
  const imageUrl = String(req.body.image_url || '/images/ceramic-vase.jpg').trim();

  if (!name || !Number.isFinite(price) || price <= 0) {
    return res.status(400).json({ error: 'Valid product name and price are required.' });
  }

  const slugBase = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const slug = `${slugBase}-${Date.now().toString().slice(-4)}`;
  const sku = `NC-${category.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

  const result = db.prepare(`
    INSERT INTO products (
      slug, name, subtitle, description, category, price, stock, sku, image_url,
      gallery_json, variants_json, specs_json, badge, featured
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    slug, name, subtitle, description, category, price, Math.max(0, Math.floor(stock)),
    sku, imageUrl, JSON.stringify([imageUrl]),
    JSON.stringify([{ name: 'Natural', hex: '#D8CFC2', priceOffset: 0 }]),
    JSON.stringify({ Materials: 'Artisan curated finish', Warranty: '3-year NOVA guarantee' }),
    'New Arrival', 1
  );

  const created = db.prepare('SELECT * FROM products WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json({ product: formatProduct(created) });
});

app.patch('/api/products/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Product not found' });

  const price = req.body.price !== undefined ? Number(req.body.price) : existing.price;
  const stock = req.body.stock !== undefined ? Math.max(0, Math.floor(Number(req.body.stock))) : existing.stock;

  db.prepare('UPDATE products SET price = ?, stock = ? WHERE id = ?').run(price, stock, id);
  const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  res.json({ product: formatProduct(updated) });
});

// ─── Cart Routes (Authenticated persistent SQLite cart) ─────────────────────
function getUserCartPayload(userId) {
  const rows = db.prepare(`
    SELECT c.id, c.product_id, c.variant, c.quantity,
           p.name, p.slug, p.price, p.stock, p.image_url, p.category, p.variants_json
    FROM cart_items c
    JOIN products p ON p.id = c.product_id
    WHERE c.user_id = ?
    ORDER BY c.id DESC
  `).all(userId);

  const items = rows.map((row) => {
    const variants = JSON.parse(row.variants_json || '[]');
    const matched = variants.find((v) => v.name === row.variant);
    const unitPrice = Number((row.price + (matched?.priceOffset || 0)).toFixed(2));
    return {
      id: row.id,
      product_id: row.product_id,
      slug: row.slug,
      name: row.name,
      category: row.category,
      image_url: row.image_url,
      variant: row.variant,
      variant_hex: matched?.hex || '#D8CFC2',
      unit_price: unitPrice,
      quantity: row.quantity,
      stock: row.stock,
      line_total: Number((unitPrice * row.quantity).toFixed(2))
    };
  });

  const subtotal = Number(items.reduce((sum, i) => sum + i.line_total, 0).toFixed(2));
  return { items, subtotal, count: items.reduce((s, i) => s + i.quantity, 0) };
}

app.get('/api/cart', requireAuth, (req, res) => {
  res.json(getUserCartPayload(req.user.id));
});

app.post('/api/cart', requireAuth, (req, res) => {
  const productId = Number(req.body.productId);
  const quantity = Math.max(1, Math.floor(Number(req.body.quantity || 1)));
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  if (product.stock < 1) return res.status(400).json({ error: 'This piece is currently out of stock.' });

  const variants = JSON.parse(product.variants_json || '[]');
  const variant = String(req.body.variant || variants[0]?.name || 'Natural');

  const existing = db.prepare(
    'SELECT id, quantity FROM cart_items WHERE user_id = ? AND product_id = ? AND variant = ?'
  ).get(req.user.id, productId, variant);

  if (existing) {
    const nextQty = Math.min(product.stock, existing.quantity + quantity);
    db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(nextQty, existing.id);
  } else {
    db.prepare(
      'INSERT INTO cart_items (user_id, product_id, variant, quantity) VALUES (?, ?, ?, ?)'
    ).run(req.user.id, productId, variant, Math.min(product.stock, quantity));
  }

  res.status(201).json(getUserCartPayload(req.user.id));
});

app.post('/api/cart/sync', requireAuth, (req, res) => {
  const guestItems = Array.isArray(req.body.items) ? req.body.items : [];
  for (const g of guestItems) {
    const product = db.prepare('SELECT id, stock, variants_json FROM products WHERE id = ?').get(Number(g.product_id));
    if (!product || product.stock < 1) continue;
    const variants = JSON.parse(product.variants_json || '[]');
    const variant = String(g.variant || variants[0]?.name || 'Natural');
    const qty = Math.max(1, Math.min(product.stock, Math.floor(Number(g.quantity || 1))));

    const existing = db.prepare(
      'SELECT id, quantity FROM cart_items WHERE user_id = ? AND product_id = ? AND variant = ?'
    ).get(req.user.id, product.id, variant);

    if (existing) {
      db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?')
        .run(Math.min(product.stock, existing.quantity + qty), existing.id);
    } else {
      db.prepare('INSERT INTO cart_items (user_id, product_id, variant, quantity) VALUES (?, ?, ?, ?)')
        .run(req.user.id, product.id, variant, qty);
    }
  }
  res.json(getUserCartPayload(req.user.id));
});

app.patch('/api/cart/:itemId', requireAuth, (req, res) => {
  const itemId = Number(req.params.itemId);
  const quantity = Math.floor(Number(req.body.quantity));
  const row = db.prepare(
    'SELECT c.id, p.stock FROM cart_items c JOIN products p ON p.id = c.product_id WHERE c.id = ? AND c.user_id = ?'
  ).get(itemId, req.user.id);

  if (!row) return res.status(404).json({ error: 'Cart item not found' });

  if (quantity <= 0) {
    db.prepare('DELETE FROM cart_items WHERE id = ?').run(itemId);
  } else {
    db.prepare('UPDATE cart_items SET quantity = ? WHERE id = ?').run(Math.min(row.stock, quantity), itemId);
  }
  res.json(getUserCartPayload(req.user.id));
});

app.delete('/api/cart/:itemId', requireAuth, (req, res) => {
  db.prepare('DELETE FROM cart_items WHERE id = ? AND user_id = ?').run(Number(req.params.itemId), req.user.id);
  res.json(getUserCartPayload(req.user.id));
});

app.delete('/api/cart', requireAuth, (req, res) => {
  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.user.id);
  res.json(getUserCartPayload(req.user.id));
});

// ─── Promo Validation ───────────────────────────────────────────────────────
app.post('/api/promo/validate', (req, res) => {
  const code = String(req.body.code || '').trim().toUpperCase();
  const promo = PROMO_CODES[code];
  if (!promo) return res.status(404).json({ error: 'Promo code not recognized. Try NOVA10 or WELCOME15.' });
  res.json({ code, ...promo });
});

// ─── Orders & Checkout ──────────────────────────────────────────────────────
app.post('/api/orders', (req, res) => {
  const authUser = getAuthUser(req);
  const customerName = String(req.body.customer_name || authUser?.name || '').trim();
  const customerEmail = String(req.body.customer_email || authUser?.email || '').trim().toLowerCase();
  const shippingAddress = String(req.body.shipping_address || '').trim();
  const shippingCity = String(req.body.shipping_city || '').trim();
  const shippingPostal = String(req.body.shipping_postal || '').trim();
  const paymentMethod = String(req.body.payment_method || 'Credit Card').trim();
  const promoInput = String(req.body.promo_code || '').trim().toUpperCase();

  if (!customerName || !customerEmail || !shippingAddress || !shippingCity) {
    return res.status(400).json({ error: 'Please complete your name, email, street address, and city.' });
  }

  let requestedItems = Array.isArray(req.body.items) ? req.body.items : [];
  if (authUser && requestedItems.length === 0) {
    requestedItems = db.prepare(
      'SELECT product_id, variant, quantity FROM cart_items WHERE user_id = ?'
    ).all(authUser.id);
  }

  if (requestedItems.length === 0) {
    return res.status(400).json({ error: 'Your shopping bag is empty.' });
  }

  try {
    db.exec('BEGIN IMMEDIATE;');

    const resolvedItems = [];
    let subtotal = 0;

    for (const item of requestedItems) {
      const productId = Number(item.product_id);
      const qty = Math.max(1, Math.floor(Number(item.quantity || 1)));
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
      if (!product) {
        throw Object.assign(new Error(`Product #${productId} no longer exists.`), { status: 404 });
      }
      if (product.stock < qty) {
        throw Object.assign(
          new Error(`Only ${product.stock} unit(s) remaining for ${product.name}.`),
          { status: 400 }
        );
      }

      const variants = JSON.parse(product.variants_json || '[]');
      const variantName = String(item.variant || variants[0]?.name || 'Natural');
      const matched = variants.find((v) => v.name === variantName);
      const unitPrice = Number((product.price + (matched?.priceOffset || 0)).toFixed(2));
      const lineTotal = Number((unitPrice * qty).toFixed(2));
      subtotal += lineTotal;

      resolvedItems.push({
        productId: product.id,
        productName: product.name,
        productImage: product.image_url,
        variant: variantName,
        unitPrice,
        qty,
        lineTotal
      });

      db.prepare('UPDATE products SET stock = stock - ?, units_sold = units_sold + ? WHERE id = ?')
        .run(qty, qty, product.id);
    }

    subtotal = Number(subtotal.toFixed(2));
    const promo = PROMO_CODES[promoInput];
    const discount = promo ? Number((subtotal * promo.rate).toFixed(2)) : 0;
    const discountedSubtotal = Math.max(0, subtotal - discount);
    const tax = Number((discountedSubtotal * 0.08).toFixed(2));
    const shippingFee = discountedSubtotal >= 250 ? 0 : 18;
    const total = Number((discountedSubtotal + tax + shippingFee).toFixed(2));

    const maxIdRow = db.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM orders').get();
    const orderNumber = `#NC-${1043 + Number(maxIdRow.max_id)}`;
    const initialStatus = paymentMethod === 'Bank Transfer' ? 'Pending' : 'Paid';

    const orderResult = db.prepare(`
      INSERT INTO orders (
        order_number, user_id, customer_name, customer_email,
        shipping_address, shipping_city, shipping_postal,
        payment_method, promo_code, subtotal, tax, discount, shipping_fee, total, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderNumber,
      authUser?.id || null,
      customerName,
      customerEmail,
      shippingAddress,
      shippingCity,
      shippingPostal || '10001',
      paymentMethod,
      promo ? promoInput : null,
      subtotal,
      tax,
      discount,
      shippingFee,
      total,
      initialStatus
    );

    const orderId = orderResult.lastInsertRowid;
    const insertItem = db.prepare(`
      INSERT INTO order_items (
        order_id, product_id, product_name, product_image, variant, unit_price, quantity, line_total
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const ri of resolvedItems) {
      insertItem.run(
        orderId, ri.productId, ri.productName, ri.productImage,
        ri.variant, ri.unitPrice, ri.qty, ri.lineTotal
      );
    }

    if (authUser) {
      db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(authUser.id);
    }

    db.exec('COMMIT;');

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
    res.status(201).json({ order: { ...order, items } });
  } catch (err) {
    try { db.exec('ROLLBACK;'); } catch {}
    res.status(err.status || 500).json({ error: err.message || 'Order processing failed.' });
  }
});

app.get('/api/orders', requireAuth, (req, res) => {
  const showAll = req.user.role === 'admin' && req.query.scope === 'all';
  const orders = showAll
    ? db.prepare('SELECT * FROM orders ORDER BY id DESC').all()
    : db.prepare('SELECT * FROM orders WHERE user_id = ? OR customer_email = ? ORDER BY id DESC')
        .all(req.user.id, req.user.email);

  const getItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
  const enriched = orders.map((o) => ({ ...o, items: getItems.all(o.id) }));
  res.json({ orders: enriched });
});

app.get('/api/orders/:id', (req, res) => {
  const key = decodeURIComponent(req.params.id);
  const order = /^\d+$/.test(key)
    ? db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(key))
    : db.prepare('SELECT * FROM orders WHERE order_number = ?').get(key);

  if (!order) return res.status(404).json({ error: 'Order not found' });
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
  res.json({ order: { ...order, items } });
});

app.patch('/api/orders/:id/status', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body.status || '').trim();
  const valid = ['Pending', 'Paid', 'Shipped', 'Delivered', 'Cancelled'];
  if (!valid.includes(status)) {
    return res.status(400).json({ error: 'Invalid status value.' });
  }
  const existing = db.prepare('SELECT id FROM orders WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Order not found' });

  db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, id);
  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(id);
  res.json({ order: { ...updated, items } });
});

// ─── Dashboard Analytics ────────────────────────────────────────────────────
app.get('/api/analytics', (_req, res) => {
  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN total ELSE 0 END), 0) AS revenue,
      COUNT(*) AS orders_count,
      COALESCE(AVG(CASE WHEN status != 'Cancelled' THEN total END), 0) AS avg_order
    FROM orders
  `).get();

  const customersCount = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'customer'").get().count;

  const monthlyRows = db.prepare(`
    SELECT
      strftime('%Y-%m', created_at) AS ym,
      ROUND(COALESCE(SUM(CASE WHEN status != 'Cancelled' THEN total ELSE 0 END), 0), 2) AS revenue,
      COUNT(*) AS orders
    FROM orders
    GROUP BY ym
    ORDER BY ym ASC
    LIMIT 12
  `).all();

  const categoryBreakdown = db.prepare(`
    SELECT
      p.category,
      SUM(oi.line_total) AS revenue,
      SUM(oi.quantity) AS units
    FROM order_items oi
    JOIN products p ON p.id = oi.product_id
    GROUP BY p.category
    ORDER BY revenue DESC
  `).all();

  const topProducts = db.prepare(`
    SELECT id, slug, name, category, price, stock, image_url, units_sold,
           ROUND(price * units_sold, 2) AS total_revenue
    FROM products
    ORDER BY units_sold DESC
    LIMIT 4
  `).all();

  const recentOrders = db.prepare(`
    SELECT o.*, u.avatar_color
    FROM orders o
    LEFT JOIN users u ON u.id = o.user_id
    ORDER BY o.id DESC
    LIMIT 8
  `).all();

  const getItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
  const enrichedRecent = recentOrders.map((o) => ({ ...o, items: getItems.all(o.id) }));

  res.json({
    kpis: {
      revenue: Number(totals.revenue.toFixed(2)),
      orders: totals.orders_count,
      customers: customersCount,
      avgOrder: Number(totals.avg_order.toFixed(2)),
      conversionRate: 3.8
    },
    monthlySales: monthlyRows,
    categoryBreakdown,
    topProducts,
    recentOrders: enrichedRecent
  });
});

app.listen(PORT, () => {
  console.log(`NOVA Commerce server running at http://localhost:${PORT}`);
});
