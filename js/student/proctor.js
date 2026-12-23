// #region JS: 09. DOM Guard, DevTools, Fullscreen & Watermark
/* ==================== ป้องกันส่วนขยาย AI, แปลภาษา และ Docked DevTools ==================== */
const EXTENSION_SIGNATURE_RE = /(chrome-extension:|safari-web-extension:|moz-extension:|edge-extension:|monica-|sider-|chatgpt-|copilot-|maxai-|merlin-|harpa-|liner-|goog-te-|skiptranslate|translated-ltr|translated-rtl)/i;

function isInjectedExtensionNode(node) {
  if (!node || node.nodeType !== 1) return false;
  const tag = (node.tagName || '').toUpperCase();
  const idStr = String(node.id || '');
  const clsStr = typeof node.className === 'string' ? node.className : '';
  const srcStr = String(node.getAttribute ? (node.getAttribute('src') || '') : '');

  // 1. ตรวจจับ URL หรือชื่อคลาส/ไอดีของส่วนขยายเบราว์เซอร์และ Google Translate ทุกตำแหน่ง
  if (
    EXTENSION_SIGNATURE_RE.test(srcStr) ||
    EXTENSION_SIGNATURE_RE.test(idStr) ||
    EXTENSION_SIGNATURE_RE.test(clsStr) ||
    EXTENSION_SIGNATURE_RE.test(tag)
  ) {
    return true;
  }

  // 2. ตรวจจับแท็ก <font> ที่ Google Translate มักแทรกครอบข้อความโจทย์
  if (tag === 'FONT' && node.closest && node.closest('#studentExamView')) {
    return true;
  }

  // ข้ามองค์ประกอบปกติของระบบสอบ (MathJax และ Bootstrap Modal)
  if (tag.startsWith('MJX-') || idStr.startsWith('MJX-')) return false;
  if (node.classList && node.classList.contains('modal-backdrop')) return false;
  if (
    node.closest &&
    (
      node.closest('#studentLoginView') ||
      node.closest('#studentExamView') ||
      node.closest('#studentPortalView') ||
      node.closest('#floatingCalc') ||
      node.closest('.fx350-panel') ||
      node.closest('#floatingPdfViewer') ||
      node.closest('.pdfv-panel') ||
      node.closest('#cheatWarningModal') ||
      node.closest('#confirmSubmitModal') ||
      node.closest('#examRulesModal') ||
      node.closest('#startRulesModal') ||
      node.closest('#antiCheatPolicyModal') ||
      node.closest('#submitResultModal') ||
      node.closest('#resultReviewModal') ||
      node.closest('.modal')
    )
  ) {
    return false;
  }

  // 3. ตรวจจับ <iframe>, Web Component (<tag-name>) หรือ Shadow DOM แปลกปลอมที่แทรกนอกพื้นที่ข้อสอบ
  if (tag === 'IFRAME') return true;
  if (tag.includes('-') && !tag.startsWith('MJX-')) return true;
  if (node.shadowRoot && (node.parentElement === document.body || node.parentElement === document.documentElement)) {
    return true;
  }
  if (node.parentElement === document.documentElement && tag !== 'HEAD' && tag !== 'BODY') {
    return true;
  }

  return false;
}

function handleDetectedExtensionNode(node, detailMsg) {
  try {
    if (node && node.remove) node.remove();
  } catch (_) { }
  recordCheatViolation('EXTENSION_INJECTION', detailMsg);
}

const EXT_QUICK_SELECTOR = 'iframe, font, [src*="extension:"], [id*="monica-"], [id*="sider-"], [id*="chatgpt-"], [id*="copilot-"], [id*="maxai-"], [id*="merlin-"], [id*="harpa-"], [id*="liner-"], [id*="goog-te-"], [id*="translated-"], [class*="monica-"], [class*="sider-"], [class*="chatgpt-"], [class*="copilot-"], [class*="maxai-"], [class*="merlin-"], [class*="harpa-"], [class*="liner-"], [class*="goog-te-"], [class*="translated-"], .skiptranslate';
const DOM_GUARD_SKIP_TAGS = new Set([
  'SVG', 'PATH', 'G', 'RECT', 'DEFS', 'USE', 'LINE',
  'CIRCLE', 'ELLIPSE', 'POLYGON', 'POLYLINE', 'TEXT', 'TSPAN'
]);

function shouldSkipDomGuardNode(node) {
  if (typeof isPdfViewerTarget === 'function' && isPdfViewerTarget(node)) return true;
  if (!node || node.nodeType !== 1) return true;
  const tag = (node.tagName || '').toUpperCase();
  if (tag.startsWith('MJX-') || DOM_GUARD_SKIP_TAGS.has(tag)) return true;
  if (node.id === 'watermarkLayer' || (node.closest && node.closest('#watermarkLayer'))) return true;
  return false;
}

function startExamDomGuard() {
  stopExamDomGuard();
  if (typeof MutationObserver === 'undefined') return;

  // สแกนส่วนขยายที่อาจเปิดค้างไว้ก่อนเริ่มสอบ (รวม Web Component / Shadow DOM ใต้ body)
  const scanned = new Set();
  const scanInitial = (el) => {
    if (scanned.has(el) || shouldSkipDomGuardNode(el)) return;
    scanned.add(el);
    if (isInjectedExtensionNode(el)) {
      handleDetectedExtensionNode(el, 'ตรวจพบส่วนขยาย AI หรือเครื่องมือแปลภาษาแทรกทำงานในหน้าข้อสอบ');
    }
  };
  document.querySelectorAll(EXT_QUICK_SELECTOR).forEach(scanInitial);
  if (document.body) Array.from(document.body.children || []).forEach(scanInitial);

  EXAM_DOM_OBSERVER = new MutationObserver((mutations) => {
    if (!isExamActive()) return;

    for (const m of mutations) {
      if (m.type === 'attributes') {
        const target = m.target;
        if (target === document.documentElement) {
          const htmlCls = String(document.documentElement.className || '');
          if (/translated-(ltr|rtl)/i.test(htmlCls)) {
            document.documentElement.classList.remove('translated-ltr', 'translated-rtl');
            recordCheatViolation('EXTENSION_INJECTION', 'ตรวจพบการสั่งแปลภาษาหน้าข้อสอบอัตโนมัติ');
          }
        } else if (!shouldSkipDomGuardNode(target) && isInjectedExtensionNode(target)) {
          handleDetectedExtensionNode(target, 'ตรวจพบการแก้ไขหรือแทรกเฟรมจากส่วนขยายเบราว์เซอร์');
        }
        continue;
      }

      if (m.type === 'childList' && m.addedNodes && m.addedNodes.length) {
        for (const added of m.addedNodes) {
          if (shouldSkipDomGuardNode(added)) continue;
          if (isInjectedExtensionNode(added)) {
            handleDetectedExtensionNode(added, 'ตรวจพบส่วนขยาย AI Sidebar หรือเครื่องมือแปลภาษาแทรกเข้ามาในหน้าข้อสอบ');
          } else if (added.querySelectorAll) {
            added.querySelectorAll(EXT_QUICK_SELECTOR).forEach((child) => {
              if (!shouldSkipDomGuardNode(child) && isInjectedExtensionNode(child)) {
                handleDetectedExtensionNode(child, 'ตรวจพบส่วนขยาย AI หรือเครื่องมือแปลภาษาแทรกเข้ามาในหน้าข้อสอบ');
              }
            });
          }
        }
      }
    }
  });

  EXAM_DOM_OBSERVER.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'src']
  });
}

function stopExamDomGuard() {
  if (EXAM_DOM_OBSERVER) {
    try { EXAM_DOM_OBSERVER.disconnect(); } catch (_) { }
    EXAM_DOM_OBSERVER = null;
  }
}

async function requestBrowserFullscreen() {
  if (isMobileOrTouchDevice()) return;
  const el = document.documentElement;
  try {
    if (el.requestFullscreen) await el.requestFullscreen();
    else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
  } catch (_) { }
}

async function reEnterFullscreen() {
  await requestBrowserFullscreen();
  const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  if (isFs && EXAM_STATE) {
    EXAM_STATE.didEnterFullscreen = true;
    updateViewportBaseline();
  }
}

function renderDynamicWatermark() {
  const layer = document.getElementById('watermarkLayer');
  if (!layer || !CURRENT_STUDENT) return;
  const seCode = EXAM_STATE && EXAM_STATE.session ? EXAM_STATE.session.session_id : '';
  const stamp = `${CURRENT_STUDENT.student_id} · ${CURRENT_STUDENT.full_name} · ${seCode} · ${new Date().toLocaleTimeString('th-TH')}`;
  const dx = Math.floor(Math.random() * 28) - 14;
  const dy = Math.floor(Math.random() * 20) - 10;
  const tf = `translate(${dx}px, ${dy}px) rotate(-24deg)`;

  if (layer.children.length !== 12) {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 12; i++) {
      const div = document.createElement('div');
      div.className = 'watermark-item';
      div.textContent = stamp;
      div.style.transform = tf;
      frag.appendChild(div);
    }
    layer.replaceChildren(frag);
    return;
  }

  for (const item of layer.children) {
    item.textContent = stamp;
    item.style.transform = tf;
  }
}

// #endregion

// #region JS: 10. Anti-Cheat Listeners & Forensic Queue
/* ==================== ระบบตรวจจับพฤติกรรมผิดกฎ (Anti-Cheat Listeners) ==================== */
function isExamActive() {
  return Boolean(EXAM_STATE && !EXAM_STATE.isSubmitting && !document.getElementById('studentExamView').classList.contains('hidden'));
}

let WARN_AUDIO_CTX = null;
function playWarningBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!WARN_AUDIO_CTX || WARN_AUDIO_CTX.state === 'closed') {
      WARN_AUDIO_CTX = new AudioCtx();
    }
    if (WARN_AUDIO_CTX.state === 'suspended') WARN_AUDIO_CTX.resume().catch(() => { });
    const osc = WARN_AUDIO_CTX.createOscillator();
    const gain = WARN_AUDIO_CTX.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, WARN_AUDIO_CTX.currentTime);
    gain.gain.setValueAtTime(0.18, WARN_AUDIO_CTX.currentTime);
    osc.connect(gain);
    gain.connect(WARN_AUDIO_CTX.destination);
    osc.start();
    osc.stop(WARN_AUDIO_CTX.currentTime + 0.28);
  } catch (_) { }
}

let SECURITY_EVENT_SEQ = 0;
let SECURITY_QUEUE_FLUSHING = false;

function generateEventUuid() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

function getSecurityQueueStorageKey() {
  if (!EXAM_STATE || !CURRENT_STUDENT) return 'ASTRO_SEC_QUEUE_DEFAULT';
  return `ASTRO_SEC_QUEUE_${EXAM_STATE.session.session_id}_${CURRENT_STUDENT.student_id}`;
}

function loadPendingSecurityQueue() {
  try {
    const raw = localStorage.getItem(getSecurityQueueStorageKey());
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (_) {
    return [];
  }
}

function savePendingSecurityQueue(queue) {
  try {
    localStorage.setItem(getSecurityQueueStorageKey(), JSON.stringify(queue));
  } catch (_) { }
}

function buildForensicEvidence(reasonCode, reasonLabel, extra = {}) {
  SECURITY_EVENT_SEQ += 1;
  const activeEl = document.activeElement;
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const curQ = (EXAM_STATE && Array.isArray(EXAM_STATE.questions))
    ? EXAM_STATE.questions[EXAM_STATE.currentIndex]
    : null;

  return {
    reason_label: reasonLabel,
    question_no: EXAM_STATE ? EXAM_STATE.currentIndex + 1 : null,
    question_id: curQ ? curQ.question_id : null,
    strike_no: EXAM_STATE ? EXAM_STATE.cheatLogs.length : null,
    client_seq: SECURITY_EVENT_SEQ,
    tab_id: EXAM_TAB_ID,
    viewport: {
      inner_width: window.innerWidth,
      inner_height: window.innerHeight,
      outer_width: window.outerWidth || null,
      outer_height: window.outerHeight || null,
      initial_width: EXAM_STATE ? EXAM_STATE.initialWidth : null,
    },
    screen: {
      width: window.screen ? window.screen.width : null,
      height: window.screen ? window.screen.height : null,
      avail_width: window.screen ? window.screen.availWidth : null,
      avail_height: window.screen ? window.screen.availHeight : null,
      pixel_ratio: window.devicePixelRatio || 1,
      orientation: (window.screen && window.screen.orientation) ? window.screen.orientation.type : null,
    },
    document_state: {
      visibility_state: document.visibilityState || 'unknown',
      has_focus: typeof document.hasFocus === 'function' ? document.hasFocus() : null,
      is_fullscreen: Boolean(document.fullscreenElement || document.webkitFullscreenElement),
      active_tag: activeEl ? activeEl.tagName : null,
      active_id: activeEl && activeEl.id ? activeEl.id : null,
    },
    environment: {
      user_agent: navigator.userAgent || '',
      platform: navigator.platform || '',
      max_touch_points: navigator.maxTouchPoints || 0,
      online: navigator.onLine !== false,
      connection_type: conn ? (conn.effectiveType || conn.type || null) : null,
      rtt_ms: conn && typeof conn.rtt === 'number' ? conn.rtt : null,
    },
    ...extra,
  };
}

async function postSecurityEventToEdge(eventPayload) {
  return callEdgeFn('log-exam-event', {
    ...eventPayload,
    student_auth_token: STUDENT_AUTH_TOKEN
  }, { timeoutMs: 8000, keepalive: true, rawErrorText: true });
}

async function flushSecurityEventQueue() {
  if (SECURITY_QUEUE_FLUSHING || !EXAM_STATE || !CURRENT_STUDENT) return;
  if (navigator.onLine === false) return;
  const queue = loadPendingSecurityQueue();
  if (!queue.length) return;

  SECURITY_QUEUE_FLUSHING = true;
  const ind = document.getElementById('autoSaveIndicator');
  const remaining = [];
  let hadPreviousFailure = false;
  let maxAttempts = 0;

  try {
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      try {
        await postSecurityEventToEdge(item);
        if ((item.attempts || 0) > 0) {
          hadPreviousFailure = true;
          maxAttempts = Math.max(maxAttempts, item.attempts || 0);
        }
      } catch (err) {
        item.attempts = (item.attempts || 0) + 1;
        item.last_error = String(err && err.message ? err.message : err);
        item.evidence = {
          ...(item.evidence || {}),
          retry_attempts: item.attempts,
          last_delivery_error: item.last_error,
        };
        remaining.push(item);
        // หยุดยิงรายการที่เหลือทันทีหากเชื่อมต่อไม่สำเร็จ เพื่อไม่ให้ค้างรอ Timeout ทีละรายการ
        if (i + 1 < queue.length) remaining.push(...queue.slice(i + 1));
        break;
      }
    }

    savePendingSecurityQueue(remaining);

    if (remaining.length > 0) {
      if (ind) {
        ind.innerHTML = `<i class="bi bi-exclamation-triangle-fill text-danger"></i> บันทึกประวัติขัดข้อง (ค้างส่ง ${remaining.length} รายการ)`;
      }
      console.warn(`[SecurityLogQueue] ค้างส่ง ${remaining.length} รายการ:`, String(remaining[0].last_error || '').slice(0, 180));
    } else if (hadPreviousFailure) {
      // ส่งเหตุการณ์แจ้งเตือนครูเมื่อระบบกู้คืนการส่งหลักฐานที่เคยล้มเหลวสำเร็จ
      const alertPayload = {
        event_id: generateEventUuid(),
        session_id: EXAM_STATE.session.session_id,
        student_id: CURRENT_STUDENT.student_id,
        event_code: 'LOGGING_FAILURE_ALERT',
        event_time: new Date().toISOString(),
        device_info: getDeviceSummary(),
        visibility_state: document.visibilityState || 'unknown',
        screen_width: window.innerWidth,
        screen_height: window.innerHeight,
        evidence: buildForensicEvidence(
          'LOGGING_FAILURE_ALERT',
          'ตรวจพบความล่าช้าหรือความล้มเหลวในการส่งหลักฐานก่อนหน้านี้ (ระบบกู้คืนและส่งย้อนหลังแล้ว)',
          { max_retry_attempts: maxAttempts }
        ),
      };
      postSecurityEventToEdge(alertPayload).catch(() => { });
    }
  } finally {
    SECURITY_QUEUE_FLUSHING = false;
  }
}

async function recordCheatViolation(reasonCode, reasonLabel, opts = {}) {
  const _pdfPickerExempt = ['BLUR', 'WINDOW_BLUR', 'FOCUS_LOSS', 'TAB_SWITCH', 'OVERLAY', 'EXIT_FULLSCREEN', 'FULLSCREEN_EXIT'];
  if (
    typeof isInPdfFilePickerGrace === 'function' &&
    isInPdfFilePickerGrace() &&
    _pdfPickerExempt.some((k) => String(reasonCode || '').toUpperCase().includes(k))
  ) {
    return;
  }
  if (!isExamActive() || EXAM_STATE.isSubmitting) return;

  const now = Date.now();
  const isPolling = Boolean(opts && opts.isPolling);
  const warnModalEl = document.getElementById('cheatWarningModal');
  const isWarnModalOpen = Boolean(warnModalEl && warnModalEl.classList.contains('show'));
  const prevSameCodeMs = LAST_VIOLATION_BY_CODE[reasonCode] || 0;

  // ป้องกันการนับซ้ำจาก event เดียวกันที่ยิงซ้อน (เช่น blur + visibilitychange)
  if (now - LAST_VIOLATION_MS < (isPolling ? 2000 : 1000)) return;
  // หากหน้าต่างแจ้งเตือนเปิดค้างอยู่แล้ว ให้เว้นจังหวะ 8 วินาทีสำหรับตรวจ polling รหัสเดิมเพื่อไม่ให้เด้งครบ 5 ครั้งอัตโนมัติในไม่กี่วินาที
  const sameCodeCooldown = (isPolling && isWarnModalOpen) ? 8000 : 2500;
  if (now - prevSameCodeMs < sameCodeCooldown) return;
  LAST_VIOLATION_MS = now;
  LAST_VIOLATION_BY_CODE[reasonCode] = now;

  const isoNow = new Date(now).toISOString();
  const eventId = generateEventUuid();
  const entry = {
    event_id: eventId,
    no: EXAM_STATE.cheatLogs.length + 1,
    code: reasonCode,
    reason: reasonLabel,
    question_no: EXAM_STATE.currentIndex + 1,
    device: getDeviceSummary(),
    at: isoNow,
    timestamp: isoNow
  };

  EXAM_STATE.cheatLogs.push(entry);
  saveExamProgressLocal();
  updateProctorBadge();
  playWarningBeep();

  // 1. บันทึกลงคิวความปลอดภัยและส่งไปยัง Edge Function แยกจากตารางคำตอบ
  const securityEventPayload = {
    event_id: eventId,
    session_id: EXAM_STATE.session.session_id,
    student_id: CURRENT_STUDENT.student_id,
    event_code: reasonCode,
    event_time: isoNow,
    device_info: getDeviceSummary(),
    visibility_state: document.visibilityState || 'unknown',
    screen_width: window.innerWidth,
    screen_height: window.innerHeight,
    evidence: buildForensicEvidence(reasonCode, reasonLabel),
    attempts: 0
  };

  const queue = loadPendingSecurityQueue();
  queue.push(securityEventPayload);
  savePendingSecurityQueue(queue);
  flushSecurityEventQueue();

  const currentStrikes = EXAM_STATE.cheatLogs.length;
  if (currentStrikes >= MAX_CHEAT_STRIKES) {
    const warnModal = bootstrap.Modal.getInstance(document.getElementById('cheatWarningModal'));
    if (warnModal) warnModal.hide();
    submitExam(false, true);
    return;
  }

  document.getElementById('cheatModalStrikeBadge').textContent = `ครั้งที่ ${currentStrikes} / ${MAX_CHEAT_STRIKES}`;
  document.getElementById('cheatModalReasonText').textContent = reasonLabel;
  document.getElementById('cheatModalMetaText').textContent =
    `บันทึกเวลา ${new Date(now).toLocaleTimeString('th-TH')} · ขณะอยู่ข้อที่ ${entry.question_no}`;
  bootstrap.Modal.getOrCreateInstance(document.getElementById('cheatWarningModal')).show();
}

function scheduleCloudSync() {
  if (CLOUD_SYNC_DEBOUNCE) clearTimeout(CLOUD_SYNC_DEBOUNCE);
  CLOUD_SYNC_DEBOUNCE = setTimeout(() => {
    syncProgressToCloud();
  }, 5000);
}

async function syncProgressToCloud(force = false) {
  if (!EXAM_STATE || !CURRENT_STUDENT || EXAM_STATE.isSubmitting) return;
  if (!force && !HAS_UNSAVED_ANSWERS) return;
  const ind = document.getElementById('autoSaveIndicator');
  if (navigator.onLine === false) {
    if (ind) ind.innerHTML = '<i class="bi bi-hdd text-warning"></i> บันทึกในเครื่องแล้ว (รอเน็ต)';
    return;
  }
  const syncRev = ANSWER_REV;
  const syncSessionId = EXAM_STATE.session.session_id;
  const answersSnapshot = { ...EXAM_STATE.answers };
  try {
    await callStudentLoginApi({
      action: 'save_answers',
      student_auth_token: STUDENT_AUTH_TOKEN,
      session_id: syncSessionId,
      answers: answersSnapshot
    }, 8000);

    if (EXAM_STATE && EXAM_STATE.session.session_id === syncSessionId) {
      SYNCED_ANSWER_REV = Math.max(SYNCED_ANSWER_REV, syncRev);
      HAS_UNSAVED_ANSWERS = ANSWER_REV > SYNCED_ANSWER_REV;
    }
    if (ind) {
      const t = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
      ind.innerHTML = `<i class="bi bi-cloud-check-fill text-success"></i> บันทึกขึ้นคลาวด์แล้ว (${t})`;
    }
  } catch (_) { }
}

async function acknowledgeCheatWarning() {
  LAST_ACK_GRACE_MS = Date.now();
  const modal = bootstrap.Modal.getInstance(document.getElementById('cheatWarningModal'));
  if (modal) modal.hide();

  if (EXAM_STATE && EXAM_STATE.fullscreenSupported && !(document.fullscreenElement || document.webkitFullscreenElement)) {
    await requestBrowserFullscreen();
    const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (isFs) {
      EXAM_STATE.didEnterFullscreen = true;
      updateViewportBaseline();
    }
  }
}

function updateViewportBaseline() {
  if (!EXAM_STATE) return;
  const iw = window.innerWidth || 0;
  const ih = window.innerHeight || 0;
  EXAM_STATE.initialWidth = iw;
  EXAM_STATE.initialHeight = ih;
  EXAM_STATE.maxKnownWidth = Math.max(EXAM_STATE.maxKnownWidth || 0, iw);
  EXAM_STATE.maxKnownHeight = Math.max(EXAM_STATE.maxKnownHeight || 0, ih);
  EXAM_STATE.lastWidth = iw;
  EXAM_STATE.lastHeight = ih;
  EXAM_STATE.lastIsLandscape = iw > ih;
}

function initAntiCheatListeners() {
  // บันทึกเฉพาะเวลาการเลื่อนอ่านโจทย์ (ไม่ปิดการตรวจจับ Split Screen แนวตั้ง)
  ['scroll', 'wheel'].forEach(evt => {
    window.addEventListener(evt, () => {
      LAST_SCROLL_OR_TOUCH_MS = Date.now();
    }, { passive: true, capture: true });
  });

  // ยิง Heartbeat ทันทีเมื่อผู้ใช้สลับกลับมาหน้าเว็บสอบ
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && typeof CURRENT_STUDENT !== 'undefined' && CURRENT_STUDENT && !IS_LOGGING_OUT) {
      if (typeof sendStudentSessionHeartbeat === 'function') sendStudentSessionHeartbeat();
    }
  });

  // 6. ป้องกันคลิกขวา คัดลอก ตัด วาง ลากข้อความ (ยกเว้นเครื่องคิดเลข, กล่องกรอกคำตอบ และการลากข้อเรียงลำดับ)
  ['contextmenu', 'copy', 'cut', 'paste', 'dragstart', 'selectstart'].forEach(evtName => {
    document.addEventListener(evtName, (e) => {
      if (!isExamActive()) return;
      if (isCalculatorTarget(e.target)) return;
      if (typeof isPdfViewerTarget === 'function' && isPdfViewerTarget(e.target)) {
        // อนุญาตลากหัวหน้าต่าง/ปรับขนาด/พิมพ์เลขหน้า แต่ยังคงกันคลิกขวา-คัดลอกบน Canvas ข้อสอบ/เอกสาร
        const isCtrl = typeof isPdfViewerControlTarget === 'function' && isPdfViewerControlTarget(e.target);
        if (isCtrl && (evtName === 'dragstart' || evtName === 'selectstart' || evtName === 'paste')) return;
        if (evtName === 'pointerdown' || evtName === 'click') return;
      }
      if (evtName === 'dragstart' && e.target && e.target.closest && e.target.closest('.order-item[draggable="true"]')) {
        return;
      }
      if (evtName === 'selectstart' && e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) {
        return;
      }
      e.preventDefault();
      if (evtName === 'copy' || evtName === 'cut' || evtName === 'paste') {
        recordCheatViolation('COPY_PASTE', 'พยายามคัดลอก ตัด หรือวางข้อความระหว่างทำข้อสอบ');
      } else if (evtName === 'contextmenu') {
        recordCheatViolation('CONTEXT_MENU', 'พยายามเปิดเมนูคลิกขวา (Context Menu) ระหว่างทำข้อสอบ');
      }
    });
  });

  // 7. ตรวจจับคีย์ลัดต้องห้าม
  document.addEventListener('keydown', (e) => {
    if (!isExamActive()) return;
    const key = (e.key || '').toLowerCase();
    const isCtrlOrMeta = e.ctrlKey || e.metaKey;

    if (!isCtrlOrMeta && !e.altKey && !['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11', 'f12', 'printscreen', 'escape', 'meta', 'os'].includes(key)) {
      return;
    }

    if (e.key === 'PrintScreen' || (e.metaKey && e.shiftKey && ['3', '4', '5', 's'].includes(key))) {
      e.preventDefault();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText('').catch(() => { });
      }
      recordCheatViolation('SCREENSHOT_KEY', 'กดปุ่มหรือคีย์ลัดจับภาพหน้าจอ (Screenshot)');
    } else if (e.key === 'F12' || (isCtrlOrMeta && e.shiftKey && ['i', 'j', 'c', 'k', 'm'].includes(key))) {
      e.preventDefault();
      recordCheatViolation('DEVTOOLS', 'พยายามเปิดเครื่องมือผู้พัฒนา (Developer Tools)');
    } else if (isCtrlOrMeta && ['c', 'v', 'x'].includes(key)) {
      e.preventDefault();
      recordCheatViolation('COPY_PASTE', 'กดคีย์ลัดคัดลอก ตัด หรือวางข้อความ');
    } else if (isCtrlOrMeta && ['p', 's', 'u', 'f', 'g', 't', 'n', 'w', 'l', 'k', 'r', 'h', 'j'].includes(key)) {
      e.preventDefault();
      recordCheatViolation('FORBIDDEN_SHORTCUT', `กดคีย์ลัดต้องห้าม (${e.metaKey ? 'Cmd' : 'Ctrl'}+${key.toUpperCase()}) ระหว่างทำข้อสอบ`);
    } else if (e.altKey && ['tab', 'f4', 'arrowleft', 'arrowright'].includes(key)) {
      e.preventDefault();
      recordCheatViolation('ALT_SWITCH', 'กดคีย์ลัดสลับหน้าต่างหรือปิดหน้าต่างสอบ');
    } else if (['f1', 'f3', 'f5', 'f11'].includes(key)) {
      e.preventDefault();
      recordCheatViolation('FUNCTION_KEY', `กดปุ่มฟังก์ชันต้องห้าม (${e.key}) ระหว่างทำข้อสอบ`);
    }
  });

  // 8. ตรวจจับการสั่งพิมพ์หรือบันทึก PDF
  window.addEventListener('beforeprint', () => {
    if (isExamActive()) {
      recordCheatViolation('PRINT_ATTEMPT', 'ตรวจพบการสั่งพิมพ์หรือบันทึกหน้าข้อสอบเป็น PDF');
    }
  });

  // 9. แจ้งเตือนก่อนปิดแท็บหรือรีเฟรชหน้า
  window.addEventListener('beforeunload', (e) => {
    if (isExamActive()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // ปิดการแปลภาษาอัตโนมัติของเบราว์เซอร์
  document.documentElement.setAttribute('translate', 'no');
  document.documentElement.classList.add('notranslate');
}

function updateProctorBadge() {
  if (!EXAM_STATE) return;
  const cnt = EXAM_STATE.cheatLogs.length;
  const pill = document.getElementById('proctorStatusPill');
  document.getElementById('proctorStrikeText').textContent = `${cnt} / ${MAX_CHEAT_STRIKES} ครั้ง`;
  pill.classList.toggle('danger', cnt > 0);
}

// #endregion

// #region JS: 10b. Proctor V6 Engine (Unified, No Curtains)
(function () {
  if (window.__PROCTOR_V6_ACTIVE__) return;
  window.__PROCTOR_V6_ACTIVE__ = true;

  // ==================== ตั้งค่าหลัก (ปรับลิมิตได้ที่นี่จุดเดียว) ====================
  const CFG = {
    TABLET_MIN_SIDE_PX: 600,

    // เปิดเทียบพื้นที่หน้าจอจริง (จับกรณีเปิด Split / ย่อหน้าต่างรอไว้ก่อนกดเริ่มสอบ)
    // หมายเหตุ: คอมพิวเตอร์และ iPad ต้องใช้ Browser Zoom 100%
    STRICT_USE_SCREEN_AVAIL: true,

    // ลิมิตการย่อหน้าจอสูงสุด (เทียบกับขนาดเต็มสูงสุดที่เคยเปิดได้)
    DESKTOP_MAX_W_SHRINK_PX: 24,
    DESKTOP_MAX_H_SHRINK_PX: 40,
    DESKTOP_SCREEN_W_LIMIT_PX: 40,
    DESKTOP_SCREEN_H_LIMIT_PX: 165, // เผื่อ Tab bar + URL bar + Bookmarks bar บน Mac/Windows

    TABLET_MAX_W_SHRINK_PX: 12,     // ลดจาก 24: กันบีบความกว้างโดยไม่กระทบการเลื่อน/คีย์บอร์ด
    TABLET_MAX_H_SHRINK_PX: 72,     // ลดจาก 105: เผื่อแถบ Safari หด–ขยายตอนเลื่อนอ่านโจทย์
    TABLET_SCREEN_W_LIMIT_PX: 20,   // ลดจาก 36: กันเปิด Stage Manager/ย่อข้าง/Windowed Apps ไว้ก่อนเริ่มสอบ
    TABLET_SCREEN_H_LIMIT_PX: 180,  // ลดจาก 230: เผื่อแถบสถานะ + Tab + Favorites bar บน iPad

    PHONE_MAX_W_SHRINK_PX: 20,
    PHONE_MAX_H_SHRINK_PX: 140,     // เผื่อแถบ URL ด้านบน+ล่างบน iPhone/Android/LINE
    PHONE_SCREEN_W_PORT_LIMIT_PX: 28,
    PHONE_SCREEN_W_LAND_LIMIT_PX: 155, // เผื่อ Dynamic Island / Notch แนวนอน
    PHONE_SCREEN_H_PORT_LIMIT_PX: 260,
    PHONE_SCREEN_H_LAND_LIMIT_PX: 170,

    // เกณฑ์จับ Docked DevTools บนคอมพิวเตอร์ (ตรงกับเกณฑ์เข้มเดิมของ student.html)
    DEVTOOLS_WIDTH_GAP_PX: 160,
    DEVTOOLS_HEIGHT_GAP_PX: 210,

    // จังหวะเวลากันแจ้งเตือนผิดพลาด (แยก Grace ของ Focus ออกจาก Resize แล้ว!)
    LAUNCH_GRACE_MS: 2500,          // ช่วงหน้าสอบเริ่มเปิดนิ่ง
    FS_RESIZE_GRACE_MS: 900,        // พักเฉพาะเช็กขนาดจอหลังเปลี่ยน Fullscreen (ไม่พัก blur!)
    ACK_RESIZE_GRACE_MS: 1200,      // พักเฉพาะเช็กขนาดจอหลังกดรับทราบ (ให้เวลาขยายจอกลับ)
    ROTATION_GRACE_MS: 1800,        // พักหลังหมุนหน้าจอมือถือ/iPad
    KEYBOARD_CLOSE_GRACE_MS: 800,
    MODAL_FOCUS_GRACE_MS: 450,      // พักเฉพาะ blur/focus ช่วงแอนิเมชันเปิด-ปิด Modal ภายในหน้าสอบ
    SELECT_GRACE_MS: 6000,
    RESIZE_DEBOUNCE_MS: 180,

    // เกณฑ์จับแอพซ้อนทับ / สลับแท็บ / หลุดโฟกัส (เร็วขึ้นกว่า V5)
    BLUR_CONFIRM_MS: 100,
    POINTER_LEAVE_CONFIRM_MS: 120,
    TAB_HIDDEN_CONFIRM_MS: 150,
    FOCUS_POLL_INTERVAL_MS: 150,
    FOCUS_LOST_CONSEC_TICKS: 2,     // ~300ms
    SHRINK_CONSEC_TICKS: 2          // ~300ms
  };

  const MANAGED_BY_V6_CODES = new Set([
    'APP_OVERLAY_FOCUS_LOST',
    'WINDOW_FOCUS_LOST',
    'WINDOW_BLUR',
    'POINTER_LEFT_WINDOW',
    'WINDOW_RESIZED',
    'SPLIT_SCREEN',
    'SPLIT_SCREEN_VERTICAL',
    'DOCKED_DEVTOOLS'
  ]);

  let V6_SESSION_KEY = '';
  let V6_SESSION_STARTED_AT = 0;
  let V6_HAD_FOCUS_ONCE = false;

  let V6_MAX_W = 0;
  let V6_MAX_H = 0;
  let V6_LAST_IS_LAND = null;
  let V6_LAST_PHYSICAL_ORIENT = '';

  let V6_BLUR_STARTED_AT = 0;
  let V6_HIDDEN_STARTED_AT = 0;
  let V6_UNFOCUS_STREAK = 0;
  let V6_SHRINK_STREAK = 0;

  let V6_FS_RESIZE_GRACE_UNTIL = 0;
  let V6_ACK_RESIZE_GRACE_UNTIL = 0;
  let V6_ROT_GRACE_UNTIL = 0;
  let V6_KB_CLOSE_GRACE_UNTIL = 0;
  let V6_MODAL_FOCUS_GRACE_UNTIL = 0;
  let V6_LAST_SELECT_MS = 0;

  let V6_BLUR_TIMER = null;
  let V6_HIDDEN_TIMER = null;
  let V6_RESIZE_TIMER = null;
  let V6_LEAVE_TIMER = null;
  let V6_TOAST_TIMER = null;

  let V6_DEBUG_ENABLED = /[?&]proctor_debug=1(?:&|$)/.test(location.search || '');
  let V6_LAST_EVENT_TEXT = '-';

  // ==================== Helpers ====================
  function v6IsExamActive() {
    try {
      return typeof isExamActive === 'function' && Boolean(isExamActive()) && typeof EXAM_STATE !== 'undefined' && EXAM_STATE;
    } catch (_) {
      return false;
    }
  }

  function v6IsSubmitting() {
    return Boolean(typeof EXAM_STATE !== 'undefined' && EXAM_STATE && EXAM_STATE.isSubmitting);
  }

  function v6IsMobileOrTouch() {
    const ua = navigator.userAgent || '';
    const isIpadDesktopUA = (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1)
      || (/Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1);
    const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    const isTouchOnly = Boolean(
      window.matchMedia &&
      window.matchMedia('(pointer: coarse)').matches &&
      window.matchMedia('(hover: none)').matches
    );
    return isIpadDesktopUA || isMobileUA || isTouchOnly;
  }

  function v6GetDeviceMode() {
    if (!v6IsMobileOrTouch()) return 'desktop';
    const s = window.screen || {};
    const minSide = Math.min(Number(s.availWidth || s.width || 0), Number(s.availHeight || s.height || 0));
    return minSide >= CFG.TABLET_MIN_SIDE_PX ? 'tablet' : 'phone';
  }

  function v6GetPhysicalOrientation() {
    try {
      if (window.screen && window.screen.orientation && window.screen.orientation.type) {
        return String(window.screen.orientation.type).indexOf('landscape') === 0 ? 'landscape' : 'portrait';
      }
      if (typeof window.orientation === 'number') {
        return Math.abs(window.orientation) === 90 ? 'landscape' : 'portrait';
      }
    } catch (_) { }
    return '';
  }

  function v6DidRealOrientationChange(info) {
    if (!v6IsMobileOrTouch()) return false;
    const phys = v6GetPhysicalOrientation();
    if (phys) {
      // ถ้าระบบรายงานทิศทางตัวเครื่องได้ ต้องหมุนเครื่องจริงเท่านั้น (การบีบ Split View / Stage Manager / Windowed Apps ไม่ทำให้ค่านี้เปลี่ยน)
      return Boolean(V6_LAST_PHYSICAL_ORIENT && phys !== V6_LAST_PHYSICAL_ORIENT);
    }
    return (
      V6_LAST_IS_LAND !== null &&
      info.isLand !== V6_LAST_IS_LAND &&
      (info.osW === 0 || Math.abs(info.iw - info.osW) <= Math.max(80, Math.round(info.osW * 0.1)))
    );
  }

  function v6GetScreenOriented() {
    const s = window.screen || {};
    const sw = Number(s.availWidth || s.width || 0);
    const sh = Number(s.availHeight || s.height || 0);
    const iw = window.innerWidth || 0;
    const ih = window.innerHeight || 0;
    const phys = v6IsMobileOrTouch() ? v6GetPhysicalOrientation() : '';
    const isLand = phys ? (phys === 'landscape') : (iw > ih);
    const osW = (sw && sh) ? (isLand ? Math.max(sw, sh) : Math.min(sw, sh)) : 0;
    const osH = (sw && sh) ? (isLand ? Math.min(sw, sh) : Math.max(sw, sh)) : 0;
    return { sw, sh, iw, ih, isLand, osW, osH };
  }

  function v6HasFocus() {
    try {
      return typeof document.hasFocus === 'function' ? document.hasFocus() : true;
    } catch (_) {
      return true;
    }
  }

  function v6IsPinchZoomed() {
    return Boolean(window.visualViewport && Number(window.visualViewport.scale || 1) > 1.05);
  }

  function v6IsTextInputFocused() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA') return true;
    if (el.isContentEditable) return true;
    if (tag === 'INPUT') {
      const t = (el.type || 'text').toLowerCase();
      return !['checkbox', 'radio', 'button', 'submit', 'reset', 'hidden', 'file', 'range', 'color'].includes(t);
    }
    return false;
  }

  function v6IsNativeSelectOpen() {
    if (document.hidden) return false;
    const el = document.activeElement;
    const isSel = Boolean(el && el.tagName === 'SELECT');
    const recentSel = V6_LAST_SELECT_MS > 0 && (Date.now() - V6_LAST_SELECT_MS < CFG.SELECT_GRACE_MS);
    return isSel && recentSel;
  }

  function v6LogEvent(msg) {
    const t = new Date().toLocaleTimeString('th-TH');
    V6_LAST_EVENT_TEXT = t + ' ' + msg;
    if (V6_DEBUG_ENABLED) {
      try { console.info('[Proctor V6]', V6_LAST_EVENT_TEXT); } catch (_) { }
      v6RenderDebugHud();
    }
  }

  function v6RemoveAnyCurtain() {
    const flc = document.getElementById('focusLossCurtain');
    if (flc) {
      try { flc.remove(); } catch (_) { flc.classList.add('hidden'); }
    }
    const fsc = document.getElementById('fullscreenCurtain');
    if (fsc) {
      fsc.classList.add('hidden');
      fsc.style.display = 'none';
    }
  }

  function v6SyncModalBackdrop() {
    const warnModalEl = document.getElementById('cheatWarningModal');
    if (!warnModalEl || !warnModalEl.classList.contains('show')) {
      document.body.classList.remove('v6-cheat-modal-open');
    }
  }

  function v6ShowFallbackToast(code, label) {
    let el = document.getElementById('v6FallbackToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'v6FallbackToast';
      document.body.appendChild(el);
    }
    el.textContent = 'แจ้งเตือนทุจริต [' + code + ']: ' + label;
    el.style.display = 'block';
    if (V6_TOAST_TIMER) clearTimeout(V6_TOAST_TIMER);
    V6_TOAST_TIMER = setTimeout(function () {
      el.style.display = 'none';
    }, 3500);
  }

  function v6ClearTimers() {
    if (V6_BLUR_TIMER) { clearTimeout(V6_BLUR_TIMER); V6_BLUR_TIMER = null; }
    if (V6_HIDDEN_TIMER) { clearTimeout(V6_HIDDEN_TIMER); V6_HIDDEN_TIMER = null; }
    if (V6_RESIZE_TIMER) { clearTimeout(V6_RESIZE_TIMER); V6_RESIZE_TIMER = null; }
    if (V6_LEAVE_TIMER) { clearTimeout(V6_LEAVE_TIMER); V6_LEAVE_TIMER = null; }
  }

  function v6ResetBaseline(iw, ih) {
    const w = iw || window.innerWidth || 0;
    const h = ih || window.innerHeight || 0;
    const phys = v6IsMobileOrTouch() ? v6GetPhysicalOrientation() : '';
    V6_MAX_W = w;
    V6_MAX_H = h;
    V6_LAST_IS_LAND = phys ? (phys === 'landscape') : (w > h);
    V6_LAST_PHYSICAL_ORIENT = phys;
    if (typeof EXAM_STATE !== 'undefined' && EXAM_STATE) {
      EXAM_STATE.initialWidth = w;
      EXAM_STATE.initialHeight = h;
      EXAM_STATE.maxKnownWidth = w;
      EXAM_STATE.maxKnownHeight = h;
      EXAM_STATE.lastWidth = w;
      EXAM_STATE.lastHeight = h;
      EXAM_STATE.lastIsLandscape = V6_LAST_IS_LAND;
    }
  }

  function v6ExpandBaseline(iw, ih) {
    if (iw > V6_MAX_W) V6_MAX_W = iw;
    if (ih > V6_MAX_H) V6_MAX_H = ih;
    if (typeof EXAM_STATE !== 'undefined' && EXAM_STATE) {
      if (iw > (EXAM_STATE.maxKnownWidth || 0)) EXAM_STATE.maxKnownWidth = iw;
      if (ih > (EXAM_STATE.maxKnownHeight || 0)) EXAM_STATE.maxKnownHeight = ih;
    }
  }

  function v6EnsureSession() {
    v6RemoveAnyCurtain();
    v6SyncModalBackdrop();
    if (!v6IsExamActive()) {
      V6_SESSION_KEY = '';
      V6_SESSION_STARTED_AT = 0;
      V6_HAD_FOCUS_ONCE = false;
      V6_MAX_W = 0;
      V6_MAX_H = 0;
      V6_LAST_IS_LAND = null;
      V6_LAST_PHYSICAL_ORIENT = '';
      V6_BLUR_STARTED_AT = 0;
      V6_HIDDEN_STARTED_AT = 0;
      V6_UNFOCUS_STREAK = 0;
      V6_SHRINK_STREAK = 0;
      V6_MODAL_FOCUS_GRACE_UNTIL = 0;
      v6ClearTimers();
      document.body.classList.remove('v6-cheat-modal-open');
      return false;
    }
    const sid = (EXAM_STATE.session && EXAM_STATE.session.session_id) ? EXAM_STATE.session.session_id : 'active';
    const launchAt = EXAM_STATE.examLaunchedAtMs || 0;
    const key = sid + '|' + launchAt;
    if (key !== V6_SESSION_KEY) {
      V6_SESSION_KEY = key;
      V6_SESSION_STARTED_AT = Date.now();
      V6_HAD_FOCUS_ONCE = v6HasFocus();
      v6ResetBaseline(window.innerWidth, window.innerHeight);
      V6_BLUR_STARTED_AT = 0;
      V6_HIDDEN_STARTED_AT = 0;
      V6_UNFOCUS_STREAK = 0;
      V6_SHRINK_STREAK = 0;
      V6_MODAL_FOCUS_GRACE_UNTIL = 0;
      v6ClearTimers();
      v6LogEvent('session started ' + window.innerWidth + 'x' + window.innerHeight);
    }
    return true;
  }

  // แยก Grace ของการตรวจโฟกัส กับ Grace ของการตรวจขนาดจอออกจากกันชัดเจน
  function v6GetFocusGrace(now) {
    const launchBase = Math.max(
      V6_SESSION_STARTED_AT || 0,
      (typeof EXAM_STATE !== 'undefined' && EXAM_STATE && EXAM_STATE.examLaunchedAtMs) ? EXAM_STATE.examLaunchedAtMs : 0
    );
    if (launchBase > 0 && now - launchBase < CFG.LAUNCH_GRACE_MS) return 'launch';
    if (now < V6_ROT_GRACE_UNTIL) return 'rot';
    return '';
  }

  function v6GetResizeGrace(now) {
    const fg = v6GetFocusGrace(now);
    if (fg) return fg;
    if (now < V6_FS_RESIZE_GRACE_UNTIL) return 'fs';
    if (now < V6_ACK_RESIZE_GRACE_UNTIL) return 'ack';
    return '';
  }

  // พักเฉพาะการตรวจโฟกัส/blur ช่วงเปลี่ยนแอนิเมชัน Modal (ไม่ปิดการตรวจ TAB_SWITCH)
  function v6IsInModalFocusGrace(now) {
    return now < V6_MODAL_FOCUS_GRACE_UNTIL;
  }

  function v6GrantModalFocusGrace() {
    V6_MODAL_FOCUS_GRACE_UNTIL = Date.now() + CFG.MODAL_FOCUS_GRACE_MS;
    V6_BLUR_STARTED_AT = 0;
    V6_UNFOCUS_STREAK = 0;
    if (V6_BLUR_TIMER) {
      clearTimeout(V6_BLUR_TIMER);
      V6_BLUR_TIMER = null;
    }
  }

  function v6GetLimits(mode, isLand) {
    if (mode === 'tablet') {
      return {
        wMax: CFG.TABLET_MAX_W_SHRINK_PX,
        hMax: CFG.TABLET_MAX_H_SHRINK_PX,
        wScr: CFG.TABLET_SCREEN_W_LIMIT_PX,
        hScr: CFG.TABLET_SCREEN_H_LIMIT_PX
      };
    }
    if (mode === 'phone') {
      return {
        wMax: CFG.PHONE_MAX_W_SHRINK_PX,
        hMax: CFG.PHONE_MAX_H_SHRINK_PX,
        wScr: isLand ? CFG.PHONE_SCREEN_W_LAND_LIMIT_PX : CFG.PHONE_SCREEN_W_PORT_LIMIT_PX,
        hScr: isLand ? CFG.PHONE_SCREEN_H_LAND_LIMIT_PX : CFG.PHONE_SCREEN_H_PORT_LIMIT_PX
      };
    }
    return {
      wMax: CFG.DESKTOP_MAX_W_SHRINK_PX,
      hMax: CFG.DESKTOP_MAX_H_SHRINK_PX,
      wScr: CFG.DESKTOP_SCREEN_W_LIMIT_PX,
      hScr: CFG.DESKTOP_SCREEN_H_LIMIT_PX
    };
  }

  function v6ComputeShrinkViolation() {
    const info = v6GetScreenOriented();
    const { iw, ih, isLand, osW, osH } = info;
    if (!iw || !ih) return { violated: false, code: '', reason: '' };

    if (v6DidRealOrientationChange(info)) {
      V6_ROT_GRACE_UNTIL = Date.now() + CFG.ROTATION_GRACE_MS;
      v6ResetBaseline(iw, ih);
      return { violated: false, code: '', reason: '' };
    }

    if (v6IsPinchZoomed()) {
      return { violated: false, code: '', reason: '' };
    }

    v6ExpandBaseline(iw, ih);

    const mode = v6GetDeviceMode();
    const lim = v6GetLimits(mode, isLand);
    const maxW = V6_MAX_W || iw;
    const maxH = V6_MAX_H || ih;
    const wLostMax = Math.max(0, maxW - iw);
    const hLostMax = Math.max(0, maxH - ih);
    const wLostScr = (CFG.STRICT_USE_SCREEN_AVAIL && osW > 0) ? Math.max(0, osW - iw) : 0;
    const hLostScr = (CFG.STRICT_USE_SCREEN_AVAIL && osH > 0) ? Math.max(0, osH - ih) : 0;

    const skipHeightCheck = v6IsMobileOrTouch() && (v6IsTextInputFocused() || Date.now() < V6_KB_CLOSE_GRACE_UNTIL);

    const wViol = (wLostMax > lim.wMax) || (CFG.STRICT_USE_SCREEN_AVAIL && osW > 0 && wLostScr > lim.wScr);
    const hViol = !skipHeightCheck && ((hLostMax > lim.hMax) || (CFG.STRICT_USE_SCREEN_AVAIL && osH > 0 && hLostScr > lim.hScr));

    if (!wViol && !hViol) {
      return { violated: false, code: '', reason: '' };
    }

    if (mode === 'desktop') {
      const refW = wLostMax > lim.wMax ? maxW : osW;
      const refH = hLostMax > lim.hMax ? maxH : osH;
      return {
        violated: true,
        code: 'WINDOW_RESIZED',
        reason: `ย่อขนาดหน้าต่างเกินลิมิตเข้มงวด (${iw}x${ih}px จาก ${refW || iw}x${refH || ih}px)`
      };
    }

    if (wViol) {
      const refW = wLostMax > lim.wMax ? maxW : osW;
      const cap = wLostMax > lim.wMax ? lim.wMax : lim.wScr;
      return {
        violated: true,
        code: 'SPLIT_SCREEN',
        reason: `แบ่งหน้าจอหรือย่อความกว้างเกินลิมิต (${iw}/${refW}px · หาย ${refW - iw}px เกิน ${cap}px)`
      };
    }

    const refH = hLostMax > lim.hMax ? maxH : osH;
    const cap = hLostMax > lim.hMax ? lim.hMax : lim.hScr;
    return {
      violated: true,
      code: 'SPLIT_SCREEN_VERTICAL',
      reason: `แบ่งหน้าจอแนวตั้งหรือย่อความสูงเกินลิมิต (เหลือสูง ${ih}/${refH}px · หาย ${refH - ih}px เกิน ${cap}px)`
    };
  }

  function v6IsDockedDevToolsOpen() {
    if (!v6IsExamActive() || v6IsMobileOrTouch() || v6IsPinchZoomed()) return false;
    if (!window.outerWidth || !window.outerHeight) return false;
    const wGap = window.outerWidth - window.innerWidth;
    const hGap = window.outerHeight - window.innerHeight;
    return wGap > CFG.DEVTOOLS_WIDTH_GAP_PX || hGap > CFG.DEVTOOLS_HEIGHT_GAP_PX;
  }

  function v6EmitViolation(code, reasonLabel, isPolling) {
    if (!v6IsExamActive() || v6IsSubmitting()) return;
    v6RemoveAnyCurtain();
    v6LogEvent('EMIT ' + code + (isPolling ? ' (poll)' : ' (evt)'));
    if (typeof isInPdfFilePickerGrace === 'function' && isInPdfFilePickerGrace() && /BLUR|TAB_SWITCH|FOCUS|FULLSCREEN|OVERLAY/i.test(String(code || ''))) {
      return;
    }
    if (typeof window.recordCheatViolation === 'function') {
      window.recordCheatViolation(code, reasonLabel, { isPolling: Boolean(isPolling), __fromV6: true });
    }
  }

  // ==================== ครอบ recordCheatViolation เดิม ====================
  const origRecordCheatViolation = typeof window.recordCheatViolation === 'function'
    ? window.recordCheatViolation
    : null;

  if (origRecordCheatViolation && !origRecordCheatViolation.__v6Wrapped) {
    const wrappedRecord = async function (reasonCode, reasonLabel, opts) {
      const o = opts || {};

      if (MANAGED_BY_V6_CODES.has(reasonCode) && !o.__fromV6) {
        return;
      }

      if (reasonCode === 'TAB_SWITCH' && !o.__fromV6) {
        if (!v6EnsureSession() || v6GetFocusGrace(Date.now()) || !document.hidden) {
          return;
        }
      }

      if (reasonCode === 'EXIT_FULLSCREEN' && !o.__fromV6) {
        if (!v6EnsureSession() || v6GetFocusGrace(Date.now()) === 'launch') {
          return;
        }
      }

      const beforeCount = (typeof EXAM_STATE !== 'undefined' && EXAM_STATE && Array.isArray(EXAM_STATE.cheatLogs))
        ? EXAM_STATE.cheatLogs.length : 0;

      v6RemoveAnyCurtain();
      const res = await origRecordCheatViolation.call(this, reasonCode, reasonLabel, o);
      v6RemoveAnyCurtain();

      const afterCount = (typeof EXAM_STATE !== 'undefined' && EXAM_STATE && Array.isArray(EXAM_STATE.cheatLogs))
        ? EXAM_STATE.cheatLogs.length : 0;

      if (afterCount > beforeCount) {
        v6LogEvent('RECORDED #' + afterCount + ' ' + reasonCode);
        try {
          const metaEl = document.getElementById('cheatModalMetaText');
          if (metaEl && metaEl.textContent && !metaEl.textContent.includes('รหัส:')) {
            metaEl.textContent = metaEl.textContent + ' · รหัส: ' + reasonCode + ' (V6.2)';
          }
        } catch (_) { }

        // ยืนยันให้กล่องเตือนแสดงจริง (กันกรณี Bootstrap modal เพิ่งปิดและเมินคำสั่ง .show())
        const maxStrikes = typeof MAX_CHEAT_STRIKES !== 'undefined' ? MAX_CHEAT_STRIKES : 5;
        const warnModalEl = document.getElementById('cheatWarningModal');
        if (warnModalEl && afterCount < maxStrikes && !warnModalEl.classList.contains('show')) {
          setTimeout(function () {
            if (!v6IsExamActive() || v6IsSubmitting()) return;
            if ((EXAM_STATE.cheatLogs || []).length >= maxStrikes) return;
            try {
              bootstrap.Modal.getOrCreateInstance(warnModalEl).show();
            } catch (_) { }
            setTimeout(function () {
              if (v6IsExamActive() && !warnModalEl.classList.contains('show')) {
                v6ShowFallbackToast(reasonCode, reasonLabel);
              }
            }, 220);
          }, 360);
        }
      } else {
        v6LogEvent('BLOCKED by cooldown: ' + reasonCode);
      }

      return res;
    };
    wrappedRecord.__v6Wrapped = true;
    window.recordCheatViolation = wrappedRecord;
  }

  // ==================== Debug HUD (?proctor_debug=1 หรือ toggleProctorDebug()) ====================
  function v6RenderDebugHud() {
    if (!V6_DEBUG_ENABLED) return;
    let hud = document.getElementById('v6DebugHud');
    if (!hud) {
      hud = document.createElement('div');
      hud.id = 'v6DebugHud';
      document.body.appendChild(hud);
    }
    hud.style.display = 'block';
    const info = v6GetScreenOriented();
    const mode = v6GetDeviceMode();
    const lim = v6GetLimits(mode, info.isLand);
    const now = Date.now();
    const maxW = V6_MAX_W || info.iw;
    const maxH = V6_MAX_H || info.ih;
    const wLostMax = Math.max(0, maxW - info.iw);
    const hLostMax = Math.max(0, maxH - info.ih);
    const wLostScr = info.osW > 0 ? Math.max(0, info.osW - info.iw) : 0;
    const hLostScr = info.osH > 0 ? Math.max(0, info.osH - info.ih) : 0;
    const strikes = (typeof EXAM_STATE !== 'undefined' && EXAM_STATE && Array.isArray(EXAM_STATE.cheatLogs))
      ? EXAM_STATE.cheatLogs.length : 0;
    const activeTag = document.activeElement ? document.activeElement.tagName : '-';

    hud.textContent =
      `[PROCTOR V6.2 DEBUG] active=${v6IsExamActive()} mode=${mode} phys=${v6GetPhysicalOrientation() || '-'} strikes=${strikes}\n` +
      `inner=${info.iw}x${info.ih} max=${maxW}x${maxH} avail=${info.osW}x${info.osH}\n` +
      `lostMax=${wLostMax}/${lim.wMax}w ${hLostMax}/${lim.hMax}h | lostScr=${wLostScr}/${lim.wScr}w ${hLostScr}/${lim.hScr}h\n` +
      `hasFocus=${v6HasFocus()} hidden=${document.hidden} vis=${document.visibilityState} el=${activeTag}\n` +
      `grace(focus/modal/resize)=${v6GetFocusGrace(now) || '-'}/${v6IsInModalFocusGrace(now) ? 'modal' : '-'}/${v6GetResizeGrace(now) || '-'}\n` +
      `last: ${V6_LAST_EVENT_TEXT}`;
  }

  window.toggleProctorDebug = function () {
    V6_DEBUG_ENABLED = !V6_DEBUG_ENABLED;
    const hud = document.getElementById('v6DebugHud');
    if (!V6_DEBUG_ENABLED && hud) hud.style.display = 'none';
    if (V6_DEBUG_ENABLED) v6RenderDebugHud();
    return V6_DEBUG_ENABLED;
  };

  // ==================== ตัวตรวจหลักรอบ Polling ====================
  function v6RunTick(isPolling) {
    if (V6_DEBUG_ENABLED) v6RenderDebugHud();
    if (!v6EnsureSession() || v6IsSubmitting()) return;

    const now = Date.now();
    const hasFocus = v6HasFocus();
    const info = v6GetScreenOriented();

    if (hasFocus && !document.hidden) {
      V6_HAD_FOCUS_ONCE = true;
      V6_UNFOCUS_STREAK = 0;
    }

    const focusGrace = v6GetFocusGrace(now);
    const resizeGrace = v6GetResizeGrace(now);

    if (resizeGrace && hasFocus && !document.hidden && !v6IsPinchZoomed()) {
      if (v6DidRealOrientationChange(info)) {
        v6ResetBaseline(info.iw, info.ih);
      } else if (focusGrace === 'launch') {
        v6ExpandBaseline(info.iw, info.ih);
      }
    }

    if (document.hidden) return;

    // 1) ตรวจการเปิดแอพซ้อนทับ / เสียโฟกัส (ไม่ถูกหยุดโดย Fullscreen grace!)
    if (!focusGrace && !v6IsInModalFocusGrace(now) && V6_HAD_FOCUS_ONCE && !hasFocus && !v6IsNativeSelectOpen()) {
      V6_UNFOCUS_STREAK += 1;
      if (!isPolling || V6_UNFOCUS_STREAK >= CFG.FOCUS_LOST_CONSEC_TICKS) {
        const msg = v6IsMobileOrTouch()
          ? 'ตรวจพบการเปิดแอพซ้อนทับหรือแตะออกนอกหน้าจอข้อสอบ'
          : 'ตรวจพบการเปิดหน้าต่างโปรแกรมอื่นซ้อนทับหรือคลิกนอกหน้าข้อสอบ';
        const code = v6IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_FOCUS_LOST';
        v6EmitViolation(code, msg, isPolling);
      }
      return;
    }

    if (resizeGrace) {
      V6_SHRINK_STREAK = 0;
      return;
    }

    // 2) ตรวจการย่อหน้าจอ / แบ่งหน้าจอเกินลิมิตเข้มงวด
    const shrink = v6ComputeShrinkViolation();
    if (shrink.violated) {
      V6_SHRINK_STREAK += 1;
      if (!isPolling || V6_SHRINK_STREAK >= CFG.SHRINK_CONSEC_TICKS) {
        v6EmitViolation(shrink.code, shrink.reason, isPolling);
      }
      return;
    } else {
      V6_SHRINK_STREAK = 0;
    }

    // 3) ตรวจ Docked DevTools
    if (v6IsDockedDevToolsOpen()) {
      v6EmitViolation(
        'DOCKED_DEVTOOLS',
        'ตรวจพบการเปิดเครื่องมือผู้พัฒนา (Docked DevTools) หรือแถบข้างขนาดใหญ่ผิดปกติ',
        isPolling
      );
      return;
    }

    // 4) ตรวจต่อหลายจอ
    if (
      !v6IsMobileOrTouch() &&
      window.screen &&
      window.screen.isExtended === true &&
      typeof EXAM_STATE !== 'undefined' &&
      EXAM_STATE &&
      !EXAM_STATE.reportedMultiScreen
    ) {
      EXAM_STATE.reportedMultiScreen = true;
      v6EmitViolation('MULTI_MONITOR', 'ตรวจพบการเชื่อมต่อหน้าจอแสดงผลมากกว่า 1 จอระหว่างสอบ', true);
    }
  }

  // ==================== Override ฟังก์ชันเดิม ====================
  window.computeViewportAnomaly = function () { return v6ComputeShrinkViolation(); };
  window.checkStrictViewportAnomaly = function (isPolling) {
    if (!v6EnsureSession() || v6IsSubmitting() || v6GetResizeGrace(Date.now()) || document.hidden) return;
    const shrink = v6ComputeShrinkViolation();
    if (shrink.violated) v6EmitViolation(shrink.code, shrink.reason, Boolean(isPolling));
  };
  window.isDockedDevToolsOpen = v6IsDockedDevToolsOpen;
  window.checkDockedDevToolsOrSidebar = function (isPolling) {
    if (!v6EnsureSession() || v6IsSubmitting() || v6GetResizeGrace(Date.now()) || document.hidden) return false;
    if (v6IsDockedDevToolsOpen()) {
      v6EmitViolation('DOCKED_DEVTOOLS', 'ตรวจพบการเปิดเครื่องมือผู้พัฒนา (Docked DevTools) หรือแถบข้างขนาดใหญ่ผิดปกติ', Boolean(isPolling));
      return true;
    }
    return false;
  };
  window.updateViewportBaseline = function () { v6ResetBaseline(window.innerWidth, window.innerHeight); };
  window.runStrictProctorTick = function () { return v6RunTick(true); };
  window.showFocusLossCurtain = function () { v6RemoveAnyCurtain(); };
  window.hideFocusLossCurtain = function () { v6RemoveAnyCurtain(); };
  window.acknowledgeFocusLossCurtain = function () { v6RemoveAnyCurtain(); };

  const prevAckCheat = typeof window.acknowledgeCheatWarning === 'function' ? window.acknowledgeCheatWarning : null;
  window.acknowledgeCheatWarning = function () {
    // ผ่อนผันเฉพาะเช็กขนาดจอเพื่อให้ขยายจอกลับ ไม่ปิดการจับ blur/tab-switch
    V6_ACK_RESIZE_GRACE_UNTIL = Date.now() + CFG.ACK_RESIZE_GRACE_MS;
    V6_SHRINK_STREAK = 0;
    V6_UNFOCUS_STREAK = 0;
    V6_BLUR_STARTED_AT = 0;
    if (V6_RESIZE_TIMER) { clearTimeout(V6_RESIZE_TIMER); V6_RESIZE_TIMER = null; }
    v6RemoveAnyCurtain();
    if (prevAckCheat) return prevAckCheat.apply(this, arguments);
  };

  function v6BindModalEvents() {
    // คงการสลับคลาส v6-cheat-modal-open ให้ #cheatWarningModal เพื่อไม่กระทบ CSS เดิม
    const warnModalEl = document.getElementById('cheatWarningModal');
    if (warnModalEl && !warnModalEl.__v6WarnClassBound) {
      warnModalEl.__v6WarnClassBound = true;
      warnModalEl.addEventListener('show.bs.modal', function () {
        document.body.classList.add('v6-cheat-modal-open');
      });
      warnModalEl.addEventListener('hidden.bs.modal', function () {
        document.body.classList.remove('v6-cheat-modal-open');
      });
    }

    // ให้ช่วงพักโฟกัสสั้น ๆ 450 ms ตอนแอนิเมชันเปิด/ปิด Modal (กันมือถือยิง window blur หลอก)
    ['confirmSubmitModal', 'cheatWarningModal', 'antiCheatPolicyModal', 'examRulesModal', 'startRulesModal', 'submitResultModal', 'resultReviewModal'].forEach(function (id) {
      const el = document.getElementById(id);
      if (!el || el.__v6GraceBound) return;
      el.__v6GraceBound = true;
      ['show.bs.modal', 'shown.bs.modal', 'hide.bs.modal', 'hidden.bs.modal'].forEach(function (evt) {
        el.addEventListener(evt, v6GrantModalFocusGrace);
      });
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', v6BindModalEvents);
  } else {
    v6BindModalEvents();
  }

  // ==================== Event Listeners ====================
  ['pointerdown', 'touchstart', 'click', 'keydown'].forEach(function (evtName) {
    document.addEventListener(evtName, function (e) {
      if (v6IsExamActive() && v6HasFocus() && !document.hidden) {
        V6_HAD_FOCUS_ONCE = true;
      }
      if ((evtName === 'pointerdown' || evtName === 'touchstart') && e.target && typeof e.target.closest === 'function' && e.target.closest('select')) {
        V6_LAST_SELECT_MS = Date.now();
      }
    }, { capture: true, passive: true });
  });

  document.addEventListener('focusin', function (e) {
    if (v6IsExamActive() && v6HasFocus() && !document.hidden) V6_HAD_FOCUS_ONCE = true;
    if (e.target && e.target.tagName === 'SELECT') V6_LAST_SELECT_MS = Date.now();
  }, true);

  document.addEventListener('focusout', function (e) {
    if (!v6IsMobileOrTouch() || !e.target) return;
    const tag = (e.target.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target.isContentEditable) {
      V6_KB_CLOSE_GRACE_UNTIL = Date.now() + CFG.KEYBOARD_CLOSE_GRACE_MS;
    }
  }, true);

  // Fullscreen change พักเฉพาะการเช็กขนาดจอ ห้ามหยุดจับ blur และคงการตรวจ EXIT_FULLSCREEN บนคอมพิวเตอร์
  const onFsChange = function () {
    V6_FS_RESIZE_GRACE_UNTIL = Date.now() + CFG.FS_RESIZE_GRACE_MS;
    V6_SHRINK_STREAK = 0;
    if (typeof isInPdfFilePickerGrace === 'function' && isInPdfFilePickerGrace() && /BLUR|TAB_SWITCH|FOCUS|FULLSCREEN|OVERLAY/i.test(String(code || ''))) {
      return;
    }
    if (V6_RESIZE_TIMER) { clearTimeout(V6_RESIZE_TIMER); V6_RESIZE_TIMER = null; }
    v6RemoveAnyCurtain();
    v6LogEvent('fullscreenchange');

    if (!v6IsExamActive() || v6IsMobileOrTouch() || v6IsSubmitting()) return;
    const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (isFs) {
      EXAM_STATE.didEnterFullscreen = true;
      v6ResetBaseline(window.innerWidth, window.innerHeight);
    } else if (EXAM_STATE.fullscreenSupported && EXAM_STATE.didEnterFullscreen) {
      if (v6GetFocusGrace(Date.now()) === 'launch') return;
      v6EmitViolation('EXIT_FULLSCREEN', 'ออกจากโหมดเต็มหน้าจอ (กด ESC หรือย่อหน้าต่างสอบ)', false);
    }
  };
  document.addEventListener('fullscreenchange', onFsChange, true);
  document.addEventListener('webkitfullscreenchange', onFsChange, true);

  // หมุนหน้าจอ
  const onRotate = function () {
    V6_ROT_GRACE_UNTIL = Date.now() + CFG.ROTATION_GRACE_MS;
    V6_BLUR_STARTED_AT = 0;
    V6_UNFOCUS_STREAK = 0;
    V6_SHRINK_STREAK = 0;
    v6ClearTimers();
    v6LogEvent('orientationchange');
    setTimeout(function () {
      if (v6IsExamActive()) v6ResetBaseline(window.innerWidth, window.innerHeight);
    }, 500);
  };
  window.addEventListener('orientationchange', onRotate, true);
  if (window.screen && window.screen.orientation && window.screen.orientation.addEventListener) {
    window.screen.orientation.addEventListener('change', onRotate, true);
  }

  // จับการย่อหน้าจอทั้งจาก window.resize และ visualViewport.resize
  const onAnyResize = function (src) {
    if (!v6EnsureSession() || v6IsSubmitting()) return;
    const now = Date.now();
    if (v6GetResizeGrace(now)) {
      const info = v6GetScreenOriented();
      if (v6DidRealOrientationChange(info)) {
        v6ResetBaseline(info.iw, info.ih);
      } else if (v6GetFocusGrace(now) === 'launch' && !v6IsPinchZoomed()) {
        v6ExpandBaseline(info.iw, info.ih);
      }
      return;
    }
    if (V6_RESIZE_TIMER) clearTimeout(V6_RESIZE_TIMER);
    V6_RESIZE_TIMER = setTimeout(function () {
      V6_RESIZE_TIMER = null;
      if (!v6IsExamActive() || v6IsSubmitting() || v6GetResizeGrace(Date.now()) || document.hidden) return;
      const shrink = v6ComputeShrinkViolation();
      if (shrink.violated) {
        v6LogEvent(src + ' -> ' + shrink.code);
        v6EmitViolation(shrink.code, shrink.reason, false);
      }
    }, CFG.RESIZE_DEBOUNCE_MS);
  };
  window.addEventListener('resize', function () { onAnyResize('resize'); }, true);
  if (window.visualViewport && window.visualViewport.addEventListener) {
    window.visualViewport.addEventListener('resize', function () { onAnyResize('vv.resize'); });
  }

  // จับ blur เฉพาะระดับหน้าต่างจริง (e.target === window) ไม่จับการเปลี่ยนโฟกัสระหว่างปุ่ม/Modal
  window.addEventListener('blur', function (e) {
    if (e && e.target !== window) return;
    if (!v6EnsureSession() || v6IsSubmitting()) return;
    v6LogEvent('event: window blur (hasFocus=' + v6HasFocus() + ', hidden=' + document.hidden + ')');
    if (document.hidden) return;
    const now = Date.now();
    if (!V6_HAD_FOCUS_ONCE || v6GetFocusGrace(now) || v6IsInModalFocusGrace(now) || v6IsNativeSelectOpen()) return;

    V6_BLUR_STARTED_AT = now;
    if (V6_BLUR_TIMER) clearTimeout(V6_BLUR_TIMER);
    V6_BLUR_TIMER = setTimeout(function () {
      V6_BLUR_TIMER = null;
      if (!v6IsExamActive() || v6IsSubmitting() || document.hidden) {
        V6_BLUR_STARTED_AT = 0;
        return;
      }
      // หากยังมีโฟกัสอยู่หน้าข้อสอบ ให้ล้างเวลาค้างทันที กันไปเด้งตอนโฟกัสครั้งถัดไป
      if (v6HasFocus()) {
        V6_BLUR_STARTED_AT = 0;
        return;
      }
      const checkNow = Date.now();
      if (v6GetFocusGrace(checkNow) || v6IsInModalFocusGrace(checkNow) || v6IsNativeSelectOpen()) {
        V6_BLUR_STARTED_AT = 0;
        return;
      }
      const msg = v6IsMobileOrTouch()
        ? 'ตรวจพบการเปิดแอพซ้อนทับหรือแถบระบบทับหน้าข้อสอบ'
        : 'ตรวจพบการเปิดหน้าต่างอื่นซ้อนทับหรือสลับโฟกัสออกจากข้อสอบ';
      const code = v6IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_BLUR';
      v6EmitViolation(code, msg, false);
    }, CFG.BLUR_CONFIRM_MS);
  }, false);

  // จับกรณีแตะแอพซ้อนทับแวบเดียว (>= 100ms) แล้วรีบกลับ เฉพาะเมื่อหน้าต่างหลักได้โฟกัสกลับจริง
  window.addEventListener('focus', function (e) {
    if (e && e.target !== window) return;
    if (!v6EnsureSession() || v6IsSubmitting()) return;
    const blurAt = V6_BLUR_STARTED_AT;
    V6_BLUR_STARTED_AT = 0;
    V6_UNFOCUS_STREAK = 0;
    V6_HAD_FOCUS_ONCE = true;
    if (V6_BLUR_TIMER) { clearTimeout(V6_BLUR_TIMER); V6_BLUR_TIMER = null; }
    v6LogEvent('event: window focus');

    const now = Date.now();
    if (v6GetFocusGrace(now) || v6IsInModalFocusGrace(now) || v6IsNativeSelectOpen()) return;
    if (blurAt > 0 && !document.hidden) {
      const dur = now - blurAt;
      if (dur >= CFG.BLUR_CONFIRM_MS) {
        const msg = 'ตรวจพบการเปิดแอพซ้อนทับหรือสลับออกจากข้อสอบ (' + (Math.round(dur / 100) / 10) + ' วินาที)';
        const code = v6IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_BLUR';
        v6EmitViolation(code, msg, false);
      }
    }
  }, false);

  // จับ mouseleave บนคอมพิวเตอร์เมื่อหลุดโฟกัส
  document.documentElement.addEventListener('mouseleave', function () {
    if (!v6EnsureSession() || v6IsSubmitting() || v6IsMobileOrTouch()) return;
    if (V6_LEAVE_TIMER) clearTimeout(V6_LEAVE_TIMER);
    V6_LEAVE_TIMER = setTimeout(function () {
      V6_LEAVE_TIMER = null;
      const now = Date.now();
      if (!v6IsExamActive() || v6IsSubmitting() || document.hidden) return;
      if (v6GetFocusGrace(now) || v6IsInModalFocusGrace(now)) return;
      if (!v6HasFocus()) {
        v6EmitViolation('POINTER_LEFT_WINDOW', 'เลื่อนเมาส์ออกนอกพื้นที่หน้าต่างสอบไปใช้งานโปรแกรมอื่น', false);
      }
    }, CFG.POINTER_LEAVE_CONFIRM_MS);
  });

  // จับการพับหน้าจอ / สลับแท็บ / pagehide / freeze
  const triggerTabSwitch = function (src) {
    if (!v6EnsureSession() || v6IsSubmitting()) return;
    if (v6GetFocusGrace(Date.now())) return;
    v6LogEvent('event: ' + src);
    v6EmitViolation('TAB_SWITCH', 'สลับแท็บเบราว์เซอร์ พับหน้าจอ หรือสลับไปใช้งานแอปพลิเคชันอื่น', false);
  };

  document.addEventListener('visibilitychange', function () {
    if (!v6EnsureSession() || v6IsSubmitting()) return;
    v6LogEvent('event: visibility=' + document.visibilityState);
    if (document.hidden) {
      if (v6GetFocusGrace(Date.now())) return;
      V6_HIDDEN_STARTED_AT = Date.now();
      if (V6_HIDDEN_TIMER) clearTimeout(V6_HIDDEN_TIMER);
      V6_HIDDEN_TIMER = setTimeout(function () {
        V6_HIDDEN_TIMER = null;
        if (!v6IsExamActive() || v6IsSubmitting() || !document.hidden) return;
        if (v6GetFocusGrace(Date.now())) return;
        v6EmitViolation('TAB_SWITCH', 'สลับแท็บเบราว์เซอร์ พับหน้าจอ หรือสลับไปใช้งานแอปพลิเคชันอื่น', false);
      }, CFG.TAB_HIDDEN_CONFIRM_MS);
    } else {
      const hiddenAt = V6_HIDDEN_STARTED_AT;
      V6_HIDDEN_STARTED_AT = 0;
      if (V6_HIDDEN_TIMER) { clearTimeout(V6_HIDDEN_TIMER); V6_HIDDEN_TIMER = null; }
      if (hiddenAt > 0 && !v6GetFocusGrace(Date.now()) && (Date.now() - hiddenAt >= CFG.TAB_HIDDEN_CONFIRM_MS)) {
        v6EmitViolation('TAB_SWITCH', 'สลับแท็บเบราว์เซอร์ พับหน้าจอ หรือสลับไปใช้งานแอปพลิเคชันอื่น', false);
      }
    }
  }, true);

  window.addEventListener('pagehide', function () {
    triggerTabSwitch('pagehide');
  }, true);

  document.addEventListener('freeze', function () {
    triggerTabSwitch('freeze');
  }, true);

  v6RemoveAnyCurtain();
  function v6PollLoop() {
    if (V6_DEBUG_ENABLED) v6RenderDebugHud();
    if (!v6IsExamActive()) {
      if (V6_SESSION_KEY) v6EnsureSession();
      return;
    }
    v6RunTick(true);
  }
  setInterval(v6PollLoop, CFG.FOCUS_POLL_INTERVAL_MS);

  try { console.info('[Proctor V6.2] Strict iPad shrink + physical orientation guard + modal-safe blur/focus active (no curtains).'); } catch (_) { }
})();
// #endregion
