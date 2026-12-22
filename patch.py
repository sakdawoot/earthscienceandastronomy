import re
import sys
from pathlib import Path

SRC_FILE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("student.html")
OUT_FILE = Path("student_mobile_v3.html")

SCRIPT_TAG_ID = "mobileOverlayProctorV3"

MOBILE_V3_SCRIPT = r'''<script id="mobileOverlayProctorV3">
(function () {
  if (window.__MOBILE_OVERLAY_PROCTOR_V3_ACTIVE__) return;
  window.__MOBILE_OVERLAY_PROCTOR_V3_ACTIVE__ = true;

  // ปรับค่าเกณฑ์ได้ที่จุดเดียว
  const CFG = {
    TABLET_MIN_SIDE_PX: 600,

    // iPad / แท็บเล็ต
    TABLET_WIDTH_LOST_PX: 10,
    TABLET_WIDTH_VS_SCREEN_PX: 12,
    TABLET_HEIGHT_LOST_PX: 65,          // หดความสูงโดยไม่มีการเลื่อนหน้าจอจริง
    TABLET_HEIGHT_SCROLL_PX: 105,       // หดความสูงขณะเลื่อนหน้าจอจริง (แถบ URL)
    TABLET_HEIGHT_VS_SCREEN_PX: 175,    // เผื่อแถบ URL + แท็บ + Bookmarks bar ของ Safari/Chrome บน iPad

    // โทรศัพท์มือถือ
    PHONE_WIDTH_LOST_PX: 10,
    PHONE_WIDTH_VS_SCREEN_PORT_PX: 16,
    PHONE_WIDTH_VS_SCREEN_LAND_PX: 135, // กัน false positive รอยบาก / Dynamic Island แนวนอน
    PHONE_HEIGHT_LOST_PX: 90,
    PHONE_HEIGHT_SCROLL_PX: 135,        // เผื่อแถบบน+ล่าง iOS Safari ตอนเลื่อนหน้าจอ
    PHONE_HEIGHT_VS_SCREEN_PORT_PX: 195,
    PHONE_HEIGHT_VS_SCREEN_LAND_PX: 125,

    // เดสก์ท็อป (เผื่อยังมีนักเรียนใช้คอมสอบ)
    DESKTOP_WIDTH_LOST_PX: 10,
    DESKTOP_HEIGHT_LOST_PX: 60,
    DESKTOP_AVAIL_GAP_PX: 24,

    // outerWidth/outerHeight และตำแหน่งหน้าต่าง (Stage Manager / Android Pop-up)
    OUTER_WIDTH_LOST_PX: 10,
    OUTER_HEIGHT_TABLET_LOST_PX: 48,
    OUTER_HEIGHT_PHONE_LOST_PX: 60,
    SCREEN_POS_SHIFT_PX: 16,

    // กฎตรวจจับร่วม: ย่อจอเล็กน้อยพร้อมเสียโฟกัส/ปัดเรียกแอพ
    COMBO_BLUR_WINDOW_MS: 2000,
    COMBO_WIDTH_LOST_PX: 6,
    COMBO_HEIGHT_LOST_PX: 24,

    // visualViewport หดผิดปกติทั้งที่หน้าข้อสอบไม่มีช่องพิมพ์ข้อความ
    VV_GAP_NO_INPUT_PX: 70,

    // จังหวะเวลา
    SCROLL_URLBAR_WINDOW_MS: 900,
    ROTATION_GRACE_MS: 1800,
    LAUNCH_GRACE_MS: 1800,
    ACK_GRACE_MS: 600,
    BLUR_MIN_PEEK_MS: 120,
    BLUR_CONFIRM_DELAY_MS: 55,
    POLL_INTERVAL_MS: 180,
    FREEZE_SUSPEND_MS: 3200
  };

  let V3_SESSION_KEY = '';
  let V3_OVERLAY_LOCK = false;
  let V3_OVERLAY_LOCK_REASON = '';

  let V3_MAX_W = 0;
  let V3_MAX_H = 0;
  let V3_MAX_OUTER_W = 0;
  let V3_MAX_OUTER_H = 0;
  let V3_BASE_SCREEN_X = null;
  let V3_BASE_SCREEN_Y = null;

  let V3_LAST_ANGLE = null;
  let V3_LAST_IS_LAND = null;
  let V3_ROTATION_GRACE_UNTIL = 0;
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

  function v3IsNativeSelectGraceActive() {
    if (document.hidden) return false;
    const active = document.activeElement;
    const activeIsSelect = Boolean(active && active.tagName === 'SELECT');
    const recentSelect = V3_LAST_SELECT_MS > 0 && (Date.now() - V3_LAST_SELECT_MS < 6000);
    return activeIsSelect && recentSelect;
  }

  function v3IsRotationGraceActive() {
    return Date.now() < V3_ROTATION_GRACE_UNTIL;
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

  function v3ResetBaseline() {
    const m = v3GetMetrics();
    const os = v3GetOrientedScreen();
    const pos = v3GetScreenPos();
    V3_MAX_W = m.effW;
    V3_MAX_H = m.effH;
    V3_MAX_OUTER_W = m.ow > 0 ? m.ow : 0;
    V3_MAX_OUTER_H = m.oh > 0 ? m.oh : 0;
    V3_BASE_SCREEN_X = pos.x;
    V3_BASE_SCREEN_Y = pos.y;
    V3_LAST_ANGLE = v3GetPhysicalAngle();
    V3_LAST_IS_LAND = os.isLand;
    V3_LAST_SCROLL_Y = window.scrollY || window.pageYOffset || 0;
    if (typeof EXAM_STATE !== 'undefined' && EXAM_STATE) {
      if (!EXAM_STATE.initialWidth || m.effW > EXAM_STATE.initialWidth) EXAM_STATE.initialWidth = m.effW;
      if (!EXAM_STATE.initialHeight || m.effH > EXAM_STATE.initialHeight) EXAM_STATE.initialHeight = m.effH;
    }
  }

  function v3EnsureSession() {
    if (!v3IsExamActive()) {
      V3_SESSION_KEY = '';
      V3_LAST_TICK_MS = 0;
      return false;
    }
    const sid = (EXAM_STATE.session && EXAM_STATE.session.session_id) ? EXAM_STATE.session.session_id : 'active';
    const launchAt = EXAM_STATE.examLaunchedAtMs || 0;
    const key = sid + '|' + launchAt;
    if (key !== V3_SESSION_KEY) {
      V3_SESSION_KEY = key;
      V3_OVERLAY_LOCK = false;
      V3_OVERLAY_LOCK_REASON = '';
      V3_BLUR_STARTED_AT = 0;
      V3_LAST_BLUR_MS = 0;
      V3_LAST_CANCEL_MS = 0;
      V3_LAST_TICK_MS = Date.now();
      v3ResetBaseline();
    }
    return true;
  }

  function v3CheckOrientationFlip() {
    const angle = v3GetPhysicalAngle();
    const os = v3GetOrientedScreen();
    const m = v3GetMetrics();

    const angleChanged = (angle !== null && V3_LAST_ANGLE !== null && angle !== V3_LAST_ANGLE);
    // กรณีเบราว์เซอร์ไม่ส่ง orientation.angle ให้ยอมรับการหมุนเฉพาะเมื่อความกว้างขยายขึ้นชัดเจน (กันแกล้งหดจอสูงจนเตี้ยกว่ากว้าง)
    const fallbackFlipped = (angle === null && V3_LAST_IS_LAND !== null && os.isLand !== V3_LAST_IS_LAND && m.effW > V3_MAX_W + 40);

    if (angleChanged || fallbackFlipped) {
      V3_LAST_ANGLE = angle;
      V3_LAST_IS_LAND = os.isLand;
      V3_ROTATION_GRACE_UNTIL = Date.now() + CFG.ROTATION_GRACE_MS;
      V3_MAX_W = m.effW;
      V3_MAX_H = m.effH;
      V3_MAX_OUTER_W = m.ow > 0 ? m.ow : 0;
      V3_MAX_OUTER_H = m.oh > 0 ? m.oh : 0;
      const pos = v3GetScreenPos();
      V3_BASE_SCREEN_X = pos.x;
      V3_BASE_SCREEN_Y = pos.y;
      return true;
    }
    if (V3_LAST_ANGLE === null && angle !== null) V3_LAST_ANGLE = angle;
    if (V3_LAST_IS_LAND === null) V3_LAST_IS_LAND = os.isLand;
    return false;
  }

  function v3EnsureFocusCurtainDom() {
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
        '<p id="focusLossCurtainReason" style="font-size:0.95rem;color:#334155;margin:0 0 18px;line-height:1.55;">ตรวจพบการย่อหน้าจอหรือเปิดแอพซ้อนทับ กรุณาขยายกลับเต็มหน้าจอและปิดแอพซ้อนทับก่อนทำข้อสอบต่อ</p>' +
        '<button type="button" id="btnResumeFromOverlay" style="background:#2563EB;color:#FFFFFF;border:none;border-radius:12px;padding:11px 22px;font-weight:600;font-size:0.96rem;width:100%;cursor:pointer;" onclick="acknowledgeFocusLossCurtain()">ยืนยันกลับมาทำข้อสอบต่อ</button>' +
      '</div>';
    document.body.appendChild(curtain);
    return curtain;
  }

  function v3ShowCurtain(reasonText) {
    if (!v3IsExamActive()) return;
    const curtain = v3EnsureFocusCurtainDom();
    const reasonEl = document.getElementById('focusLossCurtainReason');
    if (reasonEl && reasonText) {
      reasonEl.textContent = reasonText;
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
    const m = v3GetMetrics();
    const os = v3GetOrientedScreen();
    const pos = v3GetScreenPos();
    const isMobile = v3IsMobileOrTouch();
    const isTablet = v3IsTabletLike();
    const scrollRecent = v3IsRecentScroll();
    const now = Date.now();
    const rotGrace = v3IsRotationGraceActive();
    const inputFocused = v3HasTextInputFocused();

    // อัปเดต baseline เฉพาะค่าที่ใหญ่ขึ้น (ป้องกัน baseline ไหลลงตามการย่อจอ)
    if (!rotGrace && !m.isPinchZoomed && V3_LAST_IS_LAND === os.isLand) {
      if (m.effW > V3_MAX_W) V3_MAX_W = m.effW;
      if (m.effH > V3_MAX_H) V3_MAX_H = m.effH;
      if (m.ow > 0 && m.ow > V3_MAX_OUTER_W) V3_MAX_OUTER_W = m.ow;
      if (m.oh > 0 && m.oh > V3_MAX_OUTER_H) V3_MAX_OUTER_H = m.oh;
      if (V3_BASE_SCREEN_X === null && pos.x !== null) V3_BASE_SCREEN_X = pos.x;
      if (V3_BASE_SCREEN_Y === null && pos.y !== null) V3_BASE_SCREEN_Y = pos.y;
    }

    if (rotGrace) {
      return { violated: false, blockView: false, code: '', reason: '' };
    }

    const wLostMax = Math.max(0, V3_MAX_W - m.effW);
    const hLostMax = Math.max(0, V3_MAX_H - m.effH);
    const wLostScreen = os.w > 0 ? Math.max(0, os.w - m.effW) : 0;
    const hLostScreen = os.h > 0 ? Math.max(0, os.h - m.effH) : 0;
    const outerWLost = (V3_MAX_OUTER_W > 0 && m.ow > 0) ? Math.max(0, V3_MAX_OUTER_W - m.ow) : 0;
    const outerHLost = (V3_MAX_OUTER_H > 0 && m.oh > 0) ? Math.max(0, V3_MAX_OUTER_H - m.oh) : 0;
    const shiftX = (V3_BASE_SCREEN_X !== null && pos.x !== null) ? Math.abs(pos.x - V3_BASE_SCREEN_X) : 0;
    const shiftY = (V3_BASE_SCREEN_Y !== null && pos.y !== null) ? Math.abs(pos.y - V3_BASE_SCREEN_Y) : 0;
    const vvGap = (!m.isPinchZoomed && !inputFocused) ? Math.max(0, m.ih - m.vvH) : 0;

    const recentBlur = V3_LAST_BLUR_MS > 0 && (now - V3_LAST_BLUR_MS < CFG.COMBO_BLUR_WINDOW_MS);
    const recentCancelNoScroll = !scrollRecent && V3_LAST_CANCEL_MS > 0 && (now - V3_LAST_CANCEL_MS < CFG.COMBO_BLUR_WINDOW_MS);

    // 1) กฎพิเศษจับการเปิดแอพซ้อนทับพร้อมย่อหน้าจอเพียงเล็กน้อย
    if ((recentBlur || recentCancelNoScroll) && (wLostMax >= CFG.COMBO_WIDTH_LOST_PX || (!scrollRecent && hLostMax >= CFG.COMBO_HEIGHT_LOST_PX))) {
      return {
        violated: true,
        blockView: true,
        code: 'APP_OVERLAY_RESIZE',
        reason: 'ตรวจพบการย่อหน้าจอร่วมกับการสลับ/เปิดแอพซ้อนทับ (กว้างหาย ' + wLostMax + 'px, สูงหาย ' + hLostMax + 'px)'
      };
    }

    // 2) ตำแหน่งหน้าต่างถูกเลื่อน (เช่น iPad Stage Manager หรือ Android Pop-up View)
    if (shiftX >= CFG.SCREEN_POS_SHIFT_PX || shiftY >= CFG.SCREEN_POS_SHIFT_PX) {
      return {
        violated: true,
        blockView: true,
        code: 'WINDOW_MOVED',
        reason: 'ตรวจพบการเลื่อนหรือย่อหน้าต่างเบราว์เซอร์แบบลอย (ขยับ X:' + shiftX + 'px, Y:' + shiftY + 'px)'
      };
    }

    // 3) กรณี iPad / แท็บเล็ต
    if (isMobile && isTablet) {
      const allowH = scrollRecent ? CFG.TABLET_HEIGHT_SCROLL_PX : CFG.TABLET_HEIGHT_LOST_PX;
      if (wLostMax >= CFG.TABLET_WIDTH_LOST_PX || wLostScreen >= CFG.TABLET_WIDTH_VS_SCREEN_PX || outerWLost >= CFG.OUTER_WIDTH_LOST_PX) {
        const lost = Math.max(wLostMax, wLostScreen, outerWLost);
        return {
          violated: true,
          blockView: true,
          code: 'SPLIT_SCREEN',
          reason: 'ตรวจพบการย่อความกว้างหรือแบ่งหน้าจอบน iPad/แท็บเล็ต (ความกว้างหาย ' + lost + 'px)'
        };
      }
      if (!inputFocused && (hLostMax >= allowH || hLostScreen >= CFG.TABLET_HEIGHT_VS_SCREEN_PX || (!scrollRecent && outerHLost >= CFG.OUTER_HEIGHT_TABLET_LOST_PX))) {
        const lost = Math.max(hLostMax, outerHLost, hLostScreen >= CFG.TABLET_HEIGHT_VS_SCREEN_PX ? hLostScreen : 0);
        return {
          violated: true,
          blockView: true,
          code: 'SPLIT_SCREEN_VERTICAL',
          reason: 'ตรวจพบการย่อความสูงหน้าจอบน iPad/แท็บเล็ต (ความสูงหาย ' + lost + 'px)'
        };
      }
      if (!scrollRecent && vvGap >= CFG.VV_GAP_NO_INPUT_PX) {
        return {
          violated: true,
          blockView: true,
          code: 'APP_OVERLAY_RESIZE',
          reason: 'ตรวจพบแถบหรือหน้าต่างซ้อนทับด้านบน/ล่างของพื้นที่สอบ (พื้นที่หาย ' + vvGap + 'px)'
        };
      }
      return { violated: false, blockView: false, code: '', reason: '' };
    }

    // 4) กรณีโทรศัพท์มือถือ (iOS / Android)
    if (isMobile) {
      const wScreenLimit = os.isLand ? CFG.PHONE_WIDTH_VS_SCREEN_LAND_PX : CFG.PHONE_WIDTH_VS_SCREEN_PORT_PX;
      const hScreenLimit = os.isLand ? CFG.PHONE_HEIGHT_VS_SCREEN_LAND_PX : CFG.PHONE_HEIGHT_VS_SCREEN_PORT_PX;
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
      if (!inputFocused && (hLostMax >= allowH || hLostScreen >= hScreenLimit || (!scrollRecent && outerHLost >= CFG.OUTER_HEIGHT_PHONE_LOST_PX))) {
        const lost = Math.max(hLostMax, outerHLost, hLostScreen >= hScreenLimit ? hLostScreen : 0);
        return {
          violated: true,
          blockView: true,
          code: 'SPLIT_SCREEN_VERTICAL',
          reason: 'ตรวจพบการย่อความสูงหน้าจอบนมือถือ (ความสูงหาย ' + lost + 'px)'
        };
      }
      if (!scrollRecent && vvGap >= CFG.VV_GAP_NO_INPUT_PX) {
        return {
          violated: true,
          blockView: true,
          code: 'APP_OVERLAY_RESIZE',
          reason: 'ตรวจพบหน้าต่างหรือแถบแอพซ้อนทับพื้นที่ทำข้อสอบ (พื้นที่หาย ' + vvGap + 'px)'
        };
      }
      return { violated: false, blockView: false, code: '', reason: '' };
    }

    // 5) กรณีเดสก์ท็อป/แล็ปท็อป
    const availW = window.screen ? Number(window.screen.availWidth || 0) : 0;
    const availH = window.screen ? Number(window.screen.availHeight || 0) : 0;
    const desktopWGap = (availW > 0 && m.ow > 0) ? Math.max(0, availW - m.ow) : 0;
    const desktopHGap = (availH > 0 && m.oh > 0) ? Math.max(0, availH - m.oh) : 0;

    if (wLostMax >= CFG.DESKTOP_WIDTH_LOST_PX || desktopWGap >= CFG.DESKTOP_AVAIL_GAP_PX) {
      return {
        violated: true,
        blockView: true,
        code: 'SPLIT_SCREEN',
        reason: 'ตรวจพบการย่อความกว้างหน้าต่างข้อสอบ (ความกว้างหาย ' + Math.max(wLostMax, desktopWGap) + 'px)'
      };
    }
    if (!inputFocused && (hLostMax >= CFG.DESKTOP_HEIGHT_LOST_PX || desktopHGap >= CFG.DESKTOP_AVAIL_GAP_PX)) {
      return {
        violated: true,
        blockView: true,
        code: 'SPLIT_SCREEN_VERTICAL',
        reason: 'ตรวจพบการย่อความสูงหน้าต่างข้อสอบ (ความสูงหาย ' + Math.max(hLostMax, desktopHGap) + 'px)'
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

    if (EXAM_STATE.examLaunchedAtMs && now - EXAM_STATE.examLaunchedAtMs < CFG.LAUNCH_GRACE_MS) {
      return;
    }
    if (v3CheckOrientationFlip()) return;

    const hasFocus = typeof document.hasFocus !== 'function' ? true : document.hasFocus();
    const selectGrace = v3IsNativeSelectGraceActive();
    const ackGrace = V3_LAST_ACK_GRACE_MS > 0 && (now - V3_LAST_ACK_GRACE_MS < CFG.ACK_GRACE_MS);

    // ตรวจการค้าง/ถูกแช่แข็งจาก App Switcher หรือ OS overlay
    const tickGap = now - prevTick;
    if (EXAM_STATE.examLaunchedAtMs && now - EXAM_STATE.examLaunchedAtMs > 5000 && tickGap >= CFG.FREEZE_SUSPEND_MS && !document.hidden) {
      const anomNow = v3ComputeViewportAnomaly();
      if (!hasFocus || anomNow.blockView || tickGap >= 4500) {
        const msg = 'ตรวจพบหน้าข้อสอบถูกพักหรือถูกแอพอื่นบังการทำงานชั่วคราว (' + Math.round(tickGap / 100) / 10 + ' วินาที)';
        v3ShowCurtain(msg);
        v3LogViolation('APP_OVERLAY_SUSPEND', msg, { isPolling: true });
        return;
      }
    }

    // ตรวจการเสียโฟกัส (Slide Over / Pop-up View / Control Center / Notification Center / Siri)
    if (!document.hidden && !hasFocus && !selectGrace) {
      const msg = v3IsMobileOrTouch()
        ? 'ตรวจพบการเปิดแอพซ้อนทับหรือแตะออกนอกหน้าจอข้อสอบ (สูญเสียโฟกัส)'
        : 'หน้าต่างข้อสอบสูญเสียโฟกัส (อาจเปิดโปรแกรมอื่นซ้อนทับ)';
      v3ShowCurtain(msg);
      v3LogViolation(v3IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_FOCUS_LOST', msg, { isPolling: Boolean(isPolling) });
      return;
    }

    // ตรวจการย่อหน้าจอ (รวมถึงย่อเล็กน้อย) — ไม่ข้ามแม้กำลังเปิด select
    if (!ackGrace) {
      const anom = v3ComputeViewportAnomaly();
      if (anom.violated) {
        v3ShowCurtain(anom.reason);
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
    V3_FAST_CHECK_TIMERS = [80, 250, 600].map(function (ms) {
      return setTimeout(function () {
        v3RunTick(false);
      }, ms);
    });
  }

  function v3HandleResize() {
    if (!v3EnsureSession() || v3IsSubmitting()) return;
    if (v3CheckOrientationFlip()) return;
    if (V3_PENDING_RESIZE_TIMER) clearTimeout(V3_PENDING_RESIZE_TIMER);
    V3_PENDING_RESIZE_TIMER = setTimeout(function () {
      V3_PENDING_RESIZE_TIMER = null;
      v3RunTick(false);
    }, 90);
  }

  // Override ฟังก์ชันส่วนกลางเดิม (ทำงานร่วมกับ V2 และกันการซ่อนม่านอัตโนมัติ)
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
    const anom = v3ComputeViewportAnomaly();
    const hasFocus = typeof document.hasFocus !== 'function' ? true : document.hasFocus();
    if (document.hidden || !hasFocus) {
      v3ShowCurtain('กรุณาปิดแอพซ้อนทับและแตะกลับเข้าหน้าข้อสอบก่อนกดยืนยัน');
      return;
    }
    if (anom.blockView) {
      v3ShowCurtain(anom.reason + ' — กรุณาขยายกลับเต็มหน้าจอก่อนกดปุ่มนี้');
      return;
    }
    V3_LAST_ACK_GRACE_MS = Date.now();
    v3HideCurtain(true);
  };

  const prevAckCheat = typeof window.acknowledgeCheatWarning === 'function' ? window.acknowledgeCheatWarning : null;
  window.acknowledgeCheatWarning = function () {
    const anom = v3ComputeViewportAnomaly();
    const hasFocus = typeof document.hasFocus !== 'function' ? true : document.hasFocus();
    if (!anom.blockView && !document.hidden && hasFocus) {
      V3_LAST_ACK_GRACE_MS = Date.now();
      v3HideCurtain(true);
    }
    if (prevAckCheat) return prevAckCheat.apply(this, arguments);
  };

  // Global Listeners (capture phase เพื่อจับให้ทันและครอบคลุมแม้ไฟล์เดิมต่างเวอร์ชัน)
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

  window.addEventListener('blur', function () {
    if (!v3EnsureSession() || v3IsSubmitting() || document.hidden) return;
    if (v3IsNativeSelectGraceActive()) return;
    const now = Date.now();
    if (EXAM_STATE.examLaunchedAtMs && now - EXAM_STATE.examLaunchedAtMs < CFG.LAUNCH_GRACE_MS) return;

    V3_BLUR_STARTED_AT = now;
    V3_LAST_BLUR_MS = now;
    const msg = v3IsMobileOrTouch()
      ? 'ตรวจพบการแตะสลับไปแอพซ้อนทับหรือแถบระบบ (Control Center / Slide Over / Pop-up)'
      : 'ตรวจพบการสลับโฟกัสออกจากหน้าต่างข้อสอบ';
    v3ShowCurtain(msg);

    setTimeout(function () {
      if (!v3IsExamActive() || v3IsSubmitting() || document.hidden || v3IsNativeSelectGraceActive()) return;
      if (typeof document.hasFocus === 'function' && document.hasFocus()) return;
      v3LogViolation(v3IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_BLUR', msg, { isPolling: false });
    }, CFG.BLUR_CONFIRM_DELAY_MS);
  }, true);

  window.addEventListener('focus', function () {
    if (!v3EnsureSession() || v3IsSubmitting()) return;
    const blurAt = V3_BLUR_STARTED_AT;
    V3_BLUR_STARTED_AT = 0;

    if (blurAt > 0 && !document.hidden && !v3IsNativeSelectGraceActive()) {
      const dur = Date.now() - blurAt;
      if (dur >= CFG.BLUR_MIN_PEEK_MS) {
        const msg = 'ตรวจพบการเปิดแอพซ้อนทับหรือสลับหน้าจอชั่วคราว (' + (Math.round(dur / 100) / 10) + ' วินาที)';
        v3ShowCurtain(msg);
        v3LogViolation(v3IsMobileOrTouch() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_BLUR', msg, { isPolling: false });
      }
    }
    // ไม่ซ่อนม่านอัตโนมัติ ถ้า V3_OVERLAY_LOCK เปิดอยู่ ต้องกดปุ่มยืนยันเอง
    v3ScheduleFastChecks();
  }, true);

  document.addEventListener('touchcancel', function () {
    if (!v3IsExamActive() || v3IsSubmitting()) return;
    V3_LAST_CANCEL_MS = Date.now();
    v3ScheduleFastChecks();
  }, true);

  document.addEventListener('pointercancel', function () {
    if (!v3IsExamActive() || v3IsSubmitting()) return;
    V3_LAST_CANCEL_MS = Date.now();
    v3ScheduleFastChecks();
  }, true);

  document.addEventListener('visibilitychange', function () {
    if (!v3EnsureSession() || v3IsSubmitting()) return;
    if (document.hidden) {
      V3_LAST_BLUR_MS = Date.now();
      v3ShowCurtain('ตรวจพบการสลับออกจากหน้าข้อสอบหรือพับหน้าต่างเบราว์เซอร์');
    } else {
      v3ScheduleFastChecks();
    }
  }, true);

  window.addEventListener('pagehide', function () {
    if (!v3IsExamActive() || v3IsSubmitting()) return;
    V3_LAST_BLUR_MS = Date.now();
    v3ShowCurtain('ตรวจพบการออกจากหน้าข้อสอบหรือสลับแอพ');
  }, true);

  document.addEventListener('freeze', function () {
    if (!v3IsExamActive() || v3IsSubmitting()) return;
    V3_LAST_BLUR_MS = Date.now();
    v3ShowCurtain('ตรวจพบหน้าข้อสอบถูกระบบพักการทำงานชั่วคราว');
  }, true);

  window.addEventListener('resize', v3HandleResize, true);
  window.addEventListener('orientationchange', function () {
    V3_ROTATION_GRACE_UNTIL = Date.now() + CFG.ROTATION_GRACE_MS;
    setTimeout(v3ResetBaseline, 500);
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
        print(f"[OK] อัปเดตบล็อก {SCRIPT_TAG_ID} เดิมในไฟล์แล้ว")
    else:
        body_match = list(re.finditer(r"</body>", content, re.IGNORECASE))
        if not body_match:
            raise RuntimeError(f"ไม่พบแท็ก </body> ในไฟล์ {SRC_FILE}")
        pos = body_match[-1].start()
        content = content[:pos] + "\n" + MOBILE_V3_SCRIPT + "\n" + content[pos:]
        print(f"[OK] แทรกบล็อก {SCRIPT_TAG_ID} ก่อน </body> เรียบร้อย")

    # ตรวจสอบความสมดุลเบื้องต้น
    assert content.count(f'id="{SCRIPT_TAG_ID}"') == 1, "พบ id สคริปต์ซ้ำผิดปกติ"

    OUT_FILE.write_text(content, encoding="utf-8")
    print(f"สำเร็จ! สร้างไฟล์ใหม่: {OUT_FILE} (จาก {SRC_FILE})")


if __name__ == "__main__":
    main()