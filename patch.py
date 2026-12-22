import re
import sys
from pathlib import Path

SRC_FILE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("student.html")
OUT_FILE = Path("student_proctor_v6.html")

OLD_SCRIPT_IDS = ["mobileOverlayProctorV3", "overlayOnlyProctorV4", "proctorV5"]
OLD_STYLE_IDS = ["noCurtainStyleV5", "noCurtainStyleV6"]
NEW_SCRIPT_ID = "proctorV6"
NEW_STYLE_ID = "noCurtainStyleV6"

NO_CURTAIN_CSS = r"""<style id="noCurtainStyleV6">
  /* เอาม่านดำบังโจทย์ออกทั้งหมด */
  #fullscreenCurtain,
  #focusLossCurtain,
  .fullscreen-curtain {
    display: none !important;
    visibility: hidden !important;
    opacity: 0 !important;
    pointer-events: none !important;
  }
  /* เมื่อกล่องแจ้งเตือนทุจริตเปิดอยู่ ให้ฉากหลังโปร่งบางมากเพื่อมองเห็นโจทย์ชัดเจน */
  body.v6-cheat-modal-open .modal-backdrop {
    opacity: 0.14 !important;
  }
  /* แถบแจ้งเตือนสำรองด้านบน กรณี Bootstrap modal กำลัง transition */
  #v6FallbackToast {
    position: fixed;
    top: 12px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2085;
    background: #dc2626;
    color: #fff;
    padding: 8px 16px;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 700;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
    display: none;
    max-width: 92vw;
    text-align: center;
  }
  /* กล่องตรวจสอบสด (เปิดเฉพาะเมื่อเติม ?proctor_debug=1 ท้าย URL) */
  #v6DebugHud {
    position: fixed;
    bottom: 10px;
    left: 10px;
    z-index: 2090;
    background: rgba(15, 23, 42, 0.90);
    color: #e2e8f0;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px;
    line-height: 1.45;
    padding: 8px 10px;
    border-radius: 8px;
    max-width: 92vw;
    display: none;
    white-space: pre-wrap;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
    pointer-events: none;
  }
</style>"""

PROCTOR_V6_SCRIPT = r"""<script id="proctorV6">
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

    TABLET_MAX_W_SHRINK_PX: 24,
    TABLET_MAX_H_SHRINK_PX: 105,    // เผื่อแถบ Safari หด/ขยายตอนเลื่อนอ่านโจทย์
    TABLET_SCREEN_W_LIMIT_PX: 36,
    TABLET_SCREEN_H_LIMIT_PX: 230,  // เผื่อแถบสถานะ + Tab + Favorites bar บน iPad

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

  let V6_BLUR_STARTED_AT = 0;
  let V6_HIDDEN_STARTED_AT = 0;
  let V6_UNFOCUS_STREAK = 0;
  let V6_SHRINK_STREAK = 0;

  let V6_FS_RESIZE_GRACE_UNTIL = 0;
  let V6_ACK_RESIZE_GRACE_UNTIL = 0;
  let V6_ROT_GRACE_UNTIL = 0;
  let V6_KB_CLOSE_GRACE_UNTIL = 0;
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

  function v6GetScreenOriented() {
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
      try { console.info('[Proctor V6]', V6_LAST_EVENT_TEXT); } catch (_) {}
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
    V6_MAX_W = w;
    V6_MAX_H = h;
    V6_LAST_IS_LAND = w > h;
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
      V6_BLUR_STARTED_AT = 0;
      V6_HIDDEN_STARTED_AT = 0;
      V6_UNFOCUS_STREAK = 0;
      V6_SHRINK_STREAK = 0;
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

    if (v6IsMobileOrTouch() && V6_LAST_IS_LAND !== null && isLand !== V6_LAST_IS_LAND) {
      if (osW === 0 || Math.abs(iw - osW) <= Math.max(120, Math.round(osW * 0.24))) {
        V6_ROT_GRACE_UNTIL = Date.now() + CFG.ROTATION_GRACE_MS;
        v6ResetBaseline(iw, ih);
        return { violated: false, code: '', reason: '' };
      }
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
            metaEl.textContent = metaEl.textContent + ' · รหัส: ' + reasonCode + ' (V6)';
          }
        } catch (_) {}

        // ยืนยันให้กล่องเตือนแสดงจริง (กันกรณี Bootstrap modal เพิ่งปิดและเมินคำสั่ง .show())
        const maxStrikes = typeof MAX_CHEAT_STRIKES !== 'undefined' ? MAX_CHEAT_STRIKES : 5;
        const warnModalEl = document.getElementById('cheatWarningModal');
        if (warnModalEl && afterCount < maxStrikes && !warnModalEl.classList.contains('show')) {
          setTimeout(function () {
            if (!v6IsExamActive() || v6IsSubmitting()) return;
            if ((EXAM_STATE.cheatLogs || []).length >= maxStrikes) return;
            try {
              bootstrap.Modal.getOrCreateInstance(warnModalEl).show();
            } catch (_) {}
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
      `[PROCTOR V6 DEBUG] active=${v6IsExamActive()} mode=${mode} strikes=${strikes}\n` +
      `inner=${info.iw}x${info.ih} max=${maxW}x${maxH} avail=${info.osW}x${info.osH}\n` +
      `lostMax=${wLostMax}/${lim.wMax}w ${hLostMax}/${lim.hMax}h | lostScr=${wLostScr}/${lim.wScr}w ${hLostScr}/${lim.hScr}h\n` +
      `hasFocus=${v6HasFocus()} hidden=${document.hidden} vis=${document.visibilityState} el=${activeTag}\n` +
      `grace(focus/resize)=${v6GetFocusGrace(now) || '-'}/${v6GetResizeGrace(now) || '-'}\n` +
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
      if (v6IsMobileOrTouch() && V6_LAST_IS_LAND !== null && info.isLand !== V6_LAST_IS_LAND) {
        v6ResetBaseline(info.iw, info.ih);
      } else if (focusGrace === 'launch') {
        v6ExpandBaseline(info.iw, info.ih);
      }
    }

    if (document.hidden) return;

    // 1) ตรวจการเปิดแอพซ้อนทับ / เสียโฟกัส (ไม่ถูกหยุดโดย Fullscreen grace!)
    if (!focusGrace && V6_HAD_FOCUS_ONCE && !hasFocus && !v6IsNativeSelectOpen()) {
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
    const warnModalEl = document.getElementById('cheatWarningModal');
    if (!warnModalEl || warnModalEl.__v6Bound) return;
    warnModalEl.__v6Bound = true;
    warnModalEl.addEventListener('show.bs.modal', function () {
      document.body.classList.add('v6-cheat-modal-open');
    });
    warnModalEl.addEventListener('hidden.bs.modal', function () {
      document.body.classList.remove('v6-cheat-modal-open');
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

  // Fullscreen change พักเฉพาะการเช็กขนาดจอ ห้ามหยุดจับ blur!
  const onFsChange = function () {
    V6_FS_RESIZE_GRACE_UNTIL = Date.now() + CFG.FS_RESIZE_GRACE_MS;
    V6_SHRINK_STREAK = 0;
    if (V6_RESIZE_TIMER) { clearTimeout(V6_RESIZE_TIMER); V6_RESIZE_TIMER = null; }
    v6RemoveAnyCurtain();
    v6LogEvent('fullscreenchange');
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
      if (v6IsMobileOrTouch() && V6_LAST_IS_LAND !== null && info.isLand !== V6_LAST_IS_LAND) {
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

  // จับ blur ทันที (100ms) และไม่ถูกบล็อกโดย Fullscreen grace
  window.addEventListener('blur', function () {
    if (!v6EnsureSession() || v6IsSubmitting()) return;
    v6LogEvent('event: blur (hasFocus=' + v6HasFocus() + ', hidden=' + document.hidden + ')');
    if (document.hidden) return;
    const now = Date.now();
    if (!V6_HAD_FOCUS_ONCE || v6GetFocusGrace(now) || v6IsNativeSelectOpen()) return;

    V6_BLUR_STARTED_AT = now;
    if (V6_BLUR_TIMER) clearTimeout(V6_BLUR_TIMER);
    V6_BLUR_TIMER = setTimeout(function () {
      V6_BLUR_TIMER = null;
      if (!v6IsExamActive() || v6IsSubmitting() || document.hidden || v6HasFocus()) return;
      if (v6GetFocusGrace(Date.now()) || v6IsNativeSelectOpen()) return;
      const msg = v6IsMobileOrTouch()
        ? 'ตรวจพบการเปิดแอพซ้อนทับหรือแถบระบบทับหน้าข้อสอบ'
        : 'ตรวจพบการเปิดหน้าต่างอื่นซ้อนทับหรือสลับโฟกัสออกจากข้อสอบ';
      const code = v6IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_BLUR';
      v6EmitViolation(code, msg, false);
    }, CFG.BLUR_CONFIRM_MS);
  }, true);

  // จับกรณีแตะแอพซ้อนทับแวบเดียว (>= 100ms) แล้วรีบกลับ
  window.addEventListener('focus', function () {
    if (!v6EnsureSession() || v6IsSubmitting()) return;
    const blurAt = V6_BLUR_STARTED_AT;
    V6_BLUR_STARTED_AT = 0;
    V6_UNFOCUS_STREAK = 0;
    V6_HAD_FOCUS_ONCE = true;
    if (V6_BLUR_TIMER) { clearTimeout(V6_BLUR_TIMER); V6_BLUR_TIMER = null; }
    v6LogEvent('event: focus');

    if (v6GetFocusGrace(Date.now()) || v6IsNativeSelectOpen()) return;
    if (blurAt > 0 && !document.hidden) {
      const dur = Date.now() - blurAt;
      if (dur >= CFG.BLUR_CONFIRM_MS) {
        const msg = 'ตรวจพบการเปิดแอพซ้อนทับหรือสลับออกจากข้อสอบ (' + (Math.round(dur / 100) / 10) + ' วินาที)';
        const code = v6IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_BLUR';
        v6EmitViolation(code, msg, false);
      }
    }
  }, true);

  // จับ mouseleave บนคอมพิวเตอร์เมื่อหลุดโฟกัส
  document.documentElement.addEventListener('mouseleave', function () {
    if (!v6EnsureSession() || v6IsSubmitting() || v6IsMobileOrTouch()) return;
    if (V6_LEAVE_TIMER) clearTimeout(V6_LEAVE_TIMER);
    V6_LEAVE_TIMER = setTimeout(function () {
      V6_LEAVE_TIMER = null;
      if (!v6IsExamActive() || v6IsSubmitting() || document.hidden) return;
      if (v6GetFocusGrace(Date.now())) return;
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
  setInterval(function () { v6RunTick(true); }, CFG.FOCUS_POLL_INTERVAL_MS);

  try { console.info('[Proctor V6] Strict shrink + fast overlay/focus detection active (no curtains).'); } catch (_) {}
})();
</script>"""


def main():
    if not SRC_FILE.exists():
        raise FileNotFoundError(f"ไม่พบไฟล์ต้นฉบับ: {SRC_FILE}")

    content = SRC_FILE.read_text(encoding="utf-8-sig")

    for old_id in OLD_SCRIPT_IDS:
        pat = re.compile(
            rf'\n?<script\s+id="{re.escape(old_id)}"\s*>[\s\S]*?</script>\n?',
            re.IGNORECASE,
        )
        if pat.search(content):
            content = pat.sub("\n", content)
            print(f"[CLEAN] ลบบล็อก {old_id} เดิมออกแล้ว")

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

    new_pat = re.compile(
        rf'<script\s+id="{re.escape(NEW_SCRIPT_ID)}"\s*>[\s\S]*?</script>',
        re.IGNORECASE,
    )
    if new_pat.search(content):
        content = new_pat.sub(lambda _: PROCTOR_V6_SCRIPT, content, count=1)
        print(f"[OK] อัปเดตบล็อก {NEW_SCRIPT_ID} เรียบร้อย")
    else:
        body_matches = list(re.finditer(r"</body>", content, re.IGNORECASE))
        if not body_matches:
            raise RuntimeError(f"ไม่พบแท็ก </body> ในไฟล์ {SRC_FILE}")
        b_pos = body_matches[-1].start()
        content = content[:b_pos] + "\n" + PROCTOR_V6_SCRIPT + "\n" + content[b_pos:]
        print(f"[OK] แทรกบล็อก {NEW_SCRIPT_ID} ก่อน </body> เรียบร้อย")

    assert content.count(f'id="{NEW_SCRIPT_ID}"') == 1, "พบ id สคริปต์ V6 ซ้ำผิดปกติ"
    assert content.count(f'id="{NEW_STYLE_ID}"') == 1, "พบ id สไตล์ V6 ซ้ำผิดปกติ"

    OUT_FILE.write_text(content, encoding="utf-8")
    print(f"สำเร็จ! สร้างไฟล์ใหม่: {OUT_FILE} (จาก {SRC_FILE})")


if __name__ == "__main__":
    main()