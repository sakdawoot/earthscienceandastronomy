import re
import sys
from pathlib import Path

SRC_FILE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("student.html")
OUT_FILE = Path("student_mobile_v3.html")

SCRIPT_TAG_ID = "mobileOverlayProctorV3"

MOBILE_V3_SCRIPT = r'''<script id="mobileOverlayProctorV3">
(function () {
  if (window.__MOBILE_OVERLAY_PROCTOR_V31_ACTIVE__) return;
  window.__MOBILE_OVERLAY_PROCTOR_V31_ACTIVE__ = true;

  // ปรับค่าเกณฑ์ได้ที่จุดเดียว (V3.1 — แก้ false positive ตอนเริ่มสอบ)
  const CFG = {
    TABLET_MIN_SIDE_PX: 600,

    // เกณฑ์เทียบ "การหดลงจากฐานจริงหลังหน้าสอบนิ่ง" (จับการย่อจอเล็กน้อยหลังเริ่มสอบ)
    TABLET_WIDTH_LOST_PX: 14,
    TABLET_HEIGHT_LOST_PX: 95,
    TABLET_HEIGHT_SCROLL_PX: 145,

    PHONE_WIDTH_LOST_PX: 14,
    PHONE_HEIGHT_LOST_PX: 120,
    PHONE_HEIGHT_SCROLL_PX: 175,

    DESKTOP_WIDTH_LOST_PX: 18,
    DESKTOP_HEIGHT_LOST_PX: 80,

    // เกณฑ์เทียบ "หน้าจอเต็ม" เฉพาะกรณีแอบเปิดแบ่งหน้าจอ/หน้าต่างลอยค้างไว้ก่อนกดเริ่มสอบ
    // (เว้นระยะเผื่อแถบ URL/Tab/Bookmarks/Dynamic Island/Zoom 110%/LINE in-app browser/Dock/Notch)
    TABLET_SCREEN_W_MIN_PX: 70,
    TABLET_SCREEN_W_PCT: 0.12,
    TABLET_SCREEN_H_MIN_PX: 255,
    TABLET_SCREEN_H_MAX_PX: 310,
    TABLET_SCREEN_H_PCT: 0.30,

    PHONE_SCREEN_W_PORT_MIN_PX: 45,
    PHONE_SCREEN_W_PORT_PCT: 0.12,
    PHONE_SCREEN_W_LAND_MIN_PX: 150,
    PHONE_SCREEN_W_LAND_PCT: 0.22,
    PHONE_SCREEN_H_PORT_MIN_PX: 260,
    PHONE_SCREEN_H_PORT_PCT: 0.34,
    PHONE_SCREEN_H_LAND_MIN_PX: 165,
    PHONE_SCREEN_H_LAND_PCT: 0.42,

    DESKTOP_SCREEN_W_MIN_PX: 120,
    DESKTOP_SCREEN_W_PCT: 0.15,
    DESKTOP_SCREEN_H_MIN_PX: 140,
    DESKTOP_SCREEN_H_PCT: 0.20,

    // outerWidth/outerHeight (ใช้ outerHeight เฉพาะเมื่อ innerHeight หดตามจริง กัน quirk ของ Safari)
    OUTER_WIDTH_LOST_PX: 14,
    OUTER_HEIGHT_CONFIRM_PX: 90,
    OUTER_HEIGHT_MIN_INNER_DROP_PX: 50,

    // ตำแหน่งหน้าต่าง (จับเฉพาะเมื่อขยับพร้อมย่อจอ หรือลากหลุดไกลบนเดสก์ท็อป)
    SCREEN_POS_SHIFT_WITH_SHRINK_PX: 40,
    SCREEN_POS_SHIFT_DESKTOP_ONLY_PX: 140,

    // กฎตรวจจับร่วม: ย่อจอเล็กน้อยพร้อมเสียโฟกัส/ปัดเรียกแอพ
    COMBO_BLUR_WINDOW_MS: 2000,
    COMBO_WIDTH_LOST_PX: 8,
    COMBO_HEIGHT_LOST_PX: 36,

    // visualViewport หดลงจากฐานจริงของ vvH (ไม่ใช่เทียบ raw innerHeight - vvH)
    VV_DROP_TABLET_PX: 95,
    VV_DROP_PHONE_PX: 120,

    // จังหวะเวลา
    SCROLL_URLBAR_WINDOW_MS: 1000,
    ROTATION_GRACE_MS: 2000,
    FS_TRANSITION_GRACE_MS: 1300,
    LAUNCH_GRACE_MS: 3200,
    ACK_GRACE_MS: 800,
    BLUR_MIN_PEEK_MS: 140,
    BLUR_CONFIRM_DELAY_MS: 65,
    POLL_INTERVAL_MS: 200,
    FREEZE_SUSPEND_MS: 3500
  };

  let V3_SESSION_KEY = '';
  let V3_SESSION_STARTED_AT = 0;
  let V3_SETTLED = false;

  let V3_OVERLAY_LOCK = false;
  let V3_OVERLAY_LOCK_REASON = '';

  let V3_MAX_W = 0;
  let V3_MAX_H = 0;
  let V3_MAX_VV_H = 0;
  let V3_MAX_OUTER_W = 0;
  let V3_MAX_OUTER_H = 0;
  let V3_BASE_SCREEN_X = null;
  let V3_BASE_SCREEN_Y = null;

  let V3_LAST_ANGLE = null;
  let V3_LAST_IS_LAND = null;
  let V3_ROTATION_GRACE_UNTIL = 0;
  let V3_FS_GRACE_UNTIL = 0;
  let V3_LAST_ACK_GRACE_MS = 0;

  let V3_LAST_SCROLL_Y = 0;
  let V3_LAST_SCROLL_Y_CHANGE_MS = 0;

  let V3_LAST_SELECT_MS = 0;
  let V3_LAST_BLUR_MS = 0;
  let V3_BLUR_STARTED_AT = 0;
  let V3_LAST_CANCEL_MS = 0;
  let V3_LAST_TICK_MS = 0;
  let V3_PENDING_RESIZE_TIMER = null;
  let V3_FAST_CHECK_TIMERS = [];

  function v3IsExamActive() {
    try {
      return typeof isExamActive === 'function' && Boolean(isExamActive()) && typeof EXAM_STATE !== 'undefined' && EXAM_STATE;
    } catch (_) {
      return false;
    }
  }

  function v3IsSubmitting() {
    return Boolean(typeof EXAM_STATE !== 'undefined' && EXAM_STATE && EXAM_STATE.isSubmitting);
  }

  function v3IsFullscreenNow() {
    return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function v3IsMobileOrTouch() {
    const ua = navigator.userAgent || '';
    const isIpadDesktopUA = navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
    const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    return isIpadDesktopUA || isMobileUA;
  }

  function v3IsTabletLike() {
    const ua = navigator.userAgent || '';
    const isIpad = /iPad/i.test(ua) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
    const s = window.screen || {};
    const minSide = Math.min(Number(s.width || s.availWidth || 0), Number(s.height || s.availHeight || 0));
    return isIpad || (v3IsMobileOrTouch() && minSide >= CFG.TABLET_MIN_SIDE_PX);
  }

  function v3GetPhysicalAngle() {
    try {
      if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') {
        return window.screen.orientation.angle;
      }
      if (typeof window.orientation === 'number') {
        return window.orientation;
      }
    } catch (_) {}
    return null;
  }

  function v3GetScreenPos() {
    const sx = typeof window.screenX === 'number'
      ? window.screenX
      : (typeof window.screenLeft === 'number' ? window.screenLeft : null);
    const sy = typeof window.screenY === 'number'
      ? window.screenY
      : (typeof window.screenTop === 'number' ? window.screenTop : null);
    return { x: sx, y: sy };
  }

  function v3GetOrientedScreen() {
    const s = window.screen || {};
    const sw = Number(s.availWidth || s.width || 0);
    const sh = Number(s.availHeight || s.height || 0);
    if (!sw || !sh) return { w: 0, h: 0, isLand: window.innerWidth > window.innerHeight };

    const angle = v3GetPhysicalAngle();
    let isLand;
    if (angle === 90 || angle === -90 || angle === 270) {
      isLand = true;
    } else if (angle === 0 || angle === 180) {
      isLand = false;
    } else {
      isLand = window.innerWidth > window.innerHeight;
    }

    return {
      w: isLand ? Math.max(sw, sh) : Math.min(sw, sh),
      h: isLand ? Math.min(sw, sh) : Math.max(sw, sh),
      isLand: isLand
    };
  }

  function v3GetMetrics() {
    const iw = Math.round(window.innerWidth || document.documentElement.clientWidth || 0);
    const ih = Math.round(window.innerHeight || document.documentElement.clientHeight || 0);
    const ow = Math.round(window.outerWidth || 0);
    const oh = Math.round(window.outerHeight || 0);
    const vv = window.visualViewport || null;
    const scale = vv && typeof vv.scale === 'number' ? vv.scale : 1;
    const isPinchZoomed = scale > 1.05;
    const vvW = vv && vv.width ? Math.round(vv.width) : iw;
    const vvH = vv && vv.height ? Math.round(vv.height) : ih;

    const effW = (!isPinchZoomed && vv && vv.width) ? Math.min(iw, vvW) : iw;
    const effH = (!isPinchZoomed && vv && vv.height) ? Math.min(ih, vvH) : ih;

    return { iw, ih, ow, oh, vvW, vvH, effW, effH, isPinchZoomed, scale };
  }

  function v3GetLaunchAt() {
    if (typeof EXAM_STATE !== 'undefined' && EXAM_STATE && EXAM_STATE.examLaunchedAtMs > 0) {
      return EXAM_STATE.examLaunchedAtMs;
    }
    return V3_SESSION_STARTED_AT;
  }

  function v3IsInGraceWindow(now) {
    const launchAt = v3GetLaunchAt();
    if (launchAt && now - launchAt < CFG.LAUNCH_GRACE_MS) return 'launch';
    if (now < V3_FS_GRACE_UNTIL) return 'fs';
    if (now < V3_ROTATION_GRACE_UNTIL) return 'rot';
    return '';
  }

  function v3IsNativeSelectGraceActive() {
    if (document.hidden) return false;
    const active = document.activeElement;
    const activeIsSelect = Boolean(active && active.tagName === 'SELECT');
    const recentSelect = V3_LAST_SELECT_MS > 0 && (Date.now() - V3_LAST_SELECT_MS < 6000);
    return activeIsSelect && recentSelect;
  }

  function v3IsRecentScroll() {
    return V3_LAST_SCROLL_Y_CHANGE_MS > 0 && (Date.now() - V3_LAST_SCROLL_Y_CHANGE_MS < CFG.SCROLL_URLBAR_WINDOW_MS);
  }

  function v3HasTextInputFocused() {
    const el = document.activeElement;
    if (!el) return false;
    const tag = (el.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || Boolean(el.isContentEditable);
  }

  function v3ClearTransientSignals() {
    V3_BLUR_STARTED_AT = 0;
    V3_LAST_BLUR_MS = 0;
    V3_LAST_CANCEL_MS = 0;
  }

  function v3ResetBaseline() {
    if (document.hidden) return;
    const m = v3GetMetrics();
    if (m.effW <= 0 || m.effH <= 0) return;
    const os = v3GetOrientedScreen();
    const pos = v3GetScreenPos();
    V3_MAX_W = m.effW;
    V3_MAX_H = m.effH;
    V3_MAX_VV_H = m.isPinchZoomed ? m.ih : m.vvH;
    V3_MAX_OUTER_W = m.ow > 0 ? m.ow : 0;
    V3_MAX_OUTER_H = m.oh > 0 ? m.oh : 0;
    V3_BASE_SCREEN_X = pos.x;
    V3_BASE_SCREEN_Y = pos.y;
    V3_LAST_ANGLE = v3GetPhysicalAngle();
    V3_LAST_IS_LAND = os.isLand;
    V3_LAST_SCROLL_Y = window.scrollY || window.pageYOffset || 0;
    if (typeof EXAM_STATE !== 'undefined' && EXAM_STATE) {
      EXAM_STATE.initialWidth = m.effW;
      EXAM_STATE.initialHeight = m.effH;
    }
  }

  function v3EnsureSession() {
    if (!v3IsExamActive()) {
      V3_SESSION_KEY = '';
      V3_SESSION_STARTED_AT = 0;
      V3_SETTLED = false;
      V3_LAST_TICK_MS = 0;
      return false;
    }
    const sid = (EXAM_STATE.session && EXAM_STATE.session.session_id) ? EXAM_STATE.session.session_id : 'active';
    const launchAt = EXAM_STATE.examLaunchedAtMs || 0;
    const key = sid + '|' + launchAt;
    if (key !== V3_SESSION_KEY) {
      V3_SESSION_KEY = key;
      V3_SESSION_STARTED_AT = Date.now();
      V3_SETTLED = false;
      V3_OVERLAY_LOCK = false;
      V3_OVERLAY_LOCK_REASON = '';
      V3_LAST_TICK_MS = Date.now();
      v3ClearTransientSignals();
      v3ResetBaseline();
    }
    return true;
  }

  function v3CheckOrientationFlip() {
    const angle = v3GetPhysicalAngle();
    const os = v3GetOrientedScreen();
    const m = v3GetMetrics();

    const angleChanged = (angle !== null && V3_LAST_ANGLE !== null && angle !== V3_LAST_ANGLE);
    const fallbackFlipped = (angle === null && V3_LAST_IS_LAND !== null && os.isLand !== V3_LAST_IS_LAND && m.effW > V3_MAX_W + 40);

    if (angleChanged || fallbackFlipped) {
      V3_LAST_ANGLE = angle;
      V3_LAST_IS_LAND = os.isLand;
      V3_ROTATION_GRACE_UNTIL = Date.now() + CFG.ROTATION_GRACE_MS;
      v3ClearTransientSignals();
      v3ResetBaseline();
      return true;
    }
    if (V3_LAST_ANGLE === null && angle !== null) V3_LAST_ANGLE = angle;
    if (V3_LAST_IS_LAND === null) V3_LAST_IS_LAND = os.isLand;
    return false;
  }

  function v3BuildDiagText(code) {
    const m = v3GetMetrics();
    const os = v3GetOrientedScreen();
    const pos = v3GetScreenPos();
    const shiftX = (V3_BASE_SCREEN_X !== null && pos.x !== null) ? Math.abs(pos.x - V3_BASE_SCREEN_X) : 0;
    const shiftY = (V3_BASE_SCREEN_Y !== null && pos.y !== null) ? Math.abs(pos.y - V3_BASE_SCREEN_Y) : 0;
    const mode = v3IsMobileOrTouch() ? (v3IsTabletLike() ? 'tablet' : 'phone') : 'desktop';
    const hasFocus = typeof document.hasFocus !== 'function' ? true : document.hasFocus();
    return (
      'code=' + (code || '-') +
      ' | mode=' + mode + (os.isLand ? '-L' : '-P') +
      ' | iw×ih=' + m.iw + '×' + m.ih +
      ' | max=' + V3_MAX_W + '×' + V3_MAX_H +
      ' | scr=' + os.w + '×' + os.h +
      ' | out=' + m.ow + '×' + m.oh +
      ' | vv=' + m.vvW + '×' + m.vvH + '(maxH=' + V3_MAX_VV_H + ')' +
      ' | shift=' + shiftX + ',' + shiftY +
      ' | focus=' + (hasFocus ? 'T' : 'F') +
      ' | fs=' + (v3IsFullscreenNow() ? 'T' : 'F') +
      ' | scrRecent=' + (v3IsRecentScroll() ? 'T' : 'F')
    );
  }

  function v3EnsureFocusCurtainDom() {
    let curtain = document.getElementById('focusLossCurtain');
    if (!curtain) {
      curtain = document.createElement('div');
      curtain.id = 'focusLossCurtain';
      curtain.className = 'hidden';
      curtain.style.cssText = 'position:fixed;inset:0;z-index:2040;background:rgba(15,23,42,0.93);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:18px;';
      curtain.innerHTML =
        '<div id="focusLossCurtainCard" style="max-width:460px;width:100%;background:#FFFFFF;border-radius:18px;padding:24px 20px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.4);">' +
          '<div style="font-size:2.4rem;line-height:1;margin-bottom:10px;">⚠️</div>' +
          '<h5 style="font-weight:700;color:#B91C1C;margin:0 0 8px;">ระงับการแสดงข้อสอบชั่วคราว</h5>' +
          '<p id="focusLossCurtainReason" style="font-size:0.95rem;color:#334155;margin:0 0 18px;line-height:1.55;">ตรวจพบการย่อหน้าจอหรือเปิดแอพซ้อนทับ กรุณาขยายกลับเต็มหน้าจอและปิดแอพซ้อนทับก่อนทำข้อสอบต่อ</p>' +
          '<button type="button" id="btnResumeFromOverlay" style="background:#2563EB;color:#FFFFFF;border:none;border-radius:12px;padding:11px 22px;font-weight:600;font-size:0.96rem;width:100%;cursor:pointer;" onclick="acknowledgeFocusLossCurtain()">ยืนยันกลับมาทำข้อสอบต่อ</button>' +
          '<div id="focusLossCurtainDiag" style="margin-top:12px;font-size:0.72rem;color:#64748B;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-all;line-height:1.45;"></div>' +
        '</div>';
      document.body.appendChild(curtain);
    } else if (!document.getElementById('focusLossCurtainDiag')) {
      const diag = document.createElement('div');
      diag.id = 'focusLossCurtainDiag';
      diag.style.cssText = 'margin-top:12px;font-size:0.72rem;color:#64748B;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-all;line-height:1.45;';
      const card = curtain.firstElementChild || curtain;
      card.appendChild(diag);
    }
    return curtain;
  }

  function v3ShowCurtain(reasonText, code) {
    if (!v3IsExamActive()) return;
    const curtain = v3EnsureFocusCurtainDom();
    const reasonEl = document.getElementById('focusLossCurtainReason');
    if (reasonEl && reasonText) {
      reasonEl.textContent = reasonText;
    }
    const diagEl = document.getElementById('focusLossCurtainDiag');
    if (diagEl) {
      diagEl.textContent = v3BuildDiagText(code || 'LOCK');
    }
    V3_OVERLAY_LOCK = true;
    if (reasonText) V3_OVERLAY_LOCK_REASON = reasonText;
    curtain.classList.remove('hidden');
  }

  function v3HideCurtain(force) {
    const curtain = document.getElementById('focusLossCurtain');
    if (!force && v3IsExamActive()) {
      const anom = v3ComputeViewportAnomaly();
      const hasFocus = typeof document.hasFocus !== 'function' ? true : document.hasFocus();
      if (V3_OVERLAY_LOCK || anom.blockView || document.hidden || !hasFocus) {
        return;
      }
    }
    if (force) {
      V3_OVERLAY_LOCK = false;
      V3_OVERLAY_LOCK_REASON = '';
    }
    if (curtain) curtain.classList.add('hidden');
  }

  function v3ComputeViewportAnomaly() {
    const now = Date.now();
    const grace = v3IsInGraceWindow(now);
    if (grace) {
      return { violated: false, blockView: false, code: '', reason: '' };
    }

    const m = v3GetMetrics();
    const os = v3GetOrientedScreen();
    const pos = v3GetScreenPos();
    const isMobile = v3IsMobileOrTouch();
    const isTablet = v3IsTabletLike();
    const scrollRecent = v3IsRecentScroll();
    const inputFocused = v3HasTextInputFocused();
    const isFs = v3IsFullscreenNow();

    // อัปเดต baseline เฉพาะเมื่อหน้าต่างขยายใหญ่ขึ้น และรีเซ็ตพิกัด X/Y ตามเมื่อขยายจอ (กันติด WINDOW_MOVED ตอนขยายจอเต็ม)
    if (!m.isPinchZoomed && V3_LAST_IS_LAND === os.isLand) {
      let expanded = false;
      if (m.effW > V3_MAX_W) { V3_MAX_W = m.effW; expanded = true; }
      if (m.effH > V3_MAX_H) { V3_MAX_H = m.effH; expanded = true; }
      if (m.vvH > V3_MAX_VV_H) { V3_MAX_VV_H = m.vvH; expanded = true; }
      if (m.ow > 0 && m.ow > V3_MAX_OUTER_W) { V3_MAX_OUTER_W = m.ow; expanded = true; }
      if (m.oh > 0 && m.oh > V3_MAX_OUTER_H) { V3_MAX_OUTER_H = m.oh; expanded = true; }
      if (expanded || V3_BASE_SCREEN_X === null || V3_BASE_SCREEN_Y === null) {
        if (pos.x !== null) V3_BASE_SCREEN_X = pos.x;
        if (pos.y !== null) V3_BASE_SCREEN_Y = pos.y;
      }
    }

    const wLostMax = Math.max(0, V3_MAX_W - m.effW);
    const hLostMax = Math.max(0, V3_MAX_H - m.effH);
    const vvDropMax = (!m.isPinchZoomed && !inputFocused && V3_MAX_VV_H > 0) ? Math.max(0, V3_MAX_VV_H - m.vvH) : 0;
    const wLostScreen = os.w > 0 ? Math.max(0, os.w - m.effW) : 0;
    const hLostScreen = os.h > 0 ? Math.max(0, os.h - m.effH) : 0;
    const outerWLost = (V3_MAX_OUTER_W > 0 && m.ow > 0) ? Math.max(0, V3_MAX_OUTER_W - m.ow) : 0;
    const outerHLost = (V3_MAX_OUTER_H > 0 && m.oh > 0) ? Math.max(0, V3_MAX_OUTER_H - m.oh) : 0;
    const shiftX = (V3_BASE_SCREEN_X !== null && pos.x !== null) ? Math.abs(pos.x - V3_BASE_SCREEN_X) : 0;
    const shiftY = (V3_BASE_SCREEN_Y !== null && pos.y !== null) ? Math.abs(pos.y - V3_BASE_SCREEN_Y) : 0;

    const recentBlur = V3_LAST_BLUR_MS > 0 && (now - V3_LAST_BLUR_MS < CFG.COMBO_BLUR_WINDOW_MS);
    const recentCancelNoScroll = !scrollRecent && V3_LAST_CANCEL_MS > 0 && (now - V3_LAST_CANCEL_MS < CFG.COMBO_BLUR_WINDOW_MS);

    // 1) กฎพิเศษ: ย่อหน้าจอเพียงเล็กน้อยร่วมกับเสียโฟกัส/ปัดเรียกแอพซ้อนทับ
    if ((recentBlur || recentCancelNoScroll) && (wLostMax >= CFG.COMBO_WIDTH_LOST_PX || (!scrollRecent && hLostMax >= CFG.COMBO_HEIGHT_LOST_PX))) {
      return {
        violated: true,
        blockView: true,
        code: 'APP_OVERLAY_RESIZE',
        reason: 'ตรวจพบการย่อหน้าจอร่วมกับการสลับ/เปิดแอพซ้อนทับ (กว้างหาย ' + wLostMax + 'px, สูงหาย ' + hLostMax + 'px)'
      };
    }

    // 2) ตำแหน่งหน้าต่างเลื่อน (เฉพาะตอนมีการย่อจอจริง หรือเลื่อนไกลผิดปกติบนเดสก์ท็อปที่ไม่ได้อยู่โหมดเต็มจอ)
    const shrunkSlightly = (wLostMax >= 8 || hLostMax >= 16 || outerWLost >= 8 || outerHLost >= 16);
    const movedWhileShrunk = (shiftX >= CFG.SCREEN_POS_SHIFT_WITH_SHRINK_PX || shiftY >= CFG.SCREEN_POS_SHIFT_WITH_SHRINK_PX) && shrunkSlightly;
    const movedFarDesktop = !isMobile && !isFs && (shiftX >= CFG.SCREEN_POS_SHIFT_DESKTOP_ONLY_PX || shiftY >= CFG.SCREEN_POS_SHIFT_DESKTOP_ONLY_PX);
    if (movedWhileShrunk || movedFarDesktop) {
      return {
        violated: true,
        blockView: true,
        code: 'WINDOW_MOVED',
        reason: 'ตรวจพบการเลื่อนหรือย่อหน้าต่างเบราว์เซอร์แบบลอย (ขยับ X:' + shiftX + 'px, Y:' + shiftY + 'px)'
      };
    }

    // 3) iPad / แท็บเล็ต
    if (isMobile && isTablet) {
      const wScreenLimit = os.w > 0 ? Math.max(CFG.TABLET_SCREEN_W_MIN_PX, Math.round(os.w * CFG.TABLET_SCREEN_W_PCT)) : 99999;
      const hScreenLimit = os.h > 0 ? Math.min(CFG.TABLET_SCREEN_H_MAX_PX, Math.max(CFG.TABLET_SCREEN_H_MIN_PX, Math.round(os.h * CFG.TABLET_SCREEN_H_PCT))) : 99999;
      const allowH = scrollRecent ? CFG.TABLET_HEIGHT_SCROLL_PX : CFG.TABLET_HEIGHT_LOST_PX;

      if (wLostMax >= CFG.TABLET_WIDTH_LOST_PX || wLostScreen >= wScreenLimit || outerWLost >= CFG.OUTER_WIDTH_LOST_PX) {
        const lost = Math.max(wLostMax, wLostScreen >= wScreenLimit ? wLostScreen : 0, outerWLost);
        return {
          violated: true,
          blockView: true,
          code: 'SPLIT_SCREEN',
          reason: 'ตรวจพบการย่อความกว้างหรือแบ่งหน้าจอบน iPad/แท็บเล็ต (ความกว้างหาย ' + lost + 'px)'
        };
      }
      if (!inputFocused && (
        hLostMax >= allowH ||
        hLostScreen >= hScreenLimit ||
        (!scrollRecent && outerHLost >= CFG.OUTER_HEIGHT_CONFIRM_PX && hLostMax >= CFG.OUTER_HEIGHT_MIN_INNER_DROP_PX)
      )) {
        const lost = Math.max(hLostMax, hLostScreen >= hScreenLimit ? hLostScreen : 0, outerHLost >= CFG.OUTER_HEIGHT_CONFIRM_PX ? outerHLost : 0);
        return {
          violated: true,
          blockView: true,
          code: 'SPLIT_SCREEN_VERTICAL',
          reason: 'ตรวจพบการย่อความสูงหน้าจอบน iPad/แท็บเล็ต (ความสูงหาย ' + lost + 'px)'
        };
      }
      if (!scrollRecent && vvDropMax >= CFG.VV_DROP_TABLET_PX) {
        return {
          violated: true,
          blockView: true,
          code: 'APP_OVERLAY_RESIZE',
          reason: 'ตรวจพบแถบหรือหน้าต่างซ้อนทับด้านบน/ล่างของพื้นที่สอบ (พื้นที่หาย ' + vvDropMax + 'px)'
        };
      }
      return { violated: false, blockView: false, code: '', reason: '' };
    }

    // 4) โทรศัพท์มือถือ (iOS / Android / in-app browser)
    if (isMobile) {
      const wScreenLimit = os.w > 0
        ? (os.isLand
            ? Math.max(CFG.PHONE_SCREEN_W_LAND_MIN_PX, Math.round(os.w * CFG.PHONE_SCREEN_W_LAND_PCT))
            : Math.max(CFG.PHONE_SCREEN_W_PORT_MIN_PX, Math.round(os.w * CFG.PHONE_SCREEN_W_PORT_PCT)))
        : 99999;
      const hScreenLimit = os.h > 0
        ? (os.isLand
            ? Math.max(CFG.PHONE_SCREEN_H_LAND_MIN_PX, Math.round(os.h * CFG.PHONE_SCREEN_H_LAND_PCT))
            : Math.max(CFG.PHONE_SCREEN_H_PORT_MIN_PX, Math.round(os.h * CFG.PHONE_SCREEN_H_PORT_PCT)))
        : 99999;
      const allowH = scrollRecent ? CFG.PHONE_HEIGHT_SCROLL_PX : CFG.PHONE_HEIGHT_LOST_PX;

      if (wLostMax >= CFG.PHONE_WIDTH_LOST_PX || wLostScreen >= wScreenLimit || outerWLost >= CFG.OUTER_WIDTH_LOST_PX) {
        const lost = Math.max(wLostMax, wLostScreen >= wScreenLimit ? wLostScreen : 0, outerWLost);
        return {
          violated: true,
          blockView: true,
          code: 'SPLIT_SCREEN',
          reason: 'ตรวจพบการย่อความกว้างหรือเปิดหน้าต่างคู่/ลอยบนมือถือ (ความกว้างหาย ' + lost + 'px)'
        };
      }
      if (!inputFocused && (
        hLostMax >= allowH ||
        hLostScreen >= hScreenLimit ||
        (!scrollRecent && outerHLost >= CFG.OUTER_HEIGHT_CONFIRM_PX && hLostMax >= CFG.OUTER_HEIGHT_MIN_INNER_DROP_PX)
      )) {
        const lost = Math.max(hLostMax, hLostScreen >= hScreenLimit ? hLostScreen : 0, outerHLost >= CFG.OUTER_HEIGHT_CONFIRM_PX ? outerHLost : 0);
        return {
          violated: true,
          blockView: true,
          code: 'SPLIT_SCREEN_VERTICAL',
          reason: 'ตรวจพบการย่อความสูงหน้าจอบนมือถือ (ความสูงหาย ' + lost + 'px)'
        };
      }
      if (!scrollRecent && vvDropMax >= CFG.VV_DROP_PHONE_PX) {
        return {
          violated: true,
          blockView: true,
          code: 'APP_OVERLAY_RESIZE',
          reason: 'ตรวจพบหน้าต่างหรือแถบแอพซ้อนทับพื้นที่ทำข้อสอบ (พื้นที่หาย ' + vvDropMax + 'px)'
        };
      }
      return { violated: false, blockView: false, code: '', reason: '' };
    }

    // 5) เดสก์ท็อป / แล็ปท็อป (เทียบกับฐานจริงเป็นหลัก ไม่ตัดแต้มจาก Menu Bar / Dock / Notch / Bookmarks)
    const availW = window.screen ? Number(window.screen.availWidth || 0) : 0;
    const availH = window.screen ? Number(window.screen.availHeight || 0) : 0;
    const deskWLimit = availW > 0 ? Math.max(CFG.DESKTOP_SCREEN_W_MIN_PX, Math.round(availW * CFG.DESKTOP_SCREEN_W_PCT)) : 99999;
    const deskHLimit = availH > 0 ? Math.max(CFG.DESKTOP_SCREEN_H_MIN_PX, Math.round(availH * CFG.DESKTOP_SCREEN_H_PCT)) : 99999;
    const deskOuterWGap = (availW > 0 && m.ow > 0) ? Math.max(0, availW - m.ow) : 0;
    const deskOuterHGap = (availH > 0 && m.oh > 0) ? Math.max(0, availH - m.oh) : 0;

    if (wLostMax >= CFG.DESKTOP_WIDTH_LOST_PX || deskOuterWGap >= deskWLimit) {
      return {
        violated: true,
        blockView: true,
        code: 'SPLIT_SCREEN',
        reason: 'ตรวจพบการย่อความกว้างหน้าต่างข้อสอบ (ความกว้างหาย ' + Math.max(wLostMax, deskOuterWGap >= deskWLimit ? deskOuterWGap : 0) + 'px)'
      };
    }
    if (!inputFocused && (hLostMax >= CFG.DESKTOP_HEIGHT_LOST_PX || deskOuterHGap >= deskHLimit)) {
      return {
        violated: true,
        blockView: true,
        code: 'SPLIT_SCREEN_VERTICAL',
        reason: 'ตรวจพบการย่อความสูงหน้าต่างข้อสอบ (ความสูงหาย ' + Math.max(hLostMax, deskOuterHGap >= deskHLimit ? deskOuterHGap : 0) + 'px)'
      };
    }

    return { violated: false, blockView: false, code: '', reason: '' };
  }

  function v3LogViolation(code, label, opts) {
    if (!v3IsExamActive() || v3IsSubmitting()) return;
    if (typeof recordCheatViolation === 'function') {
      recordCheatViolation(code, label, opts || {});
    }
  }

  function v3RunTick(isPolling) {
    if (!v3EnsureSession()) {
      v3HideCurtain(true);
      return;
    }
    if (v3IsSubmitting()) return;

    const now = Date.now();
    const prevTick = V3_LAST_TICK_MS || now;
    V3_LAST_TICK_MS = now;

    if (v3CheckOrientationFlip()) return;

    // ช่วงเปิดหน้าสอบ / เปลี่ยนโหมด Fullscreen / หมุนจอ ให้หน้าจอนิ่งและรีเซ็ตฐานสดใหม่
    const grace = v3IsInGraceWindow(now);
    if (grace) {
      if (grace === 'launch' && !document.hidden) {
        v3ResetBaseline();
      }
      v3ClearTransientSignals();
      return;
    }
    if (!V3_SETTLED) {
      V3_SETTLED = true;
      if (!document.hidden) v3ResetBaseline();
    }

    const hasFocus = typeof document.hasFocus !== 'function' ? true : document.hasFocus();
    const selectGrace = v3IsNativeSelectGraceActive();
    const ackGrace = V3_LAST_ACK_GRACE_MS > 0 && (now - V3_LAST_ACK_GRACE_MS < CFG.ACK_GRACE_MS);

    // ตรวจการค้าง/ถูกแช่แข็งจาก App Switcher หรือ OS overlay
    const tickGap = now - prevTick;
    if (now - v3GetLaunchAt() > 5500 && tickGap >= CFG.FREEZE_SUSPEND_MS && !document.hidden) {
      const anomNow = v3ComputeViewportAnomaly();
      if (!hasFocus || anomNow.blockView || tickGap >= 5000) {
        const msg = 'ตรวจพบหน้าข้อสอบถูกพักหรือถูกแอพอื่นบังการทำงานชั่วคราว (' + Math.round(tickGap / 100) / 10 + ' วินาที)';
        v3ShowCurtain(msg, 'APP_OVERLAY_SUSPEND');
        v3LogViolation('APP_OVERLAY_SUSPEND', msg, { isPolling: true });
        return;
      }
    }

    // ตรวจการเสียโฟกัส (Slide Over / Pop-up View / Control Center / Notification Center / Siri)
    if (!document.hidden && !hasFocus && !selectGrace) {
      const msg = v3IsMobileOrTouch()
        ? 'ตรวจพบการเปิดแอพซ้อนทับหรือแตะออกนอกหน้าจอข้อสอบ (สูญเสียโฟกัส)'
        : 'หน้าต่างข้อสอบสูญเสียโฟกัส (อาจเปิดโปรแกรมอื่นซ้อนทับ)';
      const code = v3IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_FOCUS_LOST';
      v3ShowCurtain(msg, code);
      v3LogViolation(code, msg, { isPolling: Boolean(isPolling) });
      return;
    }

    // ตรวจการย่อหน้าจอ (รวมถึงย่อเล็กน้อย) — ไม่ข้ามแม้กำลังเปิด select
    if (!ackGrace) {
      const anom = v3ComputeViewportAnomaly();
      if (anom.violated) {
        v3ShowCurtain(anom.reason, anom.code);
        v3LogViolation(anom.code, anom.reason, { isPolling: Boolean(isPolling) });
        return;
      }
    }

    if (V3_OVERLAY_LOCK) {
      const curtain = v3EnsureFocusCurtainDom();
      if (curtain.classList.contains('hidden')) curtain.classList.remove('hidden');
    }
  }

  function v3ScheduleFastChecks() {
    V3_FAST_CHECK_TIMERS.forEach(function (t) { clearTimeout(t); });
    V3_FAST_CHECK_TIMERS = [100, 280, 650].map(function (ms) {
      return setTimeout(function () {
        v3RunTick(false);
      }, ms);
    });
  }

  function v3HandleResize() {
    if (!v3EnsureSession() || v3IsSubmitting()) return;
    if (v3CheckOrientationFlip()) return;
    if (v3IsInGraceWindow(Date.now())) {
      if (!document.hidden) v3ResetBaseline();
      return;
    }
    if (V3_PENDING_RESIZE_TIMER) clearTimeout(V3_PENDING_RESIZE_TIMER);
    V3_PENDING_RESIZE_TIMER = setTimeout(function () {
      V3_PENDING_RESIZE_TIMER = null;
      v3RunTick(false);
    }, 100);
  }

  // Override ฟังก์ชันส่วนกลางเดิม
  window.computeViewportAnomaly = v3ComputeViewportAnomaly;
  window.checkStrictViewportAnomaly = function () { return v3RunTick(false); };
  window.runStrictProctorTick = function () { return v3RunTick(true); };
  window.updateViewportBaseline = v3ResetBaseline;
  window.showFocusLossCurtain = v3ShowCurtain;
  window.hideFocusLossCurtain = function () { return v3HideCurtain(false); };

  window.acknowledgeFocusLossCurtain = function () {
    if (!v3IsExamActive()) {
      v3HideCurtain(true);
      return;
    }
    const hasFocus = typeof document.hasFocus !== 'function' ? true : document.hasFocus();
    if (document.hidden || !hasFocus) {
      v3ShowCurtain('กรุณาปิดแอพซ้อนทับและแตะกลับเข้าหน้าข้อสอบก่อนกดยืนยัน', 'NO_FOCUS');
      return;
    }
    // ถ้าผู้ใช้ขยายหน้าต่างกลับมาเท่า/ใหญ่กว่าเดิมแล้ว ให้ซิงก์พิกัด X/Y เพื่อไม่ให้ติด WINDOW_MOVED
    const m = v3GetMetrics();
    const pos = v3GetScreenPos();
    if (m.effW >= V3_MAX_W && m.effH >= V3_MAX_H && pos.x !== null && pos.y !== null) {
      V3_BASE_SCREEN_X = pos.x;
      V3_BASE_SCREEN_Y = pos.y;
    }
    const anom = v3ComputeViewportAnomaly();
    if (anom.blockView) {
      v3ShowCurtain(anom.reason + ' — กรุณาขยายกลับเต็มหน้าจอก่อนกดปุ่มนี้', anom.code);
      return;
    }
    V3_LAST_ACK_GRACE_MS = Date.now();
    v3ClearTransientSignals();
    v3HideCurtain(true);
  };

  const prevAckCheat = typeof window.acknowledgeCheatWarning === 'function' ? window.acknowledgeCheatWarning : null;
  window.acknowledgeCheatWarning = function () {
    const anom = v3ComputeViewportAnomaly();
    const hasFocus = typeof document.hasFocus !== 'function' ? true : document.hasFocus();
    if (!anom.blockView && !document.hidden && hasFocus) {
      V3_LAST_ACK_GRACE_MS = Date.now();
      v3ClearTransientSignals();
      v3HideCurtain(true);
    }
    if (prevAckCheat) return prevAckCheat.apply(this, arguments);
  };

  // Global Listeners
  document.addEventListener('pointerdown', function (e) {
    if (e.target && typeof e.target.closest === 'function' && e.target.closest('select')) {
      V3_LAST_SELECT_MS = Date.now();
    }
  }, true);

  document.addEventListener('touchstart', function (e) {
    if (e.target && typeof e.target.closest === 'function' && e.target.closest('select')) {
      V3_LAST_SELECT_MS = Date.now();
    }
  }, true);

  document.addEventListener('focusin', function (e) {
    if (e.target && e.target.tagName === 'SELECT') {
      V3_LAST_SELECT_MS = Date.now();
    }
  }, true);

  document.addEventListener('scroll', function () {
    const curY = window.scrollY || window.pageYOffset || (document.documentElement ? document.documentElement.scrollTop : 0) || 0;
    if (Math.abs(curY - V3_LAST_SCROLL_Y) >= 4) {
      V3_LAST_SCROLL_Y = curY;
      V3_LAST_SCROLL_Y_CHANGE_MS = Date.now();
    }
  }, { passive: true, capture: true });

  const onFsTransition = function () {
    V3_FS_GRACE_UNTIL = Date.now() + CFG.FS_TRANSITION_GRACE_MS;
    v3ClearTransientSignals();
    setTimeout(function () {
      if (v3IsExamActive() && !document.hidden) {
        v3ResetBaseline();
      }
    }, 350);
  };
  document.addEventListener('fullscreenchange', onFsTransition, true);
  document.addEventListener('webkitfullscreenchange', onFsTransition, true);

  window.addEventListener('blur', function () {
    if (!v3EnsureSession() || v3IsSubmitting() || document.hidden) return;
    if (v3IsNativeSelectGraceActive()) return;
    const now = Date.now();
    if (v3IsInGraceWindow(now)) return;

    V3_BLUR_STARTED_AT = now;
    V3_LAST_BLUR_MS = now;
    const msg = v3IsMobileOrTouch()
      ? 'ตรวจพบการแตะสลับไปแอพซ้อนทับหรือแถบระบบ (Control Center / Slide Over / Pop-up)'
      : 'ตรวจพบการสลับโฟกัสออกจากหน้าต่างข้อสอบ';
    const code = v3IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_BLUR';
    v3ShowCurtain(msg, code);

    setTimeout(function () {
      if (!v3IsExamActive() || v3IsSubmitting() || document.hidden || v3IsNativeSelectGraceActive()) return;
      if (v3IsInGraceWindow(Date.now())) return;
      if (typeof document.hasFocus === 'function' && document.hasFocus()) return;
      v3LogViolation(code, msg, { isPolling: false });
    }, CFG.BLUR_CONFIRM_DELAY_MS);
  }, true);

  window.addEventListener('focus', function () {
    if (!v3EnsureSession() || v3IsSubmitting()) return;
    const blurAt = V3_BLUR_STARTED_AT;
    V3_BLUR_STARTED_AT = 0;

    if (v3IsInGraceWindow(Date.now())) {
      v3ClearTransientSignals();
      return;
    }

    if (blurAt > 0 && !document.hidden && !v3IsNativeSelectGraceActive()) {
      const dur = Date.now() - blurAt;
      if (dur >= CFG.BLUR_MIN_PEEK_MS) {
        const msg = 'ตรวจพบการเปิดแอพซ้อนทับหรือสลับหน้าจอชั่วคราว (' + (Math.round(dur / 100) / 10) + ' วินาที)';
        const code = v3IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_BLUR';
        v3ShowCurtain(msg, code);
        v3LogViolation(code, msg, { isPolling: false });
      }
    }
    v3ScheduleFastChecks();
  }, true);

  document.addEventListener('touchcancel', function () {
    if (!v3IsExamActive() || v3IsSubmitting()) return;
    if (v3IsInGraceWindow(Date.now())) return;
    V3_LAST_CANCEL_MS = Date.now();
    v3ScheduleFastChecks();
  }, true);

  document.addEventListener('pointercancel', function () {
    if (!v3IsExamActive() || v3IsSubmitting()) return;
    if (v3IsInGraceWindow(Date.now())) return;
    V3_LAST_CANCEL_MS = Date.now();
    v3ScheduleFastChecks();
  }, true);

  document.addEventListener('visibilitychange', function () {
    if (!v3EnsureSession() || v3IsSubmitting()) return;
    if (document.hidden) {
      V3_LAST_BLUR_MS = Date.now();
      v3ShowCurtain('ตรวจพบการสลับออกจากหน้าข้อสอบหรือพับหน้าต่างเบราว์เซอร์', 'TAB_SWITCH');
    } else {
      v3ScheduleFastChecks();
    }
  }, true);

  window.addEventListener('pagehide', function () {
    if (!v3IsExamActive() || v3IsSubmitting()) return;
    V3_LAST_BLUR_MS = Date.now();
    v3ShowCurtain('ตรวจพบการออกจากหน้าข้อสอบหรือสลับแอพ', 'PAGE_HIDE');
  }, true);

  document.addEventListener('freeze', function () {
    if (!v3IsExamActive() || v3IsSubmitting()) return;
    V3_LAST_BLUR_MS = Date.now();
    v3ShowCurtain('ตรวจพบหน้าข้อสอบถูกระบบพักการทำงานชั่วคราว', 'PAGE_FREEZE');
  }, true);

  window.addEventListener('resize', v3HandleResize, true);
  window.addEventListener('orientationchange', function () {
    V3_ROTATION_GRACE_UNTIL = Date.now() + CFG.ROTATION_GRACE_MS;
    v3ClearTransientSignals();
    setTimeout(function () {
      if (!document.hidden) v3ResetBaseline();
    }, 550);
  }, true);

  if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
    window.visualViewport.addEventListener('resize', v3HandleResize);
  }

  setInterval(function () {
    v3RunTick(true);
  }, CFG.POLL_INTERVAL_MS);
})();
</script>'''


def main():
    if not SRC_FILE.exists():
        raise FileNotFoundError(f"ไม่พบไฟล์ต้นฉบับ: {SRC_FILE}")

    content = SRC_FILE.read_text(encoding="utf-8-sig")

    existing_pat = re.compile(
        rf'<script\s+id="{re.escape(SCRIPT_TAG_ID)}"\s*>[\s\S]*?</script>',
        re.IGNORECASE,
    )
    if existing_pat.search(content):
        content = existing_pat.sub(lambda _: MOBILE_V3_SCRIPT, content, count=1)
        print(f"[OK] อัปเดตบล็อก {SCRIPT_TAG_ID} เป็น V3.1 เรียบร้อย")
    else:
        body_match = list(re.finditer(r"</body>", content, re.IGNORECASE))
        if not body_match:
            raise RuntimeError(f"ไม่พบแท็ก </body> ในไฟล์ {SRC_FILE}")
        pos = body_match[-1].start()
        content = content[:pos] + "\n" + MOBILE_V3_SCRIPT + "\n" + content[pos:]
        print(f"[OK] แทรกบล็อก {SCRIPT_TAG_ID} (V3.1) ก่อน </body> เรียบร้อย")

    assert content.count(f'id="{SCRIPT_TAG_ID}"') == 1, "พบ id สคริปต์ซ้ำผิดปกติ"

    OUT_FILE.write_text(content, encoding="utf-8")
    print(f"สำเร็จ! สร้างไฟล์ใหม่: {OUT_FILE} (จาก {SRC_FILE})")


if __name__ == "__main__":
    main()