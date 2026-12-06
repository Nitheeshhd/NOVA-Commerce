const GUEST_CART_KEY = 'nova_guest_cart_v1';
const WISHLIST_KEY = 'nova_wishlist_v1';

export const state = {
  user: null,
  cart: { items: [], subtotal: 0, count: 0 },
  promo: null, // { code, rate, label }
  paymentMethod: 'Credit Card',
  wishlist: new Set(JSON.parse(localStorage.getItem(WISHLIST_KEY) || '[]')),
  onCartChangeCallbacks: [],
  onAuthChangeCallbacks: []
};

export function formatMoney(n) {
  return '$' + Number(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function toast(message, type = 'success') {
  let stack = document.getElementById('toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'toast-stack';
    stack.className = 'toast-stack';
    document.body.appendChild(stack);
  }
  const el = document.createElement('div');
  el.className = `toast ${type === 'error' ? 'error' : ''}`;
  el.innerHTML = `<span class="toast-dot"></span><span>${escapeHtml(message)}</span>`;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(10px)';
    el.style.transition = 'all 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 3000);
}

export async function api(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

// ─── Wishlist ───────────────────────────────────────────────────────────────
export function toggleWishlist(productId) {
  const id = Number(productId);
  if (state.wishlist.has(id)) {
    state.wishlist.delete(id);
    toast('Removed from saved pieces');
  } else {
    state.wishlist.add(id);
    toast('Saved to your collection');
  }
  localStorage.setItem(WISHLIST_KEY, JSON.stringify([...state.wishlist]));
  return state.wishlist.has(id);
}

// ─── Auth Session ───────────────────────────────────────────────────────────
export async function loadSession() {
  try {
    const { user } = await api('/api/auth/me');
    state.user = user;
  } catch {
    state.user = null;
  }
  await refreshCart();
  updateHeaderUserUI();
  state.onAuthChangeCallbacks.forEach((cb) => cb(state.user));
  return state.user;
}

export async function syncGuestCartOnLogin() {
  const guest = readGuestCart();
  if (guest.length > 0) {
    await api('/api/cart/sync', {
      method: 'POST',
      body: JSON.stringify({ items: guest })
    });
    localStorage.removeItem(GUEST_CART_KEY);
  }
  await refreshCart();
}

export async function logout() {
  await api('/api/auth/logout', { method: 'POST' });
  state.user = null;
  await refreshCart();
  updateHeaderUserUI();
  toast('Signed out cleanly');
  state.onAuthChangeCallbacks.forEach((cb) => cb(null));
}

// ─── Cart Engine (SQLite when signed in, localStorage for guests) ───────────
function readGuestCart() {
  try {
    return JSON.parse(localStorage.getItem(GUEST_CART_KEY) || '[]');
  } catch {
    return [];
  }
}

function writeGuestCart(items) {
  localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
}

function computeGuestCartPayload(items) {
  const normalized = items.map((i, idx) => ({
    ...i,
    id: i.id || `g-${i.product_id}-${idx}`,
    line_total: Number((i.unit_price * i.quantity).toFixed(2))
  }));
  const subtotal = Number(normalized.reduce((s, i) => s + i.line_total, 0).toFixed(2));
  const count = normalized.reduce((s, i) => s + i.quantity, 0);
  return { items: normalized, subtotal, count };
}

export async function refreshCart() {
  if (state.user) {
    state.cart = await api('/api/cart');
  } else {
    state.cart = computeGuestCartPayload(readGuestCart());
  }
  renderCartViews();
  state.onCartChangeCallbacks.forEach((cb) => cb(state.cart));
  return state.cart;
}

export async function addToCart(product, variantName = null, quantity = 1) {
  const variants = product.variants || [];
  const chosenVariant = variantName
    ? variants.find((v) => v.name === variantName) || { name: variantName, hex: '#D8CFC2', priceOffset: 0 }
    : variants[0] || { name: 'Natural', hex: '#D8CFC2', priceOffset: 0 };

  if (product.stock < 1) {
    toast('This piece is currently out of stock', 'error');
    return;
  }

  if (state.user) {
    state.cart = await api('/api/cart', {
      method: 'POST',
      body: JSON.stringify({
        productId: product.id,
        variant: chosenVariant.name,
        quantity
      })
    });
  } else {
    const items = readGuestCart();
    const existing = items.find(
      (i) => i.product_id === product.id && i.variant === chosenVariant.name
    );
    const unitPrice = Number((product.price + (chosenVariant.priceOffset || 0)).toFixed(2));
    if (existing) {
      existing.quantity = Math.min(product.stock, existing.quantity + quantity);
    } else {
      items.push({
        id: `g-${product.id}-${Date.now()}`,
        product_id: product.id,
        slug: product.slug,
        name: product.name,
        category: product.category,
        image_url: product.image_url,
        variant: chosenVariant.name,
        variant_hex: chosenVariant.hex,
        unit_price: unitPrice,
        quantity: Math.min(product.stock, quantity),
        stock: product.stock
      });
    }
    writeGuestCart(items);
    state.cart = computeGuestCartPayload(items);
  }

  renderCartViews();
  pulseCartBadge();
  toast(`Added ${product.name} to bag`);
  state.onCartChangeCallbacks.forEach((cb) => cb(state.cart));
}

export async function updateCartItemQty(itemId, nextQty) {
  if (state.user) {
    state.cart = await api(`/api/cart/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity: nextQty })
    });
  } else {
    let items = readGuestCart();
    if (nextQty <= 0) {
      items = items.filter((i) => String(i.id) !== String(itemId));
    } else {
      items = items.map((i) =>
        String(i.id) === String(itemId)
          ? { ...i, quantity: Math.min(i.stock || 99, nextQty) }
          : i
      );
    }
    writeGuestCart(items);
    state.cart = computeGuestCartPayload(items);
  }
  renderCartViews();
  state.onCartChangeCallbacks.forEach((cb) => cb(state.cart));
}

export async function removeCartItem(itemId) {
  if (state.user) {
    state.cart = await api(`/api/cart/${itemId}`, { method: 'DELETE' });
  } else {
    const items = readGuestCart().filter((i) => String(i.id) !== String(itemId));
    writeGuestCart(items);
    state.cart = computeGuestCartPayload(items);
  }
  renderCartViews();
  state.onCartChangeCallbacks.forEach((cb) => cb(state.cart));
}

export async function clearCart() {
  if (state.user) {
    state.cart = await api('/api/cart', { method: 'DELETE' });
  } else {
    writeGuestCart([]);
    state.cart = computeGuestCartPayload([]);
  }
  state.promo = null;
  renderCartViews();
  state.onCartChangeCallbacks.forEach((cb) => cb(state.cart));
}

export function computeTotals() {
  const subtotal = Number(state.cart.subtotal || 0);
  const discount = state.promo ? Number((subtotal * state.promo.rate).toFixed(2)) : 0;
  const discounted = Math.max(0, subtotal - discount);
  const tax = Number((discounted * 0.08).toFixed(2));
  const shipping = subtotal === 0 ? 0 : discounted >= 250 ? 0 : 18;
  const total = Number((discounted + tax + shipping).toFixed(2));
  return { subtotal, discount, tax, shipping, total };
}

function pulseCartBadge() {
  const badge = document.getElementById('header-cart-badge');
  if (!badge) return;
  badge.classList.remove('pop');
  void badge.offsetWidth;
  badge.classList.add('pop');
}

// ─── Shared Shell Renderer ──────────────────────────────────────────────────
export function renderShell({ activeNav = 'store', searchPlaceholder = 'Search furniture, lighting, ceramics...', onSearch = null } = {}) {
  const appEl = document.getElementById('app');
  if (!appEl) return;

  const existingContent = appEl.innerHTML;
  appEl.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar" id="nova-sidebar">
        <a href="/index.html" class="brand-lockup">
          <div class="brand-mark">N</div>
          <div class="brand-text">
            <span class="brand-name">NOVA</span>
            <span class="brand-sub">Commerce Atelier</span>
          </div>
        </a>

        <div class="nav-section-label">Storefront</div>
        <nav class="sidebar-nav">
          <a href="/index.html" class="nav-item ${activeNav === 'store' ? 'active' : ''}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
            <span>Curated Store</span>
          </a>
          <button type="button" class="nav-item" id="nav-open-cart">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            <span>Shopping Bag</span>
            <span class="nav-pill-count" id="sidebar-cart-count">0</span>
          </button>
          <a href="/orders.html" class="nav-item ${activeNav === 'orders' ? 'active' : ''}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
            <span>Orders & Tracking</span>
          </a>
        </nav>

        <div class="nav-section-label">Workspace</div>
        <nav class="sidebar-nav">
          <a href="/dashboard.html" class="nav-item ${activeNav === 'dashboard' ? 'active' : ''}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>
            <span>Analytics Dashboard</span>
          </a>
          <a href="/auth.html" class="nav-item ${activeNav === 'auth' ? 'active' : ''}">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
            <span id="sidebar-auth-label">Account & Sign In</span>
          </a>
        </nav>

        <div class="sidebar-botanical">
          <div class="promo-tag">✦ Studio Privilege</div>
          <p>Complimentary white-glove delivery above \$250 &amp; instant trade savings.</p>
          <button type="button" class="promo-code-chip" id="copy-promo-chip" title="Click to apply NOVA10">
            CODE: NOVA10 (10% OFF)
          </button>
        </div>
      </aside>

      <div class="main-wrap">
        <header class="topbar">
          <button type="button" class="mobile-menu-btn" id="mobile-menu-btn" aria-label="Toggle Menu">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          </button>

          <div class="search-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input type="search" id="global-search-input" placeholder="${escapeHtml(searchPlaceholder)}" />
          </div>

          <div class="topbar-actions">
            <button type="button" class="icon-pill-btn" id="header-cart-btn">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
              <span>Bag</span>
              <span class="cart-badge" id="header-cart-badge">0</span>
            </button>

            <a href="/auth.html" class="user-chip" id="header-user-chip">
              <div class="avatar-circle" id="header-avatar">G</div>
              <div class="user-chip-meta">
                <span class="user-chip-name" id="header-user-name">Sign In</span>
                <span class="user-chip-role" id="header-user-role">Guest</span>
              </div>
            </a>
          </div>
        </header>

        <main class="page-content" id="page-main">
          ${existingContent}
        </main>
      </div>
    </div>

    <!-- Slide-Over Shopping Bag Drawer -->
    <div class="cart-backdrop" id="cart-backdrop"></div>
    <aside class="cart-drawer" id="cart-drawer" aria-label="Shopping Bag">
      <div class="cart-header">
        <div>
          <h2>Detail Transaction</h2>
          <span style="font-size:12px;color:var(--ink-500)" id="drawer-item-subtitle">0 pieces selected</span>
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" class="btn-ghost" style="height:34px;padding:0 12px;font-size:12px" id="drawer-reset-btn">Reset</button>
          <button type="button" class="btn-ghost" style="height:34px;width:34px;padding:0" id="drawer-close-btn" aria-label="Close bag">✕</button>
        </div>
      </div>

      <div class="cart-items-list" id="drawer-cart-items"></div>

      <div class="cart-footer" id="drawer-cart-footer">
        <div class="promo-row">
          <input type="text" id="drawer-promo-input" placeholder="Promo code (e.g. NOVA10)" />
          <button type="button" class="btn-lime" style="height:38px;padding:0 16px;font-size:12px" id="drawer-promo-btn">Apply</button>
        </div>

        <div class="summary-lines" id="drawer-summary-lines"></div>

        <button type="button" class="btn-lime" style="width:100%;height:46px;font-size:14px" id="drawer-checkout-btn">
          Proceed to Checkout →
        </button>
      </div>
    </aside>

    <!-- Checkout Modal -->
    <div class="modal-overlay" id="checkout-modal">
      <div class="modal-card">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px;">
          <div>
            <span style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:var(--olive-700)">NOVA Checkout</span>
            <h2 style="margin:4px 0 0;font-family:'Instrument Serif',serif;font-size:30px;font-weight:400;">Complete Your Order</h2>
          </div>
          <button type="button" class="btn-ghost" style="width:36px;height:36px;padding:0" id="checkout-close-btn">✕</button>
        </div>

        <form id="checkout-form" class="form-grid">
          <div class="field">
            <label for="co-name">Full Name</label>
            <input id="co-name" required placeholder="Emma Wilson" />
          </div>
          <div class="field">
            <label for="co-email">Email Address</label>
            <input id="co-email" type="email" required placeholder="emma@novacommerce.co" />
          </div>
          <div class="field full">
            <label for="co-address">Shipping Street Address</label>
            <input id="co-address" required placeholder="418 Mercer Courtyard, Suite 4B" />
          </div>
          <div class="field">
            <label for="co-city">City &amp; State</label>
            <input id="co-city" required placeholder="New York, NY" />
          </div>
          <div class="field">
            <label for="co-postal">Postal Code</label>
            <input id="co-postal" required placeholder="10013" />
          </div>
          <div class="field full">
            <label for="co-payment">Payment Method</label>
            <select id="co-payment">
              <option value="Credit Card">Credit Card (•••• 4242)</option>
              <option value="Apple Pay">Apple Pay Express</option>
              <option value="Shop Pay">Shop Pay Installments</option>
              <option value="Bank Transfer">Wire / Bank Transfer (Pending Verification)</option>
            </select>
          </div>

          <div class="field full" style="background:var(--cream-50);border:1px solid var(--cream-200);border-radius:14px;padding:14px;">
            <div id="checkout-summary-lines" class="summary-lines" style="margin-bottom:0"></div>
          </div>

          <div class="field full" style="margin-top:6px;">
            <button type="submit" class="btn-lime" style="width:100%;height:48px;font-size:15px" id="checkout-submit-btn">
              Place Order Now
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- Digital Invoice / Receipt Modal (Inspired by Image 4) -->
    <div class="modal-overlay" id="receipt-modal">
      <div class="modal-card" style="max-width:460px;text-align:center;" id="receipt-card-body"></div>
    </div>
  `;

  // Wire navigation & drawer listeners
  document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
    document.getElementById('nova-sidebar')?.classList.toggle('open');
  });

  document.getElementById('nav-open-cart')?.addEventListener('click', openCartDrawer);
  document.getElementById('header-cart-btn')?.addEventListener('click', openCartDrawer);
  document.getElementById('drawer-close-btn')?.addEventListener('click', closeCartDrawer);
  document.getElementById('cart-backdrop')?.addEventListener('click', closeCartDrawer);

  document.getElementById('drawer-reset-btn')?.addEventListener('click', async () => {
    if (state.cart.items.length === 0) return;
    await clearCart();
    toast('Shopping bag cleared');
  });

  document.getElementById('copy-promo-chip')?.addEventListener('click', async () => {
    await applyPromoCode('NOVA10');
    openCartDrawer();
  });

  document.getElementById('drawer-promo-btn')?.addEventListener('click', async () => {
    const val = document.getElementById('drawer-promo-input')?.value || '';
    await applyPromoCode(val);
  });

  document.getElementById('drawer-checkout-btn')?.addEventListener('click', () => {
    closeCartDrawer();
    openCheckoutModal();
  });

  document.getElementById('checkout-close-btn')?.addEventListener('click', closeCheckoutModal);

  const searchInput = document.getElementById('global-search-input');
  if (searchInput) {
    if (onSearch) {
      searchInput.addEventListener('input', (e) => onSearch(e.target.value));
    } else {
      searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && searchInput.value.trim()) {
          window.location.href = `/index.html?search=${encodeURIComponent(searchInput.value.trim())}`;
        }
      });
    }
  }

  document.getElementById('checkout-form')?.addEventListener('submit', handleCheckoutSubmit);
}

export async function applyPromoCode(rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) {
    state.promo = null;
    renderCartViews();
    return;
  }
  try {
    const promo = await api('/api/promo/validate', {
      method: 'POST',
      body: JSON.stringify({ code })
    });
    state.promo = promo;
    toast(`Applied ${promo.code} (${promo.label})`);
    renderCartViews();
  } catch (err) {
    toast(err.message, 'error');
  }
}

export function openCartDrawer() {
  document.getElementById('cart-backdrop')?.classList.add('open');
  document.getElementById('cart-drawer')?.classList.add('open');
}

export function closeCartDrawer() {
  document.getElementById('cart-backdrop')?.classList.remove('open');
  document.getElementById('cart-drawer')?.classList.remove('open');
}

export function openCheckoutModal() {
  if (!state.cart.items.length) {
    toast('Add at least one piece to your bag first', 'error');
    return;
  }
  const modal = document.getElementById('checkout-modal');
  if (!modal) return;
  if (state.user) {
    document.getElementById('co-name').value = state.user.name || '';
    document.getElementById('co-email').value = state.user.email || '';
  }
  renderSummaryInto(document.getElementById('checkout-summary-lines'));
  modal.classList.add('open');
}

export function closeCheckoutModal() {
  document.getElementById('checkout-modal')?.classList.remove('open');
}

async function handleCheckoutSubmit(e) {
  e.preventDefault();
  const btn = document.getElementById('checkout-submit-btn');
  btn.disabled = true;
  btn.textContent = 'Processing Order...';

  try {
    const payload = {
      customer_name: document.getElementById('co-name').value.trim(),
      customer_email: document.getElementById('co-email').value.trim(),
      shipping_address: document.getElementById('co-address').value.trim(),
      shipping_city: document.getElementById('co-city').value.trim(),
      shipping_postal: document.getElementById('co-postal').value.trim(),
      payment_method: document.getElementById('co-payment').value,
      promo_code: state.promo?.code || '',
      items: state.cart.items.map((i) => ({
        product_id: i.product_id,
        variant: i.variant,
        quantity: i.quantity
      }))
    };

    const { order } = await api('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload)
    });

    if (!state.user) {
      writeGuestCart([]);
    }
    state.promo = null;
    await refreshCart();
    closeCheckoutModal();
    showReceiptModal(order);
    toast(`Order ${order.order_number} confirmed!`);
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Place Order Now';
  }
}

export function showReceiptModal(order) {
  const modal = document.getElementById('receipt-modal');
  const body = document.getElementById('receipt-card-body');
  if (!modal || !body) return;

  body.innerHTML = `
    <div style="width:54px;height:54px;border-radius:50%;background:var(--lime-400);color:var(--olive-950);display:grid;place-items:center;margin:0 auto 14px;font-size:24px;font-weight:800;">✓</div>
    <span style="font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:var(--olive-700)">Order Confirmed</span>
    <h2 style="margin:6px 0 4px;font-family:'Instrument Serif',serif;font-size:34px;font-weight:400;">${escapeHtml(order.order_number)}</h2>
    <p style="margin:0 0 18px;font-size:13px;color:var(--ink-500)">Receipt sent to ${escapeHtml(order.customer_email)} · <span class="status-pill status-${escapeHtml(order.status)}">${escapeHtml(order.status)}</span></p>

    <div style="text-align:left;background:var(--cream-50);border:1px solid var(--cream-200);border-radius:16px;padding:16px;margin-bottom:18px;">
      <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:12px;">
        ${(order.items || []).map((item) => `
          <div style="display:flex;align-items:center;gap:10px;">
            <img src="${escapeHtml(item.product_image)}" alt="${escapeHtml(item.product_name)}" style="width:42px;height:42px;border-radius:8px;object-fit:cover;" />
            <div style="flex:1;min-width:0;">
              <div style="font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.product_name)}</div>
              <div style="font-size:11.5px;color:var(--ink-500)">${escapeHtml(item.variant)} × ${item.quantity}</div>
            </div>
            <div style="font-size:13px;font-weight:700;">${formatMoney(item.line_total)}</div>
          </div>
        `).join('')}
      </div>
      <div class="summary-lines" style="margin-bottom:0;border-top:1px dashed var(--cream-300);padding-top:10px;">
        <div class="summary-line"><span>Subtotal</span><span>${formatMoney(order.subtotal)}</span></div>
        ${order.discount > 0 ? `<div class="summary-line" style="color:var(--success)"><span>Discount (${escapeHtml(order.promo_code)})</span><span>-${formatMoney(order.discount)}</span></div>` : ''}
        <div class="summary-line"><span>Tax (8%)</span><span>${formatMoney(order.tax)}</span></div>
        <div class="summary-line"><span>Shipping</span><span>${order.shipping_fee === 0 ? 'Complimentary' : formatMoney(order.shipping_fee)}</span></div>
        <div class="summary-line total"><span>Total Paid (${escapeHtml(order.payment_method)})</span><span>${formatMoney(order.total)}</span></div>
      </div>
    </div>

    <div style="display:flex;gap:10px;justify-content:center;">
      <a href="/orders.html?track=${encodeURIComponent(order.order_number)}" class="btn-olive" style="flex:1">Track Order</a>
      <button type="button" class="btn-lime" style="flex:1" id="receipt-done-btn">Continue Shopping</button>
    </div>
  `;

  modal.classList.add('open');
  document.getElementById('receipt-done-btn')?.addEventListener('click', () => {
    modal.classList.remove('open');
  });
}

function updateHeaderUserUI() {
  const nameEl = document.getElementById('header-user-name');
  const roleEl = document.getElementById('header-user-role');
  const avatarEl = document.getElementById('header-avatar');
  const sideLabel = document.getElementById('sidebar-auth-label');
  if (!nameEl) return;

  if (state.user) {
    nameEl.textContent = state.user.name;
    roleEl.textContent = state.user.role === 'admin' ? 'Admin' : 'Member';
    avatarEl.textContent = state.user.name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
    avatarEl.style.background = state.user.avatar_color || '#2F3B1F';
    if (sideLabel) sideLabel.textContent = `${state.user.name.split(' ')[0]}'s Account`;
  } else {
    nameEl.textContent = 'Sign In';
    roleEl.textContent = 'Guest';
    avatarEl.textContent = 'G';
    avatarEl.style.background = '#6E7D4B';
    if (sideLabel) sideLabel.textContent = 'Account & Sign In';
  }
}

export function renderSummaryInto(container) {
  if (!container) return;
  const { subtotal, discount, tax, shipping, total } = computeTotals();
  container.innerHTML = `
    <div class="summary-line"><span>Sub-Total</span><span>${formatMoney(subtotal)}</span></div>
    <div class="summary-line"><span>Tax (8%)</span><span>${formatMoney(tax)}</span></div>
    ${discount > 0 ? `<div class="summary-line" style="color:var(--success);font-weight:700;"><span>Promo (${escapeHtml(state.promo.code)})</span><span>-${formatMoney(discount)}</span></div>` : ''}
    <div class="summary-line"><span>Delivery</span><span>${subtotal === 0 ? '$0.00' : shipping === 0 ? '<strong style="color:var(--success)">Free</strong>' : formatMoney(shipping)}</span></div>
    <div class="summary-line total"><span>Total Payment</span><span>${formatMoney(total)}</span></div>
  `;
}

export function renderCartItemsInto(container) {
  if (!container) return;
  const items = state.cart.items || [];
  if (items.length === 0) {
    container.innerHTML = `
      <div style="text-align:center;padding:42px 16px;color:var(--ink-500);">
        <div style="width:52px;height:52px;border-radius:50%;background:var(--cream-100);display:grid;place-items:center;margin:0 auto 12px;font-size:22px;">🛋️</div>
        <div style="font-weight:700;color:var(--ink-900);margin-bottom:4px;">Your bag is empty</div>
        <div style="font-size:12.5px;">Select pieces from the curated catalog to begin.</div>
      </div>
    `;
    return;
  }

  container.innerHTML = items.map((item) => `
    <div class="cart-item-card">
      <img class="cart-item-thumb" src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.name)}" />
      <div class="cart-item-info">
        <div class="cart-item-name">${escapeHtml(item.name)}</div>
        <div class="cart-item-variant">
          <span class="swatch-dot" style="width:10px;height:10px;background:${escapeHtml(item.variant_hex || '#D8CFC2')}"></span>
          <span>${escapeHtml(item.variant)}</span>
        </div>
        <div class="qty-stepper">
          <button type="button" class="qty-btn" data-qty-action="dec" data-id="${escapeHtml(item.id)}" data-qty="${item.quantity}">−</button>
          <span class="qty-val">${item.quantity}</span>
          <button type="button" class="qty-btn plus" data-qty-action="inc" data-id="${escapeHtml(item.id)}" data-qty="${item.quantity}">+</button>
        </div>
      </div>
      <div class="cart-item-right">
        <button type="button" class="cart-remove-btn" data-remove-id="${escapeHtml(item.id)}" title="Remove item">🗑</button>
        <strong style="font-size:13.5px;">${formatMoney(item.line_total)}</strong>
      </div>
    </div>
  `).join('');

  container.querySelectorAll('[data-qty-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const cur = Number(btn.dataset.qty);
      const next = btn.dataset.qtyAction === 'inc' ? cur + 1 : cur - 1;
      updateCartItemQty(id, next);
    });
  });

  container.querySelectorAll('[data-remove-id]').forEach((btn) => {
    btn.addEventListener('click', () => removeCartItem(btn.dataset.removeId));
  });
}

function renderCartViews() {
  const count = state.cart.count || 0;
  const headerBadge = document.getElementById('header-cart-badge');
  const sideBadge = document.getElementById('sidebar-cart-count');
  const sub = document.getElementById('drawer-item-subtitle');
  if (headerBadge) headerBadge.textContent = String(count);
  if (sideBadge) sideBadge.textContent = String(count);
  if (sub) sub.textContent = `${count} ${count === 1 ? 'piece' : 'pieces'} selected`;

  renderCartItemsInto(document.getElementById('drawer-cart-items'));
  renderSummaryInto(document.getElementById('drawer-summary-lines'));
}
