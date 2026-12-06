import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = process.env.NOVA_DB_PATH || path.join(dataDir, 'nova_commerce.sqlite');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer',
      avatar_color TEXT NOT NULL DEFAULT '#2F3B1F',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      price REAL NOT NULL,
      compare_at_price REAL,
      stock INTEGER NOT NULL DEFAULT 0,
      sku TEXT UNIQUE NOT NULL,
      image_url TEXT NOT NULL,
      gallery_json TEXT NOT NULL DEFAULT '[]',
      variants_json TEXT NOT NULL DEFAULT '[]',
      specs_json TEXT NOT NULL DEFAULT '{}',
      badge TEXT,
      rating REAL NOT NULL DEFAULT 4.8,
      reviews_count INTEGER NOT NULL DEFAULT 0,
      units_sold INTEGER NOT NULL DEFAULT 0,
      featured INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cart_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      variant TEXT NOT NULL DEFAULT 'Natural',
      quantity INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, product_id, variant)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT UNIQUE NOT NULL,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      shipping_address TEXT NOT NULL,
      shipping_city TEXT NOT NULL,
      shipping_postal TEXT NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'Credit Card',
      promo_code TEXT,
      subtotal REAL NOT NULL,
      tax REAL NOT NULL,
      discount REAL NOT NULL DEFAULT 0,
      shipping_fee REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
      product_name TEXT NOT NULL,
      product_image TEXT NOT NULL,
      variant TEXT NOT NULL,
      unit_price REAL NOT NULL,
      quantity INTEGER NOT NULL,
      line_total REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      author_name TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
      title TEXT NOT NULL,
      comment TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  seedIfEmpty();
}

function seedIfEmpty() {
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount > 0) return;

  const adminHash = bcrypt.hashSync('Admin123!', 10);
  const customerHash = bcrypt.hashSync('Shop123!', 10);

  const insertUser = db.prepare(`
    INSERT INTO users (name, email, password_hash, role, avatar_color, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const adminId = insertUser.run('Elena Vance', 'admin@novacommerce.co', adminHash, 'admin', '#2B3618', '2026-01-05 09:00:00').lastInsertRowid;
  const emmaId = insertUser.run('Emma Wilson', 'emma@novacommerce.co', customerHash, 'customer', '#4E5D33', '2026-01-12 14:20:00').lastInsertRowid;
  const noahId = insertUser.run('Noah Smith', 'noah@novacommerce.co', customerHash, 'customer', '#6E7A48', '2026-02-04 11:10:00').lastInsertRowid;
  const oliviaId = insertUser.run('Olivia Brown', 'olivia@novacommerce.co', customerHash, 'customer', '#8C7A5B', '2026-03-19 16:45:00').lastInsertRowid;
  const liamId = insertUser.run('Liam Carter', 'liam@novacommerce.co', customerHash, 'customer', '#3B4A28', '2026-04-22 10:30:00').lastInsertRowid;
  const sophiaId = insertUser.run('Sophia Chen', 'sophia@novacommerce.co', customerHash, 'customer', '#55613B', '2026-05-14 17:15:00').lastInsertRowid;

  const products = [
    {
      slug: 'solis-boucle-lounge-chair',
      name: 'Solis Boucle Lounge Chair',
      subtitle: 'Sculpted Belgian boucle upholstery on kiln-dried white oak',
      description: 'Designed for unhurried mornings and architectural quiet. The Solis Lounge Chair pairs a deeply cushioned Belgian wool-boucle silhouette with a warm solid European white oak plinth. Ergonomically pitched at 104 degrees to cradle posture while preserving an airy, low-profile footprint.',
      category: 'Seating',
      price: 680.00,
      compare_at_price: 790.00,
      stock: 24,
      sku: 'NC-SEA-001',
      image_url: '/images/boucle-chair.jpg',
      gallery: ['/images/boucle-chair.jpg', '/images/hero-living.jpg'],
      variants: [
        { name: 'Chalk Boucle', hex: '#EDE8DC', priceOffset: 0 },
        { name: 'Oatmeal Linen', hex: '#D4CBB8', priceOffset: 0 },
        { name: 'Moss Velvet', hex: '#4B5832', priceOffset: 45 }
      ],
      specs: {
        Dimensions: '82 cm W × 86 cm D × 74 cm H',
        SeatHeight: '41 cm',
        Materials: 'Belgian wool-blend boucle, FSC-certified white oak',
        Weight: '24.5 kg',
        Care: 'Spot clean with pH-neutral upholstery foam',
        Warranty: '5-year structural frame warranty'
      },
      badge: 'Bestseller',
      rating: 4.9,
      reviews_count: 3,
      units_sold: 248,
      featured: 1
    },
    {
      slug: 'kanso-minimalist-oak-chair',
      name: 'Kanso Minimalist Armchair',
      subtitle: 'Architectural ash wood frame with tactile linen cushions',
      description: 'Inspired by Japanese joinery and Nordic proportion, the Kanso Armchair features hand-sanded mortise-and-tenon joints and removable high-resilience cushions wrapped in breathable raw linen.',
      category: 'Seating',
      price: 540.00,
      compare_at_price: 620.00,
      stock: 18,
      sku: 'NC-SEA-002',
      image_url: '/images/minimalist-chair.jpg',
      gallery: ['/images/minimalist-chair.jpg', '/images/boucle-chair.jpg'],
      variants: [
        { name: 'Natural Oak / Cream', hex: '#C7A97E', priceOffset: 0 },
        { name: 'Smoked Walnut', hex: '#5D4430', priceOffset: 60 },
        { name: 'Sage Linen', hex: '#7A8861', priceOffset: 20 }
      ],
      specs: {
        Dimensions: '76 cm W × 79 cm D × 76 cm H',
        SeatHeight: '42 cm',
        Materials: 'Solid ash timber, stonewashed European linen',
        Weight: '19.2 kg',
        Care: 'Removable dry-cleanable cushion covers',
        Warranty: '5-year joinery warranty'
      },
      badge: 'Studio Pick',
      rating: 4.8,
      reviews_count: 2,
      units_sold: 194,
      featured: 1
    },
    {
      slug: 'aura-ceramic-stoneware-vase',
      name: 'Aura Matte Ceramic Vase',
      subtitle: 'Hand-thrown speckled stoneware vessel for botanical stems',
      description: 'Wheel-thrown in small batches from mineral-rich clay and finished with a raw satin sand glaze. Waterproof glazed interior accommodates fresh olive branches, dried grasses, or sculptural solo display.',
      category: 'Ceramics',
      price: 118.00,
      compare_at_price: null,
      stock: 42,
      sku: 'NC-CER-003',
      image_url: '/images/ceramic-vase.jpg',
      gallery: ['/images/ceramic-vase.jpg', '/images/hero-living.jpg'],
      variants: [
        { name: 'Warm Sand', hex: '#D8CFC2', priceOffset: 0 },
        { name: 'Raw Travertine', hex: '#C3B6A1', priceOffset: 10 },
        { name: 'Deep Olive', hex: '#3A4628', priceOffset: 12 }
      ],
      specs: {
        Dimensions: '24 cm Ø × 26 cm H',
        Opening: '7.5 cm neck diameter',
        Materials: 'High-fired speckled stoneware clay',
        Weight: '2.1 kg',
        Care: 'Hand wash with warm water',
        Origin: 'Small-batch artisan kiln, Portugal'
      },
      badge: 'Bestseller',
      rating: 4.9,
      reviews_count: 2,
      units_sold: 186,
      featured: 1
    },
    {
      slug: 'luma-travertine-linen-lamp',
      name: 'Luma Travertine Linen Lamp',
      subtitle: 'Honed Italian travertine base with warm oatmeal linen shade',
      description: 'Cast a soft architectural glow across bedside tables or reading corners. The Luma Lamp balances raw porous Roman travertine against an organic Belgian linen drum shade and brushed brass dimmer toggle.',
      category: 'Lighting',
      price: 229.00,
      compare_at_price: 265.00,
      stock: 31,
      sku: 'NC-LGT-004',
      image_url: '/images/linen-lamp.jpg',
      gallery: ['/images/linen-lamp.jpg', '/images/mushroom-lamp.jpg'],
      variants: [
        { name: 'Roman Travertine', hex: '#D6C8B4', priceOffset: 0 },
        { name: 'Sandstone Matte', hex: '#C2B49B', priceOffset: 0 }
      ],
      specs: {
        Dimensions: '34 cm Ø × 46 cm H',
        BulbSpec: 'E27 Warm LED 2700K included (dimmable)',
        Materials: 'Honed travertine, woven linen, braided linen cord',
        Weight: '4.4 kg',
        CordLength: '2.2 meters with inline rotary dimmer',
        Certification: 'UL & CE listed'
      },
      badge: 'Top Rated',
      rating: 4.9,
      reviews_count: 2,
      units_sold: 142,
      featured: 1
    },
    {
      slug: 'sienna-olive-dome-lamp',
      name: 'Sienna Olive Dome Lamp',
      subtitle: 'Glossy lacquered steel mushroom lamp with ambient diffuser',
      description: 'A playful sculptural silhouette rendered in deep moss-olive lacquer. Its spun-metal dome directs warm downward illumination without glare, perfect for credenzas, desks, and dining sideboards.',
      category: 'Lighting',
      price: 185.00,
      compare_at_price: 210.00,
      stock: 27,
      sku: 'NC-LGT-005',
      image_url: '/images/mushroom-lamp.jpg',
      gallery: ['/images/mushroom-lamp.jpg', '/images/hero-living.jpg'],
      variants: [
        { name: 'Forest Olive', hex: '#4D5D28', priceOffset: 0 },
        { name: 'Chartreuse Gloss', hex: '#B9D431', priceOffset: 15 },
        { name: 'Warm Ivory', hex: '#EAE4D7', priceOffset: 0 }
      ],
      specs: {
        Dimensions: '28 cm Ø × 36 cm H',
        BulbSpec: 'Dual E14 warm LED 2700K included',
        Materials: 'Powder-coated spun aluminum, polycarbonate diffuser',
        Weight: '2.9 kg',
        CordLength: '2.0 meters fabric-wrapped',
        Warranty: '3-year electronics warranty'
      },
      badge: 'New Arrival',
      rating: 4.7,
      reviews_count: 1,
      units_sold: 118,
      featured: 0
    },
    {
      slug: 'cora-fluted-oak-side-table',
      name: 'Cora Fluted Oak Side Table',
      subtitle: 'Carved solid oak cylinder plinth with satin matte oil finish',
      description: 'Precision CNC-fluted from sustainably harvested solid white oak and hand-rubbed with plant-based hardwax oil. Doubles gracefully as a sculptural bedside pedestal or living room drink table.',
      category: 'Tables',
      price: 345.00,
      compare_at_price: 395.00,
      stock: 15,
      sku: 'NC-TBL-006',
      image_url: '/images/oak-table.jpg',
      gallery: ['/images/oak-table.jpg', '/images/hero-living.jpg'],
      variants: [
        { name: 'Natural White Oak', hex: '#B58E63', priceOffset: 0 },
        { name: 'Ebonized Ash', hex: '#2B2927', priceOffset: 25 }
      ],
      specs: {
        Dimensions: '42 cm Ø × 48 cm H',
        LoadCapacity: '45 kg',
        Materials: '100% solid kiln-dried European oak',
        Weight: '11.8 kg',
        Care: 'Wipe with dry microfiber cloth; re-oil annually',
        Origin: 'Crafted in Denmark'
      },
      badge: 'Limited',
      rating: 4.8,
      reviews_count: 1,
      units_sold: 96,
      featured: 0
    },
    {
      slug: 'verve-merino-olive-throw',
      name: 'Verve Merino Olive Throw',
      subtitle: 'Loom-woven extra-fine merino wool blanket with twisted fringe',
      description: 'Exceptionally soft yet structured, our Verve Throw is woven from mulesing-free Australian merino wool in a rich moss-olive hue that anchors neutral sofas and linen bedding.',
      category: 'Textiles',
      price: 145.00,
      compare_at_price: null,
      stock: 54,
      sku: 'NC-TXT-007',
      image_url: '/images/olive-throw.jpg',
      gallery: ['/images/olive-throw.jpg', '/images/hero-living.jpg'],
      variants: [
        { name: 'Deep Moss Olive', hex: '#3B4820', priceOffset: 0 },
        { name: 'Oatmeal Heather', hex: '#DCD4C3', priceOffset: 0 },
        { name: 'Charcoal Pine', hex: '#283022', priceOffset: 0 }
      ],
      specs: {
        Dimensions: '140 cm × 200 cm (plus 8 cm fringe)',
        GSM: '380 GSM double-faced weave',
        Materials: '100% Extra-fine Merino Wool',
        Weight: '0.95 kg',
        Care: 'Cold wool wash or dry clean',
        Origin: 'Woven in Lithuania'
      },
      badge: null,
      rating: 4.9,
      reviews_count: 1,
      units_sold: 165,
      featured: 0
    },
    {
      slug: 'sabi-stoneware-tea-set',
      name: 'Sabi Ceramic Vessel Set',
      subtitle: 'Three-piece speckled stoneware carafe and tasting cups',
      description: 'A tactile ritual for slow afternoons. Includes one 650ml pouring carafe and two handleless tasting cups, glazed inside with clear food-safe mineral glaze and left raw tactile stoneware outside.',
      category: 'Ceramics',
      price: 92.00,
      compare_at_price: 110.00,
      stock: 36,
      sku: 'NC-CER-008',
      image_url: '/images/tea-vessel.jpg',
      gallery: ['/images/tea-vessel.jpg', '/images/ceramic-vase.jpg'],
      variants: [
        { name: 'Speckled Limestone', hex: '#E0D9CD', priceOffset: 0 },
        { name: 'Kiln Ash Olive', hex: '#636B4E', priceOffset: 8 }
      ],
      specs: {
        Capacity: 'Carafe 650 ml · Cups 180 ml each',
        PieceCount: '3 pieces (1 carafe + 2 cups)',
        Materials: 'Lead-free stoneware, raw matte exterior',
        Weight: '1.15 kg',
        Care: 'Dishwasher and microwave safe',
        Origin: 'Artisan studio, Kyoto'
      },
      badge: 'New Arrival',
      rating: 4.8,
      reviews_count: 1,
      units_sold: 129,
      featured: 0
    }
  ];

  const insertProduct = db.prepare(`
    INSERT INTO products (
      slug, name, subtitle, description, category, price, compare_at_price,
      stock, sku, image_url, gallery_json, variants_json, specs_json,
      badge, rating, reviews_count, units_sold, featured
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const productIds = [];
  for (const p of products) {
    const id = insertProduct.run(
      p.slug, p.name, p.subtitle, p.description, p.category, p.price,
      p.compare_at_price, p.stock, p.sku, p.image_url,
      JSON.stringify(p.gallery), JSON.stringify(p.variants), JSON.stringify(p.specs),
      p.badge, p.rating, p.reviews_count, p.units_sold, p.featured
    ).lastInsertRowid;
    productIds.push({ id, ...p });
  }

  // Seed initial reviews
  const insertReview = db.prepare(`
    INSERT INTO reviews (product_id, user_id, author_name, rating, title, comment, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertReview.run(productIds[0].id, emmaId, 'Emma Wilson', 5, 'Gallery-worthy comfort', 'The boucle texture feels extraordinarily substantial and the low oak plinth makes our living room look twice as airy.', '2026-04-12 10:15:00');
  insertReview.run(productIds[0].id, noahId, 'Noah Smith', 5, 'Worth every penny', 'Arrived fully assembled with protective felt glides. Zero off-gassing and supportive enough for long reading sessions.', '2026-05-02 18:40:00');
  insertReview.run(productIds[0].id, oliviaId, 'Olivia Brown', 4, 'Gorgeous silhouette', 'Slightly firmer seat than a sink-in sofa, which I actually prefer. Chalk Boucle looks luminous in morning light.', '2026-05-28 09:05:00');
  insertReview.run(productIds[1].id, liamId, 'Liam Carter', 5, 'Impeccable joinery', 'Smooth oak armrests and clean seams on the linen cushions.', '2026-05-10 15:22:00');
  insertReview.run(productIds[2].id, sophiaId, 'Sophia Chen', 5, 'Perfect sculptural texture', 'Holds olive branches upright effortlessly and looks like an art gallery piece even empty.', '2026-05-18 11:30:00');
  insertReview.run(productIds[3].id, emmaId, 'Emma Wilson', 5, 'Warmest evening ambiance', 'The honed travertine base is heavy and natural, and the rotary dimmer works smoothly.', '2026-05-24 20:10:00');

  // Seed historical orders across Jan - Jun 2026 for realistic analytics + recent orders table
  const historicalOrders = [
    { num: '#NC-1031', uid: liamId, name: 'Liam Carter', email: 'liam@novacommerce.co', date: '2026-01-18 13:20:00', status: 'Delivered', method: 'Credit Card', items: [[0, 2], [2, 3]] },
    { num: '#NC-1032', uid: sophiaId, name: 'Sophia Chen', email: 'sophia@novacommerce.co', date: '2026-01-27 16:45:00', status: 'Delivered', method: 'Apple Pay', items: [[1, 1], [3, 2]] },
    { num: '#NC-1033', uid: emmaId, name: 'Emma Wilson', email: 'emma@novacommerce.co', date: '2026-02-09 11:05:00', status: 'Delivered', method: 'Credit Card', items: [[0, 1], [5, 2], [6, 2]] },
    { num: '#NC-1034', uid: noahId, name: 'Noah Smith', email: 'noah@novacommerce.co', date: '2026-02-21 19:30:00', status: 'Delivered', method: 'Shop Pay', items: [[4, 3], [7, 2]] },
    { num: '#NC-1035', uid: oliviaId, name: 'Olivia Brown', email: 'olivia@novacommerce.co', date: '2026-03-08 10:15:00', status: 'Delivered', method: 'Credit Card', items: [[0, 2], [1, 1], [3, 1]] },
    { num: '#NC-1036', uid: liamId, name: 'Liam Carter', email: 'liam@novacommerce.co', date: '2026-03-22 14:50:00', status: 'Delivered', method: 'Bank Transfer', items: [[5, 2], [2, 2]] },
    { num: '#NC-1037', uid: sophiaId, name: 'Sophia Chen', email: 'sophia@novacommerce.co', date: '2026-04-11 09:40:00', status: 'Delivered', method: 'Apple Pay', items: [[0, 2], [4, 2], [6, 3]] },
    { num: '#NC-1038', uid: noahId, name: 'Noah Smith', email: 'noah@novacommerce.co', date: '2026-04-26 17:10:00', status: 'Delivered', method: 'Credit Card', items: [[1, 2], [5, 1], [7, 2]] },
    { num: '#NC-1039', uid: oliviaId, name: 'Olivia Brown', email: 'olivia@novacommerce.co', date: '2026-05-14 12:25:00', status: 'Delivered', method: 'Credit Card', items: [[0, 3], [3, 2], [2, 2]] },
    { num: '#NC-1040', uid: oliviaId, name: 'Olivia Brown', email: 'olivia@novacommerce.co', date: '2026-06-03 15:18:00', status: 'Pending', method: 'Shop Pay', items: [[3, 1], [7, 1]] },
    { num: '#NC-1041', uid: noahId, name: 'Noah Smith', email: 'noah@novacommerce.co', date: '2026-06-11 09:42:00', status: 'Shipped', method: 'Apple Pay', items: [[2, 1], [6, 1]] },
    { num: '#NC-1042', uid: emmaId, name: 'Emma Wilson', email: 'emma@novacommerce.co', date: '2026-06-18 18:05:00', status: 'Paid', method: 'Credit Card', items: [[0, 1], [4, 1]] }
  ];

  const insertOrder = db.prepare(`
    INSERT INTO orders (
      order_number, user_id, customer_name, customer_email,
      shipping_address, shipping_city, shipping_postal,
      payment_method, promo_code, subtotal, tax, discount, shipping_fee, total, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertOrderItem = db.prepare(`
    INSERT INTO order_items (
      order_id, product_id, product_name, product_image, variant, unit_price, quantity, line_total
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const ord of historicalOrders) {
    let subtotal = 0;
    const resolvedItems = ord.items.map(([idx, qty]) => {
      const prod = productIds[idx];
      const lineTotal = Number((prod.price * qty).toFixed(2));
      subtotal += lineTotal;
      return { prod, qty, lineTotal };
    });
    subtotal = Number(subtotal.toFixed(2));
    const tax = Number((subtotal * 0.08).toFixed(2));
    const total = Number((subtotal + tax).toFixed(2));

    const orderId = insertOrder.run(
      ord.num, ord.uid, ord.name, ord.email,
      '418 Mercer Courtyard, Suite 4B', 'New York, NY', '10013',
      ord.method, null, subtotal, tax, 0, 0, total, ord.status, ord.date
    ).lastInsertRowid;

    for (const item of resolvedItems) {
      const firstVariant = item.prod.variants[0]?.name || 'Natural';
      insertOrderItem.run(
        orderId, item.prod.id, item.prod.name, item.prod.image_url,
        firstVariant, item.prod.price, item.qty, item.lineTotal
      );
    }
  }
}
