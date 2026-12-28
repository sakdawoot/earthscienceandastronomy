/* ==================== ระบบสอบออนไลน์ (Online Exam Management) ==================== */
let OE = null, OE_IMPORT = [];

// ตั้งค่าไฟล์เอกสารประกอบการสอบ (PDF Open-Book / Reference)
const OE_PDF_BUCKET = 'exam-pdfs';
const OE_PDF_MAX_COUNT = 10;
const OE_PDF_MAX_MB_LIMIT = 50;
// คิวไฟล์ PDF ของครูตอนสร้างรอบสอบใหม่ ({ id, name, size, source: 'file'|'url', file?, url?, path? })
let OE_NEW_TEACHER_PDFS = [];
// สถานะระหว่างแก้ไขตั้งค่า PDF ของรอบสอบเดิมใน Modal
let OE_EDIT_PDF = null;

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

const oeFmtBytes = bytes => {
  const b = Number(bytes) || 0;
  if (!b) return '-';
  if (b < 1024 * 1024) return Math.max(1, Math.round(b / 1024)) + ' KB';
  return (b / (1024 * 1024)).toFixed(2) + ' MB';
};

const oeIsValidHttpUrl = raw => {
  try {
    const u = new URL(String(raw || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
};

const oeIsPdfFile = file => !!file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name || ''));
const oeUid = () => `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

// อัปโหลดไฟล์ PDF ขึ้น Supabase Storage (ใช้คีย์ภาษาอังกฤษล้วนเพื่อป้องกันปัญหาอักขระไทย)
async function oeUploadTeacherPdf(file, sessionId) {
  const safeFolder = String(sessionId || 'general').replace(/[^a-zA-Z0-9_-]/g, '');
  const storagePath = `sessions/${safeFolder}/${oeUid()}.pdf`;
  const { error } = await sb.storage.from(OE_PDF_BUCKET).upload(storagePath, file, {
    contentType: 'application/pdf',
    cacheControl: '3600',
    upsert: false
  });
  if (error) throw new Error(`อัปโหลดไฟล์ "${file.name}" ไม่สำเร็จ: ${error.message}`);
  const { data } = sb.storage.from(OE_PDF_BUCKET).getPublicUrl(storagePath);
  return {
    name: file.name,
    url: data.publicUrl,
    path: storagePath,
    size: Number(file.size) || 0
  };
}

// ลบไฟล์ออกจาก Supabase Storage (ไม่ทำให้ขั้นตอนหลักพังหากไฟล์ถูกลบไปก่อนหน้าแล้ว)
async function oeRemoveStoragePaths(paths) {
  const clean = [...new Set((paths || []).filter(Boolean))];
  if (!clean.length) return;
  try {
    await sb.storage.from(OE_PDF_BUCKET).remove(clean);
  } catch (err) {
    console.warn('ลบไฟล์ PDF เก่าจาก Storage ไม่สำเร็จ:', err);
  }
}

// สลับกล่องตั้งค่า PDF ตามโหมดในฟอร์มสร้างรอบสอบใหม่
function oeOnPdfModeChange() {
  const mode = document.getElementById('oePdfMode')?.value || 'none';
  document.getElementById('oePdfStudentWrap')?.classList.toggle('d-none', mode !== 'student_upload');
  document.getElementById('oePdfTeacherWrap')?.classList.toggle('d-none', mode !== 'teacher_only');
}

function oeRenderNewTeacherPdfs() {
  const el = document.getElementById('oeTeacherPdfList');
  if (!el) return;
  if (!OE_NEW_TEACHER_PDFS.length) {
    el.innerHTML = '<div class="text-muted small py-1">ยังไม่มีเอกสาร PDF ของครู (กรุณาเพิ่มอย่างน้อย 1 ไฟล์ หรือวาง URL)</div>';
    return;
  }
  el.innerHTML = OE_NEW_TEACHER_PDFS.map((item, idx) => `
    <div class="d-flex align-items-center justify-content-between gap-2 bg-white border rounded-2 px-2 py-1 mb-1 small">
      <div class="text-truncate">
        <i class="bi bi-file-earmark-pdf-fill text-danger me-1"></i>
        <b>${oeEsc(item.name)}</b>
        ${item.source === 'file'
      ? `<span class="text-muted ms-1">(${oeFmtBytes(item.size)} · รออัปโหลด)</span>`
      : `<span class="badge bg-info bg-opacity-10 text-info border ms-1">URL</span>`}
      </div>
      <button type="button" class="btn btn-sm btn-outline-danger py-0 px-1" title="นำออก" onclick="oeRemoveNewTeacherPdf(${idx})">
        <i class="bi bi-x-lg"></i>
      </button>
    </div>
  `).join('');
}

function oeHandleNewTeacherPdfFiles(ev) {
  const files = Array.from(ev.target.files || []);
  ev.target.value = '';
  for (const f of files) {
    if (OE_NEW_TEACHER_PDFS.length >= OE_PDF_MAX_COUNT) {
      alert(`แนบเอกสารครูได้สูงสุด ${OE_PDF_MAX_COUNT} ไฟล์ต่อรอบสอบ`);
      break;
    }
    if (!oeIsPdfFile(f)) { alert(`ไฟล์ "${f.name}" ไม่ใช่ไฟล์ PDF`); continue; }
    if (f.size > OE_PDF_MAX_MB_LIMIT * 1024 * 1024) { alert(`ไฟล์ "${f.name}" มีขนาดเกิน ${OE_PDF_MAX_MB_LIMIT} MB`); continue; }
    OE_NEW_TEACHER_PDFS.push({ id: oeUid(), name: f.name, size: f.size, source: 'file', file: f });
  }
  oeRenderNewTeacherPdfs();
}

function oeAddNewTeacherPdfUrl() {
  const nameEl = document.getElementById('oeTeacherPdfUrlName');
  const urlEl = document.getElementById('oeTeacherPdfUrlInput');
  const url = (urlEl?.value || '').trim();
  let name = (nameEl?.value || '').trim();
  if (!url) return alert('กรุณาวางลิงก์ URL ของไฟล์ PDF');
  if (!oeIsValidHttpUrl(url)) return alert('URL ต้องขึ้นต้นด้วย https:// หรือ http://');
  if (OE_NEW_TEACHER_PDFS.length >= OE_PDF_MAX_COUNT) return alert(`แนบเอกสารครูได้สูงสุด ${OE_PDF_MAX_COUNT} ไฟล์ต่อรอบสอบ`);
  if (!name) {
    try {
      name = decodeURIComponent(new URL(url).pathname.split('/').pop() || '') || 'เอกสารประกอบการสอบ.pdf';
    } catch {
      name = 'เอกสารประกอบการสอบ.pdf';
    }
  }
  if (!/\.pdf$/i.test(name)) name += '.pdf';
  OE_NEW_TEACHER_PDFS.push({ id: oeUid(), name, size: 0, source: 'url', url, path: '' });
  if (nameEl) nameEl.value = '';
  if (urlEl) urlEl.value = '';
  oeRenderNewTeacherPdfs();
}

function oeRemoveNewTeacherPdf(idx) {
  OE_NEW_TEACHER_PDFS.splice(idx, 1);
  oeRenderNewTeacherPdfs();
}

function oeFormatPdfBadge(s) {
  const mode = s.pdfMode || 'none';
  if (mode === 'student_upload') {
    return `<span class="badge bg-info bg-opacity-10 text-info border border-info border-opacity-25 mt-1"><i class="bi bi-file-earmark-arrow-up me-1"></i>นักเรียนแนบเอง (สูงสุด ${s.maxPdfFiles} ไฟล์ · ≤ ${s.maxPdfSizeMb} MB)</span>`;
  }
  if (mode === 'teacher_only') {
    const cnt = Array.isArray(s.teacherPdfs) ? s.teacherPdfs.length : 0;
    return `<span class="badge bg-primary bg-opacity-10 text-primary border border-primary border-opacity-25 mt-1"><i class="bi bi-file-earmark-pdf me-1"></i>เฉพาะเอกสารครู (${cnt} ไฟล์)</span>`;
  }
  return `<span class="badge bg-light text-muted border mt-1"><i class="bi bi-file-earmark-x me-1"></i>ไม่อนุญาตเอกสาร</span>`;
}

// ==================== Modal แก้ไขตั้งค่าเอกสาร PDF ของรอบสอบเดิม ====================
function oeOpenPdfModal(sessionId) {
  const s = (OE?.sessions || []).find(x => x.id === sessionId);
  if (!s) return alert('ไม่พบข้อมูลรอบการสอบ');
  OE_EDIT_PDF = {
    sessionId: s.id,
    title: s.title,
    mode: s.pdfMode || 'none',
    maxFiles: s.maxPdfFiles || 1,
    maxSizeMb: s.maxPdfSizeMb || 20,
    items: (s.teacherPdfs || []).map(p => ({
      id: oeUid(),
      name: p.name || 'document.pdf',
      url: p.url || '',
      path: p.path || '',
      size: Number(p.size) || 0,
      source: 'existing'
    })),
    removedPaths: []
  };

  const html = `
    <div class="mb-3">
      <div class="small text-muted">รอบการสอบ</div>
      <div class="fw-bold">${oeEsc(s.title)} <span class="text-muted fw-normal">(${oeEsc(s.id)})</span></div>
    </div>
    <div class="mb-3">
      <label class="form-label fw-semibold small mb-1">นโยบายการใช้เอกสาร PDF ระหว่างสอบ</label>
      <select id="oeEditPdfMode" class="form-select form-select-sm" onchange="oeEditPdfModeChange()">
        <option value="none" ${OE_EDIT_PDF.mode === 'none' ? 'selected' : ''}>ไม่อนุญาตให้เปิดดูเอกสาร (Closed-Book)</option>
        <option value="student_upload" ${OE_EDIT_PDF.mode === 'student_upload' ? 'selected' : ''}>อนุญาตให้นักเรียนแนบ PDF เอง (Open-Book)</option>
        <option value="teacher_only" ${OE_EDIT_PDF.mode === 'teacher_only' ? 'selected' : ''}>ใช้เฉพาะเอกสาร PDF ที่ครูแนบให้เท่านั้น</option>
      </select>
    </div>
    <div id="oeEditPdfStudentWrap" class="row g-2 mb-3 ${OE_EDIT_PDF.mode === 'student_upload' ? '' : 'd-none'}">
      <div class="col-sm-6">
        <label class="form-label small mb-1">จำนวนไฟล์ PDF สูงสุด (1–${OE_PDF_MAX_COUNT} ไฟล์)</label>
        <input id="oeEditPdfMaxFiles" type="number" min="1" max="${OE_PDF_MAX_COUNT}" value="${OE_EDIT_PDF.maxFiles || 1}" class="form-control form-control-sm">
      </div>
      <div class="col-sm-6">
        <label class="form-label small mb-1">ขนาดสูงสุดต่อไฟล์ (1–${OE_PDF_MAX_MB_LIMIT} MB)</label>
        <input id="oeEditPdfMaxSize" type="number" min="1" max="${OE_PDF_MAX_MB_LIMIT}" value="${OE_EDIT_PDF.maxSizeMb || 20}" class="form-control form-control-sm">
      </div>
    </div>
    <div id="oeEditPdfTeacherWrap" class="mb-3 ${OE_EDIT_PDF.mode === 'teacher_only' ? '' : 'd-none'}">
      <label class="form-label small fw-semibold mb-1">อัปโหลดไฟล์ PDF เพิ่มเข้า Supabase Storage (สูงสุด ${OE_PDF_MAX_COUNT} ไฟล์, ไฟล์ละไม่เกิน ${OE_PDF_MAX_MB_LIMIT} MB)</label>
      <input type="file" class="form-control form-control-sm mb-2" accept="application/pdf,.pdf" multiple onchange="oeEditPdfHandleFiles(event)">
      <div class="row g-1 mb-2">
        <div class="col-sm-4">
          <input id="oeEditPdfUrlName" type="text" class="form-control form-control-sm" placeholder="ชื่อเอกสาร (เช่น ตารางสูตร.pdf)">
        </div>
        <div class="col-sm-6">
          <input id="oeEditPdfUrlInput" type="url" class="form-control form-control-sm" placeholder="หรือวาง URL ไฟล์ PDF โดยตรง (https://...)">
        </div>
        <div class="col-sm-2">
          <button type="button" class="btn btn-sm btn-outline-primary w-100" onclick="oeEditPdfAddUrl()">เพิ่ม URL</button>
        </div>
      </div>
      <div id="oeEditPdfList" class="border rounded-3 bg-light p-2"></div>
      <div class="form-text text-muted">ไม่แนะนำลิงก์แชร์ Google Drive เนื่องจากติด CORS ทำให้ PDF.js เปิดอ่านไม่ได้</div>
    </div>
    <div class="d-flex justify-content-end gap-2 border-top pt-3">
      <button type="button" class="btn btn-light border btn-sm" data-bs-dismiss="modal">ยกเลิก</button>
      <button type="button" id="oeBtnSaveEditPdf" class="btn btn-brand btn-sm px-3" onclick="oeSaveEditPdf()">
        <i class="bi bi-cloud-arrow-up me-1"></i> บันทึกการตั้งค่าเอกสาร PDF
      </button>
    </div>
  `;
  oeShowModal('ตั้งค่าเอกสาร PDF ประจำรอบสอบ', html);
  oeRenderEditPdfList();
}

function oeEditPdfModeChange() {
  const mode = document.getElementById('oeEditPdfMode')?.value || 'none';
  if (OE_EDIT_PDF) OE_EDIT_PDF.mode = mode;
  document.getElementById('oeEditPdfStudentWrap')?.classList.toggle('d-none', mode !== 'student_upload');
  document.getElementById('oeEditPdfTeacherWrap')?.classList.toggle('d-none', mode !== 'teacher_only');
}

function oeRenderEditPdfList() {
  const el = document.getElementById('oeEditPdfList');
  if (!el || !OE_EDIT_PDF) return;
  if (!OE_EDIT_PDF.items.length) {
    el.innerHTML = '<div class="text-muted small py-1">ยังไม่มีเอกสาร PDF ของครู</div>';
    return;
  }
  el.innerHTML = OE_EDIT_PDF.items.map((item, idx) => `
    <div class="d-flex align-items-center justify-content-between gap-2 bg-white border rounded-2 px-2 py-1 mb-1 small">
      <div class="text-truncate">
        <i class="bi bi-file-earmark-pdf-fill text-danger me-1"></i>
        ${item.url ? `<a href="${oeEsc(item.url)}" target="_blank" rel="noopener noreferrer" class="fw-semibold text-decoration-none">${oeEsc(item.name)}</a>` : `<b>${oeEsc(item.name)}</b>`}
        <span class="text-muted ms-1">(${item.source === 'file' ? oeFmtBytes(item.size) + ' · รออัปโหลด' : (item.size ? oeFmtBytes(item.size) : 'URL')})</span>
      </div>
      <button type="button" class="btn btn-sm btn-outline-danger py-0 px-1" onclick="oeEditPdfRemove(${idx})">
        <i class="bi bi-trash"></i>
      </button>
    </div>
  `).join('');
}

function oeEditPdfHandleFiles(ev) {
  if (!OE_EDIT_PDF) return;
  const files = Array.from(ev.target.files || []);
  ev.target.value = '';
  for (const f of files) {
    if (OE_EDIT_PDF.items.length >= OE_PDF_MAX_COUNT) { alert(`แนบเอกสารครูได้สูงสุด ${OE_PDF_MAX_COUNT} ไฟล์`); break; }
    if (!oeIsPdfFile(f)) { alert(`ไฟล์ "${f.name}" ไม่ใช่ไฟล์ PDF`); continue; }
    if (f.size > OE_PDF_MAX_MB_LIMIT * 1024 * 1024) { alert(`ไฟล์ "${f.name}" มีขนาดเกิน ${OE_PDF_MAX_MB_LIMIT} MB`); continue; }
    OE_EDIT_PDF.items.push({ id: oeUid(), name: f.name, size: f.size, source: 'file', file: f });
  }
  oeRenderEditPdfList();
}

function oeEditPdfAddUrl() {
  if (!OE_EDIT_PDF) return;
  const nameEl = document.getElementById('oeEditPdfUrlName');
  const urlEl = document.getElementById('oeEditPdfUrlInput');
  const url = (urlEl?.value || '').trim();
  let name = (nameEl?.value || '').trim();
  if (!url) return alert('กรุณาวางลิงก์ URL ของไฟล์ PDF');
  if (!oeIsValidHttpUrl(url)) return alert('URL ต้องขึ้นต้นด้วย https:// หรือ http://');
  if (OE_EDIT_PDF.items.length >= OE_PDF_MAX_COUNT) return alert(`แนบเอกสารครูได้สูงสุด ${OE_PDF_MAX_COUNT} ไฟล์`);
  if (!name) name = 'เอกสารประกอบการสอบ.pdf';
  if (!/\.pdf$/i.test(name)) name += '.pdf';
  OE_EDIT_PDF.items.push({ id: oeUid(), name, size: 0, source: 'url', url, path: '' });
  if (nameEl) nameEl.value = '';
  if (urlEl) urlEl.value = '';
  oeRenderEditPdfList();
}

function oeEditPdfRemove(idx) {
  if (!OE_EDIT_PDF) return;
  const [removed] = OE_EDIT_PDF.items.splice(idx, 1);
  if (removed && removed.path) OE_EDIT_PDF.removedPaths.push(removed.path);
  oeRenderEditPdfList();
}

async function oeSaveEditPdf() {
  if (!OE_EDIT_PDF) return;
  const btn = document.getElementById('oeBtnSaveEditPdf');
  const mode = document.getElementById('oeEditPdfMode').value;
  let maxPdfFiles = 0;
  let maxPdfSizeMb = 20;
  const uploadedPaths = [];
  const teacherPdfs = [];

  if (mode === 'student_upload') {
    maxPdfFiles = Math.floor(Number(document.getElementById('oeEditPdfMaxFiles').value));
    maxPdfSizeMb = Math.floor(Number(document.getElementById('oeEditPdfMaxSize').value));
    if (!maxPdfFiles || maxPdfFiles < 1 || maxPdfFiles > OE_PDF_MAX_COUNT) {
      return alert(`กรุณาระบุจำนวนไฟล์สูงสุดระหว่าง 1 ถึง ${OE_PDF_MAX_COUNT} ไฟล์`);
    }
    if (!maxPdfSizeMb || maxPdfSizeMb < 1 || maxPdfSizeMb > OE_PDF_MAX_MB_LIMIT) {
      return alert(`กรุณาระบุขนาดสูงสุดต่อไฟล์ระหว่าง 1 ถึง ${OE_PDF_MAX_MB_LIMIT} MB`);
    }
  } else if (mode === 'teacher_only' && !OE_EDIT_PDF.items.length) {
    return alert('กรุณาแนบเอกสาร PDF ของครูอย่างน้อย 1 ไฟล์ หรือเปลี่ยนโหมด');
  }

  btn.disabled = true;
  const oldHtml = btn.innerHTML;
  btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> กำลังบันทึก...';
  try {
    if (mode === 'teacher_only') {
      for (const item of OE_EDIT_PDF.items) {
        if (item.source === 'file' && item.file) {
          const uploaded = await oeUploadTeacherPdf(item.file, OE_EDIT_PDF.sessionId);
          uploadedPaths.push(uploaded.path);
          teacherPdfs.push(uploaded);
        } else {
          teacherPdfs.push({ name: item.name, url: item.url, path: item.path || '', size: Number(item.size) || 0 });
        }
      }
      maxPdfFiles = teacherPdfs.length;
    } else {
      // เปลี่ยนออกจาก teacher_only: เก็บ path เดิมไปลบหลังอัปเดตฐานข้อมูลสำเร็จ
      OE_EDIT_PDF.items.forEach(item => { if (item.path) OE_EDIT_PDF.removedPaths.push(item.path); });
    }

    const { error } = await sb.from('exam_sessions').update({
      pdf_mode: mode,
      max_pdf_files: maxPdfFiles,
      max_pdf_size_mb: maxPdfSizeMb,
      teacher_pdfs: teacherPdfs
    }).eq('session_id', OE_EDIT_PDF.sessionId);
    if (error) throw error;

    await oeRemoveStoragePaths(OE_EDIT_PDF.removedPaths);
    bootstrap.Modal.getInstance(document.getElementById('oeModal'))?.hide();
    OE_EDIT_PDF = null;
    alert('บันทึกการตั้งค่าเอกสาร PDF เรียบร้อยแล้ว');
    await oeLoad();
  } catch (err) {
    await oeRemoveStoragePaths(uploadedPaths);
    alert('บันทึกไม่สำเร็จ: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML = oldHtml;
  }
}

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
        pdfMode: se.pdf_mode || 'none',
        maxPdfFiles: Number(se.max_pdf_files) || 0,
        maxPdfSizeMb: Number(se.max_pdf_size_mb) || 20,
        teacherPdfs: Array.isArray(se.teacher_pdfs) ? se.teacher_pdfs : [],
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
  oeOnPdfModeChange(); oeRenderNewTeacherPdfs();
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
  const cMcq = qs.filter(q => isMcqType(q.qType)).length;
  const cTf = qs.filter(q => isTFType(q.qType)).length;
  const cMatch = qs.filter(q => isMatchType(q.qType)).length;
  const cOrder = qs.filter(q => isOrderType(q.qType)).length;
  const breakdown = [
    cMcq ? `ปรนัย ${cMcq}` : '',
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
  if (!qs.length) return alert('ไม่มีข้อสอบที่ตรวจอัตโนมัติได้ในตะกร้า (ปรนัย / ถูก-ผิด / จับคู่ / เรียงลำดับ)');
  const v = id => document.getElementById(id).value.trim(), c = id => document.getElementById(id).checked;
  const g = v('oeGrade');
  const title = v('oeTitle');
  if (!title) return alert('กรุณาระบุชื่อรอบการสอบ');
  const rooms = g ? [...document.querySelectorAll('.oe-room:checked')].map(x => x.value) : [];
  if (g && !rooms.length) return alert('กรุณาเลือกห้องเรียนอย่างน้อย 1 ห้อง');

  const pdfMode = v('oePdfMode') || 'none';
  let maxPdfFiles = 0;
  let maxPdfSizeMb = 20;
  if (pdfMode === 'student_upload') {
    maxPdfFiles = Math.floor(Number(v('oeMaxPdfFiles')));
    maxPdfSizeMb = Math.floor(Number(v('oeMaxPdfSize')));
    if (!maxPdfFiles || maxPdfFiles < 1 || maxPdfFiles > OE_PDF_MAX_COUNT) {
      return alert(`กรุณาระบุจำนวนไฟล์ PDF สูงสุดระหว่าง 1 ถึง ${OE_PDF_MAX_COUNT} ไฟล์`);
    }
    if (!maxPdfSizeMb || maxPdfSizeMb < 1 || maxPdfSizeMb > OE_PDF_MAX_MB_LIMIT) {
      return alert(`กรุณาระบุขนาดสูงสุดต่อไฟล์ระหว่าง 1 ถึง ${OE_PDF_MAX_MB_LIMIT} MB`);
    }
  } else if (pdfMode === 'teacher_only' && !OE_NEW_TEACHER_PDFS.length) {
    return alert('กรุณาแนบเอกสาร PDF ของครูอย่างน้อย 1 ไฟล์ หรือเปลี่ยนนโยบายเอกสาร');
  }

  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  const sessionId = `EX${String(d.getFullYear()).slice(-2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;

  const btn = document.getElementById('oeBtnCreateSession');
  const oldBtnHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> กำลังสร้างรอบสอบ...';
  }

  const uploadedPaths = [];
  try {
    const teacherPdfs = [];
    if (pdfMode === 'teacher_only') {
      for (const item of OE_NEW_TEACHER_PDFS) {
        if (item.source === 'file' && item.file) {
          const uploaded = await oeUploadTeacherPdf(item.file, sessionId);
          uploadedPaths.push(uploaded.path);
          teacherPdfs.push(uploaded);
        } else if (item.url) {
          teacherPdfs.push({ name: item.name, url: item.url, path: '', size: Number(item.size) || 0 });
        }
      }
      maxPdfFiles = teacherPdfs.length;
    }

    const payload = {
      session_id: sessionId, title, course_type: qs[0].courseType || '', grade_level: g,
      target_rooms: rooms.length ? rooms.join(',') : 'ALL',
      question_ids: qs.map(q => q.id),
      time_limit_min: Number(v('oeTime')) || 0,
      start_at: v('oeStart') ? new Date(v('oeStart')).toISOString() : null,
      end_at: v('oeEnd') ? new Date(v('oeEnd')).toISOString() : null,
      access_code: v('oeCode'),
      max_attempts: Number(v('oeAttempts')) || 1,
      shuffle_questions: c('oeShufQ'),
      shuffle_choices: c('oeShufC'),
      show_score: c('oeShowScore'),
      show_answers: c('oeShowAns'),
      pdf_mode: pdfMode,
      max_pdf_files: maxPdfFiles,
      max_pdf_size_mb: maxPdfSizeMb,
      teacher_pdfs: teacherPdfs,
      status: 'Open'
    };

    const { error } = await sb.from('exam_sessions').insert(payload);
    if (error) throw error;

    OE_NEW_TEACHER_PDFS = [];
    const modeEl = document.getElementById('oePdfMode');
    if (modeEl) modeEl.value = 'none';
    oeOnPdfModeChange();
    oeRenderNewTeacherPdfs();

    alert('เปิดรอบการสอบรหัส ' + sessionId + ' เรียบร้อยแล้ว');
    await oeLoad();
  } catch (err) {
    // หากบันทึกรอบสอบไม่สำเร็จ ลบไฟล์ที่เพิ่งอัปโหลดทิ้งเพื่อกันไฟล์ค้างใน Storage
    await oeRemoveStoragePaths(uploadedPaths);
    alert('สร้างรอบสอบไม่สำเร็จ: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = oldBtnHtml;
    }
  }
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
    <td><b>${oeEsc(s.title)}</b><div class="text-muted small">${oeEsc(s.id)}${s.accessCode ? ' · รหัส: <b>' + oeEsc(s.accessCode) + '</b>' : ''}</div><div>${oeFormatPdfBadge(s)}</div></td>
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
      <button class="btn btn-sm btn-outline-dark" title="ตั้งค่าเอกสาร PDF" onclick="oeOpenPdfModal('${oeEsc(s.id)}')"><i class="bi bi-file-earmark-pdf"></i> PDF</button>
      <button class="btn btn-sm btn-outline-${s.status === 'Open' ? 'secondary' : 'success'}" onclick="oeSetStatus('${oeEsc(s.id)}','${s.status === 'Open' ? 'Closed' : 'Open'}')">${s.status === 'Open' ? 'ปิดสอบ' : 'เปิดสอบ'}</button>
      <button class="btn btn-sm btn-outline-primary" onclick="jumpToResultSession('${oeEsc(s.id)}', 'ALL')">ผล & ทุจริต</button>
      <button class="btn btn-sm btn-outline-info" onclick="jumpToAnalysisSession('${oeEsc(s.id)}')">p / r</button>
      <button class="btn btn-sm btn-outline-danger" title="เก็บเข้าคลัง" onclick="oeSetStatus('${oeEsc(s.id)}','Archived')"><i class="bi bi-archive"></i></button>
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