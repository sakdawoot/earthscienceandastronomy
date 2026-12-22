import re
import sys
from pathlib import Path

SRC_FILE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("student.html")
OUT_FILE = Path("student_proctor_v5.html")

OLD_SCRIPT_IDS = ["mobileOverlayProctorV3", "overlayOnlyProctorV4"]
OLD_STYLE_IDS = ["noCurtainStyleV5"]
NEW_SCRIPT_ID = "proctorV5"
NEW_STYLE_ID = "noCurtainStyleV5"

NO_CURTAIN_CSS = r"""<style id="noCurtainStyleV5">
  /* เอาม่านดำบังโจทย์ออกทั้งหมด (ทั้งม่าน Fullscreen และม่านกันหลุดโฟกัสจากเวอร์ชันเก่า) */
  #fullscreenCurtain,
  #focusLossCurtain,
  .fullscreen-curtain {
    display: none !important;
    visibility: hidden !important;
    opacity: 0 !important;
    pointer-events: none !important;
  }
  /* เมื่อกล่องแจ้งเตือนทุจริตเปิดอยู่ ให้ฉากหลังโปร่งบางมากเพื่อไม่ให้มืดทึบบังโจทย์ */
  body.v5-cheat-modal-open .modal-backdrop {
    opacity: 0.14 !important;
  }
</style>"""

PROCTOR_V5_SCRIPT = r"""<script id="proctorV5">
(function () {
  if (window.__PROCTOR_V5_ACTIVE__) return;
  window.__PROCTOR_V5_ACTIVE__ = true;

  // ==================== ตั้งค่าหลัก (ปรับลิมิตทั้งหมดได้ที่จุดเดียว) ====================
  const CFG = {
    // 1) เกณฑ์แยกขนาดอุปกรณ์
    TABLET_MIN_SIDE_PX: 600,

    // 2) ลิมิตสูงสุดที่ยอมให้ย่อหน้าจอได้ (เทียบกับขนาดหน้าจอเต็มตอนเริ่มสอบ)
    // หากย่อเกินค่านี้จะถูกตรวจจับเป็น SPLIT_SCREEN / SPLIT_SCREEN_VERTICAL / WINDOW_RESIZED
    // iPad / แท็บเล็ต
    TABLET_MAX_W_SHRINK_PCT: 0.12,   // ย่อความกว้างได้ไม่เกิน 12% (ขั้นต่ำ 90px)
    TABLET_MAX_W_SHRINK_MIN_PX: 90,
    TABLET_MAX_H_SHRINK_PCT: 0.22,   // ย่อความสูงได้ไม่เกิน 22% (ขั้นต่ำ 165px)
    TABLET_MAX_H_SHRINK_MIN_PX: 165,

    // มือถือ (iPhone / Android)
    PHONE_MAX_W_SHRINK_PCT: 0.12,    // ย่อความกว้างได้ไม่เกิน 12% (ขั้นต่ำ 45px)
    PHONE_MAX_W_SHRINK_MIN_PX: 45,
    PHONE_MAX_H_SHRINK_PCT: 0.24,    // ย่อความสูงได้ไม่เกิน 24% (ขั้นต่ำ 165px กันแถบ URL เด้ง)
    PHONE_MAX_H_SHRINK_MIN_PX: 165,

    // คอมพิวเตอร์ / MacBook / Windows
    DESKTOP_MAX_W_SHRINK_PCT: 0.15,  // ย่อความกว้างได้ไม่เกิน 15% (ขั้นต่ำ 160px)
    DESKTOP_MAX_W_SHRINK_MIN_PX: 160,
    DESKTOP_MAX_H_SHRINK_PCT: 0.22,  // ย่อความสูงได้ไม่เกิน 22% (ขั้นต่ำ 160px)
    DESKTOP_MAX_H_SHRINK_MIN_PX: 160,

    // 3) ลิมิตเทียบกับพื้นที่จอจริงของอุปกรณ์ (screen.availWidth / availHeight)
    // ใช้จับกรณีนักเรียนแบ่งจอ Split Screen หรือ Pop-up View เปิดรอไว้ตั้งแต่ก่อนกดเริ่มสอบ
    TABLET_SCREEN_W_LIMIT_PCT: 0.18,
    TABLET_SCREEN_W_LIMIT_MIN_PX: 140,
    TABLET_SCREEN_H_LIMIT_PCT: 0.36,
    TABLET_SCREEN_H_LIMIT_MIN_PX: 280,

    PHONE_SCREEN_W_PORT_PCT: 0.15,
    PHONE_SCREEN_W_PORT_MIN_PX: 55,
    PHONE_SCREEN_W_LAND_PCT: 0.24,   // เผื่อ Dynamic Island / Notch แนวนอน
    PHONE_SCREEN_W_LAND_MIN_PX: 165,
    PHONE_SCREEN_H_PORT_PCT: 0.38,   // เผื่อแถบบน-ล่าง Safari / LINE in-app
    PHONE_SCREEN_H_PORT_MIN_PX: 285,
    PHONE_SCREEN_H_LAND_PCT: 0.45,
    PHONE_SCREEN_H_LAND_MIN_PX: 180,

    DESKTOP_SCREEN_W_LIMIT_PCT: 0.20,
    DESKTOP_SCREEN_W_LIMIT_MIN_PX: 220,
    DESKTOP_SCREEN_H_LIMIT_PCT: 0.28,
    DESKTOP_SCREEN_H_LIMIT_MIN_PX: 220,

    // 4) เกณฑ์จับ Docked DevTools บนคอมพิวเตอร์ (เผื่อแถบ Tabs / Bookmarks / Sidebar ปกติ)
    DEVTOOLS_WIDTH_GAP_PX: 260,
    DEVTOOLS_HEIGHT_GAP_PX: 280,

    // 5) จังหวะเวลากันแจ้งเตือนผิดพลาด (ms)
    LAUNCH_GRACE_MS: 3500,         // รอหลังหน้าข้อสอบเปิดนิ่ง 3.5 วินาที (กัน Modal/Keyboard/MathJax)
    FS_TRANSITION_GRACE_MS: 1600,  // รอหลังเปลี่ยนโหมด Fullscreen
    ROTATION_GRACE_MS: 2000,       // รอหลังหมุนหน้าจอมือถือ/iPad
    ACK_GRACE_MS: 1500,            // รอหลังกดรับทราบคำเตือน (ให้เวลาขยายจอกลับ)
    KEYBOARD_CLOSE_GRACE_MS: 900,  // รอหลังปิดคีย์บอร์ดพิมพ์คำตอบ
    SELECT_GRACE_MS: 8000,         // ผ่อนผันขณะเปิดเมนูเลือก <select> บน iOS/Android
    RESIZE_DEBOUNCE_MS: 350,       // หน่วงยืนยันขนาดหน้าต่างหลังย่อ (กันแอนิเมชันสั้นๆ)

    // 6) เกณฑ์จับการเปิดแอพอื่นซ้อนทับ / สลับแท็บ / สลับแอพ
    BLUR_CONFIRM_MS: 220,          // เสียโฟกัสนาน >= 220ms ถึงนับ
    FOCUS_POLL_INTERVAL_MS: 250,   // รอบตรวจเช็ก document.hasFocus() และขนาดหน้าจอ
    FOCUS_LOST_CONSEC_TICKS: 2,    // ต้องหลุดโฟกัสติดกัน >= 2 รอบ (~500ms) กรณี polling
    SHRINK_CONSEC_TICKS: 2,        // ต้องย่อเกินลิมิตติดกัน >= 2 รอบ (~500ms) กรณี polling
    TAB_HIDDEN_CONFIRM_MS: 250     // พับหน้าจอ/สลับแท็บนาน >= 250ms ถึงนับ
  };

  // รหัสที่ให้ V5 เป็นผู้ตัดสินเพียงจุดเดียว (กัน listener เก่าใน student.html / patch.py ยิงซ้อนหรือใช้เกณฑ์แคบเกินไป)
  const MANAGED_BY_V5_CODES = new Set([
    'APP_OVERLAY_FOCUS_LOST',
    'WINDOW_FOCUS_LOST',
    'WINDOW_BLUR',
    'POINTER_LEFT_WINDOW',
    'WINDOW_RESIZED',
    'SPLIT_SCREEN',
    'SPLIT_SCREEN_VERTICAL',
    'DOCKED_DEVTOOLS'
  ]);

  let V5_SESSION_KEY = '';
  let V5_SESSION_STARTED_AT = 0;
  let V5_HAD_FOCUS_ONCE = false;

  let V5_MAX_W = 0;
  let V5_MAX_H = 0;
  let V5_LAST_IS_LAND = null;

  let V5_BLUR_STARTED_AT = 0;
  let V5_HIDDEN_STARTED_AT = 0;
  let V5_UNFOCUS_STREAK = 0;
  let V5_SHRINK_STREAK = 0;

  let V5_FS_GRACE_UNTIL = 0;
  let V5_ROT_GRACE_UNTIL = 0;
  let V5_ACK_GRACE_UNTIL = 0;
  let V5_KB_CLOSE_GRACE_UNTIL = 0;
  let V5_LAST_SELECT_MS = 0;

  let V5_BLUR_TIMER = null;
  let V5_HIDDEN_TIMER = null;
  let V5_RESIZE_TIMER = null;

  // ==================== Helper Functions ====================
  function v5IsExamActive() {
    try {
      return typeof isExamActive === 'function' && Boolean(isExamActive()) && typeof EXAM_STATE !== 'undefined' && EXAM_STATE;
    } catch (_) {
      return false;
    }
  }

  function v5IsSubmitting() {
    return Boolean(typeof EXAM_STATE !== 'undefined' && EXAM_STATE && EXAM_STATE.isSubmitting);
  }

  function v5IsMobileOrTouch() {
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

  function v5GetScreenOriented() {
    const s = window.screen || {};
    const sw = Number(s.availWidth || s.width || 0);
    const sh = Number(s.availHeight || s.height || 0);
    const iw = window.innerWidth || 0;
    const ih = window.innerHeight || 0;
    const isLand = iw > ih;
    const osW = (sw && sh) ? (isLand ? Math.max(sw, sh) : Math.min(sw, sh)) : 0;
    const osH = (sw && sh) ? (isLand ? Math.min(sw, sh) : Math.max(sw, sh)) : 0;
    return { sw, sh, iw, ih, isLand, osW, osH };
  }

  function v5GetDeviceMode() {
    if (!v5IsMobileOrTouch()) return 'desktop';
    const s = window.screen || {};
    const minSide = Math.min(Number(s.availWidth || s.width || 0), Number(s.availHeight || s.height || 0));
    if (minSide >= CFG.TABLET_MIN_SIDE_PX) return 'tablet';
    return 'phone';
  }

  function v5HasFocus() {
    try {
      return typeof document.hasFocus === 'function' ? document.hasFocus() : true;
    } catch (_) {
      return true;
    }
  }

  function v5IsPinchZoomed() {
    return Boolean(window.visualViewport && Number(window.visualViewport.scale || 1) > 1.05);
  }

  function v5IsTextInputFocused() {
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

  function v5IsNativeSelectOpen() {
    if (document.hidden) return false;
    const el = document.activeElement;
    const isSel = Boolean(el && el.tagName === 'SELECT');
    const recentSel = V5_LAST_SELECT_MS > 0 && (Date.now() - V5_LAST_SELECT_MS < CFG.SELECT_GRACE_MS);
    return isSel && recentSel;
  }

  function v5RemoveAnyCurtain() {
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

  function v5SyncModalBackdrop() {
    const warnModalEl = document.getElementById('cheatWarningModal');
    if (!warnModalEl || !warnModalEl.classList.contains('show')) {
      document.body.classList.remove('v5-cheat-modal-open');
    }
  }

  function v5ClearTimers() {
    if (V5_BLUR_TIMER) { clearTimeout(V5_BLUR_TIMER); V5_BLUR_TIMER = null; }
    if (V5_HIDDEN_TIMER) { clearTimeout(V5_HIDDEN_TIMER); V5_HIDDEN_TIMER = null; }
    if (V5_RESIZE_TIMER) { clearTimeout(V5_RESIZE_TIMER); V5_RESIZE_TIMER = null; }
  }

  function v5ResetBaseline(iw, ih) {
    const w = iw || window.innerWidth || 0;
    const h = ih || window.innerHeight || 0;
    V5_MAX_W = w;
    V5_MAX_H = h;
    V5_LAST_IS_LAND = w > h;
    if (typeof EXAM_STATE !== 'undefined' && EXAM_STATE) {
      EXAM_STATE.initialWidth = w;
      EXAM_STATE.initialHeight = h;
      EXAM_STATE.maxKnownWidth = w;
      EXAM_STATE.maxKnownHeight = h;
      EXAM_STATE.lastWidth = w;
      EXAM_STATE.lastHeight = h;
      EXAM_STATE.lastIsLandscape = w > h;
    }
  }

  function v5ExpandBaseline(iw, ih) {
    if (iw > V5_MAX_W) V5_MAX_W = iw;
    if (ih > V5_MAX_H) V5_MAX_H = ih;
    if (typeof EXAM_STATE !== 'undefined' && EXAM_STATE) {
      if (iw > (EXAM_STATE.maxKnownWidth || 0)) EXAM_STATE.maxKnownWidth = iw;
      if (ih > (EXAM_STATE.maxKnownHeight || 0)) EXAM_STATE.maxKnownHeight = ih;
    }
  }

  function v5EnsureSession() {
    v5RemoveAnyCurtain();
    v5SyncModalBackdrop();
    if (!v5IsExamActive()) {
      V5_SESSION_KEY = '';
      V5_SESSION_STARTED_AT = 0;
      V5_HAD_FOCUS_ONCE = false;
      V5_MAX_W = 0;
      V5_MAX_H = 0;
      V5_LAST_IS_LAND = null;
      V5_BLUR_STARTED_AT = 0;
      V5_HIDDEN_STARTED_AT = 0;
      V5_UNFOCUS_STREAK = 0;
      V5_SHRINK_STREAK = 0;
      v5ClearTimers();
      document.body.classList.remove('v5-cheat-modal-open');
      return false;
    }
    const sid = (EXAM_STATE.session && EXAM_STATE.session.session_id) ? EXAM_STATE.session.session_id : 'active';
    const launchAt = EXAM_STATE.examLaunchedAtMs || 0;
    const key = sid + '|' + launchAt;
    if (key !== V5_SESSION_KEY) {
      V5_SESSION_KEY = key;
      V5_SESSION_STARTED_AT = Date.now();
      V5_HAD_FOCUS_ONCE = v5HasFocus();
      v5ResetBaseline(window.innerWidth, window.innerHeight);
      V5_BLUR_STARTED_AT = 0;
      V5_HIDDEN_STARTED_AT = 0;
      V5_UNFOCUS_STREAK = 0;
      V5_SHRINK_STREAK = 0;
      v5ClearTimers();
    }
    return true;
  }

  function v5GetGraceReason(now, opts) {
    const o = opts || {};
    const launchBase = Math.max(
      V5_SESSION_STARTED_AT || 0,
      (typeof EXAM_STATE !== 'undefined' && EXAM_STATE && EXAM_STATE.examLaunchedAtMs) ? EXAM_STATE.examLaunchedAtMs : 0
    );
    if (launchBase > 0 && now - launchBase < CFG.LAUNCH_GRACE_MS) return 'launch';
    if (!o.skipFs && now < V5_FS_GRACE_UNTIL) return 'fs';
    if (now < V5_ROT_GRACE_UNTIL) return 'rot';
    if (now < V5_ACK_GRACE_UNTIL) return 'ack';
    return '';
  }

  function v5EmitViolation(code, reasonLabel, isPolling) {
    if (!v5IsExamActive() || v5IsSubmitting()) return;
    v5RemoveAnyCurtain();
    if (typeof window.recordCheatViolation === 'function') {
      window.recordCheatViolation(code, reasonLabel, { isPolling: Boolean(isPolling), __fromV5: true });
    }
  }

  // ==================== คำนวณการย่อหน้าจอเกินลิมิตสูงสุด ====================
  function v5ComputeShrinkViolation() {
    const info = v5GetScreenOriented();
    const { iw, ih, isLand, osW, osH } = info;
    if (!iw || !ih) return { violated: false, code: '', reason: '' };

    // ตรวจจับการหมุนหน้าจอ (แนวตั้ง <-> แนวนอน) อัตโนมัติแล้วรีเซ็ตฐานขนาด
    if (v5IsMobileOrTouch() && V5_LAST_IS_LAND !== null && isLand !== V5_LAST_IS_LAND) {
      if (osW === 0 || Math.abs(iw - osW) <= Math.max(120, Math.round(osW * 0.24))) {
        V5_ROT_GRACE_UNTIL = Date.now() + CFG.ROTATION_GRACE_MS;
        v5ResetBaseline(iw, ih);
        return { violated: false, code: '', reason: '' };
      }
    }

    // ข้ามถ้าผู้ใช้กำลัง Pinch-Zoom ขยายอ่านรูป/สูตร
    if (v5IsPinchZoomed()) {
      return { violated: false, code: '', reason: '' };
    }

    // หากความสูง/กว้างเพิ่มขึ้น (เช่น แถบ Safari หด หรือผู้ใช้ขยายจอกลับ) ให้บันทึกเป็นขนาดเต็มใหม่
    v5ExpandBaseline(iw, ih);

    const mode = v5GetDeviceMode();
    const maxW = V5_MAX_W || iw;
    const maxH = V5_MAX_H || ih;
    const wLostMax = Math.max(0, maxW - iw);
    const hLostMax = Math.max(0, maxH - ih);
    const wLostScr = osW > 0 ? Math.max(0, osW - iw) : 0;
    const hLostScr = osH > 0 ? Math.max(0, osH - ih) : 0;

    // ผ่อนผันการลดความสูงชั่วคราวเมื่อคีย์บอร์ดพิมพ์คำตอบเปิดอยู่ (ยังคงจับความกว้างที่หายไปจาก Split View!)
    const skipHeightCheck = v5IsMobileOrTouch() && (v5IsTextInputFocused() || Date.now() < V5_KB_CLOSE_GRACE_UNTIL);

    let limWMax, limHMax, limWScr, limHScr;
    if (mode === 'tablet') {
      limWMax = Math.max(CFG.TABLET_MAX_W_SHRINK_MIN_PX, Math.round(maxW * CFG.TABLET_MAX_W_SHRINK_PCT));
      limHMax = Math.max(CFG.TABLET_MAX_H_SHRINK_MIN_PX, Math.round(maxH * CFG.TABLET_MAX_H_SHRINK_PCT));
      limWScr = Math.max(CFG.TABLET_SCREEN_W_LIMIT_MIN_PX, Math.round(osW * CFG.TABLET_SCREEN_W_LIMIT_PCT));
      limHScr = Math.max(CFG.TABLET_SCREEN_H_LIMIT_MIN_PX, Math.round(osH * CFG.TABLET_SCREEN_H_LIMIT_PCT));
    } else if (mode === 'phone') {
      limWMax = Math.max(CFG.PHONE_MAX_W_SHRINK_MIN_PX, Math.round(maxW * CFG.PHONE_MAX_W_SHRINK_PCT));
      limHMax = Math.max(CFG.PHONE_MAX_H_SHRINK_MIN_PX, Math.round(maxH * CFG.PHONE_MAX_H_SHRINK_PCT));
      if (isLand) {
        limWScr = Math.max(CFG.PHONE_SCREEN_W_LAND_MIN_PX, Math.round(osW * CFG.PHONE_SCREEN_W_LAND_PCT));
        limHScr = Math.max(CFG.PHONE_SCREEN_H_LAND_MIN_PX, Math.round(osH * CFG.PHONE_SCREEN_H_LAND_PCT));
      } else {
        limWScr = Math.max(CFG.PHONE_SCREEN_W_PORT_MIN_PX, Math.round(osW * CFG.PHONE_SCREEN_W_PORT_PCT));
        limHScr = Math.max(CFG.PHONE_SCREEN_H_PORT_MIN_PX, Math.round(osH * CFG.PHONE_SCREEN_H_PORT_PCT));
      }
    } else {
      limWMax = Math.max(CFG.DESKTOP_MAX_W_SHRINK_MIN_PX, Math.round(maxW * CFG.DESKTOP_MAX_W_SHRINK_PCT));
      limHMax = Math.max(CFG.DESKTOP_MAX_H_SHRINK_MIN_PX, Math.round(maxH * CFG.DESKTOP_MAX_H_SHRINK_PCT));
      limWScr = Math.max(CFG.DESKTOP_SCREEN_W_LIMIT_MIN_PX, Math.round(osW * CFG.DESKTOP_SCREEN_W_LIMIT_PCT));
      limHScr = Math.max(CFG.DESKTOP_SCREEN_H_LIMIT_MIN_PX, Math.round(osH * CFG.DESKTOP_SCREEN_H_LIMIT_PCT));
    }

    const wViol = (wLostMax > limWMax) || (osW > 0 && wLostScr > limWScr);
    const hViol = !skipHeightCheck && ((hLostMax > limHMax) || (osH > 0 && hLostScr > limHScr));

    if (!wViol && !hViol) {
      return { violated: false, code: '', reason: '' };
    }

    if (mode === 'desktop') {
      const refW = wLostMax > limWMax ? maxW : osW;
      const refH = hLostMax > limHMax ? maxH : osH;
      return {
        violated: true,
        code: 'WINDOW_RESIZED',
        reason: `ย่อขนาดหน้าต่างเกินลิมิตที่อนุญาต (${iw}x${ih}px จากขนาดเต็ม ${refW || iw}x${refH || ih}px)`
      };
    }

    if (wViol) {
      const refW = wLostMax > limWMax ? maxW : osW;
      const limW = wLostMax > limWMax ? limWMax : limWScr;
      return {
        violated: true,
        code: 'SPLIT_SCREEN',
        reason: `แบ่งหน้าจอหรือย่อความกว้างเกินลิมิต (${iw}/${refW}px · หายไป ${refW - iw}px เกิน ${limW}px)`
      };
    }

    const refH = hLostMax > limHMax ? maxH : osH;
    const limH = hLostMax > limHMax ? limHMax : limHScr;
    return {
      violated: true,
      code: 'SPLIT_SCREEN_VERTICAL',
      reason: `แบ่งหน้าจอแนวตั้งหรือย่อความสูงเกินลิมิต (เหลือสูง ${ih}/${refH}px · หายไป ${refH - ih}px เกิน ${limH}px)`
    };
  }

  // ==================== ตรวจ Docked DevTools แบบปลอดภัย (เฉพาะคอมพิวเตอร์) ====================
  function v5IsDockedDevToolsOpen() {
    if (!v5IsExamActive() || v5IsMobileOrTouch() || v5IsPinchZoomed()) return false;
    if (!window.outerWidth || !window.outerHeight) return false;
    const wGap = window.outerWidth - window.innerWidth;
    const hGap = window.outerHeight - window.innerHeight;
    return wGap > CFG.DEVTOOLS_WIDTH_GAP_PX || hGap > CFG.DEVTOOLS_HEIGHT_GAP_PX;
  }

  // ==================== ครอบ recordCheatViolation เดิม ====================
  const origRecordCheatViolation = typeof window.recordCheatViolation === 'function'
    ? window.recordCheatViolation
    : null;

  if (origRecordCheatViolation && !origRecordCheatViolation.__v5Wrapped) {
    const wrappedRecord = async function (reasonCode, reasonLabel, opts) {
      const o = opts || {};

      // รหัสการหลุดโฟกัส/ย่อจอ/DevTools ให้ผ่านเฉพาะการตรวจสอบจาก V5 เท่านั้น
      if (MANAGED_BY_V5_CODES.has(reasonCode) && !o.__fromV5) {
        return;
      }

      // ป้องกัน TAB_SWITCH จาก listener เก่าระหว่างช่วงเปิดหน้าสอบนิ่ง
      if (reasonCode === 'TAB_SWITCH' && !o.__fromV5) {
        if (!v5EnsureSession() || v5GetGraceReason(Date.now()) || !document.hidden) {
          return;
        }
      }

      // ป้องกัน EXIT_FULLSCREEN ยิงผิดเฉพาะช่วงเพิ่งเปิดหน้าข้อสอบ 3.5 วิแรก
      if (reasonCode === 'EXIT_FULLSCREEN' && !o.__fromV5) {
        if (!v5EnsureSession() || v5GetGraceReason(Date.now(), { skipFs: true }) === 'launch') {
          return;
        }
      }

      v5RemoveAnyCurtain();
      const res = await origRecordCheatViolation.call(this, reasonCode, reasonLabel, o);
      v5RemoveAnyCurtain();

      try {
        const metaEl = document.getElementById('cheatModalMetaText');
        if (metaEl && metaEl.textContent && !metaEl.textContent.includes('รหัส:')) {
          metaEl.textContent = metaEl.textContent + ' · รหัส: ' + reasonCode + ' (V5)';
        }
      } catch (_) {}

      return res;
    };
    wrappedRecord.__v5Wrapped = true;
    window.recordCheatViolation = wrappedRecord;
  }

  // ==================== ตัวตรวจหลักรอบ Polling ====================
  function v5RunTick(isPolling) {
    if (!v5EnsureSession() || v5IsSubmitting()) return;

    const now = Date.now();
    const hasFocus = v5HasFocus();
    const info = v5GetScreenOriented();

    if (hasFocus && !document.hidden) {
      V5_HAD_FOCUS_ONCE = true;
      V5_UNFOCUS_STREAK = 0;
    }

    // ช่วงเปิดหน้าข้อสอบนิ่ง 3.5 วินาที ให้ปรับฐานขนาดเต็มตามหน้าจอจริงก่อนเริ่มบังคับ
    if (v5GetGraceReason(now)) {
      V5_UNFOCUS_STREAK = 0;
      V5_SHRINK_STREAK = 0;
      if (hasFocus && !document.hidden && !v5IsPinchZoomed()) {
        if (v5IsMobileOrTouch() && V5_LAST_IS_LAND !== null && info.isLand !== V5_LAST_IS_LAND) {
          v5ResetBaseline(info.iw, info.ih);
        } else {
          v5ExpandBaseline(info.iw, info.ih);
        }
      }
      return;
    }

    if (document.hidden) {
      return; // จัดการผ่าน visibilitychange แล้ว
    }

    // 1) ตรวจการเปิดหน้าจอแอพอื่นซ้อนทับ / แตะออกนอกหน้าข้อสอบ
    if (V5_HAD_FOCUS_ONCE && !hasFocus && !v5IsNativeSelectOpen()) {
      V5_UNFOCUS_STREAK += 1;
      if (!isPolling || V5_UNFOCUS_STREAK >= CFG.FOCUS_LOST_CONSEC_TICKS) {
        const msg = v5IsMobileOrTouch()
          ? 'ตรวจพบการเปิดแอพซ้อนทับหรือแตะออกนอกหน้าจอข้อสอบ'
          : 'ตรวจพบการเปิดหน้าต่างโปรแกรมอื่นซ้อนทับหรือคลิกนอกหน้าข้อสอบ';
        const code = v5IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_FOCUS_LOST';
        v5EmitViolation(code, msg, isPolling);
      }
      return;
    }

    // 2) ตรวจการย่อหน้าจอ / แบ่งจอเกินลิมิตสูงสุด
    const shrink = v5ComputeShrinkViolation();
    if (shrink.violated) {
      V5_SHRINK_STREAK += 1;
      if (!isPolling || V5_SHRINK_STREAK >= CFG.SHRINK_CONSEC_TICKS) {
        v5EmitViolation(shrink.code, shrink.reason, isPolling);
      }
      return;
    } else {
      V5_SHRINK_STREAK = 0;
    }

    // 3) ตรวจการเปิด Docked DevTools บนคอมพิวเตอร์
    if (v5IsDockedDevToolsOpen()) {
      v5EmitViolation(
        'DOCKED_DEVTOOLS',
        'ตรวจพบการเปิดเครื่องมือผู้พัฒนา (Docked DevTools) หรือแถบข้างขนาดใหญ่ผิดปกติ',
        isPolling
      );
      return;
    }

    // 4) คงการตรวจจับการต่อหลายหน้าจอบนคอมพิวเตอร์เดิม
    if (
      !v5IsMobileOrTouch() &&
      window.screen &&
      window.screen.isExtended === true &&
      typeof EXAM_STATE !== 'undefined' &&
      EXAM_STATE &&
      !EXAM_STATE.reportedMultiScreen
    ) {
      EXAM_STATE.reportedMultiScreen = true;
      v5EmitViolation('MULTI_MONITOR', 'ตรวจพบการเชื่อมต่อหน้าจอแสดงผลมากกว่า 1 จอระหว่างสอบ', true);
    }
  }

  // ==================== Override ฟังก์ชันเดิมของระบบ ====================
  window.computeViewportAnomaly = function () { return v5ComputeShrinkViolation(); };
  window.checkStrictViewportAnomaly = function (isPolling) {
    if (!v5EnsureSession() || v5IsSubmitting() || v5GetGraceReason(Date.now()) || document.hidden) return;
    const shrink = v5ComputeShrinkViolation();
    if (shrink.violated) {
      v5EmitViolation(shrink.code, shrink.reason, Boolean(isPolling));
    }
  };
  window.isDockedDevToolsOpen = v5IsDockedDevToolsOpen;
  window.checkDockedDevToolsOrSidebar = function (isPolling) {
    if (!v5EnsureSession() || v5IsSubmitting() || v5GetGraceReason(Date.now()) || document.hidden) return false;
    if (v5IsDockedDevToolsOpen()) {
      v5EmitViolation(
        'DOCKED_DEVTOOLS',
        'ตรวจพบการเปิดเครื่องมือผู้พัฒนา (Docked DevTools) หรือแถบข้างขนาดใหญ่ผิดปกติ',
        Boolean(isPolling)
      );
      return true;
    }
    return false;
  };
  window.updateViewportBaseline = function () {
    v5ResetBaseline(window.innerWidth, window.innerHeight);
  };
  window.runStrictProctorTick = function () { return v5RunTick(true); };
  window.showFocusLossCurtain = function () { v5RemoveAnyCurtain(); };
  window.hideFocusLossCurtain = function () { v5RemoveAnyCurtain(); };
  window.acknowledgeFocusLossCurtain = function () { v5RemoveAnyCurtain(); };

  const prevAckCheat = typeof window.acknowledgeCheatWarning === 'function' ? window.acknowledgeCheatWarning : null;
  window.acknowledgeCheatWarning = function () {
    V5_ACK_GRACE_UNTIL = Date.now() + CFG.ACK_GRACE_MS;
    V5_BLUR_STARTED_AT = 0;
    V5_UNFOCUS_STREAK = 0;
    V5_SHRINK_STREAK = 0;
    v5ClearTimers();
    v5RemoveAnyCurtain();
    if (prevAckCheat) return prevAckCheat.apply(this, arguments);
  };

  // ==================== ลดความมืดของฉากหลังเฉพาะกล่องแจ้งเตือนทุจริต ====================
  function v5BindModalEvents() {
    const warnModalEl = document.getElementById('cheatWarningModal');
    if (!warnModalEl || warnModalEl.__v5Bound) return;
    warnModalEl.__v5Bound = true;
    warnModalEl.addEventListener('show.bs.modal', function () {
      document.body.classList.add('v5-cheat-modal-open');
    });
    warnModalEl.addEventListener('hidden.bs.modal', function () {
      document.body.classList.remove('v5-cheat-modal-open');
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', v5BindModalEvents);
  } else {
    v5BindModalEvents();
  }

  // ==================== Event Listeners ====================
  ['pointerdown', 'touchstart', 'click', 'keydown'].forEach(function (evtName) {
    document.addEventListener(evtName, function (e) {
      if (v5IsExamActive() && v5HasFocus() && !document.hidden) {
        V5_HAD_FOCUS_ONCE = true;
      }
      if ((evtName === 'pointerdown' || evtName === 'touchstart') && e.target && typeof e.target.closest === 'function' && e.target.closest('select')) {
        V5_LAST_SELECT_MS = Date.now();
      }
    }, { capture: true, passive: true });
  });

  document.addEventListener('focusin', function (e) {
    if (v5IsExamActive() && v5HasFocus() && !document.hidden) {
      V5_HAD_FOCUS_ONCE = true;
    }
    if (e.target && e.target.tagName === 'SELECT') {
      V5_LAST_SELECT_MS = Date.now();
    }
  }, true);

  document.addEventListener('focusout', function (e) {
    if (!v5IsMobileOrTouch() || !e.target) return;
    const tag = (e.target.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target.isContentEditable) {
      V5_KB_CLOSE_GRACE_UNTIL = Date.now() + CFG.KEYBOARD_CLOSE_GRACE_MS;
    }
  }, true);

  // ผ่อนผันช่วงเปลี่ยนโหมด Fullscreen (กันขนาดจอขยับแวบเดียว)
  const onFsChange = function () {
    V5_FS_GRACE_UNTIL = Date.now() + CFG.FS_TRANSITION_GRACE_MS;
    V5_BLUR_STARTED_AT = 0;
    V5_UNFOCUS_STREAK = 0;
    V5_SHRINK_STREAK = 0;
    if (V5_RESIZE_TIMER) { clearTimeout(V5_RESIZE_TIMER); V5_RESIZE_TIMER = null; }
    v5RemoveAnyCurtain();
  };
  document.addEventListener('fullscreenchange', onFsChange, true);
  document.addEventListener('webkitfullscreenchange', onFsChange, true);

  // ผ่อนผันการหมุนหน้าจอและรีเซ็ตฐานขนาด
  const onRotate = function () {
    V5_ROT_GRACE_UNTIL = Date.now() + CFG.ROTATION_GRACE_MS;
    V5_BLUR_STARTED_AT = 0;
    V5_UNFOCUS_STREAK = 0;
    V5_SHRINK_STREAK = 0;
    v5ClearTimers();
    setTimeout(function () {
      if (v5IsExamActive()) v5ResetBaseline(window.innerWidth, window.innerHeight);
    }, 500);
  };
  window.addEventListener('orientationchange', onRotate, true);
  if (window.screen && window.screen.orientation && window.screen.orientation.addEventListener) {
    window.screen.orientation.addEventListener('change', onRotate, true);
  }

  // จับการย่อหน้าจอ / แบ่งหน้าจอทันทีหลังดีบาวน์ 350ms
  window.addEventListener('resize', function () {
    if (!v5EnsureSession() || v5IsSubmitting()) return;
    const now = Date.now();
    if (v5GetGraceReason(now)) {
      const info = v5GetScreenOriented();
      if (v5IsMobileOrTouch() && V5_LAST_IS_LAND !== null && info.isLand !== V5_LAST_IS_LAND) {
        v5ResetBaseline(info.iw, info.ih);
      } else if (!v5IsPinchZoomed()) {
        v5ExpandBaseline(info.iw, info.ih);
      }
      return;
    }
    if (V5_RESIZE_TIMER) clearTimeout(V5_RESIZE_TIMER);
    V5_RESIZE_TIMER = setTimeout(function () {
      V5_RESIZE_TIMER = null;
      if (!v5IsExamActive() || v5IsSubmitting() || v5GetGraceReason(Date.now()) || document.hidden) return;
      const shrink = v5ComputeShrinkViolation();
      if (shrink.violated) {
        v5EmitViolation(shrink.code, shrink.reason, false);
      }
    }, CFG.RESIZE_DEBOUNCE_MS);
  }, true);

  // จับ blur (เปิดแอพซ้อนทับ, Control Center, Notification Center, Slide Over, Pop-up View, คลิกนอกหน้าต่าง)
  window.addEventListener('blur', function () {
    if (!v5EnsureSession() || v5IsSubmitting() || document.hidden) return;
    const now = Date.now();
    if (!V5_HAD_FOCUS_ONCE || v5GetGraceReason(now) || v5IsNativeSelectOpen()) return;

    V5_BLUR_STARTED_AT = now;
    if (V5_BLUR_TIMER) clearTimeout(V5_BLUR_TIMER);
    V5_BLUR_TIMER = setTimeout(function () {
      V5_BLUR_TIMER = null;
      if (!v5IsExamActive() || v5IsSubmitting() || document.hidden || v5HasFocus()) return;
      if (v5GetGraceReason(Date.now()) || v5IsNativeSelectOpen()) return;
      const msg = v5IsMobileOrTouch()
        ? 'ตรวจพบการเปิดแอพซ้อนทับหรือแถบระบบทับหน้าข้อสอบ'
        : 'ตรวจพบการเปิดหน้าต่างอื่นซ้อนทับหรือสลับโฟกัสออกจากข้อสอบ';
      const code = v5IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_BLUR';
      v5EmitViolation(code, msg, false);
    }, CFG.BLUR_CONFIRM_MS);
  }, true);

  // จับกรณีแตะแอพซ้อนทับแวบเดียว (>= 220ms) แล้วรีบแตะกลับเข้าข้อสอบ
  window.addEventListener('focus', function () {
    if (!v5EnsureSession() || v5IsSubmitting()) return;
    const blurAt = V5_BLUR_STARTED_AT;
    V5_BLUR_STARTED_AT = 0;
    V5_UNFOCUS_STREAK = 0;
    V5_HAD_FOCUS_ONCE = true;
    if (V5_BLUR_TIMER) { clearTimeout(V5_BLUR_TIMER); V5_BLUR_TIMER = null; }

    if (v5GetGraceReason(Date.now()) || v5IsNativeSelectOpen()) return;
    if (blurAt > 0 && !document.hidden) {
      const dur = Date.now() - blurAt;
      if (dur >= CFG.BLUR_CONFIRM_MS) {
        const msg = 'ตรวจพบการเปิดแอพซ้อนทับหรือสลับออกจากข้อสอบ (' + (Math.round(dur / 100) / 10) + ' วินาที)';
        const code = v5IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_BLUR';
        v5EmitViolation(code, msg, false);
      }
    }
  }, true);

  // จับการพับหน้าจอ / สลับแท็บ / สลับไปแอพอื่น
  document.addEventListener('visibilitychange', function () {
    if (!v5EnsureSession() || v5IsSubmitting()) return;
    if (document.hidden) {
      if (v5GetGraceReason(Date.now())) return;
      V5_HIDDEN_STARTED_AT = Date.now();
      if (V5_HIDDEN_TIMER) clearTimeout(V5_HIDDEN_TIMER);
      V5_HIDDEN_TIMER = setTimeout(function () {
        V5_HIDDEN_TIMER = null;
        if (!v5IsExamActive() || v5IsSubmitting() || !document.hidden) return;
        if (v5GetGraceReason(Date.now())) return;
        v5EmitViolation('TAB_SWITCH', 'สลับแท็บเบราว์เซอร์ พับหน้าจอ หรือสลับไปใช้งานแอปพลิเคชันอื่น', false);
      }, CFG.TAB_HIDDEN_CONFIRM_MS);
    } else {
      const hiddenAt = V5_HIDDEN_STARTED_AT;
      V5_HIDDEN_STARTED_AT = 0;
      if (V5_HIDDEN_TIMER) { clearTimeout(V5_HIDDEN_TIMER); V5_HIDDEN_TIMER = null; }
      if (hiddenAt > 0 && !v5GetGraceReason(Date.now()) && (Date.now() - hiddenAt >= CFG.TAB_HIDDEN_CONFIRM_MS)) {
        v5EmitViolation('TAB_SWITCH', 'สลับแท็บเบราว์เซอร์ พับหน้าจอ หรือสลับไปใช้งานแอปพลิเคชันอื่น', false);
      }
    }
  }, true);

  // ล้างม่านเก่าที่อาจค้างและเริ่มตรวจจับตามรอบ
  v5RemoveAnyCurtain();
  setInterval(function () {
    v5RunTick(true);
  }, CFG.FOCUS_POLL_INTERVAL_MS);

  try { console.info('[Proctor V5] Shrink limit + app-overlay/tab detection active (no curtains).'); } catch (_) {}
})();
</script>"""


def main():
    if not SRC_FILE.exists():
        raise FileNotFoundError(f"ไม่พบไฟล์ต้นฉบับ: {SRC_FILE}")

    content = SRC_FILE.read_text(encoding="utf-8-sig")

    # 1) ลบสคริปต์ V3 / V3.1 / V4 เดิมออกทั้งหมดเพื่อไม่ให้ตีกัน
    for old_id in OLD_SCRIPT_IDS:
        pat = re.compile(
            rf'\n?<script\s+id="{re.escape(old_id)}"\s*>[\s\S]*?</script>\n?',
            re.IGNORECASE,
        )
        if pat.search(content):
            content = pat.sub("\n", content)
            print(f"[CLEAN] ลบบล็อก {old_id} เดิมออกแล้ว")

    # 2) อัปเดตหรือแทรก CSS ปิดม่านดำบังโจทย์ก่อน </head>
    for sid in OLD_STYLE_IDS:
        s_pat = re.compile(
            rf'\n?<style\s+id="{re.escape(sid)}"\s*>[\s\S]*?</style>\n?',
            re.IGNORECASE,
        )
        if s_pat.search(content):
            content = s_pat.sub("\n", content)

    head_matches = list(re.finditer(r"</head>", content, re.IGNORECASE))
    if not head_matches:
        raise RuntimeError(f"ไม่พบแท็ก </head> ในไฟล์ {SRC_FILE}")
    h_pos = head_matches[-1].start()
    content = content[:h_pos] + "\n" + NO_CURTAIN_CSS + "\n" + content[h_pos:]
    print(f"[OK] แทรก {NEW_STYLE_ID} เพื่อปิดม่านดำบังโจทย์ทั้งหมดแล้ว")

    # 3) อัปเดตหรือแทรกสคริปต์ V5 ก่อน </body>
    new_pat = re.compile(
        rf'<script\s+id="{re.escape(NEW_SCRIPT_ID)}"\s*>[\s\S]*?</script>',
        re.IGNORECASE,
    )
    if new_pat.search(content):
        content = new_pat.sub(lambda _: PROCTOR_V5_SCRIPT, content, count=1)
        print(f"[OK] อัปเดตบล็อก {NEW_SCRIPT_ID} เป็นเวอร์ชันล่าสุดแล้ว")
    else:
        body_matches = list(re.finditer(r"</body>", content, re.IGNORECASE))
        if not body_matches:
            raise RuntimeError(f"ไม่พบแท็ก </body> ในไฟล์ {SRC_FILE}")
        b_pos = body_matches[-1].start()
        content = content[:b_pos] + "\n" + PROCTOR_V5_SCRIPT + "\n" + content[b_pos:]
        print(f"[OK] แทรกบล็อก {NEW_SCRIPT_ID} ก่อน </body> เรียบร้อย")

    assert content.count(f'id="{NEW_SCRIPT_ID}"') == 1, "พบ id สคริปต์ V5 ซ้ำผิดปกติ"
    assert content.count(f'id="{NEW_STYLE_ID}"') == 1, "พบ id สไตล์ V5 ซ้ำผิดปกติ"

    OUT_FILE.write_text(content, encoding="utf-8")
    print(f"สำเร็จ! สร้างไฟล์ใหม่: {OUT_FILE} (จาก {SRC_FILE})")


if __name__ == "__main__":
    main()