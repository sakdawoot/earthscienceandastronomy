/* ==================== 6. แท็บจัดการนักเรียน (Student Management) ==================== */
let ALL_STUDENTS = [];
let ST_BULK_PARSED = [];
let ST_ONLINE_MAP = new Map();
let ST_LAST_SEEN_TRACKER = new Map();
let ST_ONLINE_HAS_LOADED = false;
let ST_ONLINE_POLL_TIMER = null;
let ST_ONLINE_REALTIME_CHANNEL = null;
let ST_ONLINE_REALTIME_STATUS = '';
let ST_ONLINE_IS_LOADING = false;
let ST_ONLINE_LAST_ERROR = '';
const ST_ONLINE_TTL_SEC = 30; // ตรงกับ SESSION_LOCK_TTL_SEC ใน student.html

function isStudentsTabVisible() {
  const pane = document.getElementById('tab-students');
  return Boolean(pane && pane.classList.contains('active') && pane.classList.contains('show') && !document.hidden);
}

function startStudentOnlineAutoRefresh() {
  if (ST_ONLINE_POLL_TIMER) clearInterval(ST_ONLINE_POLL_TIMER);
  ST_ONLINE_POLL_TIMER = setInterval(() => {
    if (isStudentsTabVisible()) {
      stRefreshOnlineStatus(true);
    }
  }, 5000);
}

function stopStudentOnlineAutoRefresh() {
  if (ST_ONLINE_POLL_TIMER) {
    clearInterval(ST_ONLINE_POLL_TIMER);
    ST_ONLINE_POLL_TIMER = null;
  }
}

function stopStudentOnlineRealtime() {
  if (ST_ONLINE_REALTIME_CHANNEL) {
    const ch = ST_ONLINE_REALTIME_CHANNEL;
    ST_ONLINE_REALTIME_CHANNEL = null;
    ST_ONLINE_REALTIME_STATUS = '';
    safeRemoveSupabaseChannel(ch);
  }
}

function stRecordLastSeenTracker(row, isInitialSnapshot, nowMs = Date.now()) {
  if (!row || row.student_id == null) return;
  const id = String(row.student_id);
  const raw = row.last_seen_at ? String(row.last_seen_at) : '';
  const newMs = raw ? new Date(raw).getTime() : 0;
  const prev = ST_LAST_SEEN_TRACKER.get(id);

  if (!prev) {
    ST_LAST_SEEN_TRACKER.set(id, {
      lastSeenRaw: raw,
      lastSeenMs: Number.isFinite(newMs) ? newMs : 0,
      observedAtMs: isInitialSnapshot ? 0 : nowMs
    });
    return;
  }

  const prevMs = prev.lastSeenMs || 0;
  const isNewer = raw && raw !== prev.lastSeenRaw && (!prevMs || (Number.isFinite(newMs) && newMs >= prevMs));
  if (isNewer) {
    ST_LAST_SEEN_TRACKER.set(id, {
      lastSeenRaw: raw,
      lastSeenMs: Number.isFinite(newMs) ? newMs : prevMs,
      observedAtMs: nowMs
    });
  }
}

function startStudentOnlineRealtime() {
  if (ST_ONLINE_REALTIME_CHANNEL || typeof sb.channel !== 'function') return;
  try {
    const ch = sb
      .channel('admin-student-online-sessions')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'student_active_sessions' },
        payload => {
          if (!payload) return;
          const nowMs = Date.now();
          if (payload.eventType === 'DELETE') {
            const oldId = payload.old && payload.old.student_id != null ? String(payload.old.student_id) : '';
            if (oldId) {
              ST_ONLINE_MAP.delete(oldId);
              ST_LAST_SEEN_TRACKER.delete(oldId);
            }
          } else if (payload.new && payload.new.student_id != null) {
            const id = String(payload.new.student_id);
            ST_ONLINE_MAP.set(id, payload.new);
            stRecordLastSeenTracker(payload.new, false, nowMs);
            ST_ONLINE_LAST_ERROR = '';
          }
          stUpdateOnlineStatsAndStamp();
          if (isStudentsTabVisible() && ALL_STUDENTS.length) {
            stRenderTable();
          }
        }
      )
      .subscribe(status => {
        if (ST_ONLINE_REALTIME_CHANNEL === ch) {
          ST_ONLINE_REALTIME_STATUS = status || '';
          if (isStudentsTabVisible()) stUpdateOnlineStatsAndStamp();
        }
      });
    ST_ONLINE_REALTIME_CHANNEL = ch;
  } catch (_) {
    ST_ONLINE_REALTIME_CHANNEL = null;
    ST_ONLINE_REALTIME_STATUS = '';
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && isStudentsTabVisible()) {
    startStudentOnlineRealtime();
    stRefreshOnlineStatus(true);
  }
});

function stGetServerClockOffsetMs(nowMs = Date.now()) {
  let maxFutureMs = 0;
  ST_ONLINE_MAP.forEach(sess => {
    if (!sess || !sess.last_seen_at) return;
    const ms = new Date(sess.last_seen_at).getTime();
    if (Number.isFinite(ms) && ms > nowMs) {
      const diff = ms - nowMs;
      if (diff <= 24 * 60 * 60 * 1000 && diff > maxFutureMs) {
        maxFutureMs = diff;
      }
    }
  });
  return maxFutureMs;
}

function stGetOnlineState(studentId, nowMs = Date.now(), serverOffsetMs = 0) {
  const id = String(studentId);
  const sess = ST_ONLINE_MAP.get(id);
  if (!sess) return { isOnline: false, hasRow: false, sess: null, ageSec: null };

  const lastMs = sess.last_seen_at ? new Date(sess.last_seen_at).getTime() : 0;
  const serverNowMs = nowMs + serverOffsetMs;
  const serverAgeSec = lastMs && Number.isFinite(lastMs)
    ? Math.max(0, Math.floor((serverNowMs - lastMs) / 1000))
    : 99999;

  const tracker = ST_LAST_SEEN_TRACKER.get(id);
  const hasFreshObserved = Boolean(tracker && tracker.observedAtMs > 0);
  const observedAgeSec = hasFreshObserved
    ? Math.max(0, Math.floor((nowMs - tracker.observedAtMs) / 1000))
    : 99999;

  const isOnline = (serverAgeSec <= ST_ONLINE_TTL_SEC) || (observedAgeSec <= ST_ONLINE_TTL_SEC);
  const displayAgeSec = serverAgeSec <= ST_ONLINE_TTL_SEC
    ? serverAgeSec
    : (hasFreshObserved ? Math.min(serverAgeSec, observedAgeSec) : serverAgeSec);

  return {
    isOnline,
    hasRow: true,
    sess,
    ageSec: displayAgeSec
  };
}

function stFormatRelativeAge(ageSec) {
  if (ageSec == null || !Number.isFinite(ageSec)) return '-';
  if (ageSec < 5) return 'เมื่อสักครู่';
  if (ageSec < 60) return `${ageSec} วิที่แล้ว`;
  const mins = Math.floor(ageSec / 60);
  if (mins < 60) return `${mins} นาทีที่แล้ว`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} ชม.ที่แล้ว`;
  return `${Math.floor(hrs / 24)} วันที่แล้ว`;
}

function stUpdateOnlineStatsAndStamp() {
  const nowMs = Date.now();
  const serverOffsetMs = stGetServerClockOffsetMs(nowMs);
  const onlineCount = ALL_STUDENTS.filter(s => stGetOnlineState(s.student_id, nowMs, serverOffsetMs).isOnline).length;
  const onlineEl = document.getElementById('stStatOnline');
  if (onlineEl) onlineEl.textContent = onlineCount;

  const syncEl = document.getElementById('stOnlineSyncTime');
  if (!syncEl) return;
  if (ST_ONLINE_LAST_ERROR === 'MISSING_TABLE') {
    syncEl.innerHTML = `<span class="text-danger">· ยังไม่พบตาราง student_active_sessions ใน Supabase</span>`;
    return;
  }
  if (ST_ONLINE_LAST_ERROR) {
    syncEl.innerHTML = `<span class="text-danger">· ดึงสถานะออนไลน์ไม่ได้</span>`;
    return;
  }
  const modeText = ST_ONLINE_REALTIME_STATUS === 'SUBSCRIBED'
    ? 'เรียลไทม์ + ซิงก์ทุก 5 วิ'
    : 'อัปเดตทุก 5 วิ';
  const nowStr = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  syncEl.textContent = `· ${modeText} (ล่าสุด ${nowStr})`;
}

async function stRefreshOnlineStatus(shouldRender = true) {
  if (ST_ONLINE_IS_LOADING) return;
  ST_ONLINE_IS_LOADING = true;
  try {
    const { data, error } = await sb
      .from('student_active_sessions')
      .select('student_id, device_info, created_at, last_seen_at');
    if (error) throw error;

    const nextMap = new Map();
    const nowMs = Date.now();
    const isInitial = !ST_ONLINE_HAS_LOADED;
    (data || []).forEach(row => {
      if (row && row.student_id != null) {
        const id = String(row.student_id);
        nextMap.set(id, row);
        stRecordLastSeenTracker(row, isInitial, nowMs);
      }
    });
    Array.from(ST_LAST_SEEN_TRACKER.keys()).forEach(id => {
      if (!nextMap.has(id)) ST_LAST_SEEN_TRACKER.delete(id);
    });
    ST_ONLINE_MAP = nextMap;
    ST_ONLINE_HAS_LOADED = true;
    ST_ONLINE_LAST_ERROR = '';
  } catch (err) {
    const msg = String(err.message || '');
    if (msg.includes('42P01') || msg.includes('does not exist') || msg.includes('Could not find the table')) {
      ST_ONLINE_LAST_ERROR = 'MISSING_TABLE';
    } else {
      ST_ONLINE_LAST_ERROR = msg || 'error';
    }
  } finally {
    ST_ONLINE_IS_LOADING = false;
    stUpdateOnlineStatsAndStamp();
    if (shouldRender && ALL_STUDENTS.length) {
      stRenderTable();
    }
  }
}

async function stLoadStudents() {
  const tbody = document.getElementById('stTableBody');
  try {
    const { data, error } = await sb.from('students').select('*').order('grade_level').order('room');
    if (error) throw error;
    ALL_STUDENTS = (data || []).sort((a, b) =>
      String(a.grade_level || '').localeCompare(String(b.grade_level || '')) ||
      String(a.room || '').localeCompare(String(b.room || ''), undefined, { numeric: true }) ||
      ((Number(a.class_no) || 999) - (Number(b.class_no) || 999))
    );

    document.getElementById('stStatTotal').textContent = ALL_STUDENTS.length;
    document.getElementById('stStatActive').textContent = ALL_STUDENTS.filter(s => s.status !== 'Suspended').length;
    document.getElementById('stStatSuspended').textContent = ALL_STUDENTS.filter(s => s.status === 'Suspended').length;

    const gSel = document.getElementById('stFilterGrade');
    const curG = gSel.value;
    const grades = [...new Set(ALL_STUDENTS.map(s => s.grade_level).filter(Boolean))];
    gSel.innerHTML = '<option value="">ทุกระดับชั้น</option>' + grades.map(g => `<option ${g === curG ? 'selected' : ''}>${oeEsc(g)}</option>`).join('');
    stUpdateRoomFilter();
    await stRefreshOnlineStatus(false);
    stRenderTable();
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-danger text-center py-3">โหลดข้อมูลไม่สำเร็จ: ${oeEsc(err.message)}</td></tr>`;
  }
}

function stUpdateRoomFilter() {
  const g = document.getElementById('stFilterGrade').value;
  const rSel = document.getElementById('stFilterRoom');
  const curR = rSel.value;
  const rooms = [...new Set(ALL_STUDENTS.filter(s => !g || s.grade_level === g).map(s => s.room).filter(Boolean))]
    .sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
  rSel.innerHTML = '<option value="">ทุกห้องเรียน</option>' + rooms.map(r => `<option ${r === curR ? 'selected' : ''}>${oeEsc(r)}</option>`).join('');
}

function stRenderTable() {
  const g = document.getElementById('stFilterGrade').value;
  const r = document.getElementById('stFilterRoom').value;
  const stFilter = document.getElementById('stFilterStatus').value;
  const kw = document.getElementById('stSearchInput').value.trim().toLowerCase();
  const nowMs = Date.now();
  const serverOffsetMs = stGetServerClockOffsetMs(nowMs);

  const filtered = ALL_STUDENTS.filter(s => {
    const onlineState = stGetOnlineState(s.student_id, nowMs, serverOffsetMs);
    const matchStatus = !stFilter
      || (stFilter === 'Suspended' && s.status === 'Suspended')
      || (stFilter === 'Active' && s.status !== 'Suspended')
      || (stFilter === 'Online' && onlineState.isOnline)
      || (stFilter === 'Offline' && !onlineState.isOnline);
    return (!g || s.grade_level === g)
      && (!r || String(s.room) === String(r))
      && matchStatus
      && (!kw || String(s.student_id).toLowerCase().includes(kw) || String(s.full_name || '').toLowerCase().includes(kw));
  });

  const tbody = document.getElementById('stTableBody');
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted py-4">ไม่พบรายชื่อนักเรียนที่ตรงตามเงื่อนไข</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map(s => {
    const isSuspended = s.status === 'Suspended';
    const stOnline = stGetOnlineState(s.student_id, nowMs, serverOffsetMs);
    const devText = stOnline.sess && stOnline.sess.device_info ? String(stOnline.sess.device_info) : '';
    const isMobDev = /Mobile|Tablet|iPad|iPhone|Android|Touch/i.test(devText);
    const widthMatch = devText.match(/(\d{3,4})\s*x\s*(\d{3,4})/i);
    const devWidth = widthMatch ? Number(widthMatch[1]) : 0;
    const isTabletDev = /iPad|Tablet/i.test(devText) || (isMobDev && devWidth >= 600);
    const devIcon = isTabletDev ? 'bi-tablet' : (isMobDev ? 'bi-phone' : 'bi-laptop');

    const loginAtText = (stOnline.sess && stOnline.sess.created_at)
      ? new Date(stOnline.sess.created_at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
      : '';
    const lastAtText = (stOnline.sess && stOnline.sess.last_seen_at)
      ? new Date(stOnline.sess.last_seen_at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      : '';
    const tooltipParts = [];
    if (devText) tooltipParts.push(`อุปกรณ์: ${devText}`);
    if (loginAtText) tooltipParts.push(`เข้าใช้เมื่อ: ${loginAtText}`);
    if (lastAtText) tooltipParts.push(`สัญญาณล่าสุด: ${lastAtText}`);
    const tooltip = tooltipParts.join(' | ');

    let onlineCellHtml = '<span class="badge bg-light text-secondary border fw-normal">ออฟไลน์</span>';
    if (ST_ONLINE_LAST_ERROR) {
      onlineCellHtml = '<span class="text-muted small">-</span>';
    } else if (stOnline.isOnline) {
      onlineCellHtml = `<div style="max-width:260px;" title="${oeEsc(tooltip)}">
      <div class="d-flex align-items-center gap-1 mb-1">
        <span class="online-pulse"></span>
        <span class="badge bg-success bg-opacity-10 text-success border border-success border-opacity-25">ออนไลน์</span>
        <span class="text-muted" style="font-size:11px;">${oeEsc(stFormatRelativeAge(stOnline.ageSec))}</span>
      </div>
      ${devText ? `<div class="small text-dark text-truncate"><i class="bi ${devIcon} text-primary me-1"></i>${oeEsc(devText)}</div>` : ''}
    </div>`;
    } else if (stOnline.hasRow) {
      onlineCellHtml = `<div style="max-width:260px;" title="${oeEsc(tooltip)}">
      <span class="badge bg-light text-secondary border fw-normal">ออฟไลน์</span>
      <div class="text-muted text-truncate mt-1" style="font-size:11px;">
        ล่าสุด ${oeEsc(stFormatRelativeAge(stOnline.ageSec))}${devText ? ` · ${oeEsc(devText)}` : ''}
      </div>
    </div>`;
    }

    const unlockBtnClass = stOnline.isOnline
      ? 'btn btn-sm btn-info text-white'
      : (stOnline.hasRow ? 'btn btn-sm btn-outline-info' : 'btn btn-sm btn-light border text-muted');
    const unlockTitle = stOnline.isOnline
      ? 'กำลังออนไลน์ — กดเพื่อปลดล็อกและเตะออกจากเครื่องเดิม'
      : (stOnline.hasRow ? 'ล้างประวัติเซสชันที่ค้างอยู่' : 'ปลดล็อกเครื่องที่ล็อกอินค้างอยู่');

    return `<tr class="${isSuspended ? 'table-light text-muted' : ''}">
    <td><span class="badge bg-light text-dark border">${oeEsc(s.grade_level)}/${oeEsc(s.room)}</span></td>
    <td class="text-center">${oeEsc(s.class_no || '-')}</td>
    <td class="fw-semibold">${oeEsc(s.student_id)}</td>
    <td>${oeEsc(s.full_name)}</td>
    <td class="small text-muted">${oeEsc(s.password || '(ใช้รหัส นร.)')}</td>
    <td class="text-center">
      ${isSuspended
        ? '<span class="badge bg-danger bg-opacity-10 text-danger border border-danger border-opacity-25">ระงับสิทธิ์</span>'
        : '<span class="badge bg-success bg-opacity-10 text-success border border-success border-opacity-25">ปกติ</span>'}
    </td>
    <td>${onlineCellHtml}</td>
    <td class="text-end text-nowrap">
      <button class="${unlockBtnClass}" data-stid="${oeEsc(s.student_id)}" onclick="stUnlockDevice(this.dataset.stid)" title="${unlockTitle}"><i class="bi bi-phone-flip"></i></button>
      <button class="btn btn-sm btn-light border" onclick="stOpenModal('${oeEsc(s.student_id)}')" title="แก้ไขข้อมูล"><i class="bi bi-pencil"></i></button>
      <button class="btn btn-sm btn-light border text-${isSuspended ? 'success' : 'warning'}" onclick="stToggleSuspend('${oeEsc(s.student_id)}', ${isSuspended})" title="${isSuspended ? 'ปลดล็อกสิทธิ์สอบ' : 'ระงับสิทธิ์สอบ'}">
        <i class="bi ${isSuspended ? 'bi-unlock' : 'bi-lock'}"></i>
      </button>
      <button class="btn btn-sm btn-light border text-danger" onclick="stDeleteStudent('${oeEsc(s.student_id)}')" title="ลบรายชื่อ"><i class="bi bi-trash"></i></button>
    </td>
  </tr>`;
  }).join('');
}

async function stUnlockDevice(studentId) {
  const id = String(studentId);
  const stObj = ALL_STUDENTS.find(x => String(x.student_id) === id);
  const displayName = stObj && stObj.full_name ? stObj.full_name : id;
  if (!confirm(`ปลดล็อกเครื่องที่ล็อกอินค้างอยู่ของ "${displayName}" (${id}) ใช่หรือไม่?\n(เครื่องเดิมจะถูกออกจากระบบอัตโนมัติ และสามารถล็อกอินเครื่องใหม่ได้ทันที)`)) return;
  const { error } = await sb.from('student_active_sessions').delete().eq('student_id', id);
  if (error) return alert('ปลดล็อกเครื่องไม่สำเร็จ: ' + error.message);
  ST_ONLINE_MAP.delete(id);
  ST_LAST_SEEN_TRACKER.delete(id);
  stUpdateOnlineStatsAndStamp();
  stRenderTable();
  alert(`ปลดล็อกเครื่องของรหัส ${id} เรียบร้อยแล้ว นักเรียนสามารถเข้าสู่ระบบใหม่ได้ทันที`);
}

function stOpenModal(studentId) {
  const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('studentFormModal'));
  if (studentId) {
    const s = ALL_STUDENTS.find(x => String(x.student_id) === String(studentId));
    if (!s) return;
    document.getElementById('stModalTitle').textContent = 'แก้ไขข้อมูลนักเรียน: ' + s.student_id;
    document.getElementById('stEditMode').value = 'edit';
    document.getElementById('stFormId').value = s.student_id;
    document.getElementById('stFormId').readOnly = true;
    document.getElementById('stFormPass').value = s.password || '';
    document.getElementById('stFormPrefix').value = s.prefix || '';
    document.getElementById('stFormFirst').value = s.first_name || s.full_name || '';
    document.getElementById('stFormLast').value = s.last_name || '';
    document.getElementById('stFormGrade').value = normGradeJS(s.grade_level) || 'ม.4';
    document.getElementById('stFormRoom').value = s.room || '';
    document.getElementById('stFormNo').value = s.class_no || '';
    document.getElementById('stFormStatus').value = s.status === 'Suspended' ? 'Suspended' : 'Active';
  } else {
    document.getElementById('stModalTitle').textContent = 'เพิ่มนักเรียนรายบุคคล';
    document.getElementById('stEditMode').value = 'new';
    document.getElementById('stFormId').value = '';
    document.getElementById('stFormId').readOnly = false;
    document.getElementById('stFormPass').value = '';
    document.getElementById('stFormPrefix').value = 'นาย';
    document.getElementById('stFormFirst').value = '';
    document.getElementById('stFormLast').value = '';
    document.getElementById('stFormGrade').value = 'ม.4';
    document.getElementById('stFormRoom').value = '1';
    document.getElementById('stFormNo').value = '';
    document.getElementById('stFormStatus').value = 'Active';
  }
  modal.show();
}

async function stSaveStudent(e) {
  e.preventDefault();
  const btn = document.getElementById('stBtnSaveForm');
  btn.disabled = true;
  try {
    const id = document.getElementById('stFormId').value.trim();
    const prefix = document.getElementById('stFormPrefix').value.trim();
    const first = document.getElementById('stFormFirst').value.trim();
    const last = document.getElementById('stFormLast').value.trim();
    const full = `${prefix}${first} ${last}`.trim();

    const payload = {
      student_id: id,
      prefix,
      first_name: first,
      last_name: last,
      full_name: full,
      grade_level: normGradeJS(document.getElementById('stFormGrade').value),
      room: normRoomJS(document.getElementById('stFormRoom').value),
      class_no: document.getElementById('stFormNo').value.trim(),
      password: document.getElementById('stFormPass').value.trim(),
      status: document.getElementById('stFormStatus').value,
      updated_at: new Date().toISOString()
    };

    const { error } = await sb.from('students').upsert(payload, { onConflict: 'student_id' });
    if (error) throw error;

    bootstrap.Modal.getOrCreateInstance(document.getElementById('studentFormModal')).hide();
    if (typeof invalidateDashboardStudentsCache === 'function') invalidateDashboardStudentsCache();
    await stLoadStudents();
  } catch (err) {
    alert('บันทึกข้อมูลนักเรียนไม่สำเร็จ: ' + err.message);
  } finally {
    btn.disabled = false;
  }
}

async function stToggleSuspend(studentId, currentlySuspended) {
  const nextStatus = currentlySuspended ? 'Active' : 'Suspended';
  const msg = currentlySuspended ? 'ปลดล็อกสิทธิ์เข้าสอบให้นักเรียนรหัส ' + studentId + '?' : 'ระงับสิทธิ์เข้าสอบนักเรียนรหัส ' + studentId + ' ชั่วคราว?';
  if (!confirm(msg)) return;
  const { error } = await sb.from('students').update({ status: nextStatus, updated_at: new Date().toISOString() }).eq('student_id', studentId);
  if (error) return alert(error.message);
  if (nextStatus === 'Suspended') {
    try {
      await sb.from('student_active_sessions').delete().eq('student_id', String(studentId));
      ST_ONLINE_MAP.delete(String(studentId));
      ST_LAST_SEEN_TRACKER.delete(String(studentId));
    } catch (_) { }
  }
  if (typeof invalidateDashboardStudentsCache === 'function') invalidateDashboardStudentsCache();
  await stLoadStudents();
}

async function stDeleteStudent(studentId) {
  if (!confirm('ยืนยันลบรายชื่อนักเรียนรหัส ' + studentId + ' ออกจากระบบ?')) return;
  const { error } = await sb.from('students').delete().eq('student_id', studentId);
  if (error) return alert(error.message);
  try {
    await sb.from('student_active_sessions').delete().eq('student_id', String(studentId));
    ST_ONLINE_MAP.delete(String(studentId));
    ST_LAST_SEEN_TRACKER.delete(String(studentId));
  } catch (_) { }
  if (typeof invalidateDashboardStudentsCache === 'function') invalidateDashboardStudentsCache();
  await stLoadStudents();
}

function stHandleBulkFile(ev) {
  const f = ev.target.files[0]; if (!f) return;
  parseStudentExcelFile(f, (err, list) => {
    if (err) return alert(err.message);
    ST_BULK_PARSED = list;
    document.getElementById('stBulkPreview').innerHTML =
      `<div class="alert alert-success py-2 mb-0">พบข้อมูลนักเรียนในไฟล์จำนวน <b>${ST_BULK_PARSED.length}</b> คน (ตัวอย่าง: ${ST_BULK_PARSED.slice(0, 3).map(x => oeEsc(x.studentId + ' ' + (x.fullName || x.firstName))).join(', ')})</div>`;
    document.getElementById('stBtnBulkImport').disabled = !ST_BULK_PARSED.length;
  });
}

async function stExecuteBulkImport() {
  const mode = document.getElementById('stBulkMode').value;
  if (mode === 'replace' && !confirm('คำเตือน: ระบบจะลบรายชื่อนักเรียนเดิมทั้งหมดก่อนนำเข้าใหม่ ยืนยันหรือไม่?')) return;
  const btn = document.getElementById('stBtnBulkImport');
  btn.disabled = true;
  try {
    const cnt = await upsertStudentRecords(ST_BULK_PARSED, mode);
    alert(`นำเข้าข้อมูลนักเรียนสำเร็จ ${cnt} คน`);
    ST_BULK_PARSED = [];
    document.getElementById('stBulkPreview').innerHTML = '';
    document.getElementById('stBulkFile').value = '';
    await stLoadStudents();
  } catch (err) {
    alert('นำเข้าไม่สำเร็จ: ' + err.message);
  } finally {
    btn.disabled = false;
  }
}

function stDownloadTemplate() {
  const csv = '\uFEFFรหัสนักเรียน,คำนำหน้า,ชื่อ,นามสกุล,ชั้น,ห้อง,เลขที่,รหัสผ่าน\n67001,นาย,กิตติศักดิ์,รักเรียน,ม.4,1,1,1234\n67002,นางสาว,พิมพ์ชนก,ใจดี,ม.4,1,2,1234\n';
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'ตัวอย่างไฟล์นำเข้านักเรียน.csv';
  a.click();
}

async function stExportExcel() {
  if (!ALL_STUDENTS.length) return alert('ไม่มีข้อมูลนักเรียนสำหรับส่งออก');
  try {
    await ensureXlsxLoaded();
  } catch (err) {
    return alert('โหลดไลบรารี Excel ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
  }
  const data = [
    ['รหัสนักเรียน', 'คำนำหน้า', 'ชื่อ', 'นามสกุล', 'ชื่อ-สกุล', 'ระดับชั้น', 'ห้อง', 'เลขที่', 'รหัสผ่าน', 'สถานะ'],
    ...ALL_STUDENTS.map(s => [s.student_id, s.prefix, s.first_name, s.last_name, s.full_name, s.grade_level, s.room, s.class_no, s.password, s.status])
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'รายชื่อนักเรียน');
  XLSX.writeFile(wb, 'รายชื่อนักเรียนทั้งหมด.xlsx');
}


/* ==================== หน่วงการค้นหาตารางนักเรียนขณะพิมพ์ ==================== */
const stRenderTableDebounced = debounce(() => stRenderTable(), 180);
