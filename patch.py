import re
from pathlib import Path

SRC_FILE = Path("student.html")
OUT_FILE = Path("student_strict.html")


def find_js_function_span(text: str, func_name: str):
    """ค้นหาช่วง index (start, end) ของฟังก์ชัน JS โดยไล่วงเล็บแบบข้าม string/comment/template literal"""
    pat = re.compile(rf"(?m)^[ \t]*(?:async[ \t]+)?function[ \t]+{re.escape(func_name)}[ \t]*\(")
    m = pat.search(text)
    if not m:
        return None

    # ข้ามพารามิเตอร์ (...)
    i = m.end() - 1
    paren_depth = 0
    n = len(text)
    while i < n:
        ch = text[i]
        if ch == "(":
            paren_depth += 1
        elif ch == ")":
            paren_depth -= 1
            if paren_depth == 0:
                i += 1
                break
        i += 1

    # หา '{' เปิดตัวฟังก์ชัน
    while i < n and text[i] != "{":
        i += 1
    if i >= n:
        raise RuntimeError(f"ไม่พบ '{{' เปิดของฟังก์ชัน {func_name}")

    func_depth = 1
    i += 1
    mode = "code"  # code | single | double | template | line | block
    expr_brace_stack = []

    while i < n:
        ch = text[i]
        nxt = text[i + 1] if i + 1 < n else ""

        if mode == "code":
            if ch == "/" and nxt == "/":
                mode = "line"
                i += 2
                continue
            if ch == "/" and nxt == "*":
                mode = "block"
                i += 2
                continue
            if ch == "'":
                mode = "single"
                i += 1
                continue
            if ch == '"':
                mode = "double"
                i += 1
                continue
            if ch == "`":
                mode = "template"
                i += 1
                continue
            if ch == "{":
                if expr_brace_stack:
                    expr_brace_stack[-1] += 1
                else:
                    func_depth += 1
                i += 1
                continue
            if ch == "}":
                if expr_brace_stack:
                    if expr_brace_stack[-1] == 0:
                        expr_brace_stack.pop()
                        mode = "template"
                    else:
                        expr_brace_stack[-1] -= 1
                else:
                    func_depth -= 1
                    if func_depth == 0:
                        return (m.start(), i + 1)
                i += 1
                continue
            i += 1
        elif mode == "template":
            if ch == "\\":
                i += 2
                continue
            if ch == "`":
                mode = "code"
                i += 1
                continue
            if ch == "$" and nxt == "{":
                expr_brace_stack.append(0)
                mode = "code"
                i += 2
                continue
            i += 1
        elif mode == "single":
            if ch == "\\":
                i += 2
                continue
            if ch == "'":
                mode = "code"
            i += 1
        elif mode == "double":
            if ch == "\\":
                i += 2
                continue
            if ch == '"':
                mode = "code"
            i += 1
        elif mode == "line":
            if ch == "\n":
                mode = "code"
            i += 1
        elif mode == "block":
            if ch == "*" and nxt == "/":
                mode = "code"
                i += 2
                continue
            i += 1

    raise RuntimeError(f"ไม่พบ '}}' ปิดของฟังก์ชัน {func_name}")


def replace_js_function(text: str, func_name: str, new_code: str) -> str:
    span = find_js_function_span(text, func_name)
    if span is None:
        raise RuntimeError(f"ไม่พบฟังก์ชัน {func_name}() ในไฟล์ {SRC_FILE}")
    print(f"[OK] replace function {func_name}()")
    return text[:span[0]] + new_code.strip("\n") + text[span[1]:]


def remove_js_function_if_exists(text: str, func_name: str) -> str:
    span = find_js_function_span(text, func_name)
    if span is None:
        return text
    print(f"[CLEAN] remove old function {func_name}()")
    return text[:span[0]] + text[span[1]:]


def remove_js_object_decl_if_exists(text: str, var_name: str) -> str:
    pat = re.compile(rf"(?m)^[ \t]*(?:const|let|var)[ \t]+{re.escape(var_name)}[ \t]*=[ \t]*\{{")
    m = pat.search(text)
    if not m:
        return text
    depth = 1
    i = m.end()
    n = len(text)
    while i < n and depth > 0:
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
        i += 1
    while i < n and text[i] in " \t;":
        i += 1
    if i < n and text[i] == "\n":
        i += 1
    print(f"[CLEAN] remove old {var_name}")
    return text[:m.start()] + text[i:]


STRICT_CORE_BLOCK = r"""    /* ==================== STRICT_PROCTOR_V2 (จับย่อจอเล็กน้อย + แอปซ้อนทับ) ==================== */
    let STRICT_PROCTOR_INTERVAL = null;
    let IS_DRAGGING_CALC = false;
    let LAST_NATIVE_SELECT_MS = 0;
    let LAST_SCREEN_ANGLE = (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number')
      ? window.screen.orientation.angle
      : (typeof window.orientation === 'number' ? window.orientation : null);

    // ปรับเกณฑ์ความเข้มได้ตรงนี้ (หน่วย px / ms)
    const PROCTOR_STRICT_CONFIG = {
      DESKTOP_FS_SHRINK_W: 16,     // Desktop Fullscreen: ความกว้างหดได้ไม่เกิน 16px
      DESKTOP_FS_SHRINK_H: 48,     // Desktop Fullscreen: ความสูงหดได้ไม่เกิน 48px (เผื่อแถบเมนู macOS/รอยบาก)
      DESKTOP_WIN_SHRINK_W: 16,    // Desktop นอก Fullscreen: เทียบพื้นที่จอใช้งานได้จริง (availWidth)
      DESKTOP_WIN_SHRINK_H: 26,    // Desktop นอก Fullscreen: เทียบพื้นที่จอใช้งานได้จริง (availHeight)
      DESKTOP_MOVE_PX: 35,         // Desktop: ขยับหน้าต่างสอบหนีไปมุมเพื่อเปิดแอปซ้อนด้านหลัง
      MOBILE_WIDTH_LOST_PX: 24,    // iPad/มือถือ: แบ่งจอแนวนอน / Windowed App
      MOBILE_HEIGHT_LOST_PX: 170,  // iPad/มือถือ: แบ่งจอแนวตั้ง / Pop-up (เผื่อแถบ URL Safari หด-ขยาย ~120px)
      MOBILE_HEIGHT_INIT_PX: 240,  // iPad/มือถือ: กรณีเปิด Split Screen แนวตั้งค้างไว้ตั้งแต่ก่อนเริ่มสอบ
      ROTATION_GRACE_MS: 1800,     // ผ่อนผันระหว่างแอนิเมชันหมุนหน้าจอจริง
      ACK_GRACE_MS: 600,           // ลดช่วงผ่อนผันหลังกดรับทราบคำเตือน (เดิม 2200ms)
      NATIVE_SELECT_GRACE_MS: 800, // เฉพาะ <select> ข้อจับคู่/เรียงลำดับที่กำลังโฟกัสอยู่เท่านั้น
      PROCTOR_TICK_MS: 300         // ตรวจเข้มทุก 300ms (เดิม 1000ms)
    };

    function getCurrentScreenAngle() {
      if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') {
        return window.screen.orientation.angle;
      }
      if (typeof window.orientation === 'number') return window.orientation;
      return null;
    }

    function isRotationGraceActive() {
      return (Date.now() - LAST_ORIENTATION_CHANGE_MS) < PROCTOR_STRICT_CONFIG.ROTATION_GRACE_MS;
    }

    function isNativeSelectGraceActive() {
      const el = document.activeElement;
      if (!el || el.tagName !== 'SELECT') return false;
      return (Date.now() - LAST_NATIVE_SELECT_MS) < PROCTOR_STRICT_CONFIG.NATIVE_SELECT_GRACE_MS;
    }

    function isTextInputFocused() {
      const el = document.activeElement;
      if (!el) return false;
      return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || Boolean(el.isContentEditable);
    }

    function getEffectiveViewportSize() {
      const iw = window.innerWidth || 0;
      const ih = window.innerHeight || 0;
      const vv = window.visualViewport;
      const isPinchZoomed = Boolean(vv && vv.scale && vv.scale > 1.05);
      // ไม่ใช้ visualViewport ตอนผู้ใช้ซูมเข้า (pinch-zoom) เพื่อกันจับพลาดเวลาอ่านภาพโจทย์
      const effW = (!isPinchZoomed && vv && vv.width) ? Math.min(iw, Math.round(vv.width)) : iw;
      const effH = (!isPinchZoomed && vv && vv.height) ? Math.min(ih, Math.round(vv.height)) : ih;
      return { iw, ih, effW, effH };
    }

    function showFocusLossCurtain() {
      const el = document.getElementById('focusLossCurtain');
      if (el) el.classList.remove('hidden');
    }

    function hideFocusLossCurtain() {
      const el = document.getElementById('focusLossCurtain');
      if (el) el.classList.add('hidden');
    }

    function acknowledgeFocusLossCurtain() {
      try { window.focus(); } catch (_) { }
      if (!isExamActive()) {
        hideFocusLossCurtain();
        return;
      }
      const anomaly = computeViewportAnomaly();
      if (!document.hidden && (typeof document.hasFocus !== 'function' || document.hasFocus()) && !anomaly.blockView) {
        hideFocusLossCurtain();
      } else if (anomaly.violated) {
        recordCheatViolation(anomaly.code, anomaly.reason, { isPolling: false });
      }
    }

    function computeViewportAnomaly() {
      if (!isExamActive() || !EXAM_STATE) return { violated: false, blockView: false };
      const { iw, ih, effW, effH } = getEffectiveViewportSize();
      const ow = window.outerWidth || iw;
      const oh = window.outerHeight || ih;
      const availW = window.screen ? (window.screen.availWidth || window.screen.width || 0) : 0;
      const availH = window.screen ? (window.screen.availHeight || window.screen.height || 0) : 0;

      if (!isMobileOrTouchDevice()) {
        const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
        const fsLost = Boolean(EXAM_STATE.fullscreenSupported && !isFs);
        const baseW = Math.max(EXAM_STATE.initialWidth || 0, EXAM_STATE.maxKnownWidth || 0);
        const baseH = Math.max(EXAM_STATE.initialHeight || 0, EXAM_STATE.maxKnownHeight || 0);

        if (isFs) {
          const shrunkW = baseW > 0 && (baseW - iw) >= PROCTOR_STRICT_CONFIG.DESKTOP_FS_SHRINK_W;
          const shrunkH = baseH > 0 && (baseH - ih) >= PROCTOR_STRICT_CONFIG.DESKTOP_FS_SHRINK_H;
          if (shrunkW || shrunkH) {
            return {
              violated: true,
              blockView: true,
              fsLost,
              code: 'WINDOW_RESIZED',
              reason: `ตรวจพบการย่อขนาดหน้าต่างเต็มหน้าจอ (${iw}x${ih}px จากขนาดเดิม ${baseW}x${baseH}px)`
            };
          }
          return { violated: false, blockView: false, fsLost };
        }

        const notMaxW = availW > 0 && (availW - ow) >= PROCTOR_STRICT_CONFIG.DESKTOP_WIN_SHRINK_W;
        const notMaxH = availH > 0 && (availH - oh) >= PROCTOR_STRICT_CONFIG.DESKTOP_WIN_SHRINK_H;
        const shrunkW = (baseW > 0 && (baseW - iw) >= PROCTOR_STRICT_CONFIG.DESKTOP_WIN_SHRINK_W) || notMaxW;
        const shrunkH = (baseH > 0 && (baseH - ih) >= PROCTOR_STRICT_CONFIG.DESKTOP_WIN_SHRINK_H) || notMaxH;

        if (shrunkW || shrunkH) {
          return {
            violated: true,
            blockView: true,
            fsLost,
            code: 'WINDOW_RESIZED',
            reason: (notMaxW || notMaxH)
              ? `ตรวจพบหน้าต่างสอบไม่เต็มหน้าจอหรือถูกย่อขนาด (${ow}x${oh}px จากพื้นที่จอ ${availW}x${availH}px)`
              : `ตรวจพบการย่อขนาดหน้าต่างสอบ (${iw}x${ih}px จากขนาดเดิม ${baseW || availW}x${baseH || availH}px)`
          };
        }

        // กรณีขนาดหน้าต่างเท่าเดิมแต่ลากหน้าต่างหนีไปมุมเพื่อเปิดแอปซ้อนด้านหลัง
        const curX = typeof window.screenX === 'number' ? window.screenX : (window.screenLeft || 0);
        const curY = typeof window.screenY === 'number' ? window.screenY : (window.screenTop || 0);
        if (typeof EXAM_STATE.initialScreenX === 'number' && typeof EXAM_STATE.initialScreenY === 'number') {
          const moved = Math.abs(curX - EXAM_STATE.initialScreenX) >= PROCTOR_STRICT_CONFIG.DESKTOP_MOVE_PX
            || Math.abs(curY - EXAM_STATE.initialScreenY) >= PROCTOR_STRICT_CONFIG.DESKTOP_MOVE_PX;
          if (moved) {
            return {
              violated: true,
              blockView: true,
              fsLost,
              code: 'WINDOW_MOVED',
              reason: `ตรวจพบการเลื่อนตำแหน่งหน้าต่างสอบออกจากพื้นที่เต็มจอ (${curX},${curY})`
            };
          }
        }

        if (fsLost && EXAM_STATE.didEnterFullscreen) {
          return {
            violated: true,
            blockView: true,
            fsLost: true,
            code: 'EXIT_FULLSCREEN',
            reason: 'ออกจากโหมดเต็มหน้าจอ (กด ESC หรือย่อหน้าต่างสอบ)'
          };
        }
        return { violated: false, blockView: fsLost, fsLost };
      }

      // iPad / Tablet / Mobile
      const isLand = iw > ih;
      const expectedFullW = (availW && availH) ? (isLand ? Math.max(availW, availH) : Math.min(availW, availH)) : (EXAM_STATE.initialWidth || effW);
      const expectedFullH = (availW && availH) ? (isLand ? Math.min(availW, availH) : Math.max(availW, availH)) : (EXAM_STATE.initialHeight || effH);

      // อัปเดตฐานความสูงเมื่อแถบ URL Safari หดขึ้นเองในทิศทางจอเดิม
      if (effH > (EXAM_STATE.initialHeight || 0) && Math.abs(effW - (EXAM_STATE.initialWidth || effW)) < 20) {
        EXAM_STATE.initialHeight = effH;
      }

      const widthLostPx = expectedFullW - effW;
      if (widthLostPx >= PROCTOR_STRICT_CONFIG.MOBILE_WIDTH_LOST_PX) {
        return {
          violated: true,
          blockView: true,
          fsLost: false,
          code: 'SPLIT_SCREEN',
          reason: `ตรวจพบการแบ่งหน้าจอหรือย่อความกว้างหน้าต่าง (${effW}/${expectedFullW}px)`
        };
      }

      // แยกคีย์บอร์ดหน้าจอออกจาก Split Screen แนวตั้ง / แอปซ้อนทับบน-ล่าง
      if (!isTextInputFocused()) {
        const lostFromBaseline = (EXAM_STATE.initialHeight || expectedFullH) - effH;
        const lostFromScreen = expectedFullH - effH;
        if (
          lostFromBaseline >= PROCTOR_STRICT_CONFIG.MOBILE_HEIGHT_LOST_PX ||
          lostFromScreen >= PROCTOR_STRICT_CONFIG.MOBILE_HEIGHT_INIT_PX
        ) {
          return {
            violated: true,
            blockView: true,
            fsLost: false,
            code: 'SPLIT_SCREEN_VERTICAL',
            reason: `ตรวจพบการแบ่งหน้าจอแนวตั้งหรือเปิดแอปซ้อนทับหน้าจอ (ความสูงใช้งานเหลือ ${effH}px)`
          };
        }
      }

      return { violated: false, blockView: false, fsLost: false };
    }

    function runStrictProctorTick() {
      if (!isExamActive() || EXAM_STATE.isSubmitting) return;
      const now = Date.now();
      if (EXAM_STATE.examLaunchedAtMs && now - EXAM_STATE.examLaunchedAtMs < 1500) return;
      if (LAST_ACK_GRACE_MS && now - LAST_ACK_GRACE_MS < PROCTOR_STRICT_CONFIG.ACK_GRACE_MS) return;
      if (isRotationGraceActive()) return;

      const hasFocus = (typeof document.hasFocus !== 'function') ? true : document.hasFocus();
      const anomaly = computeViewportAnomaly();

      // 1. ตรวจจับหลุดโฟกัส / แอปอื่นเปิดซ้อนทับ (เครื่องคิดเลขในหน้าเว็บไม่ทำให้ hasFocus() เป็น false)
      if (!document.hidden && !hasFocus && !isNativeSelectGraceActive()) {
        showFocusLossCurtain();
        recordCheatViolation(
          isMobileOrTouchDevice() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_FOCUS_LOST',
          isMobileOrTouchDevice()
            ? 'ตรวจพบการเปิดหน้าต่างลอย (Slide Over / Pop-up) หรือแตะใช้งานแอปอื่นซ้อนทับ'
            : 'หน้าต่างสอบสูญเสียการโฟกัส (มีการเปิดแอปอื่นซ้อนทับหรือคลิกนอกหน้าต่าง)',
          { isPolling: true }
        );
      } else if (!document.hidden && hasFocus && !anomaly.blockView) {
        hideFocusLossCurtain();
      }

      // 2. ตรวจขนาดหน้าต่าง / Split Screen / ออกจาก Fullscreen ต่อเนื่องในรอบเดียวกัน (ไม่ return ก่อน)
      checkStrictViewportAnomaly(true, anomaly);

      // 3. ตรวจ Docked DevTools หรือแถบ AI Sidebar ด้านข้าง
      checkDockedDevToolsOrSidebar(true);

      // 4. ตรวจจับการต่อจอที่สองบนคอมพิวเตอร์
      if (!isMobileOrTouchDevice() && window.screen && window.screen.isExtended === true && !EXAM_STATE.reportedMultiScreen) {
        EXAM_STATE.reportedMultiScreen = true;
        recordCheatViolation('MULTI_MONITOR', 'ตรวจพบการเชื่อมต่อหน้าจอแสดงผลมากกว่า 1 จอระหว่างสอบ', { isPolling: true });
      }
    }

    function checkStrictViewportAnomaly(isPolling = false, cachedAnomaly = null) {
      if (!isExamActive() || EXAM_STATE.isSubmitting) return;
      const now = Date.now();
      if (isRotationGraceActive()) return;
      if (LAST_ACK_GRACE_MS && now - LAST_ACK_GRACE_MS < PROCTOR_STRICT_CONFIG.ACK_GRACE_MS) return;

      const anomaly = cachedAnomaly || computeViewportAnomaly();
      if (!isMobileOrTouchDevice()) {
        const fsCurtain = document.getElementById('fullscreenCurtain');
        if (fsCurtain) fsCurtain.classList.toggle('hidden', !anomaly.fsLost);
      }

      if (anomaly.blockView) {
        showFocusLossCurtain();
      }
      if (anomaly.violated) {
        recordCheatViolation(anomaly.code, anomaly.reason, { isPolling });
      }
    }"""


NEW_UPDATE_BASELINE = r"""    function updateViewportBaseline() {
      if (!EXAM_STATE) return;
      const { iw, ih } = getEffectiveViewportSize();
      EXAM_STATE.initialWidth = iw;
      EXAM_STATE.initialHeight = ih;
      EXAM_STATE.maxKnownWidth = Math.max(EXAM_STATE.maxKnownWidth || 0, iw);
      EXAM_STATE.maxKnownHeight = Math.max(EXAM_STATE.maxKnownHeight || 0, ih);
      EXAM_STATE.lastWidth = iw;
      EXAM_STATE.lastHeight = ih;
      EXAM_STATE.lastIsLandscape = iw > ih;
      EXAM_STATE.initialScreenX = typeof window.screenX === 'number' ? window.screenX : (window.screenLeft || 0);
      EXAM_STATE.initialScreenY = typeof window.screenY === 'number' ? window.screenY : (window.screenTop || 0);
      LAST_SCREEN_ANGLE = getCurrentScreenAngle();
    }"""


NEW_MARK_CALC = r"""    function markCalcInteraction() {
      LAST_CALC_INTERACTION_MS = Date.now();
    }"""


NEW_MARK_WIDGET = r"""    function markInteractiveWidgetUse() {
      LAST_NATIVE_SELECT_MS = Date.now();
    }"""


NEW_DEVTOOLS_CHECK = r"""    function isDockedDevToolsOpen() {
      if (!isExamActive() || isMobileOrTouchDevice()) return false;
      const widthGap = (window.outerWidth || window.innerWidth) - window.innerWidth;
      const heightGap = (window.outerHeight || window.innerHeight) - window.innerHeight;
      return widthGap > 110 || heightGap > 180;
    }"""


NEW_REENTER_FS = r"""    async function reEnterFullscreen() {
      await requestBrowserFullscreen();
      const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      const curtain = document.getElementById('fullscreenCurtain');
      if (isFs) {
        if (EXAM_STATE) {
          EXAM_STATE.didEnterFullscreen = true;
          updateViewportBaseline();
        }
        if (curtain) curtain.classList.add('hidden');
        if ((typeof document.hasFocus !== 'function' || document.hasFocus()) && !document.hidden) {
          hideFocusLossCurtain();
        }
      } else if (curtain) {
        curtain.classList.remove('hidden');
      }
    }"""


NEW_ACK_WARNING = r"""    async function acknowledgeCheatWarning() {
      LAST_ACK_GRACE_MS = Date.now();
      const modal = bootstrap.Modal.getInstance(document.getElementById('cheatWarningModal'));
      if (modal) modal.hide();

      if (EXAM_STATE && EXAM_STATE.fullscreenSupported && !(document.fullscreenElement || document.webkitFullscreenElement)) {
        await requestBrowserFullscreen();
        const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
        const curtain = document.getElementById('fullscreenCurtain');
        if (isFs) {
          EXAM_STATE.didEnterFullscreen = true;
          updateViewportBaseline();
          if (curtain) curtain.classList.add('hidden');
        } else if (curtain) {
          curtain.classList.remove('hidden');
        }
      }

      const anomaly = computeViewportAnomaly();
      if (!document.hidden && (typeof document.hasFocus !== 'function' || document.hasFocus()) && !anomaly.blockView) {
        hideFocusLossCurtain();
      }
    }"""


NEW_INIT_LISTENERS = r"""    function initAntiCheatListeners() {
      // บันทึกเฉพาะเวลาการเลื่อนอ่านโจทย์ (ไม่ปิดการตรวจจับ Split Screen แนวตั้ง)
      ['scroll', 'wheel'].forEach(evt => {
        window.addEventListener(evt, () => {
          LAST_SCROLL_OR_TOUCH_MS = Date.now();
        }, { passive: true, capture: true });
      });

      // อนุญาตการหมุนหน้าจอจริง (แนวตั้ง <-> แนวนอน) และรีเซ็ตฐานขนาดจอใหม่อย่างปลอดภัย
      const onOrientationChanged = () => {
        LAST_ORIENTATION_CHANGE_MS = Date.now();
        LAST_SCREEN_ANGLE = getCurrentScreenAngle();
        if (RESIZE_DEBOUNCE_TIMER) {
          clearTimeout(RESIZE_DEBOUNCE_TIMER);
          RESIZE_DEBOUNCE_TIMER = null;
        }
        const resetOrientationBaseline = () => {
          if (!EXAM_STATE) return;
          const { iw, ih } = getEffectiveViewportSize();
          const availW = window.screen ? (window.screen.availWidth || window.screen.width || 0) : 0;
          const availH = window.screen ? (window.screen.availHeight || window.screen.height || 0) : 0;
          const isLand = iw > ih;
          const expectedFullW = (availW && availH) ? (isLand ? Math.max(availW, availH) : Math.min(availW, availH)) : iw;
          // รีเซ็ตฐานเฉพาะเมื่อความกว้างหลังหมุนเต็มจอจริง (กันย่อหน้าต่างหลอกเป็นหมุนจอ)
          if (expectedFullW - iw < PROCTOR_STRICT_CONFIG.MOBILE_WIDTH_LOST_PX) {
            EXAM_STATE.initialWidth = iw;
            EXAM_STATE.initialHeight = ih;
            EXAM_STATE.maxKnownWidth = iw;
            EXAM_STATE.maxKnownHeight = ih;
            EXAM_STATE.lastWidth = iw;
            EXAM_STATE.lastHeight = ih;
            EXAM_STATE.lastIsLandscape = isLand;
            LAST_SCREEN_ANGLE = getCurrentScreenAngle();
            if (!document.hidden && (typeof document.hasFocus !== 'function' || document.hasFocus())) {
              hideFocusLossCurtain();
            }
          }
        };
        setTimeout(resetOrientationBaseline, 350);
        setTimeout(resetOrientationBaseline, 950);
        setTimeout(resetOrientationBaseline, 1500);
      };
      window.addEventListener('orientationchange', onOrientationChanged);
      if (window.screen && window.screen.orientation && window.screen.orientation.addEventListener) {
        window.screen.orientation.addEventListener('change', onOrientationChanged);
      }

      // 1. ตรวจจับการสลับแท็บ พับหน้าจอ หรือสลับแอป (บังโจทย์ทันทีที่ 0ms)
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          if (CURRENT_STUDENT && !IS_LOGGING_OUT) sendStudentSessionHeartbeat();
          if (isExamActive() && (typeof document.hasFocus !== 'function' || document.hasFocus())) {
            if (!computeViewportAnomaly().blockView) hideFocusLossCurtain();
          }
          return;
        }
        if (document.hidden && isExamActive()) {
          showFocusLossCurtain();
          setTimeout(() => {
            if (document.hidden && isExamActive()) {
              recordCheatViolation('TAB_SWITCH', 'สลับแท็บเบราว์เซอร์ พับหน้าจอ หรือสลับไปใช้งานแอปพลิเคชันอื่น');
            }
          }, 40);
        }
      });

      // 1b. เสริม pagehide สำหรับ iOS/iPadOS Safari เวลาปัดขึ้นสลับแอป
      window.addEventListener('pagehide', () => {
        if (isExamActive() && !EXAM_STATE.isSubmitting) {
          showFocusLossCurtain();
          recordCheatViolation('TAB_SWITCH', 'สลับออกจากหน้าข้อสอบหรือเปิดแอปพลิเคชันอื่น');
        }
      });

      // 2. ตรวจจับการหลุดโฟกัส / แอปอื่นเปิดซ้อนทับ (บังโจทย์ทันทีที่ 0ms โดยไม่ปล่อยช่องว่างเครื่องคิดเลข)
      window.addEventListener('blur', () => {
        IS_DRAGGING_CALC = false;
        if (!isExamActive() || EXAM_STATE.isSubmitting) return;
        if (isRotationGraceActive() || isNativeSelectGraceActive()) return;

        showFocusLossCurtain();
        setTimeout(() => {
          if (!isExamActive() || EXAM_STATE.isSubmitting || document.hidden) return;
          if (typeof document.hasFocus === 'function' && document.hasFocus()) return;
          if (isRotationGraceActive() || isNativeSelectGraceActive()) return;
          showFocusLossCurtain();
          recordCheatViolation(
            'WINDOW_BLUR',
            'คลิกออกจากหน้าต่างสอบ สลับโปรแกรม หรือเปิดแอปพลิเคชันอื่นซ้อนทับ'
          );
        }, 40);
      });

      window.addEventListener('focus', () => {
        if (isExamActive() && !document.hidden) {
          if (!computeViewportAnomaly().blockView) hideFocusLossCurtain();
        }
      });

      // 3. ตรวจจับการออกจากโหมดเต็มหน้าจอ (Fullscreen Exit — เฉพาะคอมพิวเตอร์)
      const onFsChange = () => {
        if (!isExamActive() || isMobileOrTouchDevice() || EXAM_STATE.isSubmitting) return;
        const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
        const fsCurtain = document.getElementById('fullscreenCurtain');
        if (isFs) {
          EXAM_STATE.didEnterFullscreen = true;
          if (fsCurtain) fsCurtain.classList.add('hidden');
          updateViewportBaseline();
          if (typeof document.hasFocus !== 'function' || document.hasFocus()) {
            hideFocusLossCurtain();
          }
        } else if (EXAM_STATE.fullscreenSupported) {
          if (fsCurtain) fsCurtain.classList.remove('hidden');
          showFocusLossCurtain();
          if (EXAM_STATE.didEnterFullscreen) {
            recordCheatViolation('EXIT_FULLSCREEN', 'ออกจากโหมดเต็มหน้าจอ (กด ESC หรือย่อหน้าต่างสอบ)');
          }
        }
      };
      document.addEventListener('fullscreenchange', onFsChange);
      document.addEventListener('webkitfullscreenchange', onFsChange);

      // 4. ตรวจจับการย่อหน้าต่างหรือแบ่งหน้าจอ (รวม visualViewport บน iPad/Android)
      const onViewportResize = () => {
        if (!isExamActive() || EXAM_STATE.isSubmitting) return;
        const { iw, ih, effW, effH } = getEffectiveViewportSize();
        const now = Date.now();
        const curIsLandscape = iw > ih;
        const curAngle = getCurrentScreenAngle();
        const angleChanged = curAngle !== null && LAST_SCREEN_ANGLE !== null && curAngle !== LAST_SCREEN_ANGLE;

        if (isMobileOrTouchDevice()) {
          const availW = window.screen ? (window.screen.availWidth || window.screen.width || 0) : 0;
          const availH = window.screen ? (window.screen.availHeight || window.screen.height || 0) : 0;
          const expectedW = (availW && availH) ? (curIsLandscape ? Math.max(availW, availH) : Math.min(availW, availH)) : effW;
          const isRealOrientationFlip = angleChanged || (
            curAngle === null &&
            typeof EXAM_STATE.lastIsLandscape === 'boolean' &&
            curIsLandscape !== EXAM_STATE.lastIsLandscape &&
            Math.abs(effW - expectedW) < 40
          );
          if (isRealOrientationFlip && Math.abs(effW - expectedW) < 40) {
            LAST_ORIENTATION_CHANGE_MS = now;
            LAST_SCREEN_ANGLE = curAngle;
            EXAM_STATE.lastIsLandscape = curIsLandscape;
            EXAM_STATE.initialWidth = effW;
            EXAM_STATE.initialHeight = effH;
            EXAM_STATE.maxKnownWidth = effW;
            EXAM_STATE.maxKnownHeight = effH;
            EXAM_STATE.lastWidth = effW;
            EXAM_STATE.lastHeight = effH;
            return;
          }

          // ข้ามเฉพาะตอนความกว้างยังเต็มจอและสูงเปลี่ยนเล็กน้อยจากแถบ URL Safari (<150px)
          const widthLost = expectedW - effW;
          const heightDrop = (EXAM_STATE.initialHeight || effH) - effH;
          if (widthLost < PROCTOR_STRICT_CONFIG.MOBILE_WIDTH_LOST_PX && heightDrop < 150) {
            EXAM_STATE.lastWidth = effW;
            EXAM_STATE.lastHeight = effH;
            return;
          }
        }

        EXAM_STATE.lastWidth = effW;
        EXAM_STATE.lastHeight = effH;

        if (RESIZE_DEBOUNCE_TIMER) clearTimeout(RESIZE_DEBOUNCE_TIMER);
        RESIZE_DEBOUNCE_TIMER = setTimeout(() => {
          checkStrictViewportAnomaly(false);
          checkDockedDevToolsOrSidebar(false);
        }, 120);
      };
      window.addEventListener('resize', onViewportResize);
      if (window.visualViewport && window.visualViewport.addEventListener) {
        window.visualViewport.addEventListener('resize', onViewportResize);
      }

      // 5. ตรวจจับการเลื่อนเมาส์ออกนอกหน้าต่างจนเสียโฟกัส (Desktop)
      document.documentElement.addEventListener('mouseleave', () => {
        if (!isExamActive() || isMobileOrTouchDevice() || EXAM_STATE.isSubmitting) return;
        setTimeout(() => {
          if (!isExamActive() || EXAM_STATE.isSubmitting || isRotationGraceActive() || isNativeSelectGraceActive()) return;
          if (!document.hasFocus() || document.hidden) {
            showFocusLossCurtain();
            recordCheatViolation('POINTER_LEFT_WINDOW', 'เลื่อนเมาส์ออกนอกพื้นที่หน้าต่างข้อสอบไปใช้งานส่วนอื่น');
          }
        }, 120);
      });

      // 6. ป้องกันคลิกขวา คัดลอก ตัด วาง ลากข้อความ (ยกเว้นเครื่องคิดเลข, กล่องกรอกคำตอบ และการลากข้อเรียงลำดับ)
      ['contextmenu', 'copy', 'cut', 'paste', 'dragstart', 'selectstart'].forEach(evtName => {
        document.addEventListener(evtName, (e) => {
          if (!isExamActive()) return;
          if (isCalculatorTarget(e.target)) return;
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
    }"""


def ensure_focus_loss_curtain_html(content: str) -> str:
    if 'id="focusLossCurtain"' in content:
        print("[SKIP] #focusLossCurtain มีอยู่แล้ว")
        return content

    pat = re.compile(
        r'(<!-- ม่านบังหน้าจอเมื่อออกจากโหมดเต็มหน้าจอ -->[\s\S]*?<div id="fullscreenCurtain"[\s\S]*?onclick="reEnterFullscreen\(\)"[\s\S]*?</div>\s*</div>)'
    )
    m = pat.search(content)
    if not m:
        raise RuntimeError("ไม่พบ #fullscreenCurtain ในไฟล์เพื่อแทรก #focusLossCurtain")

    curtain_html = """

    <!-- ม่านบังโจทย์ทันทีเมื่อหน้าต่างสอบเสียโฟกัส ย่อหน้าต่าง หรือมีแอปอื่นเปิดซ้อนทับ -->
    <div id="focusLossCurtain" class="fullscreen-curtain hidden" style="z-index:2045;">
      <div style="max-width:460px;">
        <div class="text-danger mb-3" style="font-size:3rem;"><i class="bi bi-eye-slash-fill"></i></div>
        <h4 class="fw-bold mb-2">ซ่อนข้อสอบชั่วคราว (หน้าต่างสอบหลุดโฟกัส/ถูกย่อ)</h4>
        <p class="text-light opacity-75 small mb-4">
          ระบบตรวจพบการย่อหน้าต่าง แบ่งหน้าจอ หรือเปิดแอปพลิเคชันอื่นซ้อนทับ
          จึงซ่อนเนื้อหาข้อสอบทันทีและบันทึกพฤติกรรมนี้ส่งครูผู้สอนแล้ว
        </p>
        <button class="btn btn-warning fw-bold px-4 py-2 rounded-3 text-dark" onclick="acknowledgeFocusLossCurtain()">
          <i class="bi bi-arrow-return-left me-1"></i> ขยายเต็มจอและกลับมาทำข้อสอบต่อ
        </button>
      </div>
    </div>"""
    print("[OK] เพิ่ม #focusLossCurtain HTML")
    return content[:m.end()] + curtain_html + content[m.end():]


def ensure_fast_interval_and_cleanup(content: str) -> str:
    # 1) ตั้ง STRICT_PROCTOR_INTERVAL = 300ms
    if "STRICT_PROCTOR_INTERVAL = setInterval(" in content:
        content, c = re.subn(
            r"(STRICT_PROCTOR_INTERVAL\s*=\s*setInterval\([\s\S]*?,\s*)\d+(\s*\);)",
            r"\g<1>PROCTOR_STRICT_CONFIG.PROCTOR_TICK_MS\2",
            content,
            count=1,
        )
        print(f"[OK] อัปเดต STRICT_PROCTOR_INTERVAL ({c} จุด)")
    else:
        pat_timer = re.compile(
            r"(?P<ind>[ \t]*)if \(TIMER_INTERVAL\) clearInterval\(TIMER_INTERVAL\);\s*\n"
            r"[ \t]*updateTimerDisplay\(\);\s*\n"
            r"[ \t]*TIMER_INTERVAL = setInterval\(\(\) => \{\s*\n"
            r"[ \t]*updateTimerDisplay\(\);\s*\n"
            r"[ \t]*if \(typeof runStrictProctorTick === 'function'\) \{\s*\n"
            r"[ \t]*runStrictProctorTick\(\);\s*\n"
            r"[ \t]*\}\s*\n"
            r"[ \t]*\}, 1000\);"
        )
        m = pat_timer.search(content)
        if not m:
            raise RuntimeError("ไม่พบบล็อก TIMER_INTERVAL ใน launchExamWorkspace()")
        ind = m.group("ind")
        new_timer = (
            f"{ind}if (TIMER_INTERVAL) clearInterval(TIMER_INTERVAL);\n"
            f"{ind}updateTimerDisplay();\n"
            f"{ind}TIMER_INTERVAL = setInterval(() => {{\n"
            f"{ind}  updateTimerDisplay();\n"
            f"{ind}}}, 1000);\n\n"
            f"{ind}if (STRICT_PROCTOR_INTERVAL) clearInterval(STRICT_PROCTOR_INTERVAL);\n"
            f"{ind}STRICT_PROCTOR_INTERVAL = setInterval(() => {{\n"
            f"{ind}  if (typeof runStrictProctorTick === 'function') {{\n"
            f"{ind}    runStrictProctorTick();\n"
            f"{ind}  }}\n"
            f"{ind}}}, PROCTOR_STRICT_CONFIG.PROCTOR_TICK_MS);"
        )
        content = content[:m.start()] + new_timer + content[m.end():]
        print("[OK] แยก STRICT_PROCTOR_INTERVAL ทุก 300ms")

    # 2) ล้าง STRICT_PROCTOR_INTERVAL ใน stopExamTimers()
    if "clearInterval(STRICT_PROCTOR_INTERVAL)" not in content:
        pat_res = re.compile(
            r"(?m)^(?P<ind>[ \t]*)if \(RESIZE_DEBOUNCE_TIMER\) \{ clearTimeout\(RESIZE_DEBOUNCE_TIMER\); RESIZE_DEBOUNCE_TIMER = null; \}$"
        )
        content, c = pat_res.subn(
            lambda m: m.group(0) + f"\n{m.group('ind')}if (STRICT_PROCTOR_INTERVAL) {{ clearInterval(STRICT_PROCTOR_INTERVAL); STRICT_PROCTOR_INTERVAL = null; }}",
            content,
            count=1,
        )
        if c != 1:
            raise RuntimeError("ไม่พบตำแหน่งล้าง RESIZE_DEBOUNCE_TIMER ใน stopExamTimers()")
        print("[OK] เพิ่ม clearInterval(STRICT_PROCTOR_INTERVAL)")

    # 3) ซ่อน #focusLossCurtain ทุกจุดที่ซ่อน #fullscreenCurtain
    if "const focusCurtain = document.getElementById('focusLossCurtain');" not in content:
        pat_hide = re.compile(
            r"^(?P<ind>[ \t]*)const[ \t]+curtain[ \t]*=[ \t]*document\.getElementById\(['\"]fullscreenCurtain['\"]\);[ \t]*\n"
            r"[ \t]*if[ \t]*\(curtain\)[ \t]*curtain\.classList\.add\(['\"]hidden['\"]\);[ \t]*$",
            re.MULTILINE,
        )
        content, hc = pat_hide.subn(
            lambda m: m.group(0) + f"\n{m.group('ind')}const focusCurtain = document.getElementById('focusLossCurtain');\n{m.group('ind')}if (focusCurtain) focusCurtain.classList.add('hidden');",
            content,
        )
        print(f"[OK] เพิ่มการซ่อน #focusLossCurtain ({hc} จุด)")

    return content


def main():
    if not SRC_FILE.exists():
        raise FileNotFoundError(f"ไม่พบไฟล์ {SRC_FILE.resolve()}")

    raw = SRC_FILE.read_text(encoding="utf-8-sig")
    newline = "\r\n" if "\r\n" in raw else "\n"
    content = raw.replace("\r\n", "\n")

    # 1) HTML ม่านบังข้อสอบ
    content = ensure_focus_loss_curtain_html(content)

    # 2) ลบ ontouchstart ซ้ำบน #floatingCalc (ถ้ามี)
    content = re.sub(
        r'(<div\s+id="floatingCalc"[^>]*?ontouchstart="markCalcInteraction\(\)")\s+ontouchstart="markCalcInteraction\(\)"',
        r"\1",
        content,
    )

    # 3) ล้างตัวแปร/ฟังก์ชันเก่าจาก patch.py หรือ fix_exceptions.py เพื่อไม่ให้ชื่อซ้ำ
    content = re.sub(r"(?m)^[ \t]*let[ \t]+STRICT_PROCTOR_INTERVAL[ \t]*=[ \t]*null;[ \t]*\n?", "", content)
    content = re.sub(r"(?m)^[ \t]*let[ \t]+IS_DRAGGING_CALC[ \t]*=[\s\S]*?;[ \t]*\n?", "", content)
    content = re.sub(r"(?m)^[ \t]*let[ \t]+LAST_NATIVE_SELECT_MS[ \t]*=[\s\S]*?;[ \t]*\n?", "", content)
    content = re.sub(r"(?m)^[ \t]*let[ \t]+LAST_SCREEN_ANGLE[ \t]*=[\s\S]*?;[ \t]*\n?", "", content)
    content = remove_js_object_decl_if_exists(content, "PROCTOR_STRICT_CONFIG")
    for old_fn in [
        "getCurrentScreenAngle",
        "isCalcGraceActive",
        "isRotationGraceActive",
        "isNativeSelectGraceActive",
        "isTextInputFocused",
        "getEffectiveViewportSize",
        "showFocusLossCurtain",
        "hideFocusLossCurtain",
        "acknowledgeFocusLossCurtain",
        "computeViewportAnomaly",
    ]:
        content = remove_js_function_if_exists(content, old_fn)

    # 4) ลบฟังก์ชัน checkStrictViewportAnomaly เดิมออก แล้วแทนที่ runStrictProctorTick ด้วยชุด STRICT_CORE_BLOCK
    content = remove_js_function_if_exists(content, "checkStrictViewportAnomaly")
    content = replace_js_function(content, "runStrictProctorTick", STRICT_CORE_BLOCK)

    # 5) แทนที่ฟังก์ชันที่เกี่ยวข้องทั้งหมดให้ใช้ตรรกะเดียวกัน
    content = replace_js_function(content, "markCalcInteraction", NEW_MARK_CALC)
    if find_js_function_span(content, "markInteractiveWidgetUse") is not None:
        content = replace_js_function(content, "markInteractiveWidgetUse", NEW_MARK_WIDGET)
    else:
        pat_other_widget = re.compile(
            r"\b(?:function[ \t]+markInteractiveWidgetUse[ \t]*\(|"
            r"(?:const|let|var)[ \t]+markInteractiveWidgetUse[ \t]*=|"
            r"window\.markInteractiveWidgetUse[ \t]*=)"
        )
        m_other_widget = pat_other_widget.search(content)
        if m_other_widget:
            ls = content.rfind("\n", 0, m_other_widget.start()) + 1
            le = content.find("\n", m_other_widget.end())
            found_line = content[ls : le if le != -1 else len(content)].strip()
            raise RuntimeError(f"พบ markInteractiveWidgetUse ในรูปแบบอื่น กรุณาส่งบรรทัดนี้มาดู: {found_line}")
        elif "markInteractiveWidgetUse(" in content:
            # ยังมีการเรียกใช้ในข้อจับคู่/เรียงลำดับ แต่ไม่มีตัวฟังก์ชัน -> แทรกต่อท้าย markCalcInteraction() กัน ReferenceError
            calc_span = find_js_function_span(content, "markCalcInteraction")
            if calc_span is None:
                raise RuntimeError("ไม่พบ markCalcInteraction() สำหรับแทรก markInteractiveWidgetUse()")
            content = content[:calc_span[1]] + "\n\n" + NEW_MARK_WIDGET + content[calc_span[1]:]
            print("[OK] insert function markInteractiveWidgetUse() หลัง markCalcInteraction()")
        else:
            print("[SKIP] ไม่พบทั้งการประกาศและการเรียก markInteractiveWidgetUse()")
    content = replace_js_function(content, "updateViewportBaseline", NEW_UPDATE_BASELINE)
    content = replace_js_function(content, "isDockedDevToolsOpen", NEW_DEVTOOLS_CHECK)
    content = replace_js_function(content, "reEnterFullscreen", NEW_REENTER_FS)
    content = replace_js_function(content, "acknowledgeCheatWarning", NEW_ACK_WARNING)
    content = replace_js_function(content, "initAntiCheatListeners", NEW_INIT_LISTENERS)

    # 6) อัปเดตความถี่การตรวจเป็น 300ms + cleanup + ซ่อนม่านทุกจุด
    content = ensure_fast_interval_and_cleanup(content)

    # 7) ปรับค่าเริ่มต้นของ initialScreenX / initialScreenY และอัปเดตเวอร์ชันในโค้ด
    OUT_FILE.write_text(content.replace("\n", newline), encoding="utf-8")
    print(f"\nสำเร็จ! สร้างไฟล์ใหม่: {OUT_FILE} ({content.count(chr(10)) + 1} บรรทัด)")
    print("กรุณาทดสอบ student_strict.html บนทั้ง Desktop และ iPad/มือถือ ก่อนสำรองและเปลี่ยนชื่อทับ student.html")


if __name__ == "__main__":
    main()