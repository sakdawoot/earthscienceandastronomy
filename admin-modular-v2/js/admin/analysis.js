/* ==================== 8. แท็บวิเคราะห์ข้อสอบ (p, r) ==================== */
let ANA_PRESELECT_SESSION = '';
let ANA_CURRENT_RESULT = null;

async function anaInitTab() {
  const sel = document.getElementById('anaSessionSelect');
  const curVal = ANA_PRESELECT_SESSION || sel.value;
  ANA_PRESELECT_SESSION = '';

  const { data, error } = await sb.from('exam_sessions').select('*').neq('status', 'Archived').order('created_at', { ascending: false });
  if (error) return alert('โหลดรายการรอบสอบไม่สำเร็จ: ' + error.message);

  const sessions = data || [];
  if (!sessions.length) {
    sel.innerHTML = '<option value="">-- ยังไม่มีรอบการสอบ --</option>';
    return;
  }

  sel.innerHTML = sessions.map(s =>
    `<option value="${oeEsc(s.session_id)}" ${s.session_id === curVal ? 'selected' : ''}>${oeEsc(s.title)} (${(s.question_ids || []).length} ข้อ)</option>`
  ).join('');
  await anaRunAnalysis();
}

function interpretP(p) {
  if (p > 0.80) return 'ง่ายมาก (ควรปรับปรุง)';
  if (p >= 0.60) return 'ค่อนข้างง่าย (ใช้ได้)';
  if (p >= 0.40) return 'ปานกลาง (เหมาะสมมาก)';
  if (p >= 0.20) return 'ค่อนข้างยาก (ใช้ได้)';
  return 'ยากมาก (ควรปรับปรุง)';
}

function interpretR(r) {
  if (r >= 0.40) return 'ดีมาก';
  if (r >= 0.30) return 'ดี';
  if (r >= 0.20) return 'พอใช้ (ปรับปรุงเล็กน้อย)';
  return 'ต่ำ / ควรตัดทิ้ง';
}

async function computeClientSideItemAnalysis(sessionId) {
  const [seRes, suRes] = await Promise.all([
    sb.from('exam_sessions').select('*').eq('session_id', sessionId).single(),
    sb.from('submissions').select('*').eq('session_id', sessionId)
  ]);
  if (seRes.error) throw seRes.error;
  const se = seRes.data;
  const qIds = se.question_ids || [];

  const firstSubsMap = new Map();
  (suRes.data || []).forEach(s => {
    if (!String(s.status).startsWith('Submitted') && !String(s.status).toLowerCase().includes('cheat')) return;
    if (!firstSubsMap.has(s.student_id)) firstSubsMap.set(s.student_id, s);
  });

  const subs = Array.from(firstSubsMap.values()).sort((a, b) => Number(b.score) - Number(a.score));
  const n = subs.length;
  const groupSize = Math.max(1, Math.round(n * 0.27));
  const upper = subs.slice(0, groupSize);
  const lower = subs.slice(Math.max(0, n - groupSize));

  const qMap = new Map(QUESTIONS.map(q => [q.id, q]));
  const isCorrectAns = (sub, qid, qObj) => {
    const ansObj = sub.answers || sub.student_answers || sub.responses || {};
    const given = ansObj[qid];
    if (given == null || !qObj) return false;
    if (isMatchType(qObj.qType)) {
      const md = getStructuredMatchData(qObj);
      const expected = formatMatchingAnswerString(md.answers, md.right.length);
      let givenStr = '';
      if (typeof given === 'string') {
        givenStr = given.trim();
      } else if (Array.isArray(given)) {
        givenStr = formatMatchingAnswerString(given, md.right.length);
      } else if (typeof given === 'object') {
        const arr = md.left.map((_, i) => given[i] ?? given[String(i + 1)] ?? '');
        givenStr = formatMatchingAnswerString(arr, md.right.length);
      }
      return expected !== '' && givenStr.replace(/\s+/g, '') === expected.replace(/\s+/g, '');
    }
    if (isOrderType(qObj.qType)) {
      const od = getStructuredOrderData(qObj);
      const expected = formatOrderAnswerString(od.correctOrder);
      const givenNorm = formatOrderAnswerString(normalizeOrderSequence(given, od.items.length));
      return expected !== '' && givenNorm === expected;
    }
    const normA = String(normalizeChoiceAnswer(given, qObj.qType)).trim();
    const normB = String(normalizeChoiceAnswer(qObj.answer, qObj.qType)).trim();
    return normA !== '' && normA === normB;
  };

  const items = qIds.map((qid, idx) => {
    const qObj = qMap.get(qid);
    if (n === 0) {
      return { no: idx + 1, qid, p: 0, pText: '-', r: 0, rText: '-' };
    }
    const totalRight = subs.filter(s => isCorrectAns(s, qid, qObj)).length;
    const upperRight = upper.filter(s => isCorrectAns(s, qid, qObj)).length;
    const lowerRight = lower.filter(s => isCorrectAns(s, qid, qObj)).length;

    const p = +(totalRight / n).toFixed(2);
    const r = +((upperRight - lowerRight) / groupSize).toFixed(2);
    return {
      no: idx + 1,
      qid,
      p,
      pText: interpretP(p),
      r,
      rText: interpretR(r)
    };
  });

  return { n, group: groupSize, items };
}

async function anaRunAnalysis() {
  const sid = document.getElementById('anaSessionSelect').value;
  if (!sid) return;

  const tbody = document.getElementById('anaTableBody');
  const sumArea = document.getElementById('anaSummaryArea');
  tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4"><span class="spinner-border spinner-border-sm me-2"></span>กำลังคำนวณค่า p และ r...</td></tr>';

  try {
    let d = null;
    const rpcRes = await sb.rpc('compute_item_analysis', { p_session_id: sid, p_write_back: false });
    if (!rpcRes.error && rpcRes.data) {
      d = rpcRes.data;
    } else {
      d = await computeClientSideItemAnalysis(sid);
    }

    ANA_CURRENT_RESULT = { sessionId: sid, data: d };
    document.getElementById('anaBtnExport').disabled = !d.items || !d.items.length;
    document.getElementById('anaBtnSaveBack').disabled = !d.items || !d.items.length || d.n === 0;

    const goodCount = (d.items || []).filter(i => i.p >= 0.20 && i.p <= 0.80 && i.r >= 0.20).length;
    const reviseCount = (d.items || []).length - goodCount;

    sumArea.innerHTML = `
    <div class="alert alert-light border rounded-3 mb-0 d-flex flex-wrap justify-content-between align-items-center gap-2">
      <div>
        วิเคราะห์จากผู้เข้าสอบ <b>${d.n}</b> คน (ใช้คะแนนสอบครั้งแรก) · กลุ่มสูง/ต่ำกลุ่มละ <b>${d.group}</b> คน (27%)
        ${d.n < 20 ? '<div class="text-danger small mt-1"><i class="bi bi-exclamation-circle me-1"></i>หมายเหตุ: จำนวนผู้เข้าสอบน้อยกว่า 20 คน ค่า p และ r อาจมีความคลาดเคลื่อนทางสถิติ</div>' : ''}
      </div>
      <div class="d-flex gap-2">
        <span class="badge bg-success fs-6 fw-normal">ข้อสอบผ่านเกณฑ์มาตรฐาน: <b>${goodCount}</b> ข้อ</span>
        <span class="badge bg-warning text-dark fs-6 fw-normal">ควรปรับปรุง: <b>${reviseCount}</b> ข้อ</span>
      </div>
    </div>`;

    if (!d.items || !d.items.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">ไม่พบรายการข้อสอบในรอบการสอบนี้</td></tr>';
      return;
    }

    const qMap = new Map(QUESTIONS.map(q => [q.id, q]));
    tbody.innerHTML = d.items.map(i => {
      const q = qMap.get(i.qid) || {};
      const isWarn = d.n > 0 && (i.r < 0.20 || i.p < 0.20 || i.p > 0.80);
      const pPct = Math.max(0, Math.min(100, Math.round((Number(i.p) || 0) * 100)));
      return `<tr class="${isWarn ? 'table-warning' : ''}">
      <td class="text-center fw-bold">${i.no}</td>
      <td><span class="badge bg-dark">${oeEsc(i.qid)}</span></td>
      <td>
        <div class="small text-primary fw-semibold">${oeEsc(q.code || '-')} · ${oeEsc(q.bloom || '')}</div>
        <div class="small text-muted text-truncate" style="max-width:340px;">${oeEsc((q.qText || '').replace(/\$/g, ''))}</div>
      </td>
      <td class="text-center">
        <div class="fw-bold">${d.n > 0 ? i.p : '-'}</div>
        ${d.n > 0 ? `<div class="progress mt-1" style="height:4px;"><div class="progress-bar bg-primary" style="width:${pPct}%"></div></div>` : ''}
      </td>
      <td class="small">${d.n > 0 ? oeEsc(i.pText) : '-'}</td>
      <td class="text-center fw-bold ${d.n > 0 && i.r < 0.2 ? 'text-danger' : 'text-success'}">${d.n > 0 ? i.r : '-'}</td>
      <td class="small">${d.n > 0 ? oeEsc(i.rText) : '-'}</td>
    </tr>`;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="7" class="text-danger text-center py-4">วิเคราะห์ข้อสอบไม่สำเร็จ: ${oeEsc(err.message)}</td></tr>`;
  }
}

async function anaSaveToBank() {
  if (!ANA_CURRENT_RESULT || !ANA_CURRENT_RESULT.data) return;
  if (!confirm('ยืนยันบันทึกค่าความยาก (p) และอำนาจจำแนก (r) กลับเข้าคลังข้อสอบ?')) return;

  const btn = document.getElementById('anaBtnSaveBack');
  btn.disabled = true;
  try {
    const sid = ANA_CURRENT_RESULT.sessionId;
    const rpcRes = await sb.rpc('compute_item_analysis', { p_session_id: sid, p_write_back: true });
    if (rpcRes.error) {
      for (const item of ANA_CURRENT_RESULT.data.items) {
        await sb.from('questions')
          .update({ p_value: Number(item.p), r_value: Number(item.r), updated_at: new Date().toISOString() })
          .eq('question_id', item.qid);
      }
    }
    alert('บันทึกค่า p และ r กลับเข้าคลังข้อสอบเรียบร้อยแล้ว');
    await loadData();
  } catch (err) {
    alert('บันทึกไม่สำเร็จ: ' + err.message);
  } finally {
    btn.disabled = false;
  }
}

async function anaExportExcel() {
  if (!ANA_CURRENT_RESULT || !ANA_CURRENT_RESULT.data) return;
  try {
    await ensureXlsxLoaded();
  } catch (err) {
    return alert('โหลดไลบรารี Excel ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
  }
  const qMap = new Map(QUESTIONS.map(q => [q.id, q]));
  const data = [
    ['ข้อที่', 'รหัสข้อสอบ', 'ตัวชี้วัด', 'พฤติกรรม Bloom', 'ค่าความยาก (p)', 'แปลผล p', 'อำนาจจำแนก (r)', 'แปลผล r'],
    ...ANA_CURRENT_RESULT.data.items.map(i => {
      const q = qMap.get(i.qid) || {};
      return [i.no, i.qid, q.code || '', q.bloom || '', i.p, i.pText, i.r, i.rText];
    })
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'วิเคราะห์ข้อสอบ_p_r');
  XLSX.writeFile(wb, `วิเคราะห์คุณภาพข้อสอบ_${ANA_CURRENT_RESULT.sessionId}.xlsx`);
}
