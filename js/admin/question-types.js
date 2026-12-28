/* ==================== ตัวช่วยจัดการชนิดข้อสอบทุกรูปแบบ (ตรงสคีมา ai-generator.html) ==================== */
const THAI_RIGHT_LABELS = ['ก', 'ข', 'ค', 'ง', 'จ', 'ฉ', 'ช', 'ซ', 'ฌ', 'ญ', 'ฎ', 'ฏ', 'ฐ', 'ฑ', 'ฒ', 'ณ', 'ด', 'ต', 'ถ', 'ท'];

function isMcqType(qType) { return String(qType || '').includes('ปรนัย'); }
function isTFType(qType) { return String(qType || '').includes('ถูก'); }
function isMatchType(qType) { return String(qType || '').includes('จับคู่'); }
function isOrderType(qType) { return String(qType || '').includes('เรียง'); }
function isEssayType(qType) { return String(qType || '').includes('อัตนัย') || String(qType || '').includes('เติมคำ'); }
function isAutoGradableType(qType) { return !isEssayType(qType); }

function isScenarioType(qType) {
  return String(qType || '').includes('สถานการณ์');
}

function getScenarioData(q) {
  const qd = (q && q.questionData && typeof q.questionData === 'object')
    ? q.questionData
    : (q && q.question_data && typeof q.question_data === 'object' ? q.question_data : {});
  const groupId = String(qd.scenario_group_id || '').trim();
  if (!groupId && !isScenarioType(q?.qType || q?.question_type)) return null;
  return {
    groupId,
    title: String(qd.scenario_title || '').trim(),
    text: String(qd.scenario_text || '').trim(),
    img: String(qd.scenario_img || '').trim(),
    order: Number(qd.scenario_order) || 1,
    competency: String(qd.competency || '').trim()
  };
}

function getQTypeBadgeHtml(qType) {
  const t = String(qType || '');
  if (isScenarioType(t)) return `<span class="badge badge-qtype-scenario"><i class="bi bi-layers-fill me-1"></i>${oeEsc(t)}</span>`;
  if (isTFType(t)) return '<span class="badge badge-qtype-tf"><i class="bi bi-check2-square me-1"></i>ถูก-ผิด</span>';
  if (isMatchType(t)) return '<span class="badge badge-qtype-match"><i class="bi bi-diagram-2 me-1"></i>จับคู่</span>';
  if (isOrderType(t)) return '<span class="badge badge-qtype-order"><i class="bi bi-list-ol me-1"></i>เรียงลำดับเหตุการณ์</span>';
  if (isEssayType(t)) return '<span class="badge badge-qtype-essay"><i class="bi bi-pencil-square me-1"></i>อัตนัย</span>';
  return `<span class="badge badge-qtype-mcq"><i class="bi bi-ui-radios me-1"></i>${oeEsc(t || 'ปรนัย')}</span>`;
}

function normalizeTFAnswer(rawAns) {
  const s = String(rawAns || '').trim().toLowerCase();
  if (s === 'ผิด' || s === 'false' || s === 'f' || s === '2' || s === 'ข' || s === '0') return 'ผิด';
  return 'ถูก';
}

function normalizeMatchLetter(raw, maxCount = THAI_RIGHT_LABELS.length) {
  const cap = Math.max(1, Math.min(THAI_RIGHT_LABELS.length, maxCount || THAI_RIGHT_LABELS.length));
  const s = String(raw || '').trim();
  const tIdx = THAI_RIGHT_LABELS.indexOf(s);
  if (tIdx >= 0) return THAI_RIGHT_LABELS[Math.min(tIdx, cap - 1)];
  const upper = s.toUpperCase();
  if (/^[A-T]$/.test(upper)) return THAI_RIGHT_LABELS[Math.min(upper.charCodeAt(0) - 65, cap - 1)];
  if (/^\d+$/.test(s)) return THAI_RIGHT_LABELS[Math.min(Math.max(0, parseInt(s, 10) - 1), cap - 1)];
  return THAI_RIGHT_LABELS[0];
}

function formatMatchingAnswerString(arr, maxCount = THAI_RIGHT_LABELS.length) {
  return (arr || []).map((ans, idx) => `${idx + 1}-${normalizeMatchLetter(ans, maxCount)}`).join(', ');
}

function composeMatchingQuestionText(instruction, leftItems) {
  const head = (instruction || 'จงจับคู่ข้อความฝั่งซ้ายกับตัวเลือกฝั่งขวาให้สัมพันธ์กัน').trim();
  const lines = (leftItems || [])
    .map((t, i) => `${i + 1}. ${String(t || '').trim()}`)
    .filter(l => l.replace(/^\d+\.\s*/, '').length > 0);
  return lines.length ? `${head}\n${lines.join('\n')}` : head;
}

function normalizeOrderSequence(rawOrder, itemCount) {
  const n = Math.max(1, Math.min(THAI_RIGHT_LABELS.length, itemCount || 4));
  let tokens = [];
  if (Array.isArray(rawOrder)) {
    tokens = rawOrder;
  } else if (typeof rawOrder === 'string' && rawOrder.trim()) {
    tokens = rawOrder.split(/[→\->,\s]+/).filter(Boolean);
  }
  const parsed = [];
  const seen = new Set();
  tokens.forEach(tok => {
    const s = String(tok || '').trim();
    let num = null;
    if (/^\d+$/.test(s)) {
      num = parseInt(s, 10);
    } else {
      const tIdx = THAI_RIGHT_LABELS.indexOf(s);
      if (tIdx >= 0) num = tIdx + 1;
      else if (/^[A-Ta-t]$/.test(s)) num = s.toUpperCase().charCodeAt(0) - 64;
    }
    if (num != null && num >= 1 && num <= n && !seen.has(num)) {
      seen.add(num);
      parsed.push(num);
    }
  });
  for (let i = 1; i <= n; i++) {
    if (!seen.has(i)) parsed.push(i);
  }
  return parsed;
}

function formatOrderAnswerString(correctOrder) {
  return (correctOrder || [])
    .map(num => THAI_RIGHT_LABELS[Math.max(0, Math.min(THAI_RIGHT_LABELS.length - 1, Number(num) - 1))])
    .join(' → ');
}

function composeOrderingQuestionText(instruction, direction, orderItems) {
  const head = (instruction || 'จงเรียงลำดับเหตุการณ์หรือขั้นตอนต่อไปนี้ให้ถูกต้อง').trim();
  const dir = String(direction || '').trim();
  const title = dir ? `${head} (${dir})` : head;
  const lines = (orderItems || [])
    .map((t, i) => `${THAI_RIGHT_LABELS[i] || (i + 1)}. ${String(t || '').trim()}`)
    .filter(l => l.replace(/^[^.]+\.\s*/, '').length > 0);
  return lines.length ? `${title}\n${lines.join('\n')}` : title;
}

function getStructuredMatchData(q) {
  const qd = (q && q.questionData && typeof q.questionData === 'object') ? q.questionData : {};
  let left = Array.isArray(qd.match_left) ? qd.match_left.map(x => String(x || '').trim()).filter(Boolean) : [];
  let right = Array.isArray(qd.match_right) ? qd.match_right.map(x => String(x || '').trim()).filter(Boolean) : [];
  let instruction = String(qd.instruction || '').trim();

  if (!left.length && q && q.qText) {
    const lines = String(q.qText).split('\n').map(l => l.trim()).filter(Boolean);
    const parsedLeft = [];
    lines.forEach((line, idx) => {
      if (/^\d+\.\s+/.test(line)) parsedLeft.push(line.replace(/^\d+\.\s+/, '').trim());
      else if (idx === 0 && !instruction) instruction = line;
    });
    left = parsedLeft;
  }
  if (!instruction) instruction = 'จงจับคู่ข้อความฝั่งซ้ายกับตัวเลือกฝั่งขวาให้สัมพันธ์กัน';
  if (!right.length && q) {
    right = [q.cA, q.cB, q.cC, q.cD, q.cE].map(x => String(x || '').trim()).filter(Boolean);
  }

  let answers = Array.isArray(qd.match_answers) ? qd.match_answers.map(a => normalizeMatchLetter(a, right.length || 5)) : [];
  if (!answers.length && q && q.answer) {
    const pairs = String(q.answer).split(',');
    pairs.forEach(p => {
      const m = p.trim().match(/^(\d+)\s*[-:=]\s*(.+)$/);
      if (m) answers[parseInt(m[1], 10) - 1] = normalizeMatchLetter(m[2], right.length || 5);
    });
  }
  while (answers.length < left.length) answers.push(THAI_RIGHT_LABELS[Math.min(answers.length, Math.max(0, right.length - 1))]);
  if (answers.length > left.length) answers = answers.slice(0, left.length);

  return { instruction, left, right, answers };
}

function getStructuredOrderData(q) {
  const qd = (q && q.questionData && typeof q.questionData === 'object') ? q.questionData : {};
  let items = Array.isArray(qd.order_items) ? qd.order_items.map(x => String(x || '').trim()).filter(Boolean) : [];
  let instruction = String(qd.instruction || '').trim();
  let direction = String(qd.order_direction || '').trim();

  if (!items.length && q && q.qText) {
    const lines = String(q.qText).split('\n').map(l => l.trim()).filter(Boolean);
    const parsedItems = [];
    lines.forEach((line, idx) => {
      if (/^[ก-ทA-T\d]+\.\s+/.test(line)) parsedItems.push(line.replace(/^[ก-ทA-T\d]+\.\s+/, '').trim());
      else if (idx === 0 && !instruction) instruction = line;
    });
    items = parsedItems;
  }
  if (!items.length && q) {
    items = [q.cA, q.cB, q.cC, q.cD, q.cE].map(x => String(x || '').trim()).filter(Boolean);
  }
  if (!instruction) instruction = 'จงเรียงลำดับเหตุการณ์หรือขั้นตอนต่อไปนี้ให้ถูกต้อง';
  if (!direction) direction = 'จากก่อนไปหลัง (เก่า → ใหม่)';

  const correctOrder = normalizeOrderSequence(qd.correct_order || (q ? q.answer : ''), items.length || 4);
  return { instruction, direction, items, correctOrder };
}

function normalizeChoiceAnswer(ans, qType) {
  if (ans == null || ans === '') return '';
  if (isMcqType(qType)) {
    const mapOld = { 'ก': '1', 'ก.': '1', 'ข': '2', 'ข.': '2', 'ค': '3', 'ค.': '3', 'ง': '4', 'ง.': '4', 'จ': '5', 'จ.': '5' };
    const trimmed = String(ans).trim();
    if (mapOld[trimmed]) return mapOld[trimmed];
  } else if (isTFType(qType)) {
    return normalizeTFAnswer(ans);
  }
  return String(ans);
}

/* ==================== สถานะและฟังก์ชัน Editor ข้อสอบ ถูก-ผิด / จับคู่ / เรียงลำดับ ==================== */
let FORM_MATCH_STATE = {
  left: ['', '', '', ''],
  right: ['', '', '', '', ''],
  answers: ['ก', 'ข', 'ค', 'ง']
};
let FORM_ORDER_STATE = {
  items: ['', '', '', ''],
  correctOrder: [1, 2, 3, 4]
};

function setTFAnswer(val) {
  const norm = normalizeTFAnswer(val);
  document.getElementById('fAnswer').value = norm;
  const btnT = document.getElementById('btnTFTrue');
  const btnF = document.getElementById('btnTFFalse');
  if (btnT && btnF) {
    btnT.classList.toggle('active-true', norm === 'ถูก');
    btnF.classList.toggle('active-false', norm === 'ผิด');
  }
  renderLivePreview();
}

function syncMatchingAnswerField() {
  const ansStr = formatMatchingAnswerString(FORM_MATCH_STATE.answers, FORM_MATCH_STATE.right.length);
  const sumEl = document.getElementById('matchAnswerSummary');
  if (sumEl) sumEl.textContent = ansStr || '-';
  if (isMatchType(document.getElementById('fQType').value)) {
    document.getElementById('fAnswer').value = ansStr;
  }
}

function renderMatchingEditor() {
  const leftBox = document.getElementById('matchLeftContainer');
  const rightBox = document.getElementById('matchRightContainer');
  if (!leftBox || !rightBox) return;

  const rLen = Math.max(1, FORM_MATCH_STATE.right.length);
  const letterOpts = THAI_RIGHT_LABELS.slice(0, rLen);

  leftBox.innerHTML = FORM_MATCH_STATE.left.map((txt, idx) => {
    const curAns = normalizeMatchLetter(FORM_MATCH_STATE.answers[idx] || 'ก', rLen);
    FORM_MATCH_STATE.answers[idx] = curAns;
    return `<div class="match-row-item">
    <span class="match-index-pill">${idx + 1}</span>
    <input type="text" class="form-control form-control-sm" value="${oeEsc(txt)}" placeholder="ข้อความฝั่งซ้ายข้อที่ ${idx + 1} (รองรับ $...$)" oninput="matchUpdateLeft(${idx}, this.value)">
    <select class="form-select form-select-sm" style="width:70px;flex-shrink:0;" title="เลือกตัวอักษรเฉลยฝั่งขวา" onchange="matchUpdateAnswer(${idx}, this.value)">
      ${letterOpts.map(l => `<option value="${l}" ${l === curAns ? 'selected' : ''}>${l}</option>`).join('')}
    </select>
    <button type="button" class="btn btn-sm btn-light border text-danger px-2" onclick="matchRemoveLeft(${idx})" ${FORM_MATCH_STATE.left.length <= 2 ? 'disabled' : ''} title="ลบแถว">&times;</button>
  </div>`;
  }).join('');

  rightBox.innerHTML = FORM_MATCH_STATE.right.map((txt, idx) => {
    const lbl = THAI_RIGHT_LABELS[idx] || String(idx + 1);
    return `<div class="match-row-item">
    <span class="match-right-pill">${lbl}</span>
    <input type="text" class="form-control form-control-sm" value="${oeEsc(txt)}" placeholder="ตัวเลือกฝั่งขวา ${lbl} (รองรับ $...$)" oninput="matchUpdateRight(${idx}, this.value)">
    <button type="button" class="btn btn-sm btn-light border text-danger px-2" onclick="matchRemoveRight(${idx})" ${FORM_MATCH_STATE.right.length <= 2 ? 'disabled' : ''} title="ลบตัวเลือก">&times;</button>
  </div>`;
  }).join('');

  syncMatchingAnswerField();
}

function matchUpdateLeft(idx, val) {
  FORM_MATCH_STATE.left[idx] = val;
  renderLivePreview();
}
function matchUpdateRight(idx, val) {
  FORM_MATCH_STATE.right[idx] = val;
  renderLivePreview();
}
function matchUpdateAnswer(idx, letter) {
  FORM_MATCH_STATE.answers[idx] = letter;
  syncMatchingAnswerField();
  renderLivePreview();
}
function matchAddLeft() {
  if (FORM_MATCH_STATE.left.length >= THAI_RIGHT_LABELS.length) return alert('เพิ่มได้สูงสุด ' + THAI_RIGHT_LABELS.length + ' ข้อ');
  FORM_MATCH_STATE.left.push('');
  const nextLetter = THAI_RIGHT_LABELS[Math.min(FORM_MATCH_STATE.left.length - 1, FORM_MATCH_STATE.right.length - 1)];
  FORM_MATCH_STATE.answers.push(nextLetter);
  renderMatchingEditor();
  renderLivePreview();
}
function matchRemoveLeft(idx) {
  if (FORM_MATCH_STATE.left.length <= 2) return;
  FORM_MATCH_STATE.left.splice(idx, 1);
  FORM_MATCH_STATE.answers.splice(idx, 1);
  renderMatchingEditor();
  renderLivePreview();
}
function matchAddRight() {
  if (FORM_MATCH_STATE.right.length >= THAI_RIGHT_LABELS.length) return alert('เพิ่มตัวเลือกได้สูงสุด ' + THAI_RIGHT_LABELS.length + ' ตัวเลือก (ก–ท)');
  FORM_MATCH_STATE.right.push('');
  renderMatchingEditor();
  renderLivePreview();
}
function matchRemoveRight(idx) {
  if (FORM_MATCH_STATE.right.length <= 2) return;
  FORM_MATCH_STATE.right.splice(idx, 1);
  FORM_MATCH_STATE.answers = FORM_MATCH_STATE.answers.map(a => {
    const oldIdx = THAI_RIGHT_LABELS.indexOf(a);
    if (oldIdx === idx) return THAI_RIGHT_LABELS[0];
    if (oldIdx > idx) return THAI_RIGHT_LABELS[oldIdx - 1];
    return a;
  });
  renderMatchingEditor();
  renderLivePreview();
}

function setOrderDirection(dir) {
  document.getElementById('fOrderDirection').value = dir;
  renderLivePreview();
}

function syncOrderingAnswerField() {
  FORM_ORDER_STATE.correctOrder = normalizeOrderSequence(FORM_ORDER_STATE.correctOrder, FORM_ORDER_STATE.items.length);
  const ansStr = formatOrderAnswerString(FORM_ORDER_STATE.correctOrder);
  const sumEl = document.getElementById('orderAnswerSummary');
  if (sumEl) sumEl.textContent = ansStr || '-';
  if (isOrderType(document.getElementById('fQType').value)) {
    document.getElementById('fAnswer').value = ansStr;
  }
}

function renderOrderingEditor() {
  const itemsBox = document.getElementById('orderItemsContainer');
  const seqBox = document.getElementById('orderSequenceContainer');
  if (!itemsBox || !seqBox) return;

  FORM_ORDER_STATE.correctOrder = normalizeOrderSequence(FORM_ORDER_STATE.correctOrder, FORM_ORDER_STATE.items.length);

  itemsBox.innerHTML = FORM_ORDER_STATE.items.map((txt, idx) => {
    const lbl = THAI_RIGHT_LABELS[idx] || String(idx + 1);
    return `<div class="order-row-item">
    <span class="order-letter-pill">${lbl}</span>
    <input type="text" class="form-control form-control-sm" value="${oeEsc(txt)}" placeholder="เหตุการณ์ / ขั้นตอน ${lbl} (รองรับ $...$)" oninput="orderUpdateItem(${idx}, this.value)">
    <button type="button" class="btn btn-sm btn-light border text-danger px-2" onclick="orderRemoveItem(${idx})" ${FORM_ORDER_STATE.items.length <= 3 ? 'disabled' : ''} title="ลบเหตุการณ์">&times;</button>
  </div>`;
  }).join('');

  seqBox.innerHTML = FORM_ORDER_STATE.correctOrder.map((oneBasedNum, pos) => {
    const itemIdx = oneBasedNum - 1;
    const lbl = THAI_RIGHT_LABELS[itemIdx] || String(oneBasedNum);
    const previewTxt = String(FORM_ORDER_STATE.items[itemIdx] || '').trim() || `(เหตุการณ์ ${lbl})`;
    return `<div class="order-seq-chip">
    <div class="d-flex align-items-center gap-2 text-truncate" style="min-width:0;">
      <span class="badge bg-success rounded-pill">${pos + 1}</span>
      <span class="order-letter-pill" style="min-width:24px;height:24px;font-size:12px;">${lbl}</span>
      <span class="small text-truncate" title="${oeEsc(previewTxt)}">${oeEsc(previewTxt)}</span>
    </div>
    <div class="btn-group btn-group-sm flex-shrink-0">
      <button type="button" class="btn btn-light border py-0 px-1" onclick="orderMoveSeq(${pos}, -1)" ${pos === 0 ? 'disabled' : ''}><i class="bi bi-arrow-up"></i></button>
      <button type="button" class="btn btn-light border py-0 px-1" onclick="orderMoveSeq(${pos}, 1)" ${pos === FORM_ORDER_STATE.correctOrder.length - 1 ? 'disabled' : ''}><i class="bi bi-arrow-down"></i></button>
    </div>
  </div>`;
  }).join('');

  syncOrderingAnswerField();
}

function orderUpdateItem(idx, val) {
  FORM_ORDER_STATE.items[idx] = val;
  // อัปเดตข้อความตัวอย่างในช่องลำดับเฉลยโดยไม่ทำให้เสียโฟกัสช่องกรอก
  const seqBox = document.getElementById('orderSequenceContainer');
  if (seqBox) {
    FORM_ORDER_STATE.correctOrder.forEach((oneBasedNum, pos) => {
      if (oneBasedNum - 1 === idx) {
        const chip = seqBox.children[pos];
        if (chip) {
          const txtSpan = chip.querySelector('.small.text-truncate');
          const lbl = THAI_RIGHT_LABELS[idx] || String(idx + 1);
          const pTxt = String(val || '').trim() || `(เหตุการณ์ ${lbl})`;
          if (txtSpan) { txtSpan.textContent = pTxt; txtSpan.title = pTxt; }
        }
      }
    });
  }
  renderLivePreview();
}

function orderAddItem() {
  if (FORM_ORDER_STATE.items.length >= THAI_RIGHT_LABELS.length) return alert('เพิ่มได้สูงสุด ' + THAI_RIGHT_LABELS.length + ' เหตุการณ์');
  FORM_ORDER_STATE.items.push('');
  FORM_ORDER_STATE.correctOrder.push(FORM_ORDER_STATE.items.length);
  renderOrderingEditor();
  renderLivePreview();
}

function orderRemoveItem(idx) {
  if (FORM_ORDER_STATE.items.length <= 3) return;
  FORM_ORDER_STATE.items.splice(idx, 1);
  const removedOneBased = idx + 1;
  FORM_ORDER_STATE.correctOrder = FORM_ORDER_STATE.correctOrder
    .filter(n => n !== removedOneBased)
    .map(n => (n > removedOneBased ? n - 1 : n));
  renderOrderingEditor();
  renderLivePreview();
}

function orderMoveSeq(pos, dir) {
  const target = pos + dir;
  if (target < 0 || target >= FORM_ORDER_STATE.correctOrder.length) return;
  [FORM_ORDER_STATE.correctOrder[pos], FORM_ORDER_STATE.correctOrder[target]] =
    [FORM_ORDER_STATE.correctOrder[target], FORM_ORDER_STATE.correctOrder[pos]];
  renderOrderingEditor();
  renderLivePreview();
}

function orderShuffleItems() {
  const n = FORM_ORDER_STATE.items.length;
  if (n < 2) return;
  const perm = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  const newItems = perm.map(oldIdx => FORM_ORDER_STATE.items[oldIdx]);
  const oldToNew = {};
  perm.forEach((oldIdx, newIdx) => { oldToNew[oldIdx + 1] = newIdx + 1; });
  FORM_ORDER_STATE.items = newItems;
  FORM_ORDER_STATE.correctOrder = FORM_ORDER_STATE.correctOrder.map(oldOne => oldToNew[oldOne]);
  renderOrderingEditor();
  renderLivePreview();
}

function setQuickAnswer(val) {
  document.getElementById('fAnswer').value = val;
  renderLivePreview();
}

function scnGenGroupId() {
  const d = new Date();
  const p = n => String(n).padStart(2, '0');
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `SCN_${String(d.getFullYear()).slice(-2)}${p(d.getMonth() + 1)}${p(d.getDate())}_${rnd}`;
}

function scnGetExistingGroups() {
  const map = new Map();
  (QUESTIONS || []).forEach(q => {
    const sc = getScenarioData(q);
    if (!sc || !sc.groupId) return;
    if (!map.has(sc.groupId)) {
      map.set(sc.groupId, { ...sc, count: 0, maxOrder: 0 });
    }
    const g = map.get(sc.groupId);
    g.count += 1;
    g.maxOrder = Math.max(g.maxOrder, sc.order || 1);
    if (!g.text && sc.text) g.text = sc.text;
    if (!g.title && sc.title) g.title = sc.title;
    if (!g.img && sc.img) g.img = sc.img;
    if (!g.competency && sc.competency) g.competency = sc.competency;
  });
  return [...map.values()];
}

function scnPopulateGroupSelect(selectedGroupId = '') {
  const sel = document.getElementById('fScnGroupSelect');
  if (!sel) return;
  const groups = scnGetExistingGroups();
  sel.innerHTML = '<option value="">-- สร้างกลุ่มสถานการณ์ใหม่ --</option>' +
    groups.map(g =>
      `<option value="${oeEsc(g.groupId)}" ${g.groupId === selectedGroupId ? 'selected' : ''}>` +
      `${oeEsc(g.title || g.groupId)} (${g.count} ข้อ · ${oeEsc(g.groupId)})</option>`
    ).join('');
}

function scnStartNewGroup() {
  document.getElementById('fScnGroupSelect').value = '';
  document.getElementById('fScnGroupId').value = scnGenGroupId();
  document.getElementById('fScnOrder').value = '1';
  document.getElementById('fScnTitle').value = '';
  document.getElementById('fScnCompetency').value = '';
  document.getElementById('fScnText').value = '';
  document.getElementById('fScnImg').value = '';
  renderLivePreview();
}

function scnSelectExistingGroup() {
  const gid = document.getElementById('fScnGroupSelect').value;
  if (!gid) return scnStartNewGroup();
  const g = scnGetExistingGroups().find(x => x.groupId === gid);
  if (!g) return;
  document.getElementById('fScnGroupId').value = g.groupId;
  document.getElementById('fScnOrder').value = String(g.maxOrder + 1);
  document.getElementById('fScnTitle').value = g.title;
  document.getElementById('fScnCompetency').value = g.competency;
  document.getElementById('fScnText').value = g.text;
  document.getElementById('fScnImg').value = g.img;
  renderLivePreview();
}

/* สุ่มลำดับข้อสอบโดยแยกโซนข้อสอบทั่วไปออกจากโซนข้อสอบเชิงสถานการณ์ (ไม่ปะปนกัน) */
function shuffleQuestionsPreserveScenarios(items, shuffleFn) {
  const normals = [];
  const scnMap = new Map();

  (items || []).forEach(q => {
    const sc = getScenarioData(q);
    if (sc && sc.groupId) {
      if (!scnMap.has(sc.groupId)) scnMap.set(sc.groupId, []);
      scnMap.get(sc.groupId).push(q);
    } else {
      normals.push(q);
    }
  });

  // เรียงข้อย่อยภายในแต่ละสถานการณ์ตาม scenario_order
  const scnBlocks = [...scnMap.values()].map(group =>
    group.slice().sort((a, b) => (getScenarioData(a)?.order || 1) - (getScenarioData(b)?.order || 1))
  );

  // สุ่มเฉพาะข้อสอบทั่วไปภายในโซนตัวเอง และสุ่มลำดับ "กลุ่มสถานการณ์" แยกอีกโซน
  const shuffledNormals = shuffleFn(normals);
  const shuffledBlocks = shuffleFn(scnBlocks);

  return [...shuffledNormals, ...shuffledBlocks.flat()];
}
