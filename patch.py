import re
import sys
from pathlib import Path

SRC_FILE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("student.html")
OUT_FILE = Path("student_overlay_v4.html")

OLD_TAG_ID = "mobileOverlayProctorV3"
NEW_TAG_ID = "overlayOnlyProctorV4"

OVERLAY_V4_SCRIPT = r"""<script id="overlayOnlyProctorV4">
(function () {
  if (window.__OVERLAY_ONLY_PROCTOR_V4_ACTIVE__) return;
  window.__OVERLAY_ONLY_PROCTOR_V4_ACTIVE__ = true;

  // ==================== ตั้งค่าหลัก (ปรับได้ที่จุดเดียว) ====================
  const CFG = {
    // ไม่ตรวจจับการย่อหน้าจอ / Resize / Split เล็กน้อย
    ENABLE_MAJOR_SPLIT_SCREEN: false, // เปลี่ยนเป็น true ได้หากต้องการจับเฉพาะแบ่งจอครึ่งต่อครึ่ง (กว้างหาย > 28%)
    MAJOR_SPLIT_WIDTH_PCT: 0.28,

    // จังหวะเวลากันแจ้งเตือนผิดพลาด (ms)
    LAUNCH_GRACE_MS: 3500,        // รอหลังหน้าข้อสอบเปิดนิ่ง 3.5 วินาที (กัน modal/keyboard/fullscreen/MathJax)
    FS_TRANSITION_GRACE_MS: 1600, // รอหลังเข้า/ออกโหมดเต็มหน้าจอ
    ROTATION_GRACE_MS: 1800,      // รอหลังหมุนหน้าจอมือถือ/iPad
    ACK_GRACE_MS: 1200,           // รอหลังกดรับทราบคำเตือน
    SELECT_GRACE_MS: 8000,        // ผ่อนผันขณะเปิดเมนูเลือก <select> บน iOS/Android

    // เกณฑ์ตรวจจับการเปิดแอพซ้อนทับ / สลับแอพ
    BLUR_CONFIRM_MS: 220,         // เสียโฟกัสนาน >= 220ms ถึงนับ (กันการกะพริบ 1-2 เฟรม)
    FOCUS_POLL_INTERVAL_MS: 250,  // รอบเช็ก document.hasFocus()
    FOCUS_LOST_CONSEC_TICKS: 2,   // ต้องหลุดโฟกัสติดกัน >= 2 รอบ (~500ms) กรณี poll
    TAB_HIDDEN_CONFIRM_MS: 250,   // พับหน้าจอ/สลับแท็บนาน >= 250ms ถึงนับ
    CURTAIN_SHOW_DELAY_MS: 180    // หน่วงม่านดำเล็กน้อยกันกะพริบตอนระบบจัดการ UI ภายใน
  };

  // รหัสการย่อหน้าจอ/ขนาดหน้าต่างที่สั่งปิดถาวรตามความต้องการล่าสุด
  const DISABLED_CODES = new Set([
    'WINDOW_RESIZED',
    'SPLIT_SCREEN',
    'SPLIT_SCREEN_VERTICAL',
    'WINDOW_MOVED',
    'APP_OVERLAY_RESIZE',
    'DOCKED_DEVTOOLS'
  ]);

  // รหัสหลุดโฟกัส/ซ้อนทับที่ให้ V4 เป็นคนคุมจุดเดียว (กัน listener เก่าซ้อนทับหรือยิงผิด)
  const MANAGED_FOCUS_CODES = new Set([
    'APP_OVERLAY_FOCUS_LOST',
    'WINDOW_FOCUS_LOST',
    'WINDOW_BLUR',
    'POINTER_LEFT_WINDOW'
  ]);

  let V4_SESSION_KEY = '';
  let V4_SESSION_STARTED_AT = 0;
  let V4_HAD_FOCUS_ONCE = false;

  let V4_OVERLAY_LOCK = false;
  let V4_BLUR_STARTED_AT = 0;
  let V4_HIDDEN_STARTED_AT = 0;
  let V4_UNFOCUS_STREAK = 0;

  let V4_FS_GRACE_UNTIL = 0;
  let V4_ROT_GRACE_UNTIL = 0;
  let V4_ACK_GRACE_UNTIL = 0;
  let V4_LAST_SELECT_MS = 0;

  let V4_BLUR_TIMER = null;
  let V4_CURTAIN_TIMER = null;
  let V4_HIDDEN_TIMER = null;

  function v4IsExamActive() {
    try {
      return typeof isExamActive === 'function' && Boolean(isExamActive()) && typeof EXAM_STATE !== 'undefined' && EXAM_STATE;
    } catch (_) {
      return false;
    }
  }

  function v4IsSubmitting() {
    return Boolean(typeof EXAM_STATE !== 'undefined' && EXAM_STATE && EXAM_STATE.isSubmitting);
  }

  function v4IsMobileOrTouch() {
    const ua = navigator.userAgent || '';
    const isIpadDesktopUA = navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
    const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    return isIpadDesktopUA || isMobileUA;
  }

  function v4HasFocus() {
    try {
      return typeof document.hasFocus === 'function' ? document.hasFocus() : true;
    } catch (_) {
      return true;
    }
  }

  function v4ClearTimers() {
    if (V4_BLUR_TIMER) { clearTimeout(V4_BLUR_TIMER); V4_BLUR_TIMER = null; }
    if (V4_CURTAIN_TIMER) { clearTimeout(V4_CURTAIN_TIMER); V4_CURTAIN_TIMER = null; }
    if (V4_HIDDEN_TIMER) { clearTimeout(V4_HIDDEN_TIMER); V4_HIDDEN_TIMER = null; }
  }

  function v4EnsureSession() {
    if (!v4IsExamActive()) {
      V4_SESSION_KEY = '';
      V4_SESSION_STARTED_AT = 0;
      V4_HAD_FOCUS_ONCE = false;
      V4_OVERLAY_LOCK = false;
      V4_BLUR_STARTED_AT = 0;
      V4_HIDDEN_STARTED_AT = 0;
      V4_UNFOCUS_STREAK = 0;
      v4ClearTimers();
      v4HideCurtain(true);
      return false;
    }
    const sid = (EXAM_STATE.session && EXAM_STATE.session.session_id) ? EXAM_STATE.session.session_id : 'active';
    const launchAt = EXAM_STATE.examLaunchedAtMs || 0;
    const key = sid + '|' + launchAt;
    if (key !== V4_SESSION_KEY) {
      V4_SESSION_KEY = key;
      V4_SESSION_STARTED_AT = Date.now();
      V4_HAD_FOCUS_ONCE = v4HasFocus();
      V4_OVERLAY_LOCK = false;
      V4_BLUR_STARTED_AT = 0;
      V4_HIDDEN_STARTED_AT = 0;
      V4_UNFOCUS_STREAK = 0;
      v4ClearTimers();
    }
    return true;
  }

  function v4GetGraceReason(now) {
    const launchBase = Math.max(V4_SESSION_STARTED_AT || 0, (typeof EXAM_STATE !== 'undefined' && EXAM_STATE && EXAM_STATE.examLaunchedAtMs) ? EXAM_STATE.examLaunchedAtMs : 0);
    if (launchBase > 0 && now - launchBase < CFG.LAUNCH_GRACE_MS) return 'launch';
    if (now < V4_FS_GRACE_UNTIL) return 'fs';
    if (now < V4_ROT_GRACE_UNTIL) return 'rot';
    if (now < V4_ACK_GRACE_UNTIL) return 'ack';
    return '';
  }

  function v4IsNativeSelectOpen() {
    if (document.hidden) return false;
    const el = document.activeElement;
    const isSel = Boolean(el && el.tagName === 'SELECT');
    const recentSel = V4_LAST_SELECT_MS > 0 && (Date.now() - V4_LAST_SELECT_MS < CFG.SELECT_GRACE_MS);
    return isSel && recentSel;
  }

  function v4EnsureCurtainDom() {
    let curtain = document.getElementById('focusLossCurtain');
    if (curtain) return curtain;

    curtain = document.createElement('div');
    curtain.id = 'focusLossCurtain';
    curtain.className = 'hidden';
    curtain.style.cssText = 'position:fixed;inset:0;z-index:2040;background:rgba(15,23,42,0.93);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:18px;';
    curtain.innerHTML =
      '<div style="max-width:440px;width:100%;background:#FFFFFF;border-radius:18px;padding:24px 20px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.4);">' +
        '<div style="font-size:2.4rem;line-height:1;margin-bottom:10px;">⚠️</div>' +
        '<h5 style="font-weight:700;color:#B91C1C;margin:0 0 8px;">ระงับการแสดงข้อสอบชั่วคราว</h5>' +
        '<p id="focusLossCurtainReason" style="font-size:0.95rem;color:#334155;margin:0 0 18px;line-height:1.55;">ตรวจพบการเปิดแอพอื่นซ้อนทับหรือสลับออกจากหน้าข้อสอบ กรุณาปิดแอพซ้อนทับแล้วกดยืนยันกลับมาทำข้อสอบ</p>' +
        '<button type="button" id="btnResumeFromOverlay" style="background:#2563EB;color:#FFFFFF;border:none;border-radius:12px;padding:11px 22px;font-weight:600;font-size:0.96rem;width:100%;cursor:pointer;" onclick="acknowledgeFocusLossCurtain()">ยืนยันกลับมาทำข้อสอบต่อ</button>' +
        '<div id="focusLossCurtainDiag" style="margin-top:10px;font-size:0.72rem;color:#64748B;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;"></div>' +
      '</div>';
    document.body.appendChild(curtain);
    return curtain;
  }

  function v4ShowCurtain(reasonText, code) {
    if (!v4IsExamActive()) return;
    const curtain = v4EnsureCurtainDom();
    const reasonEl = document.getElementById('focusLossCurtainReason');
    if (reasonEl && reasonText) reasonEl.textContent = reasonText;
    const diagEl = document.getElementById('focusLossCurtainDiag');
    if (diagEl) {
      diagEl.textContent = 'V4 | ' + (code || 'OVERLAY') + ' | focus=' + (v4HasFocus() ? 'T' : 'F') + ' | vis=' + (document.visibilityState || '-');
    }
    V4_OVERLAY_LOCK = true;
    curtain.classList.remove('hidden');
  }

  function v4HideCurtain(force) {
    const curtain = document.getElementById('focusLossCurtain');
    if (!force && v4IsExamActive()) {
      if (V4_OVERLAY_LOCK || document.hidden || !v4HasFocus()) return;
    }
    if (force) V4_OVERLAY_LOCK = false;
    if (curtain) curtain.classList.add('hidden');
  }

  function v4EmitViolation(code, reasonLabel, isPolling) {
    if (!v4IsExamActive() || v4IsSubmitting()) return;
    if (typeof window.recordCheatViolation === 'function') {
      window.recordCheatViolation(code, reasonLabel, { isPolling: Boolean(isPolling), __fromV4: true });
    }
  }

  // ==================== ครอบ recordCheatViolation เดิม ====================
  const origRecordCheatViolation = typeof window.recordCheatViolation === 'function'
    ? window.recordCheatViolation
    : null;

  if (origRecordCheatViolation && !origRecordCheatViolation.__v4Wrapped) {
    const wrappedRecord = async function (reasonCode, reasonLabel, opts) {
      const o = opts || {};

      // 1) ปิดการแจ้งเตือนเรื่องย่อหน้าจอ / Resize / DevTools gap ทั้งหมด
      if (DISABLED_CODES.has(reasonCode)) {
        return;
      }

      // 2) รหัสหลุดโฟกัส/ซ้อนทับ ให้ผ่านเฉพาะจากตัวตรวจ V4 เท่านั้น (กัน listener เก่ายิงซ้อนหรือยิงผิด)
      if (MANAGED_FOCUS_CODES.has(reasonCode) && !o.__fromV4) {
        return;
      }

      // 3) กัน TAB_SWITCH จาก listener เก่าระหว่างช่วงเปิดหน้าสอบนิ่ง
      if (reasonCode === 'TAB_SWITCH' && !o.__fromV4) {
        if (!v4EnsureSession() || v4GetGraceReason(Date.now()) || !document.hidden) {
          return;
        }
      }

      const res = await origRecordCheatViolation.call(this, reasonCode, reasonLabel, o);

      // แสดงรหัสเหตุการณ์เล็กๆ บนกล่องแจ้งเตือนเพื่อให้ตรวจสอบได้ทันทีหากมีกรณีพิเศษ
      try {
        const metaEl = document.getElementById('cheatModalMetaText');
        if (metaEl && metaEl.textContent && !metaEl.textContent.includes('รหัส:')) {
          metaEl.textContent = metaEl.textContent + ' · รหัส: ' + reasonCode + ' (V4)';
        }
      } catch (_) {}

      return res;
    };
    wrappedRecord.__v4Wrapped = true;
    window.recordCheatViolation = wrappedRecord;
  }

  // ==================== ตัวเลือกเสริม: แบ่งจอใหญ่ผิดปกติ (ค่าเริ่มต้นปิด) ====================
  function v4CheckOptionalMajorSplit() {
    if (!CFG.ENABLE_MAJOR_SPLIT_SCREEN) return;
    if (!v4IsMobileOrTouch()) return;
    const s = window.screen || {};
    const sw = Number(s.availWidth || s.width || 0);
    const sh = Number(s.availHeight || s.height || 0);
    if (!sw || !sh) return;
    const iw = window.innerWidth || 0;
    const ih = window.innerHeight || 0;
    const isLand = iw > ih;
    const expectedW = isLand ? Math.max(sw, sh) : Math.min(sw, sh);
    if (expectedW > 0 && (expectedW - iw) > Math.round(expectedW * CFG.MAJOR_SPLIT_WIDTH_PCT)) {
      const msg = 'ตรวจพบการแบ่งหน้าจอขนาดใหญ่ (' + iw + '/' + expectedW + 'px)';
      v4ShowCurtain(msg, 'MAJOR_SPLIT_SCREEN');
      v4EmitViolation('APP_OVERLAY_FOCUS_LOST', msg, true);
    }
  }

  // ==================== ตัวตรวจหลัก (Overlay / Focus-Loss Only) ====================
  function v4RunTick(isPolling) {
    if (!v4EnsureSession() || v4IsSubmitting()) return;

    const now = Date.now();
    const hasFocus = v4HasFocus();

    if (hasFocus && !document.hidden) {
      V4_HAD_FOCUS_ONCE = true;
      V4_UNFOCUS_STREAK = 0;
    }

    if (v4GetGraceReason(now)) {
      V4_UNFOCUS_STREAK = 0;
      return;
    }

    if (document.hidden) {
      return; // จัดการผ่าน visibilitychange listener แล้ว
    }

    // ตรวจการหลุดโฟกัสจากแอพอื่นเปิดทับ (Slide Over, Pop-up View, Floating Window, Control Center, Notification Center, Siri ฯลฯ)
    if (V4_HAD_FOCUS_ONCE && !hasFocus && !v4IsNativeSelectOpen()) {
      V4_UNFOCUS_STREAK += 1;
      if (!isPolling || V4_UNFOCUS_STREAK >= CFG.FOCUS_LOST_CONSEC_TICKS) {
        const msg = v4IsMobileOrTouch()
          ? 'ตรวจพบการเปิดแอพซ้อนทับหรือแตะออกนอกหน้าจอข้อสอบ'
          : 'ตรวจพบการเปิดหน้าต่างโปรแกรมอื่นซ้อนทับหรือคลิกนอกหน้าข้อสอบ';
        const code = v4IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_FOCUS_LOST';
        v4ShowCurtain(msg, code);
        v4EmitViolation(code, msg, isPolling);
      }
      return;
    }

    v4CheckOptionalMajorSplit();

    if (V4_OVERLAY_LOCK) {
      const curtain = v4EnsureCurtainDom();
      if (curtain.classList.contains('hidden')) curtain.classList.remove('hidden');
    }
  }

  // ==================== ปิดตัวตรวจย่อหน้าจอเดิมทั้งหมด ====================
  window.computeViewportAnomaly = function () {
    return { violated: false, blockView: false, code: '', reason: '' };
  };
  window.checkStrictViewportAnomaly = function () { return; };
  window.checkDockedDevToolsOrSidebar = function () { return false; };
  window.isDockedDevToolsOpen = function () { return false; };
  window.updateViewportBaseline = function () {
    if (typeof EXAM_STATE !== 'undefined' && EXAM_STATE) {
      EXAM_STATE.initialWidth = window.innerWidth;
      EXAM_STATE.initialHeight = window.innerHeight;
    }
  };
  window.runStrictProctorTick = function () { return v4RunTick(true); };
  window.showFocusLossCurtain = v4ShowCurtain;
  window.hideFocusLossCurtain = function () { return v4HideCurtain(false); };

  window.acknowledgeFocusLossCurtain = function () {
    if (!v4IsExamActive()) {
      v4HideCurtain(true);
      return;
    }
    if (document.hidden || !v4HasFocus()) {
      v4ShowCurtain('กรุณาปิดแอพซ้อนทับและแตะกลับเข้าหน้าข้อสอบก่อนกดยืนยัน', 'NO_FOCUS');
      return;
    }
    V4_ACK_GRACE_UNTIL = Date.now() + CFG.ACK_GRACE_MS;
    V4_BLUR_STARTED_AT = 0;
    V4_UNFOCUS_STREAK = 0;
    v4ClearTimers();
    v4HideCurtain(true);
  };

  const prevAckCheat = typeof window.acknowledgeCheatWarning === 'function' ? window.acknowledgeCheatWarning : null;
  window.acknowledgeCheatWarning = function () {
    V4_ACK_GRACE_UNTIL = Date.now() + CFG.ACK_GRACE_MS;
    V4_BLUR_STARTED_AT = 0;
    V4_UNFOCUS_STREAK = 0;
    v4ClearTimers();
    if (!document.hidden && v4HasFocus()) {
      v4HideCurtain(true);
    }
    if (prevAckCheat) return prevAckCheat.apply(this, arguments);
  };

  // ==================== Event Listeners สำหรับการเปิดหน้าจอซ้อนทับ ====================
  // จับการโต้ตอบแรกเพื่อยืนยันว่าผู้ใช้โฟกัสหน้าสอบแล้ว
  ['pointerdown', 'touchstart', 'click', 'keydown'].forEach(function (evtName) {
    document.addEventListener(evtName, function (e) {
      if (v4IsExamActive() && v4HasFocus() && !document.hidden) {
        V4_HAD_FOCUS_ONCE = true;
      }
      if ((evtName === 'pointerdown' || evtName === 'touchstart') && e.target && typeof e.target.closest === 'function' && e.target.closest('select')) {
        V4_LAST_SELECT_MS = Date.now();
      }
    }, { capture: true, passive: true });
  });

  document.addEventListener('focusin', function (e) {
    if (v4IsExamActive() && v4HasFocus() && !document.hidden) {
      V4_HAD_FOCUS_ONCE = true;
    }
    if (e.target && e.target.tagName === 'SELECT') {
      V4_LAST_SELECT_MS = Date.now();
    }
  }, true);

  // ผ่อนผันช่วงเปลี่ยนโหมด Fullscreen และหมุนหน้าจอ
  const onFsChange = function () {
    V4_FS_GRACE_UNTIL = Date.now() + CFG.FS_TRANSITION_GRACE_MS;
    V4_BLUR_STARTED_AT = 0;
    V4_UNFOCUS_STREAK = 0;
    v4ClearTimers();
  };
  document.addEventListener('fullscreenchange', onFsChange, true);
  document.addEventListener('webkitfullscreenchange', onFsChange, true);

  window.addEventListener('orientationchange', function () {
    V4_ROT_GRACE_UNTIL = Date.now() + CFG.ROTATION_GRACE_MS;
    V4_BLUR_STARTED_AT = 0;
    V4_UNFOCUS_STREAK = 0;
    v4ClearTimers();
  }, true);

  // จับ blur (เปิดแอพซ้อนทับ, Control Center, Notification Center, Slide Over, Pop-up View)
  window.addEventListener('blur', function () {
    if (!v4EnsureSession() || v4IsSubmitting() || document.hidden) return;
    const now = Date.now();
    if (!V4_HAD_FOCUS_ONCE || v4GetGraceReason(now) || v4IsNativeSelectOpen()) return;

    V4_BLUR_STARTED_AT = now;

    if (V4_CURTAIN_TIMER) clearTimeout(V4_CURTAIN_TIMER);
    V4_CURTAIN_TIMER = setTimeout(function () {
      V4_CURTAIN_TIMER = null;
      if (!v4IsExamActive() || v4IsSubmitting() || document.hidden || v4HasFocus()) return;
      if (v4GetGraceReason(Date.now()) || v4IsNativeSelectOpen()) return;
      const msg = v4IsMobileOrTouch()
        ? 'ตรวจพบการเปิดแอพซ้อนทับหรือแถบระบบทับหน้าข้อสอบ'
        : 'ตรวจพบการเปิดหน้าต่างอื่นซ้อนทับหรือสลับโฟกัสออกจากข้อสอบ';
      v4ShowCurtain(msg, v4IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_BLUR');
    }, CFG.CURTAIN_SHOW_DELAY_MS);

    if (V4_BLUR_TIMER) clearTimeout(V4_BLUR_TIMER);
    V4_BLUR_TIMER = setTimeout(function () {
      V4_BLUR_TIMER = null;
      if (!v4IsExamActive() || v4IsSubmitting() || document.hidden || v4HasFocus()) return;
      if (v4GetGraceReason(Date.now()) || v4IsNativeSelectOpen()) return;
      const msg = v4IsMobileOrTouch()
        ? 'ตรวจพบการเปิดแอพซ้อนทับหรือแถบระบบทับหน้าข้อสอบ'
        : 'ตรวจพบการเปิดหน้าต่างอื่นซ้อนทับหรือสลับโฟกัสออกจากข้อสอบ';
      const code = v4IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_BLUR';
      v4ShowCurtain(msg, code);
      v4EmitViolation(code, msg, false);
    }, CFG.BLUR_CONFIRM_MS);
  }, true);

  // จับกรณีแตะแอพซ้อนทับแวบเดียว (>= 220ms) แล้วรีบแตะกลับเข้าข้อสอบ
  window.addEventListener('focus', function () {
    if (!v4EnsureSession() || v4IsSubmitting()) return;
    const blurAt = V4_BLUR_STARTED_AT;
    V4_BLUR_STARTED_AT = 0;
    V4_UNFOCUS_STREAK = 0;
    V4_HAD_FOCUS_ONCE = true;
    v4ClearTimers();

    if (v4GetGraceReason(Date.now()) || v4IsNativeSelectOpen()) return;

    if (blurAt > 0 && !document.hidden) {
      const dur = Date.now() - blurAt;
      if (dur >= CFG.BLUR_CONFIRM_MS) {
        const msg = 'ตรวจพบการเปิดแอพซ้อนทับหรือสลับออกจากข้อสอบ (' + (Math.round(dur / 100) / 10) + ' วินาที)';
        const code = v4IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_BLUR';
        v4ShowCurtain(msg, code);
        v4EmitViolation(code, msg, false);
      }
    }
  }, true);

  // จับการพับหน้าจอ / สลับแท็บ / สลับแอพ
  document.addEventListener('visibilitychange', function () {
    if (!v4EnsureSession() || v4IsSubmitting()) return;
    if (document.hidden) {
      if (v4GetGraceReason(Date.now())) return;
      V4_HIDDEN_STARTED_AT = Date.now();
      v4ShowCurtain('ตรวจพบการสลับแท็บ พับหน้าจอ หรือสลับไปแอพอื่น', 'TAB_SWITCH');
      if (V4_HIDDEN_TIMER) clearTimeout(V4_HIDDEN_TIMER);
      V4_HIDDEN_TIMER = setTimeout(function () {
        V4_HIDDEN_TIMER = null;
        if (!v4IsExamActive() || v4IsSubmitting() || !document.hidden) return;
        if (v4GetGraceReason(Date.now())) return;
        v4EmitViolation('TAB_SWITCH', 'สลับแท็บเบราว์เซอร์ พับหน้าจอ หรือสลับไปใช้งานแอปพลิเคชันอื่น', false);
      }, CFG.TAB_HIDDEN_CONFIRM_MS);
    } else {
      const hiddenAt = V4_HIDDEN_STARTED_AT;
      V4_HIDDEN_STARTED_AT = 0;
      if (V4_HIDDEN_TIMER) { clearTimeout(V4_HIDDEN_TIMER); V4_HIDDEN_TIMER = null; }
      if (hiddenAt > 0 && !v4GetGraceReason(Date.now()) && (Date.now() - hiddenAt >= CFG.TAB_HIDDEN_CONFIRM_MS)) {
        v4EmitViolation('TAB_SWITCH', 'สลับแท็บเบราว์เซอร์ พับหน้าจอ หรือสลับไปใช้งานแอปพลิเคชันอื่น', false);
      }
    }
  }, true);

  window.addEventListener('pagehide', function () {
    if (!v4EnsureSession() || v4IsSubmitting() || v4GetGraceReason(Date.now())) return;
    v4ShowCurtain('ตรวจพบการสลับออกจากหน้าข้อสอบ', 'PAGE_HIDE');
  }, true);

  // เริ่ม polling เบาๆ สำหรับจับ hasFocus() ค้าง false
  setInterval(function () {
    v4RunTick(true);
  }, CFG.FOCUS_POLL_INTERVAL_MS);

  try { console.info('[Proctor V4] Overlay-only mode active (resize detection disabled).'); } catch (_) {}
})();
</script>"""


def main():
    if not SRC_FILE.exists():
        raise FileNotFoundError(f"ไม่พบไฟล์ต้นฉบับ: {SRC_FILE}")

    content = SRC_FILE.read_text(encoding="utf-8-sig")

    # ลบสคริปต์ V3 / V3.1 เดิมออกก่อน (ถ้ามี) เพื่อไม่ให้ตีกัน
    old_pat = re.compile(
        rf'\n?<script\s+id="{re.escape(OLD_TAG_ID)}"\s*>[\s\S]*?</script>\n?',
        re.IGNORECASE,
    )
    if old_pat.search(content):
        content = old_pat.sub("\n", content)
        print(f"[CLEAN] ลบบล็อก {OLD_TAG_ID} เดิมออกแล้ว")

    # อัปเดตหรือแทรกบล็อก V4
    new_pat = re.compile(
        rf'<script\s+id="{re.escape(NEW_TAG_ID)}"\s*>[\s\S]*?</script>',
        re.IGNORECASE,
    )
    if new_pat.search(content):
        content = new_pat.sub(lambda _: OVERLAY_V4_SCRIPT, content, count=1)
        print(f"[OK] อัปเดตบล็อก {NEW_TAG_ID} เป็นเวอร์ชันล่าสุดแล้ว")
    else:
        body_matches = list(re.finditer(r"</body>", content, re.IGNORECASE))
        if not body_matches:
            raise RuntimeError(f"ไม่พบแท็ก </body> ในไฟล์ {SRC_FILE}")
        pos = body_matches[-1].start()
        content = content[:pos] + "\n" + OVERLAY_V4_SCRIPT + "\n" + content[pos:]
        print(f"[OK] แทรกบล็อก {NEW_TAG_ID} ก่อน </body> เรียบร้อย")

    assert content.count(f'id="{NEW_TAG_ID}"') == 1, "พบ id สคริปต์ซ้ำผิดปกติ"

    OUT_FILE.write_text(content, encoding="utf-8")
    print(f"สำเร็จ! สร้างไฟล์ใหม่: {OUT_FILE} (จาก {SRC_FILE})")


if __name__ == "__main__":
    main()