/* ==================== 7. แท็บตรวจสอบผล & ทุจริต ==================== */
let RES_PRESELECT_SESSION = '';
let RES_CURRENT_DATA = null;
let RES_BEHAVIOR_FILTER = 'ALL';

function resSetBehaviorFilter(filterKey) {
  RES_BEHAVIOR_FILTER = filterKey || 'ALL';
  document.querySelectorAll('#resBehaviorPills .behavior-pill').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.filter === RES_BEHAVIOR_FILTER);
  });
  resRenderTable();
}

function resMatchBehaviorFilter(r, filterKey) {
  if (filterKey === 'ALL') return true;
  if (filterKey === 'VIOLATION_GT0') return r.violationCount > 0 || r.isCheated || r.isAutoSubmitted;
  if (filterKey === 'AUTO_SUBMIT_5') return r.violationCount >= 5 || r.isAutoSubmitted || r.isCheated;
  if (filterKey === 'IN_PROGRESS') return r.status === 'InProgress';
  if (filterKey === 'NORMAL_0') return String(r.status).startsWith('Submitted') && r.violationCount === 0 && !r.isCheated && !r.isAutoSubmitted;
  return true;
}

async function resInitTab() {
  const sel = document.getElementById('resSessionSelect');
  const curVal = RES_PRESELECT_SESSION || sel.value;
  RES_PRESELECT_SESSION = '';

  // ซิงค์สถานะ Active ของ Pill ปัจจุบัน
  document.querySelectorAll('#resBehaviorPills .behavior-pill').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.filter === RES_BEHAVIOR_FILTER);
  });

  const { data, error } = await sb.from('exam_sessions').select('*').neq('status', 'Archived').order('created_at', { ascending: false });
  if (error) return alert('โหลดรายการรอบสอบไม่สำเร็จ: ' + error.message);

  const sessions = data || [];
  if (!sessions.length) {
    sel.innerHTML = '<option value="">-- ยังไม่มีรอบการสอบ --</option>';
    document.getElementById('resTableBody').innerHTML = '<tr><td colspan="10" class="text-center text-muted py-4">ยังไม่มีรอบการสอบในระบบ</td></tr>';
    return;
  }

  sel.innerHTML = sessions.map(s =>
    `<option value="${oeEsc(s.session_id)}" ${s.session_id === curVal ? 'selected' : ''}>${oeEsc(s.title)} (${oeEsc(s.grade_level || 'ทุกชั้น')}/${oeEsc(s.target_rooms)})</option>`
  ).join('');
  await resLoadSession();
}

async function fetchSessionResultData(sessionId) {
  const [seRes, stRes, suRes, secRes] = await Promise.all([
    sb.from('exam_sessions').select('*').eq('session_id', sessionId).single(),
    sb.from('students').select('*'),
    sb.from('submissions').select('*').eq('session_id', sessionId),
    sb.from('exam_security_events').select('*').eq('session_id', sessionId)
  ]);
  if (seRes.error) throw seRes.error;
  const se = seRes.data;
  const subs = suRes.data || [];
  const secEvents = (!secRes.error && Array.isArray(secRes.data)) ? secRes.data : [];

  const TXT = {
    Submitted: 'ส่งแล้ว',
    SubmittedLate: 'ส่งเกินเวลา',
    SubmittedAuto: 'บังคับส่งอัตโนมัติ',
    SubmittedForce: 'บังคับส่งอัตโนมัติ',
    SubmittedFlagged: 'บังคับส่งอัตโนมัติ (ผิดกฎ)',
    Cheated: 'ปรับทุจริต',
    InProgress: 'กำลังทำ',
    NotStarted: 'ยังไม่เข้าสอบ'
  };

  const eligible = (stRes.data || []).filter(st => {
    if (se.grade_level && normGradeJS(se.grade_level) !== normGradeJS(st.grade_level)) return false;
    const rooms = String(se.target_rooms || 'ALL').split(',').map(normRoomJS).filter(Boolean);
    return !rooms.length || rooms.includes('ALL') || rooms.includes(normRoomJS(st.room));
  });

  const rows = eligible.map(st => {
    const mine = subs.filter(s => String(s.student_id) === String(st.student_id));
    const done = mine.filter(s => String(s.status).startsWith('Submitted') || String(s.status).toLowerCase().includes('cheat'))
      .sort((a, b) => Number(b.score) - Number(a.score));

    // ประกาศตัวแปร best ก่อนนำไปใช้คำนวณเวลาเริ่มต้นของรอบสอบปัจจุบัน
    const best = done[0] || mine[0];
    const status = done[0] ? done[0].status : (mine.some(s => s.status === 'InProgress') ? 'InProgress' : 'NotStarted');

    // กรองประวัติพฤติกรรมผิดกฎเฉพาะหลังเวลาล้างสิทธิ์ล่าสุดหรือเวลาเริ่มสอบรอบปัจจุบัน
    const allMySecEvents = secEvents.filter(ev => String(ev.student_id) === String(st.student_id));
    let lastResetMs = 0;
    allMySecEvents.forEach(ev => {
      if (ev.event_code === 'ATTEMPT_RESET_BY_TEACHER') {
        const ts = new Date(ev.server_received_at || ev.event_time || 0).getTime();
        if (ts > lastResetMs) lastResetMs = ts;
      }
    });
    const activeStartMs = (best && best.started_at) ? (new Date(best.started_at).getTime() - 5000) : 0;
    const cutoffMs = Math.max(lastResetMs, activeStartMs);

    const mySecEvents = allMySecEvents.filter(ev => {
      if (ev.event_code === 'ATTEMPT_RESET_BY_TEACHER') return false;
      if (!cutoffMs) return true;
      const evMs = new Date(ev.server_received_at || ev.event_time || 0).getTime();
      return evMs >= cutoffMs;
    });

    let subViolations = 0;
    let mergedLogs = [];
    let isCheated = false;
    mine.forEach(m => {
      const v = parseViolationInfo(m);
      subViolations += v.count;
      if (v.isCheatedStatus) isCheated = true;
      if (v.logs.length) mergedLogs = mergedLogs.concat(v.logs);
    });

    if (!mergedLogs.length && mySecEvents.length) {
      mergedLogs = mySecEvents.map(ev => ({
        code: ev.event_code,
        reason: (ev.evidence && ev.evidence.reason_label) || formatViolationCodeLabel(ev.event_code),
        question_no: ev.evidence ? ev.evidence.question_no : null,
        device: ev.device_info || (ev.evidence && ev.evidence.device) || '',
        at: ev.server_received_at || ev.event_time
      }));
    }

    const totalViolations = Math.max(subViolations, mySecEvents.length);
    const stStr = String(done[0] ? done[0].status : '');
    const isAutoSubmitted = /auto|force|limit|flagged/i.test(stStr) || totalViolations >= 5;
    const durationSec = best && best.duration_sec ? Number(best.duration_sec) : 0;
    const numQ = (se.question_ids || []).length;
    const suspiciousFast = best && done[0] && numQ >= 5 && durationSec > 0 && durationSec < numQ * 3;

    return {
      studentId: st.student_id,
      name: st.full_name,
      grade: st.grade_level,
      room: st.room,
      classNo: st.class_no,
      status,
      statusText: TXT[status] || status,
      score: done[0] ? Number(done[0].score) : '',
      max: done[0] ? Number(done[0].max_score) : numQ,
      percent: done[0] ? Number(done[0].percent) : '',
      duration: durationSec,
      submittedAt: done[0] && done[0].submitted_at ? new Date(done[0].submitted_at).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }) : '',
      hasRecord: mine.length > 0,
      violationCount: totalViolations,
      violationLogs: mergedLogs,
      isCheated,
      isAutoSubmitted,
      suspiciousFast
    };
  }).sort((a, b) =>
    String(a.room).localeCompare(String(b.room), undefined, { numeric: true }) ||
    ((Number(a.classNo) || 999) - (Number(b.classNo) || 999))
  );

  const sc = rows.filter(r => r.score !== '').map(r => r.score);
  const n = sc.length, mean = n ? sc.reduce((a, b) => a + b, 0) / n : 0;
  const sd = n > 1 ? Math.sqrt(sc.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
  const violationUsers = rows.filter(r => r.violationCount > 0 || r.isCheated || r.isAutoSubmitted).length;

  return {
    session: { id: sessionId, title: se.title, numQ: (se.question_ids || []).length },
    rows,
    stats: {
      n,
      totalEligible: rows.length,
      mean: +mean.toFixed(2),
      sd: +sd.toFixed(2),
      max: n ? Math.max(...sc) : 0,
      min: n ? Math.min(...sc) : 0,
      violationUsers
    }
  };
}

async function resLoadSession() {
  const sid = document.getElementById('resSessionSelect').value;
  if (!sid) return;
  try {
    RES_CURRENT_DATA = await fetchSessionResultData(sid);
    const s = RES_CURRENT_DATA.stats;
    document.getElementById('resKpiSubmitted').textContent = `${s.n}/${s.totalEligible}`;
    document.getElementById('resKpiMean').textContent = s.n ? `${s.mean} ± ${s.sd}` : '-';
    document.getElementById('resKpiMinMax').textContent = s.n ? `${s.max} / ${s.min}` : '-';
    document.getElementById('resKpiViolations').textContent = `${s.violationUsers} คน`;

    const rSel = document.getElementById('resRoomFilter');
    const curR = rSel.value;
    const rooms = [...new Set(RES_CURRENT_DATA.rows.map(r => r.room).filter(Boolean))]
      .sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
    rSel.innerHTML = '<option value="">ทุกห้อง</option>' + rooms.map(r => `<option ${r === curR ? 'selected' : ''}>${oeEsc(r)}</option>`).join('');

    resRenderTable();
  } catch (err) {
    alert('โหลดผลสอบไม่สำเร็จ: ' + err.message);
  }
}

function resRenderTable() {
  if (!RES_CURRENT_DATA) return;
  const roomF = document.getElementById('resRoomFilter').value;
  const sid = RES_CURRENT_DATA.session.id;

  // กรองตามห้องเรียนก่อน เพื่อคำนวณตัวเลขบน One-Click Filter Pills ให้ตรงกับห้องที่เลือก
  const roomRows = RES_CURRENT_DATA.rows.filter(r => !roomF || String(r.room) === String(roomF));
  // อัปเดตสถานะปุ่ม "ล้างสิทธิ์ทั้งห้อง" ตามห้องเรียนที่เลือก
  const btnResetRoom = document.getElementById('btnResResetRoom');
  if (btnResetRoom) {
    if (!roomF) {
      btnResetRoom.disabled = true;
      btnResetRoom.innerHTML = '<i class="bi bi-arrow-counterclockwise"></i> ล้างสิทธิ์ทั้งห้อง (เลือกห้องก่อน)';
      btnResetRoom.title = 'กรุณาเลือกห้องเรียนจากตัวกรองด้านซ้ายก่อน';
    } else {
      const resettableCount = roomRows.filter(r => r.hasRecord).length;
      btnResetRoom.disabled = resettableCount === 0;
      btnResetRoom.innerHTML = resettableCount > 0
        ? `<i class="bi bi-arrow-counterclockwise"></i> ล้างสิทธิ์ทั้งห้อง ${oeEsc(roomF)} (${resettableCount} คน)`
        : `<i class="bi bi-arrow-counterclockwise"></i> ล้างสิทธิ์ทั้งห้อง ${oeEsc(roomF)} (ไม่มีข้อมูล)`;
      btnResetRoom.title = resettableCount > 0
        ? `ล้างประวัติการเข้าสอบของนักเรียนห้อง ${roomF} ทั้งหมด ${resettableCount} คน`
        : 'ยังไม่มีนักเรียนห้องนี้เข้าสอบในรอบนี้';
    }
  }

  document.getElementById('pillCountAll').textContent = roomRows.length;
  document.getElementById('pillCountViolation').textContent = roomRows.filter(r => resMatchBehaviorFilter(r, 'VIOLATION_GT0')).length;
  document.getElementById('pillCountAuto5').textContent = roomRows.filter(r => resMatchBehaviorFilter(r, 'AUTO_SUBMIT_5')).length;
  document.getElementById('pillCountInProgress').textContent = roomRows.filter(r => resMatchBehaviorFilter(r, 'IN_PROGRESS')).length;
  document.getElementById('pillCountNormal').textContent = roomRows.filter(r => resMatchBehaviorFilter(r, 'NORMAL_0')).length;

  const rows = roomRows.filter(r => resMatchBehaviorFilter(r, RES_BEHAVIOR_FILTER));

  const tbody = document.getElementById('resTableBody');
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="10" class="text-center text-muted py-4">ไม่พบรายชื่อผู้เข้าสอบในหมวดตัวกรองนี้</td></tr>';
    return;
  }

  const color = {
    Submitted: 'success',
    SubmittedLate: 'warning',
    SubmittedAuto: 'danger',
    SubmittedForce: 'danger',
    SubmittedFlagged: 'danger',
    Cheated: 'danger',
    InProgress: 'primary',
    NotStarted: 'secondary'
  };

  tbody.innerHTML = rows.map(r => {
    const isSevere = r.violationCount >= 5 || r.isAutoSubmitted || r.isCheated;
    const isWarn = r.violationCount > 0 && !isSevere;

    let integrityBadge = '<span class="badge bg-light text-secondary border">ยังไม่เข้าสอบ</span>';
    if (r.isCheated) {
      integrityBadge = `<span class="badge bg-danger"><i class="bi bi-x-octagon-fill me-1"></i>ปรับทุจริต 0 คะแนน (${r.violationCount} ครั้ง)</span>`;
    } else if (isSevere) {
      integrityBadge = `<span class="badge bg-danger"><i class="bi bi-slash-circle-fill me-1"></i>บังคับส่งอัตโนมัติ (${Math.max(5, r.violationCount)} ครั้ง)</span>`;
    } else if (isWarn) {
      integrityBadge = `<span class="badge bg-warning text-dark"><i class="bi bi-exclamation-triangle-fill me-1"></i>ผิดกฎ ${r.violationCount} ครั้ง</span>`;
    } else if (r.status === 'InProgress') {
      integrityBadge = `<span class="badge bg-primary bg-opacity-10 text-primary border border-primary border-opacity-25"><i class="bi bi-hourglass-split me-1"></i>กำลังสอบ (0 ครั้ง)</span>`;
    } else if (String(r.status).startsWith('Submitted')) {
      integrityBadge = `<span class="badge bg-success bg-opacity-10 text-success border border-success border-opacity-25"><i class="bi bi-check-circle-fill me-1"></i>ปกติ (0 ครั้ง)</span>`;
    }

    const rowClass = isSevere ? 'table-danger bg-opacity-10' : (isWarn ? 'table-warning bg-opacity-10' : '');
    const reportUrl = `student-score-report.html?sessionId=${encodeURIComponent(sid)}&studentId=${encodeURIComponent(r.studentId)}`;

    return `<tr class="${rowClass}">
    <td>${oeEsc(r.grade)}/${oeEsc(r.room)}</td>
    <td class="text-center">${oeEsc(r.classNo || '-')}</td>
    <td class="fw-semibold">${oeEsc(r.studentId)}</td>
    <td>
      ${r.hasRecord
        ? `<a href="${oeEsc(reportUrl)}" class="text-decoration-none fw-semibold text-dark" title="คลิกเพื่อดูรายงานผลสอบรายบุคคลของ ${oeEsc(r.name)}">${oeEsc(r.name)}</a>`
        : oeEsc(r.name)}
    </td>
    <td class="text-center fw-bold">${r.score === '' ? '-' : `${r.score}/${r.max}`}</td>
    <td class="text-center">${r.percent === '' ? '-' : `${r.percent}%`}</td>
    <td class="text-center small">${r.duration ? `${(r.duration / 60).toFixed(1)} นาที` : '-'}</td>
    <td>
      <span class="badge bg-${color[r.status] || 'secondary'}">${r.statusText}</span>
      ${r.submittedAt ? `<div class="text-muted" style="font-size:11px;">${oeEsc(r.submittedAt)}</div>` : ''}
    </td>
    <td>${integrityBadge}</td>
    <td class="text-end text-nowrap">
      ${r.hasRecord ? `<a href="${oeEsc(reportUrl)}" class="btn btn-sm btn-outline-primary py-0 me-1" title="ดูรายงานคะแนนและประวัติทุจริตรายบุคคล"><i class="bi bi-file-earmark-person me-1"></i>รายงานผล</a>` : ''}
      ${(r.violationLogs.length || r.violationCount > 0) ? `<button class="btn btn-sm btn-outline-dark py-0 me-1" onclick="resViewLogs('${oeEsc(r.studentId)}')">ดู Log</button>` : ''}
      ${r.hasRecord && !r.isCheated ? `<button class="btn btn-sm btn-outline-warning text-dark py-0 me-1" onclick="resMarkCheated('${oeEsc(sid)}','${oeEsc(r.studentId)}')" title="ปรับคะแนนเป็น 0 กรณีทุจริต">ปรับ 0</button>` : ''}
      ${r.hasRecord ? `<button class="btn btn-sm btn-outline-danger py-0" onclick="resResetAttempt('${oeEsc(sid)}','${oeEsc(r.studentId)}')">ล้างสิทธิ์</button>` : ''}
    </td>
  </tr>`;
  }).join('');
}

function resViewLogs(studentId) {
  if (!RES_CURRENT_DATA) return;
  const r = RES_CURRENT_DATA.rows.find(x => String(x.studentId) === String(studentId));
  if (!r) return;

  const logsHtml = buildViolationTimelineHtml(r.violationLogs, r.violationCount);

  oeShowModal(`ประวัติพฤติกรรมการสอบ: ${r.name} (${r.studentId})`, `
  <div class="d-flex flex-wrap gap-3 bg-light p-3 rounded-3 border">
    <div><span class="text-muted small">ชั้น/ห้อง:</span> <strong>${oeEsc(r.grade)}/${oeEsc(r.room)}</strong></div>
    <div><span class="text-muted small">คะแนนที่ได้:</span> <strong>${r.score === '' ? '-' : r.score + '/' + r.max}</strong></div>
    <div><span class="text-muted small">จำนวนครั้งที่ผิดกฎ:</span> <strong class="text-danger">${r.violationCount} ครั้ง</strong></div>
  </div>
  ${logsHtml}
`);
}

async function resMarkCheated(sid, stid) {
  if (!confirm(`ยืนยันปรับคะแนนของรหัส ${stid} เป็น 0 คะแนน เนื่องจากทุจริตการสอบ?`)) return;
  const { error } = await sb.from('submissions')
    .update({ score: 0, percent: 0, status: 'Cheated' })
    .eq('session_id', sid)
    .eq('student_id', stid);
  if (error) return alert('เกิดข้อผิดพลาด: ' + error.message);
  await resLoadSession();
  await loadDashboardAlerts();
}

async function resResetAttempt(sid, stid) {
  if (!confirm('ล้างประวัติการสอบของรหัส ' + stid + ' เพื่อให้นักเรียนสอบใหม่ใช่หรือไม่?')) return;

  // 1) ตรวจเซสชันและดึง JWT จริงของครูก่อนลบข้อมูล เพื่อกันกรณีเซสชันหมดอายุแล้วลบค้าง
  const { data: { session }, error: sessErr } = await sb.auth.getSession();
  if (sessErr || !session?.access_token) {
    return alert('เซสชันครูหมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่ก่อนล้างสิทธิ์');
  }

  // 2) ลบประวัติการส่งข้อสอบใน submissions เพื่อให้นักเรียนเข้าสอบใหม่ได้
  const { error } = await sb.from('submissions').delete().eq('session_id', sid).eq('student_id', stid);
  if (error) return alert(error.message);

  // 3) บันทึกหมุดเวลาการล้างสิทธิ์ลง exam_security_events โดยส่ง JWT จริงของครู
  try {
    const baseUrl = SUPABASE_CONFIG.URL.replace(/\/$/, '');
    const anonKey = SUPABASE_CONFIG.ANON_KEY;
    const resp = await fetch(`${baseUrl}/functions/v1/log-exam-event`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': anonKey,                                 // คงใช้ ANON_KEY สำหรับเกตเวย์ Supabase
        'Authorization': `Bearer ${session.access_token}`  // ใช้ JWT จริงของครูแทน anonKey
      },
      body: JSON.stringify({
        session_id: sid,
        student_id: stid,
        event_code: 'ATTEMPT_RESET_BY_TEACHER',
        event_time: new Date().toISOString(),
        device_info: 'Admin Console',
        visibility_state: 'visible',
        evidence: { reason_label: 'ครูผู้สอนกดล้างสิทธิ์เพื่อให้นักเรียนสอบใหม่' }
      })
    });

    // ตรวจ HTTP status เพื่อไม่ให้ 403/500 เงียบหายไป
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      console.error('บันทึกหมุด ATTEMPT_RESET_BY_TEACHER ไม่สำเร็จ:', resp.status, errText);
      alert(`ล้างสิทธิ์สอบแล้ว แต่บันทึกหมุดเวลาไม่สำเร็จ (HTTP ${resp.status}) กรุณาตรวจสอบสิทธิ์บัญชีครูในตาราง teachers`);
    }
  } catch (logErr) {
    console.error('เชื่อมต่อ log-exam-event ไม่สำเร็จ:', logErr);
    alert('ล้างสิทธิ์สอบแล้ว แต่เชื่อมต่อระบบบันทึกหมุดเวลาไม่สำเร็จ: ' + (logErr.message || logErr));
  }

  await resLoadSession();
  await loadDashboardAlerts();
}
async function resResetRoom() {
  if (!RES_CURRENT_DATA) return alert('กรุณาเลือกรอบการสอบก่อน');
  const roomF = document.getElementById('resRoomFilter').value;
  if (!roomF) return alert('กรุณาเลือกห้องเรียนที่ต้องการล้างสิทธิ์จากตัวกรอง "กรองห้องเรียน" ก่อน');

  const sid = RES_CURRENT_DATA.session.id;
  const sessionTitle = RES_CURRENT_DATA.session.title || sid;
  const targets = RES_CURRENT_DATA.rows.filter(r => String(r.room) === String(roomF) && r.hasRecord);

  if (!targets.length) {
    return alert(`ไม่พบข้อมูลการเข้าสอบของนักเรียนห้อง ${roomF} ในรอบสอบนี้`);
  }

  const ok = confirm(
    `ยืนยันการ "ล้างสิทธิ์ทั้งห้อง" ใช่หรือไม่?\n\n` +
    `• รอบการสอบ: ${sessionTitle}\n` +
    `• ห้องเรียน: ห้อง ${roomF}\n` +
    `• จำนวนนักเรียนที่จะถูกล้างสิทธิ์: ${targets.length} คน\n\n` +
    `คะแนนและประวัติการส่งข้อสอบของนักเรียนทั้งห้องในรอบนี้จะถูกลบทั้งหมด เพื่อให้นักเรียนเข้าสอบใหม่ได้`
  );
  if (!ok) return;

  // 1) ตรวจเซสชันและดึง JWT จริงของครูก่อนปิดปุ่มและก่อนลบข้อมูลทั้งห้อง
  const { data: { session }, error: sessErr } = await sb.auth.getSession();
  if (sessErr || !session?.access_token) {
    return alert('เซสชันครูหมดอายุหรือไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่ก่อนล้างสิทธิ์ทั้งห้อง');
  }

  const btn = document.getElementById('btnResResetRoom');
  const prevHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span>กำลังล้างสิทธิ์...';
  }

  try {
    const targetIds = targets.map(r => r.studentId);
    const { error } = await sb
      .from('submissions')
      .delete()
      .eq('session_id', sid)
      .in('student_id', targetIds);

    if (error) throw error;

    // 2) บันทึกหมุดเวลาการล้างสิทธิ์รายบุคคลลง exam_security_events ด้วย JWT จริงของครู
    let failedLogs = 0;
    if (typeof SUPABASE_CONFIG !== 'undefined' && SUPABASE_CONFIG.URL && SUPABASE_CONFIG.ANON_KEY) {
      const baseUrl = SUPABASE_CONFIG.URL.replace(/\/$/, '');
      const anonKey = SUPABASE_CONFIG.ANON_KEY;
      const resetIso = new Date().toISOString();

      const logResults = await Promise.allSettled(
        targetIds.map(stid =>
          fetch(`${baseUrl}/functions/v1/log-exam-event`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'apikey': anonKey,                                 // คงใช้ ANON_KEY สำหรับเกตเวย์ Supabase
              'Authorization': `Bearer ${session.access_token}`  // ใช้ JWT จริงของครูแทน anonKey
            },
            body: JSON.stringify({
              session_id: sid,
              student_id: stid,
              event_code: 'ATTEMPT_RESET_BY_TEACHER',
              event_time: resetIso,
              device_info: 'Admin Console (Bulk Room Reset)',
              visibility_state: 'visible',
              evidence: { reason_label: `ครูผู้สอนกดล้างสิทธิ์ทั้งห้อง (${roomF})` }
            })
          })
        )
      );

      // นับจำนวนรายการที่เชื่อมต่อไม่สำเร็จหรือได้ HTTP Error (เช่น 403/500)
      failedLogs = logResults.filter(res => res.status === 'rejected' || !res.value.ok).length;
      if (failedLogs > 0) {
        console.warn(`บันทึกหมุด ATTEMPT_RESET_BY_TEACHER ล้มเหลว ${failedLogs}/${targetIds.length} รายการ`, logResults);
      }
    }

    await resLoadSession();
    await loadDashboardAlerts();

    if (failedLogs > 0) {
      alert(`ล้างสิทธิ์ห้อง ${roomF} จำนวน ${targets.length} คนแล้ว แต่บันทึกหมุดเวลาไม่สำเร็จ ${failedLogs} รายการ กรุณาเปิด Console (F12) เพื่อตรวจสอบ`);
    } else {
      alert(`ล้างสิทธิ์นักเรียนห้อง ${roomF} จำนวน ${targets.length} คน เรียบร้อยแล้ว`);
    }
  } catch (err) {
    alert('เกิดข้อผิดพลาดในการล้างสิทธิ์ทั้งห้อง: ' + (err.message || err));
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = prevHtml;
    }
  }
}
async function resExportExcel() {
  if (!RES_CURRENT_DATA) return alert('กรุณาเลือกรอบการสอบก่อน');
  try {
    await ensureXlsxLoaded();
  } catch (err) {
    return alert('โหลดไลบรารี Excel ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
  }
  const d = RES_CURRENT_DATA;
  const data = [
    ['ระดับชั้น', 'ห้อง', 'เลขที่', 'รหัสนักเรียน', 'ชื่อ-สกุล', 'คะแนน', 'คะแนนเต็ม', 'ร้อยละ', 'เวลาที่ใช้ (นาที)', 'เวลาที่ส่ง', 'สถานะ', 'จำนวนครั้งผิดกฎ'],
    ...d.rows.map(r => [
      r.grade, r.room, r.classNo, r.studentId, r.name, r.score, r.max || d.session.numQ,
      r.percent, r.duration ? Math.round(r.duration / 6) / 10 : '', r.submittedAt, r.statusText, r.violationCount
    ])
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ผลคะแนนและทุจริต');
  XLSX.writeFile(wb, `ผลสอบ_${d.session.title.slice(0, 35)}.xlsx`);
}

