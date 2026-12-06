import {
  api,
  state,
  renderShell,
  loadSession,
  showReceiptModal,
  formatMoney,
  escapeHtml,
  toast
} from './app.js';

renderShell({ activeNav: 'orders' });

const params = new URLSearchParams(window.location.search);
const trackParam = params.get('track');

const STEPS = ['Pending', 'Paid', 'Shipped', 'Delivered'];

function renderOrderCard(order) {
  const stepIdx = STEPS.indexOf(order.status);
  const cancelled = order.status === 'Cancelled';
  return `
    <article class="surface-card">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;">
        <div>
          <div style="display:flex;align-items:center;gap:10px;">
            <strong style="font-size:18px;">${escapeHtml(order.order_number)}</strong>
            <span class="status-pill status-${escapeHtml(order.status)}">${escapeHtml(order.status)}</span>
          </div>
          <div style="font-size:12.5px;color:var(--ink-500);margin-top:4px;">
            Placed ${escapeHtml(order.created_at)} · ${escapeHtml(order.customer_name)} · ${escapeHtml(order.shipping_city)}
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:12px;">
          <div style="text-align:right;">
            <div style="font-size:11px;color:var(--ink-500);text-transform:uppercase;letter-spacing:0.06em;">Total Paid</div>
            <strong style="font-size:20px;">${formatMoney(order.total)}</strong>
          </div>
          <button type="button" class="btn-ghost" data-receipt="${order.id}">Receipt</button>
        </div>
      </div>

      ${cancelled ? `
        <div style="padding:10px 14px;border-radius:12px;background:var(--danger-soft);color:var(--danger);font-size:13px;font-weight:700;margin:12px 0;">
          This order was cancelled.
        </div>
      ` : `
        <div class="order-timeline">
          ${STEPS.map((st, idx) => `
            <div class="timeline-step ${idx <= stepIdx ? 'done' : ''}">
              <span>${idx <= stepIdx ? '✓' : idx + 1}</span>
              <span>${st}</span>
            </div>
          `).join('')}
        </div>
      `}

      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px;margin-top:12px;">
        ${(order.items || []).map((item) => `
          <div style="display:flex;align-items:center;gap:10px;padding:10px;border-radius:12px;background:var(--cream-50);border:1px solid var(--cream-200);">
            <img src="${escapeHtml(item.product_image)}" alt="${escapeHtml(item.product_name)}" style="width:48px;height:48px;border-radius:8px;object-fit:cover;" />
            <div style="min-width:0;flex:1;">
              <div style="font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(item.product_name)}</div>
              <div style="font-size:11.5px;color:var(--ink-500);">${escapeHtml(item.variant)} · Qty ${item.quantity}</div>
            </div>
            <strong style="font-size:13px;">${formatMoney(item.line_total)}</strong>
          </div>
        `).join('')}
      </div>
    </article>
  `;
}

let ordersCache = [];

async function loadOrders() {
  const root = document.getElementById('orders-root');
  if (trackParam) {
    document.getElementById('track-input').value = trackParam;
    await lookupOrder(trackParam);
    return;
  }

  if (!state.user) {
    root.innerHTML = `
      <div class="surface-card" style="text-align:center;padding:52px 24px;">
        <h2 style="margin:0 0 8px;font-family:'Instrument Serif',serif;font-size:32px;font-weight:400;">Track any order or sign in to view your history</h2>
        <p style="margin:0 0 20px;color:var(--ink-500);font-size:14px;">Enter an order number above (try <strong>#NC-1042</strong>) or sign in to your NOVA account.</p>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
          <a href="/auth.html" class="btn-lime">Sign In to View My Orders</a>
          <button type="button" class="btn-ghost" id="sample-track-btn">Inspect Sample #NC-1042</button>
        </div>
      </div>
    `;
    document.getElementById('sample-track-btn')?.addEventListener('click', () => {
      document.getElementById('track-input').value = '#NC-1042';
      lookupOrder('#NC-1042');
    });
    return;
  }

  const scope = state.user.role === 'admin' ? '?scope=all' : '';
  const data = await api(`/api/orders${scope}`);
  ordersCache = data.orders;

  if (ordersCache.length === 0) {
    root.innerHTML = `
      <div class="surface-card" style="text-align:center;padding:52px;">
        <h2 style="margin:0 0 8px;font-family:'Instrument Serif',serif;font-size:30px;">No orders placed yet</h2>
        <p style="margin:0 0 18px;color:var(--ink-500);">Once you place an order, you can track fulfillment and download receipts here.</p>
        <a href="/index.html" class="btn-lime">Browse Curated Collection →</a>
      </div>
    `;
    return;
  }

  root.innerHTML = ordersCache.map(renderOrderCard).join('');
  wireReceiptButtons();
}

async function lookupOrder(code) {
  const root = document.getElementById('orders-root');
  const clean = code.trim().startsWith('#') ? code.trim() : `#${code.trim()}`;
  try {
    const { order } = await api(`/api/orders/${encodeURIComponent(clean)}`);
    ordersCache = [order];
    root.innerHTML = renderOrderCard(order);
    wireReceiptButtons();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function wireReceiptButtons() {
  document.querySelectorAll('[data-receipt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const order = ordersCache.find((o) => String(o.id) === btn.dataset.receipt);
      if (order) showReceiptModal(order);
    });
  });
}

document.getElementById('track-lookup-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const val = document.getElementById('track-input').value.trim();
  if (!val) return loadOrders();
  lookupOrder(val);
});

(async function init() {
  await loadSession();
  await loadOrders();
})();
