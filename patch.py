import re
import sys
from pathlib import Path

SRC_FILE = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("student.html")
OUT_FILE = Path("student_policy_updated.html")

POLICY_STYLE_ID = "policyGraphicStyleV1"

POLICY_GRAPHIC_STYLE = r"""<style id="policyGraphicStyleV1">
  /* ==================== กราฟิกสรุปมาตรการป้องกันการทุจริต (หน้าพอร์ทัล & หน้าล็อกอิน) ==================== */
  .quick-proctor-card {
    background: linear-gradient(135deg, #F8FAFC 0%, #EFF6FF 55%, #FEF2F2 100%);
    border: 1px solid #BFDBFE;
    border-radius: 18px;
    padding: 1rem 1.15rem;
    margin-bottom: 1.5rem;
    box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
  }

  .qp-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    margin-bottom: 0.85rem;
  }

  .qp-title-group {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    min-width: 0;
  }

  .qp-shield-badge {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: #2563EB;
    color: #FFFFFF;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 1.2rem;
    flex-shrink: 0;
    box-shadow: 0 4px 10px rgba(37, 99, 235, 0.22);
  }

  .qp-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.6rem;
    margin-bottom: 0.85rem;
  }

  @media (min-width: 576px) {
    .qp-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  @media (min-width: 992px) {
    .qp-grid {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
  }

  .qp-tile {
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    border-radius: 13px;
    padding: 0.7rem 0.65rem;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    gap: 0.25rem;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
    transition: transform 0.14s ease, box-shadow 0.14s ease;
  }

  .qp-tile:hover {
    transform: translateY(-1px);
    box-shadow: 0 4px 10px rgba(15, 23, 42, 0.06);
  }

  .qp-tile.tone-red { border-color: #FECACA; background: linear-gradient(180deg, #FFFFFF 0%, #FEF2F2 100%); }
  .qp-tile.tone-amber { border-color: #FDE68A; background: linear-gradient(180deg, #FFFFFF 0%, #FFFBEB 100%); }
  .qp-tile.tone-purple { border-color: #DDD6FE; background: linear-gradient(180deg, #FFFFFF 0%, #F5F3FF 100%); }
  .qp-tile.tone-blue { border-color: #BFDBFE; background: linear-gradient(180deg, #FFFFFF 0%, #EFF6FF 100%); }
  .qp-tile.tone-green { border-color: #BBF7D0; background: linear-gradient(180deg, #FFFFFF 0%, #F0FDF4 100%); }

  .qp-icon-circle {
    width: 42px;
    height: 42px;
    border-radius: 12px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 0.1rem;
  }

  .tone-red .qp-icon-circle { background: #FEE2E2; }
  .tone-amber .qp-icon-circle { background: #FEF3C7; }
  .tone-purple .qp-icon-circle { background: #EDE9FE; }
  .tone-blue .qp-icon-circle { background: #DBEAFE; }
  .tone-green .qp-icon-circle { background: #DCFCE7; }

  .qp-tile-title {
    font-size: 13px;
    font-weight: 700;
    color: #0F172A;
    line-height: 1.25;
  }

  .qp-tile-sub {
    font-size: 11.5px;
    color: #64748B;
    line-height: 1.3;
  }

  .qp-strike-bar {
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    border-radius: 12px;
    padding: 0.55rem 0.85rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    font-size: 12px;
    color: #334155;
  }

  .qp-meter {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
  }

  .qp-step {
    width: 22px;
    height: 22px;
    border-radius: 999px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    font-weight: 700;
    background: #FEF3C7;
    color: #B45309;
    border: 1.5px solid #F59E0B;
  }

  .qp-step.final {
    background: #DC2626;
    color: #FFFFFF;
    border-color: #B91C1C;
    width: auto;
    padding: 0 0.55rem;
    gap: 0.25rem;
  }

  .qp-prep-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    align-items: center;
  }

  .qp-prep-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 11.5px;
    font-weight: 600;
    color: #334155;
    background: #F1F5F9;
    border-radius: 999px;
    padding: 0.18rem 0.55rem;
  }

  /* กราฟิกขนาดกะทัดรัดบนหน้าล็อกอิน */
  .login-qp-box {
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-radius: 13px;
    padding: 0.7rem 0.75rem;
    text-align: left;
  }

  .login-qp-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-bottom: 0.5rem;
    font-size: 12px;
    font-weight: 700;
    color: #0F172A;
  }

  .login-qp-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.38rem;
    margin-bottom: 0.55rem;
  }

  .login-qp-chip {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    border-radius: 9px;
    padding: 0.3rem 0.48rem;
    font-size: 11.5px;
    font-weight: 600;
    color: #334155;
    line-height: 1.2;
  }

  .login-qp-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
    padding-top: 0.45rem;
    border-top: 1px dashed #CBD5E1;
    font-size: 11.5px;
  }

  .login-dot-row {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }

  .login-dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: #F59E0B;
    display: inline-block;
  }

  .login-dot.red {
    background: #DC2626;
  }
</style>"""

LOGIN_POLICY_MINI_HTML = r"""<div class="border-top mt-3 pt-3" id="loginPolicyQuickCard">
        <div class="login-qp-box">
          <div class="login-qp-head">
            <span><i class="bi bi-shield-fill-check text-primary me-1"></i>สรุปกติกาสอบแบบเร็ว</span>
            <span class="badge bg-danger bg-opacity-10 text-danger border border-danger-subtle rounded-pill" style="font-size:10.5px;">Zoom 100%</span>
          </div>
          <div class="login-qp-grid">
            <div class="login-qp-chip"><i class="bi bi-window-x text-danger"></i> ห้ามสลับแท็บ/แอป</div>
            <div class="login-qp-chip"><i class="bi bi-pip text-danger"></i> ห้ามแอปซ้อน/PiP</div>
            <div class="login-qp-chip"><i class="bi bi-layout-split text-warning-emphasis"></i> ห้ามย่อ/แบ่งหน้าจอ</div>
            <div class="login-qp-chip"><i class="bi bi-copy text-primary"></i> ห้ามแคป/คัดลอก/AI</div>
            <div class="login-qp-chip"><i class="bi bi-fingerprint text-info"></i> ลายน้ำทุก 15 วิ</div>
            <div class="login-qp-chip"><i class="bi bi-calculator text-success"></i> ใช้เครื่องคิดเลขในระบบ</div>
          </div>
          <div class="login-qp-footer">
            <div class="d-inline-flex align-items-center gap-1 text-muted">
              <span class="login-dot-row" aria-hidden="true">
                <span class="login-dot"></span><span class="login-dot"></span><span class="login-dot"></span><span class="login-dot"></span><span class="login-dot red"></span>
              </span>
              <span>เตือน 4 ครั้ง · <strong class="text-danger">ครั้งที่ 5 ส่งทันที</strong></span>
            </div>
            <button type="button" class="btn btn-link btn-sm text-decoration-none p-0 fw-semibold" style="font-size:11.5px;"
              onclick="openAntiCheatPolicyModal()">
              อ่านฉบับสมบูรณ์ <i class="bi bi-chevron-right"></i>
            </button>
          </div>
        </div>
      </div>"""

PORTAL_POLICY_GRAPHIC_HTML = r"""<!-- กราฟิกสรุปมาตรการป้องกันการทุจริตแบบดูเร็ว (5 วินาที) -->
      <section class="quick-proctor-card" id="portalPolicyQuickGraphic" aria-label="สรุปมาตรการป้องกันการทุจริต">
        <div class="qp-header">
          <div class="qp-title-group">
            <span class="qp-shield-badge"><i class="bi bi-shield-fill-check"></i></span>
            <div>
              <div class="fw-bold text-dark" style="font-size:15px;line-height:1.25;">
                สรุปมาตรการป้องกันการทุจริตแบบเร็ว <span class="text-primary">(Anti-Cheat)</span>
              </div>
              <div class="small text-muted">ดูภาพรวมได้ทันทีก่อนเริ่มสอบ · หากต้องการอ่านเงื่อนไขทั้งหมดกดปุ่มด้านขวา</div>
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-sm px-3 py-2 rounded-3 fw-semibold flex-shrink-0"
            onclick="openAntiCheatPolicyModal()">
            <i class="bi bi-file-earmark-text me-1"></i> อ่านฉบับสมบูรณ์
          </button>
        </div>

        <div class="qp-grid">
          <div class="qp-tile tone-red">
            <span class="qp-icon-circle">
              <svg viewBox="0 0 32 32" width="26" height="26" fill="none" aria-hidden="true">
                <rect x="3" y="6" width="16" height="12" rx="2.5" stroke="#DC2626" stroke-width="2.2" fill="#FFFFFF"/>
                <rect x="13" y="14" width="16" height="12" rx="2.5" stroke="#DC2626" stroke-width="2.2" fill="#FEE2E2"/>
                <path d="M6 25L26 7" stroke="#B91C1C" stroke-width="2.4" stroke-linecap="round"/>
              </svg>
            </span>
            <div class="qp-tile-title">ห้ามสลับแท็บ/แอป</div>
            <div class="qp-tile-sub">พับหน้าจอหรือออกนอกเว็บ<br>ตรวจจับและบันทึกทันที</div>
          </div>

          <div class="qp-tile tone-red">
            <span class="qp-icon-circle">
              <svg viewBox="0 0 32 32" width="26" height="26" fill="none" aria-hidden="true">
                <rect x="3" y="5" width="26" height="20" rx="3" stroke="#DC2626" stroke-width="2.2" fill="#FFFFFF"/>
                <rect x="14" y="12" width="12" height="9" rx="2" fill="#DC2626"/>
                <path d="M18 15L22 18M22 15L18 18" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/>
              </svg>
            </span>
            <div class="qp-tile-title">ห้ามแอปซ้อน / PiP</div>
            <div class="qp-tile-sub">Pop-up · Slide Over · PiP<br>แตะหรือหลุดโฟกัสเตือนทันที</div>
          </div>

          <div class="qp-tile tone-amber">
            <span class="qp-icon-circle">
              <svg viewBox="0 0 32 32" width="26" height="26" fill="none" aria-hidden="true">
                <rect x="3" y="6" width="26" height="20" rx="3" stroke="#D97706" stroke-width="2.2" fill="#FFFFFF"/>
                <path d="M16 6V26" stroke="#D97706" stroke-width="2" stroke-dasharray="3 2.5"/>
                <path d="M11 16H7M7 16L9.5 13.5M7 16L9.5 18.5" stroke="#B45309" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M21 16H25M25 16L22.5 13.5M25 16L22.5 18.5" stroke="#B45309" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </span>
            <div class="qp-tile-title">ห้ามย่อ / แบ่งจอ</div>
            <div class="qp-tile-sub">Zoom 100% เต็มจอตลอด<br>คอมย่อเกิน 24×40px เตือน</div>
          </div>

          <div class="qp-tile tone-purple">
            <span class="qp-icon-circle">
              <svg viewBox="0 0 32 32" width="26" height="26" fill="none" aria-hidden="true">
                <rect x="6" y="7" width="13" height="16" rx="2" stroke="#7C3AED" stroke-width="2.1" fill="#FFFFFF"/>
                <rect x="13" y="10" width="13" height="15" rx="2" stroke="#7C3AED" stroke-width="2.1" fill="#EDE9FE"/>
                <path d="M7 25L25 7" stroke="#6D28D9" stroke-width="2.4" stroke-linecap="round"/>
              </svg>
            </span>
            <div class="qp-tile-title">ห้ามแคป/คัดลอก/AI</div>
            <div class="qp-tile-sub">บล็อกคลิกขวา F12 พิมพ์<br>ส่วนขยายแปลภาษา &amp; หลายแท็บ</div>
          </div>

          <div class="qp-tile tone-blue">
            <span class="qp-icon-circle">
              <svg viewBox="0 0 32 32" width="26" height="26" fill="none" aria-hidden="true">
                <path d="M16 4L26 8.5V15.8C26 21.6 21.7 26.2 16 28C10.3 26.2 6 21.6 6 15.8V8.5L16 4Z" stroke="#2563EB" stroke-width="2.2" fill="#FFFFFF"/>
                <circle cx="16" cy="14.5" r="3" stroke="#2563EB" stroke-width="1.9"/>
                <path d="M11 21.5C12.3 19.6 14 18.8 16 18.8C18 18.8 19.7 19.6 21 21.5" stroke="#2563EB" stroke-width="1.9" stroke-linecap="round"/>
              </svg>
            </span>
            <div class="qp-tile-title">ลายน้ำ + ส่งครูสด</div>
            <div class="qp-tile-sub">ขยับชื่อ-รหัสทุก 15 วินาที<br>บันทึกหลักฐานลบไม่ได้</div>
          </div>

          <div class="qp-tile tone-green">
            <span class="qp-icon-circle">
              <svg viewBox="0 0 32 32" width="26" height="26" fill="none" aria-hidden="true">
                <rect x="6" y="4" width="20" height="24" rx="3" stroke="#16A34A" stroke-width="2.2" fill="#FFFFFF"/>
                <rect x="9.5" y="7.5" width="13" height="5" rx="1.2" fill="#DCFCE7" stroke="#16A34A" stroke-width="1.5"/>
                <path d="M11 19.5L14.5 23L21.5 16" stroke="#15803D" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </span>
            <div class="qp-tile-title">ใช้ตัวช่วยในระบบได้</div>
            <div class="qp-tile-sub">CASIO fx-350MS ใช้งานได้<br>บันทึกคำตอบอัตโนมัติ</div>
          </div>
        </div>

        <div class="qp-strike-bar">
          <div class="qp-meter">
            <span class="fw-bold text-dark me-1"><i class="bi bi-bell-fill text-warning me-1"></i>เกณฑ์แจ้งเตือน:</span>
            <span class="qp-step">1</span>
            <span class="qp-step">2</span>
            <span class="qp-step">3</span>
            <span class="qp-step">4</span>
            <span class="text-muted small ms-1">เตือน + เสียง + บันทึก</span>
            <i class="bi bi-arrow-right text-muted mx-1"></i>
            <span class="qp-step final"><i class="bi bi-exclamation-octagon-fill"></i> ครั้งที่ 5 ส่งทันที</span>
          </div>
          <div class="qp-prep-chips">
            <span class="qp-prep-chip"><i class="bi bi-bell-slash text-primary"></i> เปิดห้ามรบกวน</span>
            <span class="qp-prep-chip"><i class="bi bi-zoom-in text-primary"></i> Zoom 100%</span>
            <span class="qp-prep-chip"><i class="bi bi-phone text-primary"></i> 1 เครื่อง / 1 บัญชี</span>
          </div>
        </div>
      </section>"""

CONSENT_BOX_HTML = r"""<label class="consent-box d-flex align-items-start gap-2 w-100 mb-1" id="consentBoxLabel"
            for="chkAcceptRules">
            <input type="checkbox" class="form-check-input mt-1 flex-shrink-0" id="chkAcceptRules"
              onchange="toggleStartConsent()">
            <span class="small fw-semibold text-dark">
              ข้าพเจ้าได้อ่าน เข้าใจ และรับทราบมาตรการตรวจสอบการทุจริตล่าสุด ทั้งการห้ามสลับแท็บ/แอป
              การห้ามเปิดแอปซ้อนทับหรือ PiP การห้ามย่อหรือแบ่งหน้าจอเกินกำหนด การแสดงลายน้ำระบุตัวตน
              การบันทึกหลักฐานแบบเรียลไทม์ และเงื่อนไขการบังคับส่งข้อสอบอัตโนมัติเมื่อกระทำผิดครบ 5 ครั้งทั้งหมดข้างต้นแล้ว
              และยินยอมปฏิบัติตามระเบียบการสอบอย่างเคร่งครัด
            </span>
          </label>"""

NEW_BUILD_POLICY_JS = r"""    function buildAntiCheatPolicyHTML(sessionObj) {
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
    }"""


def main():
    if not SRC_FILE.exists():
        raise FileNotFoundError(f"ไม่พบไฟล์ต้นฉบับ: {SRC_FILE}")

    content = SRC_FILE.read_text(encoding="utf-8-sig")

    if 'id="proctorV6"' not in content:
        print("[WARN] ไม่พบ <script id=\"proctorV6\"> ในไฟล์นี้ (หากต้องการใช้เกณฑ์ตรวจจับ V6 อย่าลืมรัน fix_proctor_v6.py ก่อนหรือตามหลัง)")

    # 1. แทรก/อัปเดต CSS สำหรับกราฟิกสรุปมาตรการ
    style_pat = re.compile(
        rf'\n?<style\s+id="{re.escape(POLICY_STYLE_ID)}"\s*>[\s\S]*?</style>\n?',
        re.IGNORECASE,
    )
    if style_pat.search(content):
        content = style_pat.sub(lambda _: "\n" + POLICY_GRAPHIC_STYLE + "\n", content, count=1)
        print(f"[OK] อัปเดต {POLICY_STYLE_ID}")
    else:
        head_matches = list(re.finditer(r"</head>", content, re.IGNORECASE))
        if not head_matches:
            raise RuntimeError("ไม่พบแท็ก </head>")
        h_pos = head_matches[-1].start()
        content = content[:h_pos] + "\n" + POLICY_GRAPHIC_STYLE + "\n" + content[h_pos:]
        print(f"[OK] แทรก {POLICY_STYLE_ID} ก่อน </head>")

    # 2. อัปเดตกราฟิกย่อในหน้าล็อกอินนักเรียน (#studentLoginView)
    login_pat_new = re.compile(
        r'<div[^>]*id="loginPolicyQuickCard"[^>]*>[\s\S]*?</div>\s*</div>\s*</div>',
        re.IGNORECASE,
    )
    login_pat_old = re.compile(
        r'<div class="border-top mt-3 pt-3 text-center">\s*<button[^>]*openAntiCheatPolicyModal\(\)[^>]*>[\s\S]*?</button>\s*</div>',
        re.IGNORECASE,
    )
    if 'id="loginPolicyQuickCard"' in content:
        login_replace_pat = re.compile(
            r'<div[^>]*id="loginPolicyQuickCard"[^>]*>[\s\S]*?(?=\s*</div>\s*</div>\s*<!-- ==================== 2\.)',
            re.IGNORECASE,
        )
        content, n = login_replace_pat.subn(lambda _: LOGIN_POLICY_MINI_HTML, content, count=1)
        if n != 1:
            raise RuntimeError("อัปเดต #loginPolicyQuickCard เดิมไม่สำเร็จ กรุณาตรวจสอบแท็กใกล้เคียง")
        print("[OK] อัปเดตกราฟิกมินิในหน้าล็อกอิน (#loginPolicyQuickCard)")
    elif login_pat_old.search(content):
        content = login_pat_old.sub(lambda _: LOGIN_POLICY_MINI_HTML, content, count=1)
        print("[OK] แทรกกราฟิกมินิในหน้าล็อกอิน (#loginPolicyQuickCard)")
    else:
        raise RuntimeError("ไม่พบบล็อกปุ่มอ่านมาตรการเดิมในหน้าล็อกอิน (#studentLoginView)")

    # 3. แทนที่แบนเนอร์เดิมในหน้าพอร์ทัลนักเรียนด้วยการ์ดอินโฟกราฟิก 6 ช่อง + แถบเกณฑ์ 5 ช่อง
    portal_anchor_pat = re.compile(
        r'(?:<!--\s*(?:แบนเนอร์แจ้งเตือนมาตรการป้องกันการทุจริตให้นักเรียนรับทราบล่วงหน้า|กราฟิกสรุปมาตรการป้องกันการทุจริตแบบดูเร็ว[^>]*)-->\s*)?'
        r'(?:<div class="policy-banner">|<section[^>]*id="portalPolicyQuickGraphic"[^>]*>)'
        r'[\s\S]*?(?=\s*<div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">)',
        re.IGNORECASE,
    )
    content, n_portal = portal_anchor_pat.subn(lambda _: PORTAL_POLICY_GRAPHIC_HTML, content, count=1)
    if n_portal != 1:
        raise RuntimeError(f"แทนที่แบนเนอร์หน้าพอร์ทัลไม่สำเร็จ (พบ {n_portal} จุด)")
    print("[OK] อัปเดตกราฟิกสรุปมาตรการ 6 ช่องในหน้าพอร์ทัล (#portalPolicyQuickGraphic)")

    # 4. อัปเดตข้อความกล่องยืนยันความยินยอมใน #startRulesModal
    consent_pat = re.compile(
        r'<label[^>]*id="consentBoxLabel"[^>]*>[\s\S]*?</label>',
        re.IGNORECASE,
    )
    content, n_consent = consent_pat.subn(lambda _: CONSENT_BOX_HTML, content, count=1)
    if n_consent != 1:
        raise RuntimeError(f"อัปเดต #consentBoxLabel ไม่สำเร็จ (พบ {n_consent} จุด)")
    print("[OK] อัปเดตข้อความกล่องยินยอมก่อนเริ่มสอบ (#consentBoxLabel)")

    # 5. อัปเดตฟังก์ชัน buildAntiCheatPolicyHTML(sessionObj)
    policy_fn_pat = re.compile(
        r'function\s+buildAntiCheatPolicyHTML\s*\(\s*sessionObj\s*\)\s*\{[\s\S]*?(?=\n[ \t]*function\s+openAntiCheatPolicyModal\s*\()',
    )
    content, n_fn = policy_fn_pat.subn(lambda _: NEW_BUILD_POLICY_JS + "\n", content, count=1)
    if n_fn != 1:
        raise RuntimeError(f"อัปเดตฟังก์ชัน buildAntiCheatPolicyHTML ไม่สำเร็จ (พบ {n_fn} จุด)")
    print("[OK] อัปเดต buildAntiCheatPolicyHTML() ให้ตรงกับระบบล่าสุดแล้ว")

    # 6. ตรวจสอบความสมบูรณ์ของโครงสร้างหลักหลังแก้
    assert content.count(f'id="{POLICY_STYLE_ID}"') == 1, "พบ style policy ซ้ำผิดปกติ"
    assert content.count('id="portalPolicyQuickGraphic"') == 1, "พบ portalPolicyQuickGraphic ซ้ำผิดปกติ"
    assert content.count('id="loginPolicyQuickCard"') == 1, "พบ loginPolicyQuickCard ซ้ำผิดปกติ"
    assert content.count('id="chkAcceptRules"') == 1, "พบ chkAcceptRules ผิดปกติ"
    assert content.count('function buildAntiCheatPolicyHTML(') == 1, "พบ buildAntiCheatPolicyHTML ผิดปกติ"
    assert content.count('function openAntiCheatPolicyModal(') == 1, "พบ openAntiCheatPolicyModal ผิดปกติ"

    OUT_FILE.write_text(content, encoding="utf-8")
    print(f"สำเร็จ! สร้างไฟล์ใหม่: {OUT_FILE} (จาก {SRC_FILE})")


if __name__ == "__main__":
    main()