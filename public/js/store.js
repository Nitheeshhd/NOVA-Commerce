import {
  api,
  state,
  renderShell,
  loadSession,
  addToCart,
  toggleWishlist,
  formatMoney,
  escapeHtml,
  renderCartItemsInto,
  renderSummaryInto,
  applyPromoCode,
  openCheckoutModal,
  clearCart,
  toast
} from './app.js';

let activeCategory = 'All';
let activeSort = 'featured';
let searchQuery = '';
let splitMode = false;
let productsCache = [];

const params = new URLSearchParams(window.location.search);
if (params.get('search')) {
  searchQuery = params.get('search');
}

renderShell({
  activeNav: 'store',
  searchPlaceholder: 'Search furniture, lighting, ceramics...',
  onSearch: (val) => {
    searchQuery = val.trim();
    fetchAndRenderProducts();
  }
});

if (searchQuery) {
  const input = document.getElementById('global-search-input');
  if (input) input.value = searchQuery;
}

const pinnedPanel = document.getElementById('pinned-cart-panel');
const storeLayout = document.getElementById('store-layout');
const toggleSplitBtn = document.getElementById('toggle-split-cart');

toggleSplitBtn?.addEventListener('click', () => {
  splitMode = !splitMode;
  if (splitMode) {
    storeLayout.classList.add('with-pinned-cart');
    pinnedPanel.style.display = 'flex';
    toggleSplitBtn.classList.add('btn-olive');
    toggleSplitBtn.classList.remove('btn-ghost');
    toggleSplitBtn.textContent = 'Hide Split Bag';
    syncPinnedCart();
  } else {
    storeLayout.classList.remove('with-pinned-cart');
    pinnedPanel.style.display = 'none';
    toggleSplitBtn.classList.remove('btn-olive');
    toggleSplitBtn.classList.add('btn-ghost');
    toggleSplitBtn.textContent = 'Split Bag View';
  }
});

document.getElementById('pinned-reset-btn')?.addEventListener('click', async () => {
  await clearCart();
  toast('Bag cleared');
});

document.getElementById('pinned-promo-btn')?.addEventListener('click', () => {
  applyPromoCode(document.getElementById('pinned-promo-input')?.value || '');
});

document.getElementById('pinned-checkout-btn')?.addEventListener('click', openCheckoutModal);

document.getElementById('sort-select')?.addEventListener('change', (e) => {
  activeSort = e.target.value;
  fetchAndRenderProducts();
});

function syncPinnedCart() {
  const label = document.getElementById('pinned-count-label');
  if (label) {
    const c = state.cart.count || 0;
    label.textContent = `${c} ${c === 1 ? 'piece' : 'pieces'} selected`;
  }
  renderCartItemsInto(document.getElementById('pinned-cart-items'));
  renderSummaryInto(document.getElementById('pinned-summary-lines'));
}

state.onCartChangeCallbacks.push(syncPinnedCart);

async function fetchAndRenderProducts() {
  const qs = new URLSearchParams();
  if (activeCategory !== 'All') qs.set('category', activeCategory);
  if (searchQuery) qs.set('search', searchQuery);
  if (activeSort) qs.set('sort', activeSort);

  const data = await api(`/api/products?${qs.toString()}`);
  productsCache = data.products;
  renderCategoryPills(data.categories);
  renderProductsGrid(data.products);
}

function renderCategoryPills(categories) {
  const container = document.getElementById('category-pills');
  if (!container) return;
  container.innerHTML = categories.map((c) => `
    <button type="button" class="cat-pill ${activeCategory === c.category ? 'active' : ''}" data-cat="${escapeHtml(c.category)}">
      <span>${escapeHtml(c.category === 'All' ? 'All Pieces' : c.category)}</span>
      <span class="cat-count">${c.count}</span>
    </button>
  `).join('');

  container.querySelectorAll('.cat-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeCategory = btn.dataset.cat;
      fetchAndRenderProducts();
    });
  });
}

function renderProductsGrid(products) {
  const grid = document.getElementById('products-grid');
  if (!grid) return;

  if (products.length === 0) {
    grid.innerHTML = `
      <div class="surface-card" style="grid-column:1/-1;text-align:center;padding:54px 20px;">
        <h3 style="margin:0 0 8px;font-family:'Instrument Serif',serif;font-size:28px;">No matching pieces found</h3>
        <p style="margin:0 0 16px;color:var(--ink-500);font-size:14px;">Try clearing your search filter or browsing another category.</p>
        <button type="button" class="btn-lime" id="reset-filters-btn">Show All Pieces</button>
      </div>
    `;
    document.getElementById('reset-filters-btn')?.addEventListener('click', () => {
      activeCategory = 'All';
      searchQuery = '';
      const input = document.getElementById('global-search-input');
      if (input) input.value = '';
      fetchAndRenderProducts();
    });
    return;
  }

  grid.innerHTML = products.map((p, index) => {
    const liked = state.wishlist.has(p.id);
    const lowStock = p.stock > 0 && p.stock <= 15;
    const delayClass = `delay-${(index % 4) + 1}`;
    return `
      <article class="product-card reveal ${delayClass}">
        <div class="product-media">
          <a href="/product.html?slug=${encodeURIComponent(p.slug)}">
            <img src="${escapeHtml(p.image_url)}" alt="${escapeHtml(p.name)}" loading="lazy" />
          </a>
          <span class="stock-badge ${lowStock ? 'low' : ''}">
            ${p.stock > 0 ? `${p.stock} in stock` : 'Sold out'}
          </span>
          <button type="button" class="wishlist-btn ${liked ? 'liked' : ''}" data-wish="${p.id}" aria-label="Save item">
            ${liked ? '♥' : '♡'}
          </button>
          ${p.badge ? `<span class="product-tag">${escapeHtml(p.badge)}</span>` : ''}
        </div>

        <div class="product-meta-top">
          <span>${escapeHtml(p.category)}</span>
          <span>★ ${Number(p.rating).toFixed(1)} (${p.reviews_count})</span>
        </div>

        <a href="/product.html?slug=${encodeURIComponent(p.slug)}">
          <h3 class="product-title">${escapeHtml(p.name)}</h3>
        </a>
        <p class="product-subtitle">${escapeHtml(p.subtitle)}</p>

        <div class="swatch-row">
          ${(p.variants || []).map((v) => `
            <span class="swatch-dot" title="${escapeHtml(v.name)}" style="background:${escapeHtml(v.hex)}"></span>
          `).join('')}
        </div>

        <div class="product-footer">
          <div class="price-wrap">
            <span class="price-now">${formatMoney(p.price)}</span>
            ${p.compare_at_price ? `<span class="price-was">${formatMoney(p.compare_at_price)}</span>` : ''}
          </div>
          <button type="button" class="btn-add-mini" data-add-id="${p.id}" ${p.stock < 1 ? 'disabled' : ''}>
            <span>+ Add</span>
          </button>
        </div>
      </article>
    `;
  }).join('');

  grid.querySelectorAll('[data-add-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.dataset.addId);
      const product = productsCache.find((item) => item.id === id);
      if (!product) return;
      await addToCart(product);
    });
  });

  grid.querySelectorAll('[data-wish]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.wish);
      const isLiked = toggleWishlist(id);
      btn.classList.toggle('liked', isLiked);
      btn.textContent = isLiked ? '♥' : '♡';
    });
  });
}

(async function init() {
  await loadSession();
  await fetchAndRenderProducts();
  syncPinnedCart();
})();
