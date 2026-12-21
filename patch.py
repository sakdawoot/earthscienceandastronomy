import re
from pathlib import Path

SRC_FILE = Path("student.html")
OUT_FILE = Path("student_fixed.html")


def sub_once(content: str, name: str, pattern: str, replacement: str, flags: int = 0) -> str:
    pat = re.compile(pattern, flags)
    matches = list(pat.finditer(content))
    if len(matches) != 1:
        raise RuntimeError(f"[{name}] พบ {len(matches)} ตำแหน่ง (ต้องพบ 1 ตำแหน่งพอดี) — ยกเลิกการแก้ไข")
    print(f"[OK] {name}")
    return pat.sub(lambda _: replacement, content, count=1)


def main():
    if not SRC_FILE.exists():
        raise FileNotFoundError(f"ไม่พบไฟล์ {SRC_FILE.resolve()}")

    raw = SRC_FILE.read_text(encoding="utf-8-sig")
    newline = "\r\n" if "\r\n" in raw else "\n"
    content = raw.replace("\r\n", "\n")

    if "function isCalcGraceActive()" in content:
        raise RuntimeError("ไฟล์นี้ถูกแพตช์ด้วย fix_exceptions.py ไปแล้ว")

    # 1) ลบ ontouchstart ซ้ำและเพิ่ม onpointerdown บน #floatingCalc
    content = sub_once(
        content,
        "calc_panel_events",
        r'(<div\s+id="floatingCalc"[^>]*?)\s+onmousedown="markCalcInteraction\(\)"\s+ontouchstart="markCalcInteraction\(\)"(?:\s+ontouchstart="markCalcInteraction\(\)")?',
        r'<div id="floatingCalc" class="fx350-panel hidden" onpointerdown="markCalcInteraction()" onmousedown="markCalcInteraction()" ontouchstart="markCalcInteraction()"',
    )

    # 2) เพิ่ม onpointerdown / onmousedown / ontouchstart บนปุ่ม toggleCalculator() (รวมปุ่มบนแถบหัว)
    def _patch_calc_btn(m: re.Match) -> str:
        tag = m.group(1)
        if "onpointerdown=" in tag:
            return tag
        return (
            tag
            + ' onpointerdown="markCalcInteraction()"'
            + ' onmousedown="markCalcInteraction()"'
            + ' ontouchstart="markCalcInteraction()"'
        )

    content, btn_cnt = re.subn(
        r'(<button\b[^>]*?onclick="toggleCalculator\(\)")',
        _patch_calc_btn,
        content,
    )
    if btn_cnt == 0:
        raise RuntimeError("[calc_toggle_buttons] ไม่พบปุ่ม toggleCalculator()")
    print(f"[OK] calc_toggle_buttons (อัปเดต {btn_cnt} ปุ่ม)")

    # 3) เพิ่มตัวแปรและฟังก์ชันช่วยแยกกรณีเครื่องคิดเลข / หมุนหน้าจอ / เลื่อนหน้าจอ
    content = sub_once(
        content,
        "add_grace_helpers",
        r"function markCalcInteraction\(\) \{\s*\n[ \t]*LAST_CALC_INTERACTION_MS = Date\.now\(\);\s*\n[ \t]*\}",
        """let IS_DRAGGING_CALC = false;
    let LAST_SCREEN_ANGLE = (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number')
      ? window.screen.orientation.angle
      : (typeof window.orientation === 'number' ? window.orientation : null);

    function getCurrentScreenAngle() {
      if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') {
        return window.screen.orientation.angle;
      }
      if (typeof window.orientation === 'number') return window.orientation;
      return null;
    }

    function markCalcInteraction() {
      LAST_CALC_INTERACTION_MS = Date.now();
    }

    function isCalcGraceActive() {
      if (IS_DRAGGING_CALC) return true;
      if (Date.now() - LAST_CALC_INTERACTION_MS < 2000) return true;
      const calcEl = document.getElementById('floatingCalc');
      if (calcEl && !calcEl.classList.contains('hidden')) {
        if (isCalculatorTarget(document.activeElement)) return true;
      }
      return false;
    }

    function isRotationGraceActive() {
      return (Date.now() - LAST_ORIENTATION_CHANGE_MS) < 2500;
    }""",
    )

    # 4) ผูกสถานะ IS_DRAGGING_CALC ใน initFx350Draggable() และรองรับ touchcancel
    content = sub_once(
        content,
        "calc_drag_start",
        r"(const onStart = \(cx, cy\) => \{[\s\S]*?)dragging = true;",
        None,  # จัดการด้านล่างด้วยฟังก์ชันแทนที่เพื่อคงกลุ่มจับ
    ) if False else content

    pat_drag_start = re.compile(r"(const onStart = \(cx, cy\) => \{[\s\S]*?)dragging = true;")
    m_ds = list(pat_drag_start.finditer(content))
    if len(m_ds) != 1:
        raise RuntimeError(f"[calc_drag_start] พบ {len(m_ds)} ตำแหน่ง")
    content = pat_drag_start.sub(lambda m: m.group(1) + "dragging = true;\n        IS_DRAGGING_CALC = true;", content, count=1)
    print("[OK] calc_drag_start")

    content = sub_once(
        content,
        "calc_drag_end",
        r"if \(dragging\) \{\s*\n[ \t]*dragging = false;\s*\n[ \t]*markCalcInteraction\(\);\s*\n[ \t]*\}",
        """if (dragging) {
          dragging = false;
          IS_DRAGGING_CALC = false;
          markCalcInteraction();
        }""",
    )

    content = sub_once(
        content,
        "calc_touchcancel",
        r"window\.addEventListener\('touchend', onEnd\);",
        "window.addEventListener('touchend', onEnd);\n      window.addEventListener('touchcancel', onEnd);",
    )

    # 5) ปรับ PROCTOR_STRICT_CONFIG (เฉพาะกรณีไฟล์ผ่าน patch.py มาแล้ว)
    if "const PROCTOR_STRICT_CONFIG = {" in content:
        content = re.sub(r"DESKTOP_FS_SHRINK_H:\s*\d+", "DESKTOP_FS_SHRINK_H: 65", content, count=1)
        content = re.sub(r"MOBILE_WIDTH_LOST_PX:\s*\d+", "MOBILE_WIDTH_LOST_PX: 45", content, count=1)
        content = re.sub(r"CALC_BLUR_GRACE_MS:\s*\d+", "CALC_BLUR_GRACE_MS: 2000", content, count=1)
        print("[OK] relax_proctor_strict_config (พบไฟล์ที่ผ่าน patch.py แล้ว)")
    else:
        print("[INFO] ไม่พบ PROCTOR_STRICT_CONFIG (ใช้ student.html รุ่นเดิม)")

    # 6) ขยายเวลาพักหลังหมุนหน้าจอจาก 1400ms เป็น isRotationGraceActive() (2500ms)
    content, rot_cnt = re.subn(
        r"(?:now|blurAt|Date\.now\(\))\s*-\s*LAST_ORIENTATION_CHANGE_MS\s*<\s*1400",
        "isRotationGraceActive()",
        content,
    )
    if rot_cnt == 0:
        raise RuntimeError("[rotation_grace_replace] ไม่พบเงื่อนไข LAST_ORIENTATION_CHANGE_MS < 1400")
    print(f"[OK] rotation_grace_replace (อัปเดต {rot_cnt} จุด)")

    # 7) ใช้ isCalcGraceActive() ใน runStrictProctorTick และ blur listener
    content, calc_gt_cnt = re.subn(
        r"now\s*-\s*LAST_CALC_INTERACTION_MS\s*>\s*(?:800|PROCTOR_STRICT_CONFIG\.CALC_BLUR_GRACE_MS)",
        "!isCalcGraceActive()",
        content,
    )
    if calc_gt_cnt == 0:
        raise RuntimeError("[calc_tick_grace] ไม่พบเงื่อนไขผ่อนผันเครื่องคิดเลขใน runStrictProctorTick")
    print(f"[OK] calc_tick_grace (อัปเดต {calc_gt_cnt} จุด)")

    content = re.sub(
        r"blurAt\s*-\s*LAST_CALC_INTERACTION_MS\s*>=\s*PROCTOR_STRICT_CONFIG\.CALC_BLUR_GRACE_MS",
        "!isCalcGraceActive()",
        content,
    )
    content = re.sub(
        r"Date\.now\(\)\s*-\s*LAST_CALC_INTERACTION_MS\s*<\s*(?:600|PROCTOR_STRICT_CONFIG\.CALC_BLUR_GRACE_MS)",
        "isCalcGraceActive()",
        content,
    )
    content = sub_once(
        content,
        "blur_outer_guard",
        r"const blurAt = Date\.now\(\);\s*\n[ \t]*if \(isRotationGraceActive\(\)\) return;",
        "const blurAt = Date.now();\n        if (isRotationGraceActive() || isCalcGraceActive()) return;",
    )

    # 8) ปิดการตรวจจับ SPLIT_SCREEN_VERTICAL (ความสูงเปลี่ยนตอนเลื่อนจอ / แถบ URL Safari / คีย์บอร์ด)
    content = sub_once(
        content,
        "disable_split_screen_vertical",
        r"\}\s*else\s+if\s*\(\s*heightLostPx\s*>=[^;]*\{\s*recordCheatViolation\(\s*'SPLIT_SCREEN_VERTICAL'[\s\S]*?\{\s*isPolling\s*\}\s*\);\s*\}",
        "}",
    )

    # 9) ปรับ onOrientationChanged ให้รีเซ็ตฐานความกว้าง-ความสูงหลายจังหวะและซ่อนม่าน focusชั่วคราว
    content = sub_once(
        content,
        "improve_orientation_handler",
        r"const onOrientationChanged = \(\) => \{[\s\S]*?\n[ \t]*\};\n[ \t]*window\.addEventListener\('orientationchange', onOrientationChanged\);",
        """const onOrientationChanged = () => {
        LAST_ORIENTATION_CHANGE_MS = Date.now();
        LAST_SCREEN_ANGLE = getCurrentScreenAngle();
        if (RESIZE_DEBOUNCE_TIMER) {
          clearTimeout(RESIZE_DEBOUNCE_TIMER);
          RESIZE_DEBOUNCE_TIMER = null;
        }
        if (typeof hideFocusLossCurtain === 'function') hideFocusLossCurtain();
        const resetOrientationBaseline = () => {
          if (!EXAM_STATE) return;
          EXAM_STATE.initialWidth = window.innerWidth;
          EXAM_STATE.initialHeight = window.innerHeight;
          EXAM_STATE.maxKnownWidth = window.innerWidth;
          EXAM_STATE.maxKnownHeight = window.innerHeight;
          EXAM_STATE.lastWidth = window.innerWidth;
          EXAM_STATE.lastHeight = window.innerHeight;
          EXAM_STATE.lastIsLandscape = window.innerWidth > window.innerHeight;
          LAST_SCREEN_ANGLE = getCurrentScreenAngle();
        };
        resetOrientationBaseline();
        setTimeout(resetOrientationBaseline, 500);
        setTimeout(resetOrientationBaseline, 1200);
      };
      window.addEventListener('orientationchange', onOrientationChanged);""",
    )

    # 10) ปรับ resize listener: ยอมให้หมุนจอจริง (angle เปลี่ยน หรือความกว้างใกล้เคียงจอเต็ม ±120px)
    content = sub_once(
        content,
        "improve_resize_orientation",
        r"const curIsLandscape = curW > curH;\s*\n[ \t]*if \(isMobileOrTouchDevice\(\) && typeof EXAM_STATE\.lastIsLandscape === 'boolean' && curIsLandscape !== EXAM_STATE\.lastIsLandscape\) \{[\s\S]*?\n[ \t]*return;\n[ \t]*\}\n[ \t]*\}",
        """const curIsLandscape = curW > curH;
        const curAngle = getCurrentScreenAngle();
        const angleChanged = curAngle !== null && LAST_SCREEN_ANGLE !== null && curAngle !== LAST_SCREEN_ANGLE;
        if (isMobileOrTouchDevice() && (angleChanged || (typeof EXAM_STATE.lastIsLandscape === 'boolean' && curIsLandscape !== EXAM_STATE.lastIsLandscape))) {
          const sw = window.screen ? (window.screen.availWidth || window.screen.width || 0) : 0;
          const sh = window.screen ? (window.screen.availHeight || window.screen.height || 0) : 0;
          const expectedW = (sw && sh) ? (curIsLandscape ? Math.max(sw, sh) : Math.min(sw, sh)) : curW;
          if (angleChanged || Math.abs(curW - expectedW) < 120) {
            LAST_ORIENTATION_CHANGE_MS = now;
            LAST_SCREEN_ANGLE = curAngle;
            EXAM_STATE.lastIsLandscape = curIsLandscape;
            EXAM_STATE.initialWidth = curW;
            EXAM_STATE.initialHeight = curH;
            EXAM_STATE.maxKnownWidth = curW;
            EXAM_STATE.maxKnownHeight = curH;
            EXAM_STATE.lastWidth = curW;
            EXAM_STATE.lastHeight = curH;
            if (typeof hideFocusLossCurtain === 'function') hideFocusLossCurtain();
            return;
          }
        }""",
    )

    # 11) ข้าม resize บน iPad/มือถือ ทุกกรณีที่ความกว้างยังเต็มจอ (กันแถบ Safari หดขยายตอนเลื่อนจอและคีย์บอร์ด)
    content = sub_once(
        content,
        "skip_mobile_scroll_height_resize",
        r"// บน iPad/มือถือ ข้ามเฉพาะกรณีความกว้างเท่าเดิมและความสูงเปลี่ยนเล็กน้อยจากแถบ URL ขณะเลื่อนจอ\s*\n[ \t]*if \(isMobileOrTouchDevice\(\) && Math\.abs\(curW - \(EXAM_STATE\.lastWidth \|\| curW\)\) < 15 && Math\.abs\(curH - \(EXAM_STATE\.initialHeight \|\| curH\)\) < (?:150|120)\) \{\s*\n[ \t]*EXAM_STATE\.lastHeight = curH;\s*\n[ \t]*return;\s*\n[ \t]*\}",
        """// บน iPad/มือถือ ข้ามการเปลี่ยนความสูงทั้งหมดตราบใดที่ความกว้างยังเต็มจอ (กันแถบ URL เลื่อนจอและคีย์บอร์ด)
        if (isMobileOrTouchDevice()) {
          const sw2 = window.screen ? (window.screen.availWidth || window.screen.width || 0) : 0;
          const sh2 = window.screen ? (window.screen.availHeight || window.screen.height || 0) : 0;
          const expectedFullW2 = (sw2 && sh2) ? (curIsLandscape ? Math.max(sw2, sh2) : Math.min(sw2, sh2)) : (EXAM_STATE.initialWidth || curW);
          if ((expectedFullW2 - curW) < 45) {
            EXAM_STATE.lastWidth = curW;
            EXAM_STATE.lastHeight = curH;
            return;
          }
        }""",
    )

    # 12) กัน mouseleave แจ้ง POINTER_LEFT_WINDOW ตอนลากเครื่องคิดเลขชิดขอบหรือกำลังหมุนจอ
    content = sub_once(
        content,
        "mouseleave_calc_and_rotate_guard",
        r"(addEventListener\('mouseleave', \(\) => \{[\s\S]*?setTimeout\(\(\) => \{\s*\n[ \t]*)if \(!isExamActive\(\) \|\| EXAM_STATE\.isSubmitting\) return;",
        r"""$REPLACE_PLACEHOLDER$""",
    ) if False else content

    pat_ml = re.compile(
        r"(addEventListener\('mouseleave', \(\) => \{[\s\S]*?setTimeout\(\(\) => \{\s*\n[ \t]*)if \(!isExamActive\(\) \|\| EXAM_STATE\.isSubmitting\) return;"
    )
    m_ml = list(pat_ml.finditer(content))
    if len(m_ml) != 1:
        raise RuntimeError(f"[mouseleave_calc_and_rotate_guard] พบ {len(m_ml)} ตำแหน่ง")
    content = pat_ml.sub(
        lambda m: m.group(1) + "if (!isExamActive() || EXAM_STATE.isSubmitting || isCalcGraceActive() || isRotationGraceActive()) return;",
        content,
        count=1,
    )
    print("[OK] mouseleave_calc_and_rotate_guard")

    OUT_FILE.write_text(content.replace("\n", newline), encoding="utf-8")
    print(f"\nสร้างไฟล์สำเร็จ: {OUT_FILE} ({content.count(chr(10)) + 1} บรรทัด)")


if __name__ == "__main__":
    main()