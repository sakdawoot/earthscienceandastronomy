function populateFormIndicators() {
  const cType = document.getElementById('fCourseType').value;
  const gradeVal = document.getElementById('fGrade').value;
  const sel = document.getElementById('fIndicator');
  sel.innerHTML = '';

  const matched = CURRICULUM.filter(c =>
    (!cType || c.courseType === cType) && gradeMatches(c.grade, gradeVal)
  );

  if (matched.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.dataset.desc = '';
    opt.textContent = `-- ไม่พบตัวชี้วัด/ผลการเรียนรู้ (${cType} ${gradeVal}) --`;
    sel.appendChild(opt);
    return;
  }

  matched.forEach(item => {
    const opt = document.createElement('option');
    opt.value = item.code;
    opt.dataset.desc = item.desc;
    opt.textContent = `[${item.code}] ${item.desc}`;
    sel.appendChild(opt);
  });
}

/* ==================== ตัวกรองหลายตัวชี้วัด ==================== */
let FILTER_CODE_KEYS = new Set();
let KEEP_SCENARIO_AFTER_SAVE = null;

function mfKey_(o) { return [o.courseType || '', o.grade || '', o.code || ''].join('||'); }
function mfMatchQuestion_(key, q) {
  const [kCourse, kGrade, kCode] = key.split('||');
  return (!kCourse || kCourse === q.courseType) &&
    gradeMatches(kGrade, q.grade) &&
    kCode === q.code;
}
function mfEsc_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function updateFilterIndicators() {
  const cType = document.getElementById('filterCourse').value;
  const grade = document.getElementById('filterGrade').value;
  const listEl = document.getElementById('filterCodeList');
  const items = CURRICULUM.filter(c =>
    (!cType || c.courseType === cType) && gradeMatches(c.grade, grade)
  );

  const valid = new Set(items.map(mfKey_));
  Array.from(FILTER_CODE_KEYS).forEach(k => { if (!valid.has(k)) FILTER_CODE_KEYS.delete(k); });

  const activeQs = QUESTIONS.filter(q => q.status === 'Active');

  if (!items.length) {
    listEl.innerHTML = '<div class="text-muted small p-2">ไม่พบตัวชี้วัด / ผลการเรียนรู้ในหมวดที่เลือก</div>';
  } else {
    listEl.innerHTML = items.map(item => {
      const k = mfKey_(item);
      const cnt = activeQs.filter(q => mfMatchQuestion_(k, q)).length;
      const short = item.courseType === 'พื้นฐาน' ? 'พื้นฐาน' : 'เพิ่มเติม';
      return `
      <label class="d-flex gap-2 align-items-start py-1 px-2 rounded mf-item"
             data-search="${mfEsc_((item.code + ' ' + item.desc + ' ' + item.grade + ' ' + item.courseType).toLowerCase())}"
             style="cursor:pointer;">
        <input class="form-check-input mt-1 flex-shrink-0" type="checkbox" value="${mfEsc_(k)}"
               ${FILTER_CODE_KEYS.has(k) ? 'checked' : ''} onchange="onFilterCodeToggle(this)">
        <span class="small lh-sm">
          <span class="badge bg-secondary me-1">${mfEsc_(short)} ${mfEsc_(item.grade)}</span>
          <strong>${mfEsc_(item.code)}</strong> ${mfEsc_(item.desc)}
          <span class="text-primary">(${cnt} ข้อ)</span>
        </span>
      </label>`;
    }).join('');
  }
  filterCodeListSearch();
  refreshFilterCodeSummary();
}

function onFilterCodeToggle(cb) {
  cb.checked ? FILTER_CODE_KEYS.add(cb.value) : FILTER_CODE_KEYS.delete(cb.value);
  refreshFilterCodeSummary();
  renderBank();
}

function filterCodeListSearch() {
  const kw = (document.getElementById('filterCodeSearch').value || '').trim().toLowerCase();
  document.querySelectorAll('#filterCodeList .mf-item').forEach(el => {
    el.style.display = (!kw || el.dataset.search.includes(kw)) ? '' : 'none';
  });
}

function selectAllFilterCodes(on) {
  document.querySelectorAll('#filterCodeList .mf-item').forEach(el => {
    if (el.style.display === 'none') return;
    const cb = el.querySelector('input');
    cb.checked = on;
    on ? FILTER_CODE_KEYS.add(cb.value) : FILTER_CODE_KEYS.delete(cb.value);
  });
  refreshFilterCodeSummary();
  renderBank();
}

function clearFilterCodes() {
  FILTER_CODE_KEYS.clear();
  document.querySelectorAll('#filterCodeList input[type=checkbox]').forEach(cb => cb.checked = false);
  refreshFilterCodeSummary();
  renderBank();
}

function removeFilterCode(enc) {
  FILTER_CODE_KEYS.delete(decodeURIComponent(enc));
  updateFilterIndicators();
  renderBank();
}

function refreshFilterCodeSummary() {
  const btn = document.getElementById('filterCodeBtn');
  const chips = document.getElementById('filterCodeChips');
  const keys = Array.from(FILTER_CODE_KEYS);
  btn.textContent = keys.length === 0 ? 'ทั้งหมด'
    : keys.length === 1 ? keys[0].split('||')[2]
      : `เลือกแล้ว ${keys.length} ตัวชี้วัด`;
  if (!chips) return;
  chips.innerHTML = keys.map(k => {
    const p = k.split('||');
    const enc = encodeURIComponent(k).replace(/'/g, '%27');
    return `<span class="badge rounded-pill bg-primary me-1 mb-1">${mfEsc_(p[1])} ${mfEsc_(p[2])}
            <i class="bi bi-x-circle ms-1" role="button" onclick="removeFilterCode('${enc}')"></i></span>`;
  }).join('') + (keys.length
    ? '<a href="#" class="small ms-1" onclick="clearFilterCodes(); return false;">ล้างทั้งหมด</a>' : '');
}

function insertLatex(latexStr) {
  const ta = document.getElementById(LAST_MATH_INPUT_ID) || document.getElementById('fQText');
  const start = ta.selectionStart || 0, end = ta.selectionEnd || 0;
  ta.value = ta.value.substring(0, start) + latexStr + ta.value.substring(end);
  ta.focus();
  const newPos = start + latexStr.length;
  ta.setSelectionRange(newPos, newPos);
  renderLivePreview();
}

function toggleChoicesSection() {
  const qType = document.getElementById('fQType').value;
  const isMcq = isMcqType(qType);
  const isScn = isScenarioType(qType);
  const isTF = isTFType(qType);
  const isMatch = isMatchType(qType);
  const isOrder = isOrderType(qType);

  const scnSec = document.getElementById('scenarioSection');
  if (scnSec) scnSec.style.display = isScn ? 'block' : 'none';
  const btnNextScn = document.getElementById('btnSaveNextScenario');
  if (btnNextScn) btnNextScn.style.display = isScn ? 'inline-block' : 'none';

  document.getElementById('choicesSection').style.display = isMcq ? 'block' : 'none';
  document.getElementById('choiceEBlock').style.display = qType.includes('5 ตัวเลือก') ? 'block' : 'none';
  document.getElementById('tfSection').style.display = isTF ? 'block' : 'none';
  document.getElementById('matchingSection').style.display = isMatch ? 'block' : 'none';
  document.getElementById('orderingSection').style.display = isOrder ? 'block' : 'none';
  document.getElementById('quickAnsGroup').style.display = isMcq ? 'inline-flex' : 'none';

  if (isScn) {
    const gidEl = document.getElementById('fScnGroupId');
    if (gidEl && !gidEl.value.trim() && typeof scnGenGroupId === 'function') {
      gidEl.value = scnGenGroupId();
    }
    if (typeof scnPopulateGroupSelect === 'function') {
      scnPopulateGroupSelect(gidEl ? gidEl.value : '');
    }
  }

  const lbl = document.getElementById('fQTextLabel');
  const ta = document.getElementById('fQText');
  const ansInput = document.getElementById('fAnswer');
  const ansHint = document.getElementById('fAnswerHint');

  if (isTF) {
    lbl.innerHTML = 'ข้อความประพจน์ (ถูก-ผิด) (ครอบสูตรด้วย $...$) <span class="text-danger">*</span>';
    ta.rows = 3;
    ta.placeholder = 'เช่น: คลื่นทุติยภูมิ (S-wave) สามารถเคลื่อนที่ผ่านแก่นโลกชั้นนอกที่เป็นของเหลวได้';
    ansInput.readOnly = true;
    ansHint.style.display = 'block';
    ansHint.textContent = 'กำหนดคำตอบจากปุ่ม ถูก / ผิด ด้านบน';
    setTFAnswer(ansInput.value || 'ถูก');
  } else if (isMatch) {
    lbl.innerHTML = 'คำชี้แจงโจทย์จับคู่ (ครอบสูตรด้วย $...$) <span class="text-danger">*</span>';
    ta.rows = 2;
    ta.placeholder = 'เช่น: จงจับคู่ปรากฏการณ์ทางธรณีวิทยากับสาเหตุให้สัมพันธ์กัน';
    if (!ta.value.trim()) ta.value = 'จงจับคู่ข้อความฝั่งซ้ายกับตัวเลือกฝั่งขวาให้สัมพันธ์กัน';
    ansInput.readOnly = true;
    ansHint.style.display = 'block';
    ansHint.textContent = 'คำตอบจะอัปเดตอัตโนมัติจากตารางจับคู่ด้านบน';
    renderMatchingEditor();
  } else if (isOrder) {
    lbl.innerHTML = 'คำชี้แจงโจทย์เรียงลำดับเหตุการณ์ (ครอบสูตรด้วย $...$) <span class="text-danger">*</span>';
    ta.rows = 2;
    ta.placeholder = 'เช่น: จงเรียงลำดับขั้นตอนวิวัฒนาการของดาวฤกษ์มวลน้อย';
    if (!ta.value.trim()) ta.value = 'จงเรียงลำดับเหตุการณ์หรือขั้นตอนต่อไปนี้ให้ถูกต้อง';
    ansInput.readOnly = true;
    ansHint.style.display = 'block';
    ansHint.textContent = 'คำตอบจะอัปเดตอัตโนมัติจากลำดับเฉลยด้านบน';
    renderOrderingEditor();
  } else if (isScn) {
    lbl.innerHTML = 'โจทย์คำถามย่อยของสถานการณ์นี้ (ครอบสูตรด้วย $...$) <span class="text-danger">*</span>';
    ta.rows = 3;
    ta.placeholder = 'เช่น: จากข้อมูลแผ่นดินไหวในสถานการณ์ข้างต้น ข้อใดอธิบายความเสี่ยงของพื้นที่ได้ถูกต้องที่สุด';
    ansInput.readOnly = false;
    ansHint.style.display = 'none';
  } else if (isMcq) {
    lbl.innerHTML = 'โจทย์คำถาม (ครอบสูตรด้วย $...$) <span class="text-danger">*</span>';
    ta.rows = 4;
    ta.placeholder = 'เช่น: ดาวฤกษ์ดวงหนึ่งมีโชติมาตรปรากฏ $m = 6.5$ และมุมแพรัลแลกซ์ $p = 0.01$ พิลิปดา จงหาโชติมาตรสัมบูรณ์ $M$';
    ansInput.readOnly = false;
    ansHint.style.display = 'none';
  } else {
    lbl.innerHTML = 'โจทย์คำถามอัตนัย / เติมคำ (ครอบสูตรด้วย $...$) <span class="text-danger">*</span>';
    ta.rows = 4;
    ta.placeholder = 'ระบุโจทย์คำถามและเงื่อนไขการตอบให้ชัดเจน...';
    ansInput.readOnly = false;
    ansHint.style.display = 'none';
  }
  renderLivePreview();
}

function renderLivePreview() {
  const qType = document.getElementById('fQType').value;
  const qText = document.getElementById('fQText').value || '';
  const qImg = document.getElementById('fQImgData').value || '';
  const ans = document.getElementById('fAnswer').value || '';
  const sol = document.getElementById('fSolution').value || '';

  let html = `<div class="mb-2">${getQTypeBadgeHtml(qType)}</div>`;

  if (isScenarioType(qType)) {
    const scnTitle = (document.getElementById('fScnTitle') || {}).value?.trim() || '';
    const scnText = (document.getElementById('fScnText') || {}).value?.trim() || '';
    const scnImg = (document.getElementById('fScnImg') || {}).value?.trim() || '';
    const scnComp = (document.getElementById('fScnCompetency') || {}).value?.trim() || '';
    const scnOrd = (document.getElementById('fScnOrder') || {}).value || '1';
    html += `<div class="scenario-box-preview">
      <div class="small fw-bold text-primary mb-1"><i class="bi bi-layers-fill me-1"></i>${oeEsc(scnTitle || 'สถานการณ์ฐานสมรรถนะ')} (ข้อที่ ${oeEsc(scnOrd)} ในกลุ่ม)</div>
      ${scnComp ? `<div class="badge text-bg-light border text-info-emphasis mb-2">สมรรถนะ: ${oeEsc(scnComp)}</div>` : ''}
      <div class="small">${formatMathText(scnText || 'ยังไม่ได้ระบุเนื้อหาสถานการณ์...')}</div>
      ${scnImg && /^https?:|^data:/.test(scnImg) ? `<img src="${oeEsc(scnImg)}" class="img-fluid rounded border mt-2" style="max-height:180px;">` : ''}
    </div>`;
  }

  html += '<div class="fw-semibold mb-2 text-dark">' + (formatMathText(qText) || '<span class="text-muted fw-normal">พิมพ์โจทย์ทางด้านซ้ายเพื่อดูตัวอย่างการแสดงผล...</span>') + '</div>';
  if (qImg && /^https?:|^data:/.test(qImg)) html += `<img src="${oeEsc(qImg)}" class="q-img-thumb mb-2">`;

  if (isMcqType(qType)) {
    const ids = qType.includes('5 ตัวเลือก') ? ['fCA', 'fCB', 'fCC', 'fCD', 'fCE'] : ['fCA', 'fCB', 'fCC', 'fCD'];
    const choices = ids.map((id, i) => {
      const val = document.getElementById(id).value || '';
      return val ? `<div class="choice-pill mb-1"><strong>${i + 1}.</strong> ${formatMathText(val)}</div>` : '';
    }).filter(Boolean);
    if (choices.length > 0) html += '<div class="mt-2">' + choices.join('') + '</div>';
  } else if (isTFType(qType)) {
    const norm = normalizeTFAnswer(ans);
    html += `<div class="row g-2 mt-2">
    <div class="col-6"><div class="choice-pill text-center ${norm === 'ถูก' ? 'border-success bg-success bg-opacity-10 text-success fw-bold' : ''}">✓ ถูก</div></div>
    <div class="col-6"><div class="choice-pill text-center ${norm === 'ผิด' ? 'border-danger bg-danger bg-opacity-10 text-danger fw-bold' : ''}">✗ ผิด</div></div>
  </div>`;
  } else if (isMatchType(qType)) {
    const maxRows = Math.max(FORM_MATCH_STATE.left.length, FORM_MATCH_STATE.right.length);
    let rowsHtml = '';
    for (let i = 0; i < maxRows; i++) {
      const lVal = FORM_MATCH_STATE.left[i];
      const rVal = FORM_MATCH_STATE.right[i];
      rowsHtml += `<tr>
      <td style="width:50%;">${lVal !== undefined ? `<strong>${i + 1}.</strong> ${formatMathText(lVal) || '<span class="text-muted">...</span>'}` : ''}</td>
      <td style="width:50%;">${rVal !== undefined ? `<strong>${THAI_RIGHT_LABELS[i]}.</strong> ${formatMathText(rVal) || '<span class="text-muted">...</span>'}` : ''}</td>
    </tr>`;
    }
    html += `<table class="q-match-preview-table mt-2"><thead><tr><th>ฝั่งซ้าย (โจทย์)</th><th>ฝั่งขวา (ตัวเลือก)</th></tr></thead><tbody>${rowsHtml}</tbody></table>`;
  } else if (isOrderType(qType)) {
    const dir = (document.getElementById('fOrderDirection') || {}).value || '';
    if (dir) html += `<div class="small text-primary mb-2"><i class="bi bi-arrow-down-up me-1"></i>ทิศทาง: ${formatMathText(dir)}</div>`;
    html += '<div class="mt-1">' + FORM_ORDER_STATE.items.map((txt, i) =>
      `<div class="choice-pill mb-1"><strong>${THAI_RIGHT_LABELS[i]}.</strong> ${formatMathText(txt) || '<span class="text-muted">...</span>'}</div>`
    ).join('') + '</div>';
  }

  if (ans || sol) {
    html += '<div class="mt-3 p-2 px-3 bg-success bg-opacity-10 rounded-3 border border-success border-opacity-25">' +
      '<div class="text-success fw-bold">เฉลย: ' + formatMathText(ans) + '</div>' +
      (sol ? '<div class="small mt-1 text-dark"><strong>คำอธิบาย:</strong> ' + formatMathText(sol) + '</div>' : '') + '</div>';
  }
  const previewBox = document.getElementById('livePreviewBox');
  previewBox.innerHTML = html;
  typesetMath([previewBox]);
}

function resetForm() {
  document.getElementById('questionForm').reset();
  document.getElementById('qId').value = '';
  document.getElementById('formTitle').innerHTML = '<i class="bi bi-plus-circle text-primary me-2"></i>เพิ่มข้อสอบใหม่';
  FORM_MATCH_STATE = { left: ['', '', '', ''], right: ['', '', '', '', ''], answers: ['ก', 'ข', 'ค', 'ง'] };
  FORM_ORDER_STATE = { items: ['', '', '', ''], correctOrder: [1, 2, 3, 4] };
  const dirEl = document.getElementById('fOrderDirection');
  if (dirEl) dirEl.value = 'จากก่อนไปหลัง (เก่า → ใหม่)';

  ['fScnGroupSelect', 'fScnGroupId', 'fScnTitle', 'fScnCompetency', 'fScnText', 'fScnImg'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const scnOrd = document.getElementById('fScnOrder');
  if (scnOrd) scnOrd.value = '1';

  populateFormIndicators();
  toggleChoicesSection();
  document.getElementById('livePreviewBox').innerHTML = 'พิมพ์โจทย์ทางด้านซ้ายเพื่อดูตัวอย่างการแสดงผล...';
}

function saveQuestionAndNextScenario() {
  KEEP_SCENARIO_AFTER_SAVE = {
    courseType: document.getElementById('fCourseType').value,
    grade: document.getElementById('fGrade').value,
    indicatorCode: document.getElementById('fIndicator').value,
    bloom: document.getElementById('fBloom').value,
    difficulty: document.getElementById('fDifficulty').value,
    qType: document.getElementById('fQType').value,
    groupId: (document.getElementById('fScnGroupId') || {}).value?.trim() || '',
    title: (document.getElementById('fScnTitle') || {}).value?.trim() || '',
    text: (document.getElementById('fScnText') || {}).value?.trim() || '',
    img: (document.getElementById('fScnImg') || {}).value?.trim() || '',
    competency: (document.getElementById('fScnCompetency') || {}).value?.trim() || '',
    nextOrder: (Number((document.getElementById('fScnOrder') || {}).value) || 1) + 1
  };
  document.getElementById('questionForm').requestSubmit();
}

/* ==================== บันทึก / แก้ไข / ลบข้อสอบลง Supabase ==================== */
async function handleSaveQuestion(e) {
  e.preventDefault();
  const indSel = document.getElementById('fIndicator');
  if (!indSel.value) {
    KEEP_SCENARIO_AFTER_SAVE = null;
    alert('กรุณาเลือกตัวชี้วัด / ผลการเรียนรู้ก่อนบันทึกข้อสอบ');
    return;
  }

  const qType = document.getElementById('fQType').value;
  const isScn = isScenarioType(qType);
  const isTF = isTFType(qType);
  const isMatch = isMatchType(qType);
  const isOrder = isOrderType(qType);

  // ตรวจสอบความครบถ้วนตามชนิดข้อสอบ
  if (isScn) {
    const sTitle = (document.getElementById('fScnTitle') || {}).value?.trim() || '';
    const sText = (document.getElementById('fScnText') || {}).value?.trim() || '';
    if (!sTitle || !sText) {
      KEEP_SCENARIO_AFTER_SAVE = null;
      alert('กรุณาระบุชื่อสถานการณ์และเนื้อหาสถานการณ์ให้ครบถ้วน');
      return;
    }
  } else if (isMatch) {
    const validLeft = FORM_MATCH_STATE.left.filter(x => String(x || '').trim());
    const validRight = FORM_MATCH_STATE.right.filter(x => String(x || '').trim());
    if (validLeft.length < 2 || validRight.length < 2) {
      KEEP_SCENARIO_AFTER_SAVE = null;
      alert('ข้อสอบจับคู่ต้องมีรายการฝั่งซ้ายและฝั่งขวาอย่างน้อย 2 คู่');
      return;
    }
    if (FORM_MATCH_STATE.left.some(x => !String(x || '').trim())) {
      KEEP_SCENARIO_AFTER_SAVE = null;
      alert('มีช่องฝั่งซ้ายที่เว้นว่างอยู่ กรุณากรอกให้ครบหรือกดปุ่ม × ลบแถวที่ไม่ได้ใช้');
      return;
    }
    for (let k = 0; k < FORM_MATCH_STATE.left.length; k++) {
      const rIdx = THAI_RIGHT_LABELS.indexOf(FORM_MATCH_STATE.answers[k]);
      if (rIdx < 0 || !String(FORM_MATCH_STATE.right[rIdx] || '').trim()) {
        KEEP_SCENARIO_AFTER_SAVE = null;
        alert(`เฉลยของข้อฝั่งซ้ายลำดับที่ ${k + 1} ชี้ไปยังตัวเลือกฝั่งขวาที่ว่างอยู่ กรุณาตรวจสอบ`);
        return;
      }
    }
  } else if (isOrder) {
    const validItems = FORM_ORDER_STATE.items.filter(x => String(x || '').trim());
    if (validItems.length < 3) {
      KEEP_SCENARIO_AFTER_SAVE = null;
      alert('ข้อสอบเรียงลำดับเหตุการณ์ควรมีอย่างน้อย 3 เหตุการณ์');
      return;
    }
    if (FORM_ORDER_STATE.items.some(x => !String(x || '').trim())) {
      KEEP_SCENARIO_AFTER_SAVE = null;
      alert('มีช่องเหตุการณ์ที่เว้นว่างอยู่ กรุณากรอกให้ครบหรือกดปุ่ม × ลบแถวที่ไม่ได้ใช้');
      return;
    }
  }

  const btn = document.getElementById('btnSave');
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> กำลังบันทึก...';

  try {
    const descText = indSel.options[indSel.selectedIndex] ? (indSel.options[indSel.selectedIndex].dataset.desc || '') : '';
    let qId = document.getElementById('qId').value;
    if (!qId) {
      const d = new Date();
      const pad = n => String(n).padStart(2, '0');
      qId = `ES-${String(d.getFullYear()).slice(-2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    }

    const pValRaw = document.getElementById('fPVal').value.trim();
    const rValRaw = document.getElementById('fRVal').value.trim();

    let questionText = document.getElementById('fQText').value.trim();
    let cA = document.getElementById('fCA').value;
    let cB = document.getElementById('fCB').value;
    let cC = document.getElementById('fCC').value;
    let cD = document.getElementById('fCD').value;
    let cE = document.getElementById('fCE').value;
    let correctAns = document.getElementById('fAnswer').value.trim();
    let questionData = {};

    if (isMcqType(qType) && !qType.includes('5 ตัวเลือก')) {
      cE = '';
    }

    if (isScn) {
      const gid = (document.getElementById('fScnGroupId') || {}).value?.trim() || scnGenGroupId();
      const sTitle = (document.getElementById('fScnTitle') || {}).value?.trim() || '';
      const sText = (document.getElementById('fScnText') || {}).value?.trim() || '';
      const sImg = (document.getElementById('fScnImg') || {}).value?.trim() || '';
      const sOrder = Number((document.getElementById('fScnOrder') || {}).value) || 1;
      const sComp = (document.getElementById('fScnCompetency') || {}).value?.trim() || '';
      questionData = {
        scenario_group_id: gid,
        scenario_title: sTitle,
        scenario_text: sText,
        scenario_img: sImg,
        scenario_order: sOrder,
        competency: sComp
      };
      if (KEEP_SCENARIO_AFTER_SAVE) KEEP_SCENARIO_AFTER_SAVE.groupId = gid;
    } else if (isTF) {
      cA = 'ถูก'; cB = 'ผิด'; cC = ''; cD = ''; cE = '';
      correctAns = normalizeTFAnswer(correctAns);
    } else if (isMatch) {
      const leftClean = FORM_MATCH_STATE.left.map(x => String(x || '').trim());
      const rightIndexMap = {};
      const rightClean = [];
      FORM_MATCH_STATE.right.forEach((txt, oldIdx) => {
        const t = String(txt || '').trim();
        if (t) {
          rightIndexMap[oldIdx] = rightClean.length;
          rightClean.push(t);
        }
      });
      const ansClean = leftClean.map((_, lIdx) => {
        const oldR = THAI_RIGHT_LABELS.indexOf(FORM_MATCH_STATE.answers[lIdx]);
        const newR = rightIndexMap[oldR] ?? 0;
        return THAI_RIGHT_LABELS[newR];
      });
      const instr = questionText || 'จงจับคู่ข้อความฝั่งซ้ายกับตัวเลือกฝั่งขวาให้สัมพันธ์กัน';
      questionText = composeMatchingQuestionText(instr, leftClean);
      cA = rightClean[0] || '';
      cB = rightClean[1] || '';
      cC = rightClean[2] || '';
      cD = rightClean[3] || '';
      cE = rightClean[4] || '';
      correctAns = formatMatchingAnswerString(ansClean, rightClean.length);
      questionData = {
        instruction: instr,
        match_left: leftClean,
        match_right: rightClean,
        match_answers: ansClean
      };
    } else if (isOrder) {
      const itemsClean = FORM_ORDER_STATE.items.map(x => String(x || '').trim());
      const orderClean = normalizeOrderSequence(FORM_ORDER_STATE.correctOrder, itemsClean.length);
      const instr = questionText || 'จงเรียงลำดับเหตุการณ์หรือขั้นตอนต่อไปนี้ให้ถูกต้อง';
      const dir = ((document.getElementById('fOrderDirection') || {}).value || 'จากก่อนไปหลัง (เก่า → ใหม่)').trim();
      questionText = composeOrderingQuestionText(instr, dir, itemsClean);
      cA = itemsClean[0] || '';
      cB = itemsClean[1] || '';
      cC = itemsClean[2] || '';
      cD = itemsClean[3] || '';
      cE = itemsClean[4] || '';
      correctAns = formatOrderAnswerString(orderClean);
      questionData = {
        instruction: instr,
        order_direction: dir,
        order_items: itemsClean,
        correct_order: orderClean
      };
    }

    const row = {
      question_id: qId,
      course_type: document.getElementById('fCourseType').value,
      grade_level: document.getElementById('fGrade').value,
      standard_code: indSel.value,
      indicator_text: descText,
      bloom_level: document.getElementById('fBloom').value,
      question_type: qType,
      difficulty_level: document.getElementById('fDifficulty').value,
      question_text: questionText,
      question_img: document.getElementById('fQImgData').value.trim(),
      choice_a: cA,
      choice_a_img: isMcqType(qType) ? document.getElementById('fCAImg').value.trim() : '',
      choice_b: cB,
      choice_b_img: isMcqType(qType) ? document.getElementById('fCBImg').value.trim() : '',
      choice_c: cC,
      choice_c_img: isMcqType(qType) ? document.getElementById('fCCImg').value.trim() : '',
      choice_d: cD,
      choice_d_img: isMcqType(qType) ? document.getElementById('fCDImg').value.trim() : '',
      choice_e: cE,
      choice_e_img: (isMcqType(qType) && qType.includes('5 ตัวเลือก')) ? document.getElementById('fCEImg').value.trim() : '',
      correct_answer: correctAns,
      solution_text: document.getElementById('fSolution').value,
      question_data: questionData,
      p_value: pValRaw !== '' ? Number(pValRaw) : null,
      r_value: rValRaw !== '' ? Number(rValRaw) : null,
      status: 'Active',
      updated_at: new Date().toISOString()
    };

    const { error } = await sb.from('questions').upsert(row, { onConflict: 'question_id' });
    if (error) throw error;

    const keep = KEEP_SCENARIO_AFTER_SAVE;
    KEEP_SCENARIO_AFTER_SAVE = null;

    resetForm();
    await loadData();

    if (keep && isScenarioType(keep.qType)) {
      document.getElementById('fCourseType').value = keep.courseType;
      document.getElementById('fGrade').value = keep.grade;
      populateFormIndicators();
      document.getElementById('fIndicator').value = keep.indicatorCode;
      document.getElementById('fBloom').value = keep.bloom;
      document.getElementById('fDifficulty').value = keep.difficulty;
      document.getElementById('fQType').value = keep.qType;
      if (document.getElementById('fScnGroupId')) {
        document.getElementById('fScnGroupId').value = keep.groupId;
        document.getElementById('fScnTitle').value = keep.title;
        document.getElementById('fScnText').value = keep.text;
        document.getElementById('fScnImg').value = keep.img;
        document.getElementById('fScnCompetency').value = keep.competency;
        document.getElementById('fScnOrder').value = String(keep.nextOrder);
      }
      toggleChoicesSection();
      renderLivePreview();
      document.getElementById('fQText').focus();
    } else {
      switchToTab('#tab-bank');
    }
  } catch (err) {
    KEEP_SCENARIO_AFTER_SAVE = null;
    const msg = String(err.message || err);
    if (msg.includes('question_data') || msg.includes('questions_question_type_check')) {
      alert('บันทึกข้อสอบไม่สำเร็จ เนื่องจากตาราง questions ใน Supabase ยังไม่ได้อัปเดตคอลัมน์ question_data (JSONB) หรือชนิดข้อสอบใหม่\nรายละเอียด: ' + msg);
    } else {
      alert('บันทึกข้อสอบไม่สำเร็จ: ' + msg);
    }
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="bi bi-cloud-arrow-up me-1"></i> บันทึกข้อสอบลงฐานข้อมูล';
  }
}

async function updateQuestionStatus(qId, newStatus) {
  const { error } = await sb.from('questions')
    .update({ status: newStatus, updated_at: new Date().toISOString() })
    .eq('question_id', qId);
  if (error) return alert('เกิดข้อผิดพลาด: ' + error.message);
  await loadData();
}

function renderDashboard() {
  const activeQs = QUESTIONS.filter(q => q.status === 'Active');
  document.getElementById('statTotal').textContent = activeQs.length;
  document.getElementById('statAdd').textContent = activeQs.filter(q => q.courseType === 'เพิ่มเติม').length;
  document.getElementById('statBasic').textContent = activeQs.filter(q => q.courseType === 'พื้นฐาน').length;
  document.getElementById('statHOTS').textContent = activeQs.filter(q =>
    q.bloom.startsWith('4.') || q.bloom.startsWith('5.') || q.bloom.startsWith('6.')
  ).length;

  const groups = [
    { label: 'พื้นฐาน ม.4 (โลกและเอกภพ)', c: 'พื้นฐาน', g: 'ม.4' },
    { label: 'พื้นฐาน ม.5 (ธรณีพิบัติภัยและบรรยากาศ)', c: 'พื้นฐาน', g: 'ม.5' },
    { label: 'พื้นฐาน ม.6 (ภูมิอากาศและทบทวน)', c: 'พื้นฐาน', g: 'ม.6' },
    { label: 'เพิ่มเติม ม.4 (สาระโลก ดาราศาสตร์ฯ)', c: 'เพิ่มเติม', g: 'ม.4' },
    { label: 'เพิ่มเติม ม.5 (สาระโลก ดาราศาสตร์ฯ)', c: 'เพิ่มเติม', g: 'ม.5' },
    { label: 'เพิ่มเติม ม.6 (สาระโลก ดาราศาสตร์ฯ)', c: 'เพิ่มเติม', g: 'ม.6' }
  ];
  const blooms = ['1.', '2.', '3.', '4.', '5.', '6.'];
  document.getElementById('bloomMatrixBody').innerHTML = groups.map(grp => {
    const gQs = activeQs.filter(q => q.courseType === grp.c && q.grade === grp.g);
    const cols = blooms.map(b => {
      const cnt = gQs.filter(q => q.bloom.startsWith(b)).length;
      return `<td>${cnt > 0 ? `<span class="badge rounded-pill bg-primary bg-opacity-10 text-primary px-2">${cnt}</span>` : '<span class="text-muted">-</span>'}</td>`;
    }).join('');
    return `<tr><td class="text-start fw-semibold text-dark">${grp.label}</td>${cols}<td class="fw-bold text-primary">${gQs.length}</td></tr>`;
  }).join('');
}

function getFilteredQuestions() {
  const cType = document.getElementById('filterCourse').value;
  const grade = document.getElementById('filterGrade').value;
  const bloom = document.getElementById('filterBloom').value;
  const diff = (document.getElementById('filterDifficulty') || {}).value || '';
  const qt = (document.getElementById('filterQType') || {}).value || '';
  const kw = document.getElementById('filterKeyword').value.trim().toLowerCase();
  const selectedKeys = Array.from(FILTER_CODE_KEYS);

  return QUESTIONS.filter(q => {
    const sc = (typeof getScenarioData === 'function') ? getScenarioData(q) : null;
    const kwMatch = !kw
      || q.qText.toLowerCase().includes(kw)
      || q.indicatorText.toLowerCase().includes(kw)
      || q.code.toLowerCase().includes(kw)
      || (sc && (
        sc.title.toLowerCase().includes(kw) ||
        sc.text.toLowerCase().includes(kw) ||
        sc.competency.toLowerCase().includes(kw)
      ));
    return q.status === 'Active' &&
      (!cType || q.courseType === cType) &&
      gradeMatches(grade, q.grade) &&
      (selectedKeys.length === 0 || selectedKeys.some(k => mfMatchQuestion_(k, q))) &&
      (!bloom || q.bloom === bloom) &&
      (!diff || q.difficulty === diff) &&
      (!qt || (q.qType || '').includes(qt)) &&
      kwMatch;
  });
}

function resetBankFilters() {
  ['filterCourse', 'filterGrade', 'filterBloom', 'filterDifficulty', 'filterQType', 'filterKeyword']
    .forEach(id => { document.getElementById(id).value = ''; });
  FILTER_CODE_KEYS.clear();
  updateFilterIndicators();
  renderBank();
}

function addScenarioGroupToCart(groupId) {
  const members = QUESTIONS
    .filter(q => q.status === 'Active' && getScenarioData(q)?.groupId === groupId)
    .sort((a, b) => (getScenarioData(a)?.order || 1) - (getScenarioData(b)?.order || 1));
  if (!members.length) return alert('ไม่พบข้อสอบในกลุ่มสถานการณ์นี้');
  let added = 0;
  members.forEach(q => {
    if (!EXAM_CART.includes(q.id)) {
      EXAM_CART.push(q.id);
      added++;
    }
  });
  syncCartBadges();
  renderBank();
  renderExamSet();
  alert(`เพิ่มข้อสอบกลุ่มสถานการณ์ครบทั้ง ${members.length} ข้อ (เพิ่มใหม่ ${added} ข้อ) เรียบร้อยแล้ว`);
}

function renderBank() {
  const list = getFilteredQuestions();
  document.getElementById('filterMatchCount').textContent = list.length;

  const container = document.getElementById('bankListContainer');
  if (list.length === 0) {
    container.innerHTML = `<div class="card-modern p-5 text-center text-muted">
    <i class="bi bi-inbox fs-1 d-block mb-2 opacity-50"></i>
    ไม่พบข้อสอบที่ตรงกับเงื่อนไขการค้นหา
  </div>`;
    return;
  }

  container.innerHTML = list.map(q => {
    const inCart = EXAM_CART.includes(q.id);
    const dispAns = normalizeChoiceAnswer(q.answer, q.qType);
    const sc = (typeof getScenarioData === 'function') ? getScenarioData(q) : null;
    const scBanner = (sc && sc.groupId) ? `
    <div class="scenario-box-preview py-2 px-3 mb-2">
      <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
        <span class="small fw-bold text-primary">
          <i class="bi bi-layers-fill me-1"></i>กลุ่ม: ${oeEsc(sc.title || sc.groupId)} (ข้อที่ ${sc.order})
        </span>
        <button type="button" class="btn btn-sm btn-outline-info py-0 px-2"
          onclick="addScenarioGroupToCart('${oeEsc(sc.groupId)}')">
          <i class="bi bi-cart-plus me-1"></i>เพิ่มทั้งกลุ่มสถานการณ์เข้าชุด
        </button>
      </div>
      ${sc.competency ? `<div class="small text-muted mt-1">สมรรถนะ: ${oeEsc(sc.competency)}</div>` : ''}
      ${sc.text ? `<details class="small mt-1"><summary style="cursor:pointer;" class="text-secondary">ดูเนื้อหาสถานการณ์</summary><div class="mt-1 text-dark">${formatMathText(sc.text)}${sc.img ? `<div class="mt-2"><img src="${oeEsc(sc.img)}" class="q-img-thumb"></div>` : ''}</div></details>` : ''}
    </div>` : '';

    let stemHtml = `<div class="fw-semibold">${formatMathText(q.qText)}</div>`;
    let bodyHtml = '';

    if (isMcqType(q.qType)) {
      bodyHtml = `<div class="row g-2 mb-2">
      <div class="col-md-6"><div class="choice-pill"><strong>1.</strong> ${formatMathText(q.cA)} ${q.cAImg ? `<img src="${q.cAImg}" class="choice-img-thumb">` : ''}</div></div>
      <div class="col-md-6"><div class="choice-pill"><strong>2.</strong> ${formatMathText(q.cB)} ${q.cBImg ? `<img src="${q.cBImg}" class="choice-img-thumb">` : ''}</div></div>
      <div class="col-md-6"><div class="choice-pill"><strong>3.</strong> ${formatMathText(q.cC)} ${q.cCImg ? `<img src="${q.cCImg}" class="choice-img-thumb">` : ''}</div></div>
      <div class="col-md-6"><div class="choice-pill"><strong>4.</strong> ${formatMathText(q.cD)} ${q.cDImg ? `<img src="${q.cDImg}" class="choice-img-thumb">` : ''}</div></div>
      ${(q.qType.includes('5 ตัวเลือก') || q.cE || q.cEImg) ? `<div class="col-md-6"><div class="choice-pill"><strong>5.</strong> ${formatMathText(q.cE)} ${q.cEImg ? `<img src="${q.cEImg}" class="choice-img-thumb">` : ''}</div></div>` : ''}
    </div>`;
    } else if (isTFType(q.qType)) {
      bodyHtml = `<div class="d-flex gap-2 mb-2">
      <span class="choice-pill py-1 px-3 ${dispAns === 'ถูก' ? 'border-success bg-success bg-opacity-10 text-success fw-semibold' : ''}">✓ ถูก</span>
      <span class="choice-pill py-1 px-3 ${dispAns === 'ผิด' ? 'border-danger bg-danger bg-opacity-10 text-danger fw-semibold' : ''}">✗ ผิด</span>
    </div>`;
    } else if (isMatchType(q.qType)) {
      const md = getStructuredMatchData(q);
      stemHtml = `<div class="fw-semibold">${formatMathText(md.instruction)}</div>`;
      const maxR = Math.max(md.left.length, md.right.length);
      let rows = '';
      for (let i = 0; i < maxR; i++) {
        rows += `<tr>
        <td style="width:50%;">${md.left[i] ? `<strong>${i + 1}.</strong> ${formatMathText(md.left[i])}` : ''}</td>
        <td style="width:50%;">${md.right[i] ? `<strong>${THAI_RIGHT_LABELS[i]}.</strong> ${formatMathText(md.right[i])}` : ''}</td>
      </tr>`;
      }
      bodyHtml = `<div class="mb-2"><table class="q-match-preview-table"><thead><tr><th>ฝั่งซ้าย (${md.left.length} ข้อ)</th><th>ฝั่งขวา (${md.right.length} ตัวเลือก)</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    } else if (isOrderType(q.qType)) {
      const od = getStructuredOrderData(q);
      stemHtml = `<div class="fw-semibold">${formatMathText(od.instruction)}</div>` +
        (od.direction ? `<div class="small text-primary mt-1"><i class="bi bi-arrow-down-up me-1"></i>${formatMathText(od.direction)}</div>` : '');
      bodyHtml = `<div class="row g-2 mb-2">` + od.items.map((txt, i) =>
        `<div class="col-md-6"><div class="choice-pill"><strong>${THAI_RIGHT_LABELS[i]}.</strong> ${formatMathText(txt)}</div></div>`
      ).join('') + `</div>`;
    }

    return `
  <div class="question-item-card ${inCart ? 'in-cart' : ''}">
    <div class="d-flex justify-content-between align-items-start mb-2 flex-wrap gap-2">
      <div class="d-flex flex-wrap align-items-center gap-1">
        <span class="badge bg-dark">${q.id}</span>
        ${getQTypeBadgeHtml(q.qType)}
        <span class="badge badge-indicator">${q.courseType} ${q.grade} · ${q.code}</span>
        <span class="badge badge-bloom">${q.bloom}</span>
        <span class="badge bg-light text-secondary border">${q.difficulty} ${q.pVal ? `(p=${q.pVal}, r=${q.rVal})` : ''}</span>
      </div>
      <div class="d-flex gap-1">
        <button class="btn btn-sm ${inCart ? 'btn-success' : 'btn-outline-primary'} fw-semibold" onclick="toggleCart('${q.id}')">
          <i class="bi ${inCart ? 'bi-check2-circle' : 'bi-plus-circle'}"></i> ${inCart ? 'เลือกออกสอบแล้ว' : 'เลือกออกสอบ'}
        </button>
        <button class="btn btn-sm btn-light border" onclick="editQuestion('${q.id}')" title="แก้ไข"><i class="bi bi-pencil"></i></button>
        <button class="btn btn-sm btn-light border text-danger" onclick="moveToTrash('${q.id}')" title="ย้ายไปถังขยะ"><i class="bi bi-trash"></i></button>
      </div>
    </div>
    <div class="text-muted small mb-2"><i class="bi bi-bookmark-check text-primary me-1"></i>${formatMathText(q.indicatorText)}</div>
    ${scBanner}
    <div class="q-stem-box mb-2">
      ${stemHtml}
      ${q.qImg ? `<img src="${q.qImg}" class="q-img-thumb">` : ''}
    </div>
    ${bodyHtml}
    <details class="small">
      <summary class="fw-semibold text-success" style="cursor:pointer;">ดูเฉลยและคำอธิบาย (คำตอบ: ${formatMathText(dispAns)})</summary>
      <div class="p-2 px-3 mt-2 bg-success bg-opacity-10 rounded-3 border border-success border-opacity-25 text-dark">${formatMathText(q.solution || '-')}</div>
    </details>
  </div>`;
  }).join('');
  typesetMath([container]);
}

function editQuestion(qId) {
  const q = QUESTIONS.find(x => x.id === qId);
  if (!q) return;
  document.getElementById('qId').value = q.id;
  document.getElementById('fCourseType').value = q.courseType;
  document.getElementById('fGrade').value = q.grade;
  populateFormIndicators();
  const indSel = document.getElementById('fIndicator');
  if (q.code && !Array.from(indSel.options).some(o => o.value === q.code)) {
    const opt = document.createElement('option');
    opt.value = q.code;
    opt.dataset.desc = q.indicatorText || '';
    opt.textContent = `[${q.code}] ${q.indicatorText || ''}`;
    indSel.appendChild(opt);
  }
  indSel.value = q.code;
  document.getElementById('fBloom').value = q.bloom;

  const qtSel = document.getElementById('fQType');
  if (q.qType && !Array.from(qtSel.options).some(o => o.value === q.qType)) {
    const opt = document.createElement('option');
    opt.value = q.qType; opt.textContent = q.qType;
    qtSel.appendChild(opt);
  }
  qtSel.value = q.qType;

  // โหลดข้อมูลกลุ่มสถานการณ์ก่อน toggleChoicesSection เพื่อไม่ให้สร้างรหัสกลุ่มใหม่ทับ
  if (isScenarioType(q.qType)) {
    const sc = getScenarioData(q) || {};
    if (document.getElementById('fScnGroupId')) {
      document.getElementById('fScnGroupId').value = sc.groupId || scnGenGroupId();
      document.getElementById('fScnOrder').value = String(sc.order || 1);
      document.getElementById('fScnTitle').value = sc.title || '';
      document.getElementById('fScnCompetency').value = sc.competency || '';
      document.getElementById('fScnText').value = sc.text || '';
      document.getElementById('fScnImg').value = sc.img || '';
    }
    if (typeof scnPopulateGroupSelect === 'function') {
      scnPopulateGroupSelect(sc.groupId || '');
    }
  }

  // เตรียมข้อมูลเฉพาะสำหรับ จับคู่ / เรียงลำดับ ก่อน toggleChoicesSection
  if (isMatchType(q.qType)) {
    const md = getStructuredMatchData(q);
    FORM_MATCH_STATE = {
      left: md.left.length >= 2 ? md.left : ['', ''],
      right: md.right.length >= 2 ? md.right : ['', ''],
      answers: md.answers.length >= 2 ? md.answers : ['ก', 'ข']
    };
    document.getElementById('fQText').value = md.instruction;
  } else if (isOrderType(q.qType)) {
    const od = getStructuredOrderData(q);
    FORM_ORDER_STATE = {
      items: od.items.length >= 3 ? od.items : ['', '', ''],
      correctOrder: od.correctOrder
    };
    document.getElementById('fOrderDirection').value = od.direction;
    document.getElementById('fQText').value = od.instruction;
  } else {
    document.getElementById('fQText').value = q.qText;
  }

  document.getElementById('fDifficulty').value = q.difficulty;
  document.getElementById('fPVal').value = q.pVal;
  document.getElementById('fRVal').value = q.rVal;
  document.getElementById('fQImgData').value = q.qImg;
  document.getElementById('fCA').value = q.cA; document.getElementById('fCAImg').value = q.cAImg;
  document.getElementById('fCB').value = q.cB; document.getElementById('fCBImg').value = q.cBImg;
  document.getElementById('fCC').value = q.cC; document.getElementById('fCCImg').value = q.cCImg;
  document.getElementById('fCD').value = q.cD; document.getElementById('fCDImg').value = q.cDImg;
  document.getElementById('fCE').value = q.cE; document.getElementById('fCEImg').value = q.cEImg;
  document.getElementById('fAnswer').value = normalizeChoiceAnswer(q.answer, q.qType);
  document.getElementById('fSolution').value = q.solution;

  toggleChoicesSection();
  if (isTFType(q.qType)) setTFAnswer(q.answer);
  document.getElementById('formTitle').innerHTML = `<i class="bi bi-pencil-square text-primary me-2"></i>แก้ไขข้อสอบ ${q.id}`;
  renderLivePreview();
  switchToTab('#tab-form');
}

function moveToTrash(qId) {
  if (!confirm('ย้ายข้อสอบ ' + qId + ' ไปยังถังขยะใช่หรือไม่?')) return;
  updateQuestionStatus(qId, 'Trash');
}
function restoreQuestion(qId) { updateQuestionStatus(qId, 'Active'); }
function permanentDelete(qId) {
  if (!confirm('ยืนยันลบข้อสอบ ' + qId + ' ถาวร?')) return;
  updateQuestionStatus(qId, 'Deleted');
}

function renderTrash() {
  const trashed = QUESTIONS.filter(q => q.status === 'Trash');
  const container = document.getElementById('trashListContainer');
  if (trashed.length === 0) {
    container.innerHTML = '<div class="text-muted text-center py-4">ไม่มีข้อสอบในถังขยะ</div>';
    return;
  }
  container.innerHTML = trashed.map(q => `
  <div class="d-flex justify-content-between align-items-center border-bottom py-2 gap-2">
    <div>
      <span class="badge bg-secondary me-2">${q.id}</span>
      <strong>[${q.code}]</strong> ${formatMathText(q.qText.substring(0, 90))}...
    </div>
    <div class="text-nowrap">
      <button class="btn btn-sm btn-outline-success me-1" onclick="restoreQuestion('${q.id}')">กู้คืน</button>
      <button class="btn btn-sm btn-danger" onclick="permanentDelete('${q.id}')">ลบถาวร</button>
    </div>
  </div>`).join('');
}

/* ==================== หน่วงการเรนเดอร์ขณะพิมพ์เร็วๆ ==================== */
const renderBankDebounced = debounce(() => renderBank(), 200);
const renderLivePreviewDebounced = debounce(() => renderLivePreview(), 250);