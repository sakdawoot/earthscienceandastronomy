/* ==================== ตัวช่วยโหลดไลบรารีเฉพาะตอนใช้งาน (Lazy Loader) ==================== */
const _EXT_SCRIPT_PROMISES = {};
function loadExternalScriptOnce(src) {
  if (_EXT_SCRIPT_PROMISES[src]) return _EXT_SCRIPT_PROMISES[src];
  _EXT_SCRIPT_PROMISES[src] = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      delete _EXT_SCRIPT_PROMISES[src];
      reject(new Error('โหลดไลบรารีไม่สำเร็จ: ' + src));
    };
    document.head.appendChild(s);
  });
  return _EXT_SCRIPT_PROMISES[src];
}

async function ensureXlsxLoaded() {
  if (typeof window.XLSX !== 'undefined') return window.XLSX;
  await loadExternalScriptOnce('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
  return window.XLSX;
}

async function ensureDocxLoaded() {
  if (typeof window.docx !== 'undefined') return window.docx;
  await loadExternalScriptOnce('https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js');
  return window.docx;
}

/* ==================== ตัวช่วยหน่วงการเรนเดอร์ตอนพิมพ์ (Debounce) ==================== */
function debounce(fn, wait = 220) {
  let timer = null;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), wait);
  };
}

function applyAdminLogos(url) {
  const src = url || DEFAULT_SCHOOL_LOGO;
  const loginImg = document.getElementById('adminLoginLogo');
  const sideImg = document.getElementById('appLogo');
  if (loginImg) { loginImg.src = src; loginImg.style.display = 'inline-block'; }
  if (sideImg) { sideImg.src = src; sideImg.style.display = 'block'; }
  const orb = document.getElementById('adminLoginOrb');
  const defIcon = document.getElementById('defaultBrandIcon');
  if (orb) orb.style.display = 'none';
  if (defIcon) defIcon.style.display = 'none';
}
applyAdminLogos(DEFAULT_SCHOOL_LOGO);

let CURRICULUM = [];
let QUESTIONS = [];
let EXAM_CART = [];
let LAST_MATH_INPUT_ID = 'fQText';
let SETTINGS = {};
let SETTINGS_APPLIED = false;

/* ==================== ตัวช่วยปรับรูปแบบประเภทวิชาและระดับชั้น ==================== */
function normCourse(v) {
  const s = String(v || '').trim();
  if (s.includes('พื้นฐาน')) return 'พื้นฐาน';
  if (s.includes('เพิ่มเติม')) return 'เพิ่มเติม';
  return s;
}

function normGrade(v) {
  let s = String(v || '').trim().split('/')[0].replace(/\s+/g, '');
  if (/^(ม\.?4-6|ม\.?4-ม\.?6|4-6)$/i.test(s)) return 'ม.4-6';
  s = s.replace(/^ม\.?/, 'ม.');
  if (/^\d+$/.test(s)) s = 'ม.' + s;
  return s;
}

function gradeMatches(itemGrade, selectedGrade) {
  if (!selectedGrade) return true;
  if (!itemGrade) return true;
  if (itemGrade === selectedGrade) return true;
  if (itemGrade === 'ม.4-6' && ['ม.4', 'ม.5', 'ม.6'].includes(selectedGrade)) return true;
  if (selectedGrade === 'ม.4-6' && ['ม.4', 'ม.5', 'ม.6'].includes(itemGrade)) return true;
  return false;
}

/* ==================== การควบคุม Navigation & Sidebar ==================== */
function toggleMobileSidebar(show) {
  document.getElementById('appSidebar').classList.toggle('open', show);
  document.getElementById('sidebarBackdrop').classList.toggle('show', show);
}

function handleTabActivated(target) {
  if (!target) return;
  try {
    if (target === '#tab-dashboard') {
      if (typeof loadDashboardAlerts === 'function') loadDashboardAlerts();
      if (typeof startDashboardAlertAutoRefresh === 'function') startDashboardAlertAutoRefresh();
    } else {
      if (typeof stopDashboardAlertAutoRefresh === 'function') stopDashboardAlertAutoRefresh();
    }
    if (target === '#tab-students') {
      if (typeof stLoadStudents === 'function') stLoadStudents();
      if (typeof startStudentOnlineAutoRefresh === 'function') startStudentOnlineAutoRefresh();
      if (typeof startStudentOnlineRealtime === 'function') startStudentOnlineRealtime();
    } else {
      if (typeof stopStudentOnlineAutoRefresh === 'function') stopStudentOnlineAutoRefresh();
      if (typeof stopStudentOnlineRealtime === 'function') stopStudentOnlineRealtime();
    }
    if (target === '#tab-online' && typeof oeLoad === 'function') oeLoad();
    if (target === '#tab-results' && typeof resInitTab === 'function') resInitTab();
    if (target === '#tab-analysis' && typeof anaInitTab === 'function') anaInitTab();
  } catch (err) {
    console.error('เกิดข้อผิดพลาดระหว่างเปิดแท็บ ' + target + ':', err);
  }
}

function onNavSelect(btn) {
  if (!btn) return;
  const targetSel = btn.getAttribute('data-bs-target');

  if (btn.dataset && btn.dataset.title) {
    const titleEl = document.getElementById('topbarPageTitle');
    if (titleEl) titleEl.textContent = btn.dataset.title;
  }

  if (typeof toggleMobileSidebar === 'function') toggleMobileSidebar(false);
  if (!targetSel) return;

  const targetPane = document.querySelector(targetSel);
  if (!targetPane) {
    console.error('ไม่พบแท็บปลายทาง:', targetSel);
    return;
  }

  const alreadyShown =
    btn.classList.contains('active') &&
    targetPane.classList.contains('active') &&
    targetPane.classList.contains('show');
  if (alreadyShown) return;

  // สลับปุ่มที่เลือกใน Sidebar
  document.querySelectorAll('#mainTab [data-bs-target]').forEach((el) => {
    const isTarget = el === btn;
    el.classList.toggle('active', isTarget);
    el.setAttribute('aria-selected', isTarget ? 'true' : 'false');
  });

  // สลับหน้าเนื้อหาทันที (คงคลาส show ไว้เพื่อให้ระบบ auto-refresh ทำงานปกติ)
  document.querySelectorAll('.tab-content > .tab-pane').forEach((pane) => {
    const isTarget = pane === targetPane;
    pane.classList.toggle('active', isTarget);
    pane.classList.toggle('show', isTarget);
  });

  window.scrollTo({ top: 0, behavior: 'auto' });
  handleTabActivated(targetSel);
}

function switchToTab(targetSelector) {
  const btn = document.querySelector(`#mainTab [data-bs-target="${targetSelector}"]`);
  if (btn) onNavSelect(btn);
}

// ถอด data-bs-toggle="pill" อัตโนมัติ กัน Bootstrap ดักคลิกซ้อน แม้ใน HTML ยังลบไม่ครบ
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('#mainTab [data-bs-toggle="pill"]').forEach((el) => {
    el.removeAttribute('data-bs-toggle');
  });
});

function syncCartBadges() {
  document.getElementById('cartCount').textContent = EXAM_CART.length;
  const topBadge = document.getElementById('topCartBadge');
  if (topBadge) topBadge.textContent = EXAM_CART.length;
}

function copyStudentUrl() {
  const inp = document.getElementById('oeAppUrl');
  if (!inp.value.trim()) return alert('ยังไม่มีลิงก์สำหรับคัดลอก');
  navigator.clipboard.writeText(inp.value.trim());
  alert('คัดลอกลิงก์หน้าสอบนักเรียนเรียบร้อยแล้ว');
}

/* ==================== ระบบยืนยันตัวตนครู (Supabase Auth) ==================== */
window.addEventListener('DOMContentLoaded', async () => {
  try {
    const { data: st } = await sb.from('app_settings').select('school_name, logo_url').eq('id', 1).single();
    if (st) {
      if (st.school_name) {
        document.getElementById('adminLoginSubtitle').textContent = `รายวิชาโลก ดาราศาสตร์ และอวกาศ · ${st.school_name} (สำหรับครูผู้สอน)`;
        const sbName = document.getElementById('sidebarSchoolName');
        if (sbName) sbName.textContent = st.school_name;
      }
      if (st.logo_url) {
        applyAdminLogos(st.logo_url);
      }
    }
  } catch (_) { }

  const { data: { session } } = await sb.auth.getSession();
  toggleAuthUI(session);
  sb.auth.onAuthStateChange((_event, session) => toggleAuthUI(session));
});

let LAST_AUTH_USER_ID = '';

function safeRemoveSupabaseChannel(ch) {
  if (!ch) return;
  const attempt = (triesLeft) => {
    try {
      if (ch.state === 'joining' && triesLeft > 0) {
        setTimeout(() => attempt(triesLeft - 1), 250);
        return;
      }
      sb.removeChannel(ch);
    } catch (_) { }
  };
  attempt(8);
}

function toggleAuthUI(session) {
  const loginEl = document.getElementById('adminLoginScreen');
  const appEl = document.getElementById('adminMainApp');
  if (session) {
    loginEl.classList.add('hidden');
    appEl.classList.remove('hidden');
    document.getElementById('admUserEmail').textContent = session.user.email;
    if (LAST_AUTH_USER_ID !== session.user.id) {
      LAST_AUTH_USER_ID = session.user.id;
      loadData();
      initTeacherSecurityRealtime(session);
    }
  } else {
    LAST_AUTH_USER_ID = '';
    stopTeacherSecurityRealtime();
    stopStudentOnlineAutoRefresh();
    stopStudentOnlineRealtime();
    loginEl.classList.remove('hidden');
    appEl.classList.add('hidden');
  }
}

let ADMIN_SEC_REALTIME_CHANNEL = null;

function showTeacherSecurityToast(ev) {
  const isCritical = ev.event_code === 'LOGGING_FAILURE_ALERT'
    || Boolean(ev.evidence?.server_meta?.clock_tamper_suspected);

  let container = document.getElementById('teacherSecurityAlertContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'teacherSecurityAlertContainer';
    container.style.cssText = 'position:fixed;bottom:18px;right:18px;z-index:9999;max-width:400px;display:flex;flex-direction:column;gap:8px;';
    document.body.appendChild(container);
  }

  const studentName = ev.evidence?.server_meta?.student_name || ev.student_id;
  const reasonText = ev.evidence?.reason_label || ev.event_code;
  const timeText = new Date(ev.server_received_at || ev.event_time).toLocaleTimeString('th-TH');

  const card = document.createElement('div');
  card.className = `alert ${isCritical ? 'alert-danger border-danger' : 'alert-warning border-warning'} shadow-lg rounded-3 mb-0 p-3 small`;
  card.innerHTML = `
  <div class="d-flex justify-content-between align-items-start gap-2">
    <div class="fw-bold ${isCritical ? 'text-danger' : 'text-dark'}">
      <i class="bi ${isCritical ? 'bi-exclamation-octagon-fill' : 'bi-shield-exclamation'} me-1"></i>
      ${isCritical ? 'แจ้งเตือนระบบบันทึกหลักฐาน!' : 'ตรวจพบพฤติกรรมเฝ้าระวัง'}
    </div>
    <button type="button" class="btn-close btn-sm" onclick="this.closest('.alert').remove()"></button>
  </div>
  <div class="mt-1"><strong>${oeEsc(studentName)}</strong> (${oeEsc(ev.student_id)})</div>
  <div class="text-muted">${oeEsc(reasonText)}</div>
  <div class="mt-1 text-secondary" style="font-size:11px;">
    รหัส: <code>${oeEsc(ev.event_code)}</code> · จอ ${ev.screen_width || '?'}x${ev.screen_height || '?'} · เวลาเซิร์ฟเวอร์ ${oeEsc(timeText)}
  </div>
`;
  container.prepend(card);
  setTimeout(() => { if (card.parentNode) card.remove(); }, isCritical ? 25000 : 12000);
}

function stopTeacherSecurityRealtime() {
  if (ADMIN_SEC_REALTIME_CHANNEL) {
    const ch = ADMIN_SEC_REALTIME_CHANNEL;
    ADMIN_SEC_REALTIME_CHANNEL = null;
    safeRemoveSupabaseChannel(ch);
  }
}

function initTeacherSecurityRealtime(session) {
  stopTeacherSecurityRealtime();
  if (!session || typeof sb.channel !== 'function') return;

  const ch = sb
    .channel('admin-exam-security-events')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'exam_security_events' },
      (payload) => {
        if (payload && payload.new) {
          showTeacherSecurityToast(payload.new);
        }
      }
    )
    .subscribe();
  ADMIN_SEC_REALTIME_CHANNEL = ch;
}

async function adminLogin(e) {
  e.preventDefault();
  const btn = document.getElementById('btnAdmLogin');
  const msg = document.getElementById('admLoginMsg');
  btn.disabled = true; msg.textContent = '';
  const email = document.getElementById('admEmail').value.trim();
  const password = document.getElementById('admPass').value;
  const { error } = await sb.auth.signInWithPassword({ email, password });
  btn.disabled = false;
  if (error) msg.textContent = 'เข้าสู่ระบบไม่สำเร็จ: ' + error.message;
}

async function adminLogout() {
  LAST_AUTH_USER_ID = '';
  if (typeof stopDashboardAlertAutoRefresh === 'function') stopDashboardAlertAutoRefresh();
  stopTeacherSecurityRealtime();
  stopStudentOnlineAutoRefresh();
  stopStudentOnlineRealtime();
  await sb.auth.signOut();
}

document.addEventListener('focusin', function (e) {
  const mathFields = ['fQText', 'fScnText', 'fCA', 'fCB', 'fCC', 'fCD', 'fCE', 'fAnswer', 'fSolution'];
  if (e.target && mathFields.includes(e.target.id)) LAST_MATH_INPUT_ID = e.target.id;
});

/* ==================== โหลดข้อมูลหลักจาก Supabase ==================== */
async function loadData() {
  const alertBox = document.getElementById('loadingAlert');
  alertBox.className = 'alert alert-info border-0 shadow-sm rounded-3 py-2 px-3 d-flex align-items-center';
  alertBox.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> กำลังโหลดข้อมูลจาก Supabase...';

  try {
    const [cRes, qRes, sRes] = await Promise.all([
      sb.from('curriculum').select('*'),
      sb.from('questions').select('*').neq('status', 'Deleted').order('created_at', { ascending: false }),
      sb.from('app_settings').select('*').eq('id', 1).single()
    ]);

    if (cRes.error) throw cRes.error;
    if (qRes.error) throw qRes.error;

    CURRICULUM = (cRes.data || []).map((r, idx) => ({
      courseType: normCourse(r.course_type ?? r.courseType),
      grade: normGrade(r.grade_level ?? r.grade),
      group: String(r.standard_group ?? r.standardGroup ?? '').trim(),
      code: String(r.code ?? r.standard_code ?? '').trim(),
      desc: String(r.description ?? r.indicator_text ?? r.desc ?? '').trim(),
      sortOrder: r.sort_order != null && r.sort_order !== '' ? Number(r.sort_order) : idx
    })).filter(c => c.code || c.desc)
      .sort((a, b) => (a.sortOrder - b.sortOrder) || a.code.localeCompare(b.code, 'th', { numeric: true }));

    const currDescMap = new Map(CURRICULUM.map(c => [c.courseType + '||' + c.code, c.desc]));

    QUESTIONS = (qRes.data || []).map(r => {
      const cType = normCourse(r.course_type);
      const code = String(r.standard_code || '').trim();
      const indText = String(r.indicator_text || '').trim() || currDescMap.get(cType + '||' + code) || '';
      return {
        id: r.question_id,
        courseType: cType,
        grade: normGrade(r.grade_level),
        code,
        indicatorText: indText,
        bloom: r.bloom_level,
        qType: r.question_type,
        difficulty: r.difficulty_level,
        qText: r.question_text,
        qImg: r.question_img || '',
        cA: r.choice_a || '', cAImg: r.choice_a_img || '',
        cB: r.choice_b || '', cBImg: r.choice_b_img || '',
        cC: r.choice_c || '', cCImg: r.choice_c_img || '',
        cD: r.choice_d || '', cDImg: r.choice_d_img || '',
        cE: r.choice_e || '', cEImg: r.choice_e_img || '',
        answer: r.correct_answer,
        solution: r.solution_text || '',
        questionData: (r.question_data && typeof r.question_data === 'object') ? r.question_data : {},
        pVal: r.p_value != null ? String(r.p_value) : '',
        rVal: r.r_value != null ? String(r.r_value) : '',
        status: r.status
      };
    });

    const st = sRes.data || {};
    SETTINGS = {
      schoolName: st.school_name || '',
      logoUrl: st.logo_url || '',
      logoHeight: st.logo_height || 22,
      logoPos: st.logo_pos || 'left',
      showLogo: st.show_logo !== false,
      studentAppUrl: st.student_app_url || ''
    };

    applySettingsOnce();
    const logoEl = document.getElementById('appLogo');
    const defIcon = document.getElementById('defaultBrandIcon');
    if (logoEl && SETTINGS.logoUrl) {
      logoEl.src = SETTINGS.logoUrl;
      logoEl.style.display = 'block';
      if (defIcon) defIcon.style.display = 'none';
    }

    alertBox.classList.add('d-none');
    populateFormIndicators();
    updateFilterIndicators();
    renderDashboard();
    renderBank();
    renderTrash();
    renderExamSet();
    loadDashboardAlerts();
    startDashboardAlertAutoRefresh();
  } catch (err) {
    alertBox.className = 'alert alert-danger border-0 shadow-sm rounded-3 py-2 px-3';
    alertBox.innerHTML = '<strong>เกิดข้อผิดพลาด:</strong> ' + (err.message || err);
  }
}


/* ==================== อัปโหลดรูปภาพตรงไปยัง Supabase Storage ==================== */
async function uploadImageToSupabase(file, folder) {
  const ext = (file.name.split('.').pop() || 'png').toLowerCase();
  const path = `${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await sb.storage.from(SUPABASE_CONFIG.BUCKET).upload(path, file, {
    cacheControl: '3600', upsert: false
  });
  if (error) throw error;
  const { data } = sb.storage.from(SUPABASE_CONFIG.BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

async function handleFileSelect(event, targetInputId) {
  const file = event.target.files[0];
  if (!file) return;
  const input = document.getElementById(targetInputId);
  const oldVal = input.value;
  input.value = 'กำลังอัปโหลดรูปขึ้น Supabase Storage...';
  try {
    const url = await uploadImageToSupabase(file, 'questions');
    input.value = url;
    renderLivePreview();
  } catch (err) {
    alert('อัปโหลดรูปภาพไม่สำเร็จ: ' + err.message);
    input.value = oldVal;
  }
}

function typesetMath(elements) {
  if (window.MathJax && MathJax.typesetPromise) {
    if (elements && MathJax.typesetClear) MathJax.typesetClear(elements);
    MathJax.typesetPromise(elements || undefined);
  }
}

function formatMathText(str) {
  if (!str) return '';
  const mathRegex = /(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\$[^\$]+\$|\\\([\s\S]*?\\\))/g;
  return String(str).split(mathRegex).map((part, idx) => {
    const escaped = part.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return idx % 2 === 1 ? escaped : escaped.replace(/\n/g, '<br>');
  }).join('');
}

