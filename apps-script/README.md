# Backend — Google Apps Script (บัญชี siriphong10@gmail.com)

1. https://script.google.com → New project → ตั้งชื่อ `Inspect Recorder 3D backend` → วางโค้ดจาก `Code.gs`
2. ใส่รหัสแรกใน `FIRST_KEY` → เลือกฟังก์ชัน `setup` → Run → อนุญาตสิทธิ์ Google Drive (สร้างโฟลเดอร์ `web app 3D`)
3. ลบรหัสใน `FIRST_KEY` ให้เป็น `''` แล้วบันทึก (รหัสถูกเก็บเป็นค่า hash ใน Script Properties แล้ว)
4. Deploy → New deployment → Web app • Execute as: **Me** • Who has access: **Anyone** → คัดลอก URL ใส่ `js/config.js`
5. เมื่อแก้ `Code.gs` ภายหลัง: Deploy → Manage deployments → แก้ไข → Version: New version (URL เดิม)

โฟลเดอร์ข้อมูล: `index.json`, `projects/p_<id>.json`, `blobs/` (โมเดลเป็นไฟล์ gzip แบ่งส่วน, รูป), `backup/` (โครงการ/ไฟล์ที่ถูกลบ)

## การเข้าถึงข้อมูล (ตั้งแต่ 23.12.69)

- **คนในทีม**: ต้องเข้าสู่ระบบด้วยรหัสของทีมก่อนจึงจะดูหรือแก้ไขได้ (การอ่านทุกครั้งส่งรหัสไปตรวจ)
- **ลูกค้า**: เข้าผ่าน “ลิงก์ให้ลูกค้าดู” (`#/s/<token>`) ซึ่งเปิดได้เฉพาะโครงการเดียว ระบบกลางส่งให้เฉพาะโมเดลและรายการความเสียหาย
  - ไม่ส่งผลทดสอบ ชื่อผู้บันทึก ข้อมูลลูกค้า หรือข้อมูล contour
  - ไฟล์ทุกไฟล์ที่ขอผ่านลิงก์ (โมเดล / รูป) ถูกตรวจว่าเป็นของโครงการนั้น
- สร้าง / ยกเลิกลิงก์ได้ในแอป เมนู ⋯ → ลิงก์ให้ลูกค้าดู ลิงก์ไม่มีวันหมดอายุจนกว่าจะกดยกเลิก (เก็บใน Script Properties `SHARES`)
- เมื่ออัปเดตโค้ดนี้: deploy หน้าเว็บก่อน แล้วค่อย Deploy Apps Script เวอร์ชันใหม่ (Manage deployments → แก้ไข → New version)
