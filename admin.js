// ============================================================
// admin.js — لوحة تحكم بسيطة بتحفظ الفيديوهات في localStorage
// (بتشتغل بس على المتصفح اللي أضفت منه الفيديو)
// ============================================================
import './auth.js';

const LS_ADMIN_VIDEOS = 'sakura_admin_videos'; // { [id]: videoObject }

function readVideos() {
  try {
    const raw = localStorage.getItem(LS_ADMIN_VIDEOS);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
}
function writeVideos(obj) {
  try { localStorage.setItem(LS_ADMIN_VIDEOS, JSON.stringify(obj)); } catch {}
}

const gate = document.getElementById('adminGate');
const panel = document.getElementById('adminPanel');
const form = document.getElementById('videoForm');
const tableBody = document.getElementById('videosTableBody');
const formTitle = document.getElementById('formTitle');
const cancelEditBtn = document.getElementById('cancelEdit');

function setGate(user, isAdmin) {
  if (isAdmin) {
    gate.style.display = 'none';
    panel.style.display = 'block';
    renderTable();
  } else {
    panel.style.display = 'none';
    gate.style.display = 'block';
    gate.textContent = user
      ? '🚫 الحساب ده مش أدمن. سجّل خروج وسجّل دخول تاني بكلمة سر الأدمن كـ "اسم".'
      : 'سجّل دخولك (اكتب كلمة سر الأدمن كـ "اسم") عشان تدخل لوحة التحكم.';
  }
}

window.addEventListener('authchange', (e) => setGate(e.detail.user, e.detail.isAdmin));

function renderTable() {
  const videos = readVideos();
  const rows = Object.values(videos);
  tableBody.innerHTML = rows.map(v => `
    <tr>
      <td>${v.title || ''}</td>
      <td>${v.tag || ''}</td>
      <td class="admin-actions">
        <button class="btn btn-outline" data-edit="${v.id}" type="button">تعديل</button>
        <button class="btn btn-danger" data-del="${v.id}" type="button">حذف</button>
      </td>
    </tr>`).join('') || `<tr><td colspan="3">لسه مفيش فيديوهات مضافة من هنا.</td></tr>`;

  tableBody.querySelectorAll('[data-edit]').forEach(btn => {
    btn.addEventListener('click', () => {
      const v = readVideos()[btn.dataset.edit];
      if (v) fillForm(v);
    });
  });
  tableBody.querySelectorAll('[data-del]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (!confirm('متأكد إنك عايز تحذف الفيديو ده؟')) return;
      const videos = readVideos();
      delete videos[btn.dataset.del];
      writeVideos(videos);
      renderTable();
    });
  });
}

function fillForm(v) {
  form.id.value = v.id;
  form.id.disabled = true;
  form.title.value = v.title || '';
  form.desc.value = v.desc || '';
  form.duration.value = v.duration || '';
  form.views.value = v.views || '';
  form.tag.value = v.tag || '';
  form.video.value = v.video || '';
  form.image.value = v.image || '';
  formTitle.textContent = 'تعديل فيديو: ' + v.title;
  cancelEditBtn.style.display = 'inline-flex';
}

function resetForm() {
  form.reset();
  form.id.disabled = false;
  formTitle.textContent = 'إضافة فيديو جديد';
  cancelEditBtn.style.display = 'none';
}
cancelEditBtn.addEventListener('click', resetForm);

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const id = form.id.value.trim();
  if (!id) { alert('لازم تحط id فريد للفيديو (حروف/أرقام إنجليزي بدون مسافات)'); return; }
  const data = {
    id,
    title: form.title.value.trim(),
    desc: form.desc.value.trim(),
    duration: form.duration.value.trim(),
    views: form.views.value.trim(),
    tag: form.tag.value.trim(),
    video: form.video.value.trim(),
    image: form.image.value.trim()
  };
  const videos = readVideos();
  videos[id] = data;
  writeVideos(videos);
  resetForm();
  renderTable();
  alert('اتحفظ! (الفيديو ده هيظهر بس على المتصفح ده — لو عايزه يظهر لكل الزوار لازم تضيفه في data.js بدل كده)');
});
