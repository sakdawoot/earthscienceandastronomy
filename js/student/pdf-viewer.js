// #region JS: Floating PDF Viewer (PDF.js + Proctor-Safe)
(function () {
  const PDFJS_WORKER_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const PDFV_MAX_FILES_HARD = 10;
  const PDFV_MAX_MB_HARD = 50;
  const PDFV_PICKER_GRACE_MS = 60000; // เพดานสูงสุด 60 วินาที และปิดทันทีเมื่อเลือก/ยกเลิกไฟล์

  // ตัวแปรสื่อสารกับ proctor.js / api.js
  window.LAST_PDF_INTERACTION_MS = 0;
  window.IS_DRAGGING_PDF = false;
  window.PDF_FILE_PICKER_GRACE_UNTIL_MS = 0;

  const PDFV_STATE = {
    mode: 'none', // none | student_upload | teacher_only
    sessionId: '',
    maxFiles: 0,
    maxSizeMb: 20,
    files: [], // [{ id, name, size, source: 'teacher'|'local', url?, bytes? }]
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
    pickerTimer: null,
    initialized: false,
    lastLayoutPos: null
  };

  const pdfvEsc = (s) => {
    if (typeof window.esc === 'function') return window.esc(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  };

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

  function pdfvGetSessionConfig() {
    const se = (typeof EXAM_STATE !== 'undefined' && EXAM_STATE && EXAM_STATE.session) ? EXAM_STATE.session : null;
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

  function pdfvEnsureWorker() {
    if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
      return true;
    }
    return false;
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

  // อนุญาต dragstart / selectstart เฉพาะส่วนควบคุมหน้าต่าง PDF (กันลาก/คัดลอกเนื้อหาบน Canvas)
  window.isPdfViewerControlTarget = function (node) {
    return Boolean(node && node.closest && (
      node.closest('#pdfvDragHandle') ||
      node.closest('#pdfvResizeHandle') ||
      node.closest('.pdfv-toolbar') ||
      node.closest('.pdfv-filebar') ||
      node.closest('#pdfvPageInput') ||
      node.closest('#pdfvFileSelect') ||
      node.closest('#pdfvFileInput')
    ));
  };

  function beginPdfFilePickerGrace(ms = PDFV_PICKER_GRACE_MS) {
    if (PDFV_STATE.mode !== 'student_upload') return;
    window.PDF_FILE_PICKER_GRACE_UNTIL_MS = Date.now() + ms;
    window.markPdfInteraction();
    if (PDFV_STATE.pickerTimer) clearTimeout(PDFV_STATE.pickerTimer);
    PDFV_STATE.pickerTimer = setTimeout(() => {
      endPdfFilePickerGrace();
    }, ms + 200);
  }

  function endPdfFilePickerGrace() {
    if (PDFV_STATE.pickerTimer) {
      clearTimeout(PDFV_STATE.pickerTimer);
      PDFV_STATE.pickerTimer = null;
    }
    window.PDF_FILE_PICKER_GRACE_UNTIL_MS = 0;
  }

  window.isInPdfFilePickerGrace = function () {
    if (PDFV_STATE.mode !== 'student_upload') return false;
    if (typeof isExamActive === 'function' && !isExamActive()) return false;
    return Date.now() < (window.PDF_FILE_PICKER_GRACE_UNTIL_MS || 0);
  };

  // สลับลำดับ z-index หน้าต่าง PDF กับเครื่องคิดเลข CASIO
  window.bringFloatingWindowToFront = function (targetId) {
    const pdfEl = document.getElementById('floatingPdfViewer');
    const calcEl = document.getElementById('floatingCalc');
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

  // ==================== การจัดการสถานะ & UI ====================
  function pdfvEl(id) {
    return document.getElementById(id);
  }

  function pdfvClampPanelToViewport() {
    const panel = pdfvEl('floatingPdfViewer');
    if (!panel || panel.classList.contains('hidden') || PDFV_STATE.isMaximized) return;
    if (!panel.style.left || !panel.style.top) return;

    const rect = panel.getBoundingClientRect();
    const minTop = 64; // ไม่ให้แถบหัวมุดใต้ exam-topbar
    const maxLeft = Math.max(4, window.innerWidth - Math.min(rect.width, 120));
    const maxTop = Math.max(minTop, window.innerHeight - 44);
    const clampedLeft = Math.min(Math.max(4, rect.left), maxLeft);
    const clampedTop = Math.min(Math.max(minTop, rect.top), maxTop);

    panel.style.left = `${clampedLeft}px`;
    panel.style.top = `${clampedTop}px`;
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
    const uploadBtn = pdfvEl('pdfvBtnUpload');
    const removeBtn = pdfvEl('pdfvBtnRemoveFile');
    const modeSub = pdfvEl('pdfvModeSub');
    const hintEl = pdfvEl('pdfvLimitHint');
    const prevBtn = pdfvEl('pdfvBtnPrev');
    const nextBtn = pdfvEl('pdfvBtnNext');
    const pageIn = pdfvEl('pdfvPageInput');
    const pageTot = pdfvEl('pdfvPageTotal');
    const zoomLbl = pdfvEl('pdfvZoomLabel');
    const topbarBadge = pdfvEl('pdfvTopbarCount');

    if (modeSub) {
      modeSub.textContent = PDFV_STATE.mode === 'teacher_only'
        ? `เอกสารจากครู (${PDFV_STATE.files.length} ไฟล์)`
        : (PDFV_STATE.mode === 'student_upload'
          ? `Open-Book (${PDFV_STATE.files.length}/${PDFV_STATE.maxFiles} ไฟล์)`
          : 'ปิดใช้งาน');
    }

    if (topbarBadge) {
      topbarBadge.textContent = PDFV_STATE.files.length ? ` (${PDFV_STATE.files.length})` : '';
    }

    if (uploadBtn) {
      const canUpload = PDFV_STATE.mode === 'student_upload';
      uploadBtn.classList.toggle('hidden', !canUpload);
      uploadBtn.disabled = !canUpload || PDFV_STATE.files.length >= PDFV_STATE.maxFiles;
    }

    if (removeBtn) {
      const canRemove = PDFV_STATE.mode === 'student_upload' && Boolean(PDFV_STATE.activeFileId);
      removeBtn.classList.toggle('hidden', !canRemove);
    }

    if (hintEl) {
      if (PDFV_STATE.mode === 'student_upload') {
        hintEl.textContent = `แนบได้สูงสุด ${PDFV_STATE.maxFiles} ไฟล์ · ไม่เกิน ${PDFV_STATE.maxSizeMb} MB/ไฟล์ (อ่านในเครื่อง ไม่ส่งขึ้นเซิร์ฟเวอร์)`;
        hintEl.classList.remove('hidden');
      } else if (PDFV_STATE.mode === 'teacher_only') {
        hintEl.textContent = 'ใช้ได้เฉพาะเอกสารประกอบการสอบที่ครูผู้สอนแนบให้ในรอบนี้เท่านั้น';
        hintEl.classList.remove('hidden');
      } else {
        hintEl.classList.add('hidden');
      }
    }

    if (selectEl) {
      if (!PDFV_STATE.files.length) {
        selectEl.innerHTML = `<option value="">-- ${PDFV_STATE.mode === 'student_upload' ? 'ยังไม่ได้เลือกไฟล์ PDF' : 'ไม่มีเอกสาร'} --</option>`;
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
          ? '<i class="bi bi-file-earmark-arrow-up fs-2 d-block mb-2 text-info"></i>กดปุ่ม <strong>"เลือก PDF"</strong> ด้านบนเพื่อเปิดเอกสารประกอบการสอบ'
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
        // ส่งสำเนา slice(0) ทุกครั้ง กัน PDF.js Worker ยึด ArrayBuffer จนสลับไฟล์กลับไม่ได้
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

  // ==================== API สาธารณะ (เรียกจากปุ่ม HTML / lifecycle) ====================
  window.syncPdfViewerForActiveExam = function () {
    const cfg = pdfvGetSessionConfig();
    const topBtn = pdfvEl('btnOpenPdfViewer');
    const panel = pdfvEl('floatingPdfViewer');

    if (cfg.mode === 'none') {
      window.pdfViewerResetForLogout();
      return;
    }

    const sessionChanged = cfg.sessionId !== PDFV_STATE.sessionId || cfg.mode !== PDFV_STATE.mode;
    PDFV_STATE.mode = cfg.mode;
    PDFV_STATE.sessionId = cfg.sessionId;
    PDFV_STATE.maxFiles = cfg.maxFiles;
    PDFV_STATE.maxSizeMb = cfg.maxSizeMb;

    if (topBtn) {
      topBtn.classList.remove('hidden');
      topBtn.title = cfg.mode === 'teacher_only'
        ? 'เปิดเอกสาร PDF ที่ครูแนบให้'
        : 'เปิด/แนบเอกสาร PDF (Open-Book)';
    }

    if (sessionChanged) {
      pdfvDestroyCurrentDoc();
      PDFV_STATE.activeFileId = '';
      PDFV_STATE.isOpen = false;
      PDFV_STATE.isMinimized = false;
      PDFV_STATE.isMaximized = false;
      if (panel) panel.classList.add('hidden');
      if (cfg.mode === 'teacher_only') {
        PDFV_STATE.files = cfg.teacherPdfs.slice();
      } else {
        PDFV_STATE.files = [];
      }
    } else if (cfg.mode === 'teacher_only' && !PDFV_STATE.files.length && cfg.teacherPdfs.length) {
      PDFV_STATE.files = cfg.teacherPdfs.slice();
    }

    pdfvUpdateControls();
  };

  window.togglePdfViewer = function () {
    window.markPdfInteraction();
    if (PDFV_STATE.mode === 'none') {
      window.syncPdfViewerForActiveExam();
      if (PDFV_STATE.mode === 'none') return;
    }

    const panel = pdfvEl('floatingPdfViewer');
    if (!panel) return;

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
              ? '<i class="bi bi-file-earmark-arrow-up fs-2 d-block mb-2 text-info"></i>กดปุ่ม <strong>"เลือก PDF"</strong> ด้านบนเพื่อเปิดเอกสารประกอบการสอบ'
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

  window.pdfvTriggerFileUpload = function () {
    window.markPdfInteraction();
    if (PDFV_STATE.mode !== 'student_upload') return;
    if (PDFV_STATE.files.length >= PDFV_STATE.maxFiles) {
      alert(`รอบสอบนี้อนุญาตให้แนบเอกสาร PDF ได้สูงสุด ${PDFV_STATE.maxFiles} ไฟล์`);
      return;
    }
    const input = pdfvEl('pdfvFileInput');
    if (!input) return;
    input.value = '';
    beginPdfFilePickerGrace(PDFV_PICKER_GRACE_MS);
    input.click();
  };

  window.pdfvHandleFileSelected = async function (ev) {
    endPdfFilePickerGrace();
    window.markPdfInteraction();
    const files = Array.from((ev && ev.target && ev.target.files) || []);
    if (!files.length) return;

    let firstAddedId = '';
    for (const file of files) {
      if (PDFV_STATE.files.length >= PDFV_STATE.maxFiles) {
        alert(`แนบเอกสารครบจำนวนสูงสุด ${PDFV_STATE.maxFiles} ไฟล์แล้ว`);
        break;
      }
      if (!pdfvIsPdfFile(file)) {
        alert(`ไฟล์ "${file.name}" ไม่ใช่ไฟล์ PDF`);
        continue;
      }
      if (file.size > PDFV_STATE.maxSizeMb * 1024 * 1024) {
        alert(`ไฟล์ "${file.name}" มีขนาดเกิน ${PDFV_STATE.maxSizeMb} MB`);
        continue;
      }
      try {
        const ab = await file.arrayBuffer();
        const item = {
          id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          size: file.size,
          source: 'local',
          bytes: new Uint8Array(ab)
        };
        PDFV_STATE.files.push(item);
        if (!firstAddedId) firstAddedId = item.id;
      } catch (err) {
        alert(`อ่านไฟล์ "${file.name}" ไม่สำเร็จ: ${err?.message || ''}`);
      }
    }

    if (ev && ev.target) ev.target.value = '';
    pdfvUpdateControls();
    if (firstAddedId) {
      pdfvLoadFileById(firstAddedId);
    }
  };

  window.pdfvSelectFile = function (fileId) {
    window.markPdfInteraction();
    if (fileId && fileId !== PDFV_STATE.activeFileId) {
      pdfvLoadFileById(fileId);
    }
  };

  window.pdfvRemoveActiveFile = async function () {
    window.markPdfInteraction();
    if (PDFV_STATE.mode !== 'student_upload' || !PDFV_STATE.activeFileId) return;
    const idx = PDFV_STATE.files.findIndex((f) => f.id === PDFV_STATE.activeFileId);
    if (idx < 0) return;

    PDFV_STATE.files.splice(idx, 1);
    const nextFile = PDFV_STATE.files[idx] || PDFV_STATE.files[idx - 1] || null;
    await pdfvLoadFileById(nextFile ? nextFile.id : '');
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

  window.pdfViewerResetForLogout = function () {
    endPdfFilePickerGrace();
    PDFV_STATE.loadToken += 1;
    pdfvDestroyCurrentDoc();
    PDFV_STATE.mode = 'none';
    PDFV_STATE.sessionId = '';
    PDFV_STATE.files = [];
    PDFV_STATE.activeFileId = '';
    PDFV_STATE.isOpen = false;
    PDFV_STATE.isMinimized = false;
    PDFV_STATE.isMaximized = false;
    window.IS_DRAGGING_PDF = false;

    const panel = pdfvEl('floatingPdfViewer');
    const topBtn = pdfvEl('btnOpenPdfViewer');
    const icon = pdfvEl('pdfvMaxIcon');
    const input = pdfvEl('pdfvFileInput');
    if (panel) panel.classList.add('hidden', 'is-front');
    if (panel) panel.classList.remove('minimized', 'maximized');
    if (topBtn) topBtn.classList.add('hidden');
    if (icon) icon.className = 'bi bi-arrows-fullscreen';
    if (input) input.value = '';
    pdfvUpdateControls();
  };

  // ==================== Drag & Resize ด้วย Pointer Events (รองรับ Mouse + iPad/Touch) ====================
  function initPdfvDragAndResize() {
    const panel = pdfvEl('floatingPdfViewer');
    const handle = pdfvEl('pdfvDragHandle');
    const resizeHandle = pdfvEl('pdfvResizeHandle');
    if (!panel || !handle) return;

    // 1) Drag แถบหัวหน้าต่าง
    let dragOffsetX = 0;
    let dragOffsetY = 0;

    handle.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      if (PDFV_STATE.isMaximized) return;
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
      const nextLeft = Math.min(Math.max(4, e.clientX - dragOffsetX), maxLeft);
      const nextTop = Math.min(Math.max(minTop, e.clientY - dragOffsetY), maxTop);
      panel.style.left = `${nextLeft}px`;
      panel.style.top = `${nextTop}px`;
    });

    const endDrag = () => {
      if (!window.IS_DRAGGING_PDF) return;
      window.IS_DRAGGING_PDF = false;
      window.markPdfInteraction();
    };
    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);

    // 2) Resize มุมขวาล่าง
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

    // ยกเครื่องคิดเลขขึ้นหน้าเมื่อคลิกที่ตัวเครื่องคิดเลขเช่นกัน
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

    // ปิด Grace Window ทันทีเมื่อผู้ใช้กด Cancel หรือปิด File Picker กลับมายังหน้าต่างสอบ
    const fileInput = pdfvEl('pdfvFileInput');
    if (fileInput) {
      fileInput.addEventListener('cancel', endPdfFilePickerGrace);
    }
    window.addEventListener('focus', () => {
      if (window.PDF_FILE_PICKER_GRACE_UNTIL_MS > 0) {
        setTimeout(endPdfFilePickerGrace, 1200);
      }
    });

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