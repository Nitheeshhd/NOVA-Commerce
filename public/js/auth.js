import {
  api,
  state,
  renderShell,
  loadSession,
  syncGuestCartOnLogin,
  logout,
  escapeHtml,
  toast
} from './app.js';

renderShell({ activeNav: 'auth' });

let mode = 'login'; // 'login' | 'register'

function renderAuthView() {
  const root = document.getElementById('auth-root');
  if (!root) return;

  if (state.user) {
    root.innerHTML = `
      <div class="surface-card" style="max-width:720px;margin:20px auto;">
        <div style="display:flex;align-items:center;gap:18px;margin-bottom:24px;">
          <div class="avatar-circle" style="width:64px;height:64px;font-size:22px;background:${escapeHtml(state.user.avatar_color || '#2F3B1F')}">
            ${escapeHtml(state.user.name.split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase())}
          </div>
          <div>
            <span class="status-pill status-Paid">${state.user.role === 'admin' ? 'Store Administrator' : 'Verified Member'}</span>
            <h1 style="margin:6px 0 2px;font-family:'Instrument Serif',serif;font-size:36px;font-weight:400;">${escapeHtml(state.user.name)}</h1>
            <div style="font-size:13.5px;color:var(--ink-500)">${escapeHtml(state.user.email)}</div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px;margin-bottom:24px;">
          <a href="/index.html" class="spec-box" style="display:block;">
            <div class="spec-key">Shopping</div>
            <div class="spec-val">Explore Curated Catalog →</div>
          </a>
          <a href="/orders.html" class="spec-box" style="display:block;">
            <div class="spec-key">Fulfillment</div>
            <div class="spec-val">View Orders &amp; Receipts →</div>
          </a>
          <a href="/dashboard.html" class="spec-box" style="display:block;">
            <div class="spec-key">Analytics</div>
            <div class="spec-val">Open NOVA Dashboard →</div>
          </a>
        </div>

        <button type="button" class="btn-ghost" id="auth-logout-btn" style="color:var(--danger);border-color:var(--danger-soft);">
          Sign Out of Account
        </button>
      </div>
    `;
    document.getElementById('auth-logout-btn')?.addEventListener('click', async () => {
      await logout();
      renderAuthView();
    });
    return;
  }

  root.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1.05fr;gap:26px;max-width:980px;margin:14px auto;align-items:stretch;" class="pdp-grid">
      <div style="border-radius:var(--radius-xl);overflow:hidden;position:relative;min-height:460px;background:var(--olive-950);color:var(--cream-50);padding:34px;display:flex;flex-direction:column;justify-content:space-between;">
        <img src="/images/hero-living.jpg" alt="NOVA Studio" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.36;" />
        <div style="position:relative;z-index:2;">
          <span class="hero-eyebrow" style="color:var(--lime-400);">NOVA Membership</span>
          <h2 style="font-family:'Instrument Serif',serif;font-size:40px;font-weight:400;line-height:1.05;margin:10px 0 12px;">
            Curated Living, Seamlessly Synced.
          </h2>
          <p style="font-size:14px;line-height:1.6;color:rgba(252,251,248,0.82);max-width:340px;">
            Save pieces across sessions, track artisan shipments in real time, and unlock studio member privileges.
          </p>
        </div>

        <div style="position:relative;z-index:2;background:rgba(27,35,18,0.78);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,0.14);border-radius:16px;padding:16px;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:var(--lime-400);margin-bottom:8px;">Instant Demo Accounts</div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" class="btn-lime" style="height:36px;padding:0 14px;font-size:12px;" id="demo-customer-btn">Fill Shopper (Emma)</button>
            <button type="button" class="btn-ghost" style="height:36px;padding:0 14px;font-size:12px;background:rgba(255,255,255,0.12);color:white;border-color:rgba(255,255,255,0.22);" id="demo-admin-btn">Fill Admin (Elena)</button>
          </div>
        </div>
      </div>

      <div class="surface-card" style="padding:32px;">
        <div style="display:inline-flex;background:var(--cream-100);padding:4px;border-radius:999px;margin-bottom:24px;">
          <button type="button" id="tab-login" class="cat-pill ${mode === 'login' ? 'active' : ''}" style="border:none;height:36px;">Sign In</button>
          <button type="button" id="tab-register" class="cat-pill ${mode === 'register' ? 'active' : ''}" style="border:none;height:36px;">Create Account</button>
        </div>

        <h1 style="margin:0 0 6px;font-family:'Instrument Serif',serif;font-size:34px;font-weight:400;">
          ${mode === 'login' ? 'Welcome back' : 'Create your NOVA account'}
        </h1>
        <p style="margin:0 0 22px;font-size:13.5px;color:var(--ink-500);">
          ${mode === 'login' ? 'Enter your credentials to access your saved bag and orders.' : 'Register in seconds — your guest bag syncs automatically.'}
        </p>

        <form id="auth-form" style="display:flex;flex-direction:column;gap:14px;">
          ${mode === 'register' ? `
            <div class="field">
              <label for="auth-name">Full Name</label>
              <input id="auth-name" required placeholder="Alex Morgan" />
            </div>
          ` : ''}
          <div class="field">
            <label for="auth-email">Email Address</label>
            <input id="auth-email" type="email" required placeholder="emma@novacommerce.co" />
          </div>
          <div class="field">
            <label for="auth-password">Password</label>
            <input id="auth-password" type="password" required minlength="6" placeholder="••••••••" />
          </div>

          <button type="submit" class="btn-lime" style="height:46px;font-size:14.5px;margin-top:6px;" id="auth-submit-btn">
            ${mode === 'login' ? 'Sign In to NOVA →' : 'Create Account →'}
          </button>
        </form>
      </div>
    </div>
  `;

  document.getElementById('tab-login')?.addEventListener('click', () => { mode = 'login'; renderAuthView(); });
  document.getElementById('tab-register')?.addEventListener('click', () => { mode = 'register'; renderAuthView(); });

  document.getElementById('demo-customer-btn')?.addEventListener('click', () => {
    if (mode !== 'login') { mode = 'login'; renderAuthView(); }
    document.getElementById('auth-email').value = 'emma@novacommerce.co';
    document.getElementById('auth-password').value = 'Shop123!';
  });

  document.getElementById('demo-admin-btn')?.addEventListener('click', () => {
    if (mode !== 'login') { mode = 'login'; renderAuthView(); }
    document.getElementById('auth-email').value = 'admin@novacommerce.co';
    document.getElementById('auth-password').value = 'Admin123!';
  });

  document.getElementById('auth-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('auth-submit-btn');
    btn.disabled = true;
    try {
      const email = document.getElementById('auth-email').value.trim();
      const password = document.getElementById('auth-password').value;
      if (mode === 'register') {
        const name = document.getElementById('auth-name').value.trim();
        await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password }) });
        toast('Account created! Welcome to NOVA.');
      } else {
        await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
        toast('Signed in successfully');
      }
      await loadSession();
      await syncGuestCartOnLogin();
      renderAuthView();
    } catch (err) {
      toast(err.message, 'error');
      btn.disabled = false;
    }
  });
}

(async function init() {
  await loadSession();
  renderAuthView();
})();
