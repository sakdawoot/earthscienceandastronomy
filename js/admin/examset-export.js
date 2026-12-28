/* ==================== ตะกร้าจัดชุดข้อสอบ & สุ่มสมดุล ==================== */
function toggleCart(qId) {
  const idx = EXAM_CART.indexOf(qId);
  if (idx === -1) EXAM_CART.push(qId);
  else EXAM_CART.splice(idx, 1);
  syncCartBadges();
  renderBank();
  renderExamSet();
}

function moveCartItem(idx, dir) {
  const target = idx + dir;
  if (target < 0 || target >= EXAM_CART.length) return;
  const temp = EXAM_CART[idx];
  EXAM_CART[idx] = EXAM_CART[target];
  EXAM_CART[target] = temp;
  renderExamSet();
}

function shuffleArray(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function groupPoolIntoUnits(pool) {
  const units = [];
  const scnMap = new Map();
  (pool || []).forEach(q => {
    const sc = (typeof getScenarioData === 'function') ? getScenarioData(q) : null;
    if (sc && sc.groupId) {
      if (!scnMap.has(sc.groupId)) scnMap.set(sc.groupId, []);
      scnMap.get(sc.groupId).push(q);
    } else {
      units.push({ isScenario: false, groupId: '', key: q.courseType + '||' + q.grade + '||' + q.code, items: [q] });
    }
  });
  scnMap.forEach((items, groupId) => {
    const sorted = items.slice().sort((a, b) => (getScenarioData(a)?.order || 1) - (getScenarioData(b)?.order || 1));
    const head = sorted[0];
    units.push({ isScenario: true, groupId, key: head.courseType + '||' + head.grade + '||' + head.code, items: sorted });
  });
  return units;
}

function orderQuestionsPreserveScenarios(list) {
  const units = groupPoolIntoUnits(list);
  const normals = units.filter(u => !u.isScenario).flatMap(u => u.items);
  const scenarios = units.filter(u => u.isScenario).flatMap(u => u.items);
  return [...normals, ...scenarios];
}

function pickBalanced(pool, n) {
  const units = groupPoolIntoUnits(pool);
  const groups = new Map();
  shuffleArray(units).forEach(u => {
    if (!groups.has(u.key)) groups.set(u.key, []);
    groups.get(u.key).push(u);
  });
  const queues = Array.from(groups.values());
  const orderedUnits = [];
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const g of shuffleArray(queues)) {
      if (g.length) { orderedUnits.push(g.pop()); progressed = true; }
    }
  }
  const pickedUnits = [];
  let count = 0;
  for (const u of orderedUnits) {
    if (count >= n) break;
    if (count + u.items.length <= n) { pickedUnits.push(u); count += u.items.length; }
  }
  if (!pickedUnits.length && orderedUnits.length) {
    pickedUnits.push(orderedUnits.slice().sort((a, b) => a.items.length - b.items.length)[0]);
  }
  const normals = pickedUnits.filter(u => !u.isScenario).flatMap(u => u.items);
  const scenarios = pickedUnits.filter(u => u.isScenario).flatMap(u => u.items);
  return [...normals, ...scenarios];
}

function pickRandomUnits(pool, n) {
  const orderedUnits = shuffleArray(groupPoolIntoUnits(pool));
  const pickedUnits = [];
  let count = 0;
  for (const u of orderedUnits) {
    if (count >= n) break;
    if (count + u.items.length <= n) { pickedUnits.push(u); count += u.items.length; }
  }
  if (!pickedUnits.length && orderedUnits.length) {
    pickedUnits.push(orderedUnits.slice().sort((a, b) => a.items.length - b.items.length)[0]);
  }
  const normals = pickedUnits.filter(u => !u.isScenario).flatMap(u => u.items);
  const scenarios = pickedUnits.filter(u => u.isScenario).flatMap(u => u.items);
  return [...normals, ...scenarios];
}

function randomPickToCart() {
  const want = parseInt(document.getElementById('randCount').value, 10);
  const mode = document.getElementById('randMode').value;
  const balance = document.getElementById('randBalance').checked;
  const resEl = document.getElementById('randResult');

  if (!want || want < 1) { resEl.innerHTML = '<div class="alert alert-warning py-2 mb-0 small">กรุณาระบุจำนวนข้ออย่างน้อย 1 ข้อ</div>'; return; }
  let pool = getFilteredQuestions();
  if (!pool.length) { resEl.innerHTML = '<div class="alert alert-warning py-2 mb-0 small">ไม่พบข้อสอบที่ตรงเงื่อนไข</div>'; return; }

  if (mode === 'add') {
    pool = pool.filter(q => !EXAM_CART.includes(q.id));
    if (!pool.length) { resEl.innerHTML = '<div class="alert alert-warning py-2 mb-0 small">ข้อสอบที่ตรงเงื่อนไขอยู่ในชุดข้อสอบครบแล้ว</div>'; return; }
  } else if (EXAM_CART.length > 0 && !confirm('แทนที่ข้อสอบเดิม ' + EXAM_CART.length + ' ข้อ ในตะกร้าใช่หรือไม่?')) {
    return;
  }

  const n = Math.min(want, pool.length);
  const picked = balance ? pickBalanced(pool, n) : pickRandomUnits(pool, n);
  const mergedIds = (mode === 'add') ? [...new Set(EXAM_CART.concat(picked.map(q => q.id)))] : picked.map(q => q.id);
  const mergedQs = mergedIds.map(id => QUESTIONS.find(q => q.id === id)).filter(Boolean);
  EXAM_CART = orderQuestionsPreserveScenarios(mergedQs).map(q => q.id);

  syncCartBadges();
  renderBank();
  renderExamSet();

  resEl.innerHTML = `<div class="alert alert-success border-0 rounded-3 py-2 mb-0 small d-flex align-items-center justify-content-between flex-wrap gap-2">
  <span><i class="bi bi-check-circle-fill me-1"></i> สุ่มเข้าชุดข้อสอบแล้ว <strong>${picked.length}</strong> ข้อ (รวมทั้งหมด ${EXAM_CART.length} ข้อ · จัดโซนสถานการณ์ไม่ปะปนข้ออื่น)</span>
  <button type="button" class="btn btn-sm btn-brand" onclick="switchToTab('#tab-examset')">ไปที่ชุดข้อสอบ <i class="bi bi-arrow-right"></i></button>
</div>`;
}

function clearCart() {
  if (!EXAM_CART.length || !confirm('ล้างข้อสอบทั้งหมดในตะกร้า?')) return;
  EXAM_CART = [];
  syncCartBadges();
  document.getElementById('randResult').innerHTML = '';
  renderBank();
  renderExamSet();
}

function shuffleCartOrder() {
  if (EXAM_CART.length < 2) return;
  const qs = EXAM_CART.map(id => QUESTIONS.find(q => q.id === id)).filter(Boolean);
  const reordered = (typeof shuffleQuestionsPreserveScenarios === 'function')
    ? shuffleQuestionsPreserveScenarios(qs, shuffleArray)
    : shuffleArray(qs);
  EXAM_CART = reordered.map(q => q.id);
  renderExamSet();
}

/* ==================== Test Blueprint & การตั้งค่าโลโก้ ==================== */
function buildBlueprintData(selectedQs) {
  const rowMap = new Map();
  selectedQs.forEach((q, idx) => {
    const key = q.courseType + '||' + q.grade + '||' + q.code;
    if (!rowMap.has(key)) {
      rowMap.set(key, {
        courseType: q.courseType, grade: q.grade, code: q.code,
        indicatorText: q.indicatorText || '', blooms: [0, 0, 0, 0, 0, 0], total: 0, itemNums: []
      });
    }
    const row = rowMap.get(key);
    const bIdx = Math.max(0, Math.min(5, (parseInt(q.bloom, 10) || 1) - 1));
    row.blooms[bIdx]++;
    row.total++;
    row.itemNums.push(idx + 1);
  });

  const currOrder = new Map();
  CURRICULUM.forEach((c, i) => currOrder.set(c.courseType + '||' + c.grade + '||' + c.code, i));
  const rows = Array.from(rowMap.values()).sort((a, b) => {
    const ia = currOrder.has(a.courseType + '||' + a.grade + '||' + a.code) ? currOrder.get(a.courseType + '||' + a.grade + '||' + a.code) : 9999;
    const ib = currOrder.has(b.courseType + '||' + b.grade + '||' + b.code) ? currOrder.get(b.courseType + '||' + b.grade + '||' + b.code) : 9999;
    return ia - ib;
  });

  const colTotals = [0, 0, 0, 0, 0, 0];
  rows.forEach(r => { for (let i = 0; i < 6; i++) colTotals[i] += r.blooms[i]; });
  const grandTotal = selectedQs.length;
  const lotsCount = colTotals[0] + colTotals[1] + colTotals[2];
  const hotsCount = colTotals[3] + colTotals[4] + colTotals[5];
  const scnCount = selectedQs.filter(q => typeof isScenarioType === 'function' && isScenarioType(q.qType)).length;
  const mcqCount = selectedQs.filter(q => isMcqType(q.qType) && !(typeof isScenarioType === 'function' && isScenarioType(q.qType))).length;
  const tfCount = selectedQs.filter(q => isTFType(q.qType)).length;
  const matchCount = selectedQs.filter(q => isMatchType(q.qType)).length;
  const orderCount = selectedQs.filter(q => isOrderType(q.qType)).length;
  const essayCount = selectedQs.filter(q => isEssayType(q.qType)).length;
  const typeSummaryParts = [];
  if (mcqCount) typeSummaryParts.push(`ปรนัย ${mcqCount}`);
  if (scnCount) typeSummaryParts.push(`ปรนัยเชิงสถานการณ์ ${scnCount}`);
  if (tfCount) typeSummaryParts.push(`ถูก-ผิด ${tfCount}`);
  if (matchCount) typeSummaryParts.push(`จับคู่ ${matchCount}`);
  if (orderCount) typeSummaryParts.push(`เรียงลำดับ ${orderCount}`);
  if (essayCount) typeSummaryParts.push(`อัตนัย ${essayCount}`);
  const typeSummaryText = typeSummaryParts.join(' | ') || '0 ข้อ';
  return { rows, colTotals, grandTotal, lotsCount, hotsCount, mcqCount, scnCount, tfCount, matchCount, orderCount, essayCount, typeSummaryText };
}

function renderExamSet() {
  const selectedQs = EXAM_CART.map(id => QUESTIONS.find(q => q.id === id)).filter(Boolean);
  const bpDiv = document.getElementById('blueprintSummary');
  const listDiv = document.getElementById('selectedExamList');

  if (selectedQs.length === 0) {
    bpDiv.innerHTML = '';
    listDiv.innerHTML = '<div class="alert alert-warning border-0 rounded-3 text-center">ยังไม่มีข้อสอบในชุด กรุณาไปที่แท็บ "คลังข้อสอบ" แล้วกดเลือกข้อสอบ</div>';
    return;
  }

  const bp = buildBlueprintData(selectedQs);
  const tableRowsHtml = bp.rows.map((r, idx) => `
  <tr>
    <td>${idx + 1}</td>
    <td class="text-start"><strong>[${r.code}]</strong> ${formatMathText(r.indicatorText)}</td>
    ${r.blooms.map(c => `<td>${c > 0 ? `<span class="fw-bold text-primary">${c}</span>` : '-'}</td>`).join('')}
    <td class="fw-bold">${r.total}</td>
    <td class="text-muted">${r.itemNums.join(', ')}</td>
  </tr>`).join('');

  bpDiv.innerHTML = `
  <div class="border rounded-3 p-3 bg-white">
    <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
      <div class="section-heading mb-0"><i class="bi bi-clipboard-data text-primary"></i> ตารางวิเคราะห์ข้อสอบ (Test Blueprint)</div>
      <div class="d-flex flex-wrap gap-1">
        <span class="badge bg-primary">รวม ${bp.grandTotal} ข้อ (${bp.typeSummaryText})</span>
        <span class="badge bg-secondary">LOTS (จำ-ประยุกต์): ${bp.lotsCount} ข้อ</span>
        <span class="badge bg-warning text-dark">HOTS (วิเคราะห์-สร้างสรรค์): ${bp.hotsCount} ข้อ</span>
      </div>
    </div>
    <div class="table-responsive">
      <table class="table table-bordered table-sm align-middle text-center blueprint-table mb-0">
        <thead>
          <tr>
            <th rowspan="2" style="width:5%;">ที่</th>
            <th rowspan="2" style="width:45%;">ตัวชี้วัด / ผลการเรียนรู้</th>
            <th colspan="6">ระดับพฤติกรรม Bloom's Taxonomy</th>
            <th rowspan="2" style="width:8%;">จำนวน (ข้อ)</th>
            <th rowspan="2" style="width:12%;">ข้อที่</th>
          </tr>
          <tr><th>จำ</th><th>เข้าใจ</th><th>ประยุกต์</th><th>วิเคราะห์</th><th>ประเมินค่า</th><th>สร้างสรรค์</th></tr>
        </thead>
        <tbody>${tableRowsHtml}</tbody>
        <tfoot class="table-light fw-bold">
          <tr>
            <td colspan="2" class="text-end">รวมทั้งสิ้น (ข้อ)</td>
            ${bp.colTotals.map(c => `<td>${c > 0 ? c : '-'}</td>`).join('')}
            <td>${bp.grandTotal}</td>
            <td>-</td>
          </tr>
        </tfoot>
      </table>
    </div>
  </div>`;

  listDiv.innerHTML = `<div class="d-flex flex-wrap justify-content-between align-items-center mb-2 gap-2">
  <div class="section-heading mb-0">ลำดับข้อสอบในชุด (จัดเรียงขึ้น-ลงได้)</div>
  <div class="btn-group btn-group-sm">
    <button class="btn btn-outline-primary" onclick="shuffleCartOrder()"><i class="bi bi-shuffle"></i> สลับลำดับข้อ (แยกโซนสถานการณ์)</button>
    <button class="btn btn-outline-danger" onclick="clearCart()"><i class="bi bi-x-lg"></i> ล้างทั้งหมด</button>
  </div>
</div>` + selectedQs.map((q, i) => {
    const sc = (typeof getScenarioData === 'function') ? getScenarioData(q) : null;
    const scTag = (sc && sc.groupId) ? `<span class="badge bg-info-subtle text-info-emphasis border border-info-subtle"><i class="bi bi-layers-fill me-1"></i>${oeEsc(sc.title || sc.groupId)} (#${sc.order})</span>` : '';
    return `
  <div class="border rounded-3 p-2 px-3 mb-2 bg-light bg-opacity-50 d-flex justify-content-between align-items-start gap-2">
    <div>
      <span class="badge bg-primary me-1">ข้อที่ ${i + 1}</span>
      ${getQTypeBadgeHtml(q.qType)}
      ${scTag}
      <span class="badge badge-indicator">${q.code}</span>
      <span class="badge badge-bloom">${q.bloom}</span>
      <span class="badge bg-white text-dark border">เฉลย: ${formatMathText(normalizeChoiceAnswer(q.answer, q.qType))}</span>
      <div class="mt-1">${formatMathText(q.qText)}</div>
    </div>
    <div class="btn-group btn-group-sm flex-shrink-0">
      <button class="btn btn-light border" onclick="moveCartItem(${i}, -1)" ${i === 0 ? 'disabled' : ''}><i class="bi bi-arrow-up"></i></button>
      <button class="btn btn-light border" onclick="moveCartItem(${i}, 1)" ${i === selectedQs.length - 1 ? 'disabled' : ''}><i class="bi bi-arrow-down"></i></button>
      <button class="btn btn-outline-danger" onclick="toggleCart('${q.id}')">นำออก</button>
    </div>
  </div>`;
  }).join('');
  typesetMath([bpDiv, listDiv]);
}

function applySettingsOnce() {
  if (SETTINGS_APPLIED) return;
  SETTINGS_APPLIED = true;
  document.getElementById('examSchoolName').value = SETTINGS.schoolName || 'โรงเรียนเชียงคำวิทยาคม';
  document.getElementById('examLogoData').value = SETTINGS.logoUrl || DEFAULT_SCHOOL_LOGO;
  if (SETTINGS.logoHeight) document.getElementById('examLogoHeight').value = SETTINGS.logoHeight;
  if (SETTINGS.logoPos) document.getElementById('examLogoPos').value = SETTINGS.logoPos;
  document.getElementById('chkShowLogo').checked = SETTINGS.showLogo !== false;
  updateLogoPreview();
  if (SETTINGS.logoUrl) applyAdminLogos(SETTINGS.logoUrl);
}

function updateLogoPreview() {
  const url = (document.getElementById('examLogoData').value || '').trim();
  const img = document.getElementById('examLogoPreview');
  if (url) { img.src = url; img.style.display = 'inline-block'; }
  else { img.removeAttribute('src'); img.style.display = 'none'; }
}

async function handleLogoFile(event) {
  const file = event.target.files[0];
  if (!file) return;
  const msg = document.getElementById('logoMsg');
  msg.className = 'small fw-bold text-info';
  msg.textContent = 'กำลังอัปโหลดโลโก้ขึ้น Supabase Storage...';
  try {
    const url = await uploadImageToSupabase(file, 'logos');
    document.getElementById('examLogoData').value = url;
    updateLogoPreview();
    msg.className = 'small fw-bold text-success';
    msg.textContent = 'อัปโหลดโลโก้แล้ว (กด "บันทึกการตั้งค่าลงระบบ" เพื่อบันทึกถาวร)';
  } catch (err) {
    msg.className = 'small fw-bold text-danger';
    msg.textContent = 'อัปโหลดไม่สำเร็จ: ' + err.message;
  }
}

function clearLogo() {
  document.getElementById('examLogoData').value = '';
  document.getElementById('examLogoFile').value = '';
  updateLogoPreview();
}

async function saveLogoSettings() {
  const btn = document.getElementById('btnSaveLogo');
  const msg = document.getElementById('logoMsg');
  btn.disabled = true;
  try {
    const payload = {
      id: 1,
      school_name: document.getElementById('examSchoolName').value.trim(),
      logo_url: document.getElementById('examLogoData').value.trim(),
      logo_height: Math.max(8, Math.min(50, Number(document.getElementById('examLogoHeight').value) || 22)),
      logo_pos: document.getElementById('examLogoPos').value === 'center' ? 'center' : 'left',
      show_logo: document.getElementById('chkShowLogo').checked,
      updated_at: new Date().toISOString()
    };
    const { error } = await sb.from('app_settings').upsert(payload, { onConflict: 'id' });
    if (error) throw error;
    SETTINGS.logoUrl = payload.logo_url;
    msg.className = 'small fw-bold text-success';
    msg.textContent = 'บันทึกการตั้งค่าเรียบร้อยแล้ว';
  } catch (err) {
    msg.className = 'small fw-bold text-danger';
    msg.textContent = 'ผิดพลาด: ' + err.message;
  } finally {
    btn.disabled = false;
  }
}

function getLogoConfig() {
  const show = document.getElementById('chkShowLogo').checked;
  const url = (document.getElementById('examLogoData').value || '').trim();
  if (!show || !url) return null;
  const h = Math.max(8, Math.min(50, parseFloat(document.getElementById('examLogoHeight').value) || 22));
  return { url: url.replace(/"/g, '&quot;'), h, pos: document.getElementById('examLogoPos').value };
}

function buildPaperHeader(innerHtml, logo) {
  if (!logo) return innerHtml;
  const img = cls => `<img class="hdr-logo ${cls || ''}" src="${logo.url}" style="height:${logo.h}mm;" alt="logo">`;
  if (logo.pos === 'center') return `<div class="hdr-center">${img('')}</div>${innerHtml}`;
  return `<div class="hdr-row">${img('')}<div class="hdr-text">${innerHtml}</div>${img('hdr-ghost')}</div>`;
}

/* ==================== พิมพ์ A4 (Test Blueprint / ข้อสอบ / เฉลย) ==================== */
function printTestBlueprint() {
  const selectedQs = EXAM_CART.map(id => QUESTIONS.find(q => q.id === id)).filter(Boolean);
  if (!selectedQs.length) return alert('กรุณาเลือกข้อสอบอย่างน้อย 1 ข้อ');

  const title = document.getElementById('examHeaderTitle').value || '';
  const school = document.getElementById('examSchoolName').value || '';
  const meta = document.getElementById('examMetaInfo').value || '';
  const showSign = document.getElementById('chkShowSignBlock').checked;
  const bp = buildBlueprintData(selectedQs);
  const logo = getLogoConfig();

  const printWin = window.open('', '_blank');
  if (!printWin) return alert('กรุณาอนุญาต Pop-up เพื่อเปิดหน้าต่างพิมพ์');

  const rowsHtml = bp.rows.map((r, idx) =>
    `<tr><td style="text-align:center;">${idx + 1}</td><td style="text-align:left;">[${r.code}] ${formatMathText(r.indicatorText)}</td>` +
    r.blooms.map(c => `<td>${c > 0 ? c : '-'}</td>`).join('') +
    `<td style="font-weight:bold;">${r.total}</td><td>${r.itemNums.join(', ')}</td></tr>`
  ).join('');

  const signHtml = showSign ? `<div class="sign-grid">
  <div>ลงชื่อ..........................ผู้ออกข้อสอบ<br>(นายศักดิ์ดาวุฒิ เมืองก้อน)</div>
  <div>ลงชื่อ..........................หัวหน้ากลุ่มสาระฯ<br>(นายประหยัด ปันแปง)</div>
  <div>ลงชื่อ..........................รองผู้อำนวยการฯ<br>(นายธงชัย มีหลาย)</div>
</div>` : '';

  const bpHdrInner = `<h1>ผังการออกข้อสอบ (Test Blueprint)</h1><div style="font-weight:bold;">${formatMathText(title)}</div>` +
    (school ? `<div>${formatMathText(school)}</div>` : '') + `<div>${formatMathText(meta)} | จำนวน ${bp.grandTotal} ข้อ</div>`;

  printWin.document.open();
  printWin.document.write(`<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8"><title>Test Blueprint</title>
  <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap" rel="stylesheet">
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    body { font-family: "TH SarabunPSK","Sarabun", sans-serif; font-size: 12pt; line-height: 1.32; color: #000; background: #e2e8f0; margin: 0; }
    .toolbar { position: sticky; top: 0; background: #0F172A; color: #fff; padding: 10px 20px; display: flex; justify-content: space-between; align-items: center; }
    .toolbar button { border: none; border-radius: 8px; padding: 6px 16px; font-weight: bold; cursor: pointer; margin-left: 8px; }
    .paper { max-width: 210mm; margin: 16px auto; background: #fff; padding: 14mm; box-shadow: 0 4px 16px rgba(0,0,0,0.12); box-sizing: border-box; }
    .hdr-row { display: flex; align-items: center; gap: 10px; } .hdr-text { flex: 1; text-align: center; }
    .hdr-logo { width: auto; max-width: 45mm; object-fit: contain; } .hdr-ghost { visibility: hidden; } .hdr-center { text-align: center; margin-bottom: 4px; }
    .bp-header { text-align: center; border-bottom: 1.5px solid #000; padding-bottom: 6px; margin-bottom: 10px; }
    .bp-header h1 { font-size: 14pt; font-weight: bold; margin: 0; }
    table.bp-table { width: 100%; border-collapse: collapse; font-size: 12pt; }
    table.bp-table th, table.bp-table td { border: 1px solid #000; padding: 3px 4px; text-align: center; }
    table.bp-table thead th { background: #f1f5f9; }
    .sign-grid { margin-top: 28px; display: grid; grid-template-columns: 1fr 1fr 1fr; text-align: center; gap: 8px; page-break-inside: avoid; }
    @media print { body { background: #fff; } .no-print { display: none !important; } .paper { margin: 0; padding: 0; box-shadow: none; } }
  </style>
  <script>window.MathJax={tex:{inlineMath:[['$','$']]},startup:{pageReady:()=>MathJax.startup.defaultPageReady().then(()=>setTimeout(()=>window.print(),350))}};<\/script>
  <script src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-svg.js"><\/script></head><body>
  <div class="toolbar no-print"><div>ผังการออกข้อสอบ (Test Blueprint)</div><div><button style="background:#2563EB;color:#fff" onclick="window.print()">พิมพ์ / บันทึก PDF</button><button onclick="window.close()">ปิด</button></div></div>
  <div class="paper"><div class="bp-header">${buildPaperHeader(bpHdrInner, logo)}</div>
  <table class="bp-table"><thead><tr><th rowspan="2">ที่</th><th rowspan="2">ผลการเรียนรู้</th><th colspan="6">ระดับพฤติกรรม Bloom</th><th rowspan="2">รวม</th><th rowspan="2">ข้อที่</th></tr>
  <tr><th>จำ</th><th>เข้าใจ</th><th>ประยุกต์</th><th>วิเคราะห์</th><th>ประเมิน</th><th>สร้างสรรค์</th></tr></thead>
  <tbody>${rowsHtml}</tbody><tfoot><tr><td colspan="2" style="text-align:right;font-weight:bold;">รวมทั้งสิ้น</td>${bp.colTotals.map(c => `<td><b>${c || '-'}</b></td>`).join('')}<td><b>${bp.grandTotal}</b></td><td>-</td></tr></tfoot></table>
  <div style="margin-top:8px;"><strong>สรุปรูปแบบข้อสอบ:</strong> ${bp.typeSummaryText} (รวม ${bp.grandTotal} ข้อ) &nbsp;&nbsp; <strong>การคิด:</strong> LOTS ${bp.lotsCount} ข้อ | HOTS ${bp.hotsCount} ข้อ</div>
  ${signHtml}</div></body></html>`);
  printWin.document.close();
}

function printExamPaper(withKey) {
  const selectedQs = EXAM_CART.map(id => QUESTIONS.find(q => q.id === id)).filter(Boolean);
  if (!selectedQs.length) return alert('กรุณาเลือกข้อสอบอย่างน้อย 1 ข้อ');

  const title = document.getElementById('examHeaderTitle').value || '';
  const school = document.getElementById('examSchoolName').value || '';
  const meta = document.getElementById('examMetaInfo').value || '';
  const logo = getLogoConfig();
  const printWin = window.open('', '_blank');
  if (!printWin) return alert('กรุณาอนุญาต Pop-up');

  let lastPrintedScnGroup = '';
  const questionsHtml = selectedQs.map((q, idx) => {
    const sc = (typeof getScenarioData === 'function') ? getScenarioData(q) : null;
    let scnHeaderHtml = '';
    if (sc && sc.groupId && sc.groupId !== lastPrintedScnGroup) {
      lastPrintedScnGroup = sc.groupId;
      let endIdx = idx;
      while (endIdx + 1 < selectedQs.length) {
        const nextSc = (typeof getScenarioData === 'function') ? getScenarioData(selectedQs[endIdx + 1]) : null;
        if (nextSc && nextSc.groupId === sc.groupId) endIdx++;
        else break;
      }
      const rangeLabel = endIdx > idx ? `ข้อ ${idx + 1}–${endIdx + 1}` : `ข้อ ${idx + 1}`;
      scnHeaderHtml = `<div class="scenario-print-box">
        <div class="scenario-print-title">คำชี้แจง: ใช้สถานการณ์ต่อไปนี้ตอบคำถาม${rangeLabel}${sc.title ? ` — ${oeEsc(sc.title)}` : ''}</div>
        ${withKey && sc.competency ? `<div style="font-size:12pt;color:#0E7490;margin-bottom:3px;"><strong>สมรรถนะ:</strong> ${oeEsc(sc.competency)}</div>` : ''}
        <div>${formatMathText(sc.text)}</div>
        ${sc.img ? `<div style="text-align:center;margin-top:6px;"><img src="${oeEsc(sc.img)}" style="max-height:70mm;max-width:100%;"></div>` : ''}
      </div>`;
    } else if (!sc || !sc.groupId) {
      lastPrintedScnGroup = '';
    }

    let stemTextHtml = formatMathText(q.qText);
    let choicesHtml = '';

    if (isMcqType(q.qType)) {
      const opts = [
        { label: '1.', text: q.cA, img: q.cAImg }, { label: '2.', text: q.cB, img: q.cBImg },
        { label: '3.', text: q.cC, img: q.cCImg }, { label: '4.', text: q.cD, img: q.cDImg }
      ];
      if (q.qType.includes('5 ตัวเลือก') || q.cE || q.cEImg) opts.push({ label: '5.', text: q.cE, img: q.cEImg });
      choicesHtml = '<div class="choices-grid">' + opts.map(o =>
        `<div class="choice-item"><strong>${o.label}</strong> ${formatMathText(o.text)}${o.img ? `<div><img src="${o.img}" class="choice-img"></div>` : ''}</div>`
      ).join('') + '</div>';
    } else if (isTFType(q.qType)) {
      choicesHtml = `<div style="padding-left:18px;margin-top:4px;">&#9744; ถูก &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; &#9744; ผิด</div>`;
    } else if (isMatchType(q.qType)) {
      const md = getStructuredMatchData(q);
      stemTextHtml = formatMathText(md.instruction);
      const maxR = Math.max(md.left.length, md.right.length);
      let rows = '';
      for (let i = 0; i < maxR; i++) {
        rows += `<tr>
        <td style="width:50%;">${md.left[i] ? `......... <strong>${i + 1}.</strong> ${formatMathText(md.left[i])}` : ''}</td>
        <td style="width:50%;">${md.right[i] ? `<strong>${THAI_RIGHT_LABELS[i]}.</strong> ${formatMathText(md.right[i])}` : ''}</td>
      </tr>`;
      }
      choicesHtml = `<table class="match-print-table"><thead><tr><th>คำถาม (เติมอักษร ก–${THAI_RIGHT_LABELS[Math.max(0, md.right.length - 1)]})</th><th>ตัวเลือกคำตอบ</th></tr></thead><tbody>${rows}</tbody></table>`;
    } else if (isOrderType(q.qType)) {
      const od = getStructuredOrderData(q);
      stemTextHtml = formatMathText(od.instruction) + (od.direction ? ` <em>(${formatMathText(od.direction)})</em>` : '');
      choicesHtml = '<div style="padding-left:18px;margin-top:3px;">' +
        od.items.map((txt, i) => `<div><strong>${THAI_RIGHT_LABELS[i]}.</strong> ${formatMathText(txt)}</div>`).join('') +
        `<div style="margin-top:6px;"><strong>ลำดับที่ถูกต้อง:</strong> ${od.items.map(() => '.........').join(' &rarr; ')}</div></div>`;
    } else {
      choicesHtml = '<div class="essay-lines"><div></div><div></div><div></div></div>';
    }

    const dispAns = normalizeChoiceAnswer(q.answer, q.qType);
    const keyHtml = withKey ? `<div class="answer-key-box"><div><strong>เฉลย:</strong> ${formatMathText(dispAns)}</div><div><strong>คำอธิบาย:</strong> ${formatMathText(q.solution || '-')}</div></div>` : '';
    return `${scnHeaderHtml}<div class="question-block"><div><strong>${idx + 1}.</strong> ${stemTextHtml} ${withKey ? `<span style="font-size:12pt;color:#475569">[${q.qType} | ${q.code} | ${q.bloom}]</span>` : ''}</div>
    ${q.qImg ? `<div style="margin:4px 0 4px 18px"><img src="${q.qImg}" style="max-height:160px;max-width:100%"></div>` : ''}${choicesHtml}${keyHtml}</div>`;
  }).join('');

  const examHdrInner = `<h1>${formatMathText(title)}${withKey ? ' (เฉลยละเอียด)' : ''}</h1>` +
    (school ? `<div style="font-weight:bold;">${formatMathText(school)}</div>` : '') +
    `<div>${formatMathText(meta)} | จำนวน ${selectedQs.length} ข้อ</div>` +
    (!withKey ? `<div style="display:flex;justify-content:space-between;margin-top:6px;"><span>ชื่อ-สกุล........................................</span><span>ชั้น.........เลขที่......</span></div>` : '');

  printWin.document.open();
  printWin.document.write(`<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8"><title>${formatMathText(title)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap" rel="stylesheet">
  <style>
    @page { size: A4 portrait; margin: 15mm; }
    body { font-family: "TH SarabunPSK", "Sarabun", sans-serif; font-size: 14pt; line-height: 1.35; color: #000; background: #e2e8f0; margin: 0; }
    .toolbar { position: sticky; top: 0; background: #0F172A; color: #fff; padding: 10px 20px; display: flex; justify-content: space-between; align-items: center; }
    .toolbar button { border: none; border-radius: 8px; padding: 6px 16px; font-weight: bold; cursor: pointer; margin-left: 8px; }
    .paper { max-width: 210mm; margin: 16px auto; background: #fff; padding: 15mm; box-shadow: 0 4px 16px rgba(0,0,0,0.12); box-sizing: border-box; }
    .hdr-row { display: flex; align-items: center; gap: 10px; } .hdr-text { flex: 1; text-align: center; }
    .hdr-logo { width: auto; max-width: 45mm; object-fit: contain; } .hdr-ghost { visibility: hidden; } .hdr-center { text-align: center; margin-bottom: 4px; }
    .exam-header { text-align: center; border-bottom: 1.5px solid #000; padding-bottom: 6px; margin-bottom: 12px; }
    .exam-header h1 { font-size: 16pt; font-weight: bold; margin: 0; }
    .scenario-print-box { border: 1px solid #475569; background: #f8fafc; padding: 8px 12px; border-radius: 4px; margin: 12px 0 8px; page-break-inside: avoid; }
    .scenario-print-title { font-weight: bold; margin-bottom: 4px; border-bottom: 1px dashed #94a3b8; padding-bottom: 2px; }
    .question-block { margin-bottom: 10px; page-break-inside: avoid; }
    .choices-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 18px; padding-left: 18px; margin-top: 2px; }
    .choice-img { max-height: 95px; max-width: 100%; }
    .essay-lines div { border-bottom: 1px dotted #475569; height: 22px; margin-left: 18px; }
    .match-print-table { width: calc(100% - 18px); margin: 5px 0 4px 18px; border-collapse: collapse; font-size: 13.5pt; }
    .match-print-table th, .match-print-table td { border: 1px solid #334155; padding: 3px 7px; text-align: left; vertical-align: top; }
    .match-print-table thead th { background: #f1f5f9; text-align: center; }
    .answer-key-box { margin-top: 5px; margin-left: 18px; padding: 5px 10px; border: 1px solid #000; border-radius: 4px; background: #f8fafc; }
    @media print { body { background: #fff; } .no-print { display: none !important; } .paper { margin: 0; padding: 0; box-shadow: none; } }
  </style>
  <script>window.MathJax={tex:{inlineMath:[['$','$']]},startup:{pageReady:()=>MathJax.startup.defaultPageReady().then(()=>setTimeout(()=>window.print(),350))}};<\/script>
  <script src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-svg.js"><\/script></head><body>
  <div class="toolbar no-print"><div>เอกสารชุดข้อสอบ A4</div><div><button style="background:#2563EB;color:#fff" onclick="window.print()">พิมพ์ / บันทึก PDF</button><button onclick="window.close()">ปิด</button></div></div>
  <div class="paper"><div class="exam-header">${buildPaperHeader(examHdrInner, logo)}</div>${questionsHtml}</div></body></html>`);
  printWin.document.close();
}

/* ==================== ส่งออกไฟล์ Word (.docx) ==================== */
async function exportAllDocs() {
  for (const k of ['blueprint', 'exam', 'key']) await exportDocument(k);
}

async function exportDocument(kind) {
  const qs = EXAM_CART.map(id => QUESTIONS.find(q => q.id === id)).filter(Boolean);
  if (!qs.length) return alert('กรุณาเลือกข้อสอบอย่างน้อย 1 ข้อ');
  try {
    await ensureDocxLoaded();
  } catch (err) {
    return alert('โหลดไลบรารีสร้างไฟล์ Word ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
  }
  if (!window.docx || !window.docx.Packer) return alert('กำลังโหลดไลบรารี Word กรุณารอสักครู่แล้วลองใหม่');

  const D = window.docx;
  const title = document.getElementById('examHeaderTitle').value.trim() || 'แบบทดสอบ';
  const school = document.getElementById('examSchoolName').value.trim();
  const meta = document.getElementById('examMetaInfo').value.trim();
  const FONT = { ascii: 'TH Sarabun New', hAnsi: 'TH Sarabun New', cs: 'TH Sarabun New', eastAsia: 'TH Sarabun New' };
  const P = (txt, opts = {}) => new D.Paragraph({
    alignment: opts.center ? D.AlignmentType.CENTER : D.AlignmentType.LEFT,
    spacing: { after: opts.after ?? 60 },
    children: [new D.TextRun({ text: String(txt || ''), font: FONT, size: (opts.size || 16) * 2, bold: !!opts.bold })]
  });

  const children = [];
  if (school) children.push(P(school, { center: true, bold: true, size: 18, after: 20 }));
  children.push(P(
    kind === 'blueprint' ? `ผังการสร้างข้อสอบ (Test Blueprint) - ${title}` :
      kind === 'key' ? `${title} (เฉลยละเอียด)` : title,
    { center: true, bold: true, size: 18, after: 20 }
  ));
  if (meta) children.push(P(meta, { center: true, size: 16, after: 140 }));

  if (kind === 'blueprint') {
    const bp = buildBlueprintData(qs);
    const cell = (t, bold = false, center = true) => new D.TableCell({
      children: [new D.Paragraph({
        alignment: center ? D.AlignmentType.CENTER : D.AlignmentType.LEFT,
        children: [new D.TextRun({ text: String(t), font: FONT, size: 28, bold })]
      })]
    });
    const rows = [
      new D.TableRow({ children: ['ที่', 'ตัวชี้วัด', 'จำ', 'เข้าใจ', 'ประยุกต์', 'วิเคราะห์', 'ประเมิน', 'สร้างสรรค์', 'รวม', 'ข้อที่'].map(h => cell(h, true)) }),
      ...bp.rows.map((r, i) => new D.TableRow({
        children: [cell(i + 1), cell(`[${r.code}] ${r.indicatorText}`, false, false),
        ...r.blooms.map(b => cell(b || '-')), cell(r.total, true), cell(r.itemNums.join(', '))]
      }))
    ];
    children.push(new D.Table({ rows, width: { size: 100, type: D.WidthType.PERCENTAGE } }));
  } else {
    const withKey = kind === 'key';
    const wCell = (t, bold = false) => new D.TableCell({
      width: { size: 50, type: D.WidthType.PERCENTAGE },
      children: [new D.Paragraph({ children: [new D.TextRun({ text: String(t || ''), font: FONT, size: 30, bold })] })]
    });

    let lastDocxScnGroup = '';
    qs.forEach((q, idx) => {
      const sc = (typeof getScenarioData === 'function') ? getScenarioData(q) : null;
      if (sc && sc.groupId && sc.groupId !== lastDocxScnGroup) {
        lastDocxScnGroup = sc.groupId;
        let endIdx = idx;
        while (endIdx + 1 < qs.length) {
          const nextSc = (typeof getScenarioData === 'function') ? getScenarioData(qs[endIdx + 1]) : null;
          if (nextSc && nextSc.groupId === sc.groupId) endIdx++;
          else break;
        }
        const rangeLabel = endIdx > idx ? `ข้อ ${idx + 1}–${endIdx + 1}` : `ข้อ ${idx + 1}`;
        children.push(P(`คำชี้แจง: ใช้สถานการณ์ต่อไปนี้ตอบคำถาม${rangeLabel}${sc.title ? ` — ${sc.title}` : ''}`, { bold: true, after: 30 }));
        if (withKey && sc.competency) {
          children.push(P(`สมรรถนะ: ${sc.competency}`, { size: 14, after: 20 }));
        }
        if (sc.text) children.push(P(sc.text, { after: 60 }));
      } else if (!sc || !sc.groupId) {
        lastDocxScnGroup = '';
      }

      const tag = withKey ? ` [${q.qType} | ${q.code} | ${q.bloom}]` : '';
      if (isMcqType(q.qType)) {
        children.push(P(`${idx + 1}. ${q.qText}${tag}`, { bold: true, after: 40 }));
        const chArr = (q.qType.includes('5 ตัวเลือก') || q.cE) ? [q.cA, q.cB, q.cC, q.cD, q.cE] : [q.cA, q.cB, q.cC, q.cD];
        chArr.forEach((c, ci) => {
          if (c) children.push(P(`      ${ci + 1}. ${c}`, { after: 20 }));
        });
      } else if (isTFType(q.qType)) {
        children.push(P(`${idx + 1}. ${q.qText}${tag}`, { bold: true, after: 30 }));
        children.push(P(`      [  ] ถูก          [  ] ผิด`, { after: 50 }));
      } else if (isMatchType(q.qType)) {
        const md = getStructuredMatchData(q);
        children.push(P(`${idx + 1}. ${md.instruction}${tag}`, { bold: true, after: 40 }));
        const maxR = Math.max(md.left.length, md.right.length);
        const mRows = [
          new D.TableRow({ children: [wCell('คำถามฝั่งซ้าย (เติมอักษร)', true), wCell('ตัวเลือกฝั่งขวา', true)] })
        ];
        for (let i = 0; i < maxR; i++) {
          mRows.push(new D.TableRow({
            children: [
              wCell(md.left[i] ? `........ ${i + 1}. ${md.left[i]}` : ''),
              wCell(md.right[i] ? `${THAI_RIGHT_LABELS[i]}. ${md.right[i]}` : '')
            ]
          }));
        }
        children.push(new D.Table({ rows: mRows, width: { size: 100, type: D.WidthType.PERCENTAGE } }));
        children.push(P('', { after: 40 }));
      } else if (isOrderType(q.qType)) {
        const od = getStructuredOrderData(q);
        children.push(P(`${idx + 1}. ${od.instruction}${od.direction ? ` (${od.direction})` : ''}${tag}`, { bold: true, after: 30 }));
        od.items.forEach((it, i) => {
          children.push(P(`      ${THAI_RIGHT_LABELS[i]}. ${it}`, { after: 20 }));
        });
        children.push(P(`      ลำดับที่ถูกต้อง: ${od.items.map(() => '........').join(' → ')}`, { after: 50 }));
      } else {
        children.push(P(`${idx + 1}. ${q.qText}${tag}`, { bold: true, after: 40 }));
        children.push(P('      ........................................................................................................................', { after: 30 }));
        children.push(P('      ........................................................................................................................', { after: 50 }));
      }

      if (withKey) {
        children.push(P(`      เฉลย: ${normalizeChoiceAnswer(q.answer, q.qType)} | คำอธิบาย: ${q.solution || '-'}`, { bold: true, after: 100 }));
      }
    });
  }

  const doc = new D.Document({ sections: [{ children }] });
  const blob = await D.Packer.toBlob(doc);
  const suffix = kind === 'blueprint' ? 'ผังข้อสอบ' : kind === 'key' ? 'เฉลย' : 'ตัวข้อสอบ';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${title.slice(0, 40)}_${suffix}.docx`;
  a.click();
}