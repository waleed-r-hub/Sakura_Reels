// ============================================================
// تسجيل دخول بدائي (بدون Firebase) — بيحفظ اسمك بس على المتصفح ده
// عشان نقدر نفتكر مفضلتك وسجل مشاهدتك. مفيش باسورد ولا حساب حقيقي.
// ============================================================

const STORAGE_KEY = 'sakura_user';
// كلمة السر دي بتديك صلاحية الأدمن لو كتبتها كـ "اسم" وقت تسجيل الدخول.
// غيّرها لأي كلمة تحبها.
const ADMIN_PASSWORD = 'wa13wfmm';

export let currentUser = null; // { uid, name }
export let isAdmin = false;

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

function applyUser(user) {
  currentUser = user;
  isAdmin = !!(user && user.name === 'الأدمن');
  renderAuthUI(user);
  window.dispatchEvent(new CustomEvent('authchange', { detail: { user, isAdmin } }));
}

function renderAuthUI(user) {
  const box = document.getElementById('authBox');
  if (box) {
    if (user) {
      box.innerHTML = `
        <div class="auth-user">
          <span class="auth-name"><span class="icon icon-user" aria-hidden="true"></span> ${user.name}</span>
          <button class="auth-btn auth-btn-out" id="signOutBtn" type="button">خروج</button>
        </div>`;
      document.getElementById('signOutBtn').addEventListener('click', () => {
        try { localStorage.removeItem(STORAGE_KEY); } catch {}
        applyUser(null);
      });
    } else {
      box.innerHTML = `
        <button class="auth-btn auth-btn-in" id="signInBtn" type="button"><span class="icon icon-user" aria-hidden="true"></span> تسجيل الدخول</button>`;
      document.getElementById('signInBtn').addEventListener('click', () => {
        signIn();
      });
    }
  }

  document.querySelectorAll('.admin-only').forEach(el => {
    el.style.display = isAdmin ? '' : 'none';
  });
  document.querySelectorAll('.auth-required').forEach(el => {
    el.classList.toggle('locked', !user);
  });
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

function signIn() {
  const name = prompt('اكتب اسمك عشان نحفظلك مفضلتك وسجل المشاهدة (على الجهاز ده بس):');
  if (!name || !name.trim()) return;
  const user = makeUserFromName(name);
  saveUser(user);
  applyUser(user);
}

// دالة مساعدة تقدر تناديها من أي مكان عشان تطلب تسجيل الدخول
export function requireSignIn() {
  return new Promise((resolve, reject) => {
    if (currentUser) return resolve(currentUser);
    const name = prompt('اكتب اسمك الأول عشان تقدر تضيف للمفضلة أو تعلّق:');
    if (!name || !name.trim()) return reject(new Error('اتلغى'));
    const user = makeUserFromName(name);
    saveUser(user);
    applyUser(user);
    resolve(user);
  });
}

// ---------- init ----------
const initialUser = loadUser();
currentUser = initialUser;
isAdmin = !!(initialUser && initialUser.name === 'الأدمن');

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => applyUser(currentUser));
} else {
  applyUser(currentUser);
}
