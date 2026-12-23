// Client links: one link per client, opens one project in a view-only page (models + damage only).
// Links are kept on the server and work until they are cancelled here.
import { $, esc, h, modal, confirmBox, toast } from './utils.js';
import * as sync from './sync.js';

const linkOf = (sh) => `${location.origin}${location.pathname}#/s/${sh.token}`;

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('คัดลอกลิงก์แล้ว', 'ok'); }
  catch { modal({ title: 'ลิงก์ให้ลูกค้าดู', body: `<label class="fld"><span>คัดลอกลิงก์นี้</span><input type="text" value="${esc(text)}" readonly onfocus="this.select()"></label>`, actions: [{ label: 'ปิด' }] }); }
}

export function clientLinksDialog(project) {
  if (!sync.canEdit()) { toast('ต้องเข้าสู่ระบบก่อน', 'error'); return; }
  if (!sync.isKnown(project.id)) { toast('โครงการนี้ยังไม่ได้ขึ้นระบบกลาง — รอบันทึกเสร็จก่อน', 'error', 5000); return; }
  const body = h(`<div class="clink">
    <p class="muted" style="margin-top:0">ลูกค้าที่เปิดลิงก์จะเห็นเฉพาะโมเดลและข้อมูลความเสียหายของโครงการ <b>${esc(project.name)}</b> แบบดูอย่างเดียว เลือกได้ว่าจะหมุนดูหรือเดินดูแบบมุมมองบุคคลที่หนึ่ง มองไม่เห็นโครงการอื่น ผลทดสอบ หรือเครื่องมือแก้ไข ลิงก์ไม่มีวันหมดอายุจนกว่าจะกดยกเลิก</p>
    <div id="clList" class="muted">กำลังโหลด…</div>
    <div class="sec-title">สร้างลิงก์ใหม่</div>
    <div class="row"><label class="fld" style="flex:1"><span>ส่งให้ใคร (ไว้จำเอง ลูกค้าไม่เห็น)</span><input type="text" id="clName" placeholder="เช่น นิติบุคคลอาคาร / คุณสมชาย"></label></div>
    <button class="btn sm primary" id="clAdd">＋ สร้างลิงก์และคัดลอก</button>
  </div>`);
  const draw = async () => {
    const box = $('#clList', body);
    try {
      const list = (await sync.listShares(project.id)).sort((a, b) => b.createdAt - a.createdAt);
      if (!list.length) { box.innerHTML = '<p class="muted">ยังไม่มีลิงก์ของโครงการนี้</p>'; return; }
      box.innerHTML = '';
      box.classList.remove('muted');
      for (const sh of list) {
        const row = h(`<div class="cl-row"><div class="cl-txt"><b>${esc(sh.name)}</b><small>สร้าง ${new Date(sh.createdAt).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })}${sh.by ? ` โดย ${esc(sh.by)}` : ''}</small></div>
          <button class="btn sm" data-a="copy">คัดลอกลิงก์</button><button class="btn sm" data-a="open">เปิดดู</button><button class="btn sm danger" data-a="del">ยกเลิกลิงก์</button></div>`);
        row.querySelector('[data-a=copy]').onclick = () => copy(linkOf(sh));
        row.querySelector('[data-a=open]').onclick = () => window.open(linkOf(sh), '_blank', 'noopener');
        row.querySelector('[data-a=del]').onclick = async () => {
          if (!(await confirmBox(`ยกเลิกลิงก์ของ “${sh.name}”? คนที่มีลิงก์นี้จะเปิดดูไม่ได้อีกทันที (สร้างลิงก์ใหม่ได้ภายหลัง แต่จะเป็นลิงก์คนละอันกัน)`, { ok: 'ยกเลิกลิงก์', danger: true, title: 'ยกเลิกลิงก์ลูกค้า' }))) return;
          try { await sync.delShare(sh.id); toast('ยกเลิกลิงก์แล้ว', 'ok'); draw(); } catch (e) { toast('ยกเลิกไม่สำเร็จ: ' + e.message, 'error', 5000); }
        };
        box.appendChild(row);
      }
    } catch (e) { box.textContent = 'โหลดรายการลิงก์ไม่ได้: ' + e.message + (/unknown action/.test(e.message) ? ' (ระบบกลางยังเป็นเวอร์ชันเก่า — ต้อง Deploy Apps Script เวอร์ชันใหม่ก่อน)' : ''); }
  };
  $('#clAdd', body).onclick = async () => {
    const btn = $('#clAdd', body); btn.disabled = true;
    try {
      const sh = await sync.addShare(project.id, $('#clName', body).value.trim());
      $('#clName', body).value = '';
      await copy(linkOf(sh));
      draw();
    } catch (e) { toast('สร้างลิงก์ไม่สำเร็จ: ' + e.message + (/unknown action/.test(e.message) ? ' (ต้อง Deploy Apps Script เวอร์ชันใหม่ก่อน)' : ''), 'error', 6000); }
    btn.disabled = false;
  };
  modal({ title: '👁 ลิงก์ให้ลูกค้าดู', body, wide: true, actions: [{ label: 'ปิด', kind: 'primary' }] });
  draw();
}
