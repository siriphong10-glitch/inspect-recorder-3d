import * as THREE from 'three';
import { db, uid, blobUrl, forgetUrl } from './db.js';
import { $, $$, esc, h, modal, confirmBox, promptBox, toast, pickFiles, compressImage, debounce, naturalCmp } from './utils.js';
import { loadBundle, touch, suggestNo, isDuplicateNo, renumberAll } from './project.js';
import { TYPE_LABELS, fieldByRole, severityInfo, NO_SEVERITY_COLOR, textOn, defectTitle, groupKey, parseQty, fmtQty, repairQty, QTY_UNITS } from './templates.js';
import { dropdown, projectDialog, editLogin, keysDialog } from './app.js';
import * as sync from './sync.js';
import { nextCode, stationLevel, levelColor, typeDef, settingsOf, allTypes, ensureCodes, stationLabel, typePrefix, codeOf } from './tests.js';
import { buildTestPanel, stationChips, pickTypeSet, testSettingsEditor } from './test-panel.js';
import { renderDashboard, exportDashboardPng } from './dashboard.js';
import { Viewer, polyArea3, pathLength, centroid3 } from './viewer3d.js';
import { FORMATS, ACCEPT, UNITS, detectFormat, storeFile, fileOf, parse, WARN_MB, MAX_MB } from './models.js';
import './keypad.js';

const ICON = {
  select: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M5 3l14 8-6 1.5L10 19z"/></svg>',
  point: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5c0 4.9 6.5 12.5 6.5 12.5s6.5-7.6 6.5-12.5A6.5 6.5 0 0 0 12 2.5z"/><circle cx="12" cy="9" r="2.3"/></svg>',
  area: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 7l7-4 9 6-3 11-11-2z" fill="currentColor" fill-opacity=".15"/><circle cx="4" cy="7" r="1.6" fill="currentColor"/><circle cx="11" cy="3" r="1.6" fill="currentColor"/><circle cx="20" cy="9" r="1.6" fill="currentColor"/><circle cx="17" cy="20" r="1.6" fill="currentColor"/><circle cx="6" cy="18" r="1.6" fill="currentColor"/></svg>',
  line: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 18l5-7 5 4 6-9"/><circle cx="4" cy="18" r="1.7" fill="currentColor"/><circle cx="20" cy="6" r="1.7" fill="currentColor"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16.5 9.5"/></svg>',
  layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5" opacity=".6"/></svg>',
  flask: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M9 3h6M10 3v6l-5.5 9.5A1.6 1.6 0 0 0 5.9 21h12.2a1.6 1.6 0 0 0 1.4-2.5L14 9V3"/><path d="M7.5 15h9"/></svg>',
  label: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8"/><path d="M10 9h3v7"/></svg>',
  cut: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 14l9-5 9 5-9 5z" opacity=".5"/><path d="M2 11h20" stroke-dasharray="3 2"/></svg>',
  eco: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19c0-8 6-13 15-14-1 9-6 15-14 15"/><path d="M5 19l7-7"/></svg>',
  cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
};
const TOOL_HINT = {
  select: 'ลากเพื่อหมุน • คลิกขวา/สองนิ้วเพื่อเลื่อน • ล้อเมาส์/ถ่างนิ้วเพื่อซูม • ดับเบิลคลิกที่โมเดลเพื่อหมุนรอบจุดนั้น • ลากหมุดเพื่อย้าย',
  point: 'คลิกบนผิวโมเดลเพื่อปักจุดความเสียหาย',
  area: 'คลิกทีละมุมบนผิวโมเดลเพื่อวาดพื้นที่ • คลิกจุดแรก / ดับเบิลคลิก / Enter เพื่อจบ • Backspace ลบมุมล่าสุด • Esc ยกเลิก',
  line: 'คลิกทีละจุดตามแนวความเสียหาย (เช่น รอยร้าว) • ดับเบิลคลิก / Enter เพื่อจบ • Backspace ลบจุดล่าสุด • Esc ยกเลิก',
};
const SHAPE_TXT = { point: 'จุด', area: 'พื้นที่', line: 'เส้น (ความยาว)' };

let S = null; // workspace state
window.__ir3 = { get S() { return S; } }; // for debugging/tests

export async function openWorkspace(root, projectId) {
  if (sync.REMOTE) {
    if (!(await db.get('projects', projectId))) root.innerHTML = '<div class="empty" style="padding-top:120px">กำลังโหลดโครงการจากระบบกลาง…</div>';
    try {
      const r = await sync.pullProject(projectId);
      if (r === 'deleted') { toast('โครงการนี้ถูกลบออกจากระบบกลางแล้ว', 'error'); await db.deleteProject(projectId, { local: true }); return false; }
    } catch (e) { console.warn(e); toast('เชื่อมต่อระบบกลางไม่ได้ — แสดงข้อมูลที่เคยโหลดไว้ในเครื่อง', 'error', 5000); }
  }
  const b = await loadBundle(projectId);
  if (!b) return false;
  if (S?.viewer) S.viewer.destroy();
  S = {
    root, ...b,
    floorId: null, selectedId: null, tool: 'select', copyPrev: false, showLabels: true,
    draft: null, lastCreatedId: null, viewer: null, loaded: new Map(), loading: false,
    filter: '', mode: ['test', 'overview'].includes(localStorage.getItem('ir3_mode_' + projectId)) ? localStorage.getItem('ir3_mode_' + projectId) : 'defect',
    showOther: localStorage.getItem('ir3_show_other') !== '0',
    confirm: localStorage.getItem('ir3_confirm') !== '0', pending: null,
    lowPower: localStorage.getItem('ir3_eco') === '1',
    cut: null,
  };
  S.floorId = (b.floors[0] || {}).id || null;
  ensureCodes(b.project, S.tests);
  document.title = b.project.name + ' — Inspect Recorder 3D';
  renderShell();
  await loadModels(true);
  if (S.mode === 'overview') renderDash();
  startPolling();
  return true;
}

const canEdit = () => sync.canEdit();

// ---- keep in sync with changes made by other people
let pollTimer = null;
function startPolling() {
  clearInterval(pollTimer);
  if (!sync.REMOTE) return;
  const mine = S;
  pollTimer = setInterval(async () => {
    if (S !== mine || !document.body.contains($('#canvas'))) { clearInterval(pollTimer); return; }
    if (document.hidden || sync.pendingCount() || S.draft || S.loading || S.dragging) return;
    if (document.activeElement && $('#right')?.contains(document.activeElement)) return; // user is typing
    try {
      const pid = S.project.id;
      const v = await sync.remoteVersion(pid);
      if (v == null || (v === sync.localVersion(pid) && !sync.staleProjects.has(pid))) return;
      if (await sync.pullProject(pid) !== true) return;
      await reloadFromLocal();
    } catch (e) { /* offline: try again next tick */ }
  }, 15000);
}

async function reloadFromLocal() {
  const b = await loadBundle(S.project.id);
  if (!b) return;
  S.project = b.project; S.floors = b.floors; S.defects = b.defects; S.tests = b.tests; ensureCodes(S.project, S.tests);
  if (S.selectedId && !selected()) S.selectedId = null;
  if (!curFloor()) S.floorId = S.floors[0]?.id || null;
  renderTitle();
  await loadModels(false);
  refreshAll();
}

const P = () => S.project;
const tplOf = (d) => P().templates[d.type] || P().templates.structural;
const curFloor = () => S.floors.find(f => f.id === S.floorId) || null;
const isTest = () => S.mode === 'test';
const curItems = () => (isTest() ? S.tests : S.defects);
const floorDefects = () => curItems().filter(d => d.floorId === S.floorId);
const selected = () => curItems().find(d => d.id === S.selectedId) || null;
const modelOf = (id) => S.floors.find(f => f.id === id) || null;

export function defectColor(project, d) {
  const tpl = project.templates[d.type] || project.templates.structural;
  const sf = fieldByRole(tpl, 'severity');
  const info = sf ? severityInfo(tpl, d.data?.[sf.key]) : null;
  return info ? info.color : NO_SEVERITY_COLOR;
}

// display coordinates of a point stored in a model's frame (metres, y-up): E, N, EL in the file's own coordinates
export function coordOf(model, p) {
  const sh = model?.shift || [0, 0, 0];
  return { e: p[0] + sh[0], n: -p[2] + sh[1], z: p[1] + sh[2] };
}
const fmtC = (c) => `E ${c.e.toFixed(2)} • N ${c.n.toFixed(2)} • EL ${c.z.toFixed(2)}`;

// size measured from the drawn shape (model units → metres, includes the model's alignment scale)
export function measureOf(model, d) {
  const s = model?.tf?.s || 1;
  if (d.shape === 'area' && d.pts.length >= 3) return { v: polyArea3(d.pts).area * s * s, u: 'ตร.ม.' };
  if (d.shape === 'line' && d.pts.length >= 2) return { v: pathLength(d.pts) * s, u: 'ม.' };
  return null;
}

// ===================================================================== shell
function renderShell() {
  const p = P();
  if (S.viewer) { S.viewer.destroy(); S.viewer = null; S.loaded = new Map(); }
  S.root.innerHTML = '';
  const el = h(`<div class="ws ${S.mode === 'overview' ? 'overview' : ''}" style="--accent:${esc(p.accent)}">
    <div class="ws-top">
      <button class="btn ghost" id="back" title="กลับหน้ารวมโครงการ">← โครงการทั้งหมด</button>
      <div class="title"><h2 id="pname"></h2><div class="sub" id="psub"></div></div>
      <div class="mode-seg" id="modeSeg"><button data-mode="overview" class="${S.mode === 'overview' ? 'on' : ''}">ภาพรวม</button><button data-mode="defect" class="${S.mode === 'defect' ? 'on' : ''}">ความเสียหาย</button><button data-mode="test" class="${isTest() ? 'on' : ''}">ผลทดสอบ</button></div>
      <span data-sync></span>
      ${sync.REMOTE ? `<button class="btn ghost" id="btnAuth">${canEdit() ? '🔓 ออกจากระบบ' : '🔒 เข้าสู่ระบบ'}</button>` : ''}
      <button class="btn edit-only" id="btnTpl" title="${isTest() ? 'ตั้งค่าการทดสอบและเกณฑ์ประเมิน' : 'แก้ไขหัวข้อและตัวเลือกความเสียหาย'}">${isTest() ? '⚙ การทดสอบและเกณฑ์' : '⚙ หัวข้อความเสียหาย'}</button>
      <button class="icon-btn" id="btnMore" title="เพิ่มเติม">⋯</button>
      <span class="exp-split"><button class="btn primary" id="btnExport" title="ส่งออก">⤓ ส่งออก</button><button class="btn primary" id="btnExportMenu" title="เลือกรูปแบบไฟล์">▾</button></span>
    </div>
    <div class="ws-floors">
      <button class="btn sm edit-only" id="btnImport" title="นำเข้าไฟล์โมเดล 3 มิติ (GLB, IFC, FBX, DAE, OBJ, STL, PLY, LAS, XYZ, โมเดลจาก Claude)">＋ นำเข้าโมเดล</button>
      <div class="floor-nav" id="ftabs"></div>
    </div>
    <div class="ws-main">
      <aside class="ws-left ${(localStorage.getItem('ir3_left_collapsed') ?? (window.innerWidth < 760 ? '1' : '0')) === '1' ? 'collapsed' : ''}" id="left">
        <button class="ltoggle" id="lToggle" title="ซ่อน/แสดงรายการ ( [ )"></button>
        <div class="lhead"><h4><span class="seg lscope" id="lScope"><button type="button" data-scope="floor" class="${listScope() === 'floor' ? 'on' : ''}">โมเดลนี้</button><button type="button" data-scope="all" class="${listScope() === 'all' ? 'on' : ''}">ทั้งโครงการ</button></span><span class="muted" id="lcount"></span></h4>
          <div class="lrow"><input class="inp" id="lfilter" type="text" placeholder="${isTest() ? 'ค้นหารหัส / ชนิดการทดสอบ' : 'ค้นหาเลข / หัวข้อ'}">
          <select class="inp" id="lsort" title="การเรียงรายการ">${(isTest()
            ? [['no', 'เรียงตามรหัส'], ['test', 'จัดกลุ่มตามการทดสอบ']]
            : [['no', 'เรียงตามเลข'], ['cat', 'จัดกลุ่มตามหมวดงาน'], ['title', 'จัดกลุ่มตามหัวข้อ']]).map(([v, l]) => `<option value="${v}" ${listSort() === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
        <div class="dlist" id="dlist"></div>
      </aside>
      <div class="ws-canvas" id="canvas"></div>
      <aside class="ws-right closed" id="right"></aside>
      <div class="dash-wrap" id="dash"></div>
    </div>
    <div class="ws-tools" id="tools"></div>
  </div>`);
  S.root.appendChild(el);
  $('#back').onclick = () => { location.hash = '#/'; };
  $('#btnImport').onclick = importModels;
  $$('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
  $('#btnTpl').onclick = async () => {
    if (isTest()) { testSettingsEditor(P(), async () => { await touch(P()); refreshAll(); }); return; }
    const { templateEditor } = await import('./tpl-editor.js');
    templateEditor(P(), async () => {
      await touch(P());
      const nb = await loadBundle(P().id); S.defects = nb.defects; S.tests = nb.tests; ensureCodes(P(), S.tests);
      refreshAll();
    });
  };
  const openExport = async (fmt) => {
    if (fmt === 'dashboard' || (!fmt && S.mode === 'overview')) { if (S.mode !== 'overview') await setMode('overview'); exportDashboardPng(P()); return; }
    if (fmt === 'tests' || (!fmt && isTest())) { const { exportTestsDialog } = await import('./test-export.js'); exportTestsDialog(S.project.id); return; }
    if (fmt === 'view') { exportView(); return; }
    const { exportDialog } = await import('./export3d.js');
    exportDialog(S.project.id, fmt || 'excel', snapshotFn);
  };
  $('#btnExport').onclick = () => openExport();
  $('#btnExportMenu').onclick = async (e) => {
    const anchor = e.currentTarget;
    const { EXPORT_FORMATS } = await import('./export3d.js');
    dropdown(anchor, [...EXPORT_FORMATS.map(f => ({
      html: `<span class="fmt-ic" style="background:${f.color}">${f.icon}</span><span class="fmt-txt">${esc(f.label)}<small>${esc(f.desc)}</small></span>`,
      fn: () => openExport(f.id),
    })), {
      html: `<span class="fmt-ic" style="background:#0369a1">◉</span><span class="fmt-txt">ภาพมุมมองนี้ (.png)<small>ภาพโมเดลตามมุมกล้องปัจจุบัน พร้อมหมุด</small></span>`,
      fn: () => openExport('view'),
    }, '-', {
      html: `<span class="fmt-ic" style="background:#0f766e">T</span><span class="fmt-txt">ผลทดสอบ (CSV / Excel)<small>ตารางผลแยกตามชนิดการทดสอบ พร้อมเกณฑ์</small></span>`,
      fn: () => openExport('tests'),
    }, {
      html: `<span class="fmt-ic" style="background:#7c3aed">▦</span><span class="fmt-txt">ภาพ Dashboard (.png)<small>ภาพรวมโครงการ 1 หน้า สำหรับนำเสนอ</small></span>`,
      fn: () => openExport('dashboard'),
    }]);
  };
  sync.renderStatus();
  if ($('#btnAuth')) $('#btnAuth').onclick = () => {
    const rerender = async () => { const cam = S.viewer?.getCam(); renderShell(); await loadModels(false); if (cam) S.viewer.setCam(cam, false); if (S.mode === 'overview') renderDash(); };
    if (canEdit()) { sync.logout(); S.tool = 'select'; rerender(); }
    else editLogin(rerender);
  };
  $('#btnMore').onclick = (e) => dropdown(e.currentTarget, [
    ...(canEdit() ? [
      { label: '✎ แก้ไขข้อมูลโครงการ', fn: () => projectDialog(P(), () => { renderTitle(); refreshAll(); }) },
      { label: '#  เรียงเลขลำดับใหม่ทั้งโครงการ (1…n)', fn: renumber },
      { label: '🔑 จัดการรหัสผ่าน', fn: () => keysDialog() },
      '-'] : []),
    { label: `👤 ชื่อผู้บันทึก: ${localStorage.getItem('ir3_user') || '(ยังไม่ได้ตั้ง)'}`, fn: async () => { const n = await promptBox('ชื่อผู้บันทึก', localStorage.getItem('ir3_user') || '', { label: 'ใช้แสดงในหน้าภาพรวมว่าใครบันทึกจุดไหน' }); if (n) { localStorage.setItem('ir3_user', n); toast('บันทึกชื่อแล้ว', 'ok'); } } },
    { label: '⤓ ส่งออกแพ็กข้อมูล / สำรอง (.zip)', fn: async () => { const { exportDialog } = await import('./export3d.js'); exportDialog(P().id, 'pack', snapshotFn); } },
  ]);
  $('#lfilter').oninput = (e) => { S.filter = e.target.value; renderList(); };
  $$('#lScope [data-scope]').forEach(b => b.onclick = () => {
    try { localStorage.setItem('ir3_list_scope', b.dataset.scope); } catch { /* */ }
    $$('#lScope button').forEach(x => x.classList.toggle('on', x === b)); renderList();
  });
  $('#lsort').onchange = (e) => { try { localStorage.setItem(isTest() ? 'ir3_list_sort_t' : 'ir3_list_sort', e.target.value); } catch { /* */ } renderList(); };
  $('#lToggle').onclick = toggleLeft;
  renderTitle();
  renderTools();
  setupCanvas();
  document.removeEventListener('keydown', onKey);
  document.addEventListener('keydown', onKey);
}

async function setMode(m) {
  if (S.mode === m) return;
  const cam = S.viewer?.getCam();
  S.mode = m; S.selectedId = null; S.draft = null; S.tool = 'select'; S.filter = '';
  try { localStorage.setItem('ir3_mode_' + S.project.id, m); } catch { /* */ }
  cancelPending();
  renderShell();
  await loadModels(false);
  if (cam) S.viewer.setCam(cam, false);
  if (m === 'overview') renderDash();
}

async function renderDash() {
  const box = $('#dash');
  if (!box || S.mode !== 'overview') return;
  const org = await db.getMeta('orgName', 'บริษัท เพอร์ฟอร์มแมกซ์ บิวดิ้ง เซอร์วิซ จำกัด');
  renderDashboard(box, {
    project: P(), floors: S.floors, defects: S.defects, tests: S.tests, editable: canEdit(), org,
    onGoto: async (mode, floorId, itemId) => {
      await setMode(mode);
      if (floorId && floorId !== S.floorId) selectFloor(floorId);
      if (itemId) { select(itemId); const d = selected(); if (d) centerOn(d); }
    },
  });
}

async function whoAmI() {
  let n = localStorage.getItem('ir3_user') || sync.keyName();
  if (!n) {
    n = await promptBox('ชื่อผู้บันทึก', '', { label: 'ชื่อนี้จะแสดงในหน้าภาพรวมว่าใครบันทึกจุดไหน (ถามครั้งเดียว เปลี่ยนได้ที่เมนู ⋯)' }) || 'ไม่ระบุ';
  }
  try { localStorage.setItem('ir3_user', n); } catch { /* */ }
  return n;
}

function toggleLeft() {
  const l = $('#left');
  const c = l.classList.toggle('collapsed');
  try { localStorage.setItem('ir3_left_collapsed', c ? '1' : '0'); } catch { /* */ }
  setTimeout(() => S.viewer?.resize(), 260);
}

function renderTitle() {
  const p = P();
  $('#pname').textContent = p.name;
  const nm = p.numbering === 'auto' ? 'รันเลขอัตโนมัติ' : 'กำหนดเลขเอง';
  $('#psub').textContent = [p.code, p.client, p.location, nm].filter(Boolean).join(' • ');
  S.root.firstElementChild.style.setProperty('--accent', p.accent);
}

function refreshAll() { renderTabs(); renderList(); renderPins(); renderRight(); if (S.mode === 'overview') renderDash(); }

async function renumber() {
  if (P().numbering === 'manual' && !(await confirmBox('เรียงเลขใหม่เป็น 1…n ตามลำดับโมเดลและเลขเดิม? เลขที่กำหนดเองไว้จะถูกแทนที่'))) return;
  await renumberAll(P(), S.floors, S.defects);
  await touch(P());
  refreshAll();
  toast('เรียงเลขลำดับใหม่แล้ว', 'ok');
}

// ===================================================================== models (stored in the "floors" table)
function renderTabs() {
  const box = $('#ftabs');
  box.innerHTML = '';
  if (!S.floors.length) { box.appendChild(h('<span class="muted" style="font-size:13px;padding-left:4px">ยังไม่มีโมเดล — กด “นำเข้าโมเดล” เพื่อเริ่ม</span>')); return; }
  const i = Math.max(0, S.floors.findIndex(f => f.id === S.floorId));
  const f = S.floors[i];
  const n = curItems().filter(d => d.floorId === f.id).length;
  const el = h(`<div class="fnav">
    <button class="icon-btn fprev" title="โมเดลก่อนหน้า (Page Up)" ${i === 0 ? 'disabled' : ''}>◀</button>
    <button class="fpick" title="เลือกโมเดล / แสดง-ซ่อน"><span class="fname">${f.visible === false ? '🚫 ' : ''}${esc(f.name)}</span><span class="cnt">${n} จุด</span><span class="fpos">${i + 1}/${S.floors.length}</span><span class="caret">▾</span></button>
    <button class="icon-btn fnext" title="โมเดลถัดไป (Page Down)" ${i === S.floors.length - 1 ? 'disabled' : ''}>▶</button>
    <button class="btn sm ghost fmenu" title="จัดการโมเดลนี้">⋮ ${canEdit() ? 'จัดการโมเดล' : 'โมเดล'}</button>
  </div>`);
  $('.fprev', el).onclick = () => stepFloor(-1);
  $('.fnext', el).onclick = () => stepFloor(1);
  $('.fpick', el).onclick = (e) => floorPicker(e.currentTarget);
  $('.fpick', el).ondblclick = () => { if (canEdit()) renameFloor(f); };
  $('.fmenu', el).onclick = (e) => dropdown(e.currentTarget, [
    { label: '⤢ ซูมให้เห็นทั้งโมเดลนี้', fn: () => fitModel(f) },
    { label: f.visible === false ? '👁 แสดงโมเดลนี้' : '🚫 ซ่อนโมเดลนี้', fn: () => toggleVisible(f) },
    { label: 'ⓘ ข้อมูลไฟล์โมเดล', fn: () => modelInfo(f) },
    ...(canEdit() ? [
      '-',
      { label: '✎ เปลี่ยนชื่อโมเดล', fn: () => renameFloor(f) },
      { label: '⚙ หน่วย / แกนตั้ง / ตำแหน่ง', fn: () => modelSettings(f) },
      { label: '⟳ แทนที่ด้วยไฟล์รุ่นใหม่ (หมุดเดิมอยู่ครบ)', fn: () => replaceModel(f) },
      ...(S.floors.length > 1 ? [{ label: '⌖ จัดตำแหน่งให้ตรงกับโมเดลอื่น (จับคู่ 2 จุด)', fn: () => startAlign(f) }] : []),
      ...(i > 0 ? [{ label: '↑ ย้ายลำดับขึ้น', fn: () => moveFloor(f, -1) }] : []),
      ...(i < S.floors.length - 1 ? [{ label: '↓ ย้ายลำดับลง', fn: () => moveFloor(f, 1) }] : []),
      '-',
      { label: '🗑 ลบโมเดลนี้', danger: true, fn: () => deleteFloor(f) },
    ] : []),
  ]);
  box.appendChild(el);
}

function stepFloor(dir) {
  const i = S.floors.findIndex(f => f.id === S.floorId) + dir;
  if (i >= 0 && i < S.floors.length) selectFloor(S.floors[i].id, true);
}

function floorPicker(anchor) {
  $$('.dropdown').forEach(d => d.remove());
  const dd = h('<div class="dropdown fpicker"><div class="flist"></div><hr><div class="muted" style="font-size:12px;padding:2px 8px">กด 👁 เพื่อแสดง/ซ่อนโมเดลในฉาก</div></div>');
  const list = $('.flist', dd);
  const draw = () => {
    list.innerHTML = '';
    S.floors.forEach((f, i) => {
      const n = curItems().filter(d => d.floorId === f.id).length;
      const b = h(`<button class="${f.id === S.floorId ? 'on' : ''}"><span class="fi">${i + 1}</span><span class="fn">${esc(f.name)}</span><span class="cnt">${n}</span><span class="eye" title="แสดง/ซ่อน">${f.visible === false ? '🚫' : '👁'}</span></button>`);
      b.onclick = (e) => {
        if (e.target.closest('.eye')) { toggleVisible(f); draw(); return; }
        dd.remove(); if (f.id !== S.floorId) selectFloor(f.id, true);
      };
      list.appendChild(b);
    });
  };
  draw();
  document.body.appendChild(dd);
  const r = anchor.getBoundingClientRect();
  dd.style.left = Math.max(8, Math.min(window.innerWidth - dd.offsetWidth - 8, r.left)) + 'px';
  dd.style.top = (r.bottom + 4) + 'px';
  setTimeout(() => {
    const off = (e) => { if (!dd.contains(e.target)) { dd.remove(); document.removeEventListener('mousedown', off); } };
    document.addEventListener('mousedown', off);
  });
}

// visibility is a per-browser view setting (not saved to the shared data)
function toggleVisible(f) {
  const hidden = new Set(JSON.parse(localStorage.getItem('ir3_hidden') || '[]'));
  if (f.visible === false) { f.visible = true; hidden.delete(f.id); } else { f.visible = false; hidden.add(f.id); }
  try { localStorage.setItem('ir3_hidden', JSON.stringify([...hidden])); } catch { /* */ }
  const m = S.viewer?.models.get(f.id); if (m) S.viewer.updateModel(viewRec(f));
  renderTabs(); renderPins(); updateCutRange();
}
const viewRec = (f) => ({ ...f, unitScale: UNITS[f.unit || 'm']?.[1] || 1, visible: f.visible !== false });

function selectFloor(id, fit = false) {
  S.floorId = id;
  S.draft = null; S.viewer?.setDraft([]);
  if (S.selectedId && selected()?.floorId !== id) S.selectedId = null;
  renderTabs(); renderList(); renderPins(); renderRight();
  if (fit) { const f = curFloor(); if (f) fitModel(f); }
}
function fitModel(f) {
  const m = S.viewer?.models.get(f.id);
  if (!m) return;
  const box = new THREE.Box3().expandByObject(m.outer);
  S.viewer.setView('iso', box);
}

async function renameFloor(f) {
  const n = await promptBox('เปลี่ยนชื่อโมเดล', f.name, { label: 'ชื่อ' });
  if (!n) return;
  f.name = n; await saveModel(f); renderTabs();
}
async function saveModel(f) { const rec = { ...f }; delete rec.visible; await db.put('floors', rec); await touch(P()); }

async function moveFloor(f, dir) {
  const i = S.floors.indexOf(f), j = i + dir;
  if (j < 0 || j >= S.floors.length) return;
  [S.floors[i], S.floors[j]] = [S.floors[j], S.floors[i]];
  P().floorOrder = S.floors.map(x => x.id);
  await touch(P()); renderTabs();
}

async function deleteFloor(f) {
  const n = S.defects.filter(d => d.floorId === f.id).length, nt = S.tests.filter(d => d.floorId === f.id).length;
  if (!(await confirmBox(`ลบโมเดล “${f.name}” ${n ? `พร้อมจุดความเสียหาย ${n} จุด` : ''}${nt ? ` และจุดทดสอบ ${nt} จุด` : ''}? (ไฟล์บนระบบกลางจะถูกย้ายไปโฟลเดอร์สำรอง)`, { ok: 'ลบโมเดล', danger: true }))) return;
  for (const d of [...S.defects, ...S.tests].filter(d => d.floorId === f.id)) {
    for (const ph of d.photoIds || []) { forgetUrl(ph); await db.delBlob(ph); }
    await db.del('defects', d.id);
  }
  S.defects = S.defects.filter(d => d.floorId !== f.id);
  S.tests = S.tests.filter(d => d.floorId !== f.id);
  for (const id of f.blobIds || []) await db.delBlob(id);
  await db.del('floors', f.id);
  S.viewer?.removeModel(f.id); S.loaded.delete(f.id);
  S.floors = S.floors.filter(x => x.id !== f.id);
  P().floorOrder = S.floors.map(x => x.id);
  await touch(P());
  selectFloor(S.floors[0]?.id || null);
  updateCutRange(); updateEmpty();
}

// replace the model file (e.g. v1 → v2); the record id, alignment and all marks stay — marks keep their coordinates
async function replaceModel(f, file = null) {
  if (!canEdit()) return;
  if (!file) { const files = await pickFiles({ accept: ACCEPT, multiple: false }); file = files[0]; }
  if (!file) return;
  const fmt = detectFormat(file.name);
  if (!fmt || !FORMATS[fmt]) { toast(`ไม่รองรับไฟล์ “${file.name}” (ไฟล์ .rvt/.skp/.laz ต้องแปลงก่อน)`, 'error', 6000); return; }
  const n = [...S.defects, ...S.tests].filter(d => d.floorId === f.id).length;
  if (!(await confirmBox(`แทนที่ไฟล์ของ “${f.name}” ด้วย “${file.name}”? หมุด ${n} จุดบนโมเดลนี้จะอยู่ที่พิกัดเดิม (ไฟล์เดิมถูกย้ายไปโฟลเดอร์สำรอง)`, { ok: 'แทนที่ไฟล์' }))) return;
  setLoading(`กำลังอ่าน “${file.name}”…`);
  let buf, obj;
  try { buf = await file.arrayBuffer(); obj = await parse(fmt, buf, { maxPoints: maxPoints(), onProgress: (m) => setLoading(m) }); }
  catch (e) { setLoading(null); toast(`อ่านไฟล์ไม่ได้: ${e.message}`, 'error', 7000); return; }
  try {
    setLoading('กำลังบันทึกไฟล์โมเดล…');
    const st = await storeFile(buf, (m) => setLoading(m));
    const oldIds = f.blobIds || [];
    Object.assign(f, { format: fmt, fileName: file.name, bytes: file.size, blobIds: st.blobIds, gz: st.gz, stored: st.stored, replacedAt: Date.now(), replacedBy: await whoAmI() });
    await saveModel(f);
    for (const id of oldIds) await db.delBlob(id);
    S.viewer.addModel(viewRec(f), obj);
    S.loaded.set(f.id, f.blobIds.join(','));
    setLoading(null);
    updateCutRange(); renderPins();
    toast(`แทนที่ไฟล์แล้ว — หมุด ${n} จุดอยู่ครบ${sync.REMOTE ? ' (กำลังอัปโหลดขึ้นระบบกลาง)' : ''}`, 'ok', 5000);
  } catch (e) { setLoading(null); console.error(e); toast('แทนที่ไฟล์ไม่สำเร็จ: ' + e.message, 'error', 6000); }
}
window.__ir3.replaceModel = (file) => replaceModel(curFloor(), file);

function modelInfo(f) {
  const m = S.viewer?.models.get(f.id);
  let dims = '';
  if (m) { const b = new THREE.Box3().expandByObject(m.outer), s = b.getSize(new THREE.Vector3()); dims = `${s.x.toFixed(2)} × ${s.z.toFixed(2)} × ${s.y.toFixed(2)} ม. (ตะวันออก-ตะวันตก × เหนือ-ใต้ × สูง)`; }
  modal({
    title: 'ข้อมูลโมเดล', body: `<div class="kv">
      <div><span>ชื่อ</span><b>${esc(f.name)}</b></div>
      <div><span>ไฟล์ต้นฉบับ</span><b>${esc(f.fileName || '-')}</b></div>
      <div><span>รูปแบบ</span><b>${esc(FORMATS[f.format]?.label || f.format)}</b></div>
      <div><span>ขนาดไฟล์</span><b>${(f.bytes / 1e6).toFixed(2)} MB (เก็บจริง ${(f.stored / 1e6).toFixed(2)} MB หลังบีบอัด)</b></div>
      <div><span>หน่วยในไฟล์ / แกนตั้ง</span><b>${esc(UNITS[f.unit || 'm'][0])} / แกน ${f.upAxis === 'z' ? 'Z' : 'Y'} ชี้ขึ้น</b></div>
      ${dims ? `<div><span>ขนาดโดยรวม</span><b>${dims}</b></div>` : ''}
      ${f.points ? `<div><span>จำนวนจุด (point cloud)</span><b>${f.points.toLocaleString()} จุด${f.pointsShown && f.pointsShown < f.points ? ` (แสดง ${f.pointsShown.toLocaleString()})` : ''}</b></div>` : ''}
      <div><span>นำเข้าโดย</span><b>${esc(f.createdBy || '-')} • ${new Date(f.createdAt).toLocaleString('th-TH')}</b></div></div>`,
    actions: [{ label: 'ปิด', kind: 'primary' }],
  });
}

// ---------------------------------------------------------------- loading models into the viewer
const maxPoints = () => (S.lowPower ? 3e5 : /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 1e6 : 3e6);
function setLoading(msg) {
  let el = $('#cLoad');
  if (!msg) { el?.remove(); return; }
  if (!el) { el = h('<div class="canvas-load" id="cLoad"><div class="spin"></div><span></span></div>'); $('#canvas').appendChild(el); }
  $('span', el).textContent = msg;
}
async function loadModels(fit) {
  const hidden = new Set(JSON.parse(localStorage.getItem('ir3_hidden') || '[]'));
  S.floors.forEach(f => { f.visible = !hidden.has(f.id); });
  updateEmpty();
  S.loading = true;
  const ids = new Set(S.floors.map(f => f.id));
  for (const id of [...S.loaded.keys()]) if (!ids.has(id)) { S.viewer.removeModel(id); S.loaded.delete(id); }
  let any = false;
  for (const f of S.floors) {
    const sig = (f.blobIds || []).join(',');
    if (S.loaded.get(f.id) === sig) { S.viewer.updateModel(viewRec(f)); continue; }
    try {
      setLoading(`กำลังโหลด “${f.name}”…`);
      const buf = await fileOf(f, (m) => setLoading(`“${f.name}”: ${m}`));
      setLoading(`กำลังเปิดโมเดล “${f.name}”…`);
      const obj = await parse(f.format, buf, { maxPoints: maxPoints(), onProgress: (m) => setLoading(m) });
      if (!S.viewer) return;
      S.viewer.addModel(viewRec(f), obj);
      S.loaded.set(f.id, sig); any = true;
    } catch (e) {
      console.error(e); toast(`เปิดโมเดล “${f.name}” ไม่ได้: ${e.message}`, 'error', 6000);
    }
  }
  setLoading(null);
  S.loading = false;
  updateCutRange();
  refreshAll();
  if ((fit || any) && !S.fitted && S.floors.length) {
    S.fitted = true;
    const v = P().homeView;
    if (v) S.viewer.setCam(v, false); else S.viewer.setView('iso');
  }
}

// ---------------------------------------------------------------- import
async function importModels() {
  if (!canEdit()) return;
  const files = await pickFiles({ accept: ACCEPT, multiple: true });
  for (const file of files) await importOne(file);
}
async function importOne(file, preset = {}) {
  const fmt = detectFormat(file.name);
  if (fmt === 'rvt') { modal({ title: 'ไฟล์ Revit (.rvt)', body: '<p>เบราว์เซอร์เปิดไฟล์ .rvt โดยตรงไม่ได้ กรุณาส่งออกจาก Revit ก่อน:</p><ul><li><b>IFC</b> (แนะนำ) — File → Export → IFC ได้ข้อมูลชิ้นส่วนมาด้วย</li><li>หรือ <b>FBX</b> — File → Export → FBX</li></ul>', actions: [{ label: 'ตกลง', kind: 'primary' }] }); return; }
  if (fmt === 'skp') { modal({ title: 'ไฟล์ SketchUp (.skp)', body: '<p>เบราว์เซอร์เปิดไฟล์ .skp โดยตรงไม่ได้ กรุณาส่งออกจาก SketchUp ก่อน: File → Export → 3D Model → เลือก <b>COLLADA (.dae)</b> หรือ <b>glTF/GLB</b> (ถ้ามี) หรือ <b>OBJ</b></p>', actions: [{ label: 'ตกลง', kind: 'primary' }] }); return; }
  if (fmt === 'laz') { toast('ไฟล์ LAZ (บีบอัด) ยังเปิดไม่ได้ในรุ่นนี้ — กรุณาแปลงเป็น LAS ก่อน (เช่น ใช้ CloudCompare หรือ LAStools)', 'error', 7000); return; }
  if (!fmt) { toast(`ไม่รองรับไฟล์ “${file.name}”`, 'error', 5000); return; }
  const mb = file.size / 1e6;
  if (mb > MAX_MB) { toast(`ไฟล์ใหญ่เกิน ${MAX_MB} MB (${mb.toFixed(0)} MB) — กรุณาลดรายละเอียดโมเดลก่อน`, 'error', 7000); return; }
  if (mb > WARN_MB && !(await confirmBox(`ไฟล์ขนาด ${mb.toFixed(0)} MB ค่อนข้างใหญ่ อัปโหลดขึ้นระบบกลางจะใช้เวลานาน และเปิดบนมือถือจะช้า ต้องการนำเข้าต่อหรือไม่?`, { ok: 'นำเข้าต่อ' }))) return;
  setLoading(`กำลังอ่าน “${file.name}”…`);
  let buf, obj;
  try {
    buf = await file.arrayBuffer();
    obj = await parse(fmt, buf, { maxPoints: maxPoints(), onProgress: (m) => setLoading(m) });
  } catch (e) { setLoading(null); console.error(e); toast(`อ่านไฟล์ไม่ได้: ${e.message}`, 'error', 7000); return; }
  setLoading(null);
  const cloud = []; obj.traverse(o => { if (o.isPoints) cloud.push(o); });
  const shift = cloud[0]?.geometry.userData.shift || null;
  const rec0 = {
    name: preset.name || file.name.replace(/\.(c3d\.json|[^.]+)$/i, ''), format: fmt, fileName: file.name, bytes: file.size,
    unit: preset.unit || FORMATS[fmt].unit, upAxis: preset.upAxis || FORMATS[fmt].up,
  };
  const ok = preset.auto ? rec0 : await importSettingsDialog(rec0, obj);
  if (!ok) return;
  setLoading('กำลังบันทึกไฟล์โมเดล…');
  try {
    const st = await storeFile(buf, (m) => setLoading(m));
    const sc = UNITS[ok.unit][1];
    const f = {
      id: uid(), projectId: P().id, kind: 'model', name: ok.name, format: fmt, fileName: file.name, bytes: file.size,
      blobIds: st.blobIds, gz: st.gz, stored: st.stored, unit: ok.unit, upAxis: ok.upAxis,
      shift: shift ? (ok.upAxis === 'z' ? shift.map(v => v * sc) : [shift[0] * sc, -shift[2] * sc, shift[1] * sc]) : null,
      tf: { x: 0, y: 0, z: 0, rot: 0, s: 1 },
      points: cloud.length ? cloud.reduce((n, c) => n + (c.geometry.userData.total || c.geometry.attributes.position.count), 0) : undefined,
      pointsShown: cloud.length ? cloud.reduce((n, c) => n + c.geometry.attributes.position.count, 0) : undefined,
      createdAt: Date.now(), createdBy: await whoAmI(),
    };
    if (!f.shift) delete f.shift;
    await db.put('floors', f);
    S.floors.push(f);
    P().floorOrder = S.floors.map(x => x.id);
    await touch(P());
    f.visible = true;
    S.viewer.addModel(viewRec(f), obj);
    S.loaded.set(f.id, f.blobIds.join(','));
    S.floorId = f.id;
    setLoading(null);
    updateEmpty(); updateCutRange(); refreshAll(); fitModel(f);
    toast(`นำเข้า “${f.name}” แล้ว${sync.REMOTE ? ' — กำลังอัปโหลดขึ้นระบบกลาง (ดูสถานะมุมขวาบน)' : ''}`, 'ok', 4500);
    if (S.floors.length > 1) toast('ถ้าโมเดลนี้ไม่ซ้อนตรงกับโมเดลเดิม ใช้เมนู “⋮ จัดการโมเดล → จัดตำแหน่ง”', 'info', 6000);
    return f;
  } catch (e) { setLoading(null); console.error(e); toast('บันทึกโมเดลไม่สำเร็จ: ' + e.message, 'error', 6000); }
}

function dimsText(obj, unit, up) {
  const b = new THREE.Box3().setFromObject(obj);
  const s = b.getSize(new THREE.Vector3()).multiplyScalar(UNITS[unit][1]);
  const [w, d, hh] = up === 'z' ? [s.x, s.y, s.z] : [s.x, s.z, s.y];
  return `${w.toFixed(2)} × ${d.toFixed(2)} × สูง ${hh.toFixed(2)} ม.`;
}
function importSettingsDialog(rec, obj) {
  const body = h(`<div>
    <label class="fld"><span>ชื่อโมเดล *</span><input type="text" name="name" value="${esc(rec.name)}"></label>
    <div class="row">
      <label class="fld"><span>หน่วยความยาวในไฟล์</span><select name="unit" class="inp">${Object.entries(UNITS).map(([k, [l]]) => `<option value="${k}" ${k === rec.unit ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="fld"><span>แกนที่ชี้ขึ้นด้านบน</span><select name="up" class="inp"><option value="y" ${rec.upAxis === 'y' ? 'selected' : ''}>แกน Y (glTF, IFC, OBJ, FBX ทั่วไป)</option><option value="z" ${rec.upAxis === 'z' ? 'selected' : ''}>แกน Z (สำรวจ, point cloud, STL)</option></select></label>
    </div>
    <div class="area-line" id="dims"></div>
    <p class="hint" style="margin:8px 0 0">ตรวจสอบขนาดโดยรวมว่าสมเหตุสมผลหรือไม่ (เช่น อาคารกว้าง 20 ม. ไม่ใช่ 20,000 ม.) ถ้าไม่ใช่ ให้เปลี่ยนหน่วย • ถ้าโมเดลนอนตะแคง ให้เปลี่ยนแกนที่ชี้ขึ้น • แก้ภายหลังได้ที่ “⋮ จัดการโมเดล”</p>
  </div>`);
  const upd = () => { $('#dims', body).innerHTML = `ขนาดโดยรวม ≈ <b>${dimsText(obj, $('[name=unit]', body).value, $('[name=up]', body).value)}</b>`; };
  $('[name=unit]', body).onchange = upd; $('[name=up]', body).onchange = upd; upd();
  const m = modal({
    title: `นำเข้าโมเดล — ${FORMATS[rec.format].label}`, body,
    actions: [{ label: 'ยกเลิก', value: null }, { label: 'นำเข้า', kind: 'primary', onClick: (b) => {
      const name = $('[name=name]', b).value.trim();
      if (!name) { toast('กรุณาใส่ชื่อโมเดล', 'error'); return false; }
      return { name, unit: $('[name=unit]', b).value, upAxis: $('[name=up]', b).value };
    } }],
  });
  return m.done;
}

function modelSettings(f) {
  const tf = f.tf || { x: 0, y: 0, z: 0, rot: 0, s: 1 };
  const body = h(`<div>
    <div class="row">
      <label class="fld"><span>หน่วยความยาวในไฟล์</span><select name="unit" class="inp">${Object.entries(UNITS).map(([k, [l]]) => `<option value="${k}" ${k === (f.unit || 'm') ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="fld"><span>แกนที่ชี้ขึ้นด้านบน</span><select name="up" class="inp"><option value="y" ${f.upAxis !== 'z' ? 'selected' : ''}>แกน Y</option><option value="z" ${f.upAxis === 'z' ? 'selected' : ''}>แกน Z</option></select></label>
    </div>
    <div class="sec-title">ตำแหน่งในฉาก (ใช้ซ้อนหลายโมเดลให้ตรงกัน)</div>
    <div class="row3">
      <label class="fld"><span>เลื่อนทางตะวันออก (ม.)</span><input type="text" inputmode="decimal" data-kp="1" name="x" value="${+(tf.x || 0).toFixed(3)}"></label>
      <label class="fld"><span>เลื่อนทางเหนือ (ม.)</span><input type="text" inputmode="decimal" data-kp="1" name="n" value="${+(-(tf.z || 0)).toFixed(3)}"></label>
      <label class="fld"><span>เลื่อนขึ้น (ม.)</span><input type="text" inputmode="decimal" data-kp="1" name="y" value="${+(tf.y || 0).toFixed(3)}"></label>
    </div>
    <div class="row">
      <label class="fld"><span>หมุนรอบแกนตั้ง (องศา)</span><input type="text" inputmode="decimal" data-kp="1" name="rot" value="${+(tf.rot || 0).toFixed(3)}"></label>
      <label class="fld"><span>ตัวคูณขนาด</span><input type="text" inputmode="decimal" data-kp="1" name="s" value="${+(tf.s || 1).toFixed(5)}"></label>
    </div>
    <p class="hint">หมุดที่ปักบนโมเดลนี้จะเลื่อนตามโมเดลไปด้วย</p></div>`);
  modal({
    title: `ตั้งค่าโมเดล — ${f.name}`, body, wide: true,
    actions: [{ label: 'ยกเลิก', value: null }, { label: 'บันทึก', kind: 'primary', onClick: async (b) => {
      const num = (n, d) => { const v = parseFloat(String($(`[name=${n}]`, b).value).replace(/,/g, '')); return isFinite(v) ? v : d; };
      f.unit = $('[name=unit]', b).value; f.upAxis = $('[name=up]', b).value;
      f.tf = { x: num('x', 0), y: num('y', 0), z: -num('n', 0), rot: num('rot', 0), s: num('s', 1) || 1 };
      await saveModel(f);
      S.viewer.updateModel(viewRec(f));
      for (const d of [...S.defects].filter(x => x.floorId === f.id)) { if (autoSize(d)) await db.put('defects', d); }
      updateCutRange(); renderPins(); renderRight(true);
      return true;
    } }],
  });
}

// 2-point alignment: click A, B on this model then the same two places on the reference model
function startAlign(f) {
  const refs = S.floors.filter(x => x.id !== f.id && x.visible !== false);
  if (!refs.length) { toast('ต้องมีโมเดลอื่นที่แสดงอยู่เพื่อใช้อ้างอิง', 'error'); return; }
  setTool('select');
  S.align = { f, step: 0, pts: [] };
  const steps = [`1/4 คลิกจุด A บน “${f.name}”`, '2/4 คลิกจุด A ตำแหน่งเดียวกันบนโมเดลอ้างอิง', `3/4 คลิกจุด B บน “${f.name}”`, '4/4 คลิกจุด B ตำแหน่งเดียวกันบนโมเดลอ้างอิง'];
  const bar = h(`<div class="align-bar" id="alignBar"><b>จัดตำแหน่งโมเดล</b><span id="alStep"></span><label class="ck"><input type="checkbox" id="alScale"><span>ปรับขนาดด้วย</span></label><button class="btn sm" id="alCancel">ยกเลิก</button></div>`);
  $('#canvas').appendChild(bar);
  const draw = () => { $('#alStep', bar).textContent = steps[S.align.step] + ' (เลือกจุดที่เห็นชัด เช่น มุมเสา มุมอาคาร)'; S.viewer.setDraft(S.align.pts.map(p => p.point), { color: '#0f766e' }); };
  $('#alCancel', bar).onclick = () => endAlign();
  S.align.draw = draw; S.align.bar = bar;
  draw();
}
function endAlign() { S.align?.bar?.remove(); S.align = null; S.viewer?.setDraft([]); }
async function alignClick(hit) {
  const A = S.align, f = A.f;
  const own = A.step % 2 === 0;
  if (own && hit.modelId !== f.id) { toast(`ต้องคลิกบน “${f.name}”`, 'error'); return; }
  if (!own && hit.modelId === f.id) { toast('ต้องคลิกบนโมเดลอ้างอิง (โมเดลอื่น)', 'error'); return; }
  A.pts.push(hit); A.step++;
  if (A.step < 4) { A.draw(); return; }
  const [a, a2, b, b2] = A.pts.map(x => x.point);
  const v1 = new THREE.Vector2(b.x - a.x, b.z - a.z), v2 = new THREE.Vector2(b2.x - a2.x, b2.z - a2.z);
  if (v1.length() < 0.05) { toast('จุด A และ B ใกล้กันเกินไป ลองใหม่', 'error'); endAlign(); return; }
  const theta = Math.atan2(-v2.y, v2.x) - Math.atan2(-v1.y, v1.x); // rotation about +Y
  const k = $('#alScale')?.checked ? new THREE.Vector3().subVectors(b2, a2).length() / new THREE.Vector3().subVectors(b, a).length() : 1;
  const tf = f.tf || { x: 0, y: 0, z: 0, rot: 0, s: 1 };
  const p = new THREE.Vector3(tf.x, tf.y, tf.z).sub(a).multiplyScalar(k).applyAxisAngle(new THREE.Vector3(0, 1, 0), theta).add(a2);
  f.tf = { x: +p.x.toFixed(4), y: +p.y.toFixed(4), z: +p.z.toFixed(4), rot: +((tf.rot || 0) + theta * 180 / Math.PI).toFixed(4), s: +((tf.s || 1) * k).toFixed(6) };
  endAlign();
  await saveModel(f);
  S.viewer.updateModel(viewRec(f));
  updateCutRange(); renderPins();
  toast(`จัดตำแหน่งแล้ว — หมุน ${(theta * 180 / Math.PI).toFixed(2)}°${k !== 1 ? `, ปรับขนาด ×${k.toFixed(4)}` : ''} (แก้ตัวเลขได้ที่ “หน่วย / แกนตั้ง / ตำแหน่ง”)`, 'ok', 6000);
}
const listScope = () => (localStorage.getItem('ir3_list_scope') === 'all' ? 'all' : 'floor');
const listSort = () => localStorage.getItem(isTest() ? 'ir3_list_sort_t' : 'ir3_list_sort') || 'no';
const scopeItems = () => (listScope() === 'all' ? curItems().filter(d => S.floors.some(f => f.id === d.floorId)) : floorDefects());
const floorName = (id) => S.floors.find(f => f.id === id)?.name || '';
// work category of a defect for grouping: structural form → งานโครงสร้าง, general form → its หมวดงาน
function workCat(d) {
  if ((d.type || 'structural') === 'structural') return 'งานโครงสร้าง';
  const f = fieldByRole(tplOf(d), 'element');
  return (f && d.data?.[f.key]) || 'ไม่ระบุหมวดงาน';
}
// split a list into [{label, items}] following the chosen grouping (one unlabeled group when not grouping)
function groupList(list, keyOf, labelOf, orderOf = () => 0) {
  const m = new Map();
  for (const d of list) { const k = keyOf(d); if (!m.has(k)) m.set(k, { label: labelOf(d, k), items: [], ord: orderOf(d, k) }); m.get(k).items.push(d); }
  return [...m.values()].sort((a, b) => a.ord - b.ord || naturalCmp(a.items[0].no ?? a.items[0].code, b.items[0].no ?? b.items[0].code));
}
async function openItem(d) {
  if (d.floorId !== S.floorId) await selectFloor(d.floorId);
  select(d.id); centerOn(d);
}
function groupHead(box, g) {
  box.appendChild(h(`<div class="lgroup"><span>${esc(g.label)}</span><span class="muted">${g.items.length}</span></div>`));
}

function renderList() {
  if (isTest()) return renderTestList();
  const box = $('#dlist');
  const all = scopeItems();
  const wide = listScope() === 'all';
  $('#lcount').textContent = `${all.length} จุด${wide ? ` • ${new Set(all.map(d => d.floorId)).size} โมเดล` : ''}`;
  const q = S.filter.trim().toLowerCase();
  const list = all.filter(d => !q || `${d.no} ${defectTitle(P(), d)} ${wide ? floorName(d.floorId) : ''}`.toLowerCase().includes(q))
    .sort((a, b) => naturalCmp(a.no, b.no));
  box.innerHTML = '';
  const mode = listSort();
  const catOrder = (d, k) => (k === 'งานโครงสร้าง' ? 0 : /ระบบ|ไฟฟ้า|สุขาภิบาล|ประปา|ปรับอากาศ|อัคคีภัย|ลิฟต์/.test(k) ? 1 : k === 'ไม่ระบุหมวดงาน' ? 3 : 2);
  const groups = mode === 'cat' ? groupList(list, workCat, (d, k) => k, catOrder)
    : mode === 'title' ? groupList(list, (d) => groupKey(P(), d), (d) => defectTitle(P(), d))
      : [{ label: '', items: list }];
  for (const g of groups) {
    if (g.label) groupHead(box, g);
  for (const d of g.items) {
    const tpl = tplOf(d);
    const col = defectColor(P(), d);
    const elf = fieldByRole(tpl, 'element'), sf = fieldByRole(tpl, 'severity');
    const meta = [wide ? floorName(d.floorId) : '', elf && d.data?.[elf.key], sf && d.data?.[sf.key], d.photoIds?.length ? `📷 ${d.photoIds.length}` : ''].filter(Boolean).join(' • ');
    const it = h(`<div class="ditem ${d.id === S.selectedId ? 'on' : ''}">
      <span class="badge ${d.shape !== 'point' ? 'area' : ''}" style="background:${col};color:${textOn(col)}">${esc(d.no)}</span>
      <div class="txt"><div class="t1">${esc(defectTitle(P(), d))}</div><div class="t2">${esc(meta || TYPE_LABELS[d.type])}</div></div></div>`);
    it.onclick = () => openItem(d);
    box.appendChild(it);
  }
  }
  if (!all.length) box.appendChild(h(`<div class="muted" style="font-size:13px;padding:10px">${S.floors.length ? (wide ? 'ยังไม่มีจุดในโครงการนี้' : 'ยังไม่มีจุดในโมเดลนี้ เลือกเครื่องมือ “ปักจุด” “พื้นที่” หรือ “เส้น” ด้านล่าง') : ''}</div>`));
  const on = $('.ditem.on', box);
  if (on) on.scrollIntoView({ block: 'nearest' });
}

function renderTestList() {
  const box = $('#dlist');
  const all = scopeItems();
  const wide = listScope() === 'all';
  $('#lcount').textContent = `${all.length} จุด${wide ? ` • ${new Set(all.map(d => d.floorId)).size} โมเดล` : ''}`;
  const q = S.filter.trim().toLowerCase();
  const list = all.filter(d => !q || `${stationLabel(d)} ${Object.keys(d.tests || {}).map(id => typeDef(P(), id)?.short).join(' ')} ${d.element || ''} ${d.place || ''} ${wide ? floorName(d.floorId) : ''}`.toLowerCase().includes(q))
    .sort((a, b) => naturalCmp(a.code, b.code));
  box.innerHTML = '';
  let groups = [{ label: '', items: list }];
  if (listSort() === 'test') {
    // a station with several tests is listed under each of its tests
    const types = allTypes(P(), { includeHidden: true });
    groups = types.map(t => ({ label: t.short, items: list.filter(d => d.tests?.[t.id]).sort((a, b) => naturalCmp(codeOf(a, t.id), codeOf(b, t.id))) })).filter(g => g.items.length);
    const none = list.filter(d => !Object.keys(d.tests || {}).length);
    if (none.length) groups.push({ label: 'ยังไม่เลือกการทดสอบ', items: none });
  }
  for (const g of groups) {
    if (g.label) groupHead(box, g);
  for (const d of g.items) {
    const lv = stationLevel(P(), d);
    const meta = [wide ? floorName(d.floorId) : '', d.element, d.place, d.role === 'baseline' ? 'จุดอ้างอิง' : d.role === 'targeted' ? 'จุดเจาะจง' : ''].filter(Boolean).join(' • ');
    const it = h(`<div class="ditem ${d.id === S.selectedId ? 'on' : ''}">
      <span class="badge tbadge" style="background:${levelColor(lv)};color:${lv === 'none' ? 'var(--ink)' : '#fff'}">◆</span>
      <div class="txt"><div class="t1">${esc(stationLabel(d))}${meta ? ` <span class="t2" style="font-weight:400">${esc(meta)}</span>` : ''}</div><div class="tchips">${stationChips(P(), d)}</div></div></div>`);
    it.onclick = () => openItem(d);
    box.appendChild(it);
  }
  }
  if (!all.length) box.appendChild(h(`<div class="muted" style="font-size:13px;padding:10px">${S.floors.length ? wide ? 'ยังไม่มีจุดทดสอบในโครงการนี้' : 'ยังไม่มีจุดทดสอบในโมเดลนี้ เลือกเครื่องมือ “ปักจุดทดสอบ” ด้านล่าง' : ''}</div>`));
  const on = $('.ditem.on', box);
  if (on) on.scrollIntoView({ block: 'nearest' });
}

// ===================================================================== tools

// ===================================================================== tools
function renderTools() {
  const bar = $('#tools');
  const tool = (id, label, key) => `<button class="tool ${S.tool === id ? 'on' : ''}" data-tool="${id}" title="${esc(TOOL_HINT[id])}">${ICON[id]}<span>${label}</span><kbd>${key}</kbd></button>`;
  const views = `
    <span class="seg vseg" id="vSeg"><button data-view="iso" title="มุมมอง 3 มิติ (1)">3D</button><button data-view="top" title="มองจากด้านบน (2)">บน</button><button data-view="front" title="มองจากทิศใต้ (3)">หน้า</button><button data-view="side" title="มองจากทิศตะวันออก (4)">ข้าง</button></span>
    <button class="btn sm ghost" id="zFit" title="ให้เห็นทุกโมเดล (F)">พอดีจอ</button>
    <button class="tool ${S.cut != null ? 'on' : ''}" id="tCut" title="ตัดโมเดลตามระดับความสูง เพื่อดูด้านใน / ทีละชั้น">${ICON.cut}<span>ตัดระดับ</span><kbd>X</kbd></button>
    <span class="cutbox" id="cutBox" style="${S.cut != null ? '' : 'display:none'}"><input type="range" id="cutR" step="0.05"><b id="cutV"></b></span>
    <button class="tool" id="tViews" title="มุมมองที่บันทึกไว้">${ICON.cam}<span>มุมมอง ▾</span></button>
    <button class="tool ${S.lowPower ? 'on' : ''}" id="tEco" title="ลดความละเอียดการแสดงผล ให้ลื่นขึ้นบนมือถือ/เครื่องที่สเปกไม่สูง">${ICON.eco}<span>โหมดประหยัด</span></button>`;
  const labels = `<button class="tool ${S.showLabels ? 'on' : ''}" id="tLabels" title="แสดง/ซ่อนเลขบนหมุด">${ICON.label}<span>${isTest() ? 'แสดงรหัส' : 'แสดงเลข'}</span><kbd>L</kbd></button>`;
  if (!canEdit()) {
    bar.innerHTML = `${tool('select', 'หมุน/ดู', 'V')}${labels}<span class="tsep"></span>${views}
      <span class="hint" style="margin-left:10px">โหมดดูอย่างเดียว — กด “🔒 เข้าสู่ระบบ” ด้านบนเพื่อแก้ไข</span>`;
  } else {
    const common = `
      <button class="tool ${S.confirm ? 'on' : ''}" id="tConfirm" title="ให้กดยืนยันก่อนปักทุกครั้ง (กันกดผิด)">${ICON.check}<span>ยืนยันก่อนปัก</span><kbd>K</kbd></button>
      <button class="tool ${S.showOther ? 'on' : ''}" id="tOther" title="แสดงจุดของอีกชั้นข้อมูลแบบจาง ๆ">${ICON.layers}<span>${isTest() ? 'แสดงความเสียหาย' : 'แสดงจุดทดสอบ'}</span><kbd>O</kbd></button>`;
    if (isTest()) {
      const set = (settingsOf(P()).lastSet || []).map(id => typeDef(P(), id)?.short).filter(Boolean);
      bar.innerHTML = `${tool('select', 'เลือก/หมุน', 'V')}<span class="tsep"></span>${tool('point', 'ปักจุดทดสอบ', 'P')}
        <button class="tool tset-btn" id="tSet" title="เลือกชนิดการทดสอบของจุดที่จะปัก">${ICON.flask}<span class="tset-lbl">${esc(set.join(' + ') || 'เลือกชนิด')} ▾</span><kbd>T</kbd></button>
        <span class="tsep"></span>${common}${labels}<span class="tsep"></span>${views}`;
      $('#tSet').onclick = (e) => pickTypeSet(e.currentTarget, P(), () => { if (S.tool !== 'point') setTool('point'); else { renderTools(); updateHint(); } touch(P()); });
    } else {
      bar.innerHTML = `${tool('select', 'เลือก/หมุน', 'V')}<span class="tsep"></span>${tool('point', 'ปักจุด', 'P')}${tool('area', 'พื้นที่', 'A')}${tool('line', 'เส้น', 'R')}
        <span class="tsep"></span>${common}
        <button class="tool ${S.copyPrev ? 'on' : ''}" id="tCopy" title="เมื่อเปิด จุดใหม่จะคัดลอกรายละเอียด (ไม่รวมรูป) จากจุดล่าสุด">${ICON.copy}<span>ใช้รายละเอียดเดิม</span><kbd>C</kbd></button>
        ${labels}<span class="tsep"></span>${views}`;
    }
    $$('[data-tool]', bar).forEach(b => b.onclick = () => setTool(b.dataset.tool));
    if ($('#tCopy')) $('#tCopy').onclick = () => { S.copyPrev = !S.copyPrev; renderTools(); };
    $('#tConfirm').onclick = toggleConfirm;
    $('#tOther').onclick = toggleOther;
  }
  if (!canEdit()) $('[data-tool]', bar).onclick = () => setTool('select');
  $('#tLabels').onclick = () => { S.showLabels = !S.showLabels; renderTools(); renderPins(); };
  $$('[data-view]', bar).forEach(b => b.onclick = () => S.viewer?.setView(b.dataset.view));
  $('#zFit').onclick = () => S.viewer?.setView('iso');
  $('#tCut').onclick = toggleCut;
  $('#tEco').onclick = toggleEco;
  $('#tViews').onclick = (e) => viewsMenu(e.currentTarget);
  const r = $('#cutR');
  r.oninput = () => { S.cut = +r.value; S.viewer?.setCut(S.cut); $('#cutV').textContent = 'EL ' + elOf(S.cut).toFixed(2); renderPins(); };
  updateCutRange();
}

// EL shown for a world height: uses the current model's vertical shift and alignment
function elOf(y) {
  const f = curFloor();
  return y - (f?.tf?.y || 0) + (f?.shift?.[2] || 0);
}
function updateCutRange() {
  const r = $('#cutR');
  if (!r || !S.viewer) return;
  const b = S.viewer.bounds();
  if (b.isEmpty()) return;
  r.min = b.min.y.toFixed(2); r.max = (b.max.y + 0.05).toFixed(2);
  if (S.cut == null) r.value = r.max; else r.value = Math.min(Math.max(S.cut, b.min.y), b.max.y + 0.05);
  if (S.cut != null) $('#cutV').textContent = 'EL ' + elOf(+r.value).toFixed(2);
}
function toggleCut() {
  if (S.cut == null) {
    const b = S.viewer?.bounds(); if (!b || b.isEmpty()) return;
    S.cut = b.min.y + (b.max.y - b.min.y) * 0.6;
  } else S.cut = null;
  S.viewer?.setCut(S.cut);
  renderTools(); renderPins();
}
function toggleEco() {
  S.lowPower = !S.lowPower;
  try { localStorage.setItem('ir3_eco', S.lowPower ? '1' : '0'); } catch { /* */ }
  S.viewer?.setLowPower(S.lowPower);
  renderTools();
  toast(S.lowPower ? 'เปิดโหมดประหยัด — ความละเอียดลดลง (point cloud ลดจำนวนจุดเมื่อเปิดโครงการครั้งถัดไป)' : 'ปิดโหมดประหยัด', 'info', 4000);
}
function viewsMenu(anchor) {
  const views = P().views || [];
  dropdown(anchor, [
    ...views.map(v => ({ label: `📷 ${v.name}`, fn: () => S.viewer.setCam(v.cam) })),
    ...(views.length ? ['-'] : []),
    ...(P().homeView ? [{ label: '🏠 มุมมองเริ่มต้นของโครงการ', fn: () => S.viewer.setCam(P().homeView) }] : []),
    ...(canEdit() ? [
      { label: '＋ บันทึกมุมมองนี้…', fn: async () => {
        const n = await promptBox('บันทึกมุมมอง', `มุมมอง ${views.length + 1}`, { label: 'ชื่อมุมมอง เช่น ด้านทิศใต้ ชั้น 2' });
        if (!n) return;
        P().views = [...views, { id: uid(), name: n, cam: S.viewer.getCam() }]; await touch(P()); toast('บันทึกมุมมองแล้ว', 'ok');
      } },
      { label: '🏠 ตั้งมุมนี้เป็นมุมมองเริ่มต้น', fn: async () => { P().homeView = S.viewer.getCam(); await touch(P()); toast('ตั้งเป็นมุมมองเริ่มต้นแล้ว — ทุกคนที่เปิดโครงการจะเห็นมุมนี้ก่อน', 'ok', 4000); } },
      ...(views.length ? [{ label: '🗑 ลบมุมมองที่บันทึก…', fn: () => dropdown(anchor, views.map(v => ({ label: `ลบ “${v.name}”`, danger: true, fn: async () => { P().views = views.filter(x => x.id !== v.id); await touch(P()); } }))) }] : []),
    ] : []),
    ...(!views.length && !canEdit() && !P().homeView ? [{ label: 'ยังไม่มีมุมมองที่บันทึกไว้', fn: () => {} }] : []),
  ]);
}

function toggleConfirm() { S.confirm = !S.confirm; try { localStorage.setItem('ir3_confirm', S.confirm ? '1' : '0'); } catch { /* */ } renderTools(); toast(S.confirm ? 'เปิด: ต้องกดยืนยันก่อนปักทุกครั้ง' : 'ปิด: ปักทันทีเมื่อคลิก'); }
function toggleOther() { S.showOther = !S.showOther; try { localStorage.setItem('ir3_show_other', S.showOther ? '1' : '0'); } catch { /* */ } renderTools(); renderPins(); }

function setTool(t) {
  if (!canEdit()) t = 'select';
  if (isTest() && t !== 'select') t = 'point';
  cancelPending();
  if (S.align) endAlign();
  S.tool = t;
  S.draft = null; S.viewer?.setDraft([]);
  renderTools();
  $('#canvas').className = 'ws-canvas tool-' + t;
  renderPins();
  updateHint();
}

function updateHint() {
  const hint = $('#cHint');
  if (!hint) return;
  if (!S.floors.length || S.tool === 'select') { hint.style.display = 'none'; return; }
  let t = TOOL_HINT[S.tool];
  if (isTest() && S.tool === 'point') {
    const ids = settingsOf(P()).lastSet || [];
    const nx = []; ids.forEach(id => nx.push(nextCode(P(), S.tests, typePrefix(P(), id), nx)));
    t = `คลิกบนผิวโมเดลเพื่อปักจุดทดสอบ (${ids.map(id => typeDef(P(), id)?.short).filter(Boolean).join(' + ')})  •  รหัสถัดไป: ${nx.join(' / ')}`;
  } else t += `  •  เลขถัดไป: ${suggestNo(P(), S.defects)}`;
  if (S.confirm) t += '  •  ต้องกดยืนยันก่อนปัก';
  hint.innerHTML = esc(t) + (S.draft?.pts?.length >= (S.tool === 'line' ? 2 : 3) ? ' <button class="btn sm primary" id="hintDone">✓ จบ</button>' : '');
  hint.style.display = '';
  if ($('#hintDone')) $('#hintDone').onclick = () => finishDraft();
}

// ===================================================================== viewer
function setupCanvas() {
  const c = $('#canvas');
  c.className = 'ws-canvas tool-' + S.tool;
  c.innerHTML = `<div class="v3d-host" id="v3d"></div>
    <div class="canvas-hint" id="cHint" style="display:none"></div>
    <div class="pick-info" id="pickInfo" style="display:none"></div>
    <div class="canvas-empty" id="cEmpty" style="display:none"><div class="box"><h3>เริ่มจากนำเข้าโมเดล 3 มิติ</h3>
      <p class="muted">รองรับ GLB/glTF, IFC (จาก Revit), FBX, DAE/OBJ (จาก SketchUp), STL, PLY, LAS, XYZ/PTS (point cloud) และโมเดลโครงสร้างจาก Claude (.c3d.json)<br>โครงการหนึ่งมีได้หลายโมเดล เช่น โมเดลโครงสร้างซ้อนกับ point cloud</p>
      <button class="btn primary edit-only" id="emptyImport">＋ นำเข้าโมเดล</button></div></div>`;
  $('#emptyImport').onclick = importModels;
  S.viewer = new Viewer($('#v3d'), {
    lowPower: S.lowPower,
    onClick: onCanvasClick,
    onDblClick: onCanvasDbl,
    onHover: onCanvasHover,
    onPinClick: (id) => { if (S.tool === 'select' || !canEdit()) select(id === S.selectedId ? null : id); else select(id); },
    canDrag: (id, vi) => canEdit() && S.tool === 'select' && !!curItems().find(d => d.id === id) && (vi != null || curItems().find(d => d.id === id).shape === 'point'),
    onDrag: onPinDrag,
    onFrame: () => { if (S.pending) positionConfirm(); },
  });
  updateEmpty();
}
function updateEmpty() { const e = $('#cEmpty'); if (e) e.style.display = S.floors.length ? 'none' : ''; }

const itemLabel = (d) => (d.layer === 'test' ? stationLabel(d) : d.no);
function viewItem(d, faded = false) {
  const test = d.layer === 'test';
  const col = test ? levelColor(stationLevel(P(), d)) : defectColor(P(), d);
  return {
    id: d.id, floorId: d.floorId, shape: test ? 'point' : d.shape, pts: d.pts, kind: test ? 'test' : 'defect',
    label: itemLabel(d), color: col, textColor: test ? '#16202c' : textOn(col), sel: !faded && d.id === S.selectedId,
    noLabel: !S.showLabels, editVerts: canEdit() && S.tool === 'select', faded,
  };
}
function renderPins() {
  if (!S?.viewer || S.mode === 'overview') return;
  const list = curItems().map(d => viewItem(d));
  const other = S.showOther ? (isTest() ? S.defects : S.tests).map(d => viewItem(d, true)) : [];
  S.viewer.setItems(list, other);
  renderDraft();
}
function renderDraft() {
  if (!S.viewer) return;
  const dr = S.draft;
  if (S.pending) { S.viewer.setDraft(S.pending.world, { closed: S.pending.shape === 'area' }); return; }
  if (!dr) { if (!S.align) S.viewer.setDraft([]); return; }
  S.viewer.setDraft(dr.world, { hover: dr.hover, closed: dr.kind === 'area' && dr.world.length >= 2 });
}

function showPickInfo(hit) {
  const el = $('#pickInfo');
  if (!el) return;
  clearTimeout(showPickInfo.t);
  if (!hit) { el.style.display = 'none'; return; }
  const f = modelOf(hit.modelId);
  const c = coordOf(f, hit.local);
  const m = hit.member;
  el.innerHTML = `${m ? `<b>${esc(m.label || m.id)}</b>${m.mark && m.mark !== m.label ? ` • ${esc(m.mark)}` : ''}${m.prof ? ` • ${esc(m.prof)}` : ''}<br>` : ''}<span class="muted">${esc(f?.name || '')}</span> • ${fmtC(c)}`;
  el.style.display = '';
  showPickInfo.t = setTimeout(() => { el.style.display = 'none'; }, 6000);
}

async function onCanvasClick(e) {
  if (!S.floors.length) return;
  if (S.pending && S.pending.shape !== 'point') return;
  const hit = S.viewer.pick(e.clientX, e.clientY);
  if (S.align) { if (hit) await alignClick(hit); return; }
  if (S.tool === 'select' || !canEdit()) {
    if (hit) showPickInfo(hit); else { showPickInfo(null); select(null); }
    return;
  }
  if (!hit) return;
  if (S.tool === 'point') {
    if (S.pending) { S.pending.pts = [hit.local]; S.pending.world = [hit.point]; S.pending.hit = hit; S.pending.floorId = hit.modelId; renderDraft(); return; }
    await place('point', [hit.local], hit);
  } else if (S.tool === 'area' || S.tool === 'line') {
    const dr = S.draft || (S.draft = { kind: S.tool, pts: [], world: [], floorId: hit.modelId, hit });
    if (hit.modelId !== dr.floorId) { toast('ทุกจุดของรูปต้องอยู่บนโมเดลเดียวกัน', 'error'); return; }
    if (dr.kind === 'area' && dr.world.length >= 3) {
      const a = S.viewer.screenOf(dr.world[0]), r = $('#v3d').getBoundingClientRect();
      if (Math.hypot(a.x - (e.clientX - r.left), a.y - (e.clientY - r.top)) < 14) { await finishDraft(); return; }
    }
    dr.pts.push(hit.local); dr.world.push(hit.point); dr.hover = null;
    renderDraft(); updateHint();
  }
}
function onCanvasDbl(e) {
  if (S.draft && (S.tool === 'area' || S.tool === 'line')) { e.preventDefault(); finishDraft(true); return; }
  if (S.tool === 'select') {
    const hit = S.viewer.pick(e.clientX, e.clientY);
    if (hit) S.viewer.focusOn(hit.point, S.viewer.camera.position.distanceTo(S.viewer.controls.target));
  }
}
let hoverRaf = 0;
function onCanvasHover(e) {
  if (!S.draft || hoverRaf) return;
  hoverRaf = requestAnimationFrame(() => {
    hoverRaf = 0;
    if (!S.draft) return;
    const hit = S.viewer.pick(e.clientX, e.clientY);
    S.draft.hover = hit && hit.modelId === S.draft.floorId ? hit.point : null;
    renderDraft();
  });
}
async function finishDraft(fromDbl = false) {
  const dr = S.draft;
  if (!dr) return;
  let n = dr.pts.length;
  const min = dr.kind === 'line' ? 2 : 3;
  // a double-click also adds the last point twice
  if (fromDbl && n > min) {
    const a = dr.world[n - 1], b = dr.world[n - 2];
    if (a.distanceTo(b) < 0.02) { dr.pts.pop(); dr.world.pop(); n--; }
  }
  if (n < min) { toast(dr.kind === 'line' ? 'เส้นต้องมีอย่างน้อย 2 จุด' : 'พื้นที่ต้องมีอย่างน้อย 3 มุม', 'error'); return; }
  S.draft = null;
  await place(dr.kind, dr.pts, dr.hit, dr.world);
  updateHint();
}

async function onPinDrag(id, vi, hit, end) {
  const d = curItems().find(x => x.id === id);
  if (!d || !hit) { if (end) renderPins(); return; }
  if (hit.modelId !== d.floorId) return; // stays on its own model
  S.dragging = !end;
  if (vi == null) { d.pts = [hit.local]; if (hit.member) d.member = hit.member; }
  else d.pts[vi] = hit.local;
  renderPins();
  if (end) { S.dragging = false; if (!isTest()) autoSize(d); await db.put('defects', d); await touch(P()); renderRight(true); }
}

function onKey(e) {
  if (!S || !document.body.contains($('#canvas'))) { document.removeEventListener('keydown', onKey); return; }
  if (document.querySelector('.modal-back, .report-view')) return;
  if (S.mode === 'overview') return;
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if (S.pending && !typing) {
    if (e.key === 'Enter') { e.preventDefault(); S.pending.resolve(true); return; }
    if (e.key === 'Escape') { S.pending.resolve(false); return; }
  }
  if (e.key === 'Escape') {
    if (typing) { document.activeElement.blur(); return; }
    if (S.align) { endAlign(); return; }
    if (S.draft) { S.draft = null; renderDraft(); updateHint(); return; }
    if (S.tool !== 'select') { setTool('select'); return; }
    select(null); return;
  }
  if (typing) return;
  const k = e.key.toLowerCase();
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // view keys work for everyone
  if (k === 'f') { S.viewer?.setView('iso'); return; }
  if (['1', '2', '3', '4'].includes(k)) { S.viewer?.setView(['iso', 'top', 'front', 'side'][+k - 1]); return; }
  if (k === 'l') { S.showLabels = !S.showLabels; renderTools(); renderPins(); return; }
  if (k === 'x') { toggleCut(); return; }
  if (k === '[') { toggleLeft(); return; }
  if (e.key === 'PageUp') { e.preventDefault(); stepFloor(-1); return; }
  if (e.key === 'PageDown') { e.preventDefault(); stepFloor(1); return; }
  if (!canEdit()) return;
  if (S.draft) {
    if (e.key === 'Enter') { finishDraft(); return; }
    if (e.key === 'Backspace') { S.draft.pts.pop(); S.draft.world.pop(); if (!S.draft.pts.length) S.draft = null; renderDraft(); updateHint(); e.preventDefault(); return; }
  }
  if (k === 'k') toggleConfirm();
  else if (k === 'o') toggleOther();
  else if (k === 't' && isTest()) $('#tSet')?.click();
  else if (k === 'v') setTool('select');
  else if (k === 'p') setTool('point');
  else if (k === 'a') setTool('area');
  else if (k === 'r') setTool('line');
  else if (k === 'c' && !isTest()) { S.copyPrev = !S.copyPrev; renderTools(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && selected()) deleteDefect(selected());
}

function centerOn(d) {
  if (!S.viewer || !d?.pts?.length) return;
  if (d.cam) { S.viewer.setCam(d.cam); return; }
  const p = d.shape === 'point' || d.layer === 'test' ? d.pts[0] : centroid3(d.pts);
  S.viewer.focusOn(S.viewer.toWorld(d.floorId, p));
}

// ===================================================================== placing (with optional confirmation)
function cancelPending() { if (S?.pending) S.pending.resolve(false); }
function positionConfirm() {
  const box = $('#placeConfirm');
  if (!box || !S.pending || !S.viewer) return;
  const w = S.pending.world;
  const c = w.length === 1 ? w[0] : w.reduce((a, b) => a.clone().add(b), new THREE.Vector3()).multiplyScalar(1 / w.length);
  const s = S.viewer.screenOf(c), cv = $('#canvas');
  box.style.left = Math.max(110, Math.min(cv.clientWidth - 110, s.x)) + 'px';
  box.style.top = Math.max(10, Math.min(cv.clientHeight - 70, s.y + 26)) + 'px';
}
function confirmPlace(shape, pts, world, hit) {
  if (!S.confirm) return Promise.resolve({ pts, hit });
  cancelPending();
  return new Promise((resolve) => {
    const box = h(`<div class="place-confirm" id="placeConfirm"><span>${isTest() ? 'ปักจุดทดสอบตรงนี้?' : 'ปักตำแหน่งตรงนี้?'}</span>
      <button class="btn sm primary" data-ok>✓ ยืนยัน</button><button class="btn sm" data-no>✕</button></div>`);
    $('#canvas').appendChild(box);
    const done = (v) => { if (!S.pending) return; const fin = S.pending; S.pending = null; box.remove(); renderDraft(); resolve(v ? { pts: fin.pts, hit: fin.hit } : null); };
    S.pending = { shape, pts, world, hit, resolve: done };
    $('[data-ok]', box).onclick = () => done(true);
    $('[data-no]', box).onclick = () => done(false);
    box.addEventListener('pointerdown', (e) => e.stopPropagation());
    renderDraft(); positionConfirm();
  });
}
async function place(shape, pts, hit, world = null) {
  if (!canEdit()) return;
  const ok = await confirmPlace(shape, pts, world || [hit.point], hit);
  if (!ok) { renderPins(); return; }
  if (isTest()) await createTest(ok.pts, ok.hit);
  else await createDefect(shape, ok.pts, ok.hit);
}

// structural element group for a model member (used to group test results), e.g. เสา / คาน / บันได
function elementOfMember(m) {
  if (!m) return '';
  const k = `${m.kind || ''} ${m.label || ''}`;
  if (/เสา|IfcColumn/i.test(k)) return 'เสา';
  if (/บันได|IfcStair/i.test(k)) return 'บันได';
  if (/คาน|IfcBeam/i.test(k)) return 'คาน';
  if (/พื้น|IfcSlab/i.test(k)) return 'พื้น';
  if (/ผนัง|IfcWall/i.test(k)) return 'ผนัง';
  if (/ฐานราก|IfcFooting/i.test(k)) return 'ฐานราก';
  if (/ค้ำยัน|IfcMember/i.test(k)) return m.kind || 'ค้ำยัน';
  return m.kind || '';
}

async function createTest(pts, hit) {
  const p = P();
  const ids = (settingsOf(p).lastSet || ['upv']).filter(id => typeDef(p, id));
  const createdBy = await whoAmI();
  const tests = {}, codes = {};
  ids.forEach(id => { tests[id] = {}; codes[id] = nextCode(p, S.tests, typePrefix(p, id), Object.values(codes)); });
  const d = { id: uid(), projectId: p.id, floorId: hit.modelId, layer: 'test', shape: 'point', pts,
    code: codes[ids[0]], codes, role: '', element: elementOfMember(hit.member), place: hit.member?.label || '', tests, photoIds: [], createdAt: Date.now(), createdBy };
  if (hit.member) d.member = hit.member;
  await db.put('defects', d);
  S.tests.push(d);
  await touch(p);
  S.selectedId = d.id; S.floorId = d.floorId;
  renderTabs(); renderList(); renderPins(); renderRight(); updateHint();
}

// ===================================================================== defects
async function createDefect(shape, pts, hit) {
  if (!canEdit()) return;
  const p = P();
  const prev = S.defects.find(d => d.id === S.lastCreatedId) || selected();
  const createdBy = await whoAmI();
  const d = {
    id: uid(), projectId: p.id, floorId: hit.modelId,
    no: suggestNo(p, S.defects), shape, pts,
    type: p.defaultType || 'structural', data: {}, photoIds: [], createdAt: Date.now(), createdBy,
  };
  if (hit.member) d.member = hit.member;
  if (S.copyPrev && prev) { d.type = prev.type; d.data = JSON.parse(JSON.stringify(prev.data || {})); }
  autoSize(d);
  await db.put('defects', d);
  S.defects.push(d);
  S.lastCreatedId = d.id;
  await touch(p);
  S.selectedId = d.id; S.floorId = d.floorId;
  renderTabs(); renderList(); renderPins(); renderRight(); updateHint();
}

// drawn area / line on the model → size field (kept editable; stops following the shape once edited by hand)
function autoSize(d) {
  if (d.shape === 'point') return false;
  const ms = measureOf(modelOf(d.floorId), d);
  const sf = fieldByRole(tplOf(d), 'size');
  if (!ms || !sf) return false;
  const cur = d.data?.[sf.key] || '';
  if (cur && !d.sizeAuto) return false;
  const next = fmtQty(ms.v, ms.u);
  if (cur === next) return false;
  d.data = d.data || {}; d.data[sf.key] = next; d.sizeAuto = true;
  return true;
}

function select(id) {
  S.selectedId = id;
  if (id) S.lastCreatedId = id;
  const d = selected();
  if (d && d.floorId !== S.floorId) { S.floorId = d.floorId; renderTabs(); }
  renderList(); renderPins(); renderRight();
}

async function deleteDefect(d) {
  if (!canEdit()) return;
  if (!(await confirmBox(d.layer === 'test' ? `ลบจุดทดสอบ ${stationLabel(d)} พร้อมค่าที่บันทึกไว้?` : `ลบจุดที่ ${d.no}?`, { ok: 'ลบ', danger: true }))) return;
  for (const ph of d.photoIds || []) { forgetUrl(ph); await db.delBlob(ph); }
  await db.del('defects', d.id);
  S.defects = S.defects.filter(x => x.id !== d.id);
  S.tests = S.tests.filter(x => x.id !== d.id);
  if (S.selectedId === d.id) S.selectedId = null;
  await touch(P());
  renderTabs(); renderList(); renderPins(); renderRight(); updateHint();
}

// ===================================================================== exports that need the viewer
async function exportView() {
  if (!S.viewer || !S.floors.length) { toast('ยังไม่มีโมเดล', 'error'); return; }
  const { download, safeName } = await import('./utils.js');
  const cv = await S.viewer.snapshot({ w: 2400, h: 1500, items: S.viewer.items });
  cv.toBlob(b => download(b, `${safeName(P().name)} - มุมมอง ${new Date().toISOString().slice(0, 10)}.png`), 'image/png');
}
// used by the export dialog: picture of one item (its saved view, or a view centred on it)
async function snapshotFn(d, { w = 1400, h = 900, all = false } = {}) {
  if (!S.viewer) return null;
  let cam = d?.cam;
  if (d && !cam) {
    const p = S.viewer.toWorld(d.floorId, d.shape === 'point' || d.layer === 'test' ? d.pts[0] : centroid3(d.pts));
    const dir = S.viewer.camera.position.clone().sub(S.viewer.controls.target).setLength(d.shape === 'point' ? 6 : 9);
    cam = { p: p.clone().add(dir).toArray(), t: p.toArray() };
  }
  const items = all ? S.viewer.items : d ? [viewItem(d)].map(x => ({ ...x, sel: true })) : S.viewer.items;
  return await S.viewer.snapshot({ cam, w, h, items });
}

// ===================================================================== right panel
const saveSel = debounce(async (d) => { if (!sync.canEdit()) return; await db.put('defects', d); touch(P()); }, 350);

function memberLine(d) {
  const m = d.member;
  const f = modelOf(d.floorId);
  const p = d.shape === 'point' || d.layer === 'test' ? d.pts[0] : centroid3(d.pts);
  return `<div class="m3-info">
    ${m ? `<div><span>ชิ้นส่วนในโมเดล</span><b>${esc(m.label || m.id)}${m.mark && m.mark !== m.label ? ` • ${esc(m.mark)}` : ''}${m.prof ? ` • ${esc(m.prof)}` : ''}</b></div>` : ''}
    <div><span>พิกัด${d.shape === 'point' ? '' : ' (กึ่งกลาง)'}</span><b>${fmtC(coordOf(f, p))}</b></div>
    <div class="m3-acts"><button class="btn sm ghost" id="rGo">🎯 ไปที่จุดนี้</button>${canEdit() ? `<button class="btn sm ghost" id="rCam" title="ใช้มุมกล้องปัจจุบันเป็นมุมมองของจุดนี้ (ใช้ตอนกดไปที่จุด และภาพในไฟล์ส่งออก)">📷 ${d.cam ? 'บันทึกมุมมองใหม่' : 'บันทึกมุมมองของจุดนี้'}</button>` : ''}</div></div>`;
}
function bindMemberLine(box, d) {
  $('#rGo', box).onclick = () => centerOn(d);
  if ($('#rCam', box)) $('#rCam', box).onclick = async () => { d.cam = S.viewer.getCam(); await db.put('defects', d); await touch(P()); toast('บันทึกมุมมองของจุดนี้แล้ว', 'ok'); renderRight(true); };
}

function renderRight(keepScroll = false) {
  const box = $('#right');
  const d = selected();
  if (!d) { box.classList.add('closed'); box.innerHTML = ''; return; }
  const scroll = keepScroll ? $('.rbody', box)?.scrollTop : 0;
  box.classList.remove('closed');
  if (d.layer === 'test') {
    box.innerHTML = '';
    buildTestPanel(box, {
      project: P(), station: d, floor: modelOf(d.floorId), editable: canEdit(), stations: S.tests,
      onSave: async (st) => { if (!canEdit()) return; await db.put('defects', st); touch(P()); },
      onDelete: (st) => deleteDefect(st),
      onClose: () => select(null),
      onCodeChange: () => { renderList(); renderPins(); updateHint(); },
    });
    const rb = $('.rbody', box);
    if (rb) { const ml = h(memberLine(d)); rb.prepend(ml); bindMemberLine(ml, d); }
    renderPhotos(d);
    if (scroll) $('.rbody', box).scrollTop = scroll;
    return;
  }
  const p = P();
  const tpl = tplOf(d);
  const floor = modelOf(d.floorId);
  const auto = p.numbering === 'auto';
  const ms = measureOf(floor, d);

  box.innerHTML = '';
  const el = h(`<div style="display:contents">
    <div class="rhead"><h4>รายละเอียดความเสียหาย</h4><button class="icon-btn" id="rClose" title="ปิด (Esc)">✕</button></div>
    <div class="rbody">
      <div class="fld" id="noWrap"><span>ลำดับที่ ${auto ? '(รันอัตโนมัติ)' : ''}</span>
        <div class="num-input"><input type="text" id="fNo" value="${esc(d.no)}" ${auto ? 'readonly' : ''}>
        <span class="hint">${esc(SHAPE_TXT[d.shape] || '')} • ${esc(floor?.name || '')}</span></div>
        <span class="err" id="noErr"></span></div>
      ${memberLine(d)}
      ${ms ? `<div class="area-line">${d.shape === 'line' ? 'ความยาวจากโมเดล' : 'พื้นที่จากโมเดล'} ≈ <b>${ms.v.toFixed(2)} ${ms.u}</b>
        <button class="btn sm ghost edit-only" id="useArea" style="padding:0 6px">ใส่ในช่องขนาด</button></div>` : ''}
      <div class="fld"><span>ประเภทการตรวจสอบ</span>
        <div class="seg">${Object.keys(TYPE_LABELS).map(t => `<button data-type="${t}" class="${d.type === t ? 'on' : ''}">${TYPE_LABELS[t]}</button>`).join('')}</div></div>
      <div id="fields"></div>
      <div class="sec-title">ภาพประกอบ</div>
      <div class="photos" id="photos"></div>
      <p class="hint" style="margin-top:6px">รูปแรกจะใช้เป็นรูปหลักในรายงาน • คลิกเพื่อขยาย</p>
    </div>
    <div class="rfoot">
      <button class="btn sm danger edit-only" id="rDel">ลบจุดนี้</button>
      <span class="spacer"></span>
      <button class="btn sm edit-only" id="rCopyPrev" title="คัดลอกรายละเอียดจากจุดอื่น">คัดลอกจาก…</button>
      <button class="btn sm primary" id="rDone">${canEdit() ? 'เสร็จ' : 'ปิด'}</button>
    </div></div>`);
  box.appendChild(el);
  bindMemberLine(box, d);
  $('#rClose').onclick = $('#rDone').onclick = () => select(null);
  $('#rDel').onclick = () => deleteDefect(d);
  $('#rCopyPrev').onclick = async () => {
    const no = await promptBox('คัดลอกรายละเอียดจากจุดอื่น', '', { label: 'เลขลำดับของจุดต้นทาง (ไม่คัดลอกรูป)' });
    if (!no) return;
    const src = S.defects.find(x => x.id !== d.id && String(x.no).trim().toLowerCase() === no.toLowerCase());
    if (!src) { toast('ไม่พบเลขลำดับนี้', 'error'); return; }
    d.type = src.type; d.data = JSON.parse(JSON.stringify(src.data || {}));
    await db.put('defects', d); renderRight(); renderList(); renderPins();
  };
  if ($('#useArea')) $('#useArea').onclick = () => {
    const sf = fieldByRole(tpl, 'size');
    if (!sf) return;
    d.data[sf.key] = fmtQty(ms.v, ms.u); d.sizeAuto = true;
    saveSel(d); renderRight(true);
  };
  $$('[data-type]', box).forEach(b => b.onclick = () => {
    if (d.type === b.dataset.type) return;
    d.type = b.dataset.type; saveSel(d); renderRight(); renderList(); renderPins();
  });

  const noIn = $('#fNo');
  if (!auto) {
    noIn.oninput = () => {
      const v = noIn.value.trim();
      const err = !v ? 'กรุณาใส่เลขลำดับ' : isDuplicateNo(S.defects, v, d.id) ? `เลข “${v}” ซ้ำกับจุดอื่นแล้ว` : '';
      $('#noErr').textContent = err;
      $('#noWrap').classList.toggle('invalid', !!err);
      if (!err) { d.no = v; saveSel(d); renderList(); renderPins(); updateHint(); }
    };
    noIn.onblur = () => { if ($('#noErr').textContent) { noIn.value = d.no; $('#noErr').textContent = ''; $('#noWrap').classList.remove('invalid'); } };
  }

  renderFields($('#fields'), d, tpl);
  renderPhotos(d);
  if (!canEdit()) $$('input, select, textarea, .seg button, #useArea, .listed button, #fields .btn', $('.rbody', box)).forEach(x => { x.disabled = true; });
  if (scroll) $('.rbody', box).scrollTop = scroll;
}

function renderFields(box, d, tpl) {
  d.data = d.data || {};
  const changed = (redraw) => { saveSel(d); if (redraw) { renderList(); renderPins(); } };
  let lastSec = null;
  for (const f of tpl.fields) {
    if (f.hidden) continue;
    const v = d.data[f.key];
    let el;
    const lab = `<span>${esc(f.label)}</span>`;
    const isCore = ['element', 'title', 'severity'].includes(f.role);
    if (f.kind === 'select') {
      el = h(`<label class="fld">${lab}<select><option value="">— เลือก —</option>${f.options.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}
        ${v && !f.options.includes(v) ? `<option selected>${esc(v)}</option>` : ''}</select></label>`);
      $('select', el).onchange = (e) => { d.data[f.key] = e.target.value; changed(isCore || f.role === 'urgency'); };
    } else if (f.kind === 'severity') {
      el = h(`<div class="fld">${lab}<div class="sev-pick">${f.options.map(o => `<label class="chip ${o.label === v ? 'on' : ''}"><input type="radio" name="sev_${f.key}" value="${esc(o.label)}" ${o.label === v ? 'checked' : ''}><span class="dot" style="background:${o.color}"></span>${esc(o.label)}</label>`).join('')}</div></div>`);
      $$('input', el).forEach(inp => inp.onchange = () => {
        d.data[f.key] = inp.value; $$('.chip', el).forEach(c => c.classList.toggle('on', $('input', c).checked)); changed(true);
      });
      $$('.chip', el).forEach(c => c.addEventListener('click', (e) => {
        const inp = $('input', c);
        if (inp.checked && d.data[f.key] === inp.value) { e.preventDefault(); inp.checked = false; d.data[f.key] = ''; c.classList.remove('on'); changed(true); }
      }));
    } else if (f.kind === 'choice' || f.kind === 'checks') {
      const arr = f.kind === 'checks' ? (Array.isArray(v) ? v : []) : [v];
      el = h(`<div class="fld">${lab}<div class="checks">${f.options.map(o => `<label class="chip ${arr.includes(o) ? 'on' : ''}"><input type="checkbox" value="${esc(o)}" ${arr.includes(o) ? 'checked' : ''}>${f.kind === 'checks' ? (arr.includes(o) ? '☑' : '☐') : (arr.includes(o) ? '◉' : '○')} ${esc(o)}</label>`).join('')}</div></div>`);
      $$('input', el).forEach(inp => inp.onchange = () => {
        if (f.kind === 'checks') {
          const cur = new Set(Array.isArray(d.data[f.key]) ? d.data[f.key] : []);
          inp.checked ? cur.add(inp.value) : cur.delete(inp.value);
          d.data[f.key] = f.options.filter(o => cur.has(o)).concat([...cur].filter(o => !f.options.includes(o)));
        } else d.data[f.key] = inp.checked ? inp.value : '';
        changed(true);
        const nb = h('<div></div>'); el.replaceWith(nb); // re-render this field only
        const tmp = h('<div></div>'); renderFields(tmp, d, { fields: [f] }); nb.replaceWith(tmp.firstElementChild);
      });
    } else if (f.role === 'size' && (f.kind === 'text' || f.kind === 'qty')) {
      // number + unit (ตร.ม. / ม.); stored as text "0.45 ตร.ม."
      const q = parseQty(v);
      let unit = q.u || 'ตร.ม.';
      const legacy = q.raw && q.v == null ? q.raw : '';
      el = h(`<div class="fld">${lab}<div class="qty-row"><input type="text" inputmode="decimal" data-kp="1" class="qty-num" value="${q.v != null ? +q.v.toFixed(2) : ''}" placeholder="0.00">
        <div class="seg qty-unit">${QTY_UNITS.map(u => `<button type="button" data-u="${u}" class="${u === unit ? 'on' : ''}">${u}</button>`).join('')}</div></div>
        ${legacy ? `<span class="hint">ค่าเดิมที่พิมพ์ไว้: “${esc(legacy)}” — กรอกตัวเลขใหม่เพื่อแทนที่</span>` : ''}
        ${d.sizeAuto ? '<span class="hint">ค่าคำนวณจากรูปที่วาดบนโมเดล — แก้ตัวเลขได้ตามดุลยพินิจ</span>' : ''}
        <span class="hint qty-repair"></span></div>`);
      const inp = $('input', el);
      const repairHint = () => {
        const n = parseFloat(inp.value);
        $('.qty-repair', el).textContent = isFinite(n) && n > 0 && n < 1 ? `คิดงานซ่อม ${repairQty(n)} ${unit} (น้อยกว่า 1 คิดเป็น 1 ต่อตำแหน่ง)` : '';
      };
      const save = () => {
        const t = inp.value.trim(), n = parseFloat(t.replace(/,/g, ''));
        if (!t) d.data[f.key] = '';
        else if (isFinite(n)) d.data[f.key] = fmtQty(n, unit);
        repairHint(); changed(false);
      };
      inp.oninput = () => { inp.value = inp.value.replace(/[^\d.,]/g, ''); delete d.sizeAuto; save(); };
      $$('[data-u]', el).forEach(b => b.onclick = () => { unit = b.dataset.u; $$('[data-u]', el).forEach(x => x.classList.toggle('on', x === b)); if (inp.value.trim()) { delete d.sizeAuto; save(); } else repairHint(); });
      repairHint();
    } else if (f.kind === 'text') {
      const dl = f.role === 'title' ? titleSuggestions(d, f) : (f.suggestions || []);
      const lid = 'dl_' + f.key;
      el = h(`<label class="fld">${lab}<input type="text" value="${esc(v || '')}" ${dl.length ? `list="${lid}"` : ''}>${dl.length ? `<datalist id="${lid}">${dl.map(s => `<option value="${esc(s)}">`).join('')}</datalist>` : ''}
        ${f.role === 'title' ? '<span class="hint">จุดที่มีหัวข้อ (และโครงสร้าง/หมวด) เดียวกัน จะถูกรวมเป็นหัวข้อเดียวในรายงาน</span>' : ''}</label>`);
      $('input', el).oninput = (e) => { d.data[f.key] = e.target.value; changed(isCore); };
    } else if (f.kind === 'textarea') {
      el = h(`<label class="fld">${lab}<textarea rows="3">${esc(v || '')}</textarea></label>`);
      $('textarea', el).oninput = (e) => { d.data[f.key] = e.target.value; changed(false); };
    } else if (f.kind === 'list') {
      el = h(`<div class="fld">${lab}<div class="listed"></div><button class="btn sm ghost" type="button" style="align-self:flex-start">＋ เพิ่มข้อ</button></div>`);
      const wrap = $('.listed', el);
      const items = Array.isArray(v) ? [...v] : (v ? String(v).split('\n') : []);
      const draw = () => {
        wrap.innerHTML = '';
        items.forEach((it, i) => {
          const li = h(`<div class="li"><span class="n">${i + 1}.</span><textarea class="inp" rows="1">${esc(it)}</textarea><button class="icon-btn" title="ลบข้อ">✕</button></div>`);
          $('textarea', li).oninput = (e) => { items[i] = e.target.value; d.data[f.key] = [...items]; changed(false); };
          $('button', li).onclick = () => { items.splice(i, 1); d.data[f.key] = [...items]; changed(false); draw(); };
          wrap.appendChild(li);
        });
      };
      draw();
      $(':scope > button', el).onclick = () => { items.push(''); draw(); const tas = $$('textarea', wrap); tas.at(-1)?.focus(); };
    }
    if (!el) continue;
    if (f.kind === 'list' && lastSec !== 'more') { box.appendChild(h('<div class="sec-title">การแก้ไข</div>')); lastSec = 'more'; }
    box.appendChild(el);
  }
}

function titleSuggestions(d, f) {
  const set = new Set(f.suggestions || []);
  S.defects.forEach(x => { if (x.type === d.type && x.data?.[f.key]) set.add(x.data[f.key]); });
  return [...set];
}

async function renderPhotos(d) {
  const box = $('#photos');
  if (!box) return;
  box.innerHTML = '';
  for (let i = 0; i < d.photoIds.length; i++) {
    const id = d.photoIds[i];
    const u = await blobUrl(id);
    const ph = h(`<div class="photo" style="background-image:url('${u}')">${i === 0 ? '<span class="first">รูปหลัก</span>' : ''}
      <div class="acts">${i > 0 ? '<button data-a="first" title="ตั้งเป็นรูปหลัก">★</button>' : ''}<button data-a="del" title="ลบรูป">✕</button></div></div>`);
    ph.onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'del') { e.stopPropagation(); removePhoto(d, id); }
      else if (a === 'first') { e.stopPropagation(); d.photoIds.splice(i, 1); d.photoIds.unshift(id); saveSel.flush(d); renderPhotos(d); renderList(); }
      else lightbox(u);
    };
    box.appendChild(ph);
  }
  const add = h('<div class="photo add">＋<br>เพิ่มรูป</div>');
  add.onclick = async () => {
    const files = await pickFiles({ accept: 'image/*', multiple: true });
    if (!files.length) return;
    add.textContent = 'กำลังบันทึก…';
    for (const f of files) {
      const { blob } = await compressImage(f, 1600, 0.85);
      d.photoIds.push(await db.putBlob(blob));
    }
    await db.put('defects', d); await touch(P());
    renderPhotos(d); renderList();
  };
  box.appendChild(add);
}

async function removePhoto(d, id) {
  if (!(await confirmBox('ลบรูปนี้?', { ok: 'ลบรูป', danger: true }))) return;
  d.photoIds = d.photoIds.filter(x => x !== id);
  forgetUrl(id); await db.delBlob(id); await db.put('defects', d);
  renderPhotos(d); renderList();
}

function lightbox(url) {
  const lb = h(`<div class="lightbox"><img src="${url}"></div>`);
  lb.onclick = () => lb.remove();
  document.body.appendChild(lb);
}
