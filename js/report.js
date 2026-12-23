// Word / PDF report for the 3D app — same layout as the 2D Inspect Recorder (Performax report: A4, TH SarabunPSK 14 pt),
// with model pictures in place of plans: one overview picture per model (its pins drawn on), and optionally a
// picture of where each heading / point is on the model. Pictures come from the live 3D viewer (setSnapshotter).
import { db } from './db.js';
import { $, $$, esc, h, modal, toast, download, downloadCapture, loadScript, loadImage, naturalCmp, safeName, thaiDateLong } from './utils.js';
import { loadBundle } from './project.js';
import { thaiDocx } from './docx-thai.js';
import { buildTestModel, testWordSections, testPdfBlocks } from './test-export.js';
import { TYPE_LABELS, fieldByRole, severityInfo, NO_SEVERITY_COLOR, textOn, fieldText, defectTitle, groupKey } from './templates.js';
import { CATS, catOf } from './export3d.js';

const DEFAULT_ORG = 'บริษัท เพอร์ฟอร์มแมกซ์ บิวดิ้ง เซอร์วิซ จำกัด';
const HEAD_FILL = 'C5D9F1';
const SHAPE_TH = { point: 'จุด', area: 'พื้นที่', rect: 'พื้นที่', line: 'เส้น' };

// pictures from the workspace viewer:
//   SNAP.model(floor, items, { w, h, markerScale }) → canvas of the whole model with the given pins
//   SNAP.items(defects, { w, h })                   → canvas centred on these pins (a heading or one point)
//   SNAP.where(defect)                               → { member, coord } text of the pin's place on the model
let SNAP = null;
export const setSnapshotter = (s) => { SNAP = s; };
const MODEL_ASPECT = 1.5; // model pictures are drawn 3:2

const reportTitle = (opts) => opts.title || 'รายการความเสียหาย-ข้อบกพร่อง';
const reportFile = (opts) => opts.fileTitle || 'รายการความเสียหาย';

export async function buildModel(projectId, floorIds = null, filter = null) {
  const { project, floors: fl0, defects } = await loadBundle(projectId);
  const floors = fl0.map(f => ({ ...f, w: MODEL_ASPECT, h: 1 }));
  const fl = floorIds ? floors.filter(f => floorIds.includes(f.id)) : floors;
  const fo = new Map(fl.map((f, i) => [f.id, i]));
  const ds = defects.filter(d => fo.has(d.floorId))
    .sort((a, b) => naturalCmp(a.no, b.no) || fo.get(a.floorId) - fo.get(b.floorId));

  let items = ds.map(d => {
    const tpl = project.templates[d.type] || project.templates.structural;
    const floor = fl[fo.get(d.floorId)];
    const sevF = fieldByRole(tpl, 'severity'), urgF = fieldByRole(tpl, 'urgency'), elF = fieldByRole(tpl, 'element'), sizeF = fieldByRole(tpl, 'size');
    const sev = sevF ? severityInfo(tpl, d.data?.[sevF.key]) : null;
    const wh = SNAP?.where?.(d) || {};
    const area = d.shape === 'area' && wh.measure ? wh.measure : null;
    return {
      d, tpl, floor, no: d.no,
      title: defectTitle(project, d),
      element: elF ? (d.data?.[elF.key] || '') : '',
      elementLabel: elF ? elF.label : 'หมวด',
      sev, sevText: sev?.label || '', urgText: urgF ? (d.data?.[urgF.key] || '') : '',
      color: sev?.color || NO_SEVERITY_COLOR,
      size: sizeF ? (d.data?.[sizeF.key] || '') : '',
      area,
      key: groupKey(project, d),
      length: d.shape === 'line' && wh.measure ? wh.measure : null, member: wh.member || '', coord: wh.coord || '',
      floorLabel: floor.name,
    };
  });

  if (filter) {
    if (filter.types?.length) items = items.filter(it => filter.types.includes(it.d.type));
    if (filter.cats) items = items.filter(it => filter.cats.includes(catOf(project, it.d)));
    if (filter.sevs?.length) items = items.filter(it => filter.sevs.includes(it.sevText || '__none'));
    if (filter.sort === 'floor') items.sort((a, b) => fo.get(a.floor.id) - fo.get(b.floor.id) || naturalCmp(a.no, b.no));
  }

  // groups (same heading → one entry)
  const gmap = new Map();
  for (const it of items) {
    if (!gmap.has(it.key)) gmap.set(it.key, { key: it.key, items: [], tpl: it.tpl, type: it.d.type });
    gmap.get(it.key).items.push(it);
  }
  const groups = [...gmap.values()];
  groups.forEach((g, i) => {
    g.index = i + 1;
    g.first = g.items[0];
    g.title = g.first.title;
    g.element = g.first.element;
    g.worst = g.items.reduce((w, it) => (it.sev && (!w.sev || it.sev.rank > w.sev.rank) ? it : w), g.items[0]);
  });

  const perFloor = fl.map(f => ({ floor: f, items: items.filter(it => it.floor.id === f.id) }));
  return { project, floors: fl, items, groups, perFloor };
}

function sevLabelOf(tpl) {
  const s = fieldByRole(tpl, 'severity'), u = fieldByRole(tpl, 'urgency');
  return [s?.label, u?.label?.replace(/^ความ/, '')].filter(Boolean).join('/') || 'ระดับความเสียหาย';
}

function positionsText(items) {
  const byFloor = new Map();
  items.forEach(it => { const k = it.floorLabel || it.floor.name; if (!byFloor.has(k)) byFloor.set(k, []); byFloor.get(k).push(it.no); });
  const parts = [...byFloor.entries()].map(([f, nos]) => `${f}: จุดที่ ${nos.join(', ')}`);
  return parts.join(' / ') + (items.length > 1 ? ` (รวม ${items.length} ${items.some(i => i.d.shape !== 'point') ? 'ตำแหน่ง' : 'จุด'})` : '');
}

// A "card" = the per-item form table seen in the reports (shared by Word & PDF)
function cardModel(entries, { grouped, showUnchecked, maxPhotos }) {
  const first = entries[0];
  const tpl = first.tpl;
  const d = first.d;
  const worst = entries.reduce((w, it) => (it.sev && (!w.sev || it.sev.rank > w.sev.rank) ? it : w), first);
  const before = [], after = [];
  for (const f of tpl.fields) {
    if (f.hidden || ['element', 'severity', 'urgency', 'title'].includes(f.role)) continue;
    let row = null;
    if (f.kind === 'checks' || f.kind === 'choice') {
      const set = new Set();
      entries.forEach(it => { const v = it.d.data?.[f.key]; (Array.isArray(v) ? v : [v]).forEach(x => x && set.add(x)); });
      const options = showUnchecked ? [...f.options, ...[...set].filter(x => !f.options.includes(x))] : [...set];
      if (!options.length) continue;
      row = { label: f.label, kind: 'boxes', options, checked: set };
    } else if (f.kind === 'list') {
      const v = d.data?.[f.key];
      const arr = (Array.isArray(v) ? v : (v ? String(v).split('\n') : [])).filter(x => String(x).trim());
      if (!arr.length) continue;
      row = { label: f.label, kind: 'list', items: arr };
    } else if (f.role === 'size' && grouped && entries.length > 1) {
      const areas = entries.map(e => e.area);
      let txt;
      if (areas.every(a => a != null)) txt = `รวมประมาณ ${areas.reduce((s, a) => s + a, 0).toFixed(2)} ตร.ม. (${entries.length} ตำแหน่ง)`;
      else if (entries.every(e => e.length != null)) txt = `รวมประมาณ ${entries.reduce((s, e) => s + e.length, 0).toFixed(2)} ม. (${entries.length} ตำแหน่ง)`;
      else {
        const sz = entries.filter(e => e.size).map(e => `จุดที่ ${e.no}: ${e.size}`);
        if (!sz.length) continue;
        txt = sz.slice(0, 8).join('; ') + (sz.length > 8 ? ' …' : '');
      }
      row = { label: f.label, kind: 'text', value: txt };
    } else {
      let v = fieldText(f, d.data?.[f.key]);
      if (f.role === 'size' && !v && first.area != null) v = `${first.area.toFixed(2)} ตร.ม.`;
      if (f.role === 'size' && !v && first.length != null) v = `ยาว ${first.length.toFixed(2)} ม.`;
      if (!v) continue;
      row = { label: f.label, kind: 'text', value: v };
    }
    (f.kind === 'textarea' || f.kind === 'list' ? after : before).push(row);
  }
  // sample photos: first photo from different points first, then extra photos
  // maxPhotos: number, Infinity = all, 0 = no photo row at all
  const photos = [];
  const has = (id) => photos.some(x => x.id === id);
  for (const it of entries) { if (it.d.photoIds?.[0] && photos.length < maxPhotos) photos.push({ id: it.d.photoIds[0], no: it.no }); }
  for (const it of entries) for (const p of (it.d.photoIds || []).slice(1)) if (photos.length < maxPhotos && !has(p)) photos.push({ id: p, no: it.no });
  // keep photos of the same point together (first photos of each point stay in front)
  if (photos.length > entries.length) {
    const order = entries.map(e => e.no);
    photos.sort((a, b) => order.indexOf(a.no) - order.indexOf(b.no));
  }
  return {
    no: grouped ? String(entries.groupIndex) : first.no,
    elementLabel: first.elementLabel, element: first.element || '-',
    sevLabel: sevLabelOf(tpl), sevText: [worst.sevText, worst.urgText].filter(Boolean).join('/') || '-', sevColor: worst.sev ? worst.color : null,
    titleLabel: (fieldByRole(tpl, 'title') || {}).label || 'หัวข้อ', title: first.title,
    before, after, photos, noPhotoRow: maxPhotos === 0, captions: grouped && entries.length > 1,
    position: grouped ? positionsText(entries) : `${first.floorLabel || first.floor.name}${first.member ? ' / ' + first.member : ''}${first.d.data?.grid ? ' / ' + first.d.data.grid : ''} (${SHAPE_TH[first.d.shape] || 'จุด'})${first.coord ? '\n' + first.coord : ''}`,
    typeLabel: TYPE_LABELS[d.type],
  };
}

// =====================================================================================
// Annotated plan rendering (canvas)
// =====================================================================================

// =====================================================================================
// Model pictures (canvas)
// =====================================================================================
async function ensureFonts() {
  try { await Promise.all([document.fonts.load('400 20px Sarabun'), document.fonts.load('700 20px Sarabun')]); } catch { /* */ }
}
function roundRect(ctx, x, y, w, hh, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + hh, r); ctx.arcTo(x + w, y + hh, x, y + hh, r);
  ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
export const IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const MAX_PIXELS = IS_IOS ? 16.5e6 : 32e6;
export const PAPER = { A3: [420, 297], A4: [297, 210] };
function fitPlan(floor, boxW, boxH) {
  const s = Math.min(boxW / (floor.w || MODEL_ASPECT), boxH / (floor.h || 1));
  return [(floor.w || MODEL_ASPECT) * s, (floor.h || 1) * s];
}
// items here are report items ({ d, no, color }) or test plan items ({ d: { shape, pts }, no, color })
async function drawModel(ctx, floor, items, x, y, W, H, markerScale = 1) {
  if (!SNAP) { ctx.fillStyle = '#eef1f6'; ctx.fillRect(x, y, W, H); return; }
  const c = await SNAP.model(floor, items, { w: Math.round(W), h: Math.round(H), markerScale });
  if (c) { ctx.drawImage(c, x, y, W, H); c.width = c.height = 0; }
}
// Model only (no page). opts: { boxMm:[w,h], dpi } for print, or { maxDim } in pixels.
export async function planCanvas(floor, items, { maxDim = 2400, boxMm = null, dpi = 300, markerScale = 1 } = {}) {
  await ensureFonts();
  floor = { ...floor, w: MODEL_ASPECT, h: 1 };
  let W, H;
  if (boxMm) { const [wMm, hMm] = fitPlan(floor, boxMm[0], boxMm[1]); const k = Math.min(dpi, 220) / 25.4; W = Math.round(wMm * k); H = Math.round(hMm * k); }
  else { W = maxDim; H = Math.round(maxDim / MODEL_ASPECT); }
  const cap = Math.sqrt(MAX_PIXELS / (W * H)); if (cap < 1) { W = Math.floor(W * cap); H = Math.floor(H * cap); }
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  await drawModel(ctx, floor, items, 0, 0, W, H, markerScale);
  return c;
}


// A whole printable page (A3/A4) with title, plan and legend, at the given dpi.
export async function planPage(floor, items, { paper = 'A3', dpi = 300, markerScale = 1, title = '', subtitle = '', legend = [], foot = '' } = {}) {
  await ensureFonts();
  floor = { ...floor, w: MODEL_ASPECT, h: 1 };
  dpi = Math.min(dpi, 220);
  const [lw, sw] = PAPER[paper];
  const land = floor.w >= floor.h;
  let pw = land ? lw : sw, ph = land ? sw : lw;
  let pxPerMm = dpi / 25.4;
  let W = Math.round(pw * pxPerMm), H = Math.round(ph * pxPerMm);
  const cap = Math.sqrt(MAX_PIXELS / (W * H));
  if (cap < 1) { pxPerMm *= cap; W = Math.floor(W * cap); H = Math.floor(H * cap); }
  const mm = (v) => v * pxPerMm;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  const M = 12, titleH = 11, legH = legend.length ? 8 : 0, footH = foot ? 5 : 0;
  // title
  ctx.fillStyle = '#1f3a5f'; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  ctx.font = `700 ${mm(5.2)}px Sarabun, sans-serif`;
  ctx.fillText(title, mm(M), mm(M + 5));
  if (subtitle) { ctx.fillStyle = '#555'; ctx.font = `400 ${mm(3.4)}px Sarabun, sans-serif`; ctx.fillText(subtitle, mm(M), mm(M + 9.6)); }
  // plan area
  const boxW = pw - 2 * M, boxH = ph - 2 * M - titleH - legH - footH;
  const [wMm, hMm] = fitPlan(floor, boxW, boxH);
  const ox = mm(M + (boxW - wMm) / 2), oy = mm(M + titleH + (boxH - hMm) / 2);
  const PW = Math.round(mm(wMm)), PH = Math.round(mm(hMm));
  await drawModel(ctx, floor, items, ox, oy, PW, PH, markerScale);
  ctx.strokeStyle = '#999'; ctx.lineWidth = Math.max(1, mm(0.2)); ctx.strokeRect(ox, oy, PW, PH);
  // legend
  if (legend.length) {
    let x = mm(M); const y = mm(ph - M - footH - 2.5);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.font = `700 ${mm(3.2)}px Sarabun, sans-serif`; ctx.fillStyle = '#16202c';
    ctx.fillText('สัญลักษณ์:', x, y); x += ctx.measureText('สัญลักษณ์:').width + mm(3);
    ctx.font = `400 ${mm(3.2)}px Sarabun, sans-serif`;
    for (const lg of legend) {
      if (lg.dashed) {
        ctx.save(); ctx.setLineDash([mm(0.9), mm(0.6)]); ctx.strokeStyle = '#1f3a5f'; ctx.lineWidth = mm(0.4);
        roundRect(ctx, x, y - mm(2), mm(6), mm(4), mm(2)); ctx.stroke(); ctx.restore();
        x += mm(8); ctx.fillStyle = '#16202c'; ctx.fillText(lg.label, x, y); x += ctx.measureText(lg.label).width + mm(5);
        continue;
      }
      ctx.beginPath(); ctx.arc(x + mm(1.6), y, mm(1.6), 0, Math.PI * 2); ctx.fillStyle = lg.color; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = mm(0.2); ctx.stroke();
      x += mm(4.6); ctx.fillStyle = '#16202c'; ctx.fillText(lg.label, x, y); x += ctx.measureText(lg.label).width + mm(5);
    }
  }
  if (foot) { ctx.fillStyle = '#777'; ctx.font = `400 ${mm(2.8)}px Sarabun, sans-serif`; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'; ctx.fillText(foot, mm(pw - M), mm(ph - M + 2)); }
  return { canvas: c, land, paper, wMm: pw, hMm: ph };
}


const canvasBlob = (c, type = 'image/png', q = 0.92) => new Promise(r => c.toBlob(r, type, q));

function legendOf(model) {
  const seen = new Map();
  for (const t of Object.values(model.project.templates)) {
    const f = fieldByRole(t, 'severity');
    (f?.options || []).forEach(o => { if (!seen.has(o.label)) seen.set(o.label, o.color); });
  }
  const list = [...seen.entries()].map(([label, color]) => ({ label, color }));
  if (model.items.some(i => !i.sev)) list.push({ label: 'ยังไม่ระบุ', color: NO_SEVERITY_COLOR });
  return list;
}

// =====================================================================================
// Export dialog

// =====================================================================================
// Export dialog
// =====================================================================================
export const EXPORT_FORMATS = [
  { id: 'word', icon: 'W', color: '#2b579a', label: 'Word (.docx)', desc: 'ภาพโมเดล + รายการตามหัวข้อ + ตาราง แก้ไขต่อได้ (รูปแบบรายงาน Performax)' },
  { id: 'pdf', icon: 'PDF', color: '#c62828', label: 'PDF', desc: 'เนื้อหาเหมือน Word พร้อมหน้าปก' },
];

export async function exportDialog(projectId, initialFmt = 'word') {
  const { project, floors, defects } = await loadBundle(projectId);
  const saved = await db.getMeta('exportPrefs', {});
  const org = await db.getMeta('orgName', DEFAULT_ORG);
  const pref = (k, dflt) => saved[k] ?? dflt;
  const sel = (name, opts, cur) => `<select name="${name}" class="inp" style="width:auto;display:inline-block;padding:2px 8px">${opts.map(([v, t]) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const ckb = (name, label, on, hint = '') => `<label class="ck"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}><span>${label}${hint ? `<br><span class="hint">${hint}</span>` : ''}</span></label>`;

  // severity levels used in this project (for filtering)
  const sevs = new Map();
  for (const t of Object.values(project.templates)) (fieldByRole(t, 'severity')?.options || []).forEach(o => sevs.set(o.label, o.color));
  const usedTypes = [...new Set(defects.map(d => d.type))];
  // photo limit for the per-heading cards: at most the photos that exist in the biggest heading
  const photosPerGroup = new Map();
  for (const d of defects) { const k = groupKey(project, d); photosPerGroup.set(k, (photosPerGroup.get(k) || 0) + (d.photoIds?.length || 0)); }
  const maxGroupPhotos = Math.max(0, ...photosPerGroup.values());
  // content categories and tests
  const { tests } = await loadBundle(projectId);
  const tModel = await buildTestModel(projectId);
  const tTypes = tModel.types;
  const catCount = (c, floorIds) => defects.filter(d => catOf(project, d) === c && (!floorIds || floorIds.includes(d.floorId))).length;
  const prefCats = pref('cats', null);

  const body = h(`<div>
    <div class="sec-title" style="margin-top:0">1. เลือกรูปแบบไฟล์</div>
    <div class="exp-formats">${EXPORT_FORMATS.map(f => `<label><input type="radio" name="fmt" value="${f.id}" ${f.id === initialFmt ? 'checked' : ''}>
      <span class="fi" style="background:${f.color}">${f.icon}</span><b>${f.label}</b><span>${f.desc}</span></label>`).join('')}</div>

    <div class="sec-title">2. ตัวเลือกการส่งออก</div>
    <div class="exp-opts" data-for="word pdf">
      ${ckb('cover', 'หน้าปก “รายการความเสียหาย-ข้อบกพร่องของโครงการ …”', false)}
      ${ckb('summary', 'ตารางสรุปจำนวนตามหัวข้อความเสียหาย', pref('summary', true))}
      ${ckb('plans', 'ภาพโมเดลพร้อมตำแหน่งที่ปัก (โมเดลละ 1 หน้า)', pref('plans', true))}
      ${ckb('views', 'ภาพตำแหน่งบนโมเดลในตารางรายการ (ต่อหัวข้อ / ต่อจุด) — ใช้มุมมองที่บันทึกไว้ของจุด ถ้ามี', pref('views', true))}
      <label class="ck"><input type="checkbox" name="groups" ${pref('groups', true) ? 'checked' : ''}><span>รายการความเสียหายแยกตามหัวข้อ (หัวข้อซ้ำแสดงครั้งเดียว) — รูปตัวอย่างต่อหัวข้อ
        <input type="number" name="groupPhotos" class="inp" min="0" max="${maxGroupPhotos}" step="1" value="${Math.min(pref('groupPhotos', 2) === 'all' ? 2 : pref('groupPhotos', 2), maxGroupPhotos)}" style="width:64px;display:inline-block;padding:3px 6px" ${pref('groupPhotos', 2) === 'all' ? 'disabled' : ''}> รูป
        <span style="display:inline-flex;gap:4px;align-items:center;margin-left:6px"><input type="checkbox" name="groupPhotosAll" ${pref('groupPhotos', 2) === 'all' ? 'checked' : ''}>ทั้งหมด</span>
        <span class="hint" id="gpHint" style="display:block"></span></span></label>
      ${ckb('table', 'ตารางตำแหน่งทุกจุด (เรียงเลขลำดับ พร้อมจำนวนรวมและสรุปรายโมเดล)', pref('table', true))}
      <label class="ck"><input type="checkbox" name="perPoint" ${pref('perPoint', false) ? 'checked' : ''}><span>แบบฟอร์มรายจุด (ทุกจุด จุดละ 1 ตาราง) — รูปต่อจุด ${sel('pointPhotos', [[0, 'ไม่ใส่รูป'], [1, '1 รูป'], [2, '2 รูป']], Math.min(2, pref('pointPhotos', 2)))}</span></label>
      ${ckb('showUnchecked', 'แสดงตัวเลือกที่ไม่ได้ติ๊ก (☐) ในแบบฟอร์ม เหมือนแบบฟอร์มกระดาษ', pref('showUnchecked', true))}
      <label class="fld" style="margin-top:8px"><span>ชื่อหน่วยงานผู้จัดทำ (แสดงบนปกและหัวกระดาษ — เว้นว่างได้)</span><input type="text" name="org" value="${esc(org)}"></label>
    </div>
    <div data-for="word pdf">
      <div class="sec-title">3. เลือกข้อมูลที่ส่งออก</div>
      <div class="fld"><span>โมเดล / พื้นที่ <a href="#" id="flAll" style="font-weight:400;margin-left:6px">เลือกทั้งหมด</a> <a href="#" id="flNone" style="font-weight:400;margin-left:4px">ไม่เลือก</a></span>
        <div class="floor-picks">${floors.map(f => `<label class="chip on"><input type="checkbox" name="floor" value="${f.id}" checked>${esc(f.name)} <span class="muted">(${defects.filter(d => d.floorId === f.id).length})</span></label>`).join('') || '<span class="muted">ยังไม่มีโมเดล</span>'}</div></div>
      <div class="fld"><span>หมวดที่ส่งออก</span><div class="floor-picks" id="catPicks">${CATS.map(c => { const n = catCount(c.id); const on = n > 0 && (!prefCats || prefCats.includes(c.id)); return `<label class="chip ${on ? 'on' : ''}"><input type="checkbox" name="fcat" value="${c.id}" ${on ? 'checked' : ''} ${n ? '' : 'disabled'}>${c.label} <span class="muted">(${n})</span></label>`; }).join('')}
        <label class="chip ${tTypes.length && pref('testsOn', true) ? 'on' : ''}" data-for="word pdf"><input type="checkbox" name="ftests" ${tTypes.length && pref('testsOn', true) ? 'checked' : ''} ${tTypes.length ? '' : 'disabled'}>ผลทดสอบ <span class="muted">(${tModel.stations.length} จุด)</span></label></div>
        <span class="hint">งานโครงสร้าง = แบบตรวจสอบโครงสร้าง และหมวด “งานโครงสร้าง” ในแบบตรวจสอบทั่วไป • งานระบบ = หมวดงานระบบไฟฟ้า สุขาภิบาล ปรับอากาศ ป้องกันอัคคีภัย ลิฟต์ • งานสถาปัตยกรรม = หมวดที่เหลือ</span></div>
      <div class="fld" data-for="word pdf"><span>การรวมไฟล์</span><div class="seg" id="modeSeg">
        <button type="button" data-mode="single" class="${pref('splitMode', 'single') === 'single' ? 'on' : ''}">รวมเป็นไฟล์เดียว</button>
        <button type="button" data-mode="split" class="${pref('splitMode', 'single') === 'split' ? 'on' : ''}">แยกไฟล์ตามหมวด (ได้ .zip)</button></div></div>
      <div class="fld" id="testBox" data-for="word pdf"><span>ผลทดสอบ</span>
        <div class="seg" id="tmergeSeg"><button type="button" data-tm="merge" class="${pref('testMerge', false) ? 'on' : ''}">รวมทุกหัวข้อทดสอบ</button><button type="button" data-tm="split" class="${pref('testMerge', false) ? '' : 'on'}">แยกตามหัวข้อทดสอบ</button></div>
        <div class="floor-picks" style="margin-top:6px">${tTypes.map(t => `<label class="chip on"><input type="checkbox" name="fttype" value="${t.id}" checked>${esc(t.short)} <span class="muted">(${tModel.stations.filter(s => s.tests?.[t.id]).length})</span></label>`).join('')}</div>
        <div data-for="word pdf">${ckb('tPlans', 'ภาพโมเดลแสดงตำแหน่งจุดทดสอบ', pref('tPlans', true))}${ckb('tCriteria', 'สรุปผลและตารางเกณฑ์ประเมินที่ใช้', pref('tCriteria', true))}</div>
        ${ckb('tEmpty', 'รวมจุดที่ปักตำแหน่งไว้แต่ยังไม่บันทึกค่า', pref('tEmpty', true))}
        <span class="hint" id="tmHint"></span></div>
      <div class="fld"><span>ระดับความเสียหาย</span><div class="floor-picks">${[...sevs.entries()].map(([l, c]) => `<label class="chip on"><input type="checkbox" name="fsev" value="${esc(l)}" checked><span class="dot" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${c}"></span>${esc(l)}</label>`).join('')}
        <label class="chip on"><input type="checkbox" name="fsev" value="__none" checked>ยังไม่ระบุ</label></div></div>
      <div class="row" style="flex-wrap:wrap">
        <label class="fld" data-for="word pdf"><span>การเรียงลำดับรายการ</span>${sel('sort', [['no', 'ตามเลขลำดับ'], ['floor', 'ตามโมเดล แล้วตามเลขลำดับ']], pref('sort', 'no'))}</label>
        <label class="fld" data-for="word pdf"><span>ความละเอียดภาพโมเดล</span>${sel('planDpi', [[150, 'ปกติ (ไฟล์เล็กกว่า)'], [220, 'สูง (คมที่สุด)']], pref('planDpi3', 150))}</label>
        <label class="fld" data-for="word pdf"><span>ขนาดหน้าภาพโมเดลในรายงาน</span>${sel('planPaper', [['A4', 'A4 (ทั้งเล่มขนาดเดียวกัน)'], ['A3', 'A3 (ภาพใหญ่)']], pref('planPaper3', 'A4'))}</label>
        <label class="fld" data-for="word pdf"><span>ขนาดหมุดบนภาพ</span>${sel('marker', [[0.6, 'เล็ก'], [1, 'ปานกลาง'], [1.4, 'ใหญ่'], [1.9, 'ใหญ่มาก']], pref('marker', 1))}</label>
        <label class="fld" data-for="word pdf"><span>ป้ายเลขบนภาพโมเดล</span><span style="display:flex;gap:6px;align-items:center">${sel('arrowMode', [['one', 'วางข้างโมเดล + ลูกศรสีเดียว'], ['tag', 'วางข้างโมเดล + ลูกศรสีตามป้าย'], ['none', 'วางที่จุด (ไม่มีลูกศร)']], pref('arrowMode', 'one'))}<input type="color" name="arrowColor" value="${esc(pref('arrowColor', '#000000'))}" title="สีลูกศร" style="width:38px;height:30px;padding:0;border:1px solid #cbd5e1;border-radius:6px"></span></label>
      </div>
      ${ckb('perLevel', 'ภาพโมเดลแยกรายชั้น (โมเดลที่กำหนดระดับชั้นไว้ — ภาพละชั้น มองจากด้านบน)', pref('perLevel', false))}
      ${ckb('previewPlans', 'ตรวจและปรับมุมภาพโมเดลก่อนส่งออก (ซูม / หมุน / เลื่อน ทีละโมเดล)', pref('previewPlans', true))}
      <p class="hint" id="expCount"></p>
    </div>
    <div id="expProg" style="display:none"><p class="muted" id="expMsg" style="margin:10px 0 0"></p><div class="progress"><div id="expBar"></div></div></div>
  </div>`);

  const current = () => ({
    fmt: $('[name=fmt]:checked', body).value,
    floorIds: $$('[name=floor]:checked', body).map(x => x.value),
    cats: $$('[name=fcat]:checked', body).map(x => x.value),
    testsOn: !!$('[name=ftests]', body)?.checked && ['word', 'pdf', 'excel'].includes($('[name=fmt]:checked', body).value),
    ttypes: $$('[name=fttype]:checked', body).map(x => x.value),
    mode: $('#modeSeg .on', body)?.dataset.mode || 'single',
    testMerge: $('#tmergeSeg .on', body)?.dataset.tm === 'merge',
    sevs: $$('[name=fsev]:checked', body).map(x => x.value),
  });
  const countMatching = () => {
    const c = current();
    const tplSev = (d) => { const t = project.templates[d.type]; const f = fieldByRole(t, 'severity'); const v = f ? d.data?.[f.key] : ''; return v && severityInfo(t, v) ? v : '__none'; };
    const n = defects.filter(d => c.floorIds.includes(d.floorId) && c.cats.includes(catOf(project, d)) && c.sevs.includes(tplSev(d))).length;
    const nt = c.testsOn ? tModel.stations.filter(s => c.floorIds.includes(s._found?.id || s.floorId) && c.ttypes.some(id => s.tests?.[id])).length : 0;
    const files = c.mode === 'split' ? c.cats.filter(id => catCount(id, c.floorIds)).length + (c.testsOn ? (c.testMerge ? 1 : c.ttypes.length) : 0) : 1;
    $('#expCount', body).textContent = `จะส่งออกความเสียหาย ${n} จาก ${defects.length} จุด${c.testsOn ? ` และจุดทดสอบ ${nt} จุด` : ''}${files > 1 ? ` • แยกเป็น ${files} ไฟล์ รวมใน .zip` : ''}`;
    $('#testBox', body).style.display = c.testsOn ? '' : 'none';
    $('#tmHint', body).textContent = c.testMerge ? 'ภาพโมเดลละ 1 หน้าแสดงทุกจุดทดสอบ (รหัสทุกการทดสอบของจุดนั้น) แล้วตามด้วยตารางผลของแต่ละการทดสอบ' : 'แต่ละการทดสอบมีบทของตัวเอง: ภาพตำแหน่งบนโมเดล ตารางผล และเกณฑ์' + (c.mode === 'split' ? ' — แยกเป็นไฟล์ละการทดสอบ' : '');
  };
  const sync = () => {
    const fmt = current().fmt;
    $$('[data-for]', body).forEach(el => { el.style.display = el.dataset.for.split(' ').includes(fmt) ? '' : 'none'; });
    $('[name=cover]', body).checked = fmt === 'pdf' ? pref('coverPdf', true) : pref('coverWord', false);
    $('.modal-foot .btn.primary', body.closest('.modal'))?.replaceChildren(document.createTextNode(`ส่งออก ${EXPORT_FORMATS.find(f => f.id === fmt).label}`));
    countMatching();
  };
  $$('[name=fmt]', body).forEach(r => r.onchange = sync);
  // photos per heading: number up to the largest heading's photo count, or all
  const gpIn = $('[name=groupPhotos]', body), gpAll = $('[name=groupPhotosAll]', body);
  const gpHint = () => { $('#gpHint', body).textContent = gpAll.checked ? `ใส่รูปทุกรูปของทุกตำแหน่งในหัวข้อนั้น (หัวข้อที่มีรูปมากที่สุด ${maxGroupPhotos} รูป)` : `กรอกได้ 0–${maxGroupPhotos} รูป (เท่าจำนวนรูปของหัวข้อที่มีรูปมากที่สุด) • 0 = ไม่ใส่รูป`; };
  gpIn.oninput = () => { const v = Math.round(+gpIn.value); if (gpIn.value !== '' && (v > maxGroupPhotos || v < 0)) gpIn.value = Math.max(0, Math.min(maxGroupPhotos, v)); };
  gpIn.onblur = () => { if (gpIn.value === '') gpIn.value = Math.min(2, maxGroupPhotos); };
  gpAll.onchange = () => { gpIn.disabled = gpAll.checked; gpHint(); };
  gpHint();
  $$('#modeSeg [data-mode], #tmergeSeg [data-tm]', body).forEach(b => b.onclick = () => { $$('button', b.parentElement).forEach(x => x.classList.toggle('on', x === b)); countMatching(); });
  $$('.floor-picks .chip', body).forEach(c => $('input', c).onchange = (e) => { c.classList.toggle('on', e.target.checked); countMatching(); });
  const setAll = (on) => (e) => { e.preventDefault(); $$('[name=floor]', body).forEach(i => { i.checked = on; i.closest('.chip').classList.toggle('on', on); }); countMatching(); };
  if ($('#flAll', body)) { $('#flAll', body).onclick = setAll(true); $('#flNone', body).onclick = setAll(false); }

  const m = modal({
    title: `ส่งออก — ${project.name}`, body, wide: true,
    actions: [
      { label: 'ยกเลิก', value: null },
      { label: 'ส่งออก', kind: 'primary', onClick: async (b) => {
        const c = current();
        const fmt = c.fmt;
        const ck = (n) => !!$(`[name=${n}]`, b)?.checked;
        const val = (n) => $(`[name=${n}]`, b)?.value;
        const opts = {
          cover: ck('cover'), summary: ck('summary'), plans: ck('plans'), groups: ck('groups'), table: ck('table'), perPoint: ck('perPoint'),
          showUnchecked: ck('showUnchecked'), groupPhotos: ck('groupPhotosAll') ? Infinity : Math.max(0, Math.min(maxGroupPhotos, Math.round(+val('groupPhotos') || 0))), pointPhotos: Math.min(2, +val('pointPhotos')),
          org: val('org').trim(), marker: +val('marker'), arrowMode: val('arrowMode') || 'one', arrowColor: val('arrowColor') || '#000000', previewPlans: ck('previewPlans'), perLevel: ck('perLevel'), planPaper: val('planPaper') || 'A4', planDpi: +val('planDpi') || 150, views: ck('views'),
          sort: val('sort'), floorIds: c.floorIds,
          filter: { cats: c.cats, sevs: c.sevs.length === sevs.size + 1 ? [] : c.sevs, sort: val('sort') },
          testOpts: { plans: ck('tPlans'), criteria: ck('tCriteria'), includeEmpty: ck('tEmpty') },
        };
        const testsOn = c.testsOn && c.ttypes.length > 0;
        if (!c.cats.length && !testsOn) { toast('เลือกอย่างน้อย 1 หมวด', 'error'); return false; }
        if (!opts.floorIds.length) { toast('เลือกอย่างน้อย 1 โมเดล', 'error'); return false; }
        if (!c.sevs.length) { toast('เลือกระดับความเสียหายอย่างน้อย 1 ระดับ', 'error'); return false; }
        if (['word', 'pdf'].includes(fmt) && c.cats.length && !(opts.cover || opts.summary || opts.plans || opts.groups || opts.table || opts.perPoint)) { toast('เลือกอย่างน้อย 1 ส่วน', 'error'); return false; }
        const { filter, floorIds, testOpts, ...keep } = opts;
        keep.groupPhotos = opts.groupPhotos === Infinity ? 'all' : opts.groupPhotos;
        keep.planDpi3 = keep.planDpi; keep.planPaper3 = keep.planPaper; delete keep.planDpi; delete keep.planPaper;
        await db.setMeta('exportPrefs', { ...saved, ...keep, [fmt === 'pdf' ? 'coverPdf' : 'coverWord']: opts.cover, lastFormat: fmt,
          cats: c.cats, testsOn: c.testsOn, splitMode: c.mode, testMerge: c.testMerge, tPlans: testOpts.plans, tCriteria: testOpts.criteria, tEmpty: testOpts.includeEmpty });
        await db.setMeta('orgName', opts.org);
        SNAP?.config?.({ callout: { mode: opts.arrowMode, color: opts.arrowColor } });
        // look over each model picture first (zoom / turn), then build the file
        if (opts.previewPlans && SNAP?.preview && (opts.plans || (testsOn && testOpts.plans))) {
          const tplSev = (d) => { const t = project.templates[d.type]; const f = fieldByRole(t, 'severity'); const v = f ? d.data?.[f.key] : ''; return v && severityInfo(t, v) ? v : '__none'; };
          const sevCol = (d) => { const t = project.templates[d.type]; const f = fieldByRole(t, 'severity'); const v = f ? d.data?.[f.key] : ''; return (v && severityInfo(t, v)?.color) || '#64748b'; };
          const shown = defects.filter(d => c.cats.includes(catOf(project, d)) && c.sevs.includes(tplSev(d)));
          let pics = floors.filter(f => opts.floorIds.includes(f.id)).map(f => ({ floor: f, items: shown.filter(d => d.floorId === f.id).map(d => ({ d, no: d.no, color: sevCol(d) })) }));
          if (opts.perLevel && SNAP.splitLevels) pics = pics.flatMap(x => SNAP.splitLevels(x.floor, x.items));
          const ok = await SNAP.preview(pics, { aspect: MODEL_ASPECT, markerScale: opts.marker });
          if (!ok) return false;
        }
        $('#expProg', b).style.display = '';
        $$('.modal-foot button', b.parentElement).forEach(x => x.disabled = true);
        const prog = (msg, frac) => { $('#expMsg', b).textContent = msg; if (frac != null) $('#expBar', b).style.width = Math.round(frac * 100) + '%'; };
        try {
          const run1 = (o, pr) => fmt === 'word' ? exportWord(projectId, o, pr) : exportPdf(projectId, o, pr);
          const avail = CATS.filter(x => catCount(x.id)).map(x => x.id);
          const catLabel = (ids) => !ids.length || avail.every(id => ids.includes(id)) ? '' : ids.map(id => CATS.find(x => x.id === id).label).join('และ');
          const ttypes = tTypes.filter(t => c.ttypes.includes(t.id));
          if (c.mode === 'split') {
            const jobs = [];
            for (const cat of CATS.filter(x => c.cats.includes(x.id) && catCount(x.id, c.floorIds))) {
              jobs.push({ ...opts, filter: { ...opts.filter, cats: [cat.id] }, tests: null, title: `รายการความเสียหาย-ข้อบกพร่อง ${cat.label}`, fileTitle: `รายการความเสียหาย ${cat.label}` });
            }
            if (testsOn) {
              if (c.testMerge) jobs.push({ ...opts, noDefects: true, filter: { ...opts.filter, cats: [] }, tests: { types: c.ttypes, merge: true }, title: 'ผลการทดสอบ', fileTitle: 'ผลทดสอบ' });
              else ttypes.forEach(t => jobs.push({ ...opts, noDefects: true, filter: { ...opts.filter, cats: [] }, tests: { types: [t.id], merge: false }, title: `ผลการทดสอบ ${t.short}`, fileTitle: `ผลทดสอบ ${safeName(t.short)}` }));
            }
            if (!jobs.length) throw new Error('ไม่มีข้อมูลในหมวดที่เลือก');
            downloadCapture.files = [];
            try {
              for (let j = 0; j < jobs.length; j++) {
                await run1({ ...jobs[j], direct: true }, (msg, f) => prog(`ไฟล์ ${j + 1}/${jobs.length} (${jobs[j].fileTitle}) — ${msg}`, (j + (f ?? 0)) / jobs.length));
              }
            } finally { var files = downloadCapture.files; downloadCapture.files = null; }
            if (files.length === 1) download(files[0].blob, files[0].name);
            else {
              prog('กำลังรวมไฟล์ .zip', 0.99);
              await loadScript('vendor/jszip.min.js');
              const zip = new JSZip();
              files.forEach((f, i) => zip.file(`${String(i + 1).padStart(2, '0')} ${f.name.replace(/^.* - /, '')}`, f.blob));
              download(await zip.generateAsync({ type: 'blob' }), `${fileBase(project)} - ส่งออกแยกหมวด (${EXPORT_FORMATS.find(f => f.id === fmt).label}).zip`);
            }
            toast(`ส่งออกแยก ${files.length} ไฟล์แล้ว`, 'ok');
          } else {
            const dl = catLabel(c.cats);
            const one = { ...opts, noDefects: !c.cats.length, tests: testsOn ? { types: c.ttypes, merge: c.testMerge } : null };
            if (!c.cats.length) { one.title = 'ผลการทดสอบ'; one.fileTitle = 'ผลทดสอบ'; }
            else {
              one.title = `รายการความเสียหาย-ข้อบกพร่อง${dl ? ' ' + dl : ''}${testsOn ? ' และผลการทดสอบ' : ''}`;
              one.fileTitle = `รายการความเสียหาย${dl ? ' ' + dl : ''}${testsOn ? ' และผลทดสอบ' : ''}`;
            }
            await run1(one, prog);
          }
          return true;
        } catch (e) {
          console.error(e);
          toast('ส่งออกไม่สำเร็จ: ' + e.message, 'error', 6000);
          $$('.modal-foot button', b.parentElement).forEach(x => x.disabled = false);
          $('#expProg', b).style.display = 'none';
          return false;
        }
      } },
    ],
  });
  sync();
  return m.done;
}


const fileBase = (p) => safeName(`${p.code ? p.code + ' ' : ''}${p.name}`);


// picture of where a heading's / point's pins are on the model (table row "ตำแหน่งบนโมเดล")
async function withView(cm, entries, opts) {
  if (!opts.views || !SNAP?.items) return cm;
  try { cm.view = await SNAP.items(entries.map(e => e.d), { w: 1500, h: 800 }); } catch (e) { console.warn(e); }
  return cm;
}

// =====================================================================================
// Word
// =====================================================================================
const FONT = 'TH SarabunPSK';
const FONTS = { ascii: FONT, hAnsi: FONT, cs: FONT, eastAsia: FONT };

async function exportWord(projectId, opts0, prog = () => {}) {
  const opts = opts0.noDefects ? { ...opts0, summary: false, plans: false, groups: false, table: false, perPoint: false } : opts0;
  prog('กำลังโหลดไลบรารี', 0.05);
  await loadScript('vendor/docx.iife.js');
  const D = window.docx;
  const model = await buildModel(projectId, opts.floorIds, opts.filter);
  if (opts.perLevel && SNAP?.splitLevels) model.perFloor = model.perFloor.flatMap(x => SNAP.splitLevels(x.floor, x.items));
  const p = model.project;
  // page set-up of the Performax report template: A4, margins 2.54 cm (bottom 1.75 cm), header 1.3 cm
  const PAGE_W = 11906, PAGE_H = 16838, MARGIN = 1440;
  const PAGE_MARGIN = { top: 1440, bottom: 993, left: 1440, right: 1440, header: 737, footer: 425 };
  const CW = PAGE_W - MARGIN * 2; // content width (twips)
  const sc = (w) => Math.round(w * CW / 9638); // column widths were designed for the old 2 cm margins
  const twipToPx = (t) => t / 15;

  const run = (text, o = {}) => new D.TextRun({ text, font: o.symbol ? 'Segoe UI Symbol' : FONTS, size: o.size || 28, sizeComplexScript: o.size || 28, bold: o.bold, boldComplexScript: o.bold, color: o.color, underline: o.underline ? {} : undefined, break: o.break });
  // o.body: body-text paragraph of the report style (Thai distributed, first line indented 1.27 cm)
  const para = (children, o = {}) => new D.Paragraph({ children: Array.isArray(children) ? children : [typeof children === 'string' ? run(children, o) : children],
    alignment: o.body ? D.AlignmentType.THAI_DISTRIBUTE : o.align, spacing: { before: o.before ?? 0, after: o.after ?? 0, line: o.line ?? 240, lineRule: D.LineRuleType?.AUTO ?? 'auto' }, heading: o.heading, pageBreakBefore: o.pageBreak, keepNext: o.keepNext,
    indent: o.body ? { firstLine: 720 } : o.indent });
  const border = { style: D.BorderStyle.SINGLE, size: 4, color: '000000' };
  const borders = { top: border, bottom: border, left: border, right: border };
  const cell = (children, o = {}) => new D.TableCell({
    children: Array.isArray(children) ? children : [para(children, { size: o.size, bold: o.bold, align: o.align, color: o.color })],
    columnSpan: o.span, borders, verticalAlign: D.VerticalAlign.CENTER,
    shading: o.fill ? { fill: o.fill, type: D.ShadingType.CLEAR, color: 'auto' } : undefined,
    margins: { top: 40, bottom: 40, left: 90, right: 90 }, width: o.w ? { size: o.w, type: D.WidthType.DXA } : undefined,
  });
  const table = (rows, widths) => new D.Table({ rows, columnWidths: widths, width: { size: widths.reduce((a, b) => a + b, 0), type: D.WidthType.DXA }, layout: D.TableLayoutType.FIXED });
  // headings as in the report kit: H1 16 pt bold centred, H2 14 pt bold
  const H1 = (t, pageBreak = true) => para([run(t, { size: 32, bold: true })], { heading: D.HeadingLevel.HEADING_1, align: D.AlignmentType.CENTER, pageBreak, after: 160, keepNext: true });
  const H2 = (t) => para([run(t, { size: 28, bold: true })], { heading: D.HeadingLevel.HEADING_2, before: 160, after: 80, keepNext: true });

  const imgRun = async (blobOrCanvas, maxWpx, maxHpx, isCanvas) => {
    let blob, w, hh;
    if (isCanvas) { blob = await canvasBlob(blobOrCanvas, 'image/png'); w = blobOrCanvas.width; hh = blobOrCanvas.height; }
    else {
      blob = blobOrCanvas;
      const u = URL.createObjectURL(blob); const im = await loadImage(u); URL.revokeObjectURL(u);
      w = im.naturalWidth; hh = im.naturalHeight;
    }
    const s = Math.min(maxWpx / w, maxHpx / hh);
    return new D.ImageRun({ type: blob.type === 'image/png' ? 'png' : 'jpg', data: new Uint8Array(await blob.arrayBuffer()), transformation: { width: Math.round(w * s), height: Math.round(hh * s) } });
  };

  const legend = legendOf(model);
  const legendPara = () => para([run('สัญลักษณ์: ', { bold: true, size: 28 }), ...legend.flatMap(l => l.dashed ? [run('[ ┅ ]', { color: '1F3A5F', size: 24 }), run(` ${l.label}    `, { size: 28 })] : [run('●', { color: l.color.replace('#', ''), size: 30 }), run(` ${l.label}    `, { size: 28 })]),
    run('(วงกลม = จุด, สี่เหลี่ยม = พื้นที่)', { size: 24, color: '666666' })], { after: 120 });

  // ---------- card table ----------
  const W6 = [sc(1500), sc(1100), sc(1250), sc(1700), sc(2300)]; W6.push(CW - W6.reduce((a, b) => a + b, 0));
  const cardTable = async (cm) => {
    const rows = [];
    const lbl = (t) => cell(t, { fill: HEAD_FILL, span: 2, align: D.AlignmentType.CENTER, size: 28 });
    rows.push(new D.TableRow({ cantSplit: true, children: [
      cell('ลำดับที่', { fill: HEAD_FILL, align: D.AlignmentType.CENTER }), cell(cm.no, { align: D.AlignmentType.CENTER }),
      cell(cm.elementLabel, { fill: HEAD_FILL, align: D.AlignmentType.CENTER }), cell(cm.element, { align: D.AlignmentType.CENTER }),
      cell(cm.sevLabel, { fill: HEAD_FILL, align: D.AlignmentType.CENTER }),
      cell(cm.sevText, { align: D.AlignmentType.CENTER, fill: cm.sevColor ? cm.sevColor.replace('#', '') : undefined, color: cm.sevColor ? textOn(cm.sevColor).replace('#', '') : undefined }),
    ] }));
    const textRow = (label, value) => new D.TableRow({ cantSplit: true, children: [lbl(label), cell(String(value).split('\n').map(l => para(l)), { span: 4 })] });
    const boxesRow = (r) => {
      const per = r.options.length <= 2 ? 2 : 3;
      const lines = [];
      for (let i = 0; i < r.options.length; i += per) {
        lines.push(para(r.options.slice(i, i + per).flatMap((o, j) => [run(r.checked.has(o) ? '☑ ' : '☐ ', { size: 26, symbol: true }), run(o + (j < per - 1 ? '      ' : ''))])));
      }
      return new D.TableRow({ cantSplit: true, children: [lbl(r.label), cell(lines, { span: 4 })] });
    };
    rows.push(textRow(cm.titleLabel, cm.title));
    for (const r of cm.before) rows.push(r.kind === 'boxes' ? boxesRow(r) : textRow(r.label, r.value));
    if (cm.noPhotoRow) { /* photos switched off */ } else if (cm.photos.length) {
      // two photos per row; each row is its own table row so long photo sets can break across pages
      const pics = [];
      for (const ph of cm.photos) { const b = await db.getBlob(ph.id); if (b) pics.push({ b, no: ph.no }); }
      const n = pics.length;
      const maxW = n === 1 ? 380 : 290;
      for (let i = 0; i < n; i += 2) {
        const pair = pics.slice(i, i + 2);
        const runs = [];
        for (let k = 0; k < pair.length; k++) { runs.push(await imgRun(pair[k].b, maxW, n === 1 ? 230 : 215)); if (k < pair.length - 1) runs.push(run('   ')); }
        const kids = [];
        if (i === 0) kids.push(para([run('ภาพประกอบ', { underline: true })], { after: 60 }));
        kids.push(para(runs, { align: D.AlignmentType.CENTER, after: cm.captions ? 0 : 60 }));
        if (cm.captions) kids.push(para([run(pair.map(x => `จุดที่ ${x.no}`).join('                                        '), { size: 24, color: '555555' })], { align: D.AlignmentType.CENTER, after: 60 }));
        rows.push(new D.TableRow({ cantSplit: true, children: [cell(kids, { span: 6 })] }));
      }
      if (!n) rows.push(new D.TableRow({ cantSplit: true, children: [cell([para([run('ภาพประกอบ', { underline: true }), run('  — ไม่มีรูปประกอบ', { color: '888888' })])], { span: 6 })] }));
    } else {
      rows.push(new D.TableRow({ cantSplit: true, children: [cell([para([run('ภาพประกอบ', { underline: true }), run('  — ไม่มีรูปประกอบ', { color: '888888' })])], { span: 6 })] }));
    }
    for (const r of cm.after) {
      if (r.kind === 'list') {
        rows.push(new D.TableRow({ cantSplit: true, children: [cell([para([run(r.label, { underline: true })], { align: D.AlignmentType.CENTER })], { span: 6, fill: HEAD_FILL })] }));
        rows.push(new D.TableRow({ children: [cell(r.items.map((t, i) => para([run(`${i + 1}.  ${t}`)], { indent: { left: 360, hanging: 360 } })), { span: 6 })] }));
      } else rows.push(new D.TableRow({ cantSplit: true, children: [cell([para([run(r.label + ': ', { underline: true }), run(r.value)])], { span: 6 })] }));
    }
    rows.push(textRow('ตำแหน่งและขอบเขต', cm.position));
    if (cm.view) rows.push(new D.TableRow({ cantSplit: true, children: [cell([para([run('ตำแหน่งบนโมเดล', { underline: true })], { after: 60 }), para([await imgRun(cm.view, 560, 300, true)], { align: D.AlignmentType.CENTER, after: 60 })], { span: 6 })] }));
    return table(rows, W6);
  };

  // ---------- sections ----------
  const headText = `${opts.org ? opts.org + '  |  ' : ''}${reportTitle(opts)} โครงการ ${p.name}`; // header: 14 pt, 12 pt when long
  const portrait = (children, first = false) => ({
    properties: { titlePage: !!(first && opts.cover), page: { size: { width: PAGE_W, height: PAGE_H }, margin: PAGE_MARGIN } },
    headers: { default: new D.Header({ children: [para([run(headText, { size: headText.length > 75 ? 24 : 28 })], { align: D.AlignmentType.RIGHT })] }) },
    footers: { default: new D.Footer({ children: [new D.Paragraph({ alignment: D.AlignmentType.RIGHT, children: [new D.TextRun({ children: ['หน้า ', D.PageNumber.CURRENT], font: FONTS, size: 24, sizeComplexScript: 24 })] })] }) },
    children,
  });
  const sections = [];
  let body = [];
  const flush = () => { if (body.length) { sections.push(portrait(body, !sections.length)); body = []; } };

  if (opts.cover) {
    body.push(para('', { after: 2000 }));
    // cover sizes as in the report kit: report title 26 pt, project 24 pt, details 14 pt
    body.push(para([run(reportTitle(opts), { size: 52, bold: true })], { align: D.AlignmentType.CENTER, after: 200 }));
    body.push(para([run('ของโครงการ', { size: 28 })], { align: D.AlignmentType.CENTER, after: 120 }));
    body.push(para([run(p.name, { size: 48, bold: true })], { align: D.AlignmentType.CENTER, after: 400 }));
    if (p.coverBlobId) { const cb = await db.getBlob(p.coverBlobId); if (cb) body.push(para([await imgRun(cb, 460, 300)], { align: D.AlignmentType.CENTER, after: 400 })); }
    const info = [['รหัสงาน', p.code], ['ผู้ว่าจ้าง', p.client], ['สถานที่ตั้ง', p.location], ['ผู้ตรวจสอบ', p.inspector], ['วันที่ตรวจสอบ', thaiDateLong(p.inspectDate)], ['จำนวนตำแหน่งที่พบ', opts.noDefects ? '' : `${model.items.length} ตำแหน่ง`]].filter(r => r[1]);
    info.forEach(([k, v]) => body.push(para([run(k + ' : ', { bold: true, size: 28 }), run(v, { size: 28 })], { align: D.AlignmentType.CENTER, after: 60 })));
    if (opts.org) body.push(para([run(opts.org, { size: 28, bold: true })], { align: D.AlignmentType.CENTER, before: 1200 }));
  }
  let firstHeading = !opts.cover;

  if (opts.summary) {
    body.push(H1('สรุปจำนวนความเสียหาย-ข้อบกพร่อง', !firstHeading)); firstHeading = false;
    const Ws = [sc(700), sc(1500), sc(3000), sc(1500), sc(900)]; Ws.push(CW - Ws.reduce((a, b) => a + b, 0));
    const rows = [new D.TableRow({ tableHeader: true, children: ['ลำดับ', 'โครงสร้าง/หมวด', 'หัวข้อความเสียหาย', 'ระดับสูงสุด', 'จำนวน', 'ตำแหน่งที่พบ'].map(t => cell(t, { fill: HEAD_FILL, bold: true, align: D.AlignmentType.CENTER })) })];
    model.groups.forEach(g => rows.push(new D.TableRow({ cantSplit: true, children: [
      cell(String(g.index), { align: D.AlignmentType.CENTER }), cell(g.element || '-'), cell(g.title),
      cell(g.worst.sevText || '-', { align: D.AlignmentType.CENTER, fill: g.worst.sev ? g.worst.color.replace('#', '') : undefined, color: g.worst.sev ? textOn(g.worst.color).replace('#', '') : undefined }),
      cell(String(g.items.length), { align: D.AlignmentType.CENTER }), cell(g.items.map(i => i.no).join(', '), { size: 28 }),
    ] })));
    rows.push(new D.TableRow({ children: [cell('รวมทั้งหมด', { span: 4, bold: true, align: D.AlignmentType.RIGHT, fill: 'F2F2F2' }), cell(String(model.items.length), { bold: true, align: D.AlignmentType.CENTER, fill: 'F2F2F2' }), cell('ตำแหน่ง', { fill: 'F2F2F2' })] }));
    body.push(table(rows, Ws));
  }

  if (opts.plans) {
    for (let i = 0; i < model.perFloor.length; i++) {
      const { floor, items } = model.perFloor[i];
      prog(`กำลังสร้างภาพโมเดล ${floor.name}`, 0.1 + 0.4 * i / model.perFloor.length);
      // plan pages are A3 or A4 (chosen in the dialog; orientation follows the plan); everything else stays A4
      const land = true;
      const a4 = opts.planPaper !== 'A3';
      const [lw, sw] = PAPER[a4 ? 'A4' : 'A3'];
      const pw = land ? lw : sw, ph = land ? sw : lw;
      const boxMm = [pw - 40, ph - 40 - (a4 ? 26 : 30)];
      const c = await planCanvas(floor, items, { boxMm, dpi: opts.planDpi || 300, markerScale: opts.marker });
      const head = para([run(`ตำแหน่งความเสียหายบนโมเดล ${floor.name}`, { size: 28, bold: true }), run(`   (${items.length} ตำแหน่ง)`, { size: 28 })],
        { heading: D.HeadingLevel.HEADING_2, after: 120, keepNext: true });
      flush();
      const PGW = a4 ? 11906 : 16838, PGH = a4 ? 16838 : 23811;
      const mmPx = (v) => v / 25.4 * 96;
      sections.push({ ...portrait([head, para([await imgRun(c, mmPx(boxMm[0]), mmPx(boxMm[1]), true)], { align: D.AlignmentType.CENTER, after: 80 }), legendPara()]),
        properties: { page: { size: { width: PGW, height: PGH, orientation: land ? D.PageOrientation.LANDSCAPE : D.PageOrientation.PORTRAIT }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134, header: 567, footer: 425 } } } });
    }
  }

  if (opts.groups) {
    flush();
    body.push(H1('รายการความเสียหาย-ข้อบกพร่องแยกตามหัวข้อ', false));
    body.push(para([run(`พบความเสียหาย-ข้อบกพร่องทั้งหมด ${model.items.length} ตำแหน่ง จำแนกได้ ${model.groups.length} หัวข้อ ดังนี้ (${opts.groupPhotos === Infinity ? 'แสดงรูปประกอบทั้งหมดของทุกตำแหน่ง' : `หัวข้อที่พบซ้ำหลายตำแหน่งแสดงรูปตัวอย่างไม่เกิน ${opts.groupPhotos} รูป`} และระบุตำแหน่งที่พบทั้งหมดไว้ท้ายตาราง)`)], { after: 160, body: true }));
    for (let i = 0; i < model.groups.length; i++) {
      prog(`กำลังสร้างรายการ ${i + 1}/${model.groups.length}`, 0.5 + 0.25 * i / model.groups.length);
      const g = model.groups[i];
      const entries = Object.assign([...g.items], { groupIndex: g.index });
      body.push(await cardTable(await withView(cardModel(entries, { grouped: true, showUnchecked: opts.showUnchecked, maxPhotos: opts.groupPhotos }), entries, opts)));
      body.push(para('', { after: 200 }));
    }
  }

  if (opts.table) {
    flush();
    body.push(H1('ตารางตำแหน่งความเสียหาย-ข้อบกพร่องทั้งหมด', false));
    const Wt = [sc(650), sc(1300), sc(1300), sc(3000), sc(1450)]; Wt.push(CW - Wt.reduce((a, b) => a + b, 0));
    const rows = [new D.TableRow({ tableHeader: true, children: ['ลำดับ', 'โมเดล/ชิ้นส่วน', 'โครงสร้าง/หมวด', 'หัวข้อความเสียหาย', 'ระดับ/เร่งด่วน', 'ขนาด/ตำแหน่ง'].map(t => cell(t, { fill: HEAD_FILL, bold: true, align: D.AlignmentType.CENTER, size: 28 })) })];
    for (const it of model.items) {
      const sz = [it.size || (it.area != null ? it.area.toFixed(2) + ' ตร.ม.' : it.length != null ? 'ยาว ' + it.length.toFixed(2) + ' ม.' : ''), it.d.data?.grid].filter(Boolean).join(' / ');
      rows.push(new D.TableRow({ cantSplit: true, children: [
        cell(it.no, { align: D.AlignmentType.CENTER, size: 28 }), cell([it.floorLabel, it.member].filter(Boolean).join('\n'), { size: 28 }), cell(it.element || '-', { size: 28 }), cell(it.title, { size: 28 }),
        cell([it.sevText, it.urgText].filter(Boolean).join('/') || '-', { size: 28, align: D.AlignmentType.CENTER, fill: it.sev ? it.color.replace('#', '') : undefined, color: it.sev ? textOn(it.color).replace('#', '') : undefined }),
        cell(sz || '-', { size: 28 }),
      ] }));
    }
    rows.push(new D.TableRow({ children: [cell(`รวมทั้งหมด ${model.items.length} ตำแหน่ง`, { span: 6, bold: true, align: D.AlignmentType.CENTER, fill: 'F2F2F2' })] }));
    body.push(table(rows, Wt));
    // per-floor count
    body.push(H2('จำนวนตำแหน่งแยกตามโมเดล / พื้นที่'));
    const Wf = [CW - 1800 * 1, 1800];
    const fr = [new D.TableRow({ tableHeader: true, children: ['โมเดล / พื้นที่', 'จำนวน (ตำแหน่ง)'].map(t => cell(t, { fill: HEAD_FILL, bold: true, align: D.AlignmentType.CENTER })) })];
    model.perFloor.forEach(pf => fr.push(new D.TableRow({ children: [cell(pf.floor.name), cell(String(pf.items.length), { align: D.AlignmentType.CENTER })] })));
    fr.push(new D.TableRow({ children: [cell('รวม', { bold: true, align: D.AlignmentType.RIGHT, fill: 'F2F2F2' }), cell(String(model.items.length), { bold: true, align: D.AlignmentType.CENTER, fill: 'F2F2F2' })] }));
    body.push(table(fr, Wf));
  }

  if (opts.perPoint) {
    flush();
    body.push(H1('แบบฟอร์มความเสียหายรายตำแหน่ง', false));
    for (let i = 0; i < model.items.length; i++) {
      prog(`กำลังสร้างแบบฟอร์มรายจุด ${i + 1}/${model.items.length}`, 0.75 + 0.2 * i / model.items.length);
      body.push(await cardTable(await withView(cardModel([model.items[i]], { grouped: false, showUnchecked: opts.showUnchecked, maxPhotos: opts.pointPhotos }), [model.items[i]], opts)));
      body.push(para('', { after: 200 }));
    }
  }
  flush();

  if (opts.tests) {
    const tm = await testModelFor(projectId, opts);
    if (tm.types.length) {
      const ts = await testWordSections(tm, { ...opts.testOpts, testMerge: opts.tests.merge, org: opts.org, planPaper: opts.planPaper, planDpi: opts.planDpi,
        headText: `${opts.org ? opts.org + '  |  ' : ''}${reportTitle(opts)} โครงการ ${p.name}` }, prog, D);
      if (sections.length === 1 && opts.cover) { /* cover page stays alone */ }
      sections.push(...ts);
    }
  }
  if (!sections.length) throw new Error('ไม่มีข้อมูลในหมวดที่เลือก');

  prog('กำลังรวมไฟล์ Word', 0.97);
  const doc = new D.Document({
    creator: opts.org || 'Inspect Recorder 3D', title: `${reportTitle(opts)} ${p.name}`,
    styles: {
      default: { document: { run: { font: FONTS, size: 28, sizeComplexScript: 28 } } },
      paragraphStyles: [
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONTS, size: 32, sizeComplexScript: 32, bold: true, boldComplexScript: true }, paragraph: { alignment: D.AlignmentType.CENTER, keepNext: true, keepLines: true } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FONTS, size: 28, sizeComplexScript: 28, bold: true, boldComplexScript: true }, paragraph: { keepNext: true, keepLines: true } },
      ],
    },
    sections,
  });
  prog('กำลังจัดรูปแบบภาษาไทย', 0.99);
  const blob = await thaiDocx(await D.Packer.toBlob(doc));
  download(blob, `${fileBase(p)} - ${reportFile(opts)}.docx`);
  toast('ส่งออก Word แล้ว', 'ok');
}

// =====================================================================================
// PDF (paged HTML → preview → html2canvas/jsPDF or browser print)
// =====================================================================================
const PW = 794, PH = 1123, PAD = 56; // A4 @96dpi

function rpCss() {
  return `
  .rp-page{width:${PW}px;height:${PH}px;background:#fff;margin:0 auto 18px;position:relative;box-shadow:0 2px 10px rgba(0,0,0,.35);overflow:hidden;font-family:Sarabun,sans-serif;color:#000;font-size:13.5px;line-height:1.45}
  .rp-page.land{width:${PH}px;height:${PW}px}
  .rp-page.a3{width:1123px;height:1587px}.rp-page.a3.land{width:1587px;height:1123px}.rp-page.a3.pa4{width:794px;height:1123px}.rp-page.a3.pa4.land{width:1123px;height:794px}
  .rp-page.a3 .a3img{position:absolute;inset:0;width:100%;height:100%}
  .rp-page.a3 .rp-foot{bottom:8px}
  .rp-body{position:absolute;left:${PAD}px;right:${PAD}px;top:${PAD + 10}px;bottom:${PAD + 6}px;overflow:hidden}
  .rp-head{position:absolute;left:${PAD}px;right:${PAD}px;top:22px;font-size:11px;color:#666;text-align:right;border-bottom:1px solid #ccc;padding-bottom:3px}
  .rp-foot{position:absolute;left:${PAD}px;right:${PAD}px;bottom:20px;font-size:11px;color:#666;text-align:right}
  .rp-page h1{font-size:21px;color:#1f3a5f;margin:0 0 10px}
  .rp-page h2{font-size:17px;color:#1f3a5f;margin:0 0 8px}
  .rp-page p{margin:0 0 8px}
  .rp-t{width:100%;border-collapse:collapse;table-layout:fixed;margin-bottom:14px}
  .rp-t td,.rp-t th{border:1px solid #000;padding:3px 6px;vertical-align:middle;word-wrap:break-word}
  .rp-t th,.rp-t td.hd{background:#${HEAD_FILL};font-weight:400;text-align:center}
  .rp-t th{font-weight:700}
  .rp-t .c{text-align:center}
  .rp-t .tot td{background:#f2f2f2;font-weight:700}
  .rp-photos{display:flex;gap:10px;justify-content:center;padding:4px 0 6px}
  .rp-photos figure{margin:0;text-align:center}
  .rp-photos img{max-height:215px;max-width:100%;object-fit:contain}
  .rp-photos figcaption{font-size:12px;color:#555;margin-top:2px}
  .rp-u{text-decoration:underline}
  .rp-box{display:inline-block;margin-right:16px;white-space:nowrap}
  .rp-legend{font-size:12px;margin-top:6px}.rp-legend i{display:inline-block;width:11px;height:11px;border-radius:50%;margin:0 4px -1px 10px;border:1px solid rgba(0,0,0,.3)}
  .rp-plan{text-align:center}.rp-plan img{max-width:100%;border:1px solid #bbb}
  .rp-cover{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;text-align:center;padding:120px 70px 70px;border-top:14px solid var(--acc)}
  .rp-cover .t1{font-size:32px;font-weight:700;color:#1f3a5f}.rp-cover .t2{font-size:20px;margin:8px 0}.rp-cover .t3{font-size:26px;font-weight:700;margin-bottom:28px}
  .rp-cover img{max-width:520px;max-height:330px;border-radius:6px;margin-bottom:28px;object-fit:cover}
  .rp-cover .info{font-size:16px;line-height:1.9}.rp-cover .org{margin-top:auto;font-size:17px;font-weight:700;color:#1f3a5f}
  @page{size:A4;margin:0}
  @media print{.rp-page{box-shadow:none;margin:0;page-break-after:always;break-after:page}.rp-page.land{page:land}@page land{size:A4 landscape}.rp-page.a3{page:a3p}.rp-page.a3.land{page:a3l}@page a3p{size:A3 portrait}@page a3l{size:A3 landscape}.rp-page.a3.pa4{page:auto}.rp-page.a3.pa4.land{page:land}}
  `;
}

async function photoUrl(id, cache) {
  if (cache[id]) return cache[id];
  const b = await db.getBlob(id);
  cache[id] = b ? URL.createObjectURL(b) : '';
  return cache[id];
}

async function cardHtml(cm, urls) {
  const sevStyle = cm.sevColor ? `background:${cm.sevColor};color:${textOn(cm.sevColor)}` : '';
  const rows = [];
  rows.push(`<tr><td class="hd">ลำดับที่</td><td class="c">${esc(cm.no)}</td><td class="hd">${esc(cm.elementLabel)}</td><td class="c">${esc(cm.element)}</td><td class="hd">${esc(cm.sevLabel)}</td><td class="c" style="${sevStyle}">${esc(cm.sevText)}</td></tr>`);
  const tr = (l, v) => `<tr><td class="hd" colspan="2">${esc(l)}</td><td colspan="4">${esc(v).replace(/\n/g, '<br>')}</td></tr>`;
  rows.push(tr(cm.titleLabel, cm.title));
  for (const r of cm.before) {
    if (r.kind === 'boxes') rows.push(`<tr><td class="hd" colspan="2">${esc(r.label)}</td><td colspan="4">${r.options.map(o => `<span class="rp-box">${r.checked.has(o) ? '☑' : '☐'} ${esc(o)}</span>`).join('')}</td></tr>`);
    else rows.push(tr(r.label, r.value));
  }
  if (!cm.noPhotoRow) {
    const imgs = [];
    for (const ph of cm.photos) {
      const u = await photoUrl(ph.id, urls);
      if (u) imgs.push(`<figure style="width:${cm.photos.length === 1 ? 70 : 48}%"><img src="${u}">${cm.captions ? `<figcaption>จุดที่ ${esc(ph.no)}</figcaption>` : ''}</figure>`);
    }
    if (!imgs.length) rows.push('<tr><td colspan="6"><div class="rp-u">ภาพประกอบ</div><span style="color:#888">ไม่มีรูปประกอบ</span></td></tr>');
    for (let i = 0; i < imgs.length; i += 2) {
      rows.push(`<tr><td colspan="6">${i === 0 ? '<div class="rp-u">ภาพประกอบ</div>' : ''}<div class="rp-photos">${imgs.slice(i, i + 2).join('')}</div></td></tr>`);
    }
  }
  for (const r of cm.after) {
    if (r.kind === 'list') rows.push(`<tr><td colspan="6" class="hd"><span class="rp-u">${esc(r.label)}</span></td></tr><tr><td colspan="6"><ol style="margin:2px 0 2px 4px;padding-left:22px">${r.items.map(t => `<li>${esc(t)}</li>`).join('')}</ol></td></tr>`);
    else rows.push(`<tr><td colspan="6"><span class="rp-u">${esc(r.label)}:</span> ${esc(r.value).replace(/\n/g, '<br>')}</td></tr>`);
  }
  rows.push(tr('ตำแหน่งและขอบเขต', cm.position));
  if (cm.view) { const vb = await canvasBlob(cm.view, 'image/jpeg', 0.9); const vu = URL.createObjectURL(vb); urls['v' + Math.random()] = vu; rows.push(`<tr><td colspan="6"><div class="rp-u">ตำแหน่งบนโมเดล</div><div class="rp-photos"><figure style="width:92%"><img src="${vu}" style="max-height:300px"></figure></div></td></tr>`); }
  return `<table class="rp-t"><colgroup><col style="width:13%"><col style="width:9%"><col style="width:13%"><col style="width:20%"><col style="width:24%"><col style="width:21%"></colgroup>${rows.join('')}</table>`;
}

async function buildPdfBlocks(model, opts, urls, prog) {
  const p = model.project;
  const blocks = []; // {html, page:'new'|'land'|'cover', split?:true}
  const legend = legendOf(model);
  const legendHtml = `<div class="rp-legend"><b>สัญลักษณ์:</b>${legend.map(l => l.dashed ? `<i style="width:20px;border-radius:6px;border:1.5px dashed #1f3a5f;background:none"></i>${esc(l.label)}` : `<i style="background:${l.color}"></i>${esc(l.label)}`).join('')} <span style="color:#666;margin-left:10px">(วงกลม = จุด, สี่เหลี่ยม = พื้นที่)</span></div>`;
  if (opts.cover) {
    const cov = p.coverBlobId ? await photoUrl(p.coverBlobId, urls) : '';
    const info = [['รหัสงาน', p.code], ['ผู้ว่าจ้าง', p.client], ['สถานที่ตั้ง', p.location], ['ผู้ตรวจสอบ', p.inspector], ['วันที่ตรวจสอบ', thaiDateLong(p.inspectDate)], ['จำนวนตำแหน่งที่พบ', opts.noDefects ? '' : `${model.items.length} ตำแหน่ง`]].filter(r => r[1]);
    blocks.push({ page: 'cover', html: `<div class="rp-cover" style="--acc:${esc(p.accent)}"><div class="t1" style="${reportTitle(opts).length > 34 ? 'font-size:30px' : ''}">${esc(reportTitle(opts))}</div><div class="t2">ของโครงการ</div><div class="t3">${esc(p.name)}</div>
      ${cov ? `<img src="${cov}">` : ''}<div class="info">${info.map(([k, v]) => `<b>${esc(k)} :</b> ${esc(v)}`).join('<br>')}</div>${opts.org ? `<div class="org">${esc(opts.org)}</div>` : ''}</div>` });
  }
  if (opts.summary) {
    blocks.push({ page: 'new', html: `<h1>สรุปจำนวนความเสียหาย-ข้อบกพร่อง</h1>` });
    blocks.push({ split: true, html: `<table class="rp-t"><colgroup><col style="width:7%"><col style="width:15%"><col style="width:33%"><col style="width:14%"><col style="width:9%"><col style="width:22%"></colgroup>
      <thead><tr><th>ลำดับ</th><th>โครงสร้าง/หมวด</th><th>หัวข้อความเสียหาย</th><th>ระดับสูงสุด</th><th>จำนวน</th><th>ตำแหน่งที่พบ</th></tr></thead><tbody>
      ${model.groups.map(g => `<tr><td class="c">${g.index}</td><td>${esc(g.element || '-')}</td><td>${esc(g.title)}</td><td class="c" style="${g.worst.sev ? `background:${g.worst.color};color:${textOn(g.worst.color)}` : ''}">${esc(g.worst.sevText || '-')}</td><td class="c">${g.items.length}</td><td style="font-size:12px">${esc(g.items.map(i => i.no).join(', '))}</td></tr>`).join('')}
      <tr class="tot"><td colspan="4" style="text-align:right">รวมทั้งหมด</td><td class="c">${model.items.length}</td><td>ตำแหน่ง</td></tr></tbody></table>` });
  }
  if (opts.plans) {
    for (let i = 0; i < model.perFloor.length; i++) {
      const { floor, items } = model.perFloor[i];
      prog(`กำลังสร้างภาพโมเดล ${floor.name}`, 0.1 + 0.35 * i / model.perFloor.length);
      const pg = await planPage(floor, items, { paper: opts.planPaper === 'A3' ? 'A3' : 'A4', dpi: opts.planDpi || 300, markerScale: opts.marker, legend: legendOf(model),
        title: `ตำแหน่งความเสียหายบนโมเดล ${floor.name}`, subtitle: `${p.name} • ${items.length} ตำแหน่ง`, foot: opts.org || '' });
      const blob = await canvasBlob(pg.canvas, 'image/jpeg', 0.93);
      pg.canvas.width = pg.canvas.height = 0;
      const u = URL.createObjectURL(blob);
      urls['plan_' + floor.id + (floor._level || '')] = u;
      blocks.push({ page: 'a3', land: pg.land, img: u, paper: pg.paper });
    }
  }
  if (opts.groups) {
    blocks.push({ page: 'new', html: `<h1>รายการความเสียหาย-ข้อบกพร่องแยกตามหัวข้อ</h1><p>พบความเสียหาย-ข้อบกพร่องทั้งหมด ${model.items.length} ตำแหน่ง จำแนกได้ ${model.groups.length} หัวข้อ ดังนี้</p>` });
    for (let i = 0; i < model.groups.length; i++) {
      prog(`กำลังสร้างรายการ ${i + 1}/${model.groups.length}`, 0.45 + 0.2 * i / model.groups.length);
      const g = model.groups[i];
      const ents = Object.assign([...g.items], { groupIndex: g.index });
      const cm = await withView(cardModel(ents, { grouped: true, showUnchecked: opts.showUnchecked, maxPhotos: opts.groupPhotos }), ents, opts);
      blocks.push({ html: await cardHtml(cm, urls), split: cm.photos.length > 2 });
    }
  }
  if (opts.table) {
    blocks.push({ page: 'new', html: `<h1>ตารางตำแหน่งความเสียหาย-ข้อบกพร่องทั้งหมด</h1>` });
    blocks.push({ split: true, html: `<table class="rp-t" style="font-size:12.5px"><colgroup><col style="width:7%"><col style="width:14%"><col style="width:14%"><col style="width:32%"><col style="width:15%"><col style="width:18%"></colgroup>
      <thead><tr><th>ลำดับ</th><th>โมเดล/ชิ้นส่วน</th><th>โครงสร้าง/หมวด</th><th>หัวข้อความเสียหาย</th><th>ระดับ/เร่งด่วน</th><th>ขนาด/ตำแหน่ง</th></tr></thead><tbody>
      ${model.items.map(it => `<tr><td class="c">${esc(it.no)}</td><td>${esc(it.floorLabel)}${it.member ? '<br><span style="font-size:11.5px">' + esc(it.member) + '</span>' : ''}</td><td>${esc(it.element || '-')}</td><td>${esc(it.title)}</td>
        <td class="c" style="${it.sev ? `background:${it.color};color:${textOn(it.color)}` : ''}">${esc([it.sevText, it.urgText].filter(Boolean).join('/') || '-')}</td>
        <td>${esc([it.size || (it.area != null ? it.area.toFixed(2) + ' ตร.ม.' : it.length != null ? 'ยาว ' + it.length.toFixed(2) + ' ม.' : ''), it.d.data?.grid].filter(Boolean).join(' / ') || '-')}</td></tr>`).join('')}
      <tr class="tot"><td colspan="6" class="c">รวมทั้งหมด ${model.items.length} ตำแหน่ง</td></tr></tbody></table>` });
    blocks.push({ html: `<h2 style="margin-top:6px">จำนวนตำแหน่งแยกตามโมเดล / พื้นที่</h2><table class="rp-t" style="width:60%"><thead><tr><th>โมเดล / พื้นที่</th><th style="width:35%">จำนวน (ตำแหน่ง)</th></tr></thead><tbody>
      ${model.perFloor.map(pf => `<tr><td>${esc(pf.floor.name)}</td><td class="c">${pf.items.length}</td></tr>`).join('')}<tr class="tot"><td style="text-align:right">รวม</td><td class="c">${model.items.length}</td></tr></tbody></table>` });
  }
  if (opts.perPoint) {
    blocks.push({ page: 'new', html: `<h1>แบบฟอร์มความเสียหายรายตำแหน่ง</h1>` });
    for (let i = 0; i < model.items.length; i++) {
      prog(`กำลังสร้างแบบฟอร์มรายจุด ${i + 1}/${model.items.length}`, 0.65 + 0.2 * i / model.items.length);
      blocks.push({ html: await cardHtml(await withView(cardModel([model.items[i]], { grouped: false, showUnchecked: opts.showUnchecked, maxPhotos: opts.pointPhotos }), [model.items[i]], opts), urls) });
    }
  }
  return blocks;
}

async function waitImages(root) {
  await Promise.all($$('img', root).map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; })));
}

async function paginate(blocks, host, headText) {
  const pages = [];
  let body = null;
  const newPage = (kind) => {
    const pg = h(`<div class="rp-page ${kind === 'land' ? 'land' : ''}">${kind === 'cover' ? '' : `<div class="rp-head">${esc(headText)}</div>`}<div class="rp-body"></div><div class="rp-foot"></div></div>`);
    host.appendChild(pg); pages.push(pg);
    body = $('.rp-body', pg);
    if (kind === 'cover') { body.style.inset = '0'; body.style.left = body.style.right = body.style.top = body.style.bottom = '0'; }
    return pg;
  };
  const over = () => body.scrollHeight > body.clientHeight + 1;
  let curKind = null;
  for (const b of blocks) {
    if (b.page === 'a3') { // full plan page (A3 or A4) rendered at print resolution
      const pg = h(`<div class="rp-page a3 ${b.paper === 'A4' ? 'pa4' : ''} ${b.land ? 'land' : ''}"><img class="a3img" src="${b.img}"><div class="rp-foot"></div></div>`);
      pg.dataset.img = b.img;
      host.appendChild(pg); pages.push(pg);
      await waitImages(pg);
      body = null; curKind = 'a3';
      continue;
    }
    if (b.page === 'cover') { newPage('cover'); body.innerHTML = b.html; await waitImages(body); body = null; curKind = 'cover'; continue; }
    const want = b.page === 'land' || b.page === 'landc' ? 'land' : 'port'; // 'landc' = landscape, continue on the current page
    if (!body || curKind !== want || ((b.page === 'new' || b.page === 'land') && body.childNodes.length)) { newPage(want); curKind = want; }
    const el = h(`<div>${b.html}</div>`);
    body.appendChild(el);
    await waitImages(el);
    if (!over()) continue;
    if (b.split) {
      // split table rows across pages, repeating the header
      const src = $('table', el);
      const rows = $$('tbody > tr', src);
      el.remove();
      const mk = () => { const t = src.cloneNode(true); $('tbody', t).innerHTML = ''; const w = h('<div></div>'); w.appendChild(t); body.appendChild(w); return $('tbody', t); };
      let tb = mk();
      for (const r of rows) {
        tb.appendChild(r);
        if (over() && tb.children.length > 1) { r.remove(); const k = curKind === 'land' ? 'land' : 'port'; newPage(k); curKind = k; tb = mk(); tb.appendChild(r); }
      }
    } else if (body.childNodes.length > 1) {
      el.remove(); newPage(curKind === 'land' ? 'land' : 'port'); body.appendChild(el);
    }
  }
  pages.forEach((pg, i) => { const f = $('.rp-foot', pg); if (f && !pg.querySelector('.rp-cover')) f.textContent = `หน้า ${i + 1} / ${pages.length}`; });
  return pages;
}

async function exportPdf(projectId, opts0, prog = () => {}) {
  const opts = opts0.noDefects ? { ...opts0, summary: false, plans: false, groups: false, table: false, perPoint: false } : opts0;
  await ensureFonts();
  const model = await buildModel(projectId, opts.floorIds, opts.filter);
  if (opts.perLevel && SNAP?.splitLevels) model.perFloor = model.perFloor.flatMap(x => SNAP.splitLevels(x.floor, x.items));
  const p = model.project;
  const urls = {};
  const blocks = await buildPdfBlocks(model, opts, urls, prog);
  if (opts.tests) {
    const tm = await testModelFor(projectId, opts);
    if (tm.types.length) blocks.push(...await testPdfBlocks(tm, { ...opts.testOpts, testMerge: opts.tests.merge, org: opts.org, planPaper: opts.planPaper, planDpi: opts.planDpi, marker: opts.marker }, urls, prog, { planPage, canvasBlob }));
  }
  if (!blocks.length) throw new Error('ไม่มีข้อมูลในหมวดที่เลือก');
  const headText = `${opts.org ? opts.org + '  |  ' : ''}${reportTitle(opts)} โครงการ ${p.name}`;
  if (opts.direct) { // no preview: build the pages off-screen and hand over the file (used when exporting several files at once)
    const view = h(`<div class="report-view" style="position:fixed;left:-20000px;top:0;opacity:0;pointer-events:none"><style>${rpCss()}</style><div class="report-pages" id="rpPages"></div></div>`);
    document.body.appendChild(view);
    try {
      const pages = await paginate(blocks, $('#rpPages', view), headText);
      const blob = await pagesToPdf(pages, `${reportTitle(opts)} ${p.name}`, (i, n) => prog(`กำลังสร้าง PDF หน้า ${i}/${n}`, 0.9));
      download(blob, `${fileBase(p)} - ${reportFile(opts)}.pdf`);
    } finally { view.remove(); Object.values(urls).forEach(u => u && URL.revokeObjectURL(u)); }
    return 1;
  }
  prog('กำลังจัดหน้า', 0.88);
  const view = h(`<div class="report-view"><style>${rpCss()}</style>
    <div class="report-bar"><div class="t"><b>ตัวอย่าง PDF</b> — ${esc(p.name)} <span id="rpCount" style="opacity:.7"></span></div>
      <button class="btn sm" id="rpPrint" title="ข้อความคมชัด เลือก “บันทึกเป็น PDF” ในหน้าต่างพิมพ์">🖨 พิมพ์ / บันทึก PDF (ข้อความคมชัด)</button>
      <button class="btn sm primary" id="rpDl">⤓ ดาวน์โหลดไฟล์ PDF</button>
      <button class="btn sm" id="rpClose">ปิด</button></div>
    <div class="report-pages" id="rpPages"></div></div>`);
  document.body.appendChild(view);
  const pages = await paginate(blocks, $('#rpPages', view), headText);
  $('#rpCount', view).textContent = `(${pages.length} หน้า)`;
  const close = () => { view.remove(); Object.values(urls).forEach(u => u && URL.revokeObjectURL(u)); };
  $('#rpClose', view).onclick = close;
  $('#rpPrint', view).onclick = () => window.print();
  $('#rpDl', view).onclick = async (e) => {
    const btn = e.currentTarget; btn.disabled = true;
    try {
      const blob = await pagesToPdf(pages, `${reportTitle(opts)} ${p.name}`, (i, n) => { btn.textContent = `กำลังสร้าง ${i}/${n}…`; });
      download(blob, `${fileBase(p)} - ${reportFile(opts)}.pdf`);
      toast('ดาวน์โหลด PDF แล้ว', 'ok');
    } catch (err) { console.error(err); toast('สร้าง PDF ไม่สำเร็จ: ' + err.message, 'error', 6000); }
    btn.disabled = false; btn.textContent = '⤓ ดาวน์โหลดไฟล์ PDF';
  };
  return pages.length;
}

async function pagesToPdf(pages, title, onPage = () => {}) {
  await loadScript('vendor/html2canvas.min.js');
  await loadScript('vendor/jspdf.umd.min.js');
  const { jsPDF } = window.jspdf;
  let pdf = null;
  for (let i = 0; i < pages.length; i++) {
    onPage(i + 1, pages.length);
    const pg = pages[i];
    const land = pg.classList.contains('land');
    const a3 = pg.classList.contains('a3');
    const orient = land ? 'landscape' : 'portrait';
    const big = a3 && !pg.classList.contains('pa4');
    const fmt = big ? 'a3' : 'a4';
    const [pw, ph] = big ? (land ? [420, 297] : [297, 420]) : (land ? [297, 210] : [210, 297]);
    let dataUrl;
    if (a3) {
      const pn = $('.rp-foot', pg)?.textContent || '';
      const img = $('.a3img', pg);
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const cx = c.getContext('2d'); cx.drawImage(img, 0, 0);
      if (pn) { const s = c.width / pw; cx.font = `400 ${2.8 * s}px Sarabun, sans-serif`; cx.fillStyle = '#777'; cx.textAlign = 'right'; cx.fillText(pn, c.width - 12 * s, c.height - 5 * s); }
      dataUrl = c.toDataURL('image/jpeg', 0.93); c.width = c.height = 0;
    } else {
      const shadow = pg.style.boxShadow; pg.style.boxShadow = 'none';
      const c = await html2canvas(pg, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false });
      pg.style.boxShadow = shadow;
      dataUrl = c.toDataURL('image/jpeg', 0.9);
    }
    if (!pdf) pdf = new jsPDF({ orientation: orient, unit: 'mm', format: fmt, compress: true });
    else pdf.addPage(fmt, orient);
    pdf.addImage(dataUrl, 'JPEG', 0, 0, pw, ph, undefined, 'FAST');
  }
  pdf.setProperties({ title });
  return pdf.output('blob');
}


async function testModelFor(projectId, opts) {
  const tm = await buildTestModel(projectId, opts.floorIds);
  tm.types = tm.types.filter(t => opts.tests.types.includes(t.id));
  return tm;
}
