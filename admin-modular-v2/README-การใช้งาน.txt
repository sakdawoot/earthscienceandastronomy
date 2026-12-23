คู่มือทดลองใช้งาน admin-v2.html (โครงสร้างแยกโฟลเดอร์ย่อย)
================================================================

1. การวางไฟล์ในโปรเจกต์ (VS Code)
   แตกไฟล์ ZIP นี้ลงในโฟลเดอร์หลักของโปรเจกต์ (ระดับเดียวกับ admin.html และ config.js)
   จะได้โครงสร้างดังนี้ (ไม่ทับไฟล์ admin.html เดิม):

   project/
   ├── admin.html                (ไฟล์เดิมของคุณ - เก็บไว้เป็นตัวสำรอง)
   ├── admin-v2.html             (ไฟล์ทดสอบแบบแยกโมดูล)
   ├── config.js                 (ไฟล์เดิมของคุณ)
   ├── css/
   │   └── admin.css
   └── js/
       └── admin/
           ├── logo-asset.js
           ├── core.js
           ├── dashboard.js
           ├── question-types.js
           ├── bank-form.js
           ├── examset-export.js
           ├── online-exam.js
           ├── students.js
           ├── results.js
           └── analysis.js

2. การทดสอบในเครื่อง
   - เปิดโฟลเดอร์โปรเจกต์ใน VS Code
   - คลิกขวาที่ admin-v2.html เลือก "Open with Live Server"
   - กด F12 เปิด Console / Network ตรวจสอบว่าไม่มี 404 หรือ Error

3. สิ่งที่ปรับปรุงเพิ่มความเร็วให้แล้ว (ฟังก์ชันเดิมทำงานครบ 100%)
   - แยก Base64 โลโก้ (logo-asset.js) และ CSS (css/admin.css) ออก ทำให้ VS Code ไม่หน่วง
   - โหลดไลบรารี XLSX และ docx เฉพาะตอนกดนำเข้า/ส่งออก (Lazy Load) ทำให้เปิดหน้าแรกเร็วขึ้น
   - หน่วงเวลาการเรนเดอร์ (Debounce) ในช่องค้นหาคลังข้อสอบ, ช่องพิมพ์สมการ LaTeX และช่องค้นหานักเรียน
   - แคชรายชื่อนักเรียนในหน้า Dashboard 60 วินาที (และล้างแคชอัตโนมัติเมื่อเพิ่ม/แก้/ลบ/นำเข้านักเรียน) ลดการ Query ซ้ำทุก 5 วินาที

4. เมื่อทดสอบมั่นใจแล้วต้องการใช้งานจริงแทนไฟล์เดิม
   - สำรอง admin.html เดิมเป็น admin-backup.html
   - เปลี่ยนชื่อ admin-v2.html เป็น admin.html
   - Push ไฟล์ทั้งหมด (admin.html, css/, js/) ขึ้น GitHub แล้วกด Ctrl+Shift+R เพื่อล้างแคช
