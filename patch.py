from pathlib import Path

SRC_FILE = Path("student.html")
OUT_FILE = Path("student_patched.html")

PATCHES = [
    # 1) เพิ่มม่านบังโจทย์ทันทีเมื่อหลุดโฟกัส / มีแอปอื่นซ้อนทับ (#focusLossCurtain)
    (
        "add_focus_loss_curtain_html",
        '''    <!-- ม่านบังหน้าจอเมื่อออกจากโหมดเต็มหน้าจอ -->
    <div id="fullscreenCurtain" class="fullscreen-curtain hidden">
      <div style="max-width:460px;">
        <div class="text-warning mb-3" style="font-size:3rem;"><i class="bi bi-fullscreen"></i></div>
        <h4 class="fw-bold mb-2">กรุณากลับเข้าสู่โหมดเต็มหน้าจอ (Fullscreen)</h4>
        <p class="text-light opacity-75 small mb-4">
          ระบบป้องกันการทุจริตตรวจพบว่าคุณออกจากโหมดเต็มหน้าจอ
          การกระทำนี้ถูกบันทึกวัน-เวลาและส่งไปยังประวัติการสอบของครูผู้สอนแล้ว
        </p>
        <button class="btn btn-warning fw-bold px-4 py-2 rounded-3 text-dark" onclick="reEnterFullscreen()">
          <i class="bi bi-arrows-fullscreen me-1"></i> กลับเข้าสู่โหมดเต็มหน้าจอเพื่อทำข้อสอบต่อ
        </button>
      </div>
    </div>''',
        '''    <!-- ม่านบังหน้าจอเมื่อออกจากโหมดเต็มหน้าจอ -->
    <div id="fullscreenCurtain" class="fullscreen-curtain hidden">
      <div style="max-width:460px;">
        <div class="text-warning mb-3" style="font-size:3rem;"><i class="bi bi-fullscreen"></i></div>
        <h4 class="fw-bold mb-2">กรุณากลับเข้าสู่โหมดเต็มหน้าจอ (Fullscreen)</h4>
        <p class="text-light opacity-75 small mb-4">
          ระบบป้องกันการทุจริตตรวจพบว่าคุณออกจากโหมดเต็มหน้าจอ
          การกระทำนี้ถูกบันทึกวัน-เวลาและส่งไปยังประวัติการสอบของครูผู้สอนแล้ว
        </p>
        <button class="btn btn-warning fw-bold px-4 py-2 rounded-3 text-dark" onclick="reEnterFullscreen()">
          <i class="bi bi-arrows-fullscreen me-1"></i> กลับเข้าสู่โหมดเต็มหน้าจอเพื่อทำข้อสอบต่อ
        </button>
      </div>
    </div>

    <!-- ม่านบังโจทย์ทันทีเมื่อหน้าต่างสอบเสียโฟกัสหรือมีแอปอื่นเปิดซ้อนทับ -->
    <div id="focusLossCurtain" class="fullscreen-curtain hidden" style="z-index:2045;">
      <div style="max-width:460px;">
        <div class="text-danger mb-3" style="font-size:3rem;"><i class="bi bi-eye-slash-fill"></i></div>
        <h4 class="fw-bold mb-2">ซ่อนข้อสอบชั่วคราว (หน้าต่างสอบหลุดโฟกัส)</h4>
        <p class="text-light opacity-75 small mb-4">
          ตรวจพบการเปิดแอปพลิเคชันอื่นซ้อนทับหรือคลิกออกจากหน้าต่างสอบ
          ระบบซ่อนเนื้อหาข้อสอบทันทีและบันทึกพฤติกรรมนี้ส่งครูผู้สอนแล้ว
        </p>
        <button class="btn btn-warning fw-bold px-4 py-2 rounded-3 text-dark" onclick="acknowledgeFocusLossCurtain()">
          <i class="bi bi-arrow-return-left me-1"></i> กลับมาทำข้อสอบต่อ
        </button>
      </div>
    </div>''',
    ),

    # 2) ซ่อน #focusLossCurtain ตอนออกจากระบบ (studentLogout)
    (
        "hide_focus_curtain_logout",
        '''      const curtain = document.getElementById('fullscreenCurtain');
      if (curtain) curtain.classList.add('hidden');
      const offlineBanner = document.getElementById('offlineBanner');
      if (offlineBanner) offlineBanner.classList.add('hidden');
      const calcEl = document.getElementById('floatingCalc');
      if (calcEl) calcEl.classList.add('hidden');

      document.body.classList.remove('exam-locked');''',
        '''      const curtain = document.getElementById('fullscreenCurtain');
      if (curtain) curtain.classList.add('hidden');
      const focusCurtain = document.getElementById('focusLossCurtain');
      if (focusCurtain) focusCurtain.classList.add('hidden');
      const offlineBanner = document.getElementById('offlineBanner');
      if (offlineBanner) offlineBanner.classList.add('hidden');
      const calcEl = document.getElementById('floatingCalc');
      if (calcEl) calcEl.classList.add('hidden');

      document.body.classList.remove('exam-locked');''',
    ),

    # 3) ซ่อน #focusLossCurtain ตอนกลับหน้า Portal (showPortalView)
    (
        "hide_focus_curtain_portal",
        '''      const curtain = document.getElementById('fullscreenCurtain');
      if (curtain) curtain.classList.add('hidden');
      const offlineBanner = document.getElementById('offlineBanner');
      if (offlineBanner) offlineBanner.classList.add('hidden');
      const calcEl = document.getElementById('floatingCalc');
      if (calcEl) calcEl.classList.add('hidden');

      document.getElementById('studentLoginView').classList.add('hidden');''',
        '''      const curtain = document.getElementById('fullscreenCurtain');
      if (curtain) curtain.classList.add('hidden');
      const focusCurtain = document.getElementById('focusLossCurtain');
      if (focusCurtain) focusCurtain.classList.add('hidden');
      const offlineBanner = document.getElementById('offlineBanner');
      if (offlineBanner) offlineBanner.classList.add('hidden');
      const calcEl = document.getElementById('floatingCalc');
      if (calcEl) calcEl.classList.add('hidden');

      document.getElementById('studentLoginView').classList.add('hidden');''',
    ),

    # 4) เร่งความถี่การตรวจสอบเป็นทุก 400ms แยกจากลูปนับเวลาถอยหลัง
    (
        "fast_strict_proctor_interval",
        '''      // เริ่มจับเวลาถอยหลังและตรวจสอบทุจริตทุก 1 วินาที (ตั้งชุดเดียวไม่ซ้ำซ้อน)
      if (TIMER_INTERVAL) clearInterval(TIMER_INTERVAL);
      updateTimerDisplay();
      TIMER_INTERVAL = setInterval(() => {
        updateTimerDisplay();
        if (typeof runStrictProctorTick === 'function') {
          runStrictProctorTick();
        }
      }, 1000);''',
        '''      // เริ่มจับเวลาถอยหลังทุก 1 วินาที และตรวจสอบพฤติกรรมแบบเข้มทุก 400ms (ตั้งชุดเดียวไม่ซ้ำซ้อน)
      if (TIMER_INTERVAL) clearInterval(TIMER_INTERVAL);
      updateTimerDisplay();
      TIMER_INTERVAL = setInterval(() => {
        updateTimerDisplay();
      }, 1000);

      if (STRICT_PROCTOR_INTERVAL) clearInterval(STRICT_PROCTOR_INTERVAL);
      STRICT_PROCTOR_INTERVAL = setInterval(() => {
        if (typeof runStrictProctorTick === 'function') {
          runStrictProctorTick();
        }
      }, 400);''',
    ),

    # 5) ล้าง STRICT_PROCTOR_INTERVAL และซ่อน #focusLossCurtain ใน stopExamTimers()
    (
        "cleanup_strict_proctor_interval",
        '''      if (RESIZE_DEBOUNCE_TIMER) { clearTimeout(RESIZE_DEBOUNCE_TIMER); RESIZE_DEBOUNCE_TIMER = null; }
      closeMultiTabGuard();
      stopExamDomGuard();

      const curtain = document.getElementById('fullscreenCurtain');
      if (curtain) curtain.classList.add('hidden');''',
        '''      if (RESIZE_DEBOUNCE_TIMER) { clearTimeout(RESIZE_DEBOUNCE_TIMER); RESIZE_DEBOUNCE_TIMER = null; }
      if (STRICT_PROCTOR_INTERVAL) { clearInterval(STRICT_PROCTOR_INTERVAL); STRICT_PROCTOR_INTERVAL = null; }
      closeMultiTabGuard();
      stopExamDomGuard();

      const curtain = document.getElementById('fullscreenCurtain');
      if (curtain) curtain.classList.add('hidden');
      const focusCurtain = document.getElementById('focusLossCurtain');
      if (focusCurtain) focusCurtain.classList.add('hidden');''',
    ),

    # 6) ลดช่องว่างตรวจจับ Docked DevTools / Side Panel บน Desktop
    (
        "tighten_devtools_gap",
        '''    function isDockedDevToolsOpen() {
      if (!isExamActive() || isMobileOrTouchDevice()) return false;
      const widthGap = (window.outerWidth || window.innerWidth) - window.innerWidth;
      const heightGap = (window.outerHeight || window.innerHeight) - window.innerHeight;
      return widthGap > 160 || heightGap > 210;
    }''',
        '''    function isDockedDevToolsOpen() {
      if (!isExamActive() || isMobileOrTouchDevice()) return false;
      const widthGap = (window.outerWidth || window.innerWidth) - window.innerWidth;
      const heightGap = (window.outerHeight || window.innerHeight) - window.innerHeight;
      return widthGap > 120 || heightGap > 190;
    }''',
    ),

    # 7) แก้ reEnterFullscreen(): ซ่อนม่านเฉพาะเมื่อเข้าสู่ Fullscreen สำเร็จจริง
    (
        "fix_reenter_fullscreen",
        '''    async function reEnterFullscreen() {
      document.getElementById('fullscreenCurtain').classList.add('hidden');
      await requestBrowserFullscreen();
    }''',
        '''    async function reEnterFullscreen() {
      await requestBrowserFullscreen();
      const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      const curtain = document.getElementById('fullscreenCurtain');
      if (isFs) {
        if (EXAM_STATE) {
          EXAM_STATE.didEnterFullscreen = true;
          updateViewportBaseline();
        }
        if (curtain) curtain.classList.add('hidden');
        if (typeof document.hasFocus === 'function' && document.hasFocus()) {
          hideFocusLossCurtain();
        }
      } else {
        if (curtain) curtain.classList.remove('hidden');
      }
    }''',
    ),

    # 8) อัปเดต acknowledgeCheatWarning() ให้จัดการทั้งม่าน Fullscreen และม่านหลุดโฟกัส
    (
        "fix_acknowledge_cheat_warning",
        '''    async function acknowledgeCheatWarning() {
      LAST_ACK_GRACE_MS = Date.now();
      const modal = bootstrap.Modal.getInstance(document.getElementById('cheatWarningModal'));
      if (modal) modal.hide();
      if (EXAM_STATE && EXAM_STATE.fullscreenSupported && !(document.fullscreenElement || document.webkitFullscreenElement)) {
        await requestBrowserFullscreen();
        if (document.fullscreenElement || document.webkitFullscreenElement) {
          EXAM_STATE.didEnterFullscreen = true;
          updateViewportBaseline();
        }
      }
    }''',
        '''    async function acknowledgeCheatWarning() {
      LAST_ACK_GRACE_MS = Date.now();
      const modal = bootstrap.Modal.getInstance(document.getElementById('cheatWarningModal'));
      if (modal) modal.hide();
      if (typeof document.hasFocus === 'function' && document.hasFocus() && !document.hidden) {
        hideFocusLossCurtain();
      }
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
    }''',
    ),

    # 9) ปรับ runStrictProctorTick() และ checkStrictViewportAnomaly() ให้เข้มและไม่ข้ามการตรวจจอ
    (
        "strict_viewport_and_focus_tick",
        '''    function runStrictProctorTick() {
      if (!isExamActive() || EXAM_STATE.isSubmitting) return;
      const now = Date.now();
      if (EXAM_STATE.examLaunchedAtMs && now - EXAM_STATE.examLaunchedAtMs < 1500) return;
      if (LAST_ACK_GRACE_MS && now - LAST_ACK_GRACE_MS < 2200) return;
      if (now - LAST_ORIENTATION_CHANGE_MS < 1400) return;

      // ตรวจจับหน้าต่างเสียโฟกัส (รวมถึง iPad Slide Over / Pop-up และแอปซ้อนทับบน MacBook)
      if (!document.hidden && typeof document.hasFocus === 'function' && !document.hasFocus()) {
        if (now - LAST_CALC_INTERACTION_MS > 800) {
          recordCheatViolation(
            isMobileOrTouchDevice() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_FOCUS_LOST',
            isMobileOrTouchDevice()
              ? 'ตรวจพบการเปิดหน้าต่างลอย (Slide Over / Pop-up) หรือแตะใช้งานแอปอื่นซ้อนทับ'
              : 'หน้าต่างสอบสูญเสียการโฟกัส (มีการเปิดแอปอื่นซ้อนทับหรือคลิกนอกหน้าต่าง)',
            { isPolling: true }
          );
          return;
        }
      }

      checkStrictViewportAnomaly(true);
      checkDockedDevToolsOrSidebar(true);

      // ตรวจจับการต่อจอที่สองบนคอมพิวเตอร์
      if (!isMobileOrTouchDevice() && window.screen && window.screen.isExtended === true && !EXAM_STATE.reportedMultiScreen) {
        EXAM_STATE.reportedMultiScreen = true;
        recordCheatViolation('MULTI_MONITOR', 'ตรวจพบการเชื่อมต่อหน้าจอแสดงผลมากกว่า 1 จอระหว่างสอบ', { isPolling: true });
      }
    }

    function checkStrictViewportAnomaly(isPolling = false) {
      if (!isExamActive() || EXAM_STATE.isSubmitting) return;
      const now = Date.now();
      if (now - LAST_ORIENTATION_CHANGE_MS < 1400) return;
      if (LAST_ACK_GRACE_MS && now - LAST_ACK_GRACE_MS < 2200) return;

      const iw = window.innerWidth || 0;
      const ih = window.innerHeight || 0;
      const sw = window.screen ? (window.screen.availWidth || window.screen.width || 0) : 0;
      const sh = window.screen ? (window.screen.availHeight || window.screen.height || 0) : 0;

      if (!isMobileOrTouchDevice()) {
        const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
        if (EXAM_STATE.fullscreenSupported && !isFs) {
          document.getElementById('fullscreenCurtain').classList.remove('hidden');
        }
        const baseW = Math.max(EXAM_STATE.initialWidth || 0, EXAM_STATE.maxKnownWidth || 0);
        const baseH = Math.max(EXAM_STATE.initialHeight || 0, EXAM_STATE.maxKnownHeight || 0);
        const shrunkW = baseW > 0 && (baseW - iw) >= 40;
        const shrunkH = baseH > 0 && (baseH - ih) >= 60;
        if (shrunkW || shrunkH) {
          recordCheatViolation(
            'WINDOW_RESIZED',
            `ตรวจพบการย่อขนาดหน้าต่างหรือไม่แสดงผลเต็มหน้าจอ (${iw}x${ih}px จากขนาดเดิม ${baseW || sw}x${baseH || sh}px)`,
            { isPolling }
          );
        }
        return;
      }

      // iPad / Tablet / Mobile: ยอมให้หมุนจอและเลื่อนอ่านโจทย์ (แถบ Safari หด/ขยายไม่เกิน ~140px)
      const isLand = iw > ih;
      const expectedFullW = (sw && sh) ? (isLand ? Math.max(sw, sh) : Math.min(sw, sh)) : (EXAM_STATE.initialWidth || iw);
      const expectedFullH = (sw && sh) ? (isLand ? Math.min(sw, sh) : Math.max(sw, sh)) : (EXAM_STATE.initialHeight || ih);
      const widthLostPx = expectedFullW - iw;
      const heightLostPx = (EXAM_STATE.initialHeight || expectedFullH) - ih;

      if (widthLostPx >= 45) {
        recordCheatViolation(
          'SPLIT_SCREEN',
          `ตรวจพบการแบ่งหน้าจอหรือย่อความกว้างหน้าต่าง (${iw}/${expectedFullW}px)`,
          { isPolling }
        );
      } else if (heightLostPx >= 200 && (now - LAST_SCROLL_OR_TOUCH_MS > 600 || heightLostPx >= 260)) {
        recordCheatViolation(
          'SPLIT_SCREEN_VERTICAL',
          `ตรวจพบการแบ่งหน้าจอแนวตั้งหรือเปิดแอปซ้อนทับหน้าจอ (ความสูงเหลือ ${ih}px)`,
          { isPolling }
        );
      }
    }''',
        '''    let STRICT_PROCTOR_INTERVAL = null;

    // ปรับเกณฑ์ความเข้มได้ตรงนี้ (หน่วย px / ms)
    const PROCTOR_STRICT_CONFIG = {
      DESKTOP_FS_SHRINK_W: 16,      // Desktop Fullscreen: ความกว้างหดได้ไม่เกิน 16px
      DESKTOP_FS_SHRINK_H: 40,      // Desktop Fullscreen: ความสูงหดได้ไม่เกิน 40px (เผื่อ macOS Menu bar)
      DESKTOP_WIN_SHRINK_W: 16,     // Desktop นอก Fullscreen: เทียบพื้นที่จอใช้งานได้จริง (availWidth)
      DESKTOP_WIN_SHRINK_H: 28,     // Desktop นอก Fullscreen: เทียบพื้นที่จอใช้งานได้จริง (availHeight)
      MOBILE_WIDTH_LOST_PX: 28,     // iPad/มือถือ: แบ่งจอแนวนอน
      MOBILE_HEIGHT_LOST_PX: 160,   // iPad/มือถือ: แบ่งจอแนวตั้ง/Overlay (เผื่อแถบ URL Safari)
      MOBILE_HEIGHT_FORCE_PX: 210,  // iPad/มือถือ: แม้เพิ่งเลื่อนจอก็ยังจับหากความสูงหายถึงค่านี้
      CALC_BLUR_GRACE_MS: 250       // ลดช่องผ่อนผันเครื่องคิดเลขลง (เครื่องคิดเลขเป็น DOM ภายใน)
    };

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
      if (typeof document.hasFocus === 'function' && document.hasFocus() && !document.hidden) {
        hideFocusLossCurtain();
      }
    }

    function runStrictProctorTick() {
      if (!isExamActive() || EXAM_STATE.isSubmitting) return;
      const now = Date.now();
      if (EXAM_STATE.examLaunchedAtMs && now - EXAM_STATE.examLaunchedAtMs < 1500) return;
      if (LAST_ACK_GRACE_MS && now - LAST_ACK_GRACE_MS < 2000) return;
      if (now - LAST_ORIENTATION_CHANGE_MS < 1400) return;

      // ตรวจจับหน้าต่างเสียโฟกัส (รวมถึง iPad Slide Over / Pop-up และแอปซ้อนทับบน Desktop/MacBook)
      if (!document.hidden && typeof document.hasFocus === 'function' && !document.hasFocus()) {
        if (now - LAST_CALC_INTERACTION_MS > PROCTOR_STRICT_CONFIG.CALC_BLUR_GRACE_MS) {
          showFocusLossCurtain();
          recordCheatViolation(
            isMobileOrTouchDevice() ? 'APP_OVERLAY_FOCUS_LOST' : 'WINDOW_FOCUS_LOST',
            isMobileOrTouchDevice()
              ? 'ตรวจพบการเปิดหน้าต่างลอย (Slide Over / Pop-up) หรือแตะใช้งานแอปอื่นซ้อนทับ'
              : 'หน้าต่างสอบสูญเสียการโฟกัส (มีการเปิดแอปอื่นซ้อนทับหรือคลิกนอกหน้าต่าง)',
            { isPolling: true }
          );
        }
      } else if (!document.hidden && (typeof document.hasFocus !== 'function' || document.hasFocus())) {
        hideFocusLossCurtain();
      }

      // ไม่ return ก่อน เพื่อตรวจขนาดหน้าต่าง Fullscreen, DevTools และจอที่ 2 ต่อเนื่องในรอบเดียวกัน
      checkStrictViewportAnomaly(true);
      checkDockedDevToolsOrSidebar(true);

      // ตรวจจับการต่อจอที่สองบนคอมพิวเตอร์
      if (!isMobileOrTouchDevice() && window.screen && window.screen.isExtended === true && !EXAM_STATE.reportedMultiScreen) {
        EXAM_STATE.reportedMultiScreen = true;
        recordCheatViolation('MULTI_MONITOR', 'ตรวจพบการเชื่อมต่อหน้าจอแสดงผลมากกว่า 1 จอระหว่างสอบ', { isPolling: true });
      }
    }

    function checkStrictViewportAnomaly(isPolling = false) {
      if (!isExamActive() || EXAM_STATE.isSubmitting) return;
      const now = Date.now();
      if (now - LAST_ORIENTATION_CHANGE_MS < 1400) return;
      if (LAST_ACK_GRACE_MS && now - LAST_ACK_GRACE_MS < 2000) return;

      const iw = window.innerWidth || 0;
      const ih = window.innerHeight || 0;
      const ow = window.outerWidth || iw;
      const oh = window.outerHeight || ih;
      const availW = window.screen ? (window.screen.availWidth || window.screen.width || 0) : 0;
      const availH = window.screen ? (window.screen.availHeight || window.screen.height || 0) : 0;

      if (!isMobileOrTouchDevice()) {
        const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
        const fsCurtain = document.getElementById('fullscreenCurtain');

        if (EXAM_STATE.fullscreenSupported && !isFs) {
          if (fsCurtain) fsCurtain.classList.remove('hidden');
          // บันทึกผิดกฎหากเคยเข้า Fullscreen แล้วหลุดออก (ไม่ตัดแต้มตอนเปิดสอบครั้งแรกหากเบราว์เซอร์บล็อก)
          if (EXAM_STATE.didEnterFullscreen) {
            recordCheatViolation(
              'EXIT_FULLSCREEN',
              'ออกจากโหมดเต็มหน้าจอ (กด ESC หรือย่อหน้าต่างสอบ)',
              { isPolling }
            );
          }
        }

        const baseW = Math.max(EXAM_STATE.initialWidth || 0, EXAM_STATE.maxKnownWidth || 0);
        const baseH = Math.max(EXAM_STATE.initialHeight || 0, EXAM_STATE.maxKnownHeight || 0);

        let shrunkW = false;
        let shrunkH = false;
        let notMaximizedW = false;
        let notMaximizedH = false;

        if (isFs) {
          shrunkW = baseW > 0 && (baseW - iw) >= PROCTOR_STRICT_CONFIG.DESKTOP_FS_SHRINK_W;
          shrunkH = baseH > 0 && (baseH - ih) >= PROCTOR_STRICT_CONFIG.DESKTOP_FS_SHRINK_H;
        } else {
          notMaximizedW = availW > 0 && (availW - ow) >= PROCTOR_STRICT_CONFIG.DESKTOP_WIN_SHRINK_W;
          notMaximizedH = availH > 0 && (availH - oh) >= PROCTOR_STRICT_CONFIG.DESKTOP_WIN_SHRINK_H;
          shrunkW = (baseW > 0 && (baseW - iw) >= PROCTOR_STRICT_CONFIG.DESKTOP_WIN_SHRINK_W) || notMaximizedW;
          shrunkH = (baseH > 0 && (baseH - ih) >= PROCTOR_STRICT_CONFIG.DESKTOP_WIN_SHRINK_H) || notMaximizedH;
        }

        if (shrunkW || shrunkH) {
          const reasonDetail = !isFs && (notMaximizedW || notMaximizedH)
            ? `ตรวจพบหน้าต่างสอบไม่เต็มหน้าจอหรือถูกย่อขนาด (${ow}x${oh}px จากพื้นที่จอ ${availW}x${availH}px)`
            : `ตรวจพบการย่อขนาดหน้าต่างหรือไม่แสดงผลเต็มหน้าจอ (${iw}x${ih}px จากขนาดเดิม ${baseW || availW}x${baseH || availH}px)`;
          recordCheatViolation('WINDOW_RESIZED', reasonDetail, { isPolling });
        }
        return;
      }

      // iPad / Tablet / Mobile: ยอมให้หมุนจอและเลื่อนอ่านโจทย์ (เผื่อแถบ Safari หด/ขยาย)
      const isLand = iw > ih;
      const expectedFullW = (availW && availH) ? (isLand ? Math.max(availW, availH) : Math.min(availW, availH)) : (EXAM_STATE.initialWidth || iw);
      const expectedFullH = (availW && availH) ? (isLand ? Math.min(availW, availH) : Math.max(availW, availH)) : (EXAM_STATE.initialHeight || ih);
      const baseMobileH = Math.max(EXAM_STATE.initialHeight || 0, EXAM_STATE.maxKnownHeight || 0);
      const widthLostPx = expectedFullW - iw;
      const heightLostPx = (baseMobileH || expectedFullH) - ih;

      if (widthLostPx >= PROCTOR_STRICT_CONFIG.MOBILE_WIDTH_LOST_PX) {
        recordCheatViolation(
          'SPLIT_SCREEN',
          `ตรวจพบการแบ่งหน้าจอหรือย่อความกว้างหน้าต่าง (${iw}/${expectedFullW}px)`,
          { isPolling }
        );
      } else if (
        heightLostPx >= PROCTOR_STRICT_CONFIG.MOBILE_HEIGHT_LOST_PX &&
        (now - LAST_SCROLL_OR_TOUCH_MS > 500 || heightLostPx >= PROCTOR_STRICT_CONFIG.MOBILE_HEIGHT_FORCE_PX)
      ) {
        recordCheatViolation(
          'SPLIT_SCREEN_VERTICAL',
          `ตรวจพบการแบ่งหน้าจอแนวตั้งหรือเปิดแอปซ้อนทับหน้าจอ (ความสูงเหลือ ${ih}px)`,
          { isPolling }
        );
      }
    }''',
    ),

    # 10) ลดดีเลย์ visibilitychange / blur + ซ่อนโจทย์ทันทีที่หลุดโฟกัส + คืนหน้าจอตอน focus กลับ
    (
        "tighten_focus_and_visibility_listeners",
        '''      // 1. ตรวจจับการสลับแท็บ พับหน้าจอ หรือสลับแอป (รวมถึงแจ้ง heartbeat ทันทีเมื่อกลับมา)
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && CURRENT_STUDENT && !IS_LOGGING_OUT) {
          sendStudentSessionHeartbeat();
        }
        if (document.hidden && isExamActive()) {
          setTimeout(() => {
            if (document.hidden && isExamActive()) {
              recordCheatViolation('TAB_SWITCH', 'สลับแท็บเบราว์เซอร์ พับหน้าจอ หรือสลับไปใช้งานแอปพลิเคชันอื่น');
            }
          }, 150);
        }
      });

      // 2. ตรวจจับการหลุดโฟกัสหน้าต่างสอบ (ทั้ง MacBook และ iPad)
      window.addEventListener('blur', () => {
        if (!isExamActive() || EXAM_STATE.isSubmitting) return;
        const blurAt = Date.now();
        if (blurAt - LAST_ORIENTATION_CHANGE_MS < 1400) return;

        setTimeout(() => {
          if (!isExamActive() || EXAM_STATE.isSubmitting || document.hidden || document.hasFocus()) return;
          if (Date.now() - LAST_ORIENTATION_CHANGE_MS < 1400) return;
          if (Date.now() - LAST_CALC_INTERACTION_MS < 600) return;
          recordCheatViolation(
            'WINDOW_BLUR',
            'คลิกออกจากหน้าต่างสอบ สลับโปรแกรม หรือเปิดแอปพลิเคชันอื่นซ้อนทับ'
          );
        }, 200);
      });''',
        '''      // 1. ตรวจจับการสลับแท็บ พับหน้าจอ หรือสลับแอป (รวมถึงแจ้ง heartbeat ทันทีเมื่อกลับมา)
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          if (CURRENT_STUDENT && !IS_LOGGING_OUT) sendStudentSessionHeartbeat();
          if (isExamActive() && (typeof document.hasFocus !== 'function' || document.hasFocus())) {
            hideFocusLossCurtain();
          }
          return;
        }
        if (document.hidden && isExamActive()) {
          showFocusLossCurtain();
          setTimeout(() => {
            if (document.hidden && isExamActive()) {
              recordCheatViolation('TAB_SWITCH', 'สลับแท็บเบราว์เซอร์ พับหน้าจอ หรือสลับไปใช้งานแอปพลิเคชันอื่น');
            }
          }, 50);
        }
      });

      // 2. ตรวจจับการหลุดโฟกัสหน้าต่างสอบ (บังโจทย์ทันทีที่ blur ทั้ง MacBook/Desktop และ iPad)
      window.addEventListener('blur', () => {
        if (!isExamActive() || EXAM_STATE.isSubmitting) return;
        const blurAt = Date.now();
        if (blurAt - LAST_ORIENTATION_CHANGE_MS < 1400) return;
        if (blurAt - LAST_CALC_INTERACTION_MS >= PROCTOR_STRICT_CONFIG.CALC_BLUR_GRACE_MS) {
          showFocusLossCurtain();
        }

        setTimeout(() => {
          if (!isExamActive() || EXAM_STATE.isSubmitting || document.hidden || document.hasFocus()) return;
          if (Date.now() - LAST_ORIENTATION_CHANGE_MS < 1400) return;
          if (Date.now() - LAST_CALC_INTERACTION_MS < PROCTOR_STRICT_CONFIG.CALC_BLUR_GRACE_MS) return;
          showFocusLossCurtain();
          recordCheatViolation(
            'WINDOW_BLUR',
            'คลิกออกจากหน้าต่างสอบ สลับโปรแกรม หรือเปิดแอปพลิเคชันอื่นซ้อนทับ'
          );
        }, 80);
      });

      window.addEventListener('focus', () => {
        if (isExamActive() && !document.hidden) {
          hideFocusLossCurtain();
        }
      });''',
    ),

    # 11) ลดเกณฑ์ข้าม resize แนวตั้งบน iPad/มือถือ และลด debounce เป็น 150ms
    (
        "tighten_resize_listener",
        '''        // บน iPad/มือถือ ข้ามเฉพาะกรณีความกว้างเท่าเดิมและความสูงเปลี่ยนเล็กน้อยจากแถบ URL ขณะเลื่อนจอ
        if (isMobileOrTouchDevice() && Math.abs(curW - (EXAM_STATE.lastWidth || curW)) < 15 && Math.abs(curH - (EXAM_STATE.initialHeight || curH)) < 150) {
          EXAM_STATE.lastHeight = curH;
          return;
        }

        EXAM_STATE.lastWidth = curW;
        EXAM_STATE.lastHeight = curH;

        if (RESIZE_DEBOUNCE_TIMER) clearTimeout(RESIZE_DEBOUNCE_TIMER);
        RESIZE_DEBOUNCE_TIMER = setTimeout(() => {
          checkStrictViewportAnomaly(false);
          checkDockedDevToolsOrSidebar(false);
        }, 250);''',
        '''        // บน iPad/มือถือ ข้ามเฉพาะกรณีความกว้างเท่าเดิมและความสูงเปลี่ยนเล็กน้อยจากแถบ URL ขณะเลื่อนจอ
        if (isMobileOrTouchDevice() && Math.abs(curW - (EXAM_STATE.lastWidth || curW)) < 15 && Math.abs(curH - (EXAM_STATE.initialHeight || curH)) < 120) {
          EXAM_STATE.lastHeight = curH;
          return;
        }

        EXAM_STATE.lastWidth = curW;
        EXAM_STATE.lastHeight = curH;

        if (RESIZE_DEBOUNCE_TIMER) clearTimeout(RESIZE_DEBOUNCE_TIMER);
        RESIZE_DEBOUNCE_TIMER = setTimeout(() => {
          checkStrictViewportAnomaly(false);
          checkDockedDevToolsOrSidebar(false);
        }, 150);''',
    ),
]


def main():
    if not SRC_FILE.exists():
        raise FileNotFoundError(f"ไม่พบไฟล์ {SRC_FILE.resolve()} กรุณาวาง patch.py คู่กับ student.html")

    raw = SRC_FILE.read_text(encoding="utf-8-sig")
    newline = "\r\n" if "\r\n" in raw else "\n"
    content = raw.replace("\r\n", "\n")

    for name, old, new in PATCHES:
        cnt = content.count(old)
        if cnt != 1:
            raise RuntimeError(f"แพตช์ '{name}' พบข้อความเดิม {cnt} ตำแหน่ง (ต้องพบ 1 ตำแหน่งพอดี) — ยกเลิกการแก้ไข")
        content = content.replace(old, new, 1)
        print(f"[OK] {name}")

    OUT_FILE.write_text(content.replace("\n", newline), encoding="utf-8")
    print(f"\nสร้างไฟล์สำเร็จ: {OUT_FILE} ({content.count(chr(10)) + 1} บรรทัด)")
    print("แนะนำ: ทดสอบเปิด student_patched.html บนทั้ง Desktop (Mac/Windows) และ iPad ก่อนเปลี่ยนชื่อทับ student.html")


if __name__ == "__main__":
    main()