// #region JS: Floating PDF Viewer (Pre-Attach on Portal + Read-Only During Exam)
(function () {
  const PDFJS_WORKER_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const PDFV_MAX_FILES_HARD = 10;
  const PDFV_MAX_MB_HARD = 50;

  // ตัวแปรสื่อสารกับ proctor.js / api.js (ไม่มี File Picker Grace ระหว่างสอบแล้ว)
  window.LAST_PDF_INTERACTION_MS = 0;
  window.IS_DRAGGING_PDF = false;

  const PDFV_STATE = {
    mode: 'none',           // none | student_upload | teacher_only
    context: 'none',        // none | portal_preview | exam
    activeSessionId: '',
    // เก็บไฟล์ PDF ที่นักเรียนแนบไว้ก่อนเข้าสอบ แยกตาม session_id -> [{ id, name, size, source:'local', bytes:Uint8Array }]
    preattachedBySession: new Map(),
    files: [],              // รายการไฟล์ที่แสดงอยู่ในหน้าต่าง PDF ปัจจุบัน
    activeFileId: '',
    pdfDoc: null,
    renderTask: null,
    loadToken: 0,
    page: 1,
    numPages: 0,
    scale: 1.0,
    fitWidth: true,
    rotation: 0,
    isOpen: false,
    isMinimized: false,
    isMaximized: false,
    initialized: false,
    lastLayoutPos: null
  };

  const pdfvEsc = (s) => {
    if (typeof window.esc === 'function') return window.esc(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  };

  function pdfvSafeDomId(sid) {
    return String(sid || '').replace(/[^a-zA-Z0-9_-]/g, (ch) => `_${ch.charCodeAt(0).toString(16)}_`);
  }

  function pdfvFormatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function pdfvIsSafeHttpUrl(raw) {
    try {
      const u = new URL(String(raw || '').trim());
      return u.protocol === 'https:' || u.protocol === 'http:';
    } catch (_) {
      return false;
    }
  }

  function pdfvIsPdfFile(file) {
    return Boolean(file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '')));
  }

  function pdfvIsExamRunning() {
    return typeof isExamActive === 'function' ? isExamActive() : Boolean(typeof EXAM_STATE !== 'undefined' && EXAM_STATE);
  }

  function pdfvFindSessionObj(sessionId) {
    const sid = String(sessionId || '');
    if (!sid) return null;
    if (typeof EXAM_STATE !== 'undefined' && EXAM_STATE && EXAM_STATE.session && String(EXAM_STATE.session.session_id) === sid) {
      return EXAM_STATE.session;
    }
    if (typeof PORTAL_SESSIONS !== 'undefined' && Array.isArray(PORTAL_SESSIONS)) {
      return PORTAL_SESSIONS.find((s) => String(s.session_id) === sid) || null;
    }
    return null;
  }

  function pdfvNormalizeSessionConfig(se) {
    if (!se) {
      return { sessionId: '', mode: 'none', maxFiles: 0, maxSizeMb: 20, teacherPdfs: [] };
    }

    const rawMode = String(se.pdf_mode || se.pdfMode || 'none').trim().toLowerCase();
    const mode = (rawMode === 'student_upload' || rawMode === 'teacher_only') ? rawMode : 'none';

    const rawMaxFiles = Number(se.max_pdf_files ?? se.maxPdfFiles ?? 1);
    const maxFiles = Math.max(1, Math.min(PDFV_MAX_FILES_HARD, Math.floor(rawMaxFiles || 1)));

    const rawMaxSize = Number(se.max_pdf_size_mb ?? se.maxPdfSizeMb ?? 20);
    const maxSizeMb = Math.max(1, Math.min(PDFV_MAX_MB_HARD, Math.floor(rawMaxSize || 20)));

    const rawTeacher = Array.isArray(se.teacher_pdfs)
      ? se.teacher_pdfs
      : (Array.isArray(se.teacherPdfs) ? se.teacherPdfs : []);

    const teacherPdfs = rawTeacher
      .filter((p) => p && pdfvIsSafeHttpUrl(p.url))
      .map((p, idx) => ({
        id: `teacher_${idx}_${String(p.path || p.name || '').slice(0, 24)}`,
        name: String(p.name || `เอกสารประกอบ_${idx + 1}.pdf`),
        size: Number(p.size) || 0,
        source: 'teacher',
        url: String(p.url).trim()
      }));

    return {
      sessionId: String(se.session_id || se.id || ''),
      mode,
      maxFiles: mode === 'teacher_only' ? teacherPdfs.length : maxFiles,
      maxSizeMb,
      teacherPdfs
    };
  }

  function pdfvGetPreattachedList(sessionId) {
    const sid = String(sessionId || '');
    return PDFV_STATE.preattachedBySession.get(sid) || [];
  }

  function pdfvEnsureWorker() {
    if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
      return true;
    }
    return false;
  }

  function pdfvEl(id) {
    return document.getElementById(id);
  }

  // ==================== การสื่อสารกับระบบกันโกง (Proctor) ====================
  window.markPdfInteraction = function () {
    window.LAST_PDF_INTERACTION_MS = Date.now();
  };

  window.isPdfViewerTarget = function (node) {
    return Boolean(node && node.closest && (
      node.closest('#floatingPdfViewer') ||
      node.closest('.pdfv-panel') ||
      node.closest('#btnOpenPdfViewer') ||
      node.closest('button[onclick*="togglePdfViewer"]')
    ));
  };

  // อนุญาต dragstart / selectstart เฉพาะแถบควบคุมหน้าต่าง PDF (คงการบล็อกคลิกขวา/คัดลอกบน Canvas)
  window.isPdfViewerControlTarget = function (node) {
    return Boolean(node && node.closest && (
      node.closest('#pdfvDragHandle') ||
      node.closest('#pdfvResizeHandle') ||
      node.closest('.pdfv-toolbar') ||
      node.closest('.pdfv-filebar') ||
      node.closest('#pdfvPageInput') ||
      node.closest('#pdfvFileSelect')
    ));
  };

  // สลับลำดับ z-index ระหว่างหน้าต่าง PDF กับเครื่องคิดเลข CASIO (ยังอยู่ใต้ Bootstrap Modal 1055)
  window.bringFloatingWindowToFront = function (targetId) {
    const pdfEl = pdfvEl('floatingPdfViewer');
    const calcEl = pdfvEl('floatingCalc');
    if (targetId === 'floatingPdfViewer') {
      if (pdfEl) {
        pdfEl.classList.add('is-front');
        pdfEl.style.zIndex = '1048';
      }
      if (calcEl) calcEl.style.zIndex = '1045';
    } else if (targetId === 'floatingCalc') {
      if (pdfEl) {
        pdfEl.classList.remove('is-front');
        pdfEl.style.zIndex = '1045';
      }
      if (calcEl) calcEl.style.zIndex = '1048';
    }
  };

  // ==================== กล่องแนบไฟล์ก่อนเข้าสอบ (Portal Cards & Start Rules Chip) ====================
  window.getPortalPdfStatusChipHTML = function (se) {
    const cfg = pdfvNormalizeSessionConfig(se);
    if (cfg.mode === 'teacher_only') {
      return `<span class="meta-chip text-primary bg-primary bg-opacity-10"><i class="bi bi-file-earmark-pdf"></i> เอกสารครู ${cfg.teacherPdfs.length} ไฟล์</span>`;
    }
    if (cfg.mode === 'student_upload') {
      const cnt = pdfvGetPreattachedList(cfg.sessionId).length;
      if (cnt > 0) {
        return `<span class="meta-chip text-success bg-success bg-opacity-10"><i class="bi bi-file-earmark-check-fill"></i> แนบ PDF แล้ว ${cnt}/${cfg.maxFiles} ไฟล์ (ดูได้อย่างเดียวขณะสอบ)</span>`;
      }
      return `<span class="meta-chip text-warning bg-warning bg-opacity-25 text-dark"><i class="bi bi-exclamation-circle"></i> ยังไม่ได้แนบ PDF (ขณะสอบแนบเพิ่มไม่ได้)</span>`;
    }
    return '';
  };

  function pdfvBuildAttachBoxInnerHTML(se, canAttach) {
    const cfg = pdfvNormalizeSessionConfig(se);
    if (cfg.mode === 'none') return '';

    if (cfg.mode === 'teacher_only') {
      return `
        <div class="pdfv-card-box is-teacher">
          <div class="pdfv-card-head">
            <span><i class="bi bi-file-earmark-pdf-fill text-primary me-1"></i>เอกสารประกอบจากครู</span>
            <span class="badge bg-primary bg-opacity-10 text-primary">${cfg.teacherPdfs.length} ไฟล์</span>
          </div>
          <div class="pdfv-card-note">เปิดดูได้ภายในหน้าสอบหลังกดเริ่มทำข้อสอบ</div>
        </div>
      `;
    }

    const list = pdfvGetPreattachedList(cfg.sessionId);
    const sidEsc = pdfvEsc(cfg.sessionId);
    const safeId = pdfvSafeDomId(cfg.sessionId);
    const isFull = list.length >= cfg.maxFiles;

    const filesHTML = list.length
      ? `<div class="pdfv-card-files">
          ${list.map((f) => `
            <div class="pdfv-card-file-item">
              <div class="pdfv-card-file-name" title="${pdfvEsc(f.name)}">
                <i class="bi bi-file-earmark-pdf-fill text-danger flex-shrink-0"></i>
                <span class="text-truncate">${pdfvEsc(f.name)}</span>
                <span class="pdfv-card-file-size">${pdfvEsc(pdfvFormatBytes(f.size))}</span>
              </div>
              <div class="pdfv-card-file-actions">
                <button type="button" class="btn btn-sm btn-outline-primary py-0 px-2"
                  title="ดูตัวอย่างไฟล์"
                  onclick="pdfvPreviewPortalFile('${sidEsc}', '${pdfvEsc(f.id)}')">
                  <i class="bi bi-eye"></i>
                </button>
                ${canAttach ? `
                  <button type="button" class="btn btn-sm btn-outline-danger py-0 px-2"
                    title="นำไฟล์ออก"
                    onclick="pdfvRemovePortalFile('${sidEsc}', '${pdfvEsc(f.id)}')">
                    <i class="bi bi-x-lg"></i>
                  </button>
                ` : ''}
              </div>
            </div>
          `).join('')}
        </div>`
      : `<div class="pdfv-card-empty">ยังไม่ได้แนบไฟล์ PDF</div>`;

    const attachCtrlHTML = canAttach
      ? `
        <div class="d-flex align-items-center justify-content-between gap-2 mt-2 flex-wrap">
          <button type="button" class="btn btn-sm ${isFull ? 'btn-outline-secondary' : 'btn-outline-primary'} rounded-3 fw-semibold"
            ${isFull ? 'disabled' : ''}
            onclick="pdfvTriggerPortalUpload('${safeId}')">
            <i class="bi bi-paperclip me-1"></i>${isFull ? 'แนบครบจำนวนแล้ว' : 'แนบไฟล์ PDF'}
          </button>
          <span class="pdfv-card-limit">สูงสุด ${cfg.maxFiles} ไฟล์ · ไม่เกิน ${cfg.maxSizeMb} MB/ไฟล์</span>
        </div>
        <input type="file" id="pdfvPortalInput_${safeId}" class="d-none"
          accept="application/pdf,.pdf" ${cfg.maxFiles > 1 ? 'multiple' : ''}
          onchange="pdfvHandlePortalFileSelect(event, '${sidEsc}')">
      `
      : '';

    return `
      <div class="pdfv-card-box ${list.length ? 'has-files' : ''}">
        <div class="pdfv-card-head">
          <span><i class="bi bi-file-earmark-pdf-fill text-danger me-1"></i>แนบเอกสาร PDF ก่อนเข้าสอบ (Open-Book)</span>
          <span class="badge ${list.length ? 'bg-success bg-opacity-10 text-success' : 'bg-secondary bg-opacity-10 text-secondary'}">${list.length}/${cfg.maxFiles}</span>
        </div>
        ${filesHTML}
        ${attachCtrlHTML}
        <div class="pdfv-card-note mt-1">
          <i class="bi bi-shield-check me-1"></i>ขณะทำข้อสอบจะเปิดดูได้อย่างเดียว (แนบเพิ่มไม่ได้) · ไฟล์อ่านในเครื่องเท่านั้น หากรีเฟรชหน้าเว็บต้องแนบใหม่
        </div>
      </div>
    `;
  }

  window.renderPortalPdfAttachBox = function (se, canAttach = true) {
    const cfg = pdfvNormalizeSessionConfig(se);
    if (cfg.mode === 'none') return '';
    const safeId = pdfvSafeDomId(cfg.sessionId);
    const flag = canAttach ? '1' : '0';
    return `<div id="pdfvCardBox_${safeId}" data-can-attach="${flag}" class="mb-3">${pdfvBuildAttachBoxInnerHTML(se, canAttach)}</div>`;
  };

  function pdfvRefreshPortalCardBox(sessionId) {
    const safeId = pdfvSafeDomId(sessionId);
    const wrap = pdfvEl(`pdfvCardBox_${safeId}`);
    if (!wrap) return;
    const se = pdfvFindSessionObj(sessionId);
    if (!se) return;
    const canAttach = wrap.getAttribute('data-can-attach') !== '0';
    wrap.innerHTML = pdfvBuildAttachBoxInnerHTML(se, canAttach);
  }

  window.pdfvTriggerPortalUpload = function (safeId) {
    if (pdfvIsExamRunning()) return;
    const input = pdfvEl(`pdfvPortalInput_${safeId}`);
    if (!input) return;
    input.value = '';
    input.click();
  };

  window.pdfvHandlePortalFileSelect = async function (ev, sessionId) {
    if (pdfvIsExamRunning()) return;
    const inputEl = ev && ev.target;
    const files = Array.from((inputEl && inputEl.files) || []);
    if (!files.length) return;

    const se = pdfvFindSessionObj(sessionId);
    if (!se) return;
    const cfg = pdfvNormalizeSessionConfig(se);
    if (cfg.mode !== 'student_upload') return;

    const list = pdfvGetPreattachedList(cfg.sessionId).slice();
    let changed = false;

    for (const file of files) {
      if (list.length >= cfg.maxFiles) {
        alert(`รอบสอบนี้อนุญาตให้แนบไฟล์ PDF ได้สูงสุด ${cfg.maxFiles} ไฟล์`);
        break;
      }
      if (!pdfvIsPdfFile(file)) {
        alert(`ไฟล์ "${file.name}" ไม่ใช่ไฟล์ PDF`);
        continue;
      }
      if (file.size > cfg.maxSizeMb * 1024 * 1024) {
        alert(`ไฟล์ "${file.name}" มีขนาดเกิน ${cfg.maxSizeMb} MB`);
        continue;
      }
      try {
        const ab = await file.arrayBuffer();
        list.push({
          id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          size: file.size,
          source: 'local',
          bytes: new Uint8Array(ab)
        });
        changed = true;
      } catch (err) {
        alert(`อ่านไฟล์ "${file.name}" ไม่สำเร็จ: ${err?.message || ''}`);
      }
    }

    if (inputEl) inputEl.value = '';
    if (changed) {
      PDFV_STATE.preattachedBySession.set(cfg.sessionId, list);
      pdfvRefreshPortalCardBox(cfg.sessionId);

      // หากกำลังเปิดดูตัวอย่างของรอบสอบนี้อยู่ ให้อัปเดตรายการในหน้าต่างตัวอย่างด้วย
      if (PDFV_STATE.context === 'portal_preview' && PDFV_STATE.activeSessionId === cfg.sessionId) {
        PDFV_STATE.files = list.slice();
        pdfvUpdateControls();
      }
    }
  };

  window.pdfvRemovePortalFile = async function (sessionId, fileId) {
    if (pdfvIsExamRunning()) return;
    const sid = String(sessionId || '');
    const list = pdfvGetPreattachedList(sid).slice();
    const idx = list.findIndex((f) => f.id === fileId);
    if (idx < 0) return;

    list.splice(idx, 1);
    if (list.length) PDFV_STATE.preattachedBySession.set(sid, list);
    else PDFV_STATE.preattachedBySession.delete(sid);

    pdfvRefreshPortalCardBox(sid);

    // หากไฟล์ที่ลบกำลังเปิดดูตัวอย่างอยู่ ให้สลับไปไฟล์ถัดไปหรือปิดตัวอย่าง
    if (PDFV_STATE.context === 'portal_preview' && PDFV_STATE.activeSessionId === sid) {
      PDFV_STATE.files = list.slice();
      if (PDFV_STATE.activeFileId === fileId) {
        const nextFile = list[idx] || list[idx - 1] || null;
        if (nextFile) {
          await pdfvLoadFileById(nextFile.id);
        } else {
          await pdfvDestroyCurrentDoc();
          PDFV_STATE.activeFileId = '';
          window.pdfViewerHidePanelOnly();
        }
      } else {
        pdfvUpdateControls();
      }
    }
  };

  window.pdfvPreviewPortalFile = function (sessionId, fileId) {
    if (pdfvIsExamRunning()) return;
    const sid = String(sessionId || '');
    const list = pdfvGetPreattachedList(sid);
    if (!list.length) return;

    PDFV_STATE.context = 'portal_preview';
    PDFV_STATE.mode = 'student_upload';
    PDFV_STATE.activeSessionId = sid;
    PDFV_STATE.files = list.slice();

    const panel = pdfvEl('floatingPdfViewer');
    if (panel) {
      panel.classList.remove('hidden', 'minimized');
      PDFV_STATE.isOpen = true;
      PDFV_STATE.isMinimized = false;
      window.bringFloatingWindowToFront('floatingPdfViewer');
      pdfvClampPanelToViewport();
    }

    pdfvUpdateControls();
    pdfvLoadFileById(fileId || list[0].id);
  };

  // ==================== การจัดการ UI หน้าต่างลอย (Read-Only Renderer) ====================
  function pdfvClampPanelToViewport() {
    const panel = pdfvEl('floatingPdfViewer');
    if (!panel || panel.classList.contains('hidden') || PDFV_STATE.isMaximized) return;
    if (!panel.style.left || !panel.style.top) return;

    const rect = panel.getBoundingClientRect();
    const minTop = 64;
    const maxLeft = Math.max(4, window.innerWidth - Math.min(rect.width, 120));
    const maxTop = Math.max(minTop, window.innerHeight - 44);
    panel.style.left = `${Math.min(Math.max(4, rect.left), maxLeft)}px`;
    panel.style.top = `${Math.min(Math.max(minTop, rect.top), maxTop)}px`;
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
  }

  function pdfvSetLoading(show, text = 'กำลังโหลดเอกสาร PDF...') {
    const el = pdfvEl('pdfvLoadingOverlay');
    const txt = pdfvEl('pdfvLoadingText');
    if (txt) txt.textContent = text;
    if (el) el.classList.toggle('hidden', !show);
  }

  function pdfvShowMessage(html, isError = false) {
    const box = pdfvEl('pdfvStateBox');
    const canvasWrap = pdfvEl('pdfvCanvasWrap');
    if (canvasWrap) canvasWrap.classList.add('hidden');
    if (box) {
      box.className = `pdfv-state-box${isError ? ' is-error' : ''}`;
      box.innerHTML = html;
      box.classList.remove('hidden');
    }
  }

  function pdfvHideMessage() {
    const box = pdfvEl('pdfvStateBox');
    const canvasWrap = pdfvEl('pdfvCanvasWrap');
    if (box) box.classList.add('hidden');
    if (canvasWrap) canvasWrap.classList.remove('hidden');
  }

  function pdfvUpdateControls() {
    const selectEl = pdfvEl('pdfvFileSelect');
    const modeSub = pdfvEl('pdfvModeSub');
    const hintEl = pdfvEl('pdfvLimitHint');
    const prevBtn = pdfvEl('pdfvBtnPrev');
    const nextBtn = pdfvEl('pdfvBtnNext');
    const pageIn = pdfvEl('pdfvPageInput');
    const pageTot = pdfvEl('pdfvPageTotal');
    const zoomLbl = pdfvEl('pdfvZoomLabel');
    const topbarBadge = pdfvEl('pdfvTopbarCount');

    if (modeSub) {
      if (PDFV_STATE.context === 'portal_preview') {
        modeSub.textContent = `ตัวอย่างก่อนเข้าสอบ (${PDFV_STATE.files.length} ไฟล์)`;
      } else if (PDFV_STATE.mode === 'teacher_only') {
        modeSub.textContent = `เอกสารจากครู (${PDFV_STATE.files.length} ไฟล์) · ดูได้อย่างเดียว`;
      } else if (PDFV_STATE.mode === 'student_upload') {
        modeSub.textContent = `ไฟล์ที่แนบก่อนสอบ (${PDFV_STATE.files.length} ไฟล์) · ดูได้อย่างเดียว`;
      } else {
        modeSub.textContent = 'ปิดใช้งาน';
      }
    }

    if (topbarBadge) {
      topbarBadge.textContent = PDFV_STATE.context === 'exam' ? ` (${PDFV_STATE.files.length})` : '';
    }

    if (hintEl) {
      if (PDFV_STATE.context === 'portal_preview') {
        hintEl.textContent = 'หน้าต่างตัวอย่างสำหรับตรวจสอบไฟล์ก่อนเริ่มทำข้อสอบ (เพิ่ม/ลบไฟล์ได้ที่การ์ดรอบสอบ)';
        hintEl.classList.remove('hidden');
      } else if (PDFV_STATE.mode === 'student_upload') {
        hintEl.textContent = 'โหมดอ่านอย่างเดียวระหว่างสอบ — แสดงเฉพาะไฟล์ PDF ที่คุณแนบไว้ก่อนกดเข้าทำข้อสอบ';
        hintEl.classList.remove('hidden');
      } else if (PDFV_STATE.mode === 'teacher_only') {
        hintEl.textContent = 'โหมดอ่านอย่างเดียว — แสดงเฉพาะเอกสารประกอบการสอบที่ครูผู้สอนแนบให้ในรอบนี้';
        hintEl.classList.remove('hidden');
      } else {
        hintEl.classList.add('hidden');
      }
    }

    if (selectEl) {
      if (!PDFV_STATE.files.length) {
        selectEl.innerHTML = '<option value="">-- ไม่มีเอกสาร PDF --</option>';
        selectEl.disabled = true;
      } else {
        selectEl.innerHTML = PDFV_STATE.files.map((f) => {
          const sz = f.size ? ` (${pdfvFormatBytes(f.size)})` : '';
          return `<option value="${pdfvEsc(f.id)}" ${f.id === PDFV_STATE.activeFileId ? 'selected' : ''}>${pdfvEsc(f.name + sz)}</option>`;
        }).join('');
        selectEl.disabled = false;
      }
    }

    const hasDoc = Boolean(PDFV_STATE.pdfDoc && PDFV_STATE.numPages > 0);
    if (prevBtn) prevBtn.disabled = !hasDoc || PDFV_STATE.page <= 1;
    if (nextBtn) nextBtn.disabled = !hasDoc || PDFV_STATE.page >= PDFV_STATE.numPages;
    if (pageIn) {
      pageIn.disabled = !hasDoc;
      pageIn.value = hasDoc ? String(PDFV_STATE.page) : '';
      pageIn.max = hasDoc ? String(PDFV_STATE.numPages) : '1';
    }
    if (pageTot) pageTot.textContent = `/ ${hasDoc ? PDFV_STATE.numPages : 0}`;
    if (zoomLbl) zoomLbl.textContent = PDFV_STATE.fitWidth ? 'พอดี' : `${Math.round(PDFV_STATE.scale * 100)}%`;
  }

  async function pdfvDestroyCurrentDoc() {
    if (PDFV_STATE.renderTask && typeof PDFV_STATE.renderTask.cancel === 'function') {
      try { PDFV_STATE.renderTask.cancel(); } catch (_) { }
    }
    PDFV_STATE.renderTask = null;

    if (PDFV_STATE.pdfDoc && typeof PDFV_STATE.pdfDoc.destroy === 'function') {
      try { await PDFV_STATE.pdfDoc.destroy(); } catch (_) { }
    }
    PDFV_STATE.pdfDoc = null;
    PDFV_STATE.page = 1;
    PDFV_STATE.numPages = 0;
  }

  async function pdfvRenderPage() {
    const doc = PDFV_STATE.pdfDoc;
    const canvas = pdfvEl('pdfvCanvas');
    const viewportEl = pdfvEl('pdfvViewport');
    if (!doc || !canvas || !viewportEl) return;

    const myToken = PDFV_STATE.loadToken;
    if (PDFV_STATE.renderTask && typeof PDFV_STATE.renderTask.cancel === 'function') {
      try { PDFV_STATE.renderTask.cancel(); } catch (_) { }
      PDFV_STATE.renderTask = null;
    }

    pdfvSetLoading(true, `กำลังแสดงหน้า ${PDFV_STATE.page}...`);
    try {
      const page = await doc.getPage(PDFV_STATE.page);
      if (myToken !== PDFV_STATE.loadToken) return;

      const baseVp = page.getViewport({ scale: 1, rotation: PDFV_STATE.rotation });
      if (PDFV_STATE.fitWidth) {
        const availW = Math.max(180, viewportEl.clientWidth - 28);
        PDFV_STATE.scale = Math.max(0.4, Math.min(3.0, availW / baseVp.width));
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssVp = page.getViewport({ scale: PDFV_STATE.scale, rotation: PDFV_STATE.rotation });
      canvas.width = Math.floor(cssVp.width * dpr);
      canvas.height = Math.floor(cssVp.height * dpr);
      canvas.style.width = `${Math.floor(cssVp.width)}px`;
      canvas.style.height = `${Math.floor(cssVp.height)}px`;

      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      pdfvHideMessage();
      const renderTask = page.render({ canvasContext: ctx, viewport: cssVp });
      PDFV_STATE.renderTask = renderTask;
      await renderTask.promise;
      if (myToken === PDFV_STATE.loadToken) {
        PDFV_STATE.renderTask = null;
        pdfvUpdateControls();
      }
    } catch (err) {
      if (err && err.name === 'RenderingCancelledException') return;
      if (myToken === PDFV_STATE.loadToken) {
        pdfvShowMessage(
          `<i class="bi bi-exclamation-triangle-fill fs-4 d-block mb-2"></i>แสดงหน้า PDF ไม่สำเร็จ<div class="small mt-1 opacity-75">${pdfvEsc(err?.message || '')}</div>`,
          true
        );
      }
    } finally {
      if (myToken === PDFV_STATE.loadToken) {
        pdfvSetLoading(false);
      }
    }
  }

  async function pdfvLoadFileById(fileId) {
    const fileObj = PDFV_STATE.files.find((f) => f.id === fileId);
    if (!fileObj) {
      await pdfvDestroyCurrentDoc();
      PDFV_STATE.activeFileId = '';
      pdfvUpdateControls();
      pdfvShowMessage(
        PDFV_STATE.mode === 'student_upload'
          ? '<i class="bi bi-file-earmark-lock fs-2 d-block mb-2 text-warning"></i>คุณยังไม่ได้แนบไฟล์ PDF ก่อนกดเข้าทำข้อสอบ<div class="small mt-2 opacity-75">ระหว่างสอบไม่สามารถแนบไฟล์เพิ่มได้ (ดูได้อย่างเดียว)</div>'
          : '<i class="bi bi-file-earmark-pdf fs-2 d-block mb-2 opacity-50"></i>ยังไม่มีเอกสาร PDF ที่สามารถเปิดดูได้ในรอบสอบนี้'
      );
      return;
    }

    if (!pdfvEnsureWorker()) {
      pdfvShowMessage(
        '<i class="bi bi-wifi-off fs-3 d-block mb-2"></i>โหลดไลบรารี <strong>PDF.js</strong> ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่',
        true
      );
      return;
    }

    const myToken = ++PDFV_STATE.loadToken;
    PDFV_STATE.activeFileId = fileObj.id;
    await pdfvDestroyCurrentDoc();
    pdfvUpdateControls();
    pdfvSetLoading(true, `กำลังเปิด "${fileObj.name}"...`);

    try {
      const loadingTask = fileObj.source === 'local'
        ? window.pdfjsLib.getDocument({ data: fileObj.bytes.slice(0) })
        : window.pdfjsLib.getDocument({ url: fileObj.url, withCredentials: false });

      const doc = await loadingTask.promise;
      if (myToken !== PDFV_STATE.loadToken) {
        try { await doc.destroy(); } catch (_) { }
        return;
      }

      PDFV_STATE.pdfDoc = doc;
      PDFV_STATE.numPages = doc.numPages;
      PDFV_STATE.page = 1;
      PDFV_STATE.rotation = 0;
      PDFV_STATE.fitWidth = true;
      pdfvUpdateControls();
      await pdfvRenderPage();
    } catch (err) {
      if (myToken !== PDFV_STATE.loadToken) return;
      const isGDrive = fileObj.url && /drive\.google\.com/i.test(fileObj.url);
      const hint = isGDrive
        ? '<div class="small mt-2">ลิงก์ Google Drive มักติด CORS ทำให้เปิดในหน้าต่างสอบไม่ได้ กรุณาแจ้งครูอัปโหลดไฟล์ลง Supabase Storage โดยตรง</div>'
        : '<div class="small mt-2 opacity-75">ตรวจสอบว่าไฟล์ PDF ไม่เสียหาย ไม่ติดรหัสผ่าน และลิงก์ URL รองรับ CORS</div>';
      pdfvShowMessage(
        `<i class="bi bi-exclamation-octagon-fill fs-3 d-block mb-2"></i>เปิดไฟล์ <strong>${pdfvEsc(fileObj.name)}</strong> ไม่สำเร็จ${hint}`,
        true
      );
      pdfvSetLoading(false);
    }
  }

  // ==================== API ควบคุมหน้าต่างลอยระหว่างสอบ & Lifecycle ====================
  window.syncPdfViewerForActiveExam = function () {
    const se = (typeof EXAM_STATE !== 'undefined' && EXAM_STATE) ? EXAM_STATE.session : null;
    const cfg = pdfvNormalizeSessionConfig(se);
    const topBtn = pdfvEl('btnOpenPdfViewer');

    // ปิดตัวอย่างหน้า Portal เสมอเมื่อเข้าสู่หน้าทำข้อสอบ
    window.pdfViewerHidePanelOnly();

    if (cfg.mode === 'none') {
      PDFV_STATE.mode = 'none';
      PDFV_STATE.context = 'none';
      PDFV_STATE.activeSessionId = '';
      PDFV_STATE.files = [];
      if (topBtn) topBtn.classList.add('hidden');
      pdfvUpdateControls();
      return;
    }

    PDFV_STATE.context = 'exam';
    PDFV_STATE.mode = cfg.mode;
    PDFV_STATE.activeSessionId = cfg.sessionId;
    PDFV_STATE.files = cfg.mode === 'teacher_only'
      ? cfg.teacherPdfs.slice()
      : pdfvGetPreattachedList(cfg.sessionId).slice();

    if (topBtn) {
      topBtn.classList.remove('hidden');
      topBtn.title = cfg.mode === 'teacher_only'
        ? 'เปิดเอกสาร PDF ที่ครูแนบให้ (ดูได้อย่างเดียว)'
        : 'เปิดเอกสาร PDF ที่แนบไว้ก่อนเข้าสอบ (ดูได้อย่างเดียว)';
    }

    pdfvUpdateControls();
  };

  window.togglePdfViewer = function () {
    window.markPdfInteraction();
    const panel = pdfvEl('floatingPdfViewer');
    if (!panel) return;

    if (PDFV_STATE.context !== 'exam' && PDFV_STATE.context !== 'portal_preview') {
      if (pdfvIsExamRunning()) window.syncPdfViewerForActiveExam();
      if (PDFV_STATE.context !== 'exam') return;
    }

    const willOpen = panel.classList.contains('hidden');
    if (willOpen) {
      panel.classList.remove('hidden', 'minimized');
      PDFV_STATE.isOpen = true;
      PDFV_STATE.isMinimized = false;
      window.bringFloatingWindowToFront('floatingPdfViewer');
      pdfvClampPanelToViewport();

      if (!PDFV_STATE.pdfDoc) {
        if (PDFV_STATE.files.length) {
          const targetId = PDFV_STATE.activeFileId || PDFV_STATE.files[0].id;
          pdfvLoadFileById(targetId);
        } else {
          pdfvShowMessage(
            PDFV_STATE.mode === 'student_upload'
              ? '<i class="bi bi-file-earmark-lock fs-2 d-block mb-2 text-warning"></i>คุณยังไม่ได้แนบไฟล์ PDF ก่อนกดเข้าทำข้อสอบ<div class="small mt-2 opacity-75">ระหว่างสอบไม่สามารถแนบไฟล์เพิ่มได้ (ดูได้อย่างเดียว)</div>'
              : '<i class="bi bi-file-earmark-pdf fs-2 d-block mb-2 opacity-50"></i>รอบสอบนี้ยังไม่มีไฟล์ PDF ที่ครูแนบไว้'
          );
        }
      } else if (PDFV_STATE.fitWidth) {
        pdfvRenderPage();
      }
    } else {
      panel.classList.add('hidden');
      PDFV_STATE.isOpen = false;
    }
    pdfvUpdateControls();
  };

  window.pdfvToggleMinimize = function () {
    window.markPdfInteraction();
    const panel = pdfvEl('floatingPdfViewer');
    if (!panel) return;
    PDFV_STATE.isMinimized = !PDFV_STATE.isMinimized;
    panel.classList.toggle('minimized', PDFV_STATE.isMinimized);
    if (PDFV_STATE.isMinimized && PDFV_STATE.isMaximized) {
      PDFV_STATE.isMaximized = false;
      panel.classList.remove('maximized');
    }
    if (!PDFV_STATE.isMinimized && PDFV_STATE.pdfDoc && PDFV_STATE.fitWidth) {
      setTimeout(pdfvRenderPage, 40);
    }
  };

  window.pdfvToggleMaximize = function () {
    window.markPdfInteraction();
    const panel = pdfvEl('floatingPdfViewer');
    const icon = pdfvEl('pdfvMaxIcon');
    if (!panel) return;

    if (PDFV_STATE.isMinimized) {
      PDFV_STATE.isMinimized = false;
      panel.classList.remove('minimized');
    }

    PDFV_STATE.isMaximized = !PDFV_STATE.isMaximized;
    if (PDFV_STATE.isMaximized) {
      PDFV_STATE.lastLayoutPos = {
        left: panel.style.left,
        top: panel.style.top,
        right: panel.style.right,
        bottom: panel.style.bottom,
        width: panel.style.width,
        height: panel.style.height
      };
      panel.classList.add('maximized');
      if (icon) icon.className = 'bi bi-fullscreen-exit';
    } else {
      panel.classList.remove('maximized');
      if (PDFV_STATE.lastLayoutPos) {
        Object.assign(panel.style, PDFV_STATE.lastLayoutPos);
      }
      if (icon) icon.className = 'bi bi-arrows-fullscreen';
      pdfvClampPanelToViewport();
    }

    window.bringFloatingWindowToFront('floatingPdfViewer');
    if (PDFV_STATE.pdfDoc) setTimeout(pdfvRenderPage, 50);
  };

  window.pdfvSelectFile = function (fileId) {
    window.markPdfInteraction();
    if (fileId && fileId !== PDFV_STATE.activeFileId) {
      pdfvLoadFileById(fileId);
    }
  };

  window.pdfvPrevPage = function () {
    window.markPdfInteraction();
    if (!PDFV_STATE.pdfDoc || PDFV_STATE.page <= 1) return;
    PDFV_STATE.page -= 1;
    pdfvRenderPage();
  };

  window.pdfvNextPage = function () {
    window.markPdfInteraction();
    if (!PDFV_STATE.pdfDoc || PDFV_STATE.page >= PDFV_STATE.numPages) return;
    PDFV_STATE.page += 1;
    pdfvRenderPage();
  };

  window.pdfvJumpToPage = function (val) {
    window.markPdfInteraction();
    if (!PDFV_STATE.pdfDoc) return;
    const target = Math.max(1, Math.min(PDFV_STATE.numPages, Math.floor(Number(val) || 1)));
    PDFV_STATE.page = target;
    pdfvRenderPage();
  };

  window.pdfvZoom = function (delta) {
    window.markPdfInteraction();
    if (!PDFV_STATE.pdfDoc) return;
    PDFV_STATE.fitWidth = false;
    PDFV_STATE.scale = Math.max(0.4, Math.min(3.0, +(PDFV_STATE.scale + delta).toFixed(2)));
    pdfvRenderPage();
  };

  window.pdfvFitWidth = function () {
    window.markPdfInteraction();
    if (!PDFV_STATE.pdfDoc) return;
    PDFV_STATE.fitWidth = true;
    pdfvRenderPage();
  };

  window.pdfvRotate = function () {
    window.markPdfInteraction();
    if (!PDFV_STATE.pdfDoc) return;
    PDFV_STATE.rotation = (PDFV_STATE.rotation + 90) % 360;
    pdfvRenderPage();
  };

  // ซ่อนหน้าต่าง PDF แต่ยังเก็บไฟล์ที่แนบไว้ล่วงหน้าของรอบอื่น (ใช้ตอนกลับมาหน้า Portal)
  window.pdfViewerHidePanelOnly = function () {
    PDFV_STATE.loadToken += 1;
    pdfvDestroyCurrentDoc();
    PDFV_STATE.context = 'none';
    PDFV_STATE.mode = 'none';
    PDFV_STATE.activeSessionId = '';
    PDFV_STATE.files = [];
    PDFV_STATE.activeFileId = '';
    PDFV_STATE.isOpen = false;
    PDFV_STATE.isMinimized = false;
    PDFV_STATE.isMaximized = false;
    window.IS_DRAGGING_PDF = false;

    const panel = pdfvEl('floatingPdfViewer');
    const topBtn = pdfvEl('btnOpenPdfViewer');
    const icon = pdfvEl('pdfvMaxIcon');
    if (panel) {
      panel.classList.add('hidden');
      panel.classList.remove('minimized', 'maximized', 'is-front');
    }
    if (topBtn) topBtn.classList.add('hidden');
    if (icon) icon.className = 'bi bi-arrows-fullscreen';
    pdfvUpdateControls();
  };

  // ล้างไฟล์เฉพาะรอบสอบที่ส่งเรียบร้อยแล้ว
  window.pdfViewerResetForExamEnd = function (sessionId) {
    if (sessionId) {
      PDFV_STATE.preattachedBySession.delete(String(sessionId));
    }
    window.pdfViewerHidePanelOnly();
  };

  // ล้างไฟล์ทุกรอบสอบออกจากหน่วยความจำ (ใช้ตอน Logout)
  window.pdfViewerResetForLogout = function () {
    PDFV_STATE.preattachedBySession.clear();
    window.pdfViewerHidePanelOnly();
  };

  // ==================== Drag & Resize (Pointer Events รองรับทั้งเมาส์และ iPad/Touch) ====================
  function initPdfvDragAndResize() {
    const panel = pdfvEl('floatingPdfViewer');
    const handle = pdfvEl('pdfvDragHandle');
    const resizeHandle = pdfvEl('pdfvResizeHandle');
    if (!panel || !handle) return;

    let dragOffsetX = 0;
    let dragOffsetY = 0;

    handle.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || PDFV_STATE.isMaximized) return;
      window.markPdfInteraction();
      window.bringFloatingWindowToFront('floatingPdfViewer');

      const rect = panel.getBoundingClientRect();
      panel.style.left = `${rect.left}px`;
      panel.style.top = `${rect.top}px`;
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';

      dragOffsetX = e.clientX - rect.left;
      dragOffsetY = e.clientY - rect.top;
      window.IS_DRAGGING_PDF = true;
      try { handle.setPointerCapture(e.pointerId); } catch (_) { }
    });

    handle.addEventListener('pointermove', (e) => {
      if (!window.IS_DRAGGING_PDF) return;
      window.markPdfInteraction();
      const rect = panel.getBoundingClientRect();
      const minTop = 64;
      const maxLeft = Math.max(4, window.innerWidth - Math.min(rect.width, 120));
      const maxTop = Math.max(minTop, window.innerHeight - 44);
      panel.style.left = `${Math.min(Math.max(4, e.clientX - dragOffsetX), maxLeft)}px`;
      panel.style.top = `${Math.min(Math.max(minTop, e.clientY - dragOffsetY), maxTop)}px`;
    });

    const endDrag = () => {
      if (!window.IS_DRAGGING_PDF) return;
      window.IS_DRAGGING_PDF = false;
      window.markPdfInteraction();
    };
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);

    if (resizeHandle) {
      let resizing = false;
      let startX = 0;
      let startY = 0;
      let startW = 0;
      let startH = 0;

      resizeHandle.addEventListener('pointerdown', (e) => {
        if (PDFV_STATE.isMaximized || PDFV_STATE.isMinimized) return;
        e.stopPropagation();
        window.markPdfInteraction();
        window.bringFloatingWindowToFront('floatingPdfViewer');

        const rect = panel.getBoundingClientRect();
        panel.style.left = `${rect.left}px`;
        panel.style.top = `${rect.top}px`;
        panel.style.right = 'auto';
        panel.style.bottom = 'auto';

        resizing = true;
        window.IS_DRAGGING_PDF = true;
        startX = e.clientX;
        startY = e.clientY;
        startW = rect.width;
        startH = rect.height;
        try { resizeHandle.setPointerCapture(e.pointerId); } catch (_) { }
      });

      resizeHandle.addEventListener('pointermove', (e) => {
        if (!resizing) return;
        window.markPdfInteraction();
        const rect = panel.getBoundingClientRect();
        const maxW = window.innerWidth - rect.left - 8;
        const maxH = window.innerHeight - rect.top - 8;
        panel.style.width = `${Math.max(280, Math.min(maxW, startW + (e.clientX - startX)))}px`;
        panel.style.height = `${Math.max(220, Math.min(maxH, startH + (e.clientY - startY)))}px`;
      });

      const endResize = () => {
        if (!resizing) return;
        resizing = false;
        window.IS_DRAGGING_PDF = false;
        window.markPdfInteraction();
        if (PDFV_STATE.pdfDoc && PDFV_STATE.fitWidth) {
          pdfvRenderPage();
        }
      };
      resizeHandle.addEventListener('pointerup', endResize);
      resizeHandle.addEventListener('pointercancel', endResize);
    }

    const calcEl = pdfvEl('floatingCalc');
    if (calcEl) {
      calcEl.addEventListener('pointerdown', () => {
        window.bringFloatingWindowToFront('floatingCalc');
      });
    }
  }

  window.initPdfViewer = function () {
    if (PDFV_STATE.initialized) return;
    PDFV_STATE.initialized = true;

    const panel = pdfvEl('floatingPdfViewer');
    if (panel) {
      panel.addEventListener('pointerdown', () => {
        window.markPdfInteraction();
        window.bringFloatingWindowToFront('floatingPdfViewer');
      });
      const vp = pdfvEl('pdfvViewport');
      if (vp) {
        vp.addEventListener('scroll', window.markPdfInteraction, { passive: true });
        vp.addEventListener('wheel', window.markPdfInteraction, { passive: true });
      }
    }

    window.addEventListener('resize', () => {
      pdfvClampPanelToViewport();
      if (PDFV_STATE.isOpen && !PDFV_STATE.isMinimized && PDFV_STATE.pdfDoc && PDFV_STATE.fitWidth) {
        clearTimeout(window.__pdfvResizeDebounce);
        window.__pdfvResizeDebounce = setTimeout(pdfvRenderPage, 180);
      }
    });

    initPdfvDragAndResize();
    pdfvUpdateControls();
  };
})();
// #endregion