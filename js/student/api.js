// #region JS: 01. Config, Logo, State & Helpers
// โลโก้ SVG สำรองแบบฝังในตัว (แสดงผลคมชัดทันที 100% แม้ยังไม่ได้ตั้งค่า logo_url ในฐานข้อมูล)
const DEFAULT_SCHOOL_LOGO = "data:image/svg+xml;utf8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">' +
  '<defs>' +
  '<linearGradient id="crestGrad" x1="0" y1="0" x2="1" y2="1">' +
  '<stop offset="0%" stop-color="#1E3A8A"/>' +
  '<stop offset="100%" stop-color="#2563EB"/>' +
  '</linearGradient>' +
  '<linearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="1">' +
  '<stop offset="0%" stop-color="#FBBF24"/>' +
  '<stop offset="100%" stop-color="#D97706"/>' +
  '</linearGradient>' +
  '</defs>' +
  '<circle cx="60" cy="60" r="56" fill="url(#crestGrad)" stroke="url(#goldGrad)" stroke-width="5"/>' +
  '<circle cx="60" cy="60" r="47" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1.5" stroke-dasharray="4 3"/>' +
  '<ellipse cx="60" cy="62" rx="34" ry="12" transform="rotate(-22 60 62)" fill="none" stroke="#93C5FD" stroke-width="2.5"/>' +
  '<circle cx="60" cy="60" r="19" fill="#3B82F6" stroke="#FFFFFF" stroke-width="2"/>' +
  '<path d="M48 55 Q56 48 66 53 T74 64 Q63 72 52 67 Z" fill="#34D399" opacity="0.9"/>' +
  '<polygon points="60,18 63,27 72,27 65,32 68,41 60,36 52,41 55,32 48,27 57,27" fill="url(#goldGrad)"/>' +
  '<text x="60" y="95" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="11" font-weight="bold">ช.ค.ว.</text>' +
  '</svg>'
);

function applyStudentLogos(url) {
  const src = (url && String(url).trim()) ? String(url).trim() : DEFAULT_SCHOOL_LOGO;
  ['loginSchoolLogo', 'portalSchoolLogo', 'examTopbarLogo'].forEach(id => {
    const img = document.getElementById(id);
    if (img) {
      img.onerror = function () {
        if (this.src !== DEFAULT_SCHOOL_LOGO) {
          this.src = DEFAULT_SCHOOL_LOGO;
        }
      };
      img.src = src;
      img.style.display = 'inline-block';
    }
  });
  ['loginDefaultOrb', 'portalDefaultOrb'].forEach(id => {
    const orb = document.getElementById(id);
    if (orb) orb.style.display = 'none';
  });
}
applyStudentLogos(DEFAULT_SCHOOL_LOGO);

// เชื่อมต่อ Supabase อัตโนมัติ ไม่ว่าไฟล์ config.js จะประกาศตัวแปรชื่อใดไว้ก็ตาม
function resolveSupabaseClient() {
  if (typeof sb !== 'undefined' && sb && typeof sb.from === 'function') return sb;
  if (window.sb && typeof window.sb.from === 'function') return window.sb;
  if (window.supabaseClient && typeof window.supabaseClient.from === 'function') return window.supabaseClient;
  if (window._supabase && typeof window._supabase.from === 'function') return window._supabase;
  if (window.db && typeof window.db.from === 'function') return window.db;
  if (window.supabase && typeof window.supabase.from === 'function') return window.supabase;
  if (window.supabase && typeof window.supabase.createClient === 'function') {
    const url = window.SUPABASE_URL || (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '');
    const key = window.SUPABASE_ANON_KEY || window.SUPABASE_KEY || (typeof SUPABASE_ANON_KEY !== 'undefined' ? SUPABASE_ANON_KEY : '');
    if (url && key) {
      window.sb = window.supabase.createClient(url, key);
      return window.sb;
    }
  }
  return null;
}

const MAX_CHEAT_STRIKES = 5;
let CURRENT_STUDENT = null;
let PORTAL_SESSIONS = [];
let PORTAL_SUBMISSIONS = [];
let PENDING_SESSION = null;

// สถานะระหว่างกำลังทำข้อสอบ
let EXAM_STATE = null;
let HAS_UNSAVED_ANSWERS = false;
let ANSWER_REV = 0;
let SYNCED_ANSWER_REV = 0;
let TIMER_INTERVAL = null;
let WATERMARK_INTERVAL = null;
let CLOUD_SYNC_INTERVAL = null;
let CLOUD_SYNC_DEBOUNCE = null;
let EXAM_TAB_CHANNEL = null;
let EXAM_DOM_OBSERVER = null;
let EXAM_TAB_ID = 'TAB_' + Math.random().toString(36).slice(2, 10);
let PALETTE_FILTER = 'ALL'; // ALL | UNANSWERED | FLAGGED
let EXAM_FONT_SCALE = 0; // -2 ถึง +3
let LAST_VIOLATION_MS = 0;
let LAST_SCROLL_OR_TOUCH_MS = 0;
let LAST_CALC_INTERACTION_MS = 0;
let IS_DRAGGING_CALC = false;
let LAST_ACK_GRACE_MS = 0;
let LAST_VIOLATION_BY_CODE = {};

function markCalcInteraction() {
  LAST_CALC_INTERACTION_MS = Date.now();
}

function isMobileOrTouchDevice() {
  const ua = navigator.userAgent || '';
  const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  // รองรับ iPadOS ที่รายงานตัวเป็น Macintosh ไม่ว่าจะถือแนวตั้งหรือแนวนอน
  const isIpadDesktopUA = (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const isTouchOnly = Boolean(
    window.matchMedia
    && window.matchMedia('(pointer: coarse)').matches
    && window.matchMedia('(hover: none)').matches
  );
  return isMobileUA || isIpadDesktopUA || isTouchOnly;
}

function isCalculatorTarget(node) {
  return Boolean(node && node.closest && (
    node.closest('#floatingCalc') ||
    node.closest('.fx350-panel') ||
    node.closest('button[onclick*="toggleCalculator"]')
  ));
}

function getDeviceSummary() {
  const ua = navigator.userAgent || '';
  const isMob = isMobileOrTouchDevice();
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/CriOS\//i.test(ua) || (/Chrome\//i.test(ua) && !/Edg\//i.test(ua))) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua) || /FxiOS\//i.test(ua)) browser = 'Firefox';
  const orient = window.innerWidth > window.innerHeight ? 'แนวนอน' : 'แนวตั้ง';
  const scrW = window.screen ? window.screen.width : 0;
  const scrH = window.screen ? window.screen.height : 0;
  const scrInfo = (scrW && scrH) ? ` / จอเครื่อง ${scrW}x${scrH}` : '';
  return `${isMob ? 'Mobile/Tablet' : 'Desktop'} · ${browser} · จอใช้งาน ${window.innerWidth}x${window.innerHeight} (${orient})${scrInfo}`;
}

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

function normGrade(v) {
  let s = String(v || '').trim().split('/')[0].replace(/\s+/g, '');
  s = s.replace(/^ม\.?/, 'ม.');
  if (/^\d+$/.test(s)) s = 'ม.' + s;
  return s;
}
const normRoom = r => String(r || '').split('/').pop().replace(/^ห้อง/, '').trim();

function formatMathText(str) {
  if (!str) return '';
  const mathRegex = /(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\$[^\$]+\$|\\\([\s\S]*?\\\))/g;
  return String(str).split(mathRegex).map((part, idx) => {
    const escaped = part.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return idx % 2 === 1 ? escaped : escaped.replace(/\n/g, '<br>');
  }).join('');
}

function typesetMath(elements) {
  if (window.MathJax && MathJax.typesetPromise) {
    if (elements && MathJax.typesetClear) MathJax.typesetClear(elements);
    MathJax.typesetPromise(elements || undefined);
  }
}

function normalizeChoiceAnswer(ans) {
  if (!ans) return '';
  const mapOld = { 'ก': '1', 'ก.': '1', 'ข': '2', 'ข.': '2', 'ค': '3', 'ค.': '3', 'ง': '4', 'ง.': '4', 'จ': '5', 'จ.': '5' };
  const trimmed = String(ans).trim();
  return mapOld[trimmed] || trimmed;
}

// #endregion

// #region JS: 02. Anti-Cheat Policy Text
/* ==================== สร้างเนื้อหามาตรการตรวจสอบการทุจริตฉบับละเอียด (ครบทุกประเด็น) ==================== */
function buildAntiCheatPolicyHTML(sessionObj) {
  const shuffleDesc = sessionObj
    ? (sessionObj.shuffle_questions && sessionObj.shuffle_choices
      ? 'รอบสอบนี้มีการ<strong>สุ่มลำดับข้อสอบและสุ่มลำดับตัวเลือก</strong>แตกต่างกันในแต่ละคน'
      : sessionObj.shuffle_questions
        ? 'รอบสอบนี้มีการ<strong>สุ่มลำดับข้อสอบ</strong>แตกต่างกันในแต่ละคน'
        : sessionObj.shuffle_choices
          ? 'รอบสอบนี้มีการ<strong>สุ่มลำดับตัวเลือก</strong>แตกต่างกันในแต่ละคน'
          : 'ลำดับข้อสอบและตัวเลือกเป็นไปตามที่ครูผู้สอนกำหนด')
    : 'ระบบรองรับการ<strong>สุ่มลำดับข้อสอบและสุ่มลำดับตัวเลือก</strong>แตกต่างกันในแต่ละคนตามที่ครูผู้สอนตั้งค่าไว้';

  const timeDesc = sessionObj
    ? (Number(sessionObj.time_limit_min) > 0
      ? `จำกัดเวลาทำข้อสอบ <strong>${sessionObj.time_limit_min} นาที</strong> และระบบจะ<strong>ส่งกระดาษคำตอบอัตโนมัติทันทีเมื่อหมดเวลา</strong>`
      : 'รอบสอบนี้ไม่จำกัดเวลา แต่ยังคงเฝ้าระวังพฤติกรรมการสอบตลอดเวลาจนกว่าจะกดส่งข้อสอบ')
    : 'หากรอบสอบมีการจำกัดเวลา ระบบจะนับเวลาถอยหลังต่อเนื่องและ<strong>ส่งกระดาษคำตอบอัตโนมัติทันทีเมื่อหมดเวลา</strong>';

  return `
  <div class="rule-section-card danger-card">
    <div class="rule-section-title text-danger">
      <i class="bi bi-eye-fill"></i> 1. พฤติกรรมที่ระบบตรวจจับและบันทึกโดยอัตโนมัติตลอดเวลา
    </div>
    <ul class="rule-list">
      <li><strong>การสลับแท็บ พับหน้าจอ หรือสลับแอปพลิเคชัน (Tab / App Switching):</strong> ห้ามเปลี่ยนแท็บเบราว์เซอร์ พับหน้าต่าง ปิดหน้าเว็บชั่วคราว หรือสลับไปเปิดโปรแกรม/แอปอื่น (เช่น แชต ค้นหาข้อมูล หรือเครื่องมือ AI) ระบบจะตรวจจับทันทีทั้งระหว่างหลุดออกและเมื่อกลับเข้าหน้าสอบ</li>
      <li><strong>การหลุดโฟกัสและเปิดแอปซ้อนทับ (Overlay / Floating / Pop-up / PiP):</strong> ห้ามคลิกออกนอกหน้าต่างสอบ ห้ามเปิดหน้าต่างโปรแกรมอื่นซ้อนทับ รวมถึงห้ามเปิดแอปแบบลอย (Floating App / Bubble), Slide Over หรือ Picture-in-Picture (PiP) ระหว่างทำข้อสอบ <em>(ระบบตรวจจับการเสียโฟกัสทันทีที่แตะหรือคลิกนอกพื้นที่ข้อสอบ — ยกเว้นการใช้งานเครื่องคิดเลข CASIO fx-350MS ที่ฝังอยู่ในระบบ และปุ่มดูมาตรการสอบ)</em></li>
      <li><strong>โหมดเต็มหน้าจอ (Fullscreen Mode):</strong> สำหรับเครื่องคอมพิวเตอร์ ระบบจะเข้าสู่โหมดเต็มหน้าจออัตโนมัติ หากกดปุ่ม <code>ESC</code> หรือออกจากเต็มหน้าจอ ระบบจะ<strong>ส่งเสียงสัญญาณเตือนและแสดงหน้าต่างแจ้งเตือนระบุสาเหตุทันที</strong> (ไม่มีม่านสีดำบังโจทย์ เพื่อให้ยังอ่านข้อสอบได้ขณะกดรับทราบ) และนับเป็นพฤติกรรมผิดกฎ</li>
      <li><strong>การย่อขนาดหน้าต่างหรือแบ่งหน้าจอแบบเข้มงวด (Strict Resize &amp; Split Screen):</strong> ห้ามแบ่งครึ่งหน้าจอหรือย่อหน้าต่างเกินเกณฑ์ที่ระบบกำหนด — <strong>คอมพิวเตอร์/MacBook:</strong> ย่อความกว้างได้ไม่เกิน <code>24px</code> / ความสูงไม่เกิน <code>40px</code> · <strong>iPad/แท็บเล็ต:</strong> ย่อกว้างได้ไม่เกิน <code>24px</code> / สูงไม่เกิน <code>105px</code> (เผื่อแถบเบราว์เซอร์หด–ขยายขณะเลื่อน) · <strong>มือถือ:</strong> ย่อกว้างได้ไม่เกิน <code>20px</code> / สูงไม่เกิน <code>140px</code> (เผื่อแถบ URL ด้านบน–ล่าง) <em>(รองรับการหมุนหน้าจอและการเปิดแป้นพิมพ์บนมือถือ/iPad โดยไม่ตัดแต้มผิดพลาด)</em></li>
      <li><strong>การคัดลอก วาง คลิกขวา และคีย์ลัดต้องห้าม:</strong> ระบบปิดการคลิกขวา การลากคลุมข้อความ การคัดลอก/ตัด/วาง (<code>Ctrl/Cmd+C, X, V</code>) รวมถึงตรวจจับคีย์ลัดจับภาพหน้าจอ (<code>PrintScreen</code> / <code>Cmd+Shift+3/4/5/S</code>), การสั่งพิมพ์หรือบันทึก PDF (<code>Ctrl/Cmd+P</code>), คีย์ลัดสลับหน้าต่าง (<code>Alt+Tab</code> / <code>Alt+F4</code>) และปุ่มฟังก์ชันต้องห้าม (<code>F1, F3, F5, F11</code>) <em>(ยกเว้นการพิมพ์ในช่องคำตอบ เครื่องคิดเลข และการลากจัดลำดับข้อสอบแบบเรียงลำดับ)</em></li>
      <li><strong>เครื่องมือผู้พัฒนา หน้าจอเสริม และส่วนขยาย AI/แปลภาษา:</strong> ระบบตรวจจับการเปิด Developer Tools (<code>F12</code> / Inspect / แถบข้างขนาดใหญ่กว่า <code>160px</code> กว้าง หรือ <code>210px</code> สูง), การต่อหน้าจอแสดงผลมากกว่า 1 จอ (Multi-Monitor) และการใช้ส่วนขยายเบราว์เซอร์ที่แทรกหน้าต่าง AI หรือสั่งแปลภาษาอัตโนมัติ (DOM Guard)</li>
      <li><strong>ห้ามเปิดหลายแท็บและล็อก 1 เครื่องต่อ 1 บัญชี:</strong> ห้ามเปิดหน้าข้อสอบชุดเดียวกันซ้ำหลายแท็บพร้อมกันบนอุปกรณ์เดียว (Multi-Tab Guard) และไม่สามารถเข้าสู่ระบบซ้อนบนหลายอุปกรณ์พร้อมกันได้</li>
    </ul>
  </div>

  <div class="rule-section-card info-card">
    <div class="rule-section-title text-primary">
      <i class="bi bi-fingerprint"></i> 2. ลายน้ำระบุตัวตนและการบันทึกหลักฐานแบบเรียลไทม์ (Watermark &amp; Audit Trail)
    </div>
    <ul class="rule-list">
      <li><strong>ลายน้ำดิจิทัลแบบเคลื่อนที่ (Dynamic Watermark):</strong> หน้าจอข้อสอบจะแสดง <strong>รหัสนักเรียน ชื่อ-นามสกุล รหัสรอบสอบ และเวลาปัจจุบัน</strong> ซ้อนทับจาง ๆ ทั่วหน้าจอ และเปลี่ยนตำแหน่งทุก 15 วินาที เพื่อตรวจสอบย้อนหลังหากมีการถ่ายภาพหน้าจอด้วยอุปกรณ์ภายนอก</li>
      <li><strong>การบันทึกหลักฐานแยกฝั่งเซิร์ฟเวอร์แบบเรียลไทม์:</strong> ทุกครั้งที่ตรวจพบพฤติกรรมผิดปกติ ระบบจะสร้างรหัสเหตุการณ์เฉพาะ (UUID) และบันทึก <strong>วัน-เวลา หมายเลขข้อที่กำลังทำ รหัสและประเภทพฤติกรรม ข้อมูลอุปกรณ์/เบราว์เซอร์ ขนาดหน้าจอ และจำนวนครั้งสะสม</strong> ส่งไปยังฐานข้อมูลของครูผู้สอนทันที (มีคิวสำรองกรณีอินเทอร์เน็ตสะดุด) <em>(การรีเฟรชหน้าเว็บหรือล้างแคชไม่สามารถลบประวัติหรือรีเซ็ตเวลาสอบได้)</em></li>
    </ul>
  </div>

  <div class="rule-section-card warn-card">
    <div class="rule-section-title text-warning-emphasis">
      <i class="bi bi-exclamation-triangle-fill"></i> 3. เกณฑ์การแจ้งเตือนและการบังคับส่งข้อสอบอัตโนมัติ
    </div>
    <ul class="rule-list">
      <li><strong>ครั้งที่ 1 – ${MAX_CHEAT_STRIKES - 1} (แจ้งเตือนพร้อมบันทึกหลักฐาน):</strong> ระบบจะส่งเสียงสัญญาณเตือนและแสดงหน้าต่างแจ้งเตือนระบุสาเหตุพร้อมฉากหลังโปร่งบาง (ไม่มีม่านดำบังโจทย์) ทุกครั้ง พร้อมอัปเดตจำนวนครั้งสะสมที่แถบด้านบน (<code>เฝ้าระวัง: X / ${MAX_CHEAT_STRIKES} ครั้ง</code>)</li>
      <li><strong>สะสมครบ ${MAX_CHEAT_STRIKES} ครั้ง (บังคับส่งข้อสอบทันที):</strong> ระบบจะทำการ <strong>บังคับส่งกระดาษคำตอบอัตโนมัติทันที</strong> และติดสถานะ <strong>"บังคับส่ง (ผิดกฎการสอบ)"</strong></li>
      <li><strong>การพิจารณาผลสอบ:</strong> หลักฐานบันทึกพฤติกรรมทั้งหมดจะถูกส่งให้ครูผู้สอนพิจารณาตามระเบียบการวัดผล ซึ่งอาจมีผลต่อการ <strong>หักคะแนน ปรับผลสอบเป็นโมฆะ หรือเรียกสอบใหม่</strong></li>
    </ul>
  </div>

  <div class="rule-section-card">
    <div class="rule-section-title text-dark">
      <i class="bi bi-check2-square text-primary"></i> 4. มาตรฐานข้อสอบและการเตรียมตัวก่อนเริ่มสอบ (ป้องกันการถูกเตือนโดยไม่ตั้งใจ)
    </div>
    <ul class="rule-list">
      <li><strong>มาตรฐานข้อสอบและเวลา:</strong> ${shuffleDesc} และ ${timeDesc}</li>
      <li><strong>ตั้งค่าการซูมและขนาดหน้าจอให้พร้อม:</strong> คงระดับการซูมเบราว์เซอร์ (Browser Zoom) ไว้ที่ <strong>100%</strong> ขยายหน้าต่างเบราว์เซอร์ให้เต็มจอ และปิดหน้าต่าง Split Screen / Slide Over / PiP / แอปแชตที่ลอยอยู่ทั้งหมดก่อนกดเริ่มสอบ</li>
      <li><strong>ปิดการแจ้งเตือนและส่วนขยายเบราว์เซอร์:</strong> เปิดโหมด <strong>ห้ามรบกวน (Do Not Disturb)</strong> เพื่อกันป๊อปอัปจาก LINE, Discord, อีเมล หรือแชตเด้งขึ้นมารบกวน และปิดส่วนขยาย AI หรือแปลภาษาอัตโนมัติก่อนเข้าทำข้อสอบ</li>
      <li><strong>ความพร้อมของอุปกรณ์และการใช้งาน:</strong> ตรวจสอบแบตเตอรี่ เสียบสายชาร์จ และสัญญาณอินเทอร์เน็ตให้พร้อม ระหว่างสอบห้ามกด Refresh (<code>F5</code>), ปุ่มย้อนกลับ (Back) หรือปิดแท็บเบราว์เซอร์</li>
    </ul>
  </div>

  <div class="rule-section-card success-card mb-0">
    <div class="rule-section-title text-success">
      <i class="bi bi-life-preserver"></i> 5. ตัวช่วยที่อนุญาตและแนวทางปฏิบัติเมื่อเกิดเหตุสุดวิสัย
    </div>
    <ul class="rule-list">
      <li><strong>สิ่งที่อนุญาตระหว่างสอบ:</strong> สามารถเปิดใช้ <strong>เครื่องคิดเลข CASIO fx-350MS</strong> ที่ฝังอยู่ในระบบ และคลิกปุ่ม <strong>เฝ้าระวัง / มาตรการสอบ</strong> เพื่อทบทวนกติกาได้ตามปกติโดยไม่ถือเป็นการกระทำผิดกฎ</li>
      <li><strong>บันทึกคำตอบอัตโนมัติ (Auto-Save):</strong> ทุกครั้งที่เลือกคำตอบ ระบบจะบันทึกไว้ในเครื่องทันทีและซิงก์ขึ้นคลาวด์เป็นระยะ (ทุก 45 วินาที) หากอินเทอร์เน็ตหลุดชั่วคราว (แถบด้านบนขึ้น <strong>ออฟไลน์</strong>) นักเรียนยังทำข้อสอบต่อได้ และรอสัญญาณกลับมาแล้วจึงกดส่งข้อสอบ</li>
      <li><strong>กรณีเครื่องค้าง ไฟดับ หรือเบราว์เซอร์ปิดตัวลง:</strong> ให้<strong>แจ้งครูผู้คุมสอบทันที</strong> จากนั้นเข้าสู่ระบบใหม่และกดปุ่ม <strong>"ทำข้อสอบต่อจากเดิม"</strong> ระบบจะกู้คืนคำตอบเดิมให้อัตโนมัติ <em>(เวลาสอบและจำนวนครั้งที่เฝ้าระวังยังคงนับต่อเนื่องจากเดิม)</em></li>
    </ul>
  </div>
`;
}

function openAntiCheatPolicyModal() {
  if (EXAM_STATE) {
    EXAM_STATE.isViewingRules = true;
  }
  const body = document.getElementById('antiCheatPolicyBody');
  if (body) {
    body.innerHTML = buildAntiCheatPolicyHTML(EXAM_STATE ? EXAM_STATE.session : null);
  }
  bootstrap.Modal.getOrCreateInstance(document.getElementById('antiCheatPolicyModal')).show();
}

// #endregion

// #region JS: 03. Auth API, Session Lock & Heartbeat
/* ==================== ระบบสถานะออนไลน์และล็อก 1 เครื่องต่อ 1 บัญชี ==================== */
const SESSION_LOCK_TTL_SEC = 30;
// หมายเหตุ: หากต้องการลดโหลด Edge Function โดยปรับเป็น 25000 ms ต้องแก้ TTL ฝั่ง student-login เป็น 60-90 วินาทีก่อน
const SESSION_HEARTBEAT_MS = 10000;
let STUDENT_HEARTBEAT_TIMER = null;
let STUDENT_SESSION_TOKEN = sessionStorage.getItem('ASTRO_STUDENT_SESSION_TOKEN') || '';
let STUDENT_SESSION_CLAIMED = false;
let STUDENT_SESSION_SELECT_OK = false;
let STUDENT_HEARTBEAT_INFLIGHT = false;
let AUTH_SESSION_SEQ = 0;
let IS_LOGGING_IN = false;
let IS_LOGGING_OUT = false;
let STUDENT_AUTH_TOKEN = sessionStorage.getItem('ASTRO_STUDENT_AUTH_TOKEN') || '';

async function callEdgeFn(fnName, payload, { timeoutMs = 12000, keepalive = false, rawErrorText = false } = {}) {
  const baseUrl = (typeof SUPABASE_CONFIG !== 'undefined' && SUPABASE_CONFIG.URL)
    ? SUPABASE_CONFIG.URL.replace(/\/$/, '')
    : '';
  const anonKey = (typeof SUPABASE_CONFIG !== 'undefined' && SUPABASE_CONFIG.ANON_KEY)
    ? SUPABASE_CONFIG.ANON_KEY
    : '';
  if (!baseUrl || !anonKey) {
    throw new Error('ไม่พบไฟล์ตั้งค่า config.js กรุณาตรวจสอบว่าวางไฟล์คู่กันในโฟลเดอร์เดียวกัน');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(`${baseUrl}/functions/v1/${fnName}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': anonKey,
        'Authorization': `Bearer ${anonKey}`
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
      keepalive
    });

    if (rawErrorText && !resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`HTTP ${resp.status}: ${errText.slice(0, 160)}`);
    }

    const raw = await resp.text();
    let data = {};
    try {
      data = raw ? JSON.parse(raw) : {};
    } catch (_) {
      throw new Error(`เซิร์ฟเวอร์ตอบกลับไม่ถูกต้อง (HTTP ${resp.status})`);
    }
    if (!resp.ok || data.ok === false) {
      const err = new Error(data.error || `เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ (HTTP ${resp.status})`);
      err.status = resp.status;
      err.code = data.code || '';
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function callStudentLoginApi(payload, timeoutMs = 12000) {
  return callEdgeFn('student-login', payload, {
    timeoutMs,
    keepalive: Boolean(payload && payload.action === 'logout')
  });
}

function getOrCreateStudentSessionToken() {
  if (!STUDENT_SESSION_TOKEN) {
    STUDENT_SESSION_TOKEN = (window.crypto && typeof window.crypto.randomUUID === 'function')
      ? window.crypto.randomUUID()
      : `ST_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    try { sessionStorage.setItem('ASTRO_STUDENT_SESSION_TOKEN', STUDENT_SESSION_TOKEN); } catch (_) { }
  }
  return STUDENT_SESSION_TOKEN;
}

function getStudentDeviceInfo() {
  const ua = navigator.userAgent || '';
  let device = 'Desktop';
  if (/iPad|Tablet/i.test(ua) || ((navigator.platform === 'MacIntel' || /Macintosh/i.test(ua)) && navigator.maxTouchPoints > 1)) {
    device = 'iPad/Tablet';
  } else if (/iPhone/i.test(ua)) {
    device = 'iPhone Mobile';
  } else if (/Android/i.test(ua)) {
    device = /Mobile/i.test(ua) ? 'Android Mobile' : 'Android Tablet';
  }

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/CriOS\//i.test(ua) || (/Chrome\//i.test(ua) && !/Edg\//i.test(ua))) browser = 'Chrome';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (/Firefox\//i.test(ua) || /FxiOS\//i.test(ua)) browser = 'Firefox';

  const sw = window.screen ? window.screen.width : window.innerWidth;
  const sh = window.screen ? window.screen.height : window.innerHeight;
  return `${device} · ${browser} · ${sw}x${sh}`;
}

async function claimStudentActiveSession(_studentId) {
  // โหมด Edge Function: ตรวจและจับจองเครื่องฝั่งเซิร์ฟเวอร์ใน action login / restore แล้ว
  if (!STUDENT_AUTH_TOKEN) {
    throw new Error('เซสชันไม่สมบูรณ์ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
  }
  STUDENT_SESSION_CLAIMED = true;
  STUDENT_SESSION_SELECT_OK = true;
}

async function sendStudentSessionHeartbeat() {
  if (!CURRENT_STUDENT || !STUDENT_AUTH_TOKEN || IS_LOGGING_OUT || STUDENT_HEARTBEAT_INFLIGHT) return;
  const mySeq = AUTH_SESSION_SEQ;
  STUDENT_HEARTBEAT_INFLIGHT = true;

  try {
    await callStudentLoginApi({
      action: 'heartbeat',
      student_auth_token: STUDENT_AUTH_TOKEN,
      device_info: getStudentDeviceInfo()
    }, 8000);
  } catch (err) {
    if (IS_LOGGING_OUT || mySeq !== AUTH_SESSION_SEQ || !CURRENT_STUDENT) return;
    if (err.status === 401 || err.code === 'SESSION_REVOKED' || err.code === 'UNAUTHORIZED') {
      stopStudentSessionHeartbeat();
      alert(err.message || 'เซสชันของคุณถูกปลดล็อกหรือออกจากระบบโดยครูผู้สอน กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      studentLogout(true);
    }
  } finally {
    STUDENT_HEARTBEAT_INFLIGHT = false;
  }
}

function startStudentSessionHeartbeat() {
  stopStudentSessionHeartbeat();
  STUDENT_HEARTBEAT_TIMER = setInterval(sendStudentSessionHeartbeat, SESSION_HEARTBEAT_MS);
}

function stopStudentSessionHeartbeat() {
  if (STUDENT_HEARTBEAT_TIMER) {
    clearInterval(STUDENT_HEARTBEAT_TIMER);
    STUDENT_HEARTBEAT_TIMER = null;
  }
}

function releaseStudentActiveSessionBg(_studentId, _token, authTokenOverride = '') {
  const tok = authTokenOverride || STUDENT_AUTH_TOKEN;
  if (!tok) return;
  try {
    callStudentLoginApi({ action: 'logout', student_auth_token: tok }, 2500).catch(() => { });
  } catch (_) { }
}

function hideAllAppModals() {
  ['confirmSubmitModal', 'cheatWarningModal', 'startRulesModal', 'antiCheatPolicyModal', 'submitResultModal', 'resultReviewModal'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    try {
      const inst = bootstrap.Modal.getInstance(el);
      if (inst) inst.hide();
    } catch (_) { }
    el.classList.remove('show');
    el.setAttribute('aria-hidden', 'true');
    el.style.display = 'none';
  });
  document.querySelectorAll('.modal-backdrop').forEach(b => b.remove());
  document.body.classList.remove('modal-open');
  document.body.style.removeProperty('padding-right');
  document.body.style.removeProperty('overflow');
}

// #endregion

// #region JS: 04. App Init, Network, Login & Logout
/* ==================== โหลดข้อมูลเริ่มต้น & เซสชันนักเรียน ==================== */
window.addEventListener('DOMContentLoaded', async () => {
  const loginForm = document.getElementById('studentLoginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', handleStudentLogin);
  }

  const client = resolveSupabaseClient();
  if (!client) {
    const msg = document.getElementById('stLoginMsg');
    if (msg) {
      msg.textContent = 'ไม่พบการเชื่อมต่อฐานข้อมูล (กรุณาตรวจสอบว่าวางไฟล์ student.html คู่กับไฟล์ config.js ในโฟลเดอร์เดียวกัน)';
    }
  } else {
    try {
      const { data } = await client.from('app_settings').select('*').eq('id', 1).limit(1);
      const setting = Array.isArray(data) ? data[0] : data;
      if (setting) {
        if (setting.school_name) {
          document.getElementById('loginSchoolSubtitle').textContent = `รายวิชาโลก ดาราศาสตร์ และอวกาศ · ${setting.school_name}`;
          document.getElementById('portalSchoolName').textContent = setting.school_name;
        }
        if (setting.logo_url) {
          applyStudentLogos(setting.logo_url);
        }
      }
    } catch (_) { }
  }

  const savedToken = sessionStorage.getItem('ASTRO_STUDENT_AUTH_TOKEN') || '';
  if (savedToken) {
    const mySeq = AUTH_SESSION_SEQ;
    try {
      const res = await callStudentLoginApi({
        action: 'restore',
        student_auth_token: savedToken,
        device_info: getStudentDeviceInfo()
      });
      if (mySeq !== AUTH_SESSION_SEQ || IS_LOGGING_OUT) return;
      STUDENT_AUTH_TOKEN = savedToken;
      STUDENT_SESSION_TOKEN = res.session_token || '';
      STUDENT_SESSION_CLAIMED = true;
      STUDENT_SESSION_SELECT_OK = true;
      CURRENT_STUDENT = res.student;
      try {
        sessionStorage.setItem('ASTRO_STUDENT_SESSION', JSON.stringify(res.student));
        sessionStorage.setItem('ASTRO_STUDENT_SESSION_TOKEN', STUDENT_SESSION_TOKEN);
      } catch (_) { }
      showPortalView();
    } catch (err) {
      STUDENT_AUTH_TOKEN = '';
      STUDENT_SESSION_TOKEN = '';
      sessionStorage.removeItem('ASTRO_STUDENT_AUTH_TOKEN');
      sessionStorage.removeItem('ASTRO_STUDENT_SESSION');
      sessionStorage.removeItem('ASTRO_STUDENT_SESSION_TOKEN');
      const msg = document.getElementById('stLoginMsg');
      if (msg && err && err.message && !(err instanceof SyntaxError)) msg.textContent = err.message;
    }
  }

  const confirmModalEl = document.getElementById('confirmSubmitModal');
  if (confirmModalEl) {
    confirmModalEl.addEventListener('hidden.bs.modal', () => {
      if (EXAM_STATE && !EXAM_STATE.isSubmitting) {
        EXAM_STATE.isConfirmingSubmit = false;
      }
    });
  }

  const policyModalEl = document.getElementById('antiCheatPolicyModal');
  if (policyModalEl) {
    policyModalEl.addEventListener('hidden.bs.modal', () => {
      if (EXAM_STATE) {
        EXAM_STATE.isViewingRules = false;
      }
    });
  }

  initNetworkListeners();
  initFx350Calculator();
  if (typeof initPdfViewer === 'function') initPdfViewer();
  initAntiCheatListeners();
});

function initNetworkListeners() {
  const updateNetUI = () => {
    const isOnline = navigator.onLine !== false;
    const pill = document.getElementById('networkStatusPill');
    const txt = document.getElementById('networkStatusText');
    const banner = document.getElementById('offlineBanner');
    if (pill && txt) {
      pill.classList.toggle('offline', !isOnline);
      txt.textContent = isOnline ? 'ออนไลน์' : 'ออฟไลน์';
    }
    if (banner) {
      banner.classList.toggle('hidden', isOnline || !isExamActive());
    }
    if (isOnline && isExamActive()) {
      syncProgressToCloud();
    }
  };
  window.addEventListener('online', updateNetUI);
  window.addEventListener('offline', updateNetUI);
  updateNetUI();
}

async function handleStudentLogin(e) {
  if (e && e.preventDefault) e.preventDefault();
  if (IS_LOGGING_IN || IS_LOGGING_OUT) return;
  IS_LOGGING_IN = true;
  const mySeq = ++AUTH_SESSION_SEQ;

  const btn = document.getElementById('btnStLogin');
  const msg = document.getElementById('stLoginMsg');
  btn.disabled = true;
  msg.textContent = '';

  try {
    const stId = document.getElementById('stLoginId').value.trim();
    const pass = document.getElementById('stLoginPass').value.trim();
    if (!stId) {
      throw new Error('กรุณากรอกรหัสนักเรียน');
    }

    const res = await callStudentLoginApi({
      action: 'login',
      student_id: stId,
      password: pass,
      client_session_token: getOrCreateStudentSessionToken(),
      device_info: getStudentDeviceInfo()
    });

    if (mySeq !== AUTH_SESSION_SEQ) return;
    STUDENT_AUTH_TOKEN = res.student_auth_token || '';
    STUDENT_SESSION_TOKEN = res.session_token || '';
    STUDENT_SESSION_CLAIMED = true;
    STUDENT_SESSION_SELECT_OK = true;
    CURRENT_STUDENT = res.student;

    try {
      sessionStorage.setItem('ASTRO_STUDENT_AUTH_TOKEN', STUDENT_AUTH_TOKEN);
      sessionStorage.setItem('ASTRO_STUDENT_SESSION', JSON.stringify(res.student));
      sessionStorage.setItem('ASTRO_STUDENT_SESSION_TOKEN', STUDENT_SESSION_TOKEN);
    } catch (_) { }

    showPortalView();
  } catch (err) {
    if (mySeq === AUTH_SESSION_SEQ) {
      msg.textContent = err.message || 'เข้าสู่ระบบไม่สำเร็จ';
    }
  } finally {
    IS_LOGGING_IN = false;
    btn.disabled = false;
  }
}

function studentLogout(force = false) {
  if (IS_LOGGING_OUT) return;
  if (!force && EXAM_STATE && !confirm('คุณกำลังอยู่ในระหว่างทำข้อสอบ ต้องการออกจากระบบใช่หรือไม่?')) return;
  if (typeof pdfViewerResetForLogout === 'function') pdfViewerResetForLogout();
  IS_LOGGING_OUT = true;
  AUTH_SESSION_SEQ++;

  const prevStudentId = CURRENT_STUDENT ? CURRENT_STUDENT.student_id : '';
  const prevToken = STUDENT_SESSION_TOKEN;
  const prevAuthToken = STUDENT_AUTH_TOKEN;

  stopStudentSessionHeartbeat();
  stopExamTimers();
  hideAllAppModals();

  STUDENT_AUTH_TOKEN = '';
  STUDENT_SESSION_TOKEN = '';
  STUDENT_SESSION_CLAIMED = false;
  STUDENT_SESSION_SELECT_OK = false;
  LAST_VIOLATION_MS = 0;
  LAST_VIOLATION_BY_CODE = {};
  EXAM_STATE = null;
  CURRENT_STUDENT = null;
  HAS_UNSAVED_ANSWERS = false;
  ANSWER_REV = 0;
  SYNCED_ANSWER_REV = 0;

  ['ASTRO_STUDENT_AUTH_TOKEN', 'ASTRO_STUDENT_SESSION', 'ASTRO_STUDENT_SESSION_TOKEN'].forEach((k) => {
    try { sessionStorage.removeItem(k); } catch (_) { }
  });

  if (!force && prevAuthToken) {
    releaseStudentActiveSessionBg(prevStudentId, prevToken, prevAuthToken);
  }

  const idEl = document.getElementById('stLoginId');
  const passEl = document.getElementById('stLoginPass');
  const msgEl = document.getElementById('stLoginMsg');
  const btnEl = document.getElementById('btnStLogin');
  if (idEl) idEl.value = '';
  if (passEl) passEl.value = '';
  if (msgEl) msgEl.textContent = '';
  if (btnEl) btnEl.disabled = false;
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }

  if (typeof pdfViewerResetForLogout === 'function') pdfViewerResetForLogout();
  ['offlineBanner', 'floatingCalc', 'floatingPdfViewer'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  });

  ['offlineBanner', 'floatingCalc', 'floatingPdfViewer'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  });

  document.body.classList.remove('exam-locked');
  document.getElementById('studentExamView').classList.add('hidden');
  document.getElementById('studentPortalView').classList.add('hidden');
  document.getElementById('studentLoginView').classList.remove('hidden');

  setTimeout(() => { IS_LOGGING_OUT = false; }, 300);
}

window.addEventListener('pageshow', (event) => {
  if (event.persisted && !sessionStorage.getItem('ASTRO_STUDENT_SESSION')) {
    studentLogout(true);
  }
});

function showPortalView() {
  if (!CURRENT_STUDENT) return;
  const offlineBanner = document.getElementById('offlineBanner');
  if (offlineBanner) offlineBanner.classList.add('hidden');
  const calcEl = document.getElementById('floatingCalc');
  if (calcEl) calcEl.classList.add('hidden');
  if (typeof pdfViewerHidePanelOnly === 'function') pdfViewerHidePanelOnly();
  document.getElementById('studentLoginView').classList.add('hidden');
  document.getElementById('studentExamView').classList.add('hidden');
  document.getElementById('studentPortalView').classList.remove('hidden');
  document.body.classList.remove('exam-locked');

  document.getElementById('portalStudentName').textContent = CURRENT_STUDENT.full_name;
  document.getElementById('portalStudentMeta').textContent =
    `รหัส ${CURRENT_STUDENT.student_id} · ชั้น ${CURRENT_STUDENT.grade_level}/${CURRENT_STUDENT.room} เลขที่ ${CURRENT_STUDENT.class_no || '-'}`;

  startStudentSessionHeartbeat();
  loadStudentPortal();
}

// #endregion

// #region JS: 05. Student Portal & History
/* ==================== โหลดรายการสอบและประวัติของนักเรียน ==================== */
async function loadStudentPortal() {
  if (!CURRENT_STUDENT || !STUDENT_AUTH_TOKEN) return;
  const mySeq = AUTH_SESSION_SEQ;
  const alertEl = document.getElementById('portalAlert');
  alertEl.className = 'alert alert-info border-0 rounded-3 shadow-sm py-2 px-3 d-flex align-items-center';
  alertEl.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> กำลังโหลดรายการสอบ...';
  alertEl.classList.remove('hidden');

  try {
    const res = await callStudentLoginApi({
      action: 'portal',
      student_auth_token: STUDENT_AUTH_TOKEN
    });
    if (mySeq !== AUTH_SESSION_SEQ || !CURRENT_STUDENT) return;

    PORTAL_SESSIONS = res.sessions || [];
    PORTAL_SUBMISSIONS = res.submissions || [];

    alertEl.classList.add('hidden');
    renderPortalSessions();
    renderPortalHistory();
  } catch (err) {
    if (err.status === 401 || err.code === 'SESSION_REVOKED' || err.code === 'UNAUTHORIZED') {
      alert(err.message || 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
      studentLogout(true);
      return;
    }
    alertEl.className = 'alert alert-danger border-0 rounded-3 py-2 px-3';
    alertEl.textContent = 'โหลดข้อมูลไม่สำเร็จ: ' + err.message;
  }
}

function renderPortalSessions() {
  const grid = document.getElementById('openSessionsGrid');
  const now = Date.now();
  const openList = PORTAL_SESSIONS.filter(se => se.status === 'Open');
  document.getElementById('portalOpenCount').textContent = `${openList.length} รายการ`;

  if (!openList.length) {
    grid.innerHTML = `<div class="col-12"><div class="card-modern p-5 text-center text-muted">
    <i class="bi bi-calendar2-x fs-1 d-block mb-2 opacity-50"></i>
    ยังไม่มีรอบการสอบที่เปิดอยู่ในขณะนี้
  </div></div>`;
    return;
  }

  grid.innerHTML = openList.map(se => {
    const mySubs = PORTAL_SUBMISSIONS.filter(s => s.session_id === se.session_id);
    const completedSubs = mySubs.filter(s => String(s.status).startsWith('Submitted') || String(s.status).toLowerCase().includes('cheat'));
    const inProgressSub = mySubs.find(s => s.status === 'InProgress');
    const maxAtt = Number(se.max_attempts) || 1;
    const usedAtt = completedSubs.length;

    const startMs = se.start_at ? new Date(se.start_at).getTime() : 0;
    const endMs = se.end_at ? new Date(se.end_at).getTime() : 0;
    const notStartedYet = startMs && now < startMs;
    const expired = endMs && now > endMs;

    let actionBtn = '';
    if (inProgressSub) {
      actionBtn = `<button class="btn btn-warning fw-bold w-100 rounded-3 text-dark" onclick="openStartRules('${esc(se.session_id)}')">
      <i class="bi bi-arrow-repeat me-1"></i> ทำข้อสอบต่อจากเดิม
    </button>`;
    } else if (usedAtt >= maxAtt) {
      actionBtn = `<button class="btn btn-light border w-100 rounded-3 text-success fw-semibold" disabled>
      <i class="bi bi-check-circle-fill me-1"></i> ส่งข้อสอบครบสิทธิ์แล้ว (${usedAtt}/${maxAtt})
    </button>`;
    } else if (notStartedYet) {
      actionBtn = `<button class="btn btn-light border w-100 rounded-3 text-muted" disabled>
      ยังไม่ถึงเวลาเปิดสอบ
    </button>`;
    } else if (expired) {
      actionBtn = `<button class="btn btn-light border w-100 rounded-3 text-danger" disabled>
      หมดเวลาทำข้อสอบแล้ว
    </button>`;
    } else {
      actionBtn = `<button class="btn btn-brand w-100 rounded-3" onclick="openStartRules('${esc(se.session_id)}')">
      <i class="bi bi-pencil-square me-1"></i> เข้าทำข้อสอบ (${usedAtt}/${maxAtt})
    </button>`;
    }

    const canAttachPdfBeforeExam = (usedAtt < maxAtt) && !expired;
    const pdfAttachBoxHTML = (typeof renderPortalPdfAttachBox === 'function')
      ? renderPortalPdfAttachBox(se, canAttachPdfBeforeExam)
      : '';

    return `<div class="col-md-6">
 <div class="session-card">
   <div>
     <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
       <span class="badge bg-primary bg-opacity-10 text-primary">${esc(se.course_type || 'รายวิชาโลก ดาราศาสตร์ฯ')}</span>
       ${(se.requires_access_code ?? Boolean(se.access_code)) ? '<span class="badge bg-warning text-dark"><i class="bi bi-key-fill"></i> ใช้รหัสเข้าสอบ</span>' : '<span class="badge bg-success bg-opacity-10 text-success">เปิดสอบทั่วไป</span>'}
     </div>
     <h6 class="fw-bold text-dark mb-2">${esc(se.title)}</h6>
     <div class="d-flex flex-wrap gap-2 mb-3">
       <span class="meta-chip"><i class="bi bi-list-ol"></i> ${se.question_count ?? (se.question_ids || []).length} ข้อ</span>
       <span class="meta-chip"><i class="bi bi-clock"></i> ${Number(se.time_limit_min) ? se.time_limit_min + ' นาที' : 'ไม่จำกัดเวลา'}</span>
       <span class="meta-chip"><i class="bi bi-arrow-repeat"></i> สอบได้ ${maxAtt} ครั้ง</span>
     </div>
     ${pdfAttachBoxHTML}
   </div>
   <div>${actionBtn}</div>
 </div>
  </div>`;
  }).join('');
}

function renderPortalHistory() {
  const tbody = document.getElementById('historyTableBody');
  const done = PORTAL_SUBMISSIONS.filter(s => String(s.status).startsWith('Submitted') || String(s.status).toLowerCase().includes('cheat'))
    .sort((a, b) => new Date(b.submitted_at || 0) - new Date(a.submitted_at || 0));

  if (!done.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted py-4">ยังไม่มีประวัติการส่งข้อสอบ</td></tr>';
    return;
  }

  const seMap = new Map(PORTAL_SESSIONS.map(s => [s.session_id, s]));
  tbody.innerHTML = done.map(sub => {
    const se = seMap.get(sub.session_id) || {};
    const showScore = se.show_score !== false;
    const showAns = se.show_answers === true;
    const isFlagged = String(sub.status).toLowerCase().includes('cheat') || String(sub.status).includes('Flagged');
    const cheatCnt = Number(sub.cheat_count) || (Array.isArray(sub.cheat_logs) ? sub.cheat_logs.length : 0);

    let statusHtml = '';
    if (isFlagged) {
      statusHtml = '<span class="badge bg-danger">บังคับส่ง (ผิดกฎการสอบ)</span>';
    } else if (sub.status === 'SubmittedAuto') {
      statusHtml = '<span class="badge bg-warning text-dark">ส่งอัตโนมัติ (หมดเวลา)</span>';
    } else {
      statusHtml = '<span class="badge bg-success bg-opacity-10 text-success border border-success border-opacity-25">ส่งเรียบร้อย</span>';
    }
    if (cheatCnt > 0 && !isFlagged) {
      statusHtml += ` <span class="badge bg-warning bg-opacity-25 text-dark border border-warning" title="จำนวนครั้งที่ระบบแจ้งเตือนระหว่างสอบ">เตือน ${cheatCnt} ครั้ง</span>`;
    }

    return `<tr>
    <td>
      <div class="fw-semibold text-dark">${esc(se.title || sub.session_id)}</div>
      <div class="small text-muted">${sub.submitted_at ? new Date(sub.submitted_at).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }) : '-'}</div>
    </td>
    <td class="text-center fw-bold">${showScore ? `${sub.score}/${sub.max_score}` : '<span class="text-muted">รอประกาศผล</span>'}</td>
    <td class="text-center">${showScore ? `${sub.percent}%` : '-'}</td>
    <td class="text-center small">${sub.duration_sec ? `${(sub.duration_sec / 60).toFixed(1)} นาที` : '-'}</td>
    <td>${statusHtml}</td>
    <td class="text-end text-nowrap">
      ${showAns ? `<button class="btn btn-sm btn-outline-primary rounded-3" onclick="openAnswerReview('${esc(sub.session_id)}')">ดูเฉลยละเอียด</button>` : ''}
    </td>
  </tr>`;
  }).join('');
}

// #endregion

// #region JS: 06. Pre-Exam Rules & Shuffle
/* ==================== เริ่มต้นการสอบ & Anti-Cheat Engine ==================== */
function openStartRules(sessionId) {
  const se = PORTAL_SESSIONS.find(s => s.session_id === sessionId);
  if (!se) return;
  PENDING_SESSION = se;

  // 1) ปิดหน้าต่างตัวอย่าง PDF ที่อาจเปิดค้างอยู่บนหน้า Portal ก่อนเปิดหน้ากติกาสอบ
  if (typeof pdfViewerHidePanelOnly === 'function') pdfViewerHidePanelOnly();

  document.getElementById('ruleSessionTitle').textContent = se.title;
  document.getElementById('startRuleErr').textContent = '';
  document.getElementById('inputAccessCode').value = '';
  document.getElementById('accessCodeInputWrap').classList.toggle('hidden', !(se.requires_access_code ?? Boolean(se.access_code)));

  const chips = [
    `<span class="meta-chip"><i class="bi bi-list-ol text-primary"></i> ${se.question_count ?? (se.question_ids || []).length} ข้อ</span>`,
    `<span class="meta-chip"><i class="bi bi-clock text-primary"></i> ${Number(se.time_limit_min) ? se.time_limit_min + ' นาที' : 'ไม่จำกัดเวลา'}</span>`,
    `<span class="meta-chip"><i class="bi bi-shuffle text-primary"></i> ${se.shuffle_questions ? 'สุ่มข้อสอบ' : 'เรียงตามชุด'}${se.shuffle_choices ? ' · สุ่มตัวเลือก' : ''}</span>`,
    `<span class="meta-chip text-danger bg-danger bg-opacity-10"><i class="bi bi-shield-exclamation"></i> เฝ้าระวังสูงสุด ${MAX_CHEAT_STRIKES} ครั้ง</span>`
  ];

  // 2) เพิ่มป้ายแจ้งสถานะไฟล์ PDF (ถ้ามี) ต่อท้ายรายการชิปใน Modal กติกาสอบ
  const pdfChip = (typeof getPortalPdfStatusChipHTML === 'function')
    ? getPortalPdfStatusChipHTML(se)
    : '';
  if (pdfChip) chips.push(pdfChip);

  document.getElementById('ruleSessionMetaChips').innerHTML = chips.join('');
  document.getElementById('startRulesDetailedContent').innerHTML = buildAntiCheatPolicyHTML(se);

  // รีเซ็ตกล่องยืนยันความยินยอมทุกครั้งก่อนเปิด Modal
  const chk = document.getElementById('chkAcceptRules');
  chk.checked = false;
  toggleStartConsent();

  bootstrap.Modal.getOrCreateInstance(document.getElementById('startRulesModal')).show();
}

function toggleStartConsent() {
  const chk = document.getElementById('chkAcceptRules');
  const lbl = document.getElementById('consentBoxLabel');
  const btn = document.getElementById('btnConfirmStartExam');
  const accepted = Boolean(chk && chk.checked);
  if (lbl) lbl.classList.toggle('checked', accepted);
  if (btn) btn.disabled = !accepted;
  if (accepted) {
    document.getElementById('startRuleErr').textContent = '';
  }
}

function shuffleArray(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// #endregion
