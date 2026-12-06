import {
  api,
  state,
  renderShell,
  loadSession,
  addToCart,
  openCartDrawer,
  openCheckoutModal,
  formatMoney,
  escapeHtml,
  toast
} from './app.js';

renderShell({ activeNav: 'store' });

const params = new URLSearchParams(window.location.search);
const key = params.get('slug') || params.get('id') || '1';

let currentProduct = null;
let selectedVariant = null;
let qty = 1;

async function loadProduct() {
  const root = document.getElementById('pdp-root');
  try {
    const data = await api(`/api/products/${encodeURIComponent(key)}`);
    currentProduct = data.product;
    selectedVariant = currentProduct.variants?.[0] || { name: 'Natural', hex: '#D8CFC2', priceOffset: 0 };
    document.title = `${currentProduct.name} — NOVA Commerce`;
    renderProduct(data);
  } catch (err) {
    root.innerHTML = `
      <div class="surface-card" style="text-align:center;padding:56px;">
        <h2 style="font-family:'Instrument Serif',serif;font-size:32px;margin:0 0 10px;">Piece not found</h2>
        <p style="color:var(--ink-500);margin:0 0 20px;">${escapeHtml(err.message)}</p>
        <a href="/index.html" class="btn-lime">Back to Curated Store</a>
      </div>
    `;
  }
}

function getEffectivePrice() {
  return Number((currentProduct.price + (selectedVariant?.priceOffset || 0)).toFixed(2));
}

function renderProduct({ product, reviews, related }) {
  const root = document.getElementById('pdp-root');
  const gallery = product.gallery?.length ? product.gallery : [product.image_url];
  const specsEntries = Object.entries(product.specs || {});

  root.innerHTML = `
    <nav style="display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--ink-500);margin-bottom:20px;">
      <a href="/index.html" style="font-weight:600;color:var(--ink-700);">Curated Store</a>
      <span>/</span>
      <span>${escapeHtml(product.category)}</span>
      <span>/</span>
      <span style="color:var(--ink-900);font-weight:700;">${escapeHtml(product.name)}</span>
    </nav>

    <section class="pdp-grid reveal">
      <div class="pdp-gallery">
        <div class="pdp-main-img">
          <img id="pdp-hero-img" src="${escapeHtml(gallery[0])}" alt="${escapeHtml(product.name)}" />
        </div>
        <div class="pdp-thumbs">
          ${gallery.map((src, idx) => `
            <button type="button" class="pdp-thumb ${idx === 0 ? 'active' : ''}" data-thumb="${escapeHtml(src)}">
              <img src="${escapeHtml(src)}" alt="View ${idx + 1}" />
            </button>
          `).join('')}
        </div>
      </div>

      <div>
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
          <span class="status-pill status-Paid">${escapeHtml(product.category)}</span>
          ${product.badge ? `<span class="status-pill" style="background:var(--olive-950);color:var(--lime-400);">${escapeHtml(product.badge)}</span>` : ''}
          <span style="font-size:12.5px;font-weight:700;color:var(--ink-700);margin-left:auto;">SKU: ${escapeHtml(product.sku)}</span>
        </div>

        <h1 style="margin:0 0 8px;font-family:'Instrument Serif',serif;font-size:44px;font-weight:400;line-height:1.05;">${escapeHtml(product.name)}</h1>
        <p style="margin:0 0 16px;font-size:15px;color:var(--ink-500);line-height:1.5;">${escapeHtml(product.subtitle)}</p>

        <div style="display:flex;align-items:center;gap:16px;margin-bottom:20px;">
          <div style="display:flex;align-items:baseline;gap:10px;">
            <span id="pdp-live-price" style="font-size:32px;font-weight:800;">${formatMoney(getEffectivePrice())}</span>
            ${product.compare_at_price ? `<span style="font-size:16px;color:var(--ink-400);text-decoration:line-through;">${formatMoney(product.compare_at_price)}</span>` : ''}
          </div>
          <span style="font-size:13px;font-weight:700;color:var(--olive-800);background:var(--cream-200);padding:5px 12px;border-radius:999px;">
            ★ ${Number(product.rating).toFixed(1)} · ${product.reviews_count} reviews
          </span>
        </div>

        <p style="margin:0 0 22px;font-size:14.5px;line-height:1.68;color:var(--ink-700);">
          ${escapeHtml(product.description)}
        </p>

        <div style="margin-bottom:20px;">
          <div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:var(--ink-500);margin-bottom:10px;">
            Finish &amp; Material: <strong style="color:var(--ink-900)" id="pdp-variant-label">${escapeHtml(selectedVariant.name)}</strong>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;" id="pdp-variants">
            ${(product.variants || []).map((v, idx) => `
              <button type="button" class="variant-pill ${idx === 0 ? 'active' : ''}" data-variant="${escapeHtml(v.name)}">
                <span class="swatch-dot" style="background:${escapeHtml(v.hex)}"></span>
                <span>${escapeHtml(v.name)}</span>
                ${v.priceOffset ? `<span style="font-size:11px;color:var(--ink-500)">+${formatMoney(v.priceOffset)}</span>` : ''}
              </button>
            `).join('')}
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-bottom:24px;padding:16px;background:var(--white);border:1px solid var(--cream-300);border-radius:18px;">
          <div class="qty-stepper" style="height:44px;padding:0 10px;">
            <button type="button" class="qty-btn" id="pdp-qty-dec">−</button>
            <span class="qty-val" id="pdp-qty-val" style="font-size:15px;min-width:26px;">1</span>
            <button type="button" class="qty-btn plus" id="pdp-qty-inc">+</button>
          </div>
          <button type="button" class="btn-lime" id="pdp-add-btn" style="flex:1;min-width:170px;" ${product.stock < 1 ? 'disabled' : ''}>
            ${product.stock > 0 ? 'Add to Shopping Bag' : 'Currently Sold Out'}
          </button>
          <button type="button" class="btn-olive" id="pdp-buy-btn" ${product.stock < 1 ? 'disabled' : ''}>
            Buy Now
          </button>
        </div>

        <div style="display:flex;align-items:center;gap:18px;font-size:12.5px;color:var(--ink-700);margin-bottom:24px;">
          <span>● <strong>${product.stock}</strong> pieces ready in studio</span>
          <span>● Free delivery over \$250</span>
          <span>● 30-day home trial</span>
        </div>

        <h3 style="margin:0 0 10px;font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:var(--ink-500);">Architectural Specifications</h3>
        <div class="specs-grid">
          ${specsEntries.map(([k, v]) => `
            <div class="spec-box">
              <div class="spec-key">${escapeHtml(k.replace(/([A-Z])/g, ' $1').trim())}</div>
              <div class="spec-val">${escapeHtml(v)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    </section>

    <!-- Reviews Section -->
    <section class="surface-card reveal delay-2" style="margin-top:34px;">
      <div class="card-head">
        <div>
          <h2 class="card-title" style="font-size:20px;">Verified Collector Reviews</h2>
          <p style="margin:4px 0 0;font-size:13px;color:var(--ink-500);">Real feedback from NOVA Commerce homes</p>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1.2fr 0.9fr;gap:28px;align-items:start;" class="reviews-layout">
        <div id="pdp-reviews-list" style="display:flex;flex-direction:column;gap:14px;">
          ${renderReviewsHtml(reviews)}
        </div>

        <form id="review-form" style="background:var(--cream-50);border:1px solid var(--cream-200);border-radius:18px;padding:20px;display:flex;flex-direction:column;gap:12px;">
          <h3 style="margin:0;font-size:15px;font-weight:800;">Share Your Experience</h3>
          <div class="field">
            <label for="rev-rating">Rating</label>
            <select id="rev-rating">
              <option value="5">★★★★★ — Exceptional (5/5)</option>
              <option value="4">★★★★☆ — Very Good (4/5)</option>
              <option value="3">★★★☆☆ — Solid (3/5)</option>
              <option value="2">★★☆☆☆ — Fair (2/5)</option>
              <option value="1">★☆☆☆☆ — Needs Work (1/5)</option>
            </select>
          </div>
          <div class="field">
            <label for="rev-title">Headline</label>
            <input id="rev-title" required placeholder="e.g. Sculptural comfort in warm oak" />
          </div>
          <div class="field">
            <label for="rev-comment">Review</label>
            <textarea id="rev-comment" rows="3" required placeholder="How does this piece feel in your space?"></textarea>
          </div>
          <button type="submit" class="btn-olive" style="width:100%;">Submit Review</button>
          <span style="font-size:11.5px;color:var(--ink-500);" id="rev-auth-hint">
            ${state.user ? `Posting as ${escapeHtml(state.user.name)}` : 'Sign in first to publish a verified review.'}
          </span>
        </form>
      </div>
    </section>

    <!-- Related Products -->
    <section style="margin-top:34px;">
      <div class="card-head">
        <h2 style="margin:0;font-family:'Instrument Serif',serif;font-size:30px;font-weight:400;">Pair With These Pieces</h2>
        <a href="/index.html" class="btn-ghost">Explore Full Catalog →</a>
      </div>
      <div class="products-grid">
        ${related.map((item) => `
          <article class="product-card">
            <div class="product-media">
              <a href="/product.html?slug=${encodeURIComponent(item.slug)}">
                <img src="${escapeHtml(item.image_url)}" alt="${escapeHtml(item.name)}" />
              </a>
            </div>
            <div class="product-meta-top">
              <span>${escapeHtml(item.category)}</span>
              <span>★ ${Number(item.rating).toFixed(1)}</span>
            </div>
            <a href="/product.html?slug=${encodeURIComponent(item.slug)}">
              <h3 class="product-title">${escapeHtml(item.name)}</h3>
            </a>
            <div class="product-footer" style="margin-top:auto;">
              <span class="price-now">${formatMoney(item.price)}</span>
              <a href="/product.html?slug=${encodeURIComponent(item.slug)}" class="btn-add-mini">Inspect →</a>
            </div>
          </article>
        `).join('')}
      </div>
    </section>
  `;

  // Wire thumbnail switching
  root.querySelectorAll('.pdp-thumb').forEach((btn) => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('.pdp-thumb').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('pdp-hero-img').src = btn.dataset.thumb;
    });
  });

  // Wire variants
  root.querySelectorAll('.variant-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      root.querySelectorAll('.variant-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const vName = btn.dataset.variant;
      selectedVariant = currentProduct.variants.find((v) => v.name === vName) || selectedVariant;
      document.getElementById('pdp-variant-label').textContent = selectedVariant.name;
      document.getElementById('pdp-live-price').textContent = formatMoney(getEffectivePrice());
    });
  });

  // Wire qty
  document.getElementById('pdp-qty-dec')?.addEventListener('click', () => {
    qty = Math.max(1, qty - 1);
    document.getElementById('pdp-qty-val').textContent = String(qty);
  });
  document.getElementById('pdp-qty-inc')?.addEventListener('click', () => {
    qty = Math.min(currentProduct.stock || 1, qty + 1);
    document.getElementById('pdp-qty-val').textContent = String(qty);
  });

  document.getElementById('pdp-add-btn')?.addEventListener('click', async () => {
    await addToCart(currentProduct, selectedVariant.name, qty);
    openCartDrawer();
  });

  document.getElementById('pdp-buy-btn')?.addEventListener('click', async () => {
    await addToCart(currentProduct, selectedVariant.name, qty);
    openCheckoutModal();
  });

  document.getElementById('review-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user) {
      toast('Please sign in to post a review', 'error');
      setTimeout(() => { window.location.href = '/auth.html'; }, 900);
      return;
    }
    try {
      const res = await api(`/api/products/${currentProduct.id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({
          rating: Number(document.getElementById('rev-rating').value),
          title: document.getElementById('rev-title').value,
          comment: document.getElementById('rev-comment').value
        })
      });
      document.getElementById('pdp-reviews-list').innerHTML = renderReviewsHtml(res.reviews);
      e.target.reset();
      toast('Thank you! Your review is live.');
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

function renderReviewsHtml(reviews) {
  if (!reviews || reviews.length === 0) {
    return `<div style="padding:24px;border-radius:14px;background:var(--cream-50);color:var(--ink-500);font-size:13.5px;">No reviews yet — be the first to review this piece.</div>`;
  }
  return reviews.map((r) => `
    <div style="padding:16px 18px;border-radius:16px;border:1px solid var(--cream-200);background:var(--cream-50);">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
        <strong style="font-size:14px;">${escapeHtml(r.author_name)}</strong>
        <span style="color:var(--olive-700);font-size:13px;font-weight:700;">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</span>
      </div>
      <div style="font-weight:700;font-size:13.5px;margin-bottom:4px;">${escapeHtml(r.title)}</div>
      <p style="margin:0;font-size:13px;color:var(--ink-700);line-height:1.5;">${escapeHtml(r.comment)}</p>
    </div>
  `).join('');
}

(async function init() {
  await loadSession();
  await loadProduct();
})();
