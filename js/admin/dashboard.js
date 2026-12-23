/* ==================== แคชรายชื่อนักเรียนสำหรับ Dashboard (ลดการ Query ซ้ำทุก 5 วิ) ==================== */
let DASH_STUDENTS_CACHE = null;
let DASH_STUDENTS_CACHE_TS = 0;
const DASH_STUDENTS_TTL_MS = 60000;

function invalidateDashboardStudentsCache() {
  DASH_STUDENTS_CACHE = null;
  DASH_STUDENTS_CACHE_TS = 0;
}

async function getDashboardStudentsCached(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && DASH_STUDENTS_CACHE && (now - DASH_STUDENTS_CACHE_TS) < DASH_STUDENTS_TTL_MS) {
    return { data: DASH_STUDENTS_CACHE, error: null };
  }
  const res = await sb.from('students').select('student_id, full_name, grade_level, room, class_no');
  if (!res.error) {
    DASH_STUDENTS_CACHE = res.data || [];
    DASH_STUDENTS_CACHE_TS = now;
  }
  return res;
}

/* ==================== ตัวช่วยแยกข้อมูลพฤติกรรมผิดกฎ (Proctoring Parser) ==================== */
let DASH_ALERTS_CACHE = [];

function parseViolationInfo(sub) {
  if (!sub) return { count: 0, logs: [], isCheatedStatus: false };
  let logs = [];
  const rawLogs = sub.violations || sub.proctor_logs || sub.cheat_logs || sub.warning_logs || sub.violation_logs;
  if (Array.isArray(rawLogs)) {
    logs = rawLogs;
  } else if (typeof rawLogs === 'string' && rawLogs.trim().startsWith('[')) {
    try { logs = JSON.parse(rawLogs); } catch (_e) { logs = []; }
  }
  const explicitCount = Number(
    sub.violation_count ?? sub.tab_switches ?? sub.cheat_count ?? sub.warning_count ?? 0
  );
  const count = Math.max(explicitCount, logs.length);
  const stLower = String(sub.status || '').toLowerCase();
  const isCheatedStatus = stLower.includes('cheat') || stLower.includes('flagged') || sub.is_flagged === true;
  return { count, logs, isCheatedStatus };
}

function formatViolationCodeLabel(code) {
  const map = {
    TAB_SWITCH: 'สลับแท็บ / สลับไปแอปอื่น',
    WINDOW_BLUR: 'คลิกออกนอกหน้าต่างสอบ',
    EXIT_FULLSCREEN: 'ออกจากโหมดเต็มหน้าจอ',
    SPLIT_SCREEN: 'แบ่งครึ่งหน้าจอ / ย่อหน้าต่าง',
    COPY_PASTE: 'คัดลอกหรือวางข้อความ',
    SCREENSHOT_KEY: 'กดปุ่มจับภาพหน้าจอ',
    DEVTOOLS: 'เปิดเครื่องมือผู้พัฒนา (DevTools)',
    DOCKED_DEVTOOLS: 'เปิด Docked DevTools / แถบข้างติดขอบจอ',
    EXTENSION_INJECTION: 'ใช้ส่วนขยาย AI Sidebar หรือแปลภาษาหน้าเว็บ',
    PRINT_ATTEMPT: 'พยายามพิมพ์หน้าข้อสอบ'
  };
  return map[code] || code || 'พฤติกรรมผิดกฎ';
}

function buildViolationTimelineHtml(logs, count) {
  if (!logs || !logs.length) {
    return `<div class="alert alert-warning mt-3 mb-0 small">ระบบบันทึกจำนวนพฤติกรรมผิดกฎไว้ <b>${count}</b> ครั้ง (ยังไม่มีบันทึกรายละเอียดรายครั้งในรายการเก่านี้)</div>`;
  }
  return `<div class="log-timeline mt-3">
  ${logs.map((item, idx) => {
    const isStr = typeof item === 'string';
    const msg = isStr ? item : (item.reason || item.detail || item.message || formatViolationCodeLabel(item.code || item.type));
    const codeTag = (!isStr && (item.code || item.type)) ? formatViolationCodeLabel(item.code || item.type) : '';
    const qNo = (!isStr && item.question_no) ? `ขณะทำข้อที่ ${item.question_no}` : '';
    const deviceInfo = !isStr ? (item.device || item.device_info || (item.evidence && item.evidence.device) || '') : '';
    const rawTime = !isStr ? (item.at || item.timestamp) : null;
    const ts = rawTime ? new Date(rawTime).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'medium' }) : '-';
    return `<div class="log-timeline-item">
      <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
        <span class="badge bg-danger">ครั้งที่ ${idx + 1}</span>
        ${codeTag ? `<span class="badge bg-warning text-dark">${oeEsc(codeTag)}</span>` : ''}
        ${qNo ? `<span class="badge bg-light text-dark border">${oeEsc(qNo)}</span>` : ''}
        <span class="small text-muted"><i class="bi bi-clock me-1"></i>${oeEsc(ts)}</span>
      </div>
      <div class="fw-semibold text-danger">${oeEsc(msg)}</div>
      ${deviceInfo ? `<div class="small text-muted mt-1"><i class="bi bi-display me-1"></i>อุปกรณ์/ขนาดหน้าจอ: <span class="text-dark">${oeEsc(deviceInfo)}</span></div>` : ''}
    </div>`;
  }).join('')}
</div>`;
}

function dashViewAlertLogs(idx) {
  const a = DASH_ALERTS_CACHE[idx];
  if (!a) return;
  oeShowModal(`รายละเอียดการทุจริต / ผิดกฎ: ${a.studentName} (${a.studentId})`, `
  <div class="d-flex flex-wrap gap-3 bg-light p-3 rounded-3 border">
    <div><span class="text-muted small">ชั้น/ห้อง:</span> <strong>${oeEsc(a.gradeRoom)}</strong></div>
    <div><span class="text-muted small">รอบการสอบ:</span> <strong>${oeEsc(a.sessionTitle)}</strong></div>
    <div><span class="text-muted small">จำนวนครั้งที่ตรวจพบ:</span> <strong class="text-danger">${a.count} ครั้ง</strong></div>
  </div>
  ${buildViolationTimelineHtml(a.logs, a.count)}
`);
}
/* ==================== แจ้งเตือนพฤติกรรมผิดกฎหน้า Dashboard ==================== */
let DASH_ALERT_POLL_TIMER = null;
let DASH_ALERT_IS_LOADING = false;
// true  = เฝ้าระวังเฉพาะรอบสอบที่กำลัง "เปิดสอบ" (Open) เมื่อปิดสอบ/เก็บเข้าคลัง/ลบหมดจะเคลียร์ทันที
// false = แสดงทั้งรอบ "เปิดสอบ" และ "ปิดสอบ" จะเคลียร์เมื่อเก็บเข้าคลัง (Archived) หรือลบรอบสอบออกหมดแล้ว
const DASH_MONITOR_ONLY_OPEN = false;

function isDashboardTabVisible() {
  const pane = document.getElementById('tab-dashboard');
  return Boolean(pane && pane.classList.contains('active') && pane.classList.contains('show') && !document.hidden);
}

function startDashboardAlertAutoRefresh() {
  if (DASH_ALERT_POLL_TIMER) clearInterval(DASH_ALERT_POLL_TIMER);
  DASH_ALERT_POLL_TIMER = setInterval(() => {
    if (isDashboardTabVisible()) {
      loadDashboardAlerts(true);
    }
  }, 5000);
}

function stopDashboardAlertAutoRefresh() {
  if (DASH_ALERT_POLL_TIMER) {
    clearInterval(DASH_ALERT_POLL_TIMER);
    DASH_ALERT_POLL_TIMER = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && isDashboardTabVisible()) {
    loadDashboardAlerts(true);
  }
});

async function loadDashboardAlerts(isAutoRefresh = false) {
  if (DASH_ALERT_IS_LOADING) return;
  DASH_ALERT_IS_LOADING = true;

  const bodyEl = document.getElementById('dashViolationBody');
  const statEl = document.getElementById('statViolationUsers');
  const badgeEl = document.getElementById('dashViolationBadge');
  const syncEl = document.getElementById('dashAlertSyncTime');
  const navDashBadge = document.getElementById('dashAlertNavBadge');
  const navCheatBadge = document.getElementById('cheatNavBadge');
  const pulseEl = document.getElementById('dashAlertPulse');
  const cardEl = document.getElementById('dashViolationCard');

  const updateSyncStamp = () => {
    if (!syncEl) return;
    const nowStr = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    syncEl.textContent = `· อัปเดตอัตโนมัติทุก 5 วิ (ล่าสุด ${nowStr})`;
  };

  const resetEmptyMonitor = (emptyHtml) => {
    DASH_ALERTS_CACHE = [];
    if (statEl) statEl.textContent = '0';
    if (badgeEl) badgeEl.textContent = '0 รายการ';
    [navDashBadge, navCheatBadge].forEach(b => {
      if (!b) return;
      b.textContent = '0';
      b.classList.add('hidden');
    });
    if (pulseEl) pulseEl.style.display = 'none';
    if (cardEl) cardEl.classList.remove('alert-card-danger');
    if (bodyEl) bodyEl.innerHTML = emptyHtml;
    updateSyncStamp();
  };

  try {
    // 1. ตรวจสอบรอบการสอบที่ยังเหลืออยู่ก่อนเสมอ
    const seQuery = DASH_MONITOR_ONLY_OPEN
      ? sb.from('exam_sessions').select('session_id, title, status').eq('status', 'Open')
      : sb.from('exam_sessions').select('session_id, title, status').neq('status', 'Archived');
    const seRes = await seQuery;
    if (seRes.error) throw seRes.error;

    const activeSessions = seRes.data || [];

    // หากไม่มีรอบการสอบเหลืออยู่แล้ว ให้เคลียร์ข้อมูลและตัวเลขแจ้งเตือนทั้งหมดทันที
    if (activeSessions.length === 0) {
      resetEmptyMonitor(`<div class="d-flex align-items-center justify-content-center gap-2 text-muted py-2 small">
      <i class="bi bi-calendar-x fs-5"></i>
      <span>${DASH_MONITOR_ONLY_OPEN ? 'ไม่มีรอบการสอบที่กำลังเปิดสอบในขณะนี้ (เคลียร์รายการแจ้งเตือนแล้ว)' : 'ไม่มีรอบการสอบเหลืออยู่ในระบบ (เคลียร์รายการแจ้งเตือนแล้ว)'}</span>
    </div>`);
      return;
    }

    const activeSessionIds = activeSessions.map(s => s.session_id);
    const seMap = new Map(activeSessions.map(s => [String(s.session_id), s]));

    // 2. ดึงข้อมูลเฉพาะรอบการสอบที่ยังเปิดใช้งานอยู่เท่านั้น (ลดภาระฐานข้อมูลเมื่อรีเฟรชทุก 5 วิ)
    let [suRes, stRes, secRes] = await Promise.all([
      sb.from('submissions').select('*').in('session_id', activeSessionIds).order('updated_at', { ascending: false }).limit(300),
      getDashboardStudentsCached(!isAutoRefresh),
      sb.from('exam_security_events').select('*').in('session_id', activeSessionIds).order('server_received_at', { ascending: false }).limit(1500)
    ]);

    if (suRes.error && String(suRes.error.message || '').includes('updated_at')) {
      suRes = await sb.from('submissions').select('*').in('session_id', activeSessionIds).limit(300);
    }
    if (suRes.error) throw suRes.error;

    const stMap = new Map((stRes.data || []).map(s => [String(s.student_id), s]));
    const secEvents = (!secRes.error && Array.isArray(secRes.data)) ? secRes.data : [];

    const secMap = new Map();
    secEvents.forEach(ev => {
      const key = `${ev.session_id}__${ev.student_id}`;
      if (!secMap.has(key)) secMap.set(key, []);
      secMap.get(key).push(ev);
    });

    const alerts = [];
    (suRes.data || []).forEach(sub => {
      if (!seMap.has(String(sub.session_id))) return;

      const vInfo = parseViolationInfo(sub);
      const evKey = `${sub.session_id}__${sub.student_id}`;
      const rawEvs = secMap.get(evKey) || [];

      // กรองประวัติเฉพาะหลังเวลาล้างสิทธิ์ล่าสุดหรือเวลาเริ่มสอบรอบนี้
      let lastResetMs = 0;
      rawEvs.forEach(ev => {
        if (ev.event_code === 'ATTEMPT_RESET_BY_TEACHER') {
          const ts = new Date(ev.server_received_at || ev.event_time || 0).getTime();
          if (ts > lastResetMs) lastResetMs = ts;
        }
      });
      const activeStartMs = sub.started_at ? (new Date(sub.started_at).getTime() - 5000) : 0;
      const cutoffMs = Math.max(lastResetMs, activeStartMs);

      const mySecEvents = rawEvs
        .filter(ev => {
          if (ev.event_code === 'ATTEMPT_RESET_BY_TEACHER') return false;
          if (!cutoffMs) return true;
          const evMs = new Date(ev.server_received_at || ev.event_time || 0).getTime();
          return evMs >= cutoffMs;
        })
        .sort((a, b) =>
          new Date(a.server_received_at || a.event_time || 0).getTime() -
          new Date(b.server_received_at || b.event_time || 0).getTime()
        );

      let mergedLogs = vInfo.logs.slice();
      if (!mergedLogs.length && mySecEvents.length) {
        mergedLogs = mySecEvents.map(ev => ({
          code: ev.event_code,
          reason: (ev.evidence && ev.evidence.reason_label) || formatViolationCodeLabel(ev.event_code),
          question_no: ev.evidence ? ev.evidence.question_no : null,
          device: ev.device_info || (ev.evidence && ev.evidence.device) || '',
          at: ev.server_received_at || ev.event_time
        }));
      }

      const totalCount = Math.max(vInfo.count, mySecEvents.length, mergedLogs.length);

      if (totalCount > 0 || vInfo.isCheatedStatus) {
        const st = stMap.get(String(sub.student_id)) || {};
        const se = seMap.get(String(sub.session_id)) || {};
        const lastLog = mergedLogs.length ? mergedLogs[mergedLogs.length - 1] : null;
        const lastReason = lastLog
          ? (typeof lastLog === 'string' ? lastLog : (lastLog.reason || lastLog.detail || lastLog.message || formatViolationCodeLabel(lastLog.code || lastLog.type)))
          : (vInfo.isCheatedStatus ? 'ถูกบันทึกสถานะทุจริต' : 'สลับแท็บหรือออกจากหน้าต่างสอบ');
        const rawEventTime = (lastLog && (lastLog.at || lastLog.timestamp)) || sub.submitted_at || sub.updated_at || sub.created_at;

        alerts.push({
          sessionId: sub.session_id,
          sessionTitle: se.title || sub.session_id,
          studentId: sub.student_id,
          studentName: st.full_name || sub.student_id,
          gradeRoom: st.grade_level ? `${st.grade_level}/${st.room || '-'}` : '-',
          count: totalCount,
          logs: mergedLogs,
          isCheatedStatus: vInfo.isCheatedStatus,
          lastReason,
          rawTs: rawEventTime ? new Date(rawEventTime).getTime() : 0,
          eventTime: rawEventTime ? new Date(rawEventTime).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }) : '-'
        });
      }
    });

    alerts.sort((a, b) => b.rawTs - a.rawTs);
    DASH_ALERTS_CACHE = alerts;

    const totalAlerts = alerts.length;
    if (statEl) statEl.textContent = totalAlerts;
    if (badgeEl) badgeEl.textContent = `${totalAlerts} รายการ`;

    [navDashBadge, navCheatBadge].forEach(b => {
      if (!b) return;
      b.textContent = totalAlerts;
      b.classList.toggle('hidden', totalAlerts === 0);
    });

    if (totalAlerts === 0) {
      resetEmptyMonitor(`<div class="d-flex align-items-center justify-content-center gap-2 text-success py-2 small">
      <i class="bi bi-shield-check fs-5"></i>
      <span>ไม่พบพฤติกรรมผิดกฎหรือการสลับหน้าจอผิดปกติในขณะนี้</span>
    </div>`);
      return;
    }

    if (pulseEl) pulseEl.style.display = 'inline-block';
    if (cardEl) cardEl.classList.add('alert-card-danger');

    bodyEl.innerHTML = `
    <div class="table-responsive">
      <table class="table table-sm table-hover table-modern align-middle mb-0">
        <thead>
          <tr>
            <th>นักเรียน</th>
            <th>ชั้น/ห้อง</th>
            <th>รอบการสอบ</th>
            <th class="text-center">จำนวนผิดกฎ</th>
            <th>พฤติกรรมล่าสุดที่ตรวจพบ</th>
            <th>เวลาล่าสุด</th>
            <th class="text-end">ตรวจสอบ</th>
          </tr>
        </thead>
        <tbody>
          ${alerts.slice(0, 8).map((a, idx) => `
            <tr>
              <td><strong>${oeEsc(a.studentName)}</strong> <span class="text-muted small">(${oeEsc(a.studentId)})</span></td>
              <td>${oeEsc(a.gradeRoom)}</td>
              <td class="small">${oeEsc(a.sessionTitle)}</td>
              <td class="text-center">
                <span class="badge ${a.count >= 5 || a.isCheatedStatus ? 'bg-danger' : 'bg-warning text-dark'}" style="cursor:pointer;" onclick="dashViewAlertLogs(${idx})" title="คลิกเพื่อดูรายละเอียดแต่ละครั้ง">
                  ${a.count >= 5 ? 'ครบ 5 ครั้ง (บังคับส่ง)' : (a.isCheatedStatus ? 'ทุจริต' : `${a.count} ครั้ง`)}
                </span>
              </td>
              <td class="small text-danger fw-medium">${oeEsc(a.lastReason)}</td>
              <td class="small text-muted">${oeEsc(a.eventTime)}</td>
              <td class="text-end text-nowrap">
                <button class="btn btn-sm btn-outline-dark py-0 me-1" onclick="dashViewAlertLogs(${idx})">
                  ดู Log
                </button>
                <button class="btn btn-sm btn-outline-danger py-0" onclick="jumpToResultSession('${oeEsc(a.sessionId)}', 'VIOLATION_GT0')">
                  ตรวจสอบ <i class="bi bi-arrow-right"></i>
                </button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>`;
    updateSyncStamp();
  } catch (err) {
    if (!isAutoRefresh && bodyEl) {
      bodyEl.innerHTML = `<div class="text-muted small text-center py-2">ไม่สามารถโหลดข้อมูลแจ้งเตือนได้: ${oeEsc(err.message)}</div>`;
    }
  } finally {
    DASH_ALERT_IS_LOADING = false;
  }
}

function jumpToResultSession(sessionId, behaviorFilter) {
  RES_PRESELECT_SESSION = sessionId;
  RES_BEHAVIOR_FILTER = behaviorFilter || 'ALL';
  switchToTab('#tab-results');
}

function jumpToAnalysisSession(sessionId) {
  ANA_PRESELECT_SESSION = sessionId;
  switchToTab('#tab-analysis');
}

