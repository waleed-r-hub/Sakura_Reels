// ============================================================
// app.js — بيشتغل كـ module (type="module"). لازم يتحمل بعد
// data.js و auth.js في كل صفحة.
// كل الحفظ هنا بقى محلي (localStorage) — مفيش Firebase.
// ============================================================
import { currentUser, isAdmin, requireSignIn } from './auth.js';

// ---------- مفاتيح التخزين المحلي ----------
const LS_FAVORITES = 'sakura_favorites';   // array of video ids
const LS_HISTORY = 'sakura_history';       // array of {id, watchedAt}
const LS_COMMENTS = 'sakura_comments';     // { [videoId]: [{name, rating, text, createdAt}] }
const LS_ADMIN_VIDEOS = 'sakura_admin_videos'; // { [id]: videoObject }
const LS_PROGRESS = 'sakura_progress';     // { [videoId]: {time, duration, updatedAt} }

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch { return fallback; }
}
function writeJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

// ---------- أيقونات SVG (بدل الإيموجي) ----------
const ICON = {
  heart: '<span class="icon icon-heart" aria-hidden="true"></span>',
  star: '<span class="icon icon-star" aria-hidden="true"></span>',
  play: '<span class="icon icon-play" aria-hidden="true"></span>',
  image: '<span class="icon icon-image" aria-hidden="true"></span>',
  history: '<span class="icon icon-history" aria-hidden="true"></span>',
  filter: '<span class="icon icon-filter" aria-hidden="true"></span>',
};

// ---------- حالة عامة ----------
let allVideos = Array.isArray(window.videos) ? [...window.videos] : [];
let favoriteIds = new Set(readJSON(LS_FAVORITES, []));
let currentModalVideo = null;
let searchQuery = '';
let sortMode = 'default'; // 'default' | 'newest'

// ---------- دمج فيديوهات الأدمن المحلية مع data.js ----------
function mergeAdminVideos() {
  const adminVideos = readJSON(LS_ADMIN_VIDEOS, {});
  const byId = new Map(allVideos.map(v => [v.id, v]));
  Object.values(adminVideos).forEach(v => byId.set(v.id, v));
  allVideos = Array.from(byId.values());
}

// ---------- Google Drive helpers (لسه محتاجينها عشان روابط الفيديو نفسها) ----------
function driveFileId(url) {
  if (!url) return null;
  let m = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (m) return m[1];
  m = url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return m ? m[1] : null;
}
function isDriveLink(url) {
  return !!url && /drive\.google\.com/.test(url);
}
function driveEmbedUrl(url) {
  const id = driveFileId(url);
  return id ? `https://drive.google.com/file/d/${id}/preview` : url;
}

// ---------- تصغير مشغل جوجل درايف بدل ما يتقطع شريط أيقوناته ----------
// المشغل بيترسم دايمًا بعرض ثابت (DRIVE_IFRAME_W) وبعدين بيتصغّر كله
// بـ scale() حسب عرض الحاوية الفعلي، عشان الأيقونات تفضل متناسقة ومحاذية
// صح مهما كانت شاشة الهاتف ضيقة.
const DRIVE_IFRAME_W = 640;
const DRIVE_IFRAME_H = 360; // 16:9
function fitDriveIframe() {
  const wrap = document.getElementById('modalIframeWrap');
  const iframe = document.getElementById('modalIframe');
  if (!wrap || !iframe || wrap.style.display === 'none') return;
  const w = wrap.clientWidth;
  if (!w) return;
  const scale = w / DRIVE_IFRAME_W;
  iframe.style.transform = `scale(${scale})`;
  wrap.style.height = Math.round(DRIVE_IFRAME_H * scale) + 'px';
}
window.addEventListener('resize', () => fitDriveIframe());

// ---------- المفضلة ----------
async function toggleFavorite(v, heartEl) {
  if (!currentUser) {
    try { await requireSignIn(); } catch { return; }
  }
  const nowFav = favoriteIds.has(v.id);
  if (nowFav) {
    favoriteIds.delete(v.id);
  } else {
    favoriteIds.add(v.id);
  }
  writeJSON(LS_FAVORITES, Array.from(favoriteIds));
  document.querySelectorAll(`[data-fav-id="${v.id}"]`).forEach(el => {
    el.classList.toggle('active', favoriteIds.has(v.id));
  });
  if (document.body.dataset.category === '__favorites__') renderGrid();
}

// ---------- بحث + ترتيب ----------
function applySearchAndSort(list) {
  let out = list;
  const q = searchQuery.trim().toLowerCase();
  if (q) {
    out = out.filter(v =>
      (v.title || '').toLowerCase().includes(q) ||
      (v.desc || '').toLowerCase().includes(q) ||
      (v.tag || '').toLowerCase().includes(q)
    );
  }
  if (sortMode === 'newest') {
    out = out.slice().reverse();
  }
  return out;
}

function ensureSortControl() {
  const sectionHead = document.querySelector('#library .section-head');
  const countLabel = document.getElementById('videoCount');
  if (!sectionHead || !countLabel || document.getElementById('sortSelect')) return;

  const rightGroup = document.createElement('div');
  rightGroup.className = 'section-head-right';
  rightGroup.style.cssText = 'display:flex; align-items:center; gap:14px;';
  countLabel.replaceWith(rightGroup);
  rightGroup.appendChild(countLabel);

  const sortWrap = document.createElement('label');
  sortWrap.className = 'sort-select';
  sortWrap.innerHTML = `
    ${ICON.filter}
    <select id="sortSelect">
      <option value="default">الترتيب الافتراضي</option>
      <option value="newest">الأحدث أولًا</option>
    </select>
  `;
  rightGroup.appendChild(sortWrap);
  sortWrap.querySelector('select').addEventListener('change', (e) => {
    sortMode = e.target.value;
    renderGrid();
  });
}

function wireSearchInput() {
  const input = document.getElementById('searchInput');
  if (!input) return;
  input.addEventListener('input', () => {
    searchQuery = input.value;
    renderGrid();
  });
}

// ---------- render grid ----------
async function renderGrid() {
  const category = document.body.dataset.category || 'الكل';
  const grid = document.getElementById('videoGrid');
  const countLabel = document.getElementById('videoCount');
  if (!grid) return;

  let list;
  if (category === '__favorites__') {
    if (!currentUser) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">سجّل دخولك الأول عشان تشوف قائمة المفضلة بتاعتك 💗</div>`;
      if (countLabel) countLabel.textContent = '0 فيديو';
      return;
    }
    list = allVideos.filter(v => favoriteIds.has(v.id));
  } else {
    list = category === 'الكل' ? allVideos : allVideos.filter(v => v.tag === category);
  }

  list = applySearchAndSort(list);

  document.querySelectorAll('.chip').forEach(chip => {
    chip.classList.toggle('active', chip.textContent.trim() === category);
  });

  if (countLabel) countLabel.textContent = list.length + ' فيديو';
  grid.innerHTML = '';

  if (list.length === 0) {
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">${searchQuery.trim() ? 'مفيش نتايج تطابق بحثك.' : 'لسه مفيش فيديوهات في التصنيف ده.'}</div>`;
    return;
  }

  const progressMap = readJSON(LS_PROGRESS, {});

  list.forEach(v => {
    const card = document.createElement('div');
    card.className = 'video-card reveal';
    card.dataset.videoId = v.id;
    const isFav = favoriteIds.has(v.id);
    const prog = progressMap[v.id];
    const progressPct = (prog && prog.duration) ? Math.min(100, Math.round((prog.time / prog.duration) * 100)) : 0;
    card.innerHTML = `
      <div class="thumb">
        <img src="${v.image}" alt="${v.title}" loading="lazy"
             onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
        <div class="thumb-placeholder" style="display:none">
          ${ICON.image}
          <span class="ph-text">حط صورتك هنا</span>
          <code>${v.image}</code>
        </div>
        <div class="duration">${v.duration}</div>
        <button class="fav-heart ${isFav ? 'active' : ''}" data-fav-id="${v.id}" title="أضف للمفضلة" type="button">${ICON.heart}</button>
        <div class="play-overlay"><div class="circle">${ICON.play}</div></div>
        ${progressPct > 3 ? `<div class="progress-track"><div class="progress-fill" style="width:${progressPct}%"></div></div>` : ''}
      </div>
      <div class="card-info">
        <h3>${v.title}</h3>
        <div class="card-meta"><span>${v.views} مشاهدة</span><span>${v.duration}</span></div>
        <span class="tag-pill">${v.tag}</span>
      </div>
    `;
    card.addEventListener('click', () => openModal(v));
    const heart = card.querySelector('.fav-heart');
    heart.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFavorite(v, heart);
    });
    grid.appendChild(card);
  });

  const io = new IntersectionObserver((entries) => {
    entries.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    });
  }, { threshold: .12 });
  grid.querySelectorAll('.reveal').forEach(el => io.observe(el));
}

// ---------- سجل المشاهدة + استكمال المشاهدة ----------
function logWatchHistory(v) {
  if (!currentUser) return;
  const history = readJSON(LS_HISTORY, []);
  const filtered = history.filter(h => h.id !== v.id);
  filtered.unshift({ id: v.id, title: v.title, watchedAt: Date.now() });
  writeJSON(LS_HISTORY, filtered.slice(0, 200)); // حد أقصى 200 عنصر
}

function saveProgress(videoId, time, duration) {
  if (!duration || Number.isNaN(time)) return;
  const map = readJSON(LS_PROGRESS, {});
  // لو خلص الفيديو تقريبًا، امسح تقدمه بدل ما نفضل نعرضه في "استكمال المشاهدة"
  if (time / duration > 0.96) {
    delete map[videoId];
  } else {
    map[videoId] = { time, duration, updatedAt: Date.now() };
  }
  writeJSON(LS_PROGRESS, map);
}

function renderContinueRow() {
  const host = document.getElementById('continueRow');
  if (!host) return; // الصفحة دي مش فيها المكان المخصص لاستكمال المشاهدة

  const category = document.body.dataset.category || 'الكل';
  if (category !== 'الكل' || !currentUser) { host.innerHTML = ''; return; }

  const history = readJSON(LS_HISTORY, []);
  const progressMap = readJSON(LS_PROGRESS, {});
  const byId = new Map(allVideos.map(v => [v.id, v]));

  const items = history
    .map(h => byId.get(h.id))
    .filter(Boolean)
    .slice(0, 10);

  if (!items.length) { host.innerHTML = ''; return; }

  host.innerHTML = `
    <div class="section-head reveal">
      <h2>${ICON.history} استكمال المشاهدة</h2>
    </div>
    <div class="continue-scroll"></div>
  `;
  const scroll = host.querySelector('.continue-scroll');
  items.forEach(v => {
    const prog = progressMap[v.id];
    const pct = (prog && prog.duration) ? Math.min(100, Math.round((prog.time / prog.duration) * 100)) : 0;
    const card = document.createElement('div');
    card.className = 'continue-card';
    card.innerHTML = `
      <div class="thumb">
        <img src="${v.image}" alt="${v.title}" loading="lazy"
             onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
        <div class="thumb-placeholder" style="display:none">${ICON.image}</div>
        <div class="duration">${v.duration}</div>
        ${pct > 3 ? `<div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>` : ''}
      </div>
      <div class="card-info">
        <h3>${v.title}</h3>
        <div class="card-meta"><span>${v.tag}</span></div>
      </div>
    `;
    card.addEventListener('click', () => openModal(v));
    scroll.appendChild(card);
  });
}

// ---------- التعليقات والتقييمات ----------
function starsHtml(rating, interactive) {
  let html = `<div class="star-rating${interactive ? ' interactive' : ''}">`;
  for (let i = 1; i <= 5; i++) {
    html += `<span class="star ${i <= rating ? 'filled' : ''}" data-val="${i}">${ICON.star}</span>`;
  }
  html += `</div>`;
  return html;
}

function renderComments(videoId) {
  const listEl = document.getElementById('commentsList');
  const avgEl = document.getElementById('commentsAvg');
  if (!listEl) return;

  const allComments = readJSON(LS_COMMENTS, {});
  const comments = (allComments[videoId] || []).slice().sort((a, b) => b.createdAt - a.createdAt);

  if (avgEl) {
    if (comments.length) {
      const avg = comments.reduce((s, c) => s + (c.rating || 0), 0) / comments.length;
      avgEl.innerHTML = `${starsHtml(Math.round(avg), false)} <span>${avg.toFixed(1)} من ${comments.length} تقييم</span>`;
    } else {
      avgEl.innerHTML = `<span class="text-dim">لسه مفيش تقييمات</span>`;
    }
  }

  listEl.innerHTML = comments.length
    ? comments.map(c => `
        <div class="comment-item">
          <div class="comment-body">
            <div class="comment-head"><b>${c.name || 'مستخدم'}</b>${starsHtml(c.rating || 0, false)}</div>
            <p>${(c.text || '').replace(/</g, '&lt;')}</p>
          </div>
        </div>`).join('')
    : `<div class="empty-state">لسه محدش علّق، كن أول واحد!</div>`;
}

function wireCommentForm(videoId) {
  const form = document.getElementById('commentForm');
  if (!form) return;
  let selectedRating = 5;

  const starsWrap = form.querySelector('.star-rating');
  starsWrap.querySelectorAll('.star').forEach(star => {
    star.addEventListener('click', () => {
      selectedRating = parseInt(star.dataset.val, 10);
      starsWrap.querySelectorAll('.star').forEach(s => {
        s.classList.toggle('filled', parseInt(s.dataset.val, 10) <= selectedRating);
      });
    });
  });

  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!currentUser) {
      try { await requireSignIn(); } catch { return; }
      return; // بعد تسجيل الدخول المستخدم يضغط تعليق تاني
    }
    const text = form.querySelector('textarea').value.trim();
    if (!text) return;

    const allComments = readJSON(LS_COMMENTS, {});
    if (!allComments[videoId]) allComments[videoId] = [];
    // شيل تعليق قديم لنفس المستخدم على نفس الفيديو (لو موجود) وحط الجديد
    allComments[videoId] = allComments[videoId].filter(c => c.uid !== currentUser.uid);
    allComments[videoId].push({
      uid: currentUser.uid,
      name: currentUser.name || 'مستخدم',
      rating: selectedRating,
      text,
      createdAt: Date.now()
    });
    writeJSON(LS_COMMENTS, allComments);

    form.querySelector('textarea').value = '';
    renderComments(videoId);
  };
}

// ---------- modal ----------
let progressSaveTimer = null;

function wireProgressTracking(videoEl, videoId) {
  videoEl.ontimeupdate = null;
  videoEl.onloadedmetadata = null;
  clearInterval(progressSaveTimer);

  videoEl.onloadedmetadata = () => {
    const map = readJSON(LS_PROGRESS, {});
    const saved = map[videoId];
    if (saved && saved.duration && saved.time / saved.duration < 0.96) {
      videoEl.currentTime = saved.time;
    }
  };

  progressSaveTimer = setInterval(() => {
    if (!videoEl.paused && !Number.isNaN(videoEl.duration)) {
      saveProgress(videoId, videoEl.currentTime, videoEl.duration);
    }
  }, 4000);
}

function openModal(v) {
  currentModalVideo = v;
  const overlay = document.getElementById('modalOverlay');
  const modalVideo = document.getElementById('modalVideo');
  const modalIframe = document.getElementById('modalIframe');
  const modalIframeWrap = document.getElementById('modalIframeWrap');
  const modalTitle = document.getElementById('modalTitle');
  const modalDesc = document.getElementById('modalDesc');
  const modalFav = document.getElementById('modalFav');

  modalTitle.textContent = v.title;
  modalDesc.textContent = v.desc;

  if (modalFav) {
    modalFav.dataset.favId = v.id;
    modalFav.classList.toggle('active', favoriteIds.has(v.id));
    modalFav.onclick = () => toggleFavorite(v, modalFav);
  }

  if (isDriveLink(v.video)) {
    modalVideo.pause();
    modalVideo.querySelector('source').src = '';
    modalVideo.load();
    modalVideo.style.display = 'none';
    modalVideo.ontimeupdate = null;
    modalVideo.onloadedmetadata = null;
    clearInterval(progressSaveTimer);

    // ملحوظة: مشغل Google Drive بيفتح جوه iframe منفصل بره سيطرتنا،
    // فمش هنقدر نتابع أو نحفظ نقطة التوقف بتاعته، لكن بيفتكر مكانه بنفسه غالبًا.
    modalIframe.src = driveEmbedUrl(v.video);
    if (modalIframeWrap) modalIframeWrap.style.display = 'block';
    // بنستنى فريم واحد لحد ما الحاوية تاخد مساحتها الحقيقية قبل ما نحسب المقاس
    requestAnimationFrame(() => requestAnimationFrame(fitDriveIframe));
  } else {
    modalIframe.src = '';
    if (modalIframeWrap) modalIframeWrap.style.display = 'none';

    modalVideo.style.display = 'block';
    modalVideo.pause();
    modalVideo.querySelector('source').src = v.video;
    modalVideo.load();
    wireProgressTracking(modalVideo, v.id);
    modalVideo.play().catch(() => {});
  }

  overlay.classList.add('open');
  logWatchHistory(v);
  renderComments(v.id);
  wireCommentForm(v.id);
}

function closeModal() {
  const overlay = document.getElementById('modalOverlay');
  const modalVideo = document.getElementById('modalVideo');
  const modalIframe = document.getElementById('modalIframe');
  const modalIframeWrap = document.getElementById('modalIframeWrap');
  overlay.classList.remove('open');

  if (currentModalVideo && modalVideo.duration && !Number.isNaN(modalVideo.duration)) {
    saveProgress(currentModalVideo.id, modalVideo.currentTime, modalVideo.duration);
  }
  clearInterval(progressSaveTimer);
  modalVideo.ontimeupdate = null;
  modalVideo.onloadedmetadata = null;

  modalVideo.pause();
  modalVideo.querySelector('source').src = '';
  modalVideo.load();

  modalIframe.src = '';
  if (modalIframeWrap) modalIframeWrap.style.display = 'none';
  currentModalVideo = null;
  renderContinueRow();
  if (document.body.dataset.category === 'الكل') renderGrid();
}

// ---------- إعادة التحميل عند تغيّر حالة تسجيل الدخول ----------
window.addEventListener('authchange', (e) => {
  favoriteIds = new Set(readJSON(LS_FAVORITES, []));
  renderGrid();
  renderContinueRow();
  if (currentModalVideo) {
    const modalFav = document.getElementById('modalFav');
    if (modalFav) modalFav.classList.toggle('active', favoriteIds.has(currentModalVideo.id));
  }
});

// ---------- init ----------
document.addEventListener('DOMContentLoaded', async () => {
  mergeAdminVideos();
  ensureSortControl();
  wireSearchInput();
  await renderGrid();
  renderContinueRow();

  const closeBtn = document.getElementById('modalClose');
  const overlay = document.getElementById('modalOverlay');
  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  if (overlay) overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  // ---------- background stars ----------
  const starsContainer = document.getElementById('stars');
  if (starsContainer) {
    for (let i = 0; i < 60; i++) {
      const s = document.createElement('span');
      s.style.top = Math.random() * 100 + '%';
      s.style.left = Math.random() * 100 + '%';
      s.style.animationDelay = (Math.random() * 3.5) + 's';
      starsContainer.appendChild(s);
    }
  }

  // ---------- falling petals ----------
  const petalsContainer = document.getElementById('petals');
  if (petalsContainer) {
    const petalEmojis = ['🌸', '✿', '❀'];
    for (let i = 0; i < 18; i++) {
      const p = document.createElement('div');
      p.className = 'petal';
      p.textContent = petalEmojis[Math.floor(Math.random() * petalEmojis.length)];
      p.style.left = Math.random() * 100 + '%';
      p.style.fontSize = (12 + Math.random() * 14) + 'px';
      p.style.animationDuration = (8 + Math.random() * 10) + 's';
      p.style.animationDelay = (Math.random() * 10) + 's';
      petalsContainer.appendChild(p);
    }
  }

  // ---------- scroll reveal for static sections ----------
  const io = new IntersectionObserver((entries) => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: .12 });
  setTimeout(() => {
    document.querySelectorAll('.reveal:not(.video-card)').forEach(el => io.observe(el));
  }, 50);
});


// ---------- mobile hamburger menu ----------
function initMobileMenu() {
  const nav = document.querySelector('nav');
  const navLinks = document.querySelector('.nav-links');
  if (!nav || !navLinks || document.getElementById('mobileMenuBtn')) return;

  const btn = document.createElement('button');
  btn.id = 'mobileMenuBtn';
  btn.className = 'mobile-menu-btn';
  btn.setAttribute('aria-label', 'القائمة');
  btn.innerHTML = '<span></span><span></span><span></span>';
  btn.type = 'button';

  // Insert before nav-links
  nav.insertBefore(btn, navLinks);

  btn.addEventListener('click', () => {
    const open = navLinks.classList.toggle('mobile-open');
    btn.classList.toggle('open', open);
  });

  // Close menu when clicking a link
  navLinks.querySelectorAll('a').forEach(a => {
    a.addEventListener('click', () => {
      navLinks.classList.remove('mobile-open');
      btn.classList.remove('open');
    });
  });

  // Close when clicking outside
  document.addEventListener('click', (e) => {
    if (!nav.contains(e.target) && navLinks.classList.contains('mobile-open')) {
      navLinks.classList.remove('mobile-open');
      btn.classList.remove('open');
    }
  });
}

// Run after a short delay to ensure DOM is ready
setTimeout(initMobileMenu, 0);
