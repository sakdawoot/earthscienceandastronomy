/* ==================== ระบบสอบออนไลน์ (Online Exam Management) ==================== */
let OE = null, OE_IMPORT = [];
const OE_COLS = {
  studentId: ['รหัสนักเรียน', 'รหัสประจำตัว', 'เลขประจำตัว', 'รหัส', 'studentid', 'id'],
  prefix: ['คำนำหน้า', 'คำนำหน้าชื่อ', 'prefix', 'title'],
  firstName: ['ชื่อ', 'ชื่อจริง', 'firstname'],
  lastName: ['นามสกุล', 'สกุล', 'lastname', 'surname'],
  fullName: ['ชื่อ-สกุล', 'ชื่อ-นามสกุล', 'ชื่อสกุล', 'ชื่อเต็ม', 'fullname', 'name'],
  grade: ['ชั้น', 'ระดับชั้น', 'มัธยมศึกษาปีที่', 'grade', 'gradelevel'],
  room: ['ห้อง', 'ห้องเรียน', 'room'],
  classNo: ['เลขที่', 'no', 'no.', 'classno'],
  password: ['รหัสผ่าน', 'password', 'pass']
};
const oeNorm = s => String(s || '').toLowerCase().replace(/[\s_]/g, '');
const oeEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const normGradeJS = g => {
  let s = String(g || '').trim().split('/')[0].replace(/\s+/g, '');
  s = s.replace(/^ม\.?/, 'ม.');
  if (/^\d+$/.test(s)) s = 'ม.' + s;
  return s;
};
const normRoomJS = r => String(r || '').split('/').pop().replace(/^ห้อง/, '').trim();

function oeShowModal(title, html) {
  document.getElementById('oeModalTitle').textContent = title;
  document.getElementById('oeModalBody').innerHTML = html;
  bootstrap.Modal.getOrCreateInstance(document.getElementById('oeModal')).show();
}

async function parseStudentExcelFile(file, callback) {
  try {
    await ensureXlsxLoaded();
  } catch (err) {
    return callback(err, []);
  }
  const rd = new FileReader();
  rd.onload = e => {
    try {
      const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
      const aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: false });
      let hRow = -1, map = {};
      for (let i = 0; i < Math.min(15, aoa.length) && hRow < 0; i++) {
        const m = {};
        aoa[i].forEach((cell, j) => {
          const n = oeNorm(cell);
          Object.keys(OE_COLS).forEach(k => { if (m[k] === undefined && OE_COLS[k].map(oeNorm).indexOf(n) > -1) m[k] = j; });
        });
        if (m.studentId !== undefined) { hRow = i; map = m; }
      }
      if (hRow < 0) throw new Error('ไม่พบคอลัมน์ "รหัสนักเรียน" ในไฟล์');
      const parsed = aoa.slice(hRow + 1).map(r => {
        const o = {}; Object.keys(map).forEach(k => o[k] = String(r[map[k]] || '').trim()); return o;
      }).filter(o => o.studentId);
      callback(null, parsed);
    } catch (err) {
      callback(err, []);
    }
  };
  rd.readAsArrayBuffer(file);
}

async function upsertStudentRecords(rawList, mode) {
  const seen = new Set();
  const rows = [];
  rawList.forEach(r => {
    const id = String(r.studentId || '').trim().replace(/\.0+$/, '');
    if (!id || seen.has(id)) return;
    seen.add(id);
    let grade = String(r.grade || '').trim(), room = String(r.room || '').trim();
    if (!room && grade.includes('/')) room = grade.split('/')[1];
    const full = String(r.fullName || '').trim() || `${r.prefix || ''}${r.firstName || ''} ${r.lastName || ''}`.trim();
    rows.push({
      student_id: id, prefix: r.prefix || '', first_name: r.firstName || '', last_name: r.lastName || '',
      full_name: full, grade_level: normGradeJS(grade), room: normRoomJS(room),
      class_no: String(r.classNo || ''), password: String(r.password || '').trim(),
      status: 'Active', updated_at: new Date().toISOString()
    });
  });

  if (mode === 'replace') {
    const { error: delErr } = await sb.from('students').delete().neq('student_id', '__NONE__');
    if (delErr) throw delErr;
  }

  const { error } = await sb.from('students').upsert(rows, { onConflict: 'student_id' });
  if (error) throw error;
  if (typeof invalidateDashboardStudentsCache === 'function') invalidateDashboardStudentsCache();
  return rows.length;
}

function oeHandleFile(ev) {
  const f = ev.target.files[0]; if (!f) return;
  parseStudentExcelFile(f, (err, list) => {
    if (err) return alert(err.message);
    OE_IMPORT = list;
    document.getElementById('oePreview').innerHTML =
      `<div class="text-success fw-semibold mb-1">อ่านข้อมูลสำเร็จ <b>${OE_IMPORT.length}</b> คน</div>
     <table class="table table-sm table-bordered mb-0"><tr class="table-light"><th>รหัส</th><th>ชื่อ-สกุล</th><th>ชั้น</th><th>ห้อง</th><th>เลขที่</th></tr>` +
      OE_IMPORT.slice(0, 5).map(o => `<tr><td>${oeEsc(o.studentId)}</td><td>${oeEsc(o.fullName || ((o.prefix || '') + (o.firstName || '') + ' ' + (o.lastName || '')))}</td><td>${oeEsc(o.grade)}</td><td>${oeEsc(o.room)}</td><td>${oeEsc(o.classNo)}</td></tr>`).join('') + '</table>';
    document.getElementById('oeBtnImport').disabled = !OE_IMPORT.length;
  });
}

async function oeImport() {
  const mode = document.getElementById('oeImportMode').value;
  if (mode === 'replace' && !confirm('ยืนยันล้างรายชื่อนักเรียนเดิมทั้งหมดแล้วนำเข้าใหม่?')) return;
  const btn = document.getElementById('oeBtnImport');
  btn.disabled = true;
  try {
    const cnt = await upsertStudentRecords(OE_IMPORT, mode);
    alert(`นำเข้าข้อมูลนักเรียนสำเร็จทั้งหมด ${cnt} คน`);
    OE_IMPORT = []; document.getElementById('oePreview').innerHTML = '';
    document.getElementById('oeFile').value = '';
    await oeLoad();
  } catch (err) {
    alert('นำเข้าไม่สำเร็จ: ' + err.message);
  } finally {
    btn.disabled = false;
  }
}

async function oeLoad() {
  try {
    const [stRes, seRes, suRes] = await Promise.all([
      sb.from('students').select('*').eq('status', 'Active'),
      sb.from('exam_sessions').select('*').neq('status', 'Archived').order('created_at', { ascending: false }),
      sb.from('submissions').select('session_id, student_id, status')
    ]);
    if (stRes.error) throw stRes.error;
    if (seRes.error) throw seRes.error;

    const students = stRes.data || [];
    const subs = suRes.data || [];
    const sum = {};
    students.forEach(s => {
      const k = `${s.grade_level}|${s.room}`;
      sum[k] = (sum[k] || 0) + 1;
    });

    const roomSummary = Object.keys(sum).map(k => ({ grade: k.split('|')[0], room: k.split('|')[1], count: sum[k] }))
      .sort((a, b) => a.grade.localeCompare(b.grade) || String(a.room).localeCompare(String(b.room), undefined, { numeric: true }));

    const eligibleCheck = (se, st) => {
      if (se.grade_level && normGradeJS(se.grade_level) !== normGradeJS(st.grade_level)) return false;
      const rooms = String(se.target_rooms || 'ALL').split(',').map(normRoomJS).filter(Boolean);
      return !rooms.length || rooms.includes('ALL') || rooms.includes(normRoomJS(st.room));
    };

    const sessions = (seRes.data || []).map(se => {
      const s = subs.filter(x => x.session_id === se.session_id);
      const submitted = new Set(s.filter(x => String(x.status).startsWith('Submitted') || String(x.status).toLowerCase().includes('cheat')).map(x => x.student_id));
      const fmtDt = dt => dt ? new Date(dt).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }) : '-';
      return {
        id: se.session_id, title: se.title, grade: se.grade_level, rooms: se.target_rooms,
        numQ: (se.question_ids || []).length, timeLimit: se.time_limit_min,
        startAt: fmtDt(se.start_at), endAt: fmtDt(se.end_at),
        accessCode: se.access_code, status: se.status,
        target: students.filter(st => eligibleCheck(se, st)).length,
        submitted: submitted.size, inProgress: s.filter(x => x.status === 'InProgress').length
      };
    });

    OE = { students: students.length, roomSummary, sessions };
    oeRender();
  } catch (err) {
    alert('โหลดข้อมูลระบบสอบไม่สำเร็จ: ' + err.message);
  }
}

function oeRender() {
  document.getElementById('oeAppUrl').value = SETTINGS.studentAppUrl || '';
  document.getElementById('oeRoomSummary').innerHTML = `<div class="fw-semibold mb-1">นักเรียนในระบบทั้งหมด ${OE.students} คน</div>` +
    OE.roomSummary.map(r => `<span class="badge text-bg-light border me-1 mb-1">${oeEsc(r.grade)}/${oeEsc(r.room)} : ${r.count} คน</span>`).join('');
  const gSel = document.getElementById('oeGrade'), cur = gSel.value;
  const grades = [...new Set(OE.roomSummary.map(r => r.grade))];
  gSel.innerHTML = '<option value="">ทุกระดับชั้น / ทุกห้อง</option>' +
    grades.map(g => `<option ${g === cur ? 'selected' : ''}>${oeEsc(g)}</option>`).join('');
  oeRenderRooms(); oeRenderCartInfo(); oeRenderSessions();
}

function oeRenderRooms() {
  const g = document.getElementById('oeGrade').value, el = document.getElementById('oeRooms');
  if (!g) { el.innerHTML = '<span class="small text-muted">เปิดสอบทุกห้องในระดับชั้นที่เลือก</span>'; return; }
  el.innerHTML = OE.roomSummary.filter(r => r.grade === g).map(r =>
    `<label class="form-check form-check-inline small"><input class="form-check-input oe-room" type="checkbox" value="${oeEsc(r.room)}" checked> ${oeEsc(r.grade)}/${oeEsc(r.room)} (${r.count})</label>`).join('');
}

function oeCartQuestions() {
  return EXAM_CART.map(id => QUESTIONS.find(q => q.id === id)).filter(q => q && isAutoGradableType(q.qType));
}

function oeRenderCartInfo() {
  const all = EXAM_CART.length, qs = oeCartQuestions(), ok = qs.length;
  const cScn = qs.filter(q => typeof isScenarioType === 'function' && isScenarioType(q.qType)).length;
  const cMcq = qs.filter(q => isMcqType(q.qType) && !(typeof isScenarioType === 'function' && isScenarioType(q.qType))).length;
  const cTf = qs.filter(q => isTFType(q.qType)).length;
  const cMatch = qs.filter(q => isMatchType(q.qType)).length;
  const cOrder = qs.filter(q => isOrderType(q.qType)).length;
  const breakdown = [
    cMcq ? `ปรนัย ${cMcq}` : '',
    cScn ? `ปรนัยเชิงสถานการณ์ ${cScn}` : '',
    cTf ? `ถูก-ผิด ${cTf}` : '',
    cMatch ? `จับคู่ ${cMatch}` : '',
    cOrder ? `เรียงลำดับ ${cOrder}` : ''
  ].filter(Boolean).join(', ');

  document.getElementById('oeCartInfo').innerHTML =
    `<i class="bi bi-info-circle text-primary me-1"></i> ข้อสอบในตะกร้า <b>${all}</b> ข้อ (ตรวจอัตโนมัติได้ <b>${ok}</b> ข้อ${breakdown ? ` — ${breakdown}` : ''})` +
    (all > ok ? ' <span class="text-danger">(ข้อสอบอัตนัยจะไม่ถูกนำเข้าสอบออนไลน์)</span>' : '') +
    (!all ? '<br><span class="text-muted">กรุณาเลือกข้อสอบจากแท็บ "คลังข้อสอบ" ก่อนสร้างรอบสอบ</span>' : '');
}

async function oeCreateSession() {
  const qs = oeCartQuestions();
  if (!qs.length) return alert('ไม่มีข้อสอบที่ตรวจอัตโนมัติได้ในตะกร้า (ปรนัย / ปรนัยเชิงสถานการณ์ / ถูก-ผิด / จับคู่ / เรียงลำดับ)');
  const v = id => document.getElementById(id).value.trim(), c = id => document.getElementById(id).checked;
  const g = v('oeGrade');
  const title = v('oeTitle');
  if (!title) return alert('กรุณาระบุชื่อรอบการสอบ');
  const rooms = g ? [...document.querySelectorAll('.oe-room:checked')].map(x => x.value) : [];
  if (g && !rooms.length) return alert('กรุณาเลือกห้องเรียนอย่างน้อย 1 ห้อง');

  let orderedQs = qs.slice();
  if (typeof getScenarioData === 'function') {
    const selectedIds = new Set(qs.map(q => q.id));
    const touchedGroups = new Set();
    const normals = [];
    const scnMap = new Map();

    orderedQs.forEach(q => {
      const sc = getScenarioData(q);
      if (sc && sc.groupId) {
        touchedGroups.add(sc.groupId);
        if (!scnMap.has(sc.groupId)) scnMap.set(sc.groupId, []);
        scnMap.get(sc.groupId).push(q);
      } else {
        normals.push(q);
      }
    });

    const partialNotes = [];
    touchedGroups.forEach(gid => {
      const allMembers = (QUESTIONS || []).filter(q => q.status === 'Active' && getScenarioData(q)?.groupId === gid);
      const chosenMembers = allMembers.filter(q => selectedIds.has(q.id));
      if (chosenMembers.length < allMembers.length) {
        const scTitle = getScenarioData(allMembers[0])?.title || gid;
        partialNotes.push(`- ${scTitle}: เลือกแล้ว ${chosenMembers.length}/${allMembers.length} ข้อ`);
      }
    });
    if (partialNotes.length && !confirm('พบกลุ่มสถานการณ์ที่ยังเลือกมาไม่ครบทุกข้อ:\n' + partialNotes.join('\n') + '\n\nต้องการสร้างรอบสอบต่อหรือไม่?')) {
      return;
    }

    const scnBlocks = [...scnMap.values()].map(grp =>
      grp.slice().sort((a, b) => (getScenarioData(a)?.order || 1) - (getScenarioData(b)?.order || 1))
    );
    orderedQs = [...normals, ...scnBlocks.flat()];
  }

  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  const sessionId = `EX${String(d.getFullYear()).slice(-2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

  const payload = {
    session_id: sessionId, title, course_type: orderedQs[0].courseType || '', grade_level: g,
    target_rooms: rooms.length ? rooms.join(',') : 'ALL',
    question_ids: orderedQs.map(q => q.id),
    time_limit_min: Number(v('oeTime')) || 0,
    start_at: v('oeStart') ? new Date(v('oeStart')).toISOString() : null,
    end_at: v('oeEnd') ? new Date(v('oeEnd')).toISOString() : null,
    access_code: v('oeCode'),
    max_attempts: Number(v('oeAttempts')) || 1,
    shuffle_questions: c('oeShufQ'),
    shuffle_choices: c('oeShufC'),
    show_score: c('oeShowScore'),
    show_answers: c('oeShowAns'),
    status: 'Open'
  };

  const { error } = await sb.from('exam_sessions').insert(payload);
  if (error) return alert('สร้างรอบสอบไม่สำเร็จ: ' + error.message);
  alert('เปิดรอบการสอบรหัส ' + sessionId + ' เรียบร้อยแล้ว');
  await oeLoad();
}

function oeRenderSessions() {
  const el = document.getElementById('oeSessions');
  if (!OE.sessions.length) { el.innerHTML = '<div class="text-muted small text-center py-3">ยังไม่มีรอบการสอบออนไลน์</div>'; return; }
  el.innerHTML = `<table class="table table-hover table-modern align-middle mb-0"><thead><tr>
  <th>ชื่อรอบสอบ</th><th>ชั้น/ห้อง</th><th class="text-center">จำนวนข้อ</th><th class="text-center">เวลา (นาที)</th>
  <th>เปิด – ปิด</th><th class="text-center">ส่งแล้ว/เป้าหมาย</th><th>สถานะ</th><th>จัดการ</th></tr></thead><tbody>` +
    OE.sessions.map(s => {
      const pct = s.target ? Math.min(100, Math.round((s.submitted / s.target) * 100)) : 0;
      return `<tr>
    <td><b>${oeEsc(s.title)}</b><div class="text-muted small">${s.id}${s.accessCode ? ' · รหัส: <b>' + oeEsc(s.accessCode) + '</b>' : ''}</div></td>
    <td>${oeEsc(s.grade || 'ทุกชั้น')} / ${oeEsc(s.rooms)}</td>
    <td class="text-center">${s.numQ}</td><td class="text-center">${Number(s.timeLimit) || '-'}</td>
    <td class="small">${oeEsc(s.startAt)}<br>${oeEsc(s.endAt)}</td>
    <td class="text-center" style="min-width:110px;">
      <div class="fw-semibold">${s.submitted}/${s.target}</div>
      <div class="progress mt-1" style="height:5px;"><div class="progress-bar bg-success" style="width:${pct}%"></div></div>
      ${s.inProgress ? `<div class="text-warning small">กำลังสอบ ${s.inProgress}</div>` : ''}
    </td>
    <td>${s.status === 'Open' ? '<span class="badge bg-success bg-opacity-10 text-success border border-success border-opacity-25">เปิดสอบ</span>' : '<span class="badge bg-secondary bg-opacity-10 text-secondary border">ปิดสอบ</span>'}</td>
    <td class="text-nowrap">
      <button class="btn btn-sm btn-outline-${s.status === 'Open' ? 'secondary' : 'success'}" onclick="oeSetStatus('${s.id}','${s.status === 'Open' ? 'Closed' : 'Open'}')">${s.status === 'Open' ? 'ปิดสอบ' : 'เปิดสอบ'}</button>
      <button class="btn btn-sm btn-outline-primary" onclick="jumpToResultSession('${s.id}', 'ALL')">ผล & ทุจริต</button>
      <button class="btn btn-sm btn-outline-info" onclick="jumpToAnalysisSession('${s.id}')">p / r</button>
      <button class="btn btn-sm btn-outline-danger" title="เก็บเข้าคลัง" onclick="oeSetStatus('${s.id}','Archived')"><i class="bi bi-archive"></i></button>
    </td></tr>`;
    }).join('') + '</tbody></table>';
}

async function oeSetStatus(id, st) {
  if (st === 'Archived' && !confirm('ซ่อนรอบสอบนี้?')) return;
  const { error } = await sb.from('exam_sessions').update({ status: st }).eq('session_id', id);
  if (error) return alert(error.message);
  await oeLoad();
  await loadDashboardAlerts();
}

async function oeSaveUrl() {
  const url = document.getElementById('oeAppUrl').value.trim();
  const { error } = await sb.from('app_settings').upsert({ id: 1, student_app_url: url }, { onConflict: 'id' });
  if (error) return alert(error.message);
  SETTINGS.studentAppUrl = url;
  alert('บันทึกลิงก์ระบบสอบนักเรียนเรียบร้อย');
}