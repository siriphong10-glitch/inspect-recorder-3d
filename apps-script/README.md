# Backend — Google Apps Script (บัญชี siriphong10@gmail.com)

1. https://script.google.com → New project → ตั้งชื่อ `Inspect Recorder 3D backend` → วางโค้ดจาก `Code.gs`
2. ใส่รหัสแรกใน `FIRST_KEY` → เลือกฟังก์ชัน `setup` → Run → อนุญาตสิทธิ์ Google Drive (สร้างโฟลเดอร์ `web app 3D`)
3. ลบรหัสใน `FIRST_KEY` ให้เป็น `''` แล้วบันทึก (รหัสถูกเก็บเป็นค่า hash ใน Script Properties แล้ว)
4. Deploy → New deployment → Web app • Execute as: **Me** • Who has access: **Anyone** → คัดลอก URL ใส่ `js/config.js`
5. เมื่อแก้ `Code.gs` ภายหลัง: Deploy → Manage deployments → แก้ไข → Version: New version (URL เดิม)

โฟลเดอร์ข้อมูล: `index.json`, `projects/p_<id>.json`, `blobs/` (โมเดลเป็นไฟล์ gzip แบ่งส่วน, รูป), `backup/` (โครงการ/ไฟล์ที่ถูกลบ)
