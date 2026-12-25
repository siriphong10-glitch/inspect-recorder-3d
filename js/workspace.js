import * as THREE from 'three';
import { db, uid, blobUrl, forgetUrl } from './db.js';
import { $, $$, esc, h, modal, confirmBox, promptBox, toast, pickFiles, compressImage, debounce, naturalCmp, loadScript, verText } from './utils.js';
import { loadBundle, touch, suggestNo, isDuplicateNo, renumberAll, compactNumbers, dupNumbers, normNo } from './project.js';
import { TYPE_LABELS, fieldByRole, severityInfo, NO_SEVERITY_COLOR, textOn, defectTitle, groupKey, parseQty, fmtQty, repairQty, QTY_UNITS } from './templates.js';
import { dropdown, projectDialog, editLogin, keysDialog } from './app.js';
import * as sync from './sync.js';
import { nextCode, stationLevel, levelColor, typeDef, settingsOf, allTypes, ensureCodes, stationLabel, typePrefix, codeOf } from './tests.js';
import { buildTestPanel, stationChips, pickTypeSet, testSettingsEditor } from './test-panel.js';
import { renderDashboard, exportDashboardPng } from './dashboard.js';
import { Viewer, polyArea3, pathLength, centroid3 } from './viewer3d.js';
import { FORMATS, ACCEPT, UNITS, detectFormat, storeFile, fileOf, parse, WARN_MB, MAX_MB, marksFromInfo } from './models.js';
import './keypad.js';
import { CT_TEST, contourObject, ctSummary, contourPng, surveyOf, fit3, levelAt3 } from './contour3d.js';
import { sgn } from './topo.js';
import * as TSC from './tscrack3d.js';
import { clientLinksDialog } from './clientlinks.js';
import { isOverhead, canOverhead, overheadView } from './overhead.js';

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
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h18" stroke-dasharray="3 2.4"/><path d="M12 20V9M7.5 13.5 12 9l4.5 4.5"/></svg>',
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
    confirm: localStorage.getItem('ir3_confirm') !== '0', pending: null, overhead: localStorage.getItem('ir3_over') === '1',
    lowPower: localStorage.getItem('ir3_eco') === '1', hidePins: localStorage.getItem('ir3_hidepins') === '1',
    cut: null,
  };
  S.floorId = (b.floors[0] || {}).id || null;
  ensureCodes(b.project, S.tests);
  document.title = b.project.name + ' — Inspect Recorder 3D';
  renderShell();
  await loadModels(true);
  if (S.mode === 'overview') renderDash();
  startPolling();
  // มีจุดทดสอบ Total Station: เตรียมโปรแกรมและข้อมูลกล้องไว้ในเครื่องเงียบ ๆ ตอนยังมีสัญญาณ (เปิดหมุดได้ทันที / ใช้ได้ตอนไม่มีสัญญาณ)
  if (navigator.onLine && S.tests.some(t => t.tests?.tsCrack || t.tests?.tsBeam)) setTimeout(() => import('./tscm.js').then(m => m.prepare(P(), { quiet: true })).catch(() => {}), 2500);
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
// Coordinates shown and exported (E, N, EL in metres) are in the project frame: a model left where its file puts it
// shows its own coordinates (plus the point-cloud shift); a model moved / rotated (aligned, or placed with known
// coordinates) shows where its points now are, measured in the frame of the models that were not moved.
let BASE_SHIFT = [0, 0, 0];
export const baseShift = () => BASE_SHIFT;
const tfIdentity = (tf) => !tf || (!tf.x && !tf.y && !tf.z && !tf.rot && (tf.s || 1) === 1);
export function setBaseShift(floors) { BASE_SHIFT = (floors.find(f => tfIdentity(f.tf) && f.shift) || {}).shift || [0, 0, 0]; }
export function coordOf(model, p) {
  const tf = model?.tf;
  if (tfIdentity(tf)) { const sh = model?.shift || [0, 0, 0]; return { e: p[0] + sh[0], n: -p[2] + sh[1], z: p[1] + sh[2] }; }
  const s = tf.s || 1, a = (tf.rot || 0) * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
  const x = p[0] * s, y = p[1] * s, z = p[2] * s; // rotation about +Y (three.js): x' = x cos + z sin, z' = −x sin + z cos
  const wx = x * c + z * sn + (tf.x || 0), wy = y + (tf.y || 0), wz = -x * sn + z * c + (tf.z || 0);
  const b = BASE_SHIFT;
  return { e: wx + b[0], n: -wz + b[1], z: wy + b[2] };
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
  const el = h(`<div class="ws ${S.mode === 'overview' ? 'overview' : ''} ${winClasses()}" style="--accent:${esc(p.accent)}">
    <div class="ws-top tb">
      <button class="tb-cell tb-back" id="back" title="กลับหน้ารวมโครงการ"><span class="px-logo"><img class="px-full" src="img/performax-logo-white.png" alt="Performax"><img class="px-mark" src="img/performax-mark-white.png" alt="Performax"></span><span class="tb-app"><b>Inspect Recorder 3D</b><small>← โครงการทั้งหมด</small></span></button>
      <div class="tb-cell title"><small class="tb-lbl">โครงการ</small><h2 id="pname"></h2><div class="sub" id="psub"></div></div>
      <div class="tb-cell tb-mode"><div class="mode-seg" id="modeSeg"><button data-mode="overview" title="ภาพรวมโครงการ" class="${S.mode === 'overview' ? 'on' : ''}"><svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg><span>ภาพรวม</span></button><button data-mode="defect" title="ปักตำแหน่งความเสียหาย" class="${S.mode === 'defect' ? 'on' : ''}"><svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4"/><path d="M12 17h.01"/></svg><span>ความเสียหาย</span></button><button data-mode="test" title="ผลการทดสอบ" class="${isTest() ? 'on' : ''}"><svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6"/><path d="M10 3v6l-5.4 9.2A1.9 1.9 0 0 0 6.2 21h11.6a1.9 1.9 0 0 0 1.6-2.8L14 9V3"/><path d="M7.5 15h9"/></svg><span>ผลทดสอบ</span></button></div></div>
      <div class="tb-cell tb-sync"><span data-sync></span></div>
      <div class="tb-cell tb-acts">
      ${sync.REMOTE ? `<button class="btn ghost tb-auth ${canEdit() ? 'editing' : ''}" id="btnAuth" title="${canEdit() ? 'ออกจากระบบ (ตอนนี้แก้ไขได้)' : 'เข้าสู่ระบบเพื่อแก้ไข'}">${canEdit() ? '<svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.8"/></svg><span class="lbl">ออกจากระบบ</span>' : '<svg class="ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg><span class="lbl">เข้าสู่ระบบ</span>'}</button>` : ''}
      <button class="btn edit-only" id="btnTpl" title="${isTest() ? 'ตั้งค่าการทดสอบและเกณฑ์ประเมิน' : 'แก้ไขหัวข้อและตัวเลือกความเสียหาย'}"><span aria-hidden="true">⚙</span><span class="lbl">${isTest() ? 'การทดสอบและเกณฑ์' : 'หัวข้อความเสียหาย'}</span></button>
      <button class="btn tb-win" id="btnWin" title="เลือกแถบที่แสดงบนหน้าจอ"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="16"/><path d="M9 4v16M3 9h6"/></svg><span class="lbl">หน้าต่าง</span></button>
      <button class="icon-btn" id="btnMore" title="เพิ่มเติม">⋯</button>
      <span class="exp-split"><button class="btn primary" id="btnExport" title="ส่งออก"><span aria-hidden="true">⤓</span><span class="lbl">ส่งออก</span></button><button class="btn primary" id="btnExportMenu" title="เลือกรูปแบบไฟล์">▾</button></span>
      </div>
    </div>
    <div class="ws-floors">
      <button class="btn sm edit-only" id="btnImport" title="นำเข้าไฟล์โมเดล 3 มิติ (GLB, IFC, FBX, DAE, OBJ, STL, PLY, LAS, XYZ, โมเดลจาก Claude)"><span aria-hidden="true">＋</span><span class="lbl">นำเข้าโมเดล</span></button>
      <div class="floor-nav" id="ftabs"></div>
    </div>
    <div class="ws-main">
      <aside class="ws-left ${(localStorage.getItem('ir3_left_collapsed') ?? (window.innerWidth < 760 ? '1' : '0')) === '1' ? 'collapsed' : ''}" id="left">
        <button class="ltoggle" id="lToggle" title="ซ่อน/แสดงรายการ ( [ )"></button>
        <div class="lhead"><h4><span class="seg lscope" id="lScope"><button type="button" data-scope="floor" class="${listScope() === 'floor' ? 'on' : ''}">โมเดลนี้</button><button type="button" data-scope="all" class="${listScope() === 'all' ? 'on' : ''}">ทั้งโครงการ</button></span><span class="muted" id="lcount"></span><button type="button" class="btn sm ghost edit-only lrenum" id="lRenum" title="ปิดช่องเลขที่หายไปหลังลบจุด โดยคงลำดับเดิม เช่น ลบจุด 21 แล้ว 22 → 21">⇅ รันเลขใหม่</button></h4>
          <div class="lrow"><input class="inp" id="lfilter" type="text" placeholder="${isTest() ? 'ค้นหารหัส / ชนิดการทดสอบ' : 'ค้นหาเลข / หัวข้อ'}">
          <select class="inp" id="lsort" title="การเรียงรายการ">${(isTest()
            ? [['no', 'เรียงตามรหัส'], ['test', 'จัดกลุ่มตามการทดสอบ']]
            : [['no', 'เรียงตามเลข'], ['cat', 'จัดกลุ่มตามหมวดงาน'], ['title', 'จัดกลุ่มตามหัวข้อ'], ['model', 'จัดกลุ่มตามโมเดล / พื้นที่'], ['level', 'จัดกลุ่มตามชั้น']]).map(([v, l]) => `<option value="${v}" ${listSort() === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>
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
    if (!fmt || fmt === 'word' || fmt === 'pdf') { const r = await import('./report.js'); r.setSnapshotter(reportSnap); r.exportDialog(S.project.id, fmt || 'word'); return; }
    const { exportDialog } = await import('./export3d.js');
    exportDialog(S.project.id, fmt, snapshotFn);
  };
  $('#btnExport').onclick = () => openExport();
  $('#btnExportMenu').onclick = async (e) => {
    const anchor = e.currentTarget;
    const { EXPORT_FORMATS } = await import('./export3d.js');
    const { EXPORT_FORMATS: RF } = await import('./report.js');
    dropdown(anchor, [...RF, ...EXPORT_FORMATS].map(f => ({
      html: `<span class="fmt-ic" style="background:${f.color}">${f.icon}</span><span class="fmt-txt">${esc(f.label)}<small>${esc(f.desc)}</small></span>`,
      fn: () => openExport(f.id),
    })).concat([{
      html: `<span class="fmt-ic" style="background:#0369a1">◉</span><span class="fmt-txt">ภาพมุมมองนี้ (.png)<small>ภาพโมเดลตามมุมกล้องปัจจุบัน พร้อมหมุด</small></span>`,
      fn: () => openExport('view'),
    }, {
      html: `<span class="fmt-ic" style="background:#2e368e">✎</span><span class="fmt-txt">แบบฟอร์มจดข้อมูลหน้างาน (พิมพ์ / PDF)<small>Rebound · UPV · Hardness · ระดับ · Total Station · Contour</small></span>`,
      fn: async () => { const { fieldFormsDialog } = await import('./fieldforms.js'); fieldFormsDialog({ project: P(), floors: S.floors, tests: S.tests }, S.floorId); },
    }, '-', {
      html: `<span class="fmt-ic" style="background:#0f766e">T</span><span class="fmt-txt">ผลทดสอบ (Word / Excel / CSV)<small>ตารางผลแยกตามชนิดการทดสอบ พร้อมเกณฑ์</small></span>`,
      fn: () => openExport('tests'),
    }, {
      html: `<span class="fmt-ic" style="background:#7c3aed">▦</span><span class="fmt-txt">ภาพ Dashboard (.png)<small>ภาพรวมโครงการ 1 หน้า สำหรับนำเสนอ</small></span>`,
      fn: () => openExport('dashboard'),
    }]));
  };
  sync.renderStatus();
  if ($('#btnAuth')) $('#btnAuth').onclick = () => {
    const rerender = async () => { const cam = S.viewer?.getCam(); renderShell(); await loadModels(false); if (cam) S.viewer.setCam(cam, false); if (S.mode === 'overview') renderDash(); };
    if (canEdit()) { sync.logout(); S.tool = 'select'; if (sync.REMOTE) { location.hash = '#/'; return; } rerender(); }
    else editLogin(rerender);
  };
  $('#btnMore').onclick = (e) => dropdown(e.currentTarget, [
    ...(canEdit() ? [
      { label: '✎ แก้ไขข้อมูลโครงการ', fn: () => projectDialog(P(), () => { renderTitle(); refreshAll(); }) },
      { label: '#  เรียงเลขลำดับใหม่ทั้งโครงการ (1…n)', fn: renumber },
      { label: '🔑 จัดการรหัสผ่าน', fn: () => keysDialog() },
      ...(sync.REMOTE ? [{ label: '👁 ลิงก์ให้ลูกค้าดู (ดูได้เฉพาะโครงการนี้)', fn: () => clientLinksDialog(P()) }] : []),
      { label: '⤒ นำเข้ารายการเข้าโครงการนี้ (ไฟล์ .json)', fn: importItems },
      ...importBatches().map(b => ({ label: `↶ ลบชุดที่นำเข้า “${b.name}” (${b.n} รายการ)`, fn: () => removeBatch(b) })),
      '-'] : []),
    { label: `👤 ชื่อผู้บันทึก: ${localStorage.getItem('ir3_user') || '(ยังไม่ได้ตั้ง)'}`, fn: async () => { const n = await promptBox('ชื่อผู้บันทึก', localStorage.getItem('ir3_user') || '', { label: 'ใช้แสดงในหน้าภาพรวมว่าใครบันทึกจุดไหน' }); if (n) { localStorage.setItem('ir3_user', n); toast('บันทึกชื่อแล้ว', 'ok'); } } },
    { label: '📐 รอยร้าวจากระบบบันทึกพิกัด (Total Station) — วางบนโมเดล / สร้างเส้นรอยร้าว', fn: tscDialog },
    { label: '📐 เตรียมข้อมูลกล้องไว้ใช้หน้างาน (ใช้ได้แม้ไม่มีสัญญาณ)', fn: async () => { toast('กำลังดึงโปรแกรมและข้อมูลกล้อง…'); try { const m = await import('./tscm.js'); await m.prepare(P()); } catch (e) { toast('เตรียมไม่สำเร็จ: ' + e.message, 'error', 5000); } } },
    { label: '⤓ ส่งออกแพ็กข้อมูล / สำรอง (.zip)', fn: async () => { const { exportDialog } = await import('./export3d.js'); exportDialog(P().id, 'pack', snapshotFn); } },
    '-',
    { html: `<span class="wm-ver">ℹ Inspect Recorder 3D ${esc(verText())}</span>`, fn: () => false },
  ]);
  $('#lfilter').oninput = (e) => { S.filter = e.target.value; renderList(); };
  $$('#lScope [data-scope]').forEach(b => b.onclick = () => {
    try { localStorage.setItem('ir3_list_scope', b.dataset.scope); } catch { /* */ }
    $$('#lScope button').forEach(x => x.classList.toggle('on', x === b)); renderList();
  });
  $('#lsort').onchange = (e) => { try { localStorage.setItem(isTest() ? 'ir3_list_sort_t' : 'ir3_list_sort', e.target.value); } catch { /* */ } renderList(); };
  $('#lToggle').onclick = toggleLeft;
  if ($('#lRenum')) $('#lRenum').onclick = closeNumberGaps;
  renderTitle();
  setupCanvas();
  renderTools();
  $('#btnWin').onclick = (e) => windowMenu(e.currentTarget);
  document.removeEventListener('keydown', onKey);
  document.addEventListener('keydown', onKey);
}

// ---- items prepared outside the app (e.g. crack lines from Total Station readings) added to this project
// file: { format:'ir3-items', batch:'name', items:[{ floor:'<model id or name>', shape:'point'|'line'|'area', pts:[[x,y,z]…] (model frame, m), type, data, member, no? }] }
async function importItems() {
  const [file] = await pickFiles({ accept: '.json' }); if (!file) return;
  let j; try { j = JSON.parse(await file.text()); } catch { toast('อ่านไฟล์ไม่ได้', 'error'); return; }
  if (j?.format !== 'ir3-items' || !Array.isArray(j.items)) { toast('ไฟล์นี้ไม่ใช่ไฟล์รายการของ Inspect Recorder 3D', 'error', 5000); return; }
  const floorOf = (k) => S.floors.find(f => f.id === k) || S.floors.find(f => f.name === k) || (S.floors.length === 1 ? S.floors[0] : null);
  const ok = j.items.filter(it => floorOf(it.floor) && Array.isArray(it.pts) && it.pts.length);
  if (!ok.length) { toast('ไม่พบโมเดลที่ตรงกับรายการในไฟล์', 'error', 5000); return; }
  const name = j.batch || file.name.replace(/\.json$/i, '');
  if (!(await confirmBox(`นำเข้า ${ok.length} รายการ “${name}” เข้าโครงการนี้?${ok.length < j.items.length ? `\n(ข้าม ${j.items.length - ok.length} รายการที่ไม่พบโมเดล)` : ''}\nลบทั้งชุดได้ภายหลังที่เมนู ⋯ → ลบชุดที่นำเข้า`))) return;
  const p = P(), createdBy = await whoAmI(), batch = { id: uid(), name, at: Date.now() };
  for (const it of ok) {
    const d = { id: uid(), projectId: p.id, floorId: floorOf(it.floor).id, no: it.no && !S.defects.some(x => x.no === String(it.no)) ? String(it.no) : suggestNo(p, S.defects),
      shape: it.shape || (it.pts.length > 1 ? 'line' : 'point'), pts: it.pts.map(q => q.map(Number)), type: it.type || p.defaultType || 'structural',
      data: it.data || {}, photoIds: [], createdAt: Date.now(), createdBy, batch };
    if (it.member) d.member = it.member;
    autoSize(d);
    await db.put('defects', d); S.defects.push(d);
  }
  await touch(p);
  renderTabs(); renderList(); renderPins(); renderRight();
  toast(`นำเข้า ${ok.length} รายการแล้ว`, 'ok', 5000);
}
function importBatches() {
  const m = new Map();
  for (const d of S?.defects || []) if (d.batch?.id) { const b = m.get(d.batch.id) || { ...d.batch, n: 0 }; b.n++; m.set(d.batch.id, b); }
  return [...m.values()];
}
async function removeBatch(b) {
  const list = S.defects.filter(d => d.batch?.id === b.id);
  if (!(await confirmBox(`ลบ ${list.length} รายการในชุด “${b.name}” ออกจากโครงการ? (รูปที่แนบในรายการเหล่านี้จะถูกลบด้วย)`))) return;
  for (const d of list) { for (const ph of d.photoIds || []) { forgetUrl(ph); await db.delBlob(ph); } await db.del('defects', d.id); }
  S.defects = S.defects.filter(d => d.batch?.id !== b.id);
  if (S.selectedId && !S.defects.some(d => d.id === S.selectedId)) S.selectedId = null;
  await touch(P()); renderTabs(); renderList(); renderPins(); renderRight();
  toast(`ลบชุด “${b.name}” แล้ว`, 'ok');
}

async function setMode(m) {
  if (S.reshape) S.reshape = null;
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
  if (winState().list === 'off') { setWin({ list: 'open' }); l.classList.remove('collapsed'); try { localStorage.setItem('ir3_left_collapsed', '0'); } catch { /* */ } return; }
  const c = l.classList.toggle('collapsed');
  try { localStorage.setItem('ir3_left_collapsed', c ? '1' : '0'); } catch { /* */ }
  setTimeout(() => S.viewer?.resize(), 260);
}

// ---- "หน้าต่าง" menu: which bars are on screen. Kept per device.
//   list / right: 'on' | 'off'  (on = shown; the panel itself can still be folded with its own button)
const WIN_DEF = { list: 'on', right: 'on', rail: true, bar: true, floors: true, hint: true };
function winState() { try { return { ...WIN_DEF, ...JSON.parse(localStorage.getItem('ir3_win') || '{}') }; } catch { return { ...WIN_DEF }; } }
function winClasses(W = winState()) {
  return [W.list === 'off' && 'win-nolist', W.right === 'off' && 'win-noright', !W.rail && 'win-norail', !W.bar && 'win-nobar', !W.floors && 'win-nofloors', !W.hint && 'win-nohint', rightMini() && 'win-rmini'].filter(Boolean).join(' ');
}
const rightMini = () => localStorage.getItem('ir3_right_mini') === '1';
function applyWin() {
  const ws = $('.ws'); if (!ws) return;
  ['win-nolist', 'win-noright', 'win-norail', 'win-nobar', 'win-nofloors', 'win-nohint', 'win-rmini'].forEach(c => ws.classList.remove(c));
  winClasses().split(' ').filter(Boolean).forEach(c => ws.classList.add(c));
  setTimeout(() => S.viewer?.resize(), 260);
}
function setWin(patch) {
  try { localStorage.setItem('ir3_win', JSON.stringify({ ...winState(), ...patch })); } catch { /* */ }
  applyWin();
}
function setRightMini(v) { try { localStorage.setItem('ir3_right_mini', v ? '1' : '0'); } catch { /* */ } applyWin(); }
function windowMenu(anchor) {
  const W = winState(), L = $('#left');
  const leftShown = W.list !== 'off' && !L?.classList.contains('collapsed');
  const it = (on, label, key, fn) => ({ html: `<span class="wm-box ${on ? 'on' : ''}">${on ? '✓' : ''}</span><span class="wm-txt">${label}</span>${key ? `<kbd class="wm-key">${key}</kbd>` : ''}`, fn });
  const preset = (w, leftCollapsed, rmini) => () => {
    try { localStorage.setItem('ir3_win', JSON.stringify({ ...WIN_DEF, ...w })); localStorage.setItem('ir3_left_collapsed', leftCollapsed ? '1' : '0'); } catch { /* */ }
    L?.classList.toggle('collapsed', leftCollapsed); setRightMini(rmini);
  };
  dropdown(anchor, [
    { html: '<span class="wm-head">แถบที่แสดงบนหน้าจอ</span>', fn: () => false },
    it(leftShown, 'รายการ<small>แผงซ้าย ย่อได้ด้วยปุ่ม ◀ ที่ขอบแผง</small>', '[', () => { if (leftShown) setWin({ list: 'off' }); else { setWin({ list: 'on' }); L?.classList.remove('collapsed'); try { localStorage.setItem('ir3_left_collapsed', '0'); } catch { /* */ } } }),
    it(W.right !== 'off' && !rightMini(), 'รายละเอียดรายการ<small>แผงขวา เปิดเองเมื่อเลือกรายการ ย่อได้ด้วยปุ่ม ▶</small>', ']', () => { if (W.right !== 'off' && !rightMini()) setWin({ right: 'off' }); else { setRightMini(false); setWin({ right: 'on' }); } }),
    it(W.rail, 'แถบเครื่องมือ<small>เลือก ปักจุด พื้นที่ เส้น</small>', '', () => setWin({ rail: !W.rail })),
    it(W.floors, 'แถบโมเดล<small>สลับโมเดล / พื้นที่ และนำเข้าโมเดล</small>', '', () => setWin({ floors: !W.floors })),
    it(W.bar, 'แถบมุมมองด้านล่าง<small>การแสดงผล มุมมอง ตัดระดับ ทีละชั้น</small>', '', () => setWin({ bar: !W.bar })),
    it(W.hint, 'คำแนะนำขั้นตอน<small>บอกว่าต้องคลิกอะไรต่อ และเลขถัดไป</small>', '', () => setWin({ hint: !W.hint })),
    '-',
    { html: '<span class="wm-head">ชุดหน้าจอสำเร็จรูป</span>', fn: () => false },
    { label: '▣ ครบทุกแถบ', fn: preset({}, false, false) },
    { label: '◱ เน้นโมเดล — ย่อแผงซ้ายและขวา', fn: preset({ hint: false }, true, true) },
    { label: '☰ ตรวจทาน — เปิดรายการและรายละเอียด ซ่อนเครื่องมือ', fn: preset({ rail: false, hint: false }, false, false) },
  ]);
}

function renderTitle() {
  const p = P();
  $('#pname').textContent = p.name;
  const nm = p.numbering === 'auto' ? 'รันเลขอัตโนมัติ' : 'กำหนดเลขเอง';
  $('#psub').textContent = [p.code, p.client, p.location, nm].filter(Boolean).join(' • ');
  S.root.firstElementChild.style.setProperty('--accent', p.accent);
}

function refreshAll() { renderTabs(); renderList(); renderPins(); renderRight(); renderContour3d(); if (S.mode === 'overview') renderDash(); }

async function renumber() {
  if (P().numbering === 'manual' && !(await confirmBox('เรียงเลขใหม่เป็น 1…n ตามลำดับโมเดลและเลขเดิม? เลขที่กำหนดเองไว้จะถูกแทนที่'))) return;
  await renumberAll(P(), S.floors, S.defects);
  await touch(P());
  refreshAll();
  toast('เรียงเลขลำดับใหม่แล้ว', 'ok');
}

// "รันเลขใหม่": close the gaps left by deleted pins (defects: number; tests: each test's code), order kept.
// Never automatic — a deleted pin's number may be reused on purpose for a replacement pin.
async function closeNumberGaps() {
  if (!canEdit()) return;
  const test = isTest();
  const items = test ? S.tests : S.defects;
  const values = test ? items.flatMap(st => Object.values(st.codes || {}).concat(Object.keys(st.codes || {}).length ? [] : [st.code])) : items.map(d => d.no);
  const map = compactNumbers(values);
  const dups = dupNumbers(values);
  const dupTxt = dups.size ? `\n\nมีเลขซ้ำ ${dups.size} เลข (${[...dups].slice(0, 6).join(', ')}${dups.size > 6 ? ' …' : ''}) — คงไว้ตามเดิม แก้เองได้ที่ช่องเลขของจุดนั้น` : '';
  if (!map.size) { toast(`เลข${test ? 'รหัส' : 'ลำดับ'}เรียงต่อกันอยู่แล้ว ไม่มีช่องว่าง${dups.size ? ` • มีเลขซ้ำ ${dups.size} เลข` : ''}`, dups.size ? 'error' : 'ok', 4000); return; }
  const pairs = [...map].sort((a, b) => naturalCmp(a[0], b[0]));
  const ex = pairs.slice(0, 10).map(([a, b]) => `${a} → ${b}`).join(', ') + (pairs.length > 10 ? ` และอีก ${pairs.length - 10}` : '');
  if (!(await confirmBox(`รันเลขใหม่ทั้งโครงการ (${test ? 'จุดทดสอบ' : 'ความเสียหาย'}) โดยคงลำดับเดิม — เลขจะเปลี่ยน ${pairs.length} เลข\n${ex}${dupTxt}`))) return;
  let n = 0;
  for (const it of items) {
    let changed = false;
    if (test) {
      for (const [k, c] of Object.entries(it.codes || {})) { const nv = map.get(String(c).trim()); if (nv) { it.codes[k] = nv; changed = true; } }
      const ids = Object.keys(it.tests || {});
      const nc = ids.length ? it.codes[ids[0]] : map.get(String(it.code).trim());
      if (nc && nc !== it.code) { it.code = nc; changed = true; }
    } else {
      const nv = map.get(String(it.no).trim()); if (nv) { it.no = nv; changed = true; }
    }
    if (changed) { it.updatedAt = Date.now(); await db.put('defects', it); n++; }
  }
  await touch(P());
  refreshAll();
  toast(`รันเลขใหม่แล้ว ${n} จุด`, 'ok');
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
    ${S.floors.length > 1 ? `<span class="seg area-seg" title="หลายพื้นที่ในโครงการเดียว: ดูทุกโมเดลตามตำแหน่งในอาคาร หรือดูทีละพื้นที่"><button data-solo="0" class="${isSolo() ? '' : 'on'}${unplaced().length === S.floors.length ? ' locked' : ''}" title="${unplaced().length === S.floors.length ? 'ยังไม่มีโมเดลที่กรอกพิกัดจุดอ้างอิง 2 จุด' : unplaced().length ? `แสดง ${S.floors.length - unplaced().length} จาก ${S.floors.length} โมเดล (เฉพาะที่กรอกพิกัดจุดอ้างอิงแล้ว)` : 'ดูทุกโมเดลตามตำแหน่งในอาคาร'}">${unplaced().length === S.floors.length ? '🔒 ' : ''}ทุกพื้นที่${unplaced().length && unplaced().length < S.floors.length ? ` (${S.floors.length - unplaced().length}/${S.floors.length})` : ''}</button><button data-solo="1" class="${isSolo() ? 'on' : ''}">เฉพาะพื้นที่นี้</button></span>${unplaced().length && unplaced().length < S.floors.length ? `<button class="btn sm ghost" data-unpl title="โมเดลที่ยังไม่กรอกพิกัดจุดอ้างอิง จะไม่แสดงใน “ทุกพื้นที่”">ยังไม่กำหนดพิกัด ${unplaced().length} โมเดล</button>` : ''}` : ''}
  </div>`);
  $$('[data-solo]', el).forEach(b => b.onclick = () => {
    if (b.dataset.solo === '0') {
      const ok = S.floors.filter(x => placedOk(x));
      if (!ok.length) { needPlaceDialog(); return; }
      if (!placedOk(curFloor())) { S.floorId = ok[0].id; toast(`“${f.name}” ยังไม่ได้กำหนดพิกัดจุดอ้างอิง จึงไม่แสดงในมุมมองทุกพื้นที่ — เลือก “${ok[0].name}” แทน`, 'info', 6000); }
    }
    setSolo(b.dataset.solo === '1');
  });
  $('[data-unpl]', el)?.addEventListener('click', needPlaceDialog);
  $('.fprev', el).onclick = () => stepFloor(-1);
  $('.fnext', el).onclick = () => stepFloor(1);
  $('.fpick', el).onclick = (e) => floorPicker(e.currentTarget);
  $('.fpick', el).ondblclick = () => { if (canEdit()) renameFloor(f); };
  $('.fmenu', el).onclick = (e) => dropdown(e.currentTarget, [
    { label: '⤢ ซูมให้เห็นทั้งโมเดลนี้', fn: () => fitModel(f) },
    { label: f.visible === false ? '👁 แสดงโมเดลนี้' : '🚫 ซ่อนโมเดลนี้', fn: () => toggleVisible(f) },
    { label: 'ⓘ ข้อมูลไฟล์โมเดล', fn: () => modelInfo(f) },
    ...((f.marks || []).length ? [{ label: marksShown() ? '🏷 ซ่อนป้ายรอบโมเดล (ผนัง / ทางเดิน…)' : '🏷 แสดงป้ายรอบโมเดล (ผนัง / ทางเดิน…)', fn: () => { try { localStorage.setItem('ir3_marks', marksShown() ? '0' : '1'); } catch { /* */ } renderMarks(); } }] : []),
    ...(S.floors.length > 1 ? [{ label: localStorage.getItem('ir3_mlabels') === '0' ? '🏷 แสดงป้ายชื่อโมเดลในภาพรวม' : '🏷 ซ่อนป้ายชื่อโมเดลในภาพรวม', fn: () => { try { localStorage.setItem('ir3_mlabels', localStorage.getItem('ir3_mlabels') === '0' ? '1' : '0'); } catch { /* */ } renderModelLabels(); } }] : []),
    ...(canEdit() ? [
      '-',
      { label: '✎ เปลี่ยนชื่อโมเดล', fn: () => renameFloor(f) },
      { label: '⚙ หน่วย / แกนตั้ง / ตำแหน่ง', fn: () => modelSettings(f) },
      { label: `🏷 ป้ายรอบโมเดล (ผนังอาคาร / ทางเดิน / ชั้นวางข้างเคียง)${(f.marks || []).length ? ` · ${f.marks.length} ป้าย` : ''}…`, fn: () => marksDialog(f) },
      { label: '⟳ แทนที่ด้วยไฟล์รุ่นใหม่ (หมุดเดิมอยู่ครบ)', fn: () => replaceModel(f) },
      { label: '📍 วางตำแหน่งด้วยพิกัดที่ทราบ (กริด / ระดับชั้น) — สำหรับพื้นที่ที่ไม่ซ้อนกับโมเดลอื่น', fn: () => startKnownPlace(f) },
      ...(S.floors.length > 1 ? [{ label: '⌖ จัดตำแหน่งให้ตรงกับโมเดลอื่น (จับคู่ 2 จุด — โมเดลที่ซ้อนกัน)', fn: () => startAlign(f) }] : []),
      ...(i > 0 ? [{ label: '↑ ย้ายลำดับขึ้น', fn: () => moveFloor(f, -1) }] : []),
      ...(i < S.floors.length - 1 ? [{ label: '↓ ย้ายลำดับลง', fn: () => moveFloor(f, 1) }] : []),
      '-',
      { label: '🗑 ลบโมเดลนี้', danger: true, fn: () => deleteFloor(f) },
    ] : []),
  ]);
  box.appendChild(el);
  renderModelLabels();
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
// one area: only the current model · all areas: only models tied to the project frame (2 reference points)
const viewRec = (f) => ({ ...f, unitScale: UNITS[f.unit || 'm']?.[1] || 1, visible: S?.floors?.length > 1 ? (isSolo() ? f.id === S.floorId : f.visible !== false && placedOk(f)) : f.visible !== false });

function selectFloor(id, fit = false) {
  if (S.reshape) S.reshape = null;
  const was = S.floorId;
  if (was !== id && S.level) { S.level = null; S.cut = null; S.cutLo = null; S.viewer?.setCut(null); }
  S.floorId = id;
  if (S.floors.length > 1 && was !== id) {
    const wasSolo = localStorage.getItem(soloKey()) === '1' || !placedOk(S.floors.find(x => x.id === was));
    applyVisibility(); updateCutRange();
    if (isSolo() || wasSolo) fit = true;
  }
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
async function saveModel(f) { const rec = { ...f }; delete rec.visible; await db.put('floors', rec); await touch(P()); setBaseShift(S.floors); renderModelLabels(); }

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
  setBaseShift(S.floors);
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
  // a model file picked together with its *-info.json gets the info's surroundings tags
  const infos = {};
  for (const f of files) if (/info\.json$/i.test(f.name)) { try { infos[f.name.replace(/-?info\.json$/i, '').toLowerCase()] = JSON.parse(await f.text()); } catch { /* */ } }
  for (const file of files) {
    if (/info\.json$/i.test(file.name)) continue;
    if (/\.zip$/i.test(file.name)) { await importZip(file); continue; }
    const info = infos[file.name.replace(/\.[^.]+$/, '').toLowerCase()] || (Object.keys(infos).length === 1 && files.filter(x => !/info\.json$/i.test(x.name)).length === 1 ? Object.values(infos)[0] : null);
    await importOne(file, info ? { info } : {});
  }
}
// .zip holding a model file (+ optional *-info.json, e.g. a Performax rack model)
async function importZip(file) {
  setLoading(`กำลังเปิด “${file.name}”…`);
  try {
    await loadScript('vendor/jszip.min.js');
    const zip = await JSZip.loadAsync(file);
    const names = Object.keys(zip.files).filter(n => !zip.files[n].dir && !/(^|\/)(__MACOSX|\.)/.test(n));
    const infoName = names.find(n => /info\.json$/i.test(n));
    let info = null; if (infoName) { try { info = JSON.parse(await zip.file(infoName).async('string')); } catch { /* */ } }
    const models = names.filter(n => n !== infoName && !/\.(csv|md|txt|pdf|png|jpe?g)$/i.test(n) && (!/\.json$/i.test(n) || /\.c3d\.json$/i.test(n)) && detectFormat(n));
    setLoading(null);
    if (!models.length) { toast(`ไม่พบไฟล์โมเดลใน “${file.name}”`, 'error', 5000); return; }
    for (const n of models) {
      const base = n.split('/').pop();
      const f = new File([await zip.file(n).async('blob')], base);
      await importOne(f, info ? { info, name: models.length === 1 && info.rack_name ? `Rack ${info.rack_name}` : undefined } : {});
    }
  } catch (e) { setLoading(null); console.error(e); toast('เปิดไฟล์ zip ไม่ได้: ' + e.message, 'error', 6000); }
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
    if (preset.info) { const mk = marksFromInfo(preset.info, f); if (mk.length) f.marks = mk; }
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
    if (S.floors.length > 1) toast('ถ้าเป็นอีกพื้นที่ของอาคาร ใช้เมนู “⋮ จัดการโมเดล → วางตำแหน่งด้วยพิกัดที่ทราบ” · ถ้าซ้อนกับโมเดลเดิม ใช้ “จัดตำแหน่งให้ตรงกับโมเดลอื่น”', 'info', 7000);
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
  const to = A.pts[1].modelId; if (to && to !== f.id) f.ref = { kind: 'align', to, at: Date.now() };
  endAlign();
  await saveModel(f);
  S.viewer.updateModel(viewRec(f));
  applyVisibility(); renderTabs();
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
  let all = scopeItems();
  if (S.level && listScope() === 'floor') all = all.filter(d => levelOf(d)?.id === S.level);
  const wide = listScope() === 'all';
  const dups = dupNumbers(S.defects.map(d => d.no));
  $('#lcount').innerHTML = esc(`${all.length} จุด${wide ? ` • ${new Set(all.map(d => d.floorId)).size} โมเดล` : ''}`) + (dups.size ? ` <span class="dupnote" title="${esc([...dups].join(', '))}">• เลขซ้ำ ${dups.size}</span>` : '');
  const q = S.filter.trim().toLowerCase();
  const list = all.filter(d => !q || `${d.no} ${defectTitle(P(), d)} ${wide ? floorName(d.floorId) : ''}`.toLowerCase().includes(q))
    .sort((a, b) => naturalCmp(a.no, b.no));
  box.innerHTML = '';
  const mode = listSort();
  const catOrder = (d, k) => (k === 'งานโครงสร้าง' ? 0 : /ระบบ|ไฟฟ้า|สุขาภิบาล|ประปา|ปรับอากาศ|อัคคีภัย|ลิฟต์/.test(k) ? 1 : k === 'ไม่ระบุหมวดงาน' ? 3 : 2);
  const groups = mode === 'cat' ? groupList(list, workCat, (d, k) => k, catOrder)
    : mode === 'title' ? groupList(list, (d) => groupKey(P(), d), (d) => defectTitle(P(), d))
    : mode === 'model' ? groupList(list, (d) => d.floorId, (d) => floorName(d.floorId) || 'ไม่ระบุโมเดล', (d) => S.floors.findIndex(f => f.id === d.floorId))
    : mode === 'level' ? groupList(list, (d) => d.floorId + '|' + (levelOf(d)?.id || ''), (d) => `${wide ? floorName(d.floorId) + ' · ' : ''}${levelOf(d)?.name || 'ยังไม่กำหนดระดับชั้น'}`, (d) => S.floors.findIndex(f => f.id === d.floorId) * 1000 + (levelOf(d) ? levelsOf(S.floors.find(f => f.id === d.floorId)).findIndex(l => l.id === levelOf(d).id) : 999))
      : [{ label: '', items: list }];
  for (const g of groups) {
    if (g.label) groupHead(box, g);
  for (const d of g.items) {
    const tpl = tplOf(d);
    const col = defectColor(P(), d);
    const elf = fieldByRole(tpl, 'element'), sf = fieldByRole(tpl, 'severity');
    const meta = [wide ? floorName(d.floorId) : '', [levelOf(d)?.name, isOverhead(d) ? '⬆ เหนือศีรษะ' : ''].filter(Boolean).join(' '), elf && d.data?.[elf.key], sf && d.data?.[sf.key], d.photoIds?.length ? `📷 ${d.photoIds.length}` : ''].filter(Boolean).join(' • ');
    const it = h(`<div class="ditem ${d.id === S.selectedId ? 'on' : ''}">
      <span class="badge ${d.shape !== 'point' ? 'area' : ''} ${dups.has(normNo(d.no)) ? 'dup' : ''}" style="background:${col};color:${textOn(col)}" ${dups.has(normNo(d.no)) ? 'title="เลขซ้ำกับจุดอื่น"' : ''}>${esc(d.no)}</span>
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
  const tdups = dupNumbers(S.tests.flatMap(st => Object.values(st.codes || {})));
  $('#lcount').innerHTML = esc(`${all.length} จุด${wide ? ` • ${new Set(all.map(d => d.floorId)).size} โมเดล` : ''}`) + (tdups.size ? ` <span class="dupnote" title="${esc([...tdups].join(', '))}">• รหัสซ้ำ ${tdups.size}</span>` : '');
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
      <div class="txt"><div class="t1">${esc(stationLabel(d))}${Object.values(d.codes || {}).some(c => tdups.has(normNo(c))) ? ' <span class="dupnote">รหัสซ้ำ</span>' : ''}${meta ? ` <span class="t2" style="font-weight:400">${esc(meta)}</span>` : ''}</div><div class="tchips">${stationChips(P(), d)}</div></div></div>`);
    it.onclick = () => openItem(d);
    box.appendChild(it);
  }
  }
  if (!all.length) box.appendChild(h(`<div class="muted" style="font-size:13px;padding:10px">${S.floors.length ? wide ? 'ยังไม่มีจุดทดสอบในโครงการนี้' : 'ยังไม่มีจุดทดสอบในโมเดลนี้ เลือกเครื่องมือ “ปักจุดทดสอบ” ด้านล่าง' : ''}</div>`));
  const on = $('.ditem.on', box);
  if (on) on.scrollIntoView({ block: 'nearest' });
}

// ===================================================================== tools
function renderTools() {
  const bar = $('#tools');
  const tool = (id, label, key) => `<button class="tool ${S.tool === id ? 'on' : ''}" data-tool="${id}" title="${esc(TOOL_HINT[id])}">${ICON[id]}<span>${label}</span><kbd>${key}</kbd></button>`;
  const views = `
    <span class="seg vseg" id="vSeg"><button data-view="iso" title="มุมมอง 3 มิติ (1)">3D</button><button data-view="top" title="มองจากด้านบน (2)">บน</button><button data-view="front" title="มองจากทิศใต้ (3)">หน้า</button><button data-view="side" title="มองจากทิศตะวันออก (4)">ข้าง</button></span>
    <button class="tool tog ${S.cut != null && !S.level ? 'on' : ''} mob-hide" id="tCut" title="ตัดโมเดลตามระดับความสูง เพื่อดูด้านใน">${ICON.cut}<span>ตัดระดับ</span><kbd>X</kbd></button>
    <button class="tool ${S.level ? 'on' : ''}" id="tLevel" title="เปิดดูทีละชั้น (ตัดบนและล่าง) แล้วปักจุดบนพื้นชั้นนั้นได้">${ICON.layers}<span>${S.level ? esc(curLevel()?.name || 'ทีละชั้น') : 'ทีละชั้น'}</span><kbd>N</kbd></button>
    <span class="cutbox" id="cutBox" style="${S.cut != null ? '' : 'display:none'}"><input type="range" id="cutR" step="0.05"><b id="cutV"></b></span>
    <button class="tool" id="tViews" title="มุมมองที่บันทึกไว้">${ICON.cam}<span>มุมมอง ▾</span></button>
    ${ctPlaced() ? `<button class="tool tog ${ctShown() ? 'on' : ''}" id="tCt" title="แสดง/ซ่อนผิวระดับและเส้นชั้นความสูง (Contour) บนโมเดล · คลิกบนผิวเพื่ออ่านค่าระดับ"><span class="ct-ic">〰</span><span>Contour</span><kbd>G</kbd></button>` : ''}`;
  const rail = $('#rail') || h('<nav></nav>');
  const viewBtn = `<button class="tool" id="tViewMenu" title="ตัวเลือกการแสดงผล">${ICON.label}<span>การแสดงผล ▾</span></button>`;
  if (!canEdit()) {
    rail.innerHTML = tool('select', 'หมุน/ดู', 'V');
    bar.innerHTML = `${viewBtn}<span class="tsep"></span>${views}
      <span class="hint" style="margin-left:10px">โหมดดูอย่างเดียว — กด “🔒 เข้าสู่ระบบ” ด้านบนเพื่อแก้ไข</span>`;
  } else {
    const opts = `<span class="rsep"></span>
      <button class="tool sm ${S.confirm ? 'on' : ''}" id="tConfirm" title="ให้กดยืนยันก่อนปักทุกครั้ง (กันกดผิด) — K">${ICON.check}<span>ยืนยันก่อนปัก</span></button>
      <button class="tool sm ${S.overhead ? 'on' : ''}" id="tOver" title="จุดใหม่เป็นความเสียหายเหนือศีรษะ (ท้องพื้น/ท้องคาน) — คลิกที่พื้นด้านล่างได้ ระบบย้ายขึ้นไปที่ท้องพื้นเหนือจุดนั้นให้ — U">${ICON.up}<span>เหนือศีรษะ</span></button>
      ${isTest() ? '' : `<button class="tool sm ${S.copyPrev ? 'on' : ''}" id="tCopy" title="จุดใหม่คัดลอกรายละเอียด (ไม่รวมรูป) จากจุดล่าสุด — C">${ICON.copy}<span>ใช้รายละเอียดเดิม</span></button>`}`;
    if (isTest()) {
      const set = (settingsOf(P()).lastSet || []).map(id => typeDef(P(), id)?.short).filter(Boolean);
      rail.innerHTML = `${tool('select', 'เลือก', 'V')}${tool('point', 'ปักจุด', 'P')}
        <button class="tool tset-btn" id="tSet" title="เลือกชนิดการทดสอบของจุดที่จะปัก (T)">${ICON.flask}<span class="tset-lbl">${esc(set.join(' + ') || 'ชนิด')} ▾</span></button>${opts}`;
      $('#tSet', rail).onclick = (e) => pickTypeSet(e.currentTarget, P(), () => { if (S.tool !== 'point') setTool('point'); else { renderTools(); updateHint(); } touch(P()); });
    } else {
      rail.innerHTML = `${tool('select', 'เลือก', 'V')}${tool('point', 'ปักจุด', 'P')}${tool('area', 'พื้นที่', 'A')}${tool('line', 'เส้น', 'R')}${opts}`;
    }
    bar.innerHTML = `${viewBtn}<span class="tsep"></span>${views}`;
    $$('[data-tool]', rail).forEach(b => b.onclick = () => setTool(b.dataset.tool));
    if ($('#tCopy', rail)) $('#tCopy', rail).onclick = () => { S.copyPrev = !S.copyPrev; renderTools(); };
    $('#tConfirm', rail).onclick = toggleConfirm;
    $('#tOver', rail).onclick = toggleOverhead;
  }
  if (!canEdit()) $('[data-tool]', rail).onclick = () => setTool('select');
  $('#canvas')?.classList.toggle('aiming', canEdit() && S.tool === 'point');
  if ($('#tLevel')) $('#tLevel').onclick = (e) => levelMenu(e.currentTarget);
  $('#tViewMenu').onclick = (e) => viewMenu(e.currentTarget);
  $$('[data-view]', bar).forEach(b => b.onclick = () => S.viewer?.setView(b.dataset.view));
  $('#tCut').onclick = toggleCut;
  if ($('#tCt')) $('#tCt').onclick = toggleCt;
  $('#tViews').onclick = (e) => viewsMenu(e.currentTarget);
  const r = $('#cutR');
  r.oninput = () => { S.cut = +r.value; S.viewer?.setCut(S.cut, S.cutLo ?? null); $('#cutV').textContent = 'EL ' + elOf(S.cut).toFixed(2); renderPins(); };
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
  r.min = (S.cutLo != null ? S.cutLo + 0.3 : b.min.y).toFixed(2); r.max = (b.max.y + 0.05).toFixed(2);
  if (S.cut == null) r.value = r.max; else r.value = Math.min(Math.max(S.cut, b.min.y), b.max.y + 0.05);
  if (S.cut != null) $('#cutV').textContent = 'EL ' + elOf(+r.value).toFixed(2);
}
function toggleCut() {
  if (S.level) { setLevel(null); return; }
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

function toggleOverhead() {
  S.overhead = !S.overhead; try { localStorage.setItem('ir3_over', S.overhead ? '1' : '0'); } catch { /* */ }
  renderTools(); updateHint();
  toast(S.overhead ? `เปิด: จุดใหม่เป็นตำแหน่งเหนือศีรษะ — คลิกที่ท้องพื้น/ท้องคานโดยตรง หรือคลิกที่พื้นด้านล่าง ระบบจะย้ายขึ้นไปที่ท้องพื้นเหนือจุดนั้น${isTest() ? '' : ' • ใช้กับความเสียหายแบบตรวจสอบโครงสร้าง'}` : 'ปิด: จุดใหม่อยู่ที่ผิวที่คลิก', 'ok', 4500);
}
function toggleConfirm() { S.confirm = !S.confirm; try { localStorage.setItem('ir3_confirm', S.confirm ? '1' : '0'); } catch { /* */ } renderTools(); toast(S.confirm ? 'เปิด: ต้องกดยืนยันก่อนปักทุกครั้ง' : 'ปิด: ปักทันทีเมื่อคลิก'); }
function toggleOther() { S.showOther = !S.showOther; try { localStorage.setItem('ir3_show_other', S.showOther ? '1' : '0'); } catch { /* */ } renderTools(); renderPins(); }

function setTool(t) {
  if (!canEdit()) t = 'select';
  if (isTest() && t !== 'select') t = 'point';
  if (S.reshape && t !== S.reshape.to) S.reshape = null;
  cancelPending();
  if (S.align) endAlign();
  if (S.ctRef) endCtRefs();
  if (S.known) endKnownPlace();
  if (t !== 'select' && S.crackOnly) S.crackOnly = false;
  if (S.markAdd) endMarkAdd();
  if (S.tscPlace) endTscPlace();
  S.relocate = null;
  S.tool = t;
  S.draft = null; S.viewer?.setDraft([]);
  $('#canvas').className = 'ws-canvas tool-' + t;
  renderTools();
  renderPins();
  updateHint();
}

function updateHint() {
  const hint = $('#cHint');
  if (!hint) return;
  if (S.relocate) { showRelocateHint(); return; }
  if (S.reshape && S.floors.length) { const d0 = S.defects.find(x => x.id === S.reshape.id); hint.innerHTML = esc(`⇄ เปลี่ยนจุดที่ ${d0?.no ?? ''} เป็น${SHAPE_NAME[S.reshape.to]}: ${RESHAPE_HOW[S.reshape.to]}ตรงไหนก็ได้ (รูปเดิมแสดงจาง ๆ) • Esc ยกเลิก`) + (S.draft?.pts?.length >= (S.tool === 'line' ? 2 : 3) ? ' <button class="btn sm primary" id="hintDone">✓ จบ</button>' : ''); hint.style.display = ''; if ($('#hintDone')) $('#hintDone').onclick = () => finishDraft(); return; }
  if (!S.floors.length || S.tool === 'select') { hint.style.display = 'none'; return; }
  let t = TOOL_HINT[S.tool];
  if (isTest() && S.tool === 'point') {
    const ids = settingsOf(P()).lastSet || [];
    const nx = []; ids.forEach(id => nx.push(nextCode(P(), S.tests, typePrefix(P(), id), nx)));
    t = `คลิกบนผิวโมเดลเพื่อปักจุดทดสอบ (${ids.map(id => typeDef(P(), id)?.short).filter(Boolean).join(' + ')})  •  รหัสถัดไป: ${nx.join(' / ')}`;
  } else t += `  •  เลขถัดไป: ${suggestNo(P(), S.defects)}`;
  if (S.confirm) t += '  •  ต้องกดยืนยันก่อนปัก';
  if (S.overhead) t += '  •  ⬆ เหนือศีรษะ: คลิกพื้นด้านล่างได้ ระบบย้ายขึ้นท้องพื้นให้';
  hint.innerHTML = esc(t) + (S.draft?.pts?.length >= (S.tool === 'line' ? 2 : 3) ? ' <button class="btn sm primary" id="hintDone">✓ จบ</button>' : '');
  hint.style.display = '';
  if ($('#hintDone')) $('#hintDone').onclick = () => finishDraft();
}

// ===================================================================== viewer
function setupCanvas() {
  const c = $('#canvas');
  c.className = 'ws-canvas tool-' + S.tool;
  c.innerHTML = `<div class="v3d-host" id="v3d"></div>
    <div class="zoomer" id="zoomer" role="group" aria-label="ซูม">
      <button type="button" id="zIn" title="ซูมเข้า (+)" aria-label="ซูมเข้า"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>
      <button type="button" id="zOut" title="ซูมออก (−)" aria-label="ซูมออก"><svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button>
      <button type="button" id="zFit" class="zfit" title="ให้เห็นทุกโมเดล (F)" aria-label="พอดีจอ"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg></button>
    </div>
    <nav class="ws-rail" id="rail" aria-label="เครื่องมือ"></nav>
    <div class="reticle" id="reticle" aria-hidden="true"><i></i></div>
    <button class="btn primary reticle-go" id="reticleGo">⌖ ปักที่เป้า</button>
    <div class="canvas-hint" id="cHint" style="display:none"></div>
    <div class="pick-info" id="pickInfo" style="display:none"></div>
    <div class="canvas-empty" id="cEmpty" style="display:none"><div class="box"><h3>เริ่มจากนำเข้าโมเดล 3 มิติ</h3>
      <p class="muted">รองรับ GLB/glTF, IFC (จาก Revit), FBX, DAE/OBJ (จาก SketchUp), STL, PLY, LAS, XYZ/PTS (point cloud) และโมเดลโครงสร้างจาก Claude (.c3d.json)<br>โครงการหนึ่งมีได้หลายโมเดล เช่น โมเดลโครงสร้างซ้อนกับ point cloud</p>
      <button class="btn primary edit-only" id="emptyImport">＋ นำเข้าโมเดล</button></div></div>`;
  $('#emptyImport').onclick = importModels;
  $('#zIn').onclick = () => S.viewer?.zoomBy(0.75); $('#zOut').onclick = () => S.viewer?.zoomBy(1.33); $('#zFit').onclick = () => S.viewer?.setView('iso');
  // phone: aim with the centre reticle, then tap the button (a fingertip covers the spot it is tapping)
  $('#reticleGo').onclick = () => { const r = $('#v3d').getBoundingClientRect(); onCanvasClick({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 }); };
  S.viewer = new Viewer($('#v3d'), {
    lowPower: S.lowPower,
    onClick: onCanvasClick,
    onDblClick: onCanvasDbl,
    onHover: onCanvasHover,
    onPinClick: (id) => { if (S.reshape) return; if (S.tool === 'select' || !canEdit()) select(id === S.selectedId ? null : id); else select(id); },
    canDrag: (id, vi) => canEdit() && S.tool === 'select' && !!curItems().find(d => d.id === id) && (vi != null || curItems().find(d => d.id === id).shape === 'point'),
    onDrag: onPinDrag,
    onFrame: () => { if (S.pending) positionConfirm(); },
  });
  updateEmpty();
}
function updateEmpty() { const e = $('#cEmpty'); if (e) e.style.display = S.floors.length ? 'none' : ''; }

const itemLabel = (d) => (d.layer === 'test' ? stationLabel(d) : d.no);
// in a one-storey view an overhead item of that storey is drawn on its floor (the soffit is cut away), with a dashed frame
function shownPts(d, levelId) {
  if (!levelId || !isOverhead(d) || levelOf(d)?.id !== levelId) return d.pts;
  const l = levelsOf(S.floors.find(f => f.id === d.floorId)).find(x => x.id === levelId);
  return l ? d.pts.map(p => [p[0], l.y + 0.03, p[2]]) : d.pts;
}
function viewItem(d, faded = false) {
  const test = d.layer === 'test';
  const col = test ? levelColor(stationLevel(P(), d)) : defectColor(P(), d);
  return {
    id: d.id, floorId: d.floorId, shape: test ? 'point' : d.shape, pts: shownPts(d, S.level), kind: test ? 'test' : 'defect', over: isOverhead(d),
    label: itemLabel(d), color: col, textColor: test ? '#16202c' : textOn(col), sel: !faded && d.id === S.selectedId,
    noLabel: !S.showLabels, editVerts: canEdit() && S.tool === 'select', faded,
  };
}
function renderPins() {
  if (!S?.viewer || S.mode === 'overview') return;
  if (S.crackOnly && !isTest()) { S.viewer.setItems(curItems().filter(d => d.shape === 'line').map(d => { const sf = fieldByRole(tplOf(d), 'severity'); const v = { ...viewItem(d), bare: true }; if (!(sf && d.data?.[sf.key])) v.color = '#ffe600'; return v; }), []); renderDraft(); return; }
  let list = curItems().map(d => (S.reshape?.id === d.id ? { ...viewItem(d, true), ghost: true } : viewItem(d)));
  let other = S.showOther ? (isTest() ? S.defects : S.tests).map(d => viewItem(d, true)) : [];
  // pins hidden: keep the drawn lines / areas (cracks, zones), drop every pin badge
  if (S.hidePins) { list = list.map(x => ({ ...x, nopin: true })); other = other.map(x => ({ ...x, nopin: true })); }
  S.viewer.setItems(list, other);
  renderDraft();
}
// ================================================================ storeys: view one level at a time
// floor.levels = [{ id, name, y }] — y in the model's own frame (metres, y up)
const levelsOf = (f) => (f?.levels || []).slice().sort((a, b) => a.y - b.y);
const curLevel = () => levelsOf(curFloor()).find(l => l.id === S.level) || null;
function levelOf(d) {
  const f = S.floors.find(x => x.id === d.floorId), L = levelsOf(f);
  if (!L.length || !d.pts?.length) return null;
  const y = Math.min(...d.pts.map(p => +p[1]));
  if (isOverhead(d)) {
    // overhead (soffit / beam underside): the storey it was seen from = the level below it,
    // or the storey whose structure it is (the level above that) when the project counts it that way
    let i = -1; L.forEach((l, k) => { if (l.y < y - 0.1) i = k; });
    if (i < 0) return L[0];
    return overheadView(P()) === 'structure' && L[i + 1] ? L[i + 1] : L[i];
  }
  let r = null; for (const l of L) if (l.y <= y + 0.3) r = l;
  return r || L[0];
}
const levelCutMode = () => localStorage.getItem('ir3_levelcut') || 'plan';
function levelBand(f, l) {
  const L = levelsOf(f), i = L.findIndex(x => x.id === l.id), wy = (y) => S.viewer.toWorld(f.id, [0, y, 0]).y;
  const lo = wy(l.y) - 0.05, nxt = L[i + 1];
  const full = nxt ? wy(nxt.y) - 0.3 : S.viewer.modelBox(f.id).max.y + 0.05;
  return { lo, hi: levelCutMode() === 'full' ? full : Math.min(full, wy(l.y) + 1.5) };
}
function setLevel(l, view = true) {
  if (!l) { S.level = null; S.cut = null; S.cutLo = null; S.viewer?.setCut(null); }
  else { const b = levelBand(curFloor(), l); S.level = l.id; S.cut = b.hi; S.cutLo = b.lo; S.viewer.setCut(b.hi, b.lo); if (view) S.viewer.setView('top'); }
  renderTools(); updateCutRange(); renderPins(); renderList();
}
async function detectLevelsFor(f) {
  const ys = S.viewer.detectLevels(f.id);
  if (!ys.length) { toast('หาระดับชั้นจากโมเดลไม่ได้ — เพิ่มเองได้ที่ “จัดการระดับชั้น”', 'error', 6000); return; }
  const local = ys.map(y => +S.viewer.toLocal(f.id, new THREE.Vector3(0, y, 0))[1].toFixed(3));
  const old = levelsOf(f);
  f.levels = local.map((y, i) => old.find(o => Math.abs(o.y - y) < 0.3) || { id: uid(), name: `ชั้น ${i + 1}`, y });
  if (canEdit()) await saveModel(f);
  toast(`พบ ${local.length} ระดับ: ${local.map(y => elText(f, y)).join(', ')}${canEdit() ? '' : ' (ยังไม่บันทึก — ต้องเข้าสู่ระบบ)'}`, 'ok', 6000);
}
const elText = (f, y) => 'EL ' + (y + (f?.shift?.[2] || 0)).toFixed(2);
function levelsDialog(f) {
  const list = levelsOf(f).map(l => ({ ...l }));
  const body = h(`<div><p class="hint" style="margin:0 0 6px">ระดับพื้นของแต่ละชั้นในโมเดล “${esc(f.name)}” (ม. ในระบบพิกัดของโมเดล) — ใช้เปิดดูทีละชั้นและจัดกลุ่มรายการตามชั้น</p><div class="lmk-list"></div>
    <div class="ct3-row"><button class="btn sm" data-a="add">＋ เพิ่มระดับ</button><button class="btn sm ghost" data-a="auto">🔍 หาจากโมเดลอัตโนมัติ</button></div></div>`);
  const draw = () => {
    $('.lmk-list', body).innerHTML = list.length ? list.map((l, i) => `<div class="lmk-row"><input class="inp" data-n="${i}" value="${esc(l.name)}" placeholder="ชื่อชั้น"><input class="inp" data-y="${i}" value="${l.y}" inputmode="decimal" style="max-width:96px"><span class="muted">${esc(elText(f, +l.y || 0))}</span><button class="icon-btn" data-del="${i}" title="ลบ">🗑</button></div>`).join('') : '<p class="muted">ยังไม่มีระดับชั้น</p>';
    $$('[data-n]', body).forEach(el => el.oninput = () => { list[+el.dataset.n].name = el.value; });
    $$('[data-y]', body).forEach(el => el.oninput = () => { list[+el.dataset.y].y = parseFloat(el.value); });
    $$('[data-del]', body).forEach(el => el.onclick = () => { list.splice(+el.dataset.del, 1); draw(); });
  };
  draw();
  $('[data-a="add"]', body).onclick = () => { const top = list.length ? Math.max(...list.map(l => +l.y || 0)) + 3 : 0; list.push({ id: uid(), name: `ชั้น ${list.length + 1}`, y: +top.toFixed(3) }); draw(); };
  $('[data-a="auto"]', body).onclick = () => {
    const ys = S.viewer.detectLevels(f.id).map(y => +S.viewer.toLocal(f.id, new THREE.Vector3(0, y, 0))[1].toFixed(3));
    if (!ys.length) { toast('หาระดับชั้นจากโมเดลไม่ได้', 'error'); return; }
    const old = list.slice(); list.length = 0; ys.forEach((y, i) => list.push(old.find(o => Math.abs(o.y - y) < 0.3) || { id: uid(), name: `ชั้น ${i + 1}`, y })); draw();
  };
  modal({ title: 'ระดับชั้น', body, wide: true, actions: [{ label: 'ยกเลิก' }, { label: 'บันทึก', kind: 'primary', onClick: async () => {
    f.levels = list.filter(l => String(l.name).trim() && isFinite(+l.y)).map(l => ({ id: l.id, name: String(l.name).trim(), y: +l.y }));
    await saveModel(f); if (S.level && !curLevel()) setLevel(null); else if (S.level) setLevel(curLevel(), false); renderList(); toast('บันทึกระดับชั้นแล้ว', 'ok');
  } }] });
}
function levelMenu(anchor) {
  const f = curFloor(); if (!f) return;
  const L = levelsOf(f), mode = levelCutMode();
  dropdown(anchor, [
    ...(L.length ? L.slice().reverse().map(l => ({ label: `${S.level === l.id ? '✓ ' : ''}${l.name} · ${elText(f, l.y)}`, fn: () => setLevel(l) })) : [{ label: 'ยังไม่มีระดับชั้นในโมเดลนี้ — กด “หาระดับชั้นจากโมเดลอัตโนมัติ”', fn: () => detectLevelsFor(f) }]),
    ...(S.level ? [{ label: '✕ เลิกดูทีละชั้น (แสดงทุกชั้น)', fn: () => setLevel(null) }] : []),
    '-',
    { label: `${mode === 'plan' ? '✓ ' : ''}ตัดที่สูง 1.5 ม. จากพื้น (แบบแปลน)`, fn: () => { try { localStorage.setItem('ir3_levelcut', 'plan'); } catch { /* */ } if (curLevel()) setLevel(curLevel(), false); } },
    { label: `${mode === 'full' ? '✓ ' : ''}ตัดใต้พื้นชั้นถัดไป (เห็นทั้งชั้น)`, fn: () => { try { localStorage.setItem('ir3_levelcut', 'full'); } catch { /* */ } if (curLevel()) setLevel(curLevel(), false); } },
    ...(S.level ? [{ label: '⬇ มองจากด้านบน (แปลน)', fn: () => S.viewer.setView('top') }] : []),
    '-',
    { label: '🔍 หาระดับชั้นจากโมเดลอัตโนมัติ', fn: () => detectLevelsFor(f) },
    ...(canEdit() ? [{ label: '✎ จัดการระดับชั้น…', fn: () => levelsDialog(f) }] : []),
    ...(canEdit() ? [{ label: `⬆ นับจุดเหนือศีรษะเป็นของ: ${overheadView(P()) === 'structure' ? 'ชั้นโครงสร้างด้านบน' : 'ชั้นที่พบ'} (กดเพื่อสลับ)`, fn: async () => { const p = P(); p.overheadView = overheadView(p) === 'structure' ? 'found' : 'structure'; await touch(p); renderList(); renderPins(); renderRight(true); toast(p.overheadView === 'structure' ? 'จุดเหนือศีรษะนับเป็นของชั้นโครงสร้างด้านบน (ท้องพื้นของชั้นนั้น)' : 'จุดเหนือศีรษะนับเป็นของชั้นที่พบ (ชั้นที่ยืนมอง)', 'ok', 4000); } }] : []),
  ]);
}
// one menu for the display toggles (narrow screens)
function viewMenu(anchor) {
  dropdown(anchor, [
    { label: `${S.hidePins ? '☐' : '☑'} แสดงหมุด (H)`, fn: toggleHidePins },
    { label: `${S.showLabels ? '☑' : '☐'} ${isTest() ? 'แสดงรหัสบนหมุด' : 'แสดงเลขบนหมุด'} (L)`, fn: () => { S.showLabels = !S.showLabels; renderTools(); renderPins(); } },
    ...(isTest() ? [] : [{ label: `${S.crackOnly ? '☑' : '☐'} เฉพาะรอยร้าว (Y)`, fn: toggleCrackOnly }]),
    ...(ctPlaced() ? [{ label: `${ctShown() ? '☑' : '☐'} Contour (G)`, fn: toggleCt }] : []),
    '-',
    { label: `${S.cut != null && !S.level ? '☑' : '☐'} ตัดระดับ (X)`, fn: toggleCut },
    { label: '▤ ทีละชั้น… (N)', fn: () => levelMenu(anchor) },
    '-',
    ...(canEdit() ? [{ label: `${S.showOther ? '☑' : '☐'} ${isTest() ? 'แสดงจุดความเสียหายแบบจาง' : 'แสดงจุดทดสอบแบบจาง'} (O)`, fn: toggleOther }] : []),
    { label: `${S.lowPower ? '☑' : '☐'} โหมดประหยัด (ลดความละเอียด)`, fn: toggleEco },
  ]);
}
function toggleHidePins() {
  S.hidePins = !S.hidePins;
  try { localStorage.setItem('ir3_hidepins', S.hidePins ? '1' : '0'); } catch { /* */ }
  renderTools(); renderPins();
}
function toggleCrackOnly() {
  S.crackOnly = !S.crackOnly;
  if (S.crackOnly && S.tool !== 'select') setTool('select');
  renderTools(); renderPins();
  if (S.crackOnly && !curItems().some(d => d.shape === 'line')) toast('ยังไม่มีรายการแบบเส้น (รอยร้าว) ในโครงการนี้', 'info');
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
  el.innerHTML = `${m ? `<b>${esc(m.label || m.id)}</b>${m.mark && m.mark !== m.label ? ` • ${esc(m.mark)}` : ''}${m.prof ? ` • ${esc(m.prof)}` : ''}<br>` : ''}<span class="muted">${esc(f?.name || '')}</span> • ${fmtC(c)}${ctLevelText(hit)}`;
  el.style.display = '';
  showPickInfo.t = setTimeout(() => { el.style.display = 'none'; }, 6000);
}

async function onCanvasClick(e) {
  if (!S.floors.length) return;
  if (S.pending && S.pending.shape !== 'point') return;
  const hit = S.viewer.pick(e.clientX, e.clientY);
  if (S.align) { if (hit) await alignClick(hit); return; }
  if (S.relocate) { if (hit) await relocateTo(hit); return; }
  if (S.ctRef) { if (hit) ctRefClick(hit); return; }
  if (S.known) { if (hit) S.known.click(hit); return; }
  if (S.markAdd) { if (hit) S.markAdd.click(hit); return; }
  if (S.tscPlace) { if (hit) S.tscPlace.click(hit); return; }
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

// an overhead item dragged / moved onto a floor goes straight up to the soffit above
function overLocal(d, hit) {
  if (!isOverhead(d) || !hit.normal || hit.normal.y < 0.6) return hit.local;
  return S.viewer.castUp(hit.modelId, hit.point)?.local || hit.local;
}
async function onPinDrag(id, vi, hit, end) {
  const d = curItems().find(x => x.id === id);
  if (!d || !hit) { if (end) { const o = S.dragOrig; S.dragOrig = null; S.dragging = false; if (d && o?.id === id) await moved(d, o); else renderPins(); } return; }
  if (hit.modelId !== d.floorId) return; // stays on its own model
  if (!S.dragOrig || S.dragOrig.id !== id) S.dragOrig = { id, floorId: d.floorId, pts: d.pts.map(q => [...q]), member: d.member };
  S.dragging = !end;
  const at = overLocal(d, hit);
  if (vi == null) { d.pts = [at]; if (hit.member) d.member = hit.member; }
  else d.pts[vi] = at;
  renderPins();
  if (end) { S.dragging = false; if (!isTest()) autoSize(d); const o = S.dragOrig; S.dragOrig = null; await moved(d, o); }
}

// ---------------------------------------------------------------- move a placed pin
// "ย้ายตำแหน่ง": click the new spot (any model) — areas/lines keep their shape, shifted so their centre lands there
function startRelocate(d) {
  if (!canEdit()) return;
  if (S.tool !== 'select') setTool('select');
  S.relocate = { id: d.id };
  showRelocateHint();
  toast(`คลิกตำแหน่งใหม่ของ${isTest() ? 'จุด ' + stationLabel(d) : 'จุดที่ ' + d.no} บนโมเดล (ย้ายไปโมเดลอื่นได้) • Esc เพื่อยกเลิก`, 'info', 4000);
}
function showRelocateHint() {
  const hint = $('#cHint');
  if (!hint) return;
  if (!S.relocate) { updateHint(); return; }
  const d = curItems().find(x => x.id === S.relocate.id);
  hint.textContent = `✥ ย้ายตำแหน่ง${d ? (isTest() ? ' ' + stationLabel(d) : ' จุดที่ ' + d.no) : ''}: คลิกจุดใหม่บนผิวโมเดล  •  Esc ยกเลิก`;
  hint.style.display = '';
}
function cancelRelocate() { S.relocate = null; updateHint(); }
async function relocateTo(hit) {
  const d = curItems().find(x => x.id === S.relocate?.id);
  S.relocate = null;
  if (!d) { updateHint(); return; }
  const before = { id: d.id, floorId: d.floorId, pts: d.pts.map(q => [...q]), member: d.member, cam: d.cam };
  if (d.shape === 'point' || d.layer === 'test') d.pts = [overLocal(d, hit)];
  else {
    // shift in world space, then express in the target model's frame
    const w = d.pts.map(q => S.viewer.toWorld(d.floorId, q));
    const c = new THREE.Vector3(); w.forEach(v => c.add(v)); c.multiplyScalar(1 / w.length);
    const dv = hit.point.clone().sub(c);
    d.pts = w.map(v => S.viewer.toLocal(hit.modelId, v.add(dv)));
  }
  d.floorId = hit.modelId;
  if (hit.member) d.member = hit.member; else delete d.member;
  delete d.cam; // a saved view would no longer show the pin
  if (!isTest()) autoSize(d);
  await moved(d, before);
  updateHint();
}
// after any move: save, redraw and offer undo
async function moved(d, before) {
  await db.put('defects', d); await touch(P());
  S.lastMove = before;
  S.selectedId = d.id;
  if (d.floorId !== S.floorId) selectFloor(d.floorId);
  renderTabs(); renderList(); renderPins(); renderRight(true);
  if (before) undoToast(d);
}
function undoToast(d) {
  let wrap = $('#toasts');
  if (!wrap) { wrap = h('<div id="toasts"></div>'); document.body.appendChild(wrap); }
  const t = h(`<div class="toast ok has-action">ย้ายตำแหน่ง${isTest() ? ' ' + esc(stationLabel(d)) : 'จุดที่ ' + esc(d.no)} แล้ว <button class="btn sm" style="margin-left:8px">ย้อนกลับ</button></div>`);
  wrap.appendChild(t);
  $('button', t).onclick = async () => { t.remove(); await undoMove(); };
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 6000);
}
async function undoMove() {
  const m = S.lastMove; S.lastMove = null;
  const d = m && curItems().find(x => x.id === m.id);
  if (!d || !canEdit()) return;
  d.pts = m.pts; d.floorId = m.floorId;
  if (m.member) d.member = m.member; else delete d.member;
  if (m.cam) d.cam = m.cam;
  if (!isTest()) autoSize(d);
  await db.put('defects', d); await touch(P());
  if (d.floorId !== S.floorId) selectFloor(d.floorId);
  renderTabs(); renderList(); renderPins(); renderRight(true);
  toast('ย้อนกลับตำแหน่งเดิมแล้ว', 'ok');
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
    if (S.relocate) { cancelRelocate(); return; }
    if (S.ctRef) { endCtRefs(); return; }
    if (S.known) { endKnownPlace(); return; }
    if (S.markAdd) { endMarkAdd(); return; }
    if (S.tscPlace) { endTscPlace(); return; }
    if (S.draft) { S.draft = null; renderDraft(); updateHint(); return; }
    if (S.reshape) { S.reshape = null; setTool('select'); toast('ยกเลิกการเปลี่ยนรูปแบบ'); return; }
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
  if (k === 'y' && !isTest()) { toggleCrackOnly(); return; }
  if (k === 'h') { toggleHidePins(); return; }
  if (k === 'n') { const b = $('#tLevel'); if (b) levelMenu(b); return; }
  if (k === 'x') { toggleCut(); return; }
  if (k === 'g' && ctPlaced()) { toggleCt(); return; }
  if (k === '[') { toggleLeft(); return; }
  if (k === ']') { if (winState().right === 'off') { setRightMini(false); setWin({ right: 'on' }); } else setRightMini(!rightMini()); return; }
  if (e.key === 'PageUp') { e.preventDefault(); stepFloor(-1); return; }
  if (e.key === 'PageDown') { e.preventDefault(); stepFloor(1); return; }
  if (!canEdit()) return;
  if (S.draft) {
    if (e.key === 'Enter') { finishDraft(); return; }
    if (e.key === 'Backspace') { S.draft.pts.pop(); S.draft.world.pop(); if (!S.draft.pts.length) S.draft = null; renderDraft(); updateHint(); e.preventDefault(); return; }
  }
  if (k === 'k') toggleConfirm();
  else if (k === 'u') toggleOverhead();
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
// overhead on: a click on a floor (upward face) is moved straight up to the soffit above it
function liftUp(shape, pts, hit) {
  const reshapeOver = S.reshape && isOverhead(S.defects.find(x => x.id === S.reshape.id) || {});
  if (!(S.overhead || reshapeOver) || !hit?.normal || hit.normal.y < 0.6) return { pts, hit, lifted: false };
  const out = [], world = []; let member = null;
  for (const q of pts) {
    const up = S.viewer.castUp(hit.modelId, S.viewer.toWorld(hit.modelId, q));
    if (!up) { toast('ไม่พบท้องพื้นเหนือจุดที่คลิก — ปักไว้ที่ผิวที่คลิก', 'error', 4000); return { pts, hit, lifted: false }; }
    out.push(up.local); world.push(up.point); member = member || up.member;
  }
  return { pts: out, hit: { ...hit, point: world[0], local: out[0], member, normal: new THREE.Vector3(0, -1, 0) }, lifted: true };
}
async function place(shape, pts, hit, world = null) {
  if (!canEdit()) return;
  const lift = liftUp(shape, pts, hit);
  if (lift.lifted) { pts = lift.pts; hit = lift.hit; world = null; toast('⬆ ย้ายขึ้นไปที่ท้องพื้นเหนือจุดที่คลิกแล้ว', 'ok', 2500); }
  const ok = await confirmPlace(shape, pts, world || (pts.length > 1 ? pts.map(q => S.viewer.toWorld(hit.modelId, q)) : [hit.point]), hit);
  if (!ok) { renderPins(); return; }
  if (S.reshape && !isTest()) { await applyReshape(shape, ok.pts, ok.hit); return; }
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
  if (S.overhead) d.pos = 'above';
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
  if (S.overhead && canOverhead(d)) d.pos = 'above';
  autoSize(d);
  await db.put('defects', d);
  S.defects.push(d);
  S.lastCreatedId = d.id;
  await touch(p);
  S.selectedId = d.id; S.floorId = d.floorId;
  renderTabs(); renderList(); renderPins(); renderRight(); updateHint();
}

// ---------------------------------------------------------------- change a defect's shape (point ⇄ line ⇄ area)
// the new shape is drawn freely anywhere (the old one stays faint as a reference); number, details, photos carry over
const SHAPE_NAME = { point: 'จุด', line: 'เส้น', area: 'พื้นที่' };
const RESHAPE_HOW = { point: 'คลิกวางจุด', line: 'วาดเส้น', area: 'วาดพื้นที่' };
function startReshape(d, to) {
  if (!canEdit() || isTest() || d.shape === to) return;
  setTool(to);
  S.reshape = { id: d.id, to };
  renderPins(); updateHint();
}
async function applyReshape(shape, pts, hit) {
  const d = S.defects.find(x => x.id === S.reshape?.id);
  S.reshape = null;
  if (!d) { setTool('select'); return; }
  const before = { shape: d.shape, pts: d.pts.map(q => [...q]), floorId: d.floorId, member: d.member, cam: d.cam, data: JSON.parse(JSON.stringify(d.data || {})), sizeAuto: d.sizeAuto, pos: d.pos };
  d.shape = shape; d.pts = pts; d.floorId = hit.modelId;
  if (hit.member) d.member = hit.member; else delete d.member;
  delete d.cam; // a saved view may no longer frame the new shape
  if (shape === 'point') { const sf = fieldByRole(tplOf(d), 'size'); if (sf && d.sizeAuto && d.data?.[sf.key]) { d.data[sf.key] = ''; d.sizeAuto = false; } }
  else autoSize(d);
  await db.put('defects', d); await touch(P());
  S.selectedId = d.id; S.lastCreatedId = d.id;
  if (d.floorId !== S.floorId) S.floorId = d.floorId;
  setTool('select');
  renderTabs(); renderList(); renderPins(); renderRight();
  let wrap = $('#toasts');
  if (!wrap) { wrap = h('<div id="toasts"></div>'); document.body.appendChild(wrap); }
  const t = h(`<div class="toast ok has-action">เปลี่ยนจุดที่ ${esc(d.no)} จาก${SHAPE_NAME[before.shape]}เป็น${SHAPE_NAME[shape]}แล้ว <button class="btn sm" style="margin-left:8px">ย้อนกลับ</button></div>`);
  wrap.appendChild(t);
  $('button', t).onclick = async () => {
    t.remove();
    if (!canEdit()) return;
    Object.assign(d, { shape: before.shape, pts: before.pts, floorId: before.floorId, data: before.data, sizeAuto: before.sizeAuto });
    if (before.member) d.member = before.member; else delete d.member;
    if (before.cam) d.cam = before.cam;
    await db.put('defects', d); await touch(P());
    if (d.floorId !== S.floorId) S.floorId = d.floorId;
    renderTabs(); renderList(); renderPins(); renderRight(true);
    toast('ย้อนกลับรูปแบบเดิมแล้ว', 'ok');
  };
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 8000);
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
  return await S.viewer.snapshot({ cam, w, h, items, lmkModels: d ? [d.floorId] : null });
}

// pictures for the Word/PDF report (report.js)
// export picture settings: tag/arrow style and the view picked for each model in the preview
const expCfg = { callout: { mode: 'one', color: '#000000' } };
const expCamKey = (fl) => 'ir3_expcam_' + (typeof fl === 'string' ? fl : fl.id + (fl._level ? '_' + fl._level : ''));
// a picture of one storey: cut above and below that level while drawing
async function withLevel(floor, fn) {
  const f = S.floors.find(x => x.id === floor.id), l = floor._level && levelsOf(f).find(x => x.id === floor._level);
  if (!l) return fn();
  const prev = [S.viewer.cutY, S.viewer.cutLo], b = levelBand(f, l);
  S.viewer.setCut(b.hi, b.lo);
  try { return await fn(); } finally { S.viewer.setCut(prev[0], prev[1]); }
}
function expCam(floor, w, h, withTags) {
  try { const c = JSON.parse(localStorage.getItem(expCamKey(floor)) || 'null'); if (c?.p && c?.t) return c; } catch { /* */ }
  const cam = S.viewer.camFit(S.viewer.modelBox(floor.id), floor._level ? 'top' : 'iso', w / h);
  // pull back a little so the tags at the left / right edges sit beside the model, not on it
  if (withTags && expCfg.callout.mode !== 'none') { const t3 = new THREE.Vector3(...cam.t), p3 = new THREE.Vector3(...cam.p); cam.p = t3.clone().add(p3.sub(t3).multiplyScalar(1.3)).toArray(); }
  return cam;
}
const snapList = (floor, items) => items.map((it, i) => {
  const d = it.d || {}; const col = it.color || '#64748b';
  return { id: d.id || 'r' + i, floorId: floor.id, shape: d.shape === 'point' || !d.shape ? 'point' : d.shape, pts: d.id ? shownPts(d, floor._level) : d.pts, over: !!d.id && isOverhead(d), label: String(it.no ?? ''), color: col, textColor: textOn(col), kind: d.layer === 'test' || !d.id ? 'test' : 'defect' };
}).filter(x => x.pts?.length);
// look over each model picture before export: drag to turn, right-drag / shift-drag to move, wheel or +/− to zoom
async function previewPictures(pics, { aspect = 1.5, markerScale = 1 } = {}) {
  pics = pics.filter(x => S.viewer?.models.has(x.floor.id));
  if (!pics.length) return true;
  const W = 1200, H = Math.round(W / aspect);
  let i = 0, cam = null, busy = false, again = false;
  const body = h(`<div class="xp-prev"><div class="xp-top"><b class="xp-name"></b><span class="muted xp-n"></span></div>
    <div class="xp-img"><img alt=""><div class="xp-wait">กำลังสร้างภาพ…</div></div>
    <div class="xp-tools">
      <button class="btn sm" data-z="0.85" title="ซูมเข้า">＋ ซูมเข้า</button><button class="btn sm" data-z="1.18" title="ซูมออก">－ ซูมออก</button>
      <button class="btn sm" data-r="-15" title="หมุนซ้าย">⟲</button><button class="btn sm" data-r="15" title="หมุนขวา">⟳</button>
      <button class="btn sm" data-t="-8" title="มองจากสูงขึ้น">⤒</button><button class="btn sm" data-t="8" title="มองต่ำลง">⤓</button>
      <button class="btn sm" data-v="iso">มุมเฉียง</button><button class="btn sm" data-v="top">มุมบน</button><button class="btn sm" data-v="front">ด้านหน้า</button>
      <button class="btn sm ghost" data-reset>กลับค่าเริ่มต้น</button></div>
    <p class="hint" style="margin:4px 0 0">ลากบนภาพเพื่อหมุน · คลิกขวาลาก หรือ Shift+ลาก เพื่อเลื่อน · เลื่อนล้อเมาส์เพื่อซูม — ภาพนี้คือภาพที่จะลงในรายงาน</p></div>`);
  const m = modal({ title: 'ตรวจภาพโมเดลก่อนส่งออก', body, wide: true, actions: [{ label: 'ยกเลิกการส่งออก', value: false }, { label: '← ก่อนหน้า', onClick: () => { if (i > 0) { save(); i--; load(); } return false; } }, { label: 'ยืนยันภาพนี้ →', kind: 'primary', onClick: () => { save(); if (i < pics.length - 1) { i++; load(); return false; } return true; } }] });
  const img = $('img', body), wait = $('.xp-wait', body);
  const nextBtn = () => $$('.modal-foot .btn', m.el).pop();
  const save = () => { try { localStorage.setItem(expCamKey(pics[i].floor), JSON.stringify(cam)); } catch { /* */ } };
  const render = async (fast) => {
    if (busy) { again = true; return; }
    busy = true; wait.style.display = '';
    try {
      const pic = pics[i], s = fast ? 0.5 : 1;
      const c = await withLevel(pic.floor, () => S.viewer.snapshot({ cam, w: Math.round(W * s), h: Math.round(H * s), items: snapList(pic.floor, pic.items), only: [pic.floor.id], markerScale, callout: expCfg.callout }));
      img.src = c.toDataURL('image/jpeg', 0.85); c.width = c.height = 0;
    } finally { busy = false; wait.style.display = 'none'; if (again) { again = false; render(fast); } }
  };
  const load = () => {
    const pic = pics[i];
    $('.xp-name', body).textContent = pic.floor.name; $('.xp-n', body).textContent = `ภาพที่ ${i + 1}/${pics.length} · ${pic.items.length} จุด`;
    cam = expCam(pic.floor, W, H, pic.items.length > 0);
    $$('.modal-foot .btn', m.el)[1].disabled = i === 0;
    nextBtn().textContent = i < pics.length - 1 ? 'ยืนยันภาพนี้ →' : 'ยืนยันและส่งออก';
    render();
  };
  const V = (a) => new THREE.Vector3(...a);
  const orbit = (dYaw, dPitch) => {
    const t = V(cam.t), off = V(cam.p).sub(t), r = off.length();
    let yaw = Math.atan2(off.x, off.z), pitch = Math.asin(Math.max(-1, Math.min(1, off.y / r)));
    yaw += dYaw; pitch = Math.max(-0.2, Math.min(Math.PI / 2 - 0.001, pitch + dPitch));
    cam = { p: t.clone().add(new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(r)).toArray(), t: cam.t };
  };
  const zoom = (k) => { const t = V(cam.t), off = V(cam.p).sub(t); cam = { p: t.clone().add(off.multiplyScalar(k)).toArray(), t: cam.t }; };
  const pan = (dx, dy) => {
    const t = V(cam.t), p = V(cam.p), off = p.clone().sub(t), r = off.length();
    const fwd = off.clone().negate().normalize(), right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(right, fwd);
    const k = r * Math.tan(S.viewer.camera.fov * Math.PI / 360) * 2 / img.clientHeight;
    const mv = right.multiplyScalar(-dx * k).add(up.multiplyScalar(dy * k));
    cam = { p: p.add(mv).toArray(), t: t.add(mv).toArray() };
  };
  $$('[data-z]', body).forEach(b => b.onclick = () => { zoom(+b.dataset.z); render(); });
  $$('[data-r]', body).forEach(b => b.onclick = () => { orbit(+b.dataset.r * Math.PI / 180, 0); render(); });
  $$('[data-t]', body).forEach(b => b.onclick = () => { orbit(0, -(+b.dataset.t) * Math.PI / 180); render(); });
  $$('[data-v]', body).forEach(b => b.onclick = () => { const f = pics[i].floor; const c = S.viewer.camFit(S.viewer.modelBox(f.id), b.dataset.v, W / H); if (pics[i].items.length && expCfg.callout.mode !== 'none') zoomFrom(c); else cam = c; render(); });
  const zoomFrom = (c) => { cam = c; zoom(1.3); };
  $('[data-reset]', body).onclick = () => { try { localStorage.removeItem(expCamKey(pics[i].floor)); } catch { /* */ } cam = expCam(pics[i].floor, W, H, pics[i].items.length > 0); render(); };
  // mouse on the picture
  const box = $('.xp-img', body); let drag = null;
  box.addEventListener('contextmenu', e => e.preventDefault());
  box.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey }; box.setPointerCapture(e.pointerId); });
  box.addEventListener('pointermove', e => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    if (drag.pan) pan(dx, dy); else orbit(-dx * 0.008, dy * 0.006);
    render(true);
  });
  box.addEventListener('pointerup', () => { if (drag) { drag = null; render(); } });
  box.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.1 : 0.9); render(true); clearTimeout(box._t); box._t = setTimeout(() => render(), 250); }, { passive: false });
  load();
  return !!(await m.done);
}
const reportSnap = {
  config: (c) => { if (c?.callout) expCfg.callout = c.callout; },
  preview: previewPictures,
  // one picture per storey: [{ floor: { ...floor, name, _level }, items }]
  splitLevels: (floor, items) => {
    const f = S.floors.find(x => x.id === floor.id), L = levelsOf(f);
    if (!L.length) return [{ floor, items }];
    const out = L.map(l => ({ floor: { ...floor, name: `${floor.name} — ${l.name}`, _level: l.id }, items: items.filter(it => it.d && levelOf(it.d)?.id === l.id) })).filter(g => g.items.length);
    return out.length ? out : [{ floor, items }];
  },
  // whole model, only that model shown, given pins
  model: async (floor, items, { w, h, markerScale = 1 }) => {
    if (!S.viewer?.models.has(floor.id)) return null;
    const cam = expCam(floor, w, h, items.length > 0);
    const list = items.map((it, i) => {
      const d = it.d || {}; const col = it.color || '#64748b';
      return { id: d.id || 'r' + i, floorId: floor.id, shape: d.shape === 'point' || !d.shape ? 'point' : d.shape, pts: d.pts, label: String(it.no ?? ''), color: col, textColor: textOn(col), kind: d.layer === 'test' || !d.id ? 'test' : 'defect' };
    });
    return withLevel(floor, () => S.viewer.snapshot({ cam, w, h, items: list, only: [floor.id], markerScale, callout: expCfg.callout }));
  },
  // centred on a set of pins (one heading or one point)
  items: async (ds, { w, h }) => {
    if (!S.viewer || !ds.length) return null;
    const vis = ds.filter(d => S.viewer.models.has(d.floorId));
    if (!vis.length) return null;
    let cam = vis.length === 1 ? vis[0].cam : null;
    if (!cam) {
      const box = new THREE.Box3();
      for (const d of vis) box.expandByPoint(S.viewer.toWorld(d.floorId, d.shape === 'point' || d.layer === 'test' ? d.pts[0] : centroid3(d.pts)));
      const c = box.getCenter(new THREE.Vector3()), ext = box.getSize(new THREE.Vector3()).length();
      const dir = S.viewer.camera.position.clone().sub(S.viewer.controls.target).normalize();
      if (dir.y < 0.25) dir.y = 0.25;
      cam = { p: c.clone().add(dir.normalize().multiplyScalar(Math.max(vis.length === 1 ? 6 : 8, ext * 1.4))).toArray(), t: c.toArray() };
    }
    return S.viewer.snapshot({ cam, w, h, items: vis.map(d => ({ ...viewItem(d), sel: true })), lmkModels: [...new Set(vis.map(d => d.floorId))], callout: expCfg.callout });
  },
  // place text: member and coordinates; measure = area (m²) / length (m) from the model
  where: (d) => {
    const f = modelOf(d.floorId);
    if (!f) return {};
    const m = d.member, ms = measureOf(f, d);
    const c = coordOf(f, d.shape === 'point' || d.layer === 'test' ? d.pts[0] : centroid3(d.pts));
    return { member: m ? [m.label || m.id, m.mark && m.mark !== m.label ? m.mark : '', m.prof].filter(Boolean).join(' • ') : '', coord: `พิกัด${d.shape === 'point' ? '' : 'กึ่งกลาง'} E ${c.e.toFixed(2)} N ${c.n.toFixed(2)} EL ${c.z.toFixed(2)} ม.`, measure: ms ? ms.v : null };
  },
};

// ===================================================================== right panel
const saveSel = debounce(async (d) => { if (!sync.canEdit()) return; await db.put('defects', d); touch(P()); }, 350);

function memberLine(d) {
  const m = d.member;
  const f = modelOf(d.floorId);
  const p = d.shape === 'point' || d.layer === 'test' ? d.pts[0] : centroid3(d.pts);
  return `<div class="m3-info">
    ${m ? `<div><span>ชิ้นส่วนในโมเดล</span><b>${esc(m.label || m.id)}${m.mark && m.mark !== m.label ? ` • ${esc(m.mark)}` : ''}${m.prof ? ` • ${esc(m.prof)}` : ''}</b></div>` : ''}
    <div><span>พิกัด${d.shape === 'point' ? '' : ' (กึ่งกลาง)'}</span><b>${fmtC(coordOf(f, p))}</b></div>
    ${canOverhead(d) ? posControl(d) : ''}
    <div class="m3-acts"><button class="btn sm ghost" id="rGo">🎯 ไปที่จุดนี้</button>${canEdit() ? `<button class="btn sm ghost" id="rCam" title="ใช้มุมกล้องปัจจุบันเป็นมุมมองของจุดนี้ (ใช้ตอนกดไปที่จุด และภาพในไฟล์ส่งออก)">📷 ${d.cam ? 'บันทึกมุมมองใหม่' : 'บันทึกมุมมองของจุดนี้'}</button>` : ''}${canEdit() ? '<button class="btn sm ghost" id="rRelocate" title="กดแล้วคลิกตำแหน่งใหม่บนโมเดล (ย้ายไปโมเดลอื่นได้) หรือลากหมุดด้วยเครื่องมือ เลือก/เลื่อน">✥ ย้ายตำแหน่ง</button>' : ''}</div></div>`;
}
function onFloorSurface(d) {
  const L = levelsOf(modelOf(d.floorId)); if (!L.length) return false;
  const y = Math.min(...d.pts.map(p => +p[1]));
  return L.some(l => y - l.y > -0.03 && y - l.y < 0.15); // sitting on a floor top, not under a slab
}
function posControl(d) {
  const over = isOverhead(d), lv = levelOf(d);
  return `<div class="pos3d"><span>ตำแหน่งที่พบ</span>
    <div class="seg"><button data-pos="" class="${over ? '' : 'on'}" ${canEdit() ? '' : 'disabled'}>บนพื้น/ผิวในชั้น</button><button data-pos="above" class="${over ? 'on' : ''}" ${canEdit() ? '' : 'disabled'}>⬆ เหนือศีรษะ (ท้องพื้น/ท้องคาน)</button></div>
    ${over && lv ? `<small class="hint">นับเป็นของ “${esc(lv.name)}” (${overheadView(P()) === 'structure' ? 'ชั้นโครงสร้างด้านบน' : 'ชั้นที่พบ'}) • เปลี่ยนวิธีนับได้ที่เมนู ทีละชั้น</small>` : ''}
    ${over && canEdit() && onFloorSurface(d) ? '<button class="btn sm" id="rLift">⬆ ย้ายหมุดขึ้นไปที่ท้องพื้นด้านบน</button>' : ''}</div>`;
}
async function liftItem(d) {
  const out = [];
  for (const q of d.pts) { const up = S.viewer.castUp(d.floorId, S.viewer.toWorld(d.floorId, q)); if (!up) { toast('ไม่พบท้องพื้นเหนือจุดนี้', 'error'); return; } out.push(up); }
  const before = { id: d.id, floorId: d.floorId, pts: d.pts.map(q => [...q]), member: d.member, cam: d.cam };
  d.pts = out.map(u => u.local); if (out[0].member) d.member = out[0].member;
  if (d.layer !== 'test') autoSize(d);
  await moved(d, before);
}
function bindMemberLine(box, d) {
  $$('[data-pos]', box).forEach(b => b.onclick = async () => {
    if (!canEdit()) return;
    const v = b.dataset.pos;
    if ((d.pos || '') === v) return;
    if (v) d.pos = v; else delete d.pos;
    await db.put('defects', d); await touch(P());
    renderList(); renderPins(); renderRight(true);
  });
  if ($('#rLift', box)) $('#rLift', box).onclick = () => liftItem(d);
  $('#rGo', box).onclick = () => centerOn(d);
  if ($('#rRelocate', box)) $('#rRelocate', box).onclick = () => startRelocate(d);
  if ($('#rCam', box)) $('#rCam', box).onclick = async () => { d.cam = S.viewer.getCam(); await db.put('defects', d); await touch(P()); toast('บันทึกมุมมองของจุดนี้แล้ว', 'ok'); renderRight(true); };
}

function renderRight(keepScroll = false) {
  renderRightInner(keepScroll);
  const box = $('#right'); if (!box || box.classList.contains('closed')) return;
  const d = selected();
  const tab = h(`<button class="rtab" title="แสดงรายละเอียด ( ] )">◀ รายละเอียด ${esc(d ? itemLabel(d) : '')}</button>`);
  tab.onclick = () => setRightMini(false);
  const fold = h('<button class="rfold" title="ย่อแผงรายละเอียด ( ] )" aria-label="ย่อแผงรายละเอียด">▶</button>');
  fold.onclick = () => setRightMini(true);
  box.prepend(fold); box.prepend(tab);
}
function renderRightInner(keepScroll = false) {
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
      onPhotos: () => { renderPhotos(d); renderList(); renderPins(); },
      onContour: (st, id, mode) => openContourPin(st, id, mode),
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
      <div class="fld" id="noWrap"><span>ลำดับที่ ${auto ? '(รันอัตโนมัติ — แก้เลขได้)' : ''}</span>
        <div class="num-input"><input type="text" id="fNo" value="${esc(d.no)}" ${canEdit() ? '' : 'readonly'}>
        <span class="hint">${esc(SHAPE_TXT[d.shape] || '')} • ${esc(floor?.name || '')}</span></div>
        <span class="err" id="noErr"></span></div>
      ${memberLine(d)}
      ${canEdit() ? `<div class="fld reshape"><span>รูปแบบบนโมเดล <small class="hint">— เลือกแบบใหม่แล้ววาดได้ทุกที่ ข้อมูลย้ายตามครบ</small></span>
        <div class="seg shape-seg">${['point', 'line', 'area'].map(t => `<button data-reshape="${t}" class="${d.shape === t ? 'on' : ''}" title="${d.shape === t ? 'รูปแบบปัจจุบัน' : 'เปลี่ยนเป็น' + SHAPE_NAME[t]}">${ICON[t]}<span>${SHAPE_NAME[t]}</span></button>`).join('')}</div></div>` : ''}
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
  $$('[data-reshape]', box).forEach(b => b.onclick = () => startReshape(d, b.dataset.reshape));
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
  // duplicates are allowed (e.g. a replacement pin takes the number of a deleted one) — warned, not blocked
  const noWarn = () => { const dup = isDuplicateNo(S.defects, d.no, d.id); $('#noErr').textContent = dup ? `เลข “${d.no}” ซ้ำกับจุดอื่น — บันทึกได้ แก้ภายหลังได้` : ''; $('#noErr').classList.toggle('warn', dup); };
  if (canEdit()) {
    noIn.oninput = () => {
      const v = noIn.value.trim();
      if (!v) { $('#noErr').textContent = 'กรุณาใส่เลขลำดับ'; $('#noErr').classList.remove('warn'); $('#noWrap').classList.add('invalid'); return; }
      $('#noWrap').classList.remove('invalid');
      d.no = v; saveSel(d); renderList(); renderPins(); updateHint(); noWarn();
    };
    noIn.onblur = () => { if (!noIn.value.trim()) { noIn.value = d.no; $('#noWrap').classList.remove('invalid'); noWarn(); } };
  }
  noWarn();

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

// ===================================================================== contour (level-survey pins)
const ctVal = (st) => st?.tests?.[CT_TEST];
const ctPlaced = () => S.tests.some(st => ctVal(st)?.refs3?.length >= 2 && ctVal(st)?.data);
const ctShown = () => localStorage.getItem('ir3_ct_model') !== '0';
const ctCache = new Map(); // station id → { key, obj }
function ctObj(st, v = ctVal(st)) {
  const key = JSON.stringify([v?.data, v?.refs3, v?.exag]);
  const c = ctCache.get(st.id);
  if (c && c.key === key) return c.obj;
  let obj = null; try { obj = contourObject(v); } catch (e) { console.warn(e); }
  ctCache.set(st.id, { key, obj });
  return obj;
}
function renderContour3d(preview = null) {
  if (!S?.viewer) return;
  const list = [];
  if (ctShown() || preview) {
    for (const st of S.tests) {
      if (preview && preview.st.id === st.id) continue;
      if (!ctShown() || !ctVal(st)?.data || !(ctVal(st).refs3?.length >= 2)) continue;
      const o = ctObj(st); if (o) list.push({ modelId: st.floorId, obj: o });
    }
    if (preview?.obj) list.push({ modelId: preview.st.floorId, obj: preview.obj });
  }
  list.push(...tscOverlays());
  S.viewer.setOverlays(list);
}
// ================================================================ crack lines from the Total Station crack system
// project.tsc = { pid, name, at, how, docs, show, place: { [surfaceId]: { floorId, th, t, keys, q, nq, how, dl, at } } }
const tscCache = { at: null, data: null };
function tscData() {
  const T = P().tsc; if (!T?.docs) return null;
  if (tscCache.at === T.at && tscCache.data) return tscCache.data;
  const { project, surfaces, setups } = TSC.splitDocs(T.docs, T.pid);
  const set = project.settings || {};
  const sols = {}; for (const s of surfaces) { try { sols[s.id] = TSC.solveSurface(s, setups, set); } catch (e) { sols[s.id] = { err: e.message }; } }
  tscCache.at = T.at; tscCache.data = { project, surfaces, setups, sols };
  return tscCache.data;
}
const tscShown = () => P()?.tsc?.show !== false;
const tscObjCache = new Map();
function tscOverlays() {
  const T = P()?.tsc, D = T && tscData(); if (!D) return [];
  const out = [];
  const add = (sid, pl, preview) => {
    const sol = D.sols[sid]; if (!sol || sol.err || !S.floors.some(f => f.id === pl.floorId)) return;
    const key = `${T.at}|${sid}|${pl.th}|${pl.t}`;
    let obj = !preview && tscObjCache.get(sid)?.key === key ? tscObjCache.get(sid).obj : null;
    if (!obj) {
      const f = TSC.mapper(pl), n = TSC.normalOnModel(sol, pl), off = (p) => { const q = f(p); return [q[0] + n[0] * 0.004, q[1] + n[1] * 0.004, q[2] + n[2] * 0.004]; };
      const items = [];
      for (const L of Object.values(sol.lines)) for (const pts of TSC.polylines(L)) items.push({ pts: pts.map(off), outline: L.type === 'outline' });
      obj = TSC.crackObject(items);
      if (!preview) tscObjCache.set(sid, { key, obj });
    }
    out.push({ modelId: pl.floorId, obj });
  };
  if (tscShown() && !S.crackOnly) for (const [sid, pl] of Object.entries(T.place || {})) if (!(S.tscPlace?.sid === sid)) add(sid, pl);
  if (S.tscPlace?.preview) add(S.tscPlace.sid, S.tscPlace.preview, true);
  return out;
}
async function tscSave(patch) {
  const p = P(); p.tsc = { ...(p.tsc || {}), ...patch }; await touch(p);
}
async function tscLoad(how) {
  const p = P();
  try {
    let pid, docs, name;
    if (how === 'file') {
      const [file] = await pickFiles({ accept: '.json' }); if (!file) return false;
      ({ pid, docs } = TSC.readBackup(JSON.parse(await file.text())));
    } else {
      pid = p.tsc?.pid || (await promptBox('รหัสโครงการในระบบบันทึกพิกัด', '', { label: 'เช่น Pagvg9xgwv7 (ดูได้จากไฟล์สำรองของระบบกล้อง)' }))?.trim();
      if (!pid) return false;
      toast('กำลังดึงค่าจากระบบกล้อง…');
      const m = await import('./tscm.js');
      docs = await m.fetchCrackProject(pid);
    }
    docs = TSC.slimDocs(docs, pid);
    name = docs[`projects/${pid}`]?.name || pid;
    if (p.tsc?.pid && p.tsc.pid !== pid && !(await confirmBox(`ข้อมูลนี้เป็นของโครงการ “${name}” ในระบบกล้อง ไม่ใช่ “${p.tsc.name}” ที่ใช้อยู่ — ใช้แทนของเดิม? (ตำแหน่งที่วางไว้จะถูกล้าง)`))) return false;
    const place = p.tsc?.pid === pid ? (p.tsc.place || {}) : {};
    await tscSave({ pid, name, docs, at: Date.now(), how: how === 'file' ? 'ไฟล์สำรอง' : 'ระบบกล้องโดยตรง', place });
    renderContour3d();
    const D = tscData();
    toast(`โหลดข้อมูลกล้อง “${name}” แล้ว — ${D.surfaces.length} พื้นผิว`, 'ok');
    return true;
  } catch (e) {
    console.warn(e);
    toast(how === 'file' ? 'อ่านไฟล์ไม่ได้: ' + e.message : `ดึงจากระบบกล้องไม่ได้ (${e.message}) — ส่งออกไฟล์สำรองจากระบบกล้อง แล้วใช้ “นำเข้าไฟล์สำรอง” แทน`, 'error', 8000);
    return false;
  }
}
function tscDialog() {
  const body = h('<div class="tsc-dlg"></div>');
  const m = modal({ title: '📐 รอยร้าวจากระบบบันทึกพิกัด (Total Station)', body, wide: true, actions: [{ label: 'ปิด' }] });
  const draw = () => {
    const T = P().tsc, D = tscData(), ed = canEdit();
    if (!D) {
      body.innerHTML = `<p style="margin:0 0 8px">ดึงค่ากล้องจากระบบบันทึกพิกัดรอยร้าวมาคำนวณ แล้ววางแต่ละพื้นผิวลงบนโมเดล · ค่าที่อ่านจากกล้องยังแก้ที่ระบบกล้องเหมือนเดิม แล้วกลับมากด “ดึงค่าใหม่”</p>
        ${ed ? `<div class="ct3-row"><button class="btn primary" data-a="file">นำเข้าไฟล์สำรองจากระบบกล้อง (.json)</button><button class="btn" data-a="live">ดึงจากระบบกล้องด้วยรหัสโครงการ</button></div>
        <p class="hint">ไฟล์สำรอง: ในระบบบันทึกพิกัดรอยร้าว กดปุ่ม “สำรอง/นำเข้า” → ส่งออก</p>` : '<p class="hint">ต้องเข้าสู่ระบบด้วยรหัสแก้ไข</p>'}`;
    } else {
      const placed = Object.keys(T.place || {}).filter(sid => D.sols[sid] && !D.sols[sid].err);
      const rows = D.surfaces.map(s => {
        const sol = D.sols[s.id], pl = T.place?.[s.id], L = Object.values(sol.lines || {});
        const nc = L.filter(x => x.type !== 'outline').length, no = L.filter(x => x.type === 'outline').length;
        const qc = sol.err ? `<span class="bad">${esc(sol.err)}</span>` : `ระนาบ ±${sol.rms != null ? (sol.rms * 1000).toFixed(1) : '–'} มม.${sol.notes?.length ? ` · <span class="bad">${esc(sol.notes.join(' · '))}</span>` : ''}`;
        const fl = pl && S.floors.find(f => f.id === pl.floorId);
        return `<tr><td><b>${esc(s.name)}</b>${s.desc ? `<div class="muted">${esc(s.desc)}</div>` : ''}</td><td>${nc} เส้น${no ? ` · มุม/ขอบ ${no}` : ''}</td><td class="muted">${qc}</td>
          <td>${pl ? `✓ ${esc(fl?.name || 'โมเดลถูกลบ')}<div class="muted">${esc(pl.how || '')}${pl.dl > 0.02 ? ` · <span class="bad">ระยะต่าง ${(pl.dl * 1000).toFixed(0)} มม.</span>` : ''}</div>` : '<span class="muted">ยังไม่วาง</span>'}</td>
          <td style="white-space:nowrap">${ed && !sol.err ? `<button class="btn sm" data-place="${s.id}">${pl ? 'ดูรูป / วางใหม่' : 'ดูรูป / วางบนโมเดล'}</button>${pl ? `<button class="icon-btn" data-clear="${s.id}" title="ล้างตำแหน่ง">✕</button>` : ''}` : ''}</td></tr>`;
      }).join('');
      const gen = S.defects.filter(d => d.tsc?.pid === T.pid).length;
      body.innerHTML = `<div class="tsc-src"><div><b>${esc(T.name)}</b> <span class="muted">· ข้อมูล ณ ${new Date(T.at).toLocaleString('th-TH')} จาก${esc(T.how || '')}</span></div>
        <div class="ct3-row">${ed ? `<button class="btn sm" data-a="live">⟳ ดึงค่าใหม่จากระบบกล้อง</button><button class="btn sm ghost" data-a="file">นำเข้าไฟล์สำรอง</button>` : ''}<a class="btn sm ghost" href="${esc((window.__tscmLink || ''))}" target="_blank" rel="noopener" data-a="open">↗ เปิดระบบกล้องเพื่อแก้ค่า</a>
        <label class="ck"><input type="checkbox" data-a="show" ${tscShown() ? 'checked' : ''}><span>แสดงบนโมเดล</span></label></div></div>
        <div class="tsc-tbl"><table><thead><tr><th>พื้นผิว</th><th>รอยร้าว</th><th>ตรวจค่า</th><th>ตำแหน่งบนโมเดล</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="hint" style="margin:6px 0">วางพื้นผิวแรกด้วยจุดมุม/ขอบที่รู้ตำแหน่งบนโมเดล · พื้นผิวที่ยิงจุดอ้างอิงร่วมกับพื้นผิวที่วางแล้ว (เช่น MR1/MR2 = R1/R2) แอปจะหาจุดเชื่อมให้เอง</p>
        ${ed ? `<div class="ct3-row"><button class="btn primary" data-a="gen" ${placed.length ? '' : 'disabled'}>สร้าง / อัปเดตเส้นรอยร้าวในโหมดความเสียหาย (${placed.length} พื้นผิวที่วางแล้ว)</button>${gen ? `<span class="muted">มีเส้นที่สร้างไว้แล้ว ${gen} รายการ — ข้อมูลที่กรอกเพิ่มในรายการเดิมจะไม่หาย</span>` : ''}</div>` : ''}`;
    }
    $$('[data-a="file"]', body).forEach(b => b.onclick = async () => { if (await tscLoad('file')) draw(); });
    $$('[data-a="live"]', body).forEach(b => b.onclick = async () => { if (await tscLoad('live')) draw(); });
    const op = $('[data-a="open"]', body); if (op) op.onclick = async (e) => { e.preventDefault(); const mm = await import('./tscm.js'); window.open(mm.TSCM_LINK, '_blank', 'noopener'); };
    const sh = $('[data-a="show"]', body); if (sh) sh.onchange = async () => { await tscSave({ show: sh.checked }); renderContour3d(); };
    $$('[data-place]', body).forEach(b => b.onclick = () => { m.close(); startTscPlace(b.dataset.place); });
    $$('[data-clear]', body).forEach(b => b.onclick = async () => { const pl = { ...(P().tsc.place || {}) }; delete pl[b.dataset.clear]; await tscSave({ place: pl }); renderContour3d(); draw(); });
    const g = $('[data-a="gen"]', body); if (g) g.onclick = async () => { await tscGenerate(); draw(); };
  };
  draw();
}
function startTscPlace(sid) {
  if (!canEdit()) return;
  const D = tscData(), T = P().tsc, surf = D.surfaces.find(s => s.id === sid), sol = D.sols[sid];
  if (!surf || !sol || sol.err) return;
  setTool('select'); endKnownPlace(); endMarkAdd(); endTscPlace();
  const anchors = TSC.anchorsOf(sol);
  const anchor = (k) => anchors.find(a => a.key === k);
  // link points shared with surfaces already placed
  const others = Object.entries(T.place || {}).filter(([s]) => s !== sid && D.sols[s] && !D.sols[s].err).map(([s, pl]) => ({ sid: s, name: D.surfaces.find(x => x.id === s)?.name, sol: D.sols[s], pl }));
  const links = TSC.suggestLinks(sol, others);
  const old = T.place?.[sid];
  const K = S.tscPlace = { sid, slots: [{}, {}], active: 0, nq: null, floorId: null };
  if (old?.keys) { K.slots = old.keys.map((k, i) => ({ key: k, q: old.q?.[i] || null })); K.nq = old.nq || null; K.floorId = old.floorId; }
  // points of surfaces already placed, as model positions (to tie a shared reference point)
  const fromOpts = others.flatMap(o => { const f = TSC.mapper(o.pl); return TSC.anchorsOf(o.sol).filter(a => a.key.startsWith('r:') || a.outline).map(a => ({ id: `${o.sid}|${a.key}`, label: `${o.name} · ${a.label}`, q: f(a.p), nq: TSC.normalOnModel(o.sol, o.pl), floorId: o.pl.floorId })); });
  // ---- elevation picture of the surface (as seen facing it)
  const n = sol.n, rl = Math.hypot(n[0], n[1]) || 1, rt = [-n[1] / rl, n[0] / rl];
  const uv = (p) => [p[0] * rt[0] + p[1] * rt[1], p[2]];
  const all = anchors.map(a => ({ ...a, uv: uv(a.p) }));
  const us = all.map(a => a.uv[0]), zs = all.map(a => a.uv[1]);
  const u0 = Math.min(...us) - 0.3, u1 = Math.max(...us) + 0.9, z0 = Math.min(...zs) - 0.3, z1 = Math.max(...zs) + 0.3;
  const W = 440, sc = W / (u1 - u0), H = Math.max(160, Math.min(380, (z1 - z0) * sc));
  const scz = Math.min(sc, H / (z1 - z0));
  const X = (u) => (u - u0) * sc, Y = (z) => H - (z - z0) * scz;
  const PAL = ['#e11d48', '#2563eb', '#16a34a', '#ea580c', '#7c3aed', '#0891b2', '#c026d3', '#65a30d', '#dc2626', '#0d9488'];
  let svg = '';
  for (let g = Math.ceil(u0 * 2) / 2; g <= u1; g += 0.5) svg += `<line x1="${X(g)}" y1="0" x2="${X(g)}" y2="${H}" class="g${Math.abs(g % 1) < 1e-6 ? ' g1' : ''}"/>`;
  for (let g = Math.ceil(z0 * 2) / 2; g <= z1; g += 0.5) svg += `<line x1="0" y1="${Y(g)}" x2="${W}" y2="${Y(g)}" class="g${Math.abs(g % 1) < 1e-6 ? ' g1' : ''}"/>`;
  Object.entries(sol.lines).forEach(([name, L], li) => {
    const col = L.type === 'outline' ? '#64748b' : PAL[li % PAL.length];
    for (const poly of TSC.polylines(L)) svg += `<polyline points="${poly.map(p => uv(p)).map(([u, z]) => `${X(u).toFixed(1)},${Y(z).toFixed(1)}`).join(' ')}" fill="none" stroke="${col}" stroke-width="${L.type === 'outline' ? 1.5 : 2.2}" ${L.type === 'outline' ? 'stroke-dasharray="5 4"' : ''} stroke-linejoin="round"/>`;
    if (L.type !== 'outline' && L.pts.length) { const [u, z] = uv(L.pts[0].p); svg += `<text x="${X(u) + 5}" y="${Y(z) - 5}" class="ln" fill="${col}">${esc(name)}</text>`; }
  });
  for (const a of all) {
    const [x, y] = [X(a.uv[0]), Y(a.uv[1])], ref = a.key.startsWith('r:');
    const shape = ref ? `<path d="M${x} ${y - 7}L${x + 6} ${y + 4}L${x - 6} ${y + 4}Z" class="pr"/>` : a.outline ? `<rect x="${x - 4.5}" y="${y - 4.5}" width="9" height="9" class="po"/>` : `<circle cx="${x}" cy="${y}" r="2.6" class="pc"/>`;
    const lab = ref ? a.label.replace('จุดอ้างอิง ', '') : a.outline ? (a.label.split(' · ')[1] || a.label.replace('มุม/ขอบ ', '')) : '';
    svg += `<g class="pt" data-k="${esc(a.key)}"><title>${esc(a.label)}</title><circle cx="${x}" cy="${y}" r="10" class="hit"/>${shape}${lab ? `<text x="${x + 8}" y="${y + 12}" class="pl">${esc(lab)}</text>` : ''}<g class="sel"></g></g>`;
  }
  const bar = h(`<div class="tsc-panel" id="tscBar">
    <div class="tsc-head"><b>${esc(surf.name)}</b><span class="muted">${esc(surf.desc || '')}</span><button class="icon-btn" id="tscX" title="ปิด">✕</button></div>
    <div class="hint">คลิกจุดในภาพ (▲ จุดอ้างอิง · ■ มุม/ขอบ · • จุดรอยร้าว) แล้วคลิกตำแหน่งเดียวกันบนโมเดล — 2 จุด หรือ 1 จุดพร้อมทิศของผิว</div>
    ${links.length ? `<div class="tsc-link">พบจุดเชื่อม: <b>${esc(links[0].labels[0])}/${esc(links[0].labels[1])}</b> = ${esc(links[0].labels[2])}/${esc(links[0].labels[3])} ของ “${esc(links[0].name)}” (ต่าง ${(links[0].err * 1000).toFixed(1)} มม.) <button class="btn sm primary" id="tscUseLink">ใช้จุดเชื่อมนี้</button></div>` : ''}
    <div class="tsc-svg"><svg viewBox="0 0 ${W} ${H}" width="100%">${svg}</svg><div class="tsc-scale muted">ตาราง 0.5 ม. · มองหน้าผนังจากฝั่งกล้อง</div></div>
    ${[0, 1].map(i => `<div class="tsc-slot" data-slot="${i}"><b class="tsc-ab">${i ? 'B' : 'A'}</b><span class="tsc-pn" data-pn="${i}"></span><button class="btn sm" data-tp="${i}"></button>
      ${fromOpts.length ? `<select class="inp" data-from="${i}"><option value="">หรือใช้ตำแหน่งจุดของแผลที่วางแล้ว…</option>${fromOpts.map(o => `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join('')}</select>` : ''}</div>`).join('')}
    <details class="tsc-more"><summary>พิมพ์พิกัดบนโมเดลเอง / ทิศของผิว</summary>
      ${[0, 1].map(i => `<div class="kc-row tsc-xyz"><span class="muted">${i ? 'B' : 'A'} (ม.)</span>${['x', 'y', 'z'].map(a => `<input class="inp" data-tq="${i}" data-ax="${a}" inputmode="decimal" placeholder="${a}">`).join('')}</div>`).join('')}
      <div class="kc-row tsc-xyz"><span class="muted">ผิวที่ยิงหันไปทาง</span><select class="inp" id="tscNrm"><option value="">อัตโนมัติ (จากผิวที่คลิก)</option><option value="1,0,0">+X</option><option value="-1,0,0">−X</option><option value="0,0,1">+Z</option><option value="0,0,-1">−Z</option><option value="0,1,0">+Y (พื้น)</option><option value="0,-1,0">−Y (ท้องพื้น)</option></select></div>
    </details>
    <div class="kc-msg" id="tscMsg"></div>
    <div class="ct3-row" style="margin-top:6px"><button class="btn sm primary" id="tscOk">บันทึกตำแหน่ง</button><button class="btn sm" id="tscClr">ล้างจุดที่เลือก</button><button class="btn sm" id="tscNo">ยกเลิก</button></div></div>`);
  $('#canvas').appendChild(bar); K.bar = bar;
  const solve = () => {
    const s = K.slots; if (!(s[0].key && s[0].q)) return null;
    const pr = s.filter(x => x.key && x.q).map(x => ({ p: anchor(x.key).p, q: x.q }));
    if (pr.length === 1 && !(K.nOverride || K.nq)) return null;
    const r = TSC.solvePlace(pr, sol.n, K.nOverride || K.nq);
    if (r.err) return r;
    return { ...r, floorId: K.floorId, keys: s.map(x => x.key || null), q: s.map(x => x.q || null), nq: K.nOverride || K.nq, at: Date.now() };
  };
  const fillXYZ = () => $$('[data-tq]', bar).forEach(el => { const q = K.slots[+el.dataset.tq].q; const v = q ? q['xyz'.indexOf(el.dataset.ax)] : ''; if (document.activeElement !== el) el.value = v === '' ? '' : (+v).toFixed(3); });
  const draw = () => {
    fillXYZ();
    $$('.pt', bar).forEach(g => { const i = K.slots.findIndex(s => s.key === g.dataset.k); g.classList.toggle('on', i >= 0); $('.sel', g).innerHTML = i >= 0 ? (() => { const c = $('.hit', g); return `<circle cx="${c.getAttribute('cx')}" cy="${c.getAttribute('cy')}" r="9" class="ring"/><text x="${+c.getAttribute('cx') - 4}" y="${+c.getAttribute('cy') - 12}" class="ab">${i ? 'B' : 'A'}</text>`; })() : ''; });
    [0, 1].forEach(i => {
      const sl = K.slots[i], a = sl.key && anchor(sl.key);
      $(`[data-pn="${i}"]`, bar).textContent = a ? a.label : (i ? 'ยังไม่เลือก (ไม่บังคับ)' : 'ยังไม่เลือก — คลิกจุดในภาพ');
      const b = $(`[data-tp="${i}"]`, bar);
      b.textContent = !a ? '—' : sl.q ? (sl.from ? `✓ ${sl.from}` : '✓ ตรึงแล้ว (คลิกใหม่เพื่อแก้)') : (K.active === i ? '👆 คลิกบนโมเดล…' : 'คลิกตำแหน่งบนโมเดล');
      b.disabled = !a; b.classList.toggle('primary', !!a && K.active === i && !sl.q);
      $(`[data-slot="${i}"]`, bar).classList.toggle('act', K.active === i);
    });
    const r = solve(), msg = $('#tscMsg', bar);
    K.preview = r && !r.err ? r : null;
    msg.className = 'kc-msg' + (r?.err || r?.dl > 0.02 ? ' bad' : '');
    msg.textContent = !r ? 'ยังตรึงไม่ครบ — จุดเดียวต้องเลือกทิศของผิว หรือคลิกบนผิวตรงจุดนั้น' : r.err ? r.err : `วางด้วย${r.how}${K.slots[1].q ? ` · ระยะ A–B ในค่ากล้องกับบนโมเดลต่างกัน ${(r.dl * 1000).toFixed(0)} มม.${r.dl > 0.02 ? ' — ตรวจว่าเลือกจุดตรงกันหรือไม่' : ''}` : ''}`;
    renderContour3d();
  };
  $$('.pt', bar).forEach(g => g.onclick = () => {
    let i = K.active; if (K.slots[i].key && K.slots[i].q && !K.slots[1 - i].q) i = 1 - i;
    K.slots[i] = { key: g.dataset.k }; K.active = i; draw();
  });
  $$('[data-tp]', bar).forEach(b => b.onclick = () => { K.active = +b.dataset.tp; draw(); });
  $$('[data-from]', bar).forEach(s => s.onchange = () => {
    const i = +s.dataset.from, o = fromOpts.find(x => x.id === s.value); if (!o) return;
    if (!K.slots[i].key) { toast(`เลือกจุดในภาพสำหรับ ${i ? 'B' : 'A'} ก่อน`, 'error'); s.value = ''; return; }
    K.slots[i] = { key: K.slots[i].key, q: o.q, from: o.label }; K.nq = K.nq || o.nq; K.floorId = o.floorId; s.value = ''; if (i === 0 && !K.slots[1].q) K.active = 1; draw();
  });
  $$('[data-tq]', bar).forEach(el => el.oninput = () => {
    const i = +el.dataset.tq, v = ['x', 'y', 'z'].map(a => parseFloat($(`[data-tq="${i}"][data-ax="${a}"]`, bar).value));
    if (!K.slots[i].key) return;
    if (v.every(isFinite)) { K.slots[i] = { key: K.slots[i].key, q: v, typed: true }; if (!K.floorId) K.floorId = S.floorId; draw(); }
  });
  $('#tscNrm', bar).onchange = (e) => { K.nOverride = e.target.value ? e.target.value.split(',').map(Number) : null; draw(); };
  const ul = $('#tscUseLink', bar);
  if (ul) ul.onclick = () => {
    const L = links[0], o = others.find(x => x.sid === L.sid), f = TSC.mapper(o.pl);
    K.slots = [0, 1].map(i => ({ key: 'r:' + L.mine[i], q: f(o.sol.refs[L.theirs[i]].p), from: `${L.labels[2 + i]} ของ ${o.name}` }));
    K.nq = TSC.normalOnModel(o.sol, o.pl); K.floorId = o.pl.floorId;
    draw();
  };
  K.click = (hit) => {
    const i = K.active;
    if (!K.slots[i].key) { toast('คลิกเลือกจุดในภาพก่อน แล้วค่อยคลิกบนโมเดล', 'error'); return; }
    if (K.floorId && hit.modelId !== K.floorId && K.slots[1 - i].q) { toast('คลิกบนโมเดลเดียวกับอีกจุด', 'error'); return; }
    K.floorId = hit.modelId;
    K.slots[i] = { key: K.slots[i].key, q: hit.local.map(v => +(+v).toFixed(4)) };
    if (hit.normal) { const a = S.viewer.toLocal(hit.modelId, hit.point), b = S.viewer.toLocal(hit.modelId, hit.point.clone().add(hit.normal)); K.nq = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; }
    if (i === 0 && !K.slots[1].q) K.active = 1;
    draw();
  };
  $('#tscNo', bar).onclick = endTscPlace; $('#tscX', bar).onclick = endTscPlace;
  $('#tscClr', bar).onclick = () => { K.slots = [{}, {}]; K.active = 0; K.nq = null; K.nOverride = null; K.floorId = null; $('#tscNrm', bar).value = ''; draw(); };
  $('#tscOk', bar).onclick = async () => {
    const r = solve(); if (!r || r.err) { toast(r?.err || 'ตรึงจุด A ก่อน (จุดเดียวต้องเลือกทิศของผิว)', 'error'); return; }
    await tscSave({ place: { ...(P().tsc.place || {}), [sid]: r } });
    endTscPlace(); renderContour3d();
    toast(`วาง “${surf.name}” แล้ว — กด ⋯ → รอยร้าวจากระบบบันทึกพิกัด เพื่อวางแผลถัดไปหรือสร้างเส้นรอยร้าว`, 'ok', 6000);
  };
  draw();
}
function endTscPlace() { if (!S?.tscPlace) return; S.tscPlace.bar?.remove(); S.tscPlace = null; renderContour3d(); }
async function tscGenerate() {
  const T = P().tsc, D = tscData(), p = P(); if (!D) return;
  const createdBy = await whoAmI();
  const elOf = { wall: 'ผนัง', floor: 'พื้น', ceiling: 'ท้องพื้น' };
  const want = new Map();
  for (const [sid, pl] of Object.entries(T.place || {})) {
    const sol = D.sols[sid], surf = D.surfaces.find(s => s.id === sid);
    if (!sol || sol.err || !surf || !S.floors.some(f => f.id === pl.floorId)) continue;
    const f = TSC.mapper(pl), n = TSC.normalOnModel(sol, pl), off = (q) => { const r = f(q); return r.map((v, i) => +(v + n[i] * 0.003).toFixed(4)); };
    for (const [name, L] of Object.entries(sol.lines)) {
      if (L.type === 'outline') continue;
      const ws = L.pts.map(x => parseFloat(x.w)).filter(isFinite);
      TSC.polylines(L).forEach((poly, k) => want.set(`${sid}|${name}|${k}`, { sid, name, k, surf, floorId: pl.floorId, pts: poly.map(off), maxW: ws.length ? Math.max(...ws) : null, note: L.note }));
    }
  }
  let nNew = 0, nUpd = 0, nDel = 0, nKeep = 0;
  for (const [key, w] of want) {
    const remark = `รอยร้าว ${w.name}${w.k ? ' (แนวแยก)' : ''} · ${w.surf.name}${w.maxW != null ? ` · กว้างสุด ${w.maxW} มม.` : ''}${w.note ? ` · ${w.note}` : ''} — ตำแหน่งจากระบบบันทึกพิกัดรอยร้าว (Total Station)`;
    const d = S.defects.find(x => x.tsc?.pid === T.pid && x.tsc.key === key);
    if (d) {
      d.pts = w.pts; d.floorId = w.floorId; d.tsc = { ...d.tsc, at: T.at };
      autoSize(d); await db.put('defects', d); nUpd++;
    } else {
      const nd = { id: uid(), projectId: p.id, floorId: w.floorId, no: suggestNo(p, S.defects), shape: 'line', pts: w.pts, type: 'structural',
        data: { element: elOf[w.surf.type] || 'ผนัง', title: 'คอนกรีตแตกร้าว', zone: ['ภายในอาคาร'], remark }, photoIds: [], createdAt: Date.now(), createdBy,
        tsc: { pid: T.pid, key, at: T.at } };
      if (!p.templates?.structural) nd.type = p.defaultType || 'structural';
      autoSize(nd); await db.put('defects', nd); S.defects.push(nd); nNew++;
    }
  }
  for (const d of [...S.defects]) {
    if (d.tsc?.pid !== T.pid || want.has(d.tsc.key)) continue;
    if ((d.photoIds || []).length) { nKeep++; continue; }
    await db.del('defects', d.id); S.defects = S.defects.filter(x => x !== d); nDel++;
  }
  await touch(p); renderTabs(); renderList(); renderPins(); renderRight();
  toast(`เส้นรอยร้าว: ใหม่ ${nNew} · อัปเดตตำแหน่ง ${nUpd}${nDel ? ` · ลบ ${nDel} (เส้นไม่มีในค่ากล้องแล้ว)` : ''}${nKeep ? ` · คงไว้ ${nKeep} (มีรูปแนบ — ตรวจและลบเอง)` : ''}`, 'ok', 7000);
}
function toggleCt() {
  try { localStorage.setItem('ir3_ct_model', ctShown() ? '0' : '1'); } catch { /* */ }
  renderTools(); renderContour3d();
}
async function saveCt(st, patch) {
  const v = { ...(ctVal(st) || {}), ...patch };
  if (v.data) v.sum = ctSummary(v);
  v.at = Date.now();
  st.tests[CT_TEST] = v; st.updatedAt = Date.now();
  await db.put('defects', st); await touch(P());
}
// the contour map image is the pin's first photo (replaced on every save of the survey)
async function ctImage(st) {
  const v = ctVal(st);
  let png = null;
  try { png = await contourPng(v, st.codes?.[CT_TEST] || st.code); } catch (e) { console.warn(e); }
  st.photoIds ||= [];
  if (v.imgId) { st.photoIds = st.photoIds.filter(x => x !== v.imgId); try { forgetUrl(v.imgId); await db.delBlob(v.imgId); } catch { /* */ } delete v.imgId; }
  if (png) { v.imgId = await db.putBlob(png); st.photoIds.unshift(v.imgId); }
  await db.put('defects', st); await touch(P());
}
async function openContourPin(st, id, mode) {
  if (mode === 'refs') { startCtRefs(st); return; }
  const { openContourEditor } = await import('./contour-editor.js');
  const label = st.codes?.[CT_TEST] || st.code;
  openContourEditor({
    floor: { id: st.id, name: `${modelOf(st.floorId)?.name || ''} · ${label}`, contour: ctVal(st) || {} }, projectName: P().name, editable: canEdit(),
    onSave: async (data) => {
      await saveCt(st, { data });
      await ctImage(st);
      renderContour3d(); renderTools(); renderList(); renderPins();
      if (S.selectedId === st.id) renderRight(true);
    },
    onRefs: () => { $('.ct-ed')?.remove(); startCtRefs(st); },
  });
}

// place on the model: pick 2–3 survey points and click where each one is on the model
function startCtRefs(st) {
  if (!canEdit()) return;
  const v = ctVal(st);
  if (!v?.data) { toast('ยังไม่มีข้อมูลสำรวจระดับ — กด “กรอก / แก้ข้อมูลสำรวจระดับ” ก่อน', 'error', 4500); return; }
  const Sv = surveyOf(v);
  const ids = [...Sv.coords.keys()];
  if (ids.length < 2) { toast('ต้องมีจุดสำรวจที่มีพิกัดอย่างน้อย 2 จุด', 'error'); return; }
  if (!Sv.T.length) { toast('ข้อมูลยังสร้างผิวระดับไม่ได้ (ต้องมีจุดที่มีทั้งพิกัดและค่าระดับอย่างน้อย 3 จุด)', 'error', 5000); return; }
  endCtRefs(); setTool('select');
  if (st.floorId !== S.floorId) selectFloor(st.floorId);
  const P0 = (id) => Sv.coords.get(id);
  let refs = [0, 1, 2].map(i => ({ id: v.refs3?.[i]?.id || '', p: v.refs3?.[i]?.p ? [...v.refs3[i].p] : null }));
  if (!refs.some(r => r.id)) { // suggest three well-spread points
    const a = ids.reduce((b, id) => (P0(id).x + P0(id).y < P0(b).x + P0(b).y ? id : b), ids[0]);
    const d2 = (u, w) => (P0(u).x - P0(w).x) ** 2 + (P0(u).y - P0(w).y) ** 2;
    const b = ids.reduce((m, id) => (d2(a, id) > d2(a, m) ? id : m), ids[0]);
    const ar = (id) => Math.abs((P0(b).x - P0(a).x) * (P0(id).y - P0(a).y) - (P0(b).y - P0(a).y) * (P0(id).x - P0(a).x));
    const cc = ids.length > 2 ? ids.filter(id => id !== a && id !== b).reduce((m, id) => (ar(id) > ar(m) ? id : m)) : '';
    refs = [a, b, cc].map(id => ({ id, p: null }));
  }
  const COLORS = ['#e11d48', '#2563eb', '#0f766e'];
  const label = st.codes?.[CT_TEST] || st.code;
  const opt = (sel) => `<option value="">— เลือกจุด —</option>${ids.map(id => `<option value="${esc(id)}" ${id === sel ? 'selected' : ''}>${esc(id)} (E ${P0(id).x.toFixed(2)}, N ${P0(id).y.toFixed(2)})</option>`).join('')}`;
  const bar = h(`<div class="ct3-bar" id="ct3Bar"><div class="ct3-h"><b>วาง Contour ${esc(label)} บนโมเดล</b><span class="muted">เลือกจุดสำรวจที่เห็นตำแหน่งชัด (มุมเสา มุมผนัง) แล้วคลิกตำแหน่งนั้นบนโมเดล · อย่างน้อย 2 จุด แนะนำ 3 จุด</span></div>
    <div class="ct3-slots">${refs.map((r, i) => `<div class="ct3-slot" data-s="${i}"><b style="color:${COLORS[i]}">${i + 1}</b><select class="inp" data-id="${i}">${opt(r.id)}</select><button type="button" class="btn sm" data-pick="${i}"></button></div>`).join('')}</div>
    <div class="ct3-row"><label>ขยายความต่างระดับ <select class="inp" id="ct3Ex">${[1, 10, 25, 50, 100].map(x => `<option value="${x}" ${(+v.exag || 1) === x ? 'selected' : ''}>×${x}</option>`).join('')}</select></label>
      <span class="ct3-msg" id="ct3Msg"></span></div>
    <div class="ct3-row end"><button class="btn sm ghost" id="ct3Clr">ล้างตำแหน่ง</button><span class="spacer"></span><button class="btn sm" id="ct3No">ยกเลิก</button><button class="btn sm primary" id="ct3Ok">บันทึก</button></div></div>`);
  $('#canvas').appendChild(bar);
  const R = S.ctRef = { st, refs, active: Math.max(0, refs.findIndex(r => r.id && !r.p)), bar, exag: +v.exag || 1 };
  const filled = () => R.refs.filter(r => r.id && r.p);
  const draw = () => {
    R.refs.forEach((r, i) => { const b = $(`[data-pick="${i}"]`, bar); b.textContent = r.p ? '✓ คลิกใหม่' : 'คลิกบนโมเดล'; b.classList.toggle('primary', i === R.active); $(`[data-s="${i}"]`, bar).classList.toggle('on', i === R.active); });
    S.viewer.setDraft(filled().map(r => S.viewer.toWorld(st.floorId, r.p)), { color: '#0f766e' });
    const tmp = { ...v, refs3: filled(), exag: R.exag };
    const F = fit3(tmp);
    renderContour3d({ st, obj: F ? contourObject(tmp) : null });
    const msg = $('#ct3Msg', bar);
    if (!F) { msg.className = 'ct3-msg'; msg.innerHTML = `กำลังวางจุดที่ <b style="color:${COLORS[R.active]}">${R.active + 1}${R.refs[R.active].id ? ' (' + esc(R.refs[R.active].id) + ')' : ''}</b> — คลิกตำแหน่งบนโมเดล`; return; }
    const bad = F.resid.some(r => r.d > 0.05) || F.scaleDev > 2 || (F.dyRes != null && F.dyRes > 0.05);
    msg.className = 'ct3-msg' + (bad ? ' bad' : '');
    msg.innerHTML = `หมุน ${F.rot.toFixed(1)}° · มาตราส่วนต่างจากโมเดล ${F.scaleDev.toFixed(1)}%${F.scaleDev > 2 ? ' (ควรใกล้ 0 — ตรวจจุดที่คลิก)' : ''}` +
      (F.check ? ` · ค่าคลาดเคลื่อนแนวราบ ${F.resid.map(r => `${esc(r.id)} ${(r.d * 1000).toFixed(0)} มม.`).join(', ')}` : ' · วางจุดที่ 3 เพื่อตรวจความถูกต้อง') +
      (F.dyRes != null ? ` · ต่างระดับระหว่างจุดอ้างอิง ±${(F.dyRes * 1000).toFixed(0)} มม.` : '');
  };
  $$('[data-id]', bar).forEach(s => s.onchange = () => { const i = +s.dataset.id; R.refs[i].id = s.value; R.refs[i].p = null; R.active = i; draw(); });
  $$('[data-pick]', bar).forEach(b => b.onclick = () => { R.active = +b.dataset.pick; draw(); });
  $('#ct3Ex', bar).onchange = (e) => { R.exag = +e.target.value; draw(); };
  $('#ct3Clr', bar).onclick = () => { R.refs.forEach(r => { r.p = null; }); R.active = 0; draw(); };
  $('#ct3No', bar).onclick = () => endCtRefs();
  $('#ct3Ok', bar).onclick = async () => {
    const pr = filled();
    if (pr.length === 1) { toast('วางอย่างน้อย 2 จุด หรือกด “ล้างตำแหน่ง”', 'error'); return; }
    if (new Set(pr.map(r => r.id)).size !== pr.length) { toast('เลือกจุดสำรวจซ้ำกัน', 'error'); return; }
    if (pr.length >= 2 && !fit3({ ...v, refs3: pr })) { toast('จุดที่วางซ้อนกันหรืออยู่แนวเดียวกัน — เลือกจุดที่อยู่ห่างกัน', 'error'); return; }
    await saveCt(st, { refs3: pr.map(r => ({ id: r.id, p: r.p.map(x => +x.toFixed(4)) })), exag: R.exag });
    endCtRefs();
    if (pr.length >= 2 && !ctShown()) toggleCt();
    renderContour3d(); renderTools(); renderList(); renderPins(); if (S.selectedId === st.id) renderRight(true);
    toast(pr.length >= 2 ? 'วาง Contour บนโมเดลแล้ว' : 'ล้างการวางบนโมเดลแล้ว', 'ok', 3500);
  };
  R.draw = draw;
  draw();
}
function ctRefClick(hit) {
  const R = S.ctRef, r = R.refs[R.active];
  if (!r.id) { toast(`เลือกจุดสำรวจของจุดที่ ${R.active + 1} ก่อน`, 'error'); return; }
  r.p = S.viewer.toLocal(R.st.floorId, hit.point);
  const nx = R.refs.findIndex((x, i) => i !== R.active && x.id && !x.p);
  if (nx >= 0) R.active = nx;
  R.draw();
}
function endCtRefs() {
  if (!S?.ctRef) return;
  S.ctRef.bar?.remove(); S.ctRef = null;
  S.viewer?.setDraft([]); renderContour3d();
}
// level read-out for a clicked point inside a placed survey area
function ctLevelText(hit) {
  for (const st of S.tests) {
    const v = ctVal(st);
    if (!v?.data || !(v.refs3?.length >= 2)) continue;
    try {
      const r = levelAt3(v, S.viewer.toLocal(st.floorId, hit.point));
      if (r) return `<br><span style="color:#8b5a2b">〰 ${esc(st.codes?.[CT_TEST] || st.code)}: ระดับ ≈ ${sgn(r.z)} ม. · ความชัน ${r.slope.toFixed(1)}%</span>`;
    } catch { /* */ }
  }
  return '';
}

// ===================================================================== several areas in one project
// Each model can be one inspected area (e.g. floors 5–6 and floors 21–22 of a tower, surveyed separately).
// "ทุกพื้นที่" shows every model where it sits in the building (name tag above each); "เฉพาะพื้นที่นี้" shows only the
// current model. Models that do not overlap are placed with known coordinates (a grid crossing, a floor level).
const soloKey = () => 'ir3_solo_' + P().id;
// "all areas" needs every model tied to the project frame: two reference points with known coordinates,
// or matched to another model that is itself tied (2 point pairs)
function placedOk(f, seen = new Set()) {
  const r = f?.ref; if (!r || seen.has(f.id)) return false;
  if (r.kind === 'known') return (r.pts || []).length >= 2;
  if (r.kind === 'align') { seen.add(f.id); return placedOk(S.floors.find(g => g.id === r.to), seen); }
  return false;
}
const unplaced = () => S.floors.filter(f => !placedOk(f));
// a model without reference coordinates is always seen on its own
const isSolo = () => S.floors.length > 1 && (localStorage.getItem(soloKey()) === '1' || !placedOk(curFloor()));
function needPlaceDialog() {
  const miss = unplaced();
  const body = h(`<div><p style="margin:0 0 8px">มุมมอง “ทุกพื้นที่” แสดงเฉพาะโมเดลที่กรอกพิกัดจริง (หรือพิกัดคร่าว ๆ) ของจุดอ้างอิงบนโมเดลไว้อย่างน้อย 2 จุด เพื่อให้แต่ละโมเดลอยู่ถูกตำแหน่งและทิศทางเมื่อนำมาแสดงรวมกัน — โมเดลที่ยังไม่กรอกจะไม่แสดงในมุมมองนี้ แต่ยังเปิดดูทีละโมเดลได้ตามปกติ</p>
    <p class="muted" style="margin:0 0 6px">ยังไม่ได้กรอก ${miss.length} จาก ${S.floors.length} โมเดล:</p>
    <div class="lmk-list">${miss.map(f => `<div class="lmk-row"><b style="flex:1">${esc(f.name)}</b>${canEdit() ? `<button class="btn sm primary" data-pf="${f.id}">กรอกพิกัดจุดอ้างอิง</button>` : ''}</div>`).join('')}</div>
    <p class="hint" style="margin:8px 0 0">จุดอ้างอิงใช้จุดไหนก็ได้ที่รู้พิกัด เช่น มุมเสา จุดตัดเส้นกริด มุมผนังอาคาร · ถ้าโมเดลซ้อนกับโมเดลที่กรอกพิกัดแล้ว ใช้ “⋮ จัดการโมเดล → จัดตำแหน่งให้ตรงกับโมเดลอื่น” แทนได้</p>${canEdit() ? '' : '<p class="hint">ต้องเข้าสู่ระบบด้วยรหัสแก้ไขจึงจะกรอกได้</p>'}</div>`);
  const m = modal({ title: S.floors.length - miss.length ? 'โมเดลที่ยังไม่แสดงในทุกพื้นที่' : 'ยังแสดงทุกพื้นที่ไม่ได้', body, actions: [{ label: 'ปิด' }] });
  $$('[data-pf]', body).forEach(b => b.onclick = () => { m.close(); startKnownPlace(S.floors.find(f => f.id === b.dataset.pf)); });
}
function setSolo(on) {
  try { localStorage.setItem(soloKey(), on ? '1' : '0'); } catch { /* */ }
  applyVisibility();
  renderTabs(); renderPins(); updateCutRange();
  const f = curFloor();
  if (on && f) fitModel(f); else S.viewer?.setView('iso');
}
function applyVisibility() { S.floors.forEach(f => { if (S.viewer?.models.has(f.id)) S.viewer.updateModel(viewRec(f)); }); renderModelLabels(); }
function marksShown() { return localStorage.getItem('ir3_marks') !== '0'; }
function renderMarks() {
  if (!S?.viewer) return;
  S.viewer.setLandmarks(marksShown() ? S.floors.flatMap(f => (f.marks || []).map(m => ({ modelId: f.id, text: m.text, p: m.p }))) : [], S.floorId);
}
// tags for what surrounds the model (building wall, aisle, next rack…): shown on the model and in report pictures
function marksDialog(f) {
  const list = JSON.parse(JSON.stringify(f.marks || []));
  const body = h(`<div><p class="hint" style="margin:0 0 6px">ป้ายบอกสิ่งที่อยู่รอบโมเดล เช่น ผนังอาคาร ทางเดินรถ ชั้นวางข้างเคียง — แสดงบนโมเดลและในภาพของรายงาน</p>
    <div class="lmk-list"></div>
    <div class="ct3-row"><button class="btn sm" data-a="add">＋ เพิ่มป้าย (คลิกตำแหน่งบนโมเดล)</button><button class="btn sm ghost" data-a="file">นำเข้าจากไฟล์ info.json / .zip ของชั้นวาง</button></div></div>`);
  const draw = () => {
    $('.lmk-list', body).innerHTML = list.length ? list.map((m, i) => `<div class="lmk-row"><input class="inp" data-i="${i}" value="${esc(m.text)}"><span class="muted">${esc(m.side ? m.side + ' · ' : '')}${m.p.map(v => v.toFixed(2)).join(', ')}</span><button class="icon-btn" data-del="${i}" title="ลบป้าย">🗑</button></div>`).join('') : '<p class="muted" style="margin:4px 0">ยังไม่มีป้าย</p>';
    $$('[data-i]', body).forEach(el => el.oninput = () => { list[+el.dataset.i].text = el.value; });
    $$('[data-del]', body).forEach(el => el.onclick = () => { list.splice(+el.dataset.del, 1); draw(); });
  };
  draw();
  const save = async () => { f.marks = list.filter(m => String(m.text).trim()).map(m => ({ ...m, text: String(m.text).trim() })); await saveModel(f); };
  const m = modal({ title: `ป้ายรอบโมเดล “${f.name}”`, body, wide: true, actions: [{ label: 'ยกเลิก' }, { label: 'บันทึก', kind: 'primary', onClick: async () => { await save(); toast('บันทึกป้ายแล้ว', 'ok'); } }] });
  $('[data-a="add"]', body).onclick = async () => { await save(); m.close(); startMarkAdd(f); };
  $('[data-a="file"]', body).onclick = async () => {
    const [file] = await pickFiles({ accept: '.json,.zip' }); if (!file) return;
    try {
      let info;
      if (/\.zip$/i.test(file.name)) { await loadScript('vendor/jszip.min.js'); const z = await JSZip.loadAsync(file); const n = Object.keys(z.files).find(x => /info\.json$/i.test(x)); if (!n) throw new Error('ไม่พบไฟล์ info.json ใน zip'); info = JSON.parse(await z.file(n).async('string')); }
      else info = JSON.parse(await file.text());
      const mk = marksFromInfo(info, f);
      if (!mk.length) throw new Error('ไม่พบรายการ landmarks ในไฟล์');
      const keep = list.filter(a => !mk.some(b => b.text === a.text && b.p.every((v, i) => Math.abs(v - a.p[i]) < 1e-3)));
      list.length = 0; list.push(...keep, ...mk); draw();
      toast(`เพิ่ม ${mk.length} ป้ายจากไฟล์ — กด “บันทึก”`, 'ok');
    } catch (e) { toast('อ่านไฟล์ไม่ได้: ' + e.message, 'error', 6000); }
  };
}
function startMarkAdd(f) {
  if (!canEdit()) return;
  setTool('select'); endMarkAdd(); endKnownPlace();
  const bar = h(`<div class="kc-bar" id="mkBar"><b>คลิกตำแหน่งบนโมเดล “${esc(f.name)}” ที่จะวางป้าย</b> <span class="muted">(เช่น ด้านที่ติดผนังอาคาร) · Esc เพื่อเลิก</span> <button class="btn sm" id="mkNo">เสร็จ</button></div>`);
  $('#canvas').appendChild(bar); $('#mkNo', bar).onclick = endMarkAdd;
  S.markAdd = { f, bar, click: async (hit) => {
    if (hit.modelId !== f.id) { toast(`คลิกบน “${f.name}”`, 'error'); return; }
    const text = await promptBox('ข้อความบนป้าย', '', { label: 'ข้อความ', placeholder: 'เช่น ผนังอาคาร / ทางเดินรถ / Rack A' });
    if (!text) return;
    f.marks = [...(f.marks || []), { id: uid(), text: text.trim(), p: hit.local.map(v => Math.round(v * 1000) / 1000) }];
    await saveModel(f); toast('เพิ่มป้ายแล้ว — คลิกต่อเพื่อเพิ่มอีก หรือกด “เสร็จ”', 'ok');
  } };
}
function endMarkAdd() { if (!S?.markAdd) return; S.markAdd.bar?.remove(); S.markAdd = null; }
function renderModelLabels() {
  if (!S?.viewer) return;
  renderMarks();
  const show = S.floors.length > 1 && !isSolo() && localStorage.getItem('ir3_mlabels') !== '0';
  // name tags only for areas that stand apart; models placed on top of one another get none (the tags would stack)
  const boxes = new Map(S.floors.map(f => [f.id, S.viewer.models.has(f.id) ? new THREE.Box3().expandByObject(S.viewer.models.get(f.id).outer) : null]));
  const apart = (f) => { const b = boxes.get(f.id); if (!b || b.isEmpty()) return false; return !S.floors.some(g => g !== f && g.visible !== false && boxes.get(g.id) && !boxes.get(g.id).isEmpty() && boxes.get(g.id).intersectsBox(b)); };
  S.viewer.setModelLabels(show ? S.floors.filter(f => f.visible !== false && apart(f)).map(f => ({ id: f.id, text: `${f.name} · ${curItems().filter(d => d.floorId === f.id).length} จุด`, on: f.id === S.floorId })) : [],
    (id) => selectFloor(id, true));
}

// place a model with known coordinates (project frame: E, N, EL in metres)
function startKnownPlace(f) {
  if (!canEdit()) return;
  setTool('select'); endKnownPlace();
  if (isSolo() || f.id !== S.floorId) { if (f.id !== S.floorId) selectFloor(f.id); }
  const bar = h(`<div class="kc-bar kc-dlg" id="kcBar"><b>วางตำแหน่ง “${esc(f.name)}” ด้วยพิกัดที่ทราบ</b>
    <div class="muted" style="font-size:12px;margin:2px 0 6px">คลิกจุดอ้างอิงบนโมเดล 2 จุดที่รู้พิกัด (จุดตัดเส้นกริด มุมเสา มุมผนังอาคาร — พิกัดคร่าว ๆ ก็ได้) แล้วแก้ช่องเป็นพิกัดของจุดนั้น · ช่องที่ไม่เปลี่ยนให้คงค่าเดิม</div>
    <div class="kc-pts">${[0, 1].map(i => `<div class="kc-pt" data-k="${i}"><div class="kc-row"><b class="kc-lb">${i ? 'B' : 'A'}</b><button type="button" class="btn sm" data-kpick="${i}">คลิกบนโมเดล</button>
      <label>E<input class="inp" data-ke="${i}" inputmode="decimal" disabled></label><label>N<input class="inp" data-kn="${i}" inputmode="decimal" disabled></label><label>EL<input class="inp" data-kz="${i}" inputmode="decimal" disabled></label></div>
      <div class="muted kc-cur" data-kcur="${i}">${i ? 'จุด B — ใช้หาทิศของโมเดล ควรห่างจากจุด A มาก ๆ' : ''}</div></div>`).join('')}</div>
    <div class="kc-msg" id="kcMsg"></div>
    <div class="ct3-row end"><button class="btn sm ghost" id="kcReset" title="ล้างการเลื่อน/หมุนทั้งหมดของโมเดลนี้">คืนค่าตำแหน่งเดิมของไฟล์</button><span class="spacer"></span><button class="btn sm" id="kcNo">ยกเลิก</button><button class="btn sm primary" id="kcOk">ใช้ตำแหน่งนี้</button></div></div>`);
  $('#canvas').appendChild(bar);
  const K = S.known = { f, bar, active: 0, pts: [null, null] };
  const num = (el) => { const v = parseFloat(String(el.value).replace(/,/g, '')); return isFinite(v) ? v : null; };
  const draw = () => {
    [0, 1].forEach(i => {
      $(`[data-k="${i}"]`, bar).classList.toggle('on', i === K.active);
      const p = K.pts[i];
      $(`[data-kpick="${i}"]`, bar).textContent = p ? '✓ คลิกใหม่' : 'คลิกบนโมเดล';
      $(`[data-kpick="${i}"]`, bar).classList.toggle('primary', i === K.active);
      $(`[data-kcur="${i}"]`, bar).textContent = p ? `จุดที่คลิก ตอนนี้อยู่ที่ ${fmtC(p.cur)} — แก้เป็นพิกัดจริงของจุดนี้` : i ? 'จุด B — ใช้หาทิศของโมเดล ควรห่างจากจุด A มาก ๆ' : '';
      ['e', 'n', 'z'].forEach(k => { $(`[data-k${k}="${i}"]`, bar).disabled = !p; });
    });
    S.viewer.setDraft(K.pts.filter(Boolean).map(p => p.world), { color: '#1f3a5f' });
    const r = solve(); const msg = $('#kcMsg', bar);
    msg.className = 'kc-msg' + (r?.warn ? ' bad' : '');
    msg.textContent = !r ? 'คลิกจุด A บนโมเดลก่อน' : r.text;
  };
  // world target from typed project coordinates
  const target = (i) => { const p = K.pts[i]; if (!p) return null; const e = num($(`[data-ke="${i}"]`, bar)), n = num($(`[data-kn="${i}"]`, bar)), z = num($(`[data-kz="${i}"]`, bar)); if (e == null || n == null || z == null) return null; const b = baseShift(); return new THREE.Vector3(e - b[0], z - b[2], -(n - b[1])); };
  const solve = () => {
    const A = K.pts[0], tA = target(0);
    if (!A || !tA) return null;
    const tf = f.tf || { x: 0, y: 0, z: 0, rot: 0, s: 1 };
    const B = K.pts[1], tB = target(1);
    let theta = 0, txt = '', warn = false;
    if (B && tB) {
      const v1 = new THREE.Vector2(B.world.x - A.world.x, B.world.z - A.world.z), v2 = new THREE.Vector2(tB.x - tA.x, tB.z - tA.z);
      if (v1.length() < 0.2 || v2.length() < 0.2) return { text: 'จุด A และ B ใกล้กันเกินไป — เลือกจุดที่ห่างกันมากขึ้น', warn: true };
      theta = Math.atan2(-v2.y, v2.x) - Math.atan2(-v1.y, v1.x);
      const dl = Math.abs(v2.length() - v1.length());
      txt = ` · หมุน ${(theta * 180 / Math.PI).toFixed(2)}°`;
      if (dl > 0.05) { txt += ` · ระยะ A–B ในโมเดลกับพิกัดที่กรอกต่างกัน ${(dl * 1000).toFixed(0)} มม. — ตรวจค่าที่กรอก`; warn = true; }
    }
    const pos = new THREE.Vector3(tf.x || 0, tf.y || 0, tf.z || 0).sub(A.world).applyAxisAngle(new THREE.Vector3(0, 1, 0), theta).add(tA);
    if (B && tB) { // height: mean of both points
      const bw = B.world.clone().sub(A.world).applyAxisAngle(new THREE.Vector3(0, 1, 0), theta).add(tA);
      pos.y += ((tB.y - bw.y) - 0) / 2;
    }
    const d = pos.clone().sub(new THREE.Vector3(tf.x || 0, tf.y || 0, tf.z || 0));
    return { tf: { x: +pos.x.toFixed(4), y: +pos.y.toFixed(4), z: +pos.z.toFixed(4), rot: +((tf.rot || 0) + theta * 180 / Math.PI).toFixed(4), s: tf.s || 1 },
      text: `เลื่อน ตะวันออก ${d.x.toFixed(3)} · เหนือ ${(-d.z).toFixed(3)} · ขึ้น ${d.y.toFixed(3)} ม.${txt}`, warn };
  };
  K.click = (hit) => {
    if (hit.modelId !== f.id) { toast(`คลิกบน “${f.name}”`, 'error'); return; }
    const cur = coordOf(f, hit.local);
    K.pts[K.active] = { world: hit.point.clone(), local: hit.local, cur };
    const i = K.active;
    $(`[data-ke="${i}"]`, bar).value = cur.e.toFixed(3); $(`[data-kn="${i}"]`, bar).value = cur.n.toFixed(3); $(`[data-kz="${i}"]`, bar).value = cur.z.toFixed(3);
    if (i === 0 && !K.pts[1]) K.active = 1;
    draw();
    $(`[data-kz="${i}"]`, bar).focus();
  };
  $$('[data-kpick]', bar).forEach(b => b.onclick = () => { K.active = +b.dataset.kpick; draw(); });
  $$('input', bar).forEach(i => i.oninput = draw);
  $('#kcNo', bar).onclick = () => endKnownPlace();
  $('#kcReset', bar).onclick = async () => {
    if (!(await confirmBox(`คืนตำแหน่ง “${f.name}” เป็นตำแหน่งเดิมของไฟล์ (ล้างการเลื่อน/หมุนทั้งหมด)? หมุดบนโมเดลนี้จะเลื่อนตามไปด้วย`))) return;
    f.tf = { x: 0, y: 0, z: 0, rot: 0, s: f.tf?.s || 1 }; delete f.ref; await saveModel(f); S.viewer.updateModel(viewRec(f)); endKnownPlace(); afterPlace(f);
  };
  $('#kcOk', bar).onclick = async () => {
    const r = solve();
    if (!r?.tf || !K.pts[1] || !target(1)) { toast('คลิกจุดอ้างอิง A และ B แล้วกรอกพิกัดให้ครบทั้ง 2 จุด', 'error'); return; }
    if (r.text && /ใกล้กันเกินไป/.test(r.text)) { toast(r.text, 'error'); return; }
    const enz = (i) => ['e', 'n', 'z'].map(k => num($(`[data-k${k}="${i}"]`, bar)));
    f.tf = r.tf;
    f.ref = { kind: 'known', pts: [0, 1].map(i => ({ local: K.pts[i].local.map(v => +(+v).toFixed(4)), enz: enz(i) })), at: Date.now() }; await saveModel(f); S.viewer.updateModel(viewRec(f));
    endKnownPlace(); afterPlace(f);
    toast(`วางตำแหน่ง “${f.name}” แล้ว — ${r.text} (แก้ตัวเลขได้ที่ “หน่วย / แกนตั้ง / ตำแหน่ง”)`, 'ok', 6000);
  };
  draw();
}
function afterPlace(f) {
  for (const d of [...S.defects].filter(x => x.floorId === f.id)) { if (autoSize(d)) db.put('defects', d); }
  applyVisibility(); renderTabs();
  updateCutRange(); renderPins(); renderModelLabels(); renderRight(true);
  if (isSolo()) fitModel(f); else S.viewer.setView('iso');
}
function endKnownPlace() { if (!S?.known) return; S.known.bar?.remove(); S.known = null; S.viewer?.setDraft([]); }
