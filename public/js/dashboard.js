import {
  api,
  state,
  renderShell,
  loadSession,
  formatMoney,
  escapeHtml,
  toast
} from './app.js';

renderShell({ activeNav: 'dashboard' });

function animateValue(el, target, prefix = '', suffix = '') {
  const start = 0;
  const duration = 700;
  const t0 = performance.now();
  function frame(now) {
    const p = Math.min(1, (now - t0) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    const cur = start + (target - start) * eased;
    el.textContent = prefix + (Number.isInteger(target) ? Math.round(cur).toLocaleString() : cur.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })) + suffix;
    if (p < 1) requestAnimationFrame(frame);
    else el.textContent = prefix + (Number.isInteger(target) ? target.toLocaleString() : Number(target).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })) + suffix;
  }
  requestAnimationFrame(frame);
}

function renderKPIs(kpis) {
  const grid = document.getElementById('kpi-grid');
  grid.innerHTML = `
    <div class="kpi-card highlight">
      <div class="kpi-label"><span>◎</span><span>Total Revenue</span></div>
      <div class="kpi-value" id="kpi-rev">$0</div>
      <span class="kpi-delta">↑ +12.8% vs prior period</span>
    </div>
    <div class="kpi-card">
      <div class="kpi-label"><span>⬡</span><span>Orders Processed</span></div>
      <div class="kpi-value" id="kpi-ord">0</div>
      <span class="kpi-delta">↑ +8.2% fulfillment rate</span>
    </div>
    <div class="kpi-card">
      <div class="kpi-label"><span>◈</span><span>Registered Customers</span></div>
      <div class="kpi-value" id="kpi-cust">0</div>
      <span class="kpi-delta">↑ +16.4% member growth</span>
    </div>
    <div class="kpi-card">
      <div class="kpi-label"><span>▽</span><span>Avg. Order Value</span></div>
      <div class="kpi-value" id="kpi-aov">$0</div>
      <span class="kpi-delta">Conversion ${kpis.conversionRate}%</span>
    </div>
  `;

  animateValue(document.getElementById('kpi-rev'), kpis.revenue, '$');
  animateValue(document.getElementById('kpi-ord'), kpis.orders);
  animateValue(document.getElementById('kpi-cust'), kpis.customers);
  animateValue(document.getElementById('kpi-aov'), kpis.avgOrder, '$');
}

function renderSalesChart(series) {
  const wrap = document.getElementById('sales-chart-container');
  if (!series || series.length === 0) {
    wrap.innerHTML = `<div style="padding:60px;text-align:center;color:rgba(255,255,255,0.6)">No sales data yet</div>`;
    return;
  }

  const W = 620;
  const H = 215;
  const padL = 48;
  const padR = 24;
  const padT = 28;
  const padB = 34;

  const maxRev = Math.max(...series.map((d) => d.revenue), 100) * 1.18;
  const pts = series.map((d, idx) => {
    const x = padL + (idx * (W - padL - padR)) / Math.max(1, series.length - 1);
    const y = H - padB - (d.revenue / maxRev) * (H - padT - padB);
    return { ...d, x, y };
  });

  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${H - padB} L ${pts[0].x.toFixed(1)} ${H - padB} Z`;
  const lastPt = pts[pts.length - 1];

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmtMonth = (ym) => {
    const m = Number(ym.split('-')[1]) - 1;
    return monthNames[m] || ym;
  };

  wrap.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:100%;overflow:visible;">
      <defs>
        <linearGradient id="novaAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#D4F042" stop-opacity="0.42" />
          <stop offset="100%" stop-color="#D4F042" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      ${[0.25, 0.5, 0.75, 1].map((f) => {
        const y = H - padB - f * (H - padT - padB);
        const val = Math.round(maxRev * f);
        return `
          <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="rgba(255,255,255,0.1)" stroke-dasharray="4 4" />
          <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="rgba(252,251,248,0.52)" font-size="10.5">$${val >= 1000 ? (val / 1000).toFixed(1) + 'k' : val}</text>
        `;
      }).join('')}

      <path d="${areaPath}" fill="url(#novaAreaGrad)" />
      <path d="${linePath}" fill="none" stroke="#D4F042" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1200" style="animation: drawLine 1.1s ease-out forwards;" />

      ${pts.map((p) => `
        <g>
          <circle cx="${p.x}" cy="${p.y}" r="4.5" fill="#D4F042" stroke="#1B2312" stroke-width="2" />
          <text x="${p.x}" y="${H - 10}" text-anchor="middle" fill="rgba(252,251,248,0.68)" font-size="11">${fmtMonth(p.ym)}</text>
          <title>${fmtMonth(p.ym)}: ${formatMoney(p.revenue)} (${p.orders} orders)</title>
        </g>
      `).join('')}

      <g transform="translate(${Math.min(lastPt.x - 44, W - 110)}, ${Math.max(4, lastPt.y - 34)})">
        <rect width="92" height="24" rx="12" fill="#D4F042" />
        <text x="46" y="16" text-anchor="middle" fill="#1B2312" font-size="11" font-weight="800">${formatMoney(lastPt.revenue)}</text>
      </g>
    </svg>
  `;
}

function renderCategoryDonut(breakdown) {
  const wrap = document.getElementById('category-donut-wrap');
  const total = breakdown.reduce((s, b) => s + Number(b.revenue || 0), 0) || 1;
  const colors = ['#D4F042', '#2B3618', '#6E7D4B', '#C3B6A1', '#8F9B6E'];
  const radius = 58;
  const circ = 2 * Math.PI * radius;
  let offset = 0;

  const circles = breakdown.map((b, i) => {
    const share = Number(b.revenue) / total;
    const dash = share * circ;
    const seg = `<circle cx="80" cy="80" r="${radius}" fill="none" stroke="${colors[i % colors.length]}" stroke-width="22" stroke-dasharray="${dash.toFixed(2)} ${(circ - dash).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 80 80)" />`;
    offset += dash;
    return seg;
  }).join('');

  wrap.innerHTML = `
    <div style="position:relative;width:160px;height:160px;flex-shrink:0;">
      <svg viewBox="0 0 160 160" width="160" height="160">
        <circle cx="80" cy="80" r="${radius}" fill="none" stroke="var(--cream-200)" stroke-width="22" />
        ${circles}
      </svg>
      <div style="position:absolute;inset:0;display:grid;place-items:center;text-align:center;">
        <div>
          <div style="font-size:11px;color:var(--ink-500);font-weight:700;">Total Mix</div>
          <div style="font-size:15px;font-weight:800;">${breakdown.length} Lines</div>
        </div>
      </div>
    </div>
    <div class="traffic-legend">
      ${breakdown.map((b, i) => `
        <div class="legend-row">
          <div class="legend-left">
            <span class="legend-dot" style="background:${colors[i % colors.length]}"></span>
            <span>${escapeHtml(b.category)}</span>
          </div>
          <strong>${Math.round((Number(b.revenue) / total) * 100)}%</strong>
        </div>
      `).join('')}
    </div>
  `;
}

function renderTopProducts(products) {
  const grid = document.getElementById('top-products-grid');
  grid.innerHTML = products.map((p) => `
    <article class="product-card" style="padding:12px;">
      <div class="product-media" style="margin-bottom:10px;">
        <a href="/product.html?slug=${encodeURIComponent(p.slug)}">
          <img src="${escapeHtml(p.image_url)}" alt="${escapeHtml(p.name)}" />
        </a>
        <span class="stock-badge">${p.stock} left</span>
      </div>
      <a href="/product.html?slug=${encodeURIComponent(p.slug)}">
        <h3 class="product-title" style="font-size:14.5px;">${escapeHtml(p.name)}</h3>
      </a>
      <div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;color:var(--ink-500);margin-top:4px;">
        <strong style="color:var(--ink-900);">${formatMoney(p.total_revenue)}</strong>
        <span>${p.units_sold} units</span>
      </div>
    </article>
  `).join('');
}

function renderRecentOrders(orders) {
  const tbody = document.getElementById('recent-orders-body');
  const isAdmin = state.user?.role === 'admin';
  const hint = document.getElementById('admin-hint-line');
  if (hint) {
    hint.textContent = isAdmin
      ? 'Admin mode active — update order fulfillment statuses directly below.'
      : 'Viewing live order feed. Sign in as Admin (Elena) in Account to edit order statuses or add products.';
  }

  tbody.innerHTML = orders.map((o) => {
    const initials = o.customer_name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase();
    const firstImg = o.items?.[0]?.product_image || '/images/boucle-chair.jpg';
    const itemCount = (o.items || []).reduce((s, i) => s + i.quantity, 0);
    return `
      <tr>
        <td>
          <div style="display:flex;align-items:center;gap:10px;">
            <img src="${escapeHtml(firstImg)}" alt="" style="width:36px;height:36px;border-radius:8px;object-fit:cover;" />
            <a href="/orders.html?track=${encodeURIComponent(o.order_number)}" style="font-weight:800;">${escapeHtml(o.order_number)}</a>
          </div>
        </td>
        <td>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="avatar-circle" style="width:28px;height:28px;font-size:11px;background:${escapeHtml(o.avatar_color || '#4E5D33')}">${escapeHtml(initials)}</span>
            <span>${escapeHtml(o.customer_name)}</span>
          </div>
        </td>
        <td>${itemCount} ${itemCount === 1 ? 'piece' : 'pieces'}</td>
        <td><strong>${formatMoney(o.total)}</strong></td>
        <td style="color:var(--ink-500);">${escapeHtml(o.payment_method)}</td>
        <td><span class="status-pill status-${escapeHtml(o.status)}">${escapeHtml(o.status)}</span></td>
        <td>
          ${isAdmin ? `
            <select class="select-pill" style="height:32px;font-size:12px;" data-status-order="${o.id}">
              ${['Pending', 'Paid', 'Shipped', 'Delivered', 'Cancelled'].map((s) => `
                <option value="${s}" ${o.status === s ? 'selected' : ''}>${s}</option>
              `).join('')}
            </select>
          ` : `
            <a href="/orders.html?track=${encodeURIComponent(o.order_number)}" class="btn-ghost" style="height:30px;padding:0 12px;font-size:12px;">Track</a>
          `}
        </td>
      </tr>
    `;
  }).join('');

  if (isAdmin) {
    tbody.querySelectorAll('[data-status-order]').forEach((sel) => {
      sel.addEventListener('change', async () => {
        try {
          await api(`/api/orders/${sel.dataset.statusOrder}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ status: sel.value })
          });
          toast(`Order status updated to ${sel.value}`);
          loadDashboard();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  }
}

async function loadDashboard() {
  const data = await api('/api/analytics');
  renderKPIs(data.kpis);
  renderSalesChart(data.monthlySales);
  renderCategoryDonut(data.categoryBreakdown);
  renderTopProducts(data.topProducts);
  renderRecentOrders(data.recentOrders);
}

// Add Product modal wiring
const addModal = document.getElementById('add-product-modal');
document.getElementById('dash-add-product-btn')?.addEventListener('click', () => {
  if (state.user?.role !== 'admin') {
    toast('Sign in as Store Admin (Elena) in Account to publish products', 'error');
    setTimeout(() => { window.location.href = '/auth.html'; }, 1000);
    return;
  }
  addModal?.classList.add('open');
});
document.getElementById('add-prod-close')?.addEventListener('click', () => addModal?.classList.remove('open'));
document.getElementById('dash-refresh-btn')?.addEventListener('click', () => {
  loadDashboard();
  toast('Dashboard synced with SQLite');
});

document.getElementById('add-product-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/products', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('np-name').value.trim(),
        subtitle: document.getElementById('np-subtitle').value.trim(),
        category: document.getElementById('np-category').value,
        price: Number(document.getElementById('np-price').value),
        stock: Number(document.getElementById('np-stock').value),
        image_url: document.getElementById('np-image').value
      })
    });
    addModal?.classList.remove('open');
    e.target.reset();
    toast('New piece published to store!');
    loadDashboard();
  } catch (err) {
    toast(err.message, 'error');
  }
});

(async function init() {
  await loadSession();
  await loadDashboard();
})();
