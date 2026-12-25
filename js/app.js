import { db, blobUrl, forgetUrl, requestPersistence } from './db.js';
import { $, $$, esc, h, modal, confirmBox, toast, pickFiles, compressImage, fmtDate, verText } from './utils.js';
import { newProject, touch } from './project.js';
import { TYPE_LABELS } from './templates.js';
import * as sync from './sync.js';
try { if ((JSON.parse(localStorage.getItem('tscm-outbox') || '[]')).length) import('./tscm.js').then(m => m.startSender()); } catch { /* */ }
import { BUILD } from './version.js';

// Make sure every device runs the latest deployed version (old cached copies used to run without the shared storage)
if (BUILD !== 'dev') {
  fetch('version.json', { cache: 'no-store' }).then(r => r.json()).then(j => {
    if (j.v && j.v !== BUILD) {
      if (sessionStorage.getItem('ir3_reloaded') !== j.v) { sessionStorage.setItem('ir3_reloaded', j.v); location.reload(); }
      else toast('มีเวอร์ชันใหม่ของแอพ — กด Ctrl+F5 เพื่อโหลดใหม่', 'error', 8000);
    }
  }).catch(() => {});
}

const applyMode = () => document.body.classList.toggle('viewer', !sync.canEdit());
sync.onChange(applyMode);
applyMode();

const app = $('#app');
const ACCENTS = ['#1f3a5f', '#2563eb', '#0f766e', '#15803d', '#ca8a04', '#ea580c', '#dc2626', '#be185d', '#7c3aed', '#475569'];

const PIN_LOGO = `<svg width="22" height="22" viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7z" fill="#ff5a4e"/><circle cx="12" cy="9" r="2.6" fill="#fff"/></svg>`;

// ---------------- router ----------------
async function route() {
  document.querySelectorAll('.dropdown').forEach(x => x.remove()); // drop menus left open on the previous page
  // client link: one project, view only — nothing else of the app is reachable from here
  const sm = location.hash.match(/^#\/s\/([0-9a-f]{40,})/i) || (sync.isShare() ? [null, null] : null);
  if (sm) {
    const { openClientView } = await import('./clientview.js');
    openClientView(app, sm[1]);
    return;
  }
  if (handleEditHash()) { renderHome(); return; }
  const m = location.hash.match(/^#\/p\/([\w-]+)/);
  if (m && sync.REMOTE && !sync.getKey()) { location.hash = '#/'; return; }
  if (m) {
    const { openWorkspace } = await import('./workspace.js');
    const ok = await openWorkspace(app, m[1]);
    if (!ok) { toast('ไม่พบโครงการนี้', 'error'); location.hash = '#/'; }
  } else {
    renderHome();
  }
}
window.addEventListener('hashchange', route);

// ---------------- home ----------------
let lastPull = 0, remoteCounts = {}, homeTimer = null;
{ const cr = document.querySelector('.credit'); if (cr) cr.innerHTML = `Performax Structural Team<span class="cv-ver">${esc(verText())}</span>`; }
const homeView = () => localStorage.getItem('ir3_home_view') || 'table';
async function renderHome(fromPull = false) {
  document.title = 'Inspect Recorder 3D — โครงการทั้งหมด';
  if (sync.isShare()) return;
  if (sync.REMOTE && !sync.getKey()) { renderLocked(); return; }
  const editable = sync.canEdit();
  const projects = (await db.all('projects')).sort((a, b) => b.updatedAt - a.updatedAt);
  const floors = await db.all('floors');
  const defects = await db.all('defects');
  const cntF = {}, cntD = {};
  floors.forEach(f => cntF[f.projectId] = (cntF[f.projectId] || 0) + 1);
  defects.forEach(d => cntD[d.projectId] = (cntD[d.projectId] || 0) + 1);
  for (const [pid, c] of Object.entries(remoteCounts)) { if (c) { cntF[pid] = c.floors; cntD[pid] = c.defects; } }
  const q0 = $('#q')?.value || '';

  app.innerHTML = '';
  const page = h(`<div>
    <div class="home-top"><div class="inner">
      <div class="brand"><span class="px-logo"><img src="img/performax-logo-white.png" alt="Performax Building Service"></span><span class="brand-sep"></span><div><h1>Inspect Recorder <span class="tag3d">3D</span></h1><p>บันทึกความเสียหายและผลทดสอบบนโมเดล 3 มิติ</p></div></div>
      <div class="spacer"></div>
      <span data-sync></span>
      ${sync.REMOTE ? `<button class="btn home-auth" id="btnAuth">${editable ? `<svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.8"/></svg><span class="lbl">ออกจากระบบ${sync.keyName() ? ` (${esc(sync.keyName())})` : ''}</span>` : '<svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg><span class="lbl">เข้าสู่ระบบ</span>'}</button>` : ''}
      ${sync.REMOTE ? `<button class="btn" id="btnLinks" title="คัดลอกลิงก์สำหรับส่งให้คนอื่น">🔗 ลิงก์</button>` : ''}
      <button class="btn edit-only" id="btnImport" title="นำเข้าไฟล์แพ็กข้อมูลโครงการ (.zip)">⤒ นำเข้าโครงการ</button>
      <button class="btn primary edit-only" id="btnNew">＋ โครงการใหม่</button>
    </div></div>
    <div class="home-body">
      <div class="home-tools">
        <h2 class="home-h">โครงการ <span class="num muted">${projects.length}</span></h2>
        <input class="inp" id="q" type="text" placeholder="ค้นหาชื่อ / รหัสโครงการ / ลูกค้า" value="${esc(q0)}">
        <span class="seg home-view" id="homeView"><button data-v="table" class="${homeView() === 'table' ? 'on' : ''}">ตาราง</button><button data-v="cards" class="${homeView() === 'cards' ? 'on' : ''}">การ์ด</button></span>
        <span class="muted" style="margin-left:auto;font-size:13px">${sync.REMOTE
          ? 'ข้อมูลเก็บไว้ที่ Google Drive ส่วนกลาง — ดูและแก้ไขได้เฉพาะคนที่เข้าสู่ระบบด้วยรหัสของทีม'
          : 'ข้อมูลทั้งหมดเก็บอยู่ในเบราว์เซอร์นี้ — ควรส่งออก “แพ็กข้อมูลโครงการ” เป็นระยะเพื่อสำรอง'}</span>
      </div>
      <div class="cards" id="cards"></div>
      <p class="app-ver">Inspect Recorder 3D ${esc(verText())}</p>
    </div></div>`);
  app.appendChild(page);
  sync.renderStatus();
  $('#btnNew').onclick = () => projectDialog();
  $('#btnImport').onclick = importProject;
  if ($('#btnLinks')) $('#btnLinks').onclick = (e) => shareLinks(e.currentTarget);
  if ($('#btnAuth')) $('#btnAuth').onclick = () => (editable ? (sync.logout(), renderHome()) : editLogin(() => renderHome()));

  const cards = $('#cards');
  $$('#homeView [data-v]').forEach(b => b.onclick = () => { try { localStorage.setItem('ir3_home_view', b.dataset.v); } catch { /* */ } $$('#homeView button').forEach(x => x.classList.toggle('on', x === b)); draw($('#q').value); });
  const menuFor = (p, localOnly) => {
    const items = [];
    if (editable && localOnly) items.push({ label: '☁ อัปโหลดขึ้นระบบกลาง (ให้คนอื่นเห็น)', fn: async () => { await sync.uploadProject(p.id); toast('กำลังอัปโหลด — ดูสถานะที่มุมขวาบน', 'ok', 3500); } });
    if (editable) items.push({ label: '✎ แก้ไขข้อมูลโครงการ', fn: () => projectDialog(p) });
    items.push({ label: '⤓ ส่งออก (Excel / CSV / แพ็กข้อมูล)…', fn: async () => { const { exportDialog } = await import('./export3d.js'); exportDialog(p.id, 'excel'); } });
    items.unshift({ label: '📊 เปิดหน้าภาพรวมโครงการ', fn: () => { try { localStorage.setItem('ir3_mode_' + p.id, 'overview'); } catch { /* */ } location.hash = `#/p/${p.id}`; } });
    items.push({ label: '⤓ ส่งออกผลทดสอบ (CSV / Excel)…', fn: async () => { const { exportTestsDialog } = await import('./test-export.js'); exportTestsDialog(p.id); } });
    if (editable) items.push('-', { label: '🗑 ลบโครงการ', danger: true, fn: () => deleteProjectDialog(p, localOnly) });
    return items;
  };
  const drawTable = (q) => {
    const ql = q.trim().toLowerCase();
    const list = projects.filter(p => !ql || [p.name, p.code, p.client, p.location].join(' ').toLowerCase().includes(ql));
    const tb = h(`<div class="ptable-wrap"><table class="ptable"><thead><tr><th>โครงการ</th><th>ผู้ว่าจ้าง</th><th class="r">โมเดล</th><th class="r">จุด</th><th>แก้ไขล่าสุด</th><th><span class="sr">ตัวเลือก</span></th></tr></thead><tbody></tbody></table></div>`);
    const body = $('tbody', tb);
    for (const p of list) {
      const localOnly = sync.REMOTE && !sync.isKnown(p.id);
      const tr = h(`<tr style="--accent:${esc(p.accent)}"><td class="pt-name"><a href="#/p/${esc(p.id)}">${esc(p.name)}</a><small>${[p.code, p.location].filter(Boolean).map(esc).join(' · ')}${localOnly ? ' <span class="local-tag">เฉพาะเครื่องนี้</span>' : ''}</small></td>
        <td>${esc(p.client || '')}</td><td class="r num">${cntF[p.id] || 0}</td><td class="r num">${cntD[p.id] || 0}</td><td class="num muted">${fmtDate(p.updatedAt)}</td>
        <td class="r"><button class="icon-btn menu-btn" title="ตัวเลือก" aria-label="ตัวเลือกของ ${esc(p.name)}">⋯</button></td></tr>`);
      tr.onclick = (e) => { if (!e.target.closest('.menu-btn, a')) location.hash = `#/p/${p.id}`; };
      $('.menu-btn', tr).onclick = (e) => { e.stopPropagation(); dropdown(e.currentTarget, menuFor(p, localOnly)); };
      body.appendChild(tr);
    }
    cards.appendChild(tb);
  };
  const draw = (q = '') => {
    cards.innerHTML = '';
    cards.classList.toggle('as-table', homeView() === 'table');
    if (homeView() === 'table' && projects.length) { drawTable(q); return; }
    if (editable) {
      const nc = h(`<div class="pcard new"><div class="plus">＋</div><div>สร้างโครงการใหม่</div></div>`);
      nc.onclick = () => projectDialog();
      cards.appendChild(nc);
    }
    const ql = q.trim().toLowerCase();
    for (const p of projects) {
      if (ql && ![p.name, p.code, p.client, p.location].join(' ').toLowerCase().includes(ql)) continue;
      const localOnly = sync.REMOTE && !sync.isKnown(p.id);
      const c = h(`<div class="pcard" style="--accent:${esc(p.accent)}">
        ${p.coverBlobId ? `<div class="cover"></div>` : ''}
        <button class="icon-btn menu-btn" title="ตัวเลือก">⋯</button>
        <div class="body">
          ${localOnly ? `<div class="local-tag" title="โครงการนี้ยังอยู่เฉพาะในเบราว์เซอร์เครื่องนี้ คนอื่นยังมองไม่เห็น">เฉพาะเครื่องนี้</div>` : ''}
          ${p.code ? `<div class="code">${esc(p.code)}</div>` : ''}
          <h3>${esc(p.name)}</h3>
          ${p.client ? `<div class="meta">${esc(p.client)}</div>` : ''}
          ${p.location ? `<div class="meta">📍 ${esc(p.location)}</div>` : ''}
          <div class="stats"><span><b>${cntF[p.id] || 0}</b> โมเดล</span><span><b>${cntD[p.id] || 0}</b> จุด</span><span style="margin-left:auto">${fmtDate(p.updatedAt)}</span></div>
        </div></div>`);
      if (p.coverBlobId) blobUrl(p.coverBlobId).then(u => { if (u) $('.cover', c).style.backgroundImage = `url('${u}')`; });
      c.onclick = (e) => { if (!e.target.closest('.menu-btn')) location.hash = `#/p/${p.id}`; };
      $('.menu-btn', c).onclick = (e) => {
        e.stopPropagation();
        dropdown(e.currentTarget, menuFor(p, localOnly)); return;
        const items = [];
        if (editable && localOnly) items.push({ label: '☁ อัปโหลดขึ้นระบบกลาง (ให้คนอื่นเห็น)', fn: async () => { await sync.uploadProject(p.id); toast('กำลังอัปโหลด — ดูสถานะที่มุมขวาบน', 'ok', 3500); } });
        if (editable) items.push({ label: '✎ แก้ไขข้อมูลโครงการ', fn: () => projectDialog(p) });
        items.push({ label: '⤓ ส่งออก (Excel / CSV / แพ็กข้อมูล)…', fn: async () => { const { exportDialog } = await import('./export3d.js'); exportDialog(p.id, 'excel'); } });
        items.unshift({ label: '📊 เปิดหน้าภาพรวมโครงการ', fn: () => { try { localStorage.setItem('ir3_mode_' + p.id, 'overview'); } catch { /* */ } location.hash = `#/p/${p.id}`; } });
        items.push({ label: '⤓ ส่งออกผลทดสอบ (CSV / Excel)…', fn: async () => { const { exportTestsDialog } = await import('./test-export.js'); exportTestsDialog(p.id); } });
        if (editable) items.push('-', { label: '🗑 ลบโครงการ', danger: true, fn: () => deleteProjectDialog(p, localOnly) });
        dropdown(e.currentTarget, items);
      };
      cards.appendChild(c);
    }
    if (!projects.length) cards.appendChild(h(`<div class="empty">${sync.REMOTE && !fromPull ? 'กำลังโหลดโครงการจากระบบกลาง…' : editable ? 'ยังไม่มีโครงการ — เริ่มจากกด “สร้างโครงการใหม่”' : 'ยังไม่มีโครงการ'}</div>`));
    const localCount = sync.REMOTE && editable ? projects.filter(p => !sync.isKnown(p.id)).length : 0;
    if (localCount && fromPull) {
      const bar = h(`<div class="upload-bar">มี ${localCount} โครงการที่อยู่เฉพาะในเครื่องนี้ <button class="btn sm primary">☁ อัปโหลดทั้งหมดขึ้นระบบกลาง</button></div>`);
      $('button', bar).onclick = async () => { for (const p of projects.filter(p => !sync.isKnown(p.id))) await sync.uploadProject(p.id); bar.remove(); toast('กำลังอัปโหลด — ดูสถานะที่มุมขวาบน', 'ok', 3500); };
      cards.before(bar);
    }
  };
  $('#q').oninput = (e) => draw(e.target.value);
  draw(q0);

  if (sync.REMOTE) {
    clearTimeout(homeTimer);
    homeTimer = setTimeout(() => {
      if (!location.hash.startsWith('#/p/') && !document.querySelector('.modal-back, .dropdown') && !document.hidden && !$('#q')?.value) renderHome();
    }, 30000);
  }
  if (sync.REMOTE && !fromPull && Date.now() - lastPull > 5000) {
    try {
      const r = await sync.pullIndex();
      remoteCounts = r.counts; lastPull = Date.now();
      if (!location.hash.startsWith('#/p/')) renderHome(true);
    } catch (e) {
      console.warn(e);
      toast('เชื่อมต่อระบบกลางไม่ได้ — แสดงข้อมูลที่เคยโหลดไว้ในเครื่อง', 'error', 5000);
    }
  }
}

// the team's data can only be seen after logging in (clients use their own one-project link)
function renderLocked() {
  clearTimeout(homeTimer);
  app.innerHTML = '';
  const page = h(`<div class="locked-page"><div class="box">
    <span class="px-logo lk-px"><img src="img/performax-logo-white.png" alt="Performax Building Service"></span>
    <h1>Inspect Recorder <span class="tag3d">3D</span></h1>
    <p class="muted">เข้าสู่ระบบด้วยรหัสของทีมเพื่อดูและแก้ไขโครงการ</p>
    <button class="btn primary" id="lkLogin">🔒 เข้าสู่ระบบ</button>
    <p class="hint">ถ้าคุณได้รับลิงก์จากผู้ตรวจสอบ ให้เปิดจากลิงก์นั้นโดยตรง</p></div></div>`);
  app.appendChild(page);
  $('#lkLogin').onclick = () => editLogin(() => renderHome());
}

export function editLogin(after) {
  const m = modal({
    title: 'เข้าสู่ระบบ',
    body: `<p class="muted" style="margin-top:0">ใส่รหัสผ่านเพื่อรับสิทธิ์ทั้งหมด — นำเข้าโมเดล ปักตำแหน่ง แก้ไข ลบ และส่งออก (ระบบจะจำรหัสไว้ในเบราว์เซอร์นี้จนกว่าจะกดออกจากระบบ)</p>
      <label class="fld"><span>รหัสผ่าน</span><input type="password" autocomplete="current-password"></label><span class="err" id="authErr" style="color:var(--danger);font-size:13px"></span>`,
    actions: [{ label: 'ยกเลิก', value: null }, { label: 'เข้าสู่ระบบ', kind: 'primary', onClick: async (b) => {
      const v = $('input', b).value;
      if (!v) return false;
      $('#authErr', b).textContent = 'กำลังตรวจสอบ…';
      try {
        if (await sync.login(v)) { toast(`เข้าสู่ระบบแล้ว${sync.keyName() ? ` — ${sync.keyName()}` : ''}`, 'ok'); after && after(); return true; }
        $('#authErr', b).textContent = 'รหัสผ่านไม่ถูกต้อง';
      } catch (e) { $('#authErr', b).textContent = 'เชื่อมต่อระบบกลางไม่ได้: ' + e.message; }
      return false;
    } }],
  });
  $('input', m.body).addEventListener('keydown', (e) => { if (e.key === 'Enter') $('.modal-foot .btn.primary', m.el).click(); });
}

export function dropdown(anchor, items) {
  $$('.dropdown').forEach(d => d.remove());
  const dd = h('<div class="dropdown"></div>');
  for (const it of items) {
    if (it === '-') { dd.appendChild(h('<hr>')); continue; }
    const b = h(`<button class="${it.danger ? 'danger' : ''}">${it.html || esc(it.label)}</button>`);
    b.onclick = () => { dd.remove(); it.fn(); };
    dd.appendChild(b);
  }
  document.body.appendChild(dd);
  const r = anchor.getBoundingClientRect();
  const w = dd.offsetWidth, hh = dd.offsetHeight;
  dd.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
  dd.style.top = (r.bottom + 4 + hh > window.innerHeight ? Math.max(8, r.top - hh - 4) : r.bottom + 4) + 'px';
  setTimeout(() => {
    const off = (e) => { if (!dd.contains(e.target)) { dd.remove(); document.removeEventListener('mousedown', off); } };
    document.addEventListener('mousedown', off);
  });
  return dd;
}

// ---------------- project create / edit ----------------
export async function projectDialog(existing = null, onSaved = null) {
  const isNew = !existing;
  const p = existing || { accent: ACCENTS[0], defaultType: 'structural' };
  let coverBlob = null, coverRemoved = false;
  const coverUrl = p.coverBlobId ? await blobUrl(p.coverBlobId) : null;

  const body = h(`<div>
    <label class="fld"><span>ชื่อโครงการ *</span><input type="text" name="name" value="${esc(p.name || '')}" placeholder="เช่น อาคารจอดรถ ABC Tower"></label>
    <div class="row">
      <label class="fld"><span>รหัสงาน / เลขที่ใบเสนอราคา</span><input type="text" name="code" value="${esc(p.code || '')}" placeholder="เช่น ST691113"></label>
      <label class="fld"><span>วันที่ตรวจสอบ</span><input type="date" name="inspectDate" value="${esc(p.inspectDate || '')}"></label>
    </div>
    <div class="row">
      <label class="fld"><span>ผู้ว่าจ้าง / ลูกค้า</span><input type="text" name="client" value="${esc(p.client || '')}"></label>
      <label class="fld"><span>ผู้ตรวจสอบ</span><input type="text" name="inspector" value="${esc(p.inspector || '')}"></label>
    </div>
    <label class="fld"><span>สถานที่ตั้ง</span><input type="text" name="location" value="${esc(p.location || '')}"></label>
    <div class="row">
      <div class="fld"><span>รูปหน้าปกการ์ด (ไม่บังคับ)</span>
        <div class="cover-prev" id="cov" ${coverUrl ? `style="background-image:url('${coverUrl}')"` : ''}>${coverUrl ? '' : 'คลิกเพื่อเลือกรูป'}</div>
        <button class="btn ghost sm" id="covDel" type="button" style="align-self:flex-start;${coverUrl ? '' : 'display:none'}">ลบรูป</button>
      </div>
      <div class="fld"><span>สีขอบการ์ด</span>
        <div class="color-row" id="colors">${ACCENTS.map(c => `<span class="swatch ${c === p.accent ? 'on' : ''}" data-c="${c}" style="background:${c}"></span>`).join('')}
          <input type="color" id="customColor" value="${esc(p.accent)}" title="เลือกสีเอง" style="width:30px;height:28px;border:0;background:none;padding:0;cursor:pointer"></div>
        <span style="margin-top:10px">ประเภทการตรวจเริ่มต้น</span>
        <select name="defaultType" class="inp">
          <option value="structural" ${p.defaultType === 'structural' ? 'selected' : ''}>${TYPE_LABELS.structural}</option>
          <option value="general" ${p.defaultType === 'general' ? 'selected' : ''}>${TYPE_LABELS.general}</option>
        </select>
        <span class="hint">เปลี่ยนได้รายจุดระหว่างการปักตำแหน่ง</span>
      </div>
    </div>
    <div class="fld"><span>การรันลำดับเลขตำแหน่ง ${isNew ? '* (กรุณาเลือก)' : ''}</span>
      <div class="num-choice">
        <label><input type="radio" name="numbering" value="auto" ${p.numbering === 'auto' ? 'checked' : ''}><b>ให้โปรแกรมรันอัตโนมัติ</b><span class="hint">1, 2, 3 … เรียงตามลำดับการปัก แก้เลขเองได้เมื่อจำเป็น และกด “รันเลขใหม่” เพื่อปิดช่องเลขที่หายไปได้</span></label>
        <label><input type="radio" name="numbering" value="manual" ${p.numbering === 'manual' ? 'checked' : ''}><b>ให้ผู้ใช้กำหนดเอง</b><span class="hint">พิมพ์เลขได้เอง เช่น 12, A-05 ระบบเสนอเลขถัดไปให้ และเตือนเมื่อเลขซ้ำ</span></label>
      </div>
      <span class="err" id="numErr"></span>
    </div>
      </div>`);

  let accent = p.accent;
  $$('.swatch', body).forEach(s => s.onclick = () => {
    accent = s.dataset.c; $$('.swatch', body).forEach(x => x.classList.toggle('on', x === s)); $('#customColor', body).value = accent;
  });
  $('#customColor', body).oninput = (e) => { accent = e.target.value; $$('.swatch', body).forEach(x => x.classList.remove('on')); };
  $('#cov', body).onclick = async () => {
    const [f] = await pickFiles({ accept: 'image/*' });
    if (!f) return;
    coverBlob = (await compressImage(f, 1200, 0.85)).blob;
    coverRemoved = false;
    const u = URL.createObjectURL(coverBlob);
    $('#cov', body).style.backgroundImage = `url('${u}')`; $('#cov', body).textContent = '';
    $('#covDel', body).style.display = '';
  };
  $('#covDel', body).onclick = () => {
    coverBlob = null; coverRemoved = true;
    $('#cov', body).style.backgroundImage = ''; $('#cov', body).textContent = 'คลิกเพื่อเลือกรูป';
    $('#covDel', body).style.display = 'none';
  };

  const m = modal({
    title: isNew ? 'สร้างโครงการใหม่' : 'แก้ไขข้อมูลโครงการ',
    body, wide: true,
    actions: [
      { label: 'ยกเลิก', value: null },
      { label: isNew ? 'สร้างโครงการ' : 'บันทึก', kind: 'primary', onClick: async (b) => {
        const v = (n) => $(`[name=${n}]`, b)?.value.trim();
        const name = v('name');
        if (!name) { $('[name=name]', b).focus(); toast('กรุณาใส่ชื่อโครงการ', 'error'); return false; }
        const numbering = $('[name=numbering]:checked', b)?.value;
        if (!numbering) { $('#numErr', b).textContent = 'กรุณาเลือกรูปแบบการรันลำดับเลขก่อนเริ่มโครงการ'; return false; }
        const fields = { name, code: v('code'), client: v('client'), location: v('location'), inspector: v('inspector'),
          inspectDate: v('inspectDate'), accent, numbering, defaultType: v('defaultType') };
        let coverBlobId = p.coverBlobId || null;
        if (coverBlob) { if (coverBlobId) { forgetUrl(coverBlobId); await db.delBlob(coverBlobId); } coverBlobId = await db.putBlob(coverBlob); }
        else if (coverRemoved && coverBlobId) { forgetUrl(coverBlobId); await db.delBlob(coverBlobId); coverBlobId = null; }
        fields.coverBlobId = coverBlobId;
        if (isNew) {
          const np = await newProject(fields);
          requestPersistence();
          location.hash = `#/p/${np.id}`;
          return np;
        }
        Object.assign(existing, fields);
        await touch(existing);
        if (onSaved) onSaved(existing); else renderHome();
        toast('บันทึกแล้ว', 'ok');
        return existing;
      } },
    ],
  });
  return m.done;
}

async function importProject() {
  const [f] = await pickFiles({ accept: '.zip,application/zip' });
  if (!f) return;
  try {
    const { importPack } = await import('./export3d.js');
    const p = await importPack(f);
    toast(`นำเข้าโครงการ “${p.name}” แล้ว`, 'ok');
    renderHome();
  } catch (e) {
    console.error(e);
    toast('นำเข้าไม่สำเร็จ: ' + e.message, 'error', 5000);
  }
}

const BASE_URL = location.origin + location.pathname;
async function copyText(text, what) {
  try { await navigator.clipboard.writeText(text); toast(`คัดลอก${what}แล้ว`, 'ok'); }
  catch { modal({ title: what, body: `<label class="fld"><span>คัดลอกลิงก์นี้</span><input type="text" value="${esc(text)}" readonly onfocus="this.select()"></label>`, actions: [{ label: 'ปิด' }] }); }
}
function shareLinks(anchor) {
  const items = [{ label: '🔗 คัดลอกลิงก์แอป (ต้องใส่รหัสของทีม)', fn: () => copyText(BASE_URL, 'ลิงก์แอป') }, { label: '👁 ลิงก์ให้ลูกค้าดู — สร้างในหน้าโครงการ เมนู ⋯', fn: () => toast('เปิดโครงการ แล้วเลือกเมนู ⋯ → ลิงก์ให้ลูกค้าดู', 'info', 5000) }];
  if (sync.getKey()) items.push({ label: '✎ คัดลอกลิงก์สำหรับแก้ไข (ใส่รหัสในลิงก์แล้ว)', fn: async () => {
    if (await confirmBox('ลิงก์นี้มีรหัสผ่านของคุณอยู่ในตัว ใครได้ลิงก์ไปจะแก้ไขและลบข้อมูลได้ทันที ส่งให้เฉพาะคนในทีมเท่านั้น (ถ้าลิงก์หลุด ให้ลบรหัสนั้นที่เมนู “จัดการรหัสผ่าน” แล้วลิงก์เดิมจะใช้ไม่ได้)', { ok: 'คัดลอกลิงก์แก้ไข', title: 'ลิงก์สำหรับแก้ไข' }))
      copyText(`${BASE_URL}#edit=${encodeURIComponent(sync.getKey())}`, 'ลิงก์สำหรับแก้ไข');
  } });
  else items.push({ label: '✎ ลิงก์สำหรับแก้ไข — เข้าสู่ระบบก่อน', fn: () => editLogin(() => renderHome()) });
  dropdown(anchor, items);
}

// Edit link: #edit=<key> → log in, then remove the key from the address bar
function handleEditHash() {
  const m = location.hash.match(/^#edit=(.+)$/);
  if (!m || !sync.REMOTE) return false;
  const k = decodeURIComponent(m[1]);
  history.replaceState(null, '', BASE_URL + '#/');
  sync.login(k).then(ok => {
    toast(ok ? 'เข้าสู่ระบบแล้ว' : 'รหัสในลิงก์ไม่ถูกต้องหรือถูกเปลี่ยนแล้ว', ok ? 'ok' : 'error', 4000);
    if (!location.hash.startsWith('#/p/')) renderHome();
  }).catch(() => toast('เชื่อมต่อระบบกลางไม่ได้', 'error'));
  return true;
}

async function deleteProjectDialog(p, localOnly) {
  const body = h(`<div><p>ลบโครงการ <b>${esc(p.name)}</b> พร้อมโมเดล หมุด และรูปทั้งหมด${sync.REMOTE && !localOnly ? ' ออกจากระบบกลาง — ทุกคนจะมองไม่เห็นโครงการนี้อีก (ระบบเก็บสำเนาข้อมูลไว้ในโฟลเดอร์ backup บน Google Drive)' : ''}</p>
    <label class="fld"><span>พิมพ์ชื่อโครงการเพื่อยืนยัน</span><input type="text" autocomplete="off" placeholder="${esc(p.name)}"></label></div>`);
  const m = modal({ title: 'ลบโครงการ', body, actions: [{ label: 'ยกเลิก', value: null }, { label: 'ลบโครงการ', kind: 'danger', onClick: async (b) => {
    if ($('input', b).value.trim() !== p.name.trim()) { toast('ชื่อโครงการไม่ตรงกัน', 'error'); return false; }
    await db.deleteProject(p.id, { local: localOnly }); toast('ลบโครงการแล้ว'); renderHome(); return true;
  } }] });
  return m.done;
}

// password management: up to 5 passwords, all with the same rights
export async function keysDialog() {
  const body = h('<div><div id="kList" class="muted">กำลังโหลด…</div><div class="sec-title">เพิ่มรหัสผ่าน</div><div class="row"><label class="fld"><span>ชื่อกำกับ</span><input type="text" id="kName" placeholder="เช่น ทีมสนาม 1"></label><label class="fld"><span>รหัสผ่าน (อย่างน้อย 6 ตัว)</span><input type="text" id="kPass" autocomplete="off"></label></div><button class="btn sm primary" id="kAdd">＋ เพิ่มรหัส</button><p class="hint" style="margin-top:10px">ทุกรหัสได้สิทธิ์เท่ากัน (ทำได้ทุกอย่าง) มีได้สูงสุด 5 รหัส • ระบบเก็บรหัสเป็นค่าเข้ารหัส จึงดูรหัสเดิมย้อนหลังไม่ได้</p></div>');
  const draw = async () => {
    const box = $('#kList', body);
    try {
      const ks = await sync.listKeys();
      box.className = '';
      box.innerHTML = ks.map(k => `<div class="krow"><b>${esc(k.name)}</b>${k.me ? ' <span class="muted">(กำลังใช้อยู่)</span>' : ''}<span class="spacer"></span><span class="muted" style="font-size:12px">${new Date(k.createdAt).toLocaleDateString('th-TH')}</span>${k.me || ks.length <= 1 ? '' : `<button class="btn sm danger" data-del="${esc(k.id)}">ลบ</button>`}</div>`).join('');
      $$('[data-del]', box).forEach(b => b.onclick = async () => {
        if (!(await confirmBox('ลบรหัสนี้? คนที่ใช้รหัสนี้จะแก้ไขข้อมูลไม่ได้อีก', { ok: 'ลบรหัส', danger: true }))) return;
        try { await sync.delKey(b.dataset.del); toast('ลบรหัสแล้ว', 'ok'); draw(); } catch (e) { toast(e.message, 'error', 5000); }
      });
    } catch (e) { box.textContent = 'โหลดรายการรหัสไม่ได้: ' + e.message; }
  };
  $('#kAdd', body).onclick = async () => {
    const name = $('#kName', body).value.trim(), pass = $('#kPass', body).value;
    if (!name || pass.length < 6) { toast('ใส่ชื่อกำกับ และรหัสอย่างน้อย 6 ตัวอักษร', 'error'); return; }
    try { await sync.addKey(name, pass); $('#kName', body).value = ''; $('#kPass', body).value = ''; toast('เพิ่มรหัสแล้ว', 'ok'); draw(); } catch (e) { toast(e.message, 'error', 5000); }
  };
  modal({ title: 'จัดการรหัสผ่าน', body, actions: [{ label: 'ปิด', kind: 'primary' }] });
  draw();
}

export { renderHome };
route();
