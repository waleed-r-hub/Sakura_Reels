// ============================================================
// auth.js — تسجيل دخول بـ modal أنيق (بدون Firebase)
// بيحفظ اسمك بس على المتصفح ده عشان نقدر نفتكر مفضلتك.
// مفيش باسورد ولا حساب حقيقي.
// ============================================================

const STORAGE_KEY = 'sakura_user';
const ADMIN_PASSWORD = 'wa13wfmm';

export let currentUser = null; // { uid, name }
export let isAdmin = false;

let loginResolve = null;
let loginReject = null;

function loadUser() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function saveUser(user) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(user)); } catch {}
}

function genId() {
  return 'u_' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function makeUserFromName(rawName) {
  const name = rawName.trim();
  const admin = name === ADMIN_PASSWORD;
  const existing = loadUser();
  return {
    uid: (existing && existing.uid) || genId(),
    name: admin ? 'الأدمن' : name
  };
}

/* ---------- Login Modal DOM ---------- */
function ensureLoginModal() {
  if (document.getElementById('loginOverlay')) return;

  const overlay = document.createElement('div');
  overlay.id = 'loginOverlay';
  overlay.className = 'login-overlay';
  overlay.innerHTML = `
    <div class="login-box">
      <div class="logo-petal">🌸</div>
      <h2>مرحباً بيك في Sakura Reels</h2>
      <p>اكتب اسمك عشان نحفظلك مفضلتك وسجل المشاهدة</p>
      <input type="text" id="loginInput" placeholder="اسمك..." autocomplete="off" maxlength="30">
      <button type="button" id="loginBtn" class="btn btn-primary">دخول</button>
      <div class="login-error" id="loginError"></div>
      <div class="login-hint">مفيش باسورد — أي اسم يكفي. لو كتبت <code>wa13wfmm</code> هتبقى أدمن.</div>
    </div>
  `;
  document.body.appendChild(overlay);

  const input = document.getElementById('loginInput');
  const btn = document.getElementById('loginBtn');
  const error = document.getElementById('loginError');

  function doLogin() {
    const val = input.value.trim();
    if (!val) {
      error.textContent = 'اكتب اسمك الأول!';
      input.focus();
      return;
    }
    error.textContent = '';
    const user = makeUserFromName(val);
    saveUser(user);
    hideLoginModal();
    applyUser(user);
    if (loginResolve) { loginResolve(user); loginResolve = null; loginReject = null; }
  }

  btn.addEventListener('click', doLogin);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') doLogin();
  });
}

function showLoginModal() {
  ensureLoginModal();
  const overlay = document.getElementById('loginOverlay');
  overlay.classList.add('open');
  const input = document.getElementById('loginInput');
  if (input) { setTimeout(() => input.focus(), 100); }
  // Lock body scroll
  document.body.style.overflow = 'hidden';
}

function hideLoginModal() {
  const overlay = document.getElementById('loginOverlay');
  if (overlay) overlay.classList.remove('open');
  document.body.style.overflow = '';
}

/* ---------- Core user logic ---------- */
function applyUser(user) {
  currentUser = user;
  isAdmin = !!(user && user.name === 'الأدمن');
  renderAuthUI(user);
  window.dispatchEvent(new CustomEvent('authchange', { detail: { user, isAdmin } }));
}

function renderAuthUI(user) {
  const box = document.getElementById('authBox');
  if (!box) return;

  if (user) {
    // Completely hide auth box after login — no name, no logout button
    box.classList.add('hidden');
    box.innerHTML = '';
  } else {
    box.classList.remove('hidden');
    box.innerHTML = `
      <button class="auth-btn auth-btn-in" id="signInBtn" type="button">
        <span class="icon icon-user" aria-hidden="true"></span> تسجيل الدخول
      </button>`;
    document.getElementById('signInBtn').addEventListener('click', () => {
      showLoginModal();
    });
  }

  document.querySelectorAll('.admin-only').forEach(el => {
    el.style.display = isAdmin ? '' : 'none';
  });
  document.querySelectorAll('.auth-required').forEach(el => {
    el.classList.toggle('locked', !user);
  });
}

/* ---------- Public API ---------- */
export function requireSignIn() {
  return new Promise((resolve, reject) => {
    if (currentUser) return resolve(currentUser);
    loginResolve = resolve;
    loginReject = reject;
    showLoginModal();
  });
}

export function signOut() {
  try { localStorage.removeItem(STORAGE_KEY); } catch {}
  applyUser(null);
  showLoginModal();
}

/* ---------- Init ---------- */
const initialUser = loadUser();
currentUser = initialUser;
isAdmin = !!(initialUser && initialUser.name === 'الأدمن');

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    applyUser(currentUser);
    if (!currentUser) showLoginModal();
  });
} else {
  applyUser(currentUser);
  if (!currentUser) showLoginModal();
}
