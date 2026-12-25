// Client view: opened from a client link (#/s/<token>). One project, view only:
// the models and the damage records, seen either by orbiting or by walking through (first person).
// Nothing is written to the shared storage, and no other page of the app is reachable from here.
import { $, esc, h, modal } from './utils.js';
import { blobUrl } from './db.js';
import * as sync from './sync.js';
import { Viewer, centroid3 } from './viewer3d.js';
import { fileOf, parse, UNITS } from './models.js';
import { fieldByRole, severityInfo, NO_SEVERITY_COLOR, textOn, defectTitle, fieldText } from './templates.js';

let C = null; // view state

const PIN_LOGO = `<svg width="22" height="22" viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7z" fill="#ff5a4e"/><circle cx="12" cy="9" r="2.6" fill="#fff"/></svg>`;
const mobile = () => matchMedia('(max-width: 820px)').matches;
const coarse = () => matchMedia('(pointer: coarse)').matches;

function message(root, title, text) {
  root.innerHTML = '';
  root.appendChild(h(`<div class="locked-page"><div class="box"><span class="px-logo lk-px"><img src="img/performax-logo-white.png" alt="Performax Building Service"></span><h1>${esc(title)}</h1><p class="muted">${esc(text)}</p></div></div>`));
}

export async function openClientView(root, token) {
  if (token) {
    if (C && C.token === token) return;
    sync.setShare(token);
    try { sessionStorage.setItem('ir3_share', token); } catch { /* */ }
  } else {
    token = (() => { try { return sessionStorage.getItem('ir3_share'); } catch { return null; } })();
    if (C) { history.replaceState(null, '', `${location.pathname}#/s/${C.token}`); return; }
    if (!token) return;
    sync.setShare(token);
  }
  history.replaceState(null, '', `${location.pathname}#/s/${token}`);
  document.body.classList.add('client-mode');
  if (!sync.REMOTE) { message(root, 'เปิดลิงก์ไม่ได้', 'ระบบนี้ยังไม่ได้เชื่อมต่อที่เก็บข้อมูลกลาง'); return; }
  root.innerHTML = '<div class="empty" style="padding-top:120px">กำลังโหลดข้อมูลโครงการ…</div>';
  let pf;
  try { pf = await sync.getShared(); }
  catch (e) {
    if (e instanceof sync.AuthError) message(root, 'ลิงก์นี้ใช้ไม่ได้แล้ว', 'ลิงก์ถูกยกเลิกหรือไม่ถูกต้อง กรุณาติดต่อผู้ตรวจสอบเพื่อขอลิงก์ใหม่');
    else message(root, 'เชื่อมต่อไม่ได้', 'โหลดข้อมูลไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองเปิดลิงก์อีกครั้ง');
    return;
  }
  if (!pf || pf.missing || !pf.project) { message(root, 'ไม่พบโครงการ', 'โครงการนี้ไม่มีในระบบแล้ว กรุณาติดต่อผู้ตรวจสอบ'); return; }

  const order = pf.project.floorOrder || [];
  const floors = Object.values(pf.floors || {}).sort((a, b) => (order.indexOf(a.id) + 1 || 1e9) - (order.indexOf(b.id) + 1 || 1e9));
  const defects = Object.values(pf.defects || {}).sort((a, b) => String(a.no ?? '').localeCompare(String(b.no ?? ''), 'th', { numeric: true }));
  C = window.__cv = { token, root, project: pf.project, floors, defects, viewer: null, sel: null, walk: false, model: null, loaded: new Set() };
  const placed = floors.filter(f => placedOk(f));
  C.model = floors.length > 1 && placed.length >= 2 ? 'all' : (floors[0]?.id || null);
  document.title = `${pf.project.name} — ผลการตรวจสอบความเสียหาย`;
  render();
  await loadModels();
}

function placedOk(f, seen = new Set()) {
  const r = f?.ref; if (!r || seen.has(f.id)) return false;
  if (r.kind === 'known') return (r.pts || []).length >= 2;
  if (r.kind === 'align') { seen.add(f.id); return placedOk(C.floors.find(g => g.id === r.to), seen); }
  return false;
}
const tplOf = (d) => C.project.templates?.[d.type] || C.project.templates?.structural || { fields: [] };
function colorOf(d) {
  const tpl = tplOf(d), sf = fieldByRole(tpl, 'severity');
  const info = sf ? severityInfo(tpl, d.data?.[sf.key]) : null;
  return info ? info.color : NO_SEVERITY_COLOR;
}
const shownFloors = () => (C.model === 'all' ? C.floors.filter(f => placedOk(f)) : C.floors.filter(f => f.id === C.model));
const shownItems = () => { const ids = new Set(shownFloors().map(f => f.id)); return C.defects.filter(d => ids.has(d.floorId)); };
const floorName = (id) => C.floors.find(f => f.id === id)?.name || '';

// ---------------------------------------------------------------- page
function render() {
  const multi = C.floors.length > 1;
  const opts = (C.floors.filter(f => placedOk(f)).length >= 2 ? [['all', 'ทุกพื้นที่']] : []).concat(C.floors.map(f => [f.id, f.name]));
  C.root.innerHTML = '';
  const page = h(`<div class="cv">
    <header class="cv-top">
      <span class="px-logo cv-px"><img src="img/performax-logo-white.png" alt="Performax Building Service"></span>
      <div class="cv-title"><b>${esc(C.project.name)}</b><small>ผลการตรวจสอบความเสียหาย • ดูอย่างเดียว</small></div>
      <div class="spacer"></div>
      ${multi ? `<select class="inp cv-model" id="cvModel">${opts.map(([v, t]) => `<option value="${esc(v)}"${v === C.model ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}
      <div class="cv-mode"><button data-m="orbit" class="on">⟳ หมุนดู</button><button data-m="walk">🚶 เดินดู</button></div>
      <button class="btn cv-listbtn" id="cvListBtn">☰ รายการ</button>
    </header>
    <div class="cv-body">
      <aside class="cv-list" id="cvList"></aside>
      <div class="cv-canvas" id="cvCanvas">
        <div class="v3d-host" id="cvV3d"></div>
        <div class="cv-hint" id="cvHint"></div>
        <div class="cv-legend" id="cvLegend"></div>
        <div class="cv-pad" id="cvPad">
          <button data-k="up" title="ขึ้น (E)">⤒</button><button data-k="f" title="เดินหน้า (W / ↑)">▲</button><button data-k="dn" title="ลง (Q)">⤓</button>
          <button data-k="l" title="ก้าวซ้าย (A)">◀</button><button data-k="b" title="ถอยหลัง (S / ↓)">▼</button><button data-k="r" title="ก้าวขวา (D)">▶</button>
        </div>
        <div class="cv-detail" id="cvDetail" style="display:none"></div>
        <div class="canvas-load" id="cvLoad" style="display:none"><div class="spin"></div><span></span></div>
      </div>
    </div>
  </div>`);
  C.root.appendChild(page);
  C.viewer = new Viewer($('#cvV3d'), {
    lowPower: mobile(),
    onClick: (e) => {
      const hit = C.viewer.pick(e.clientX, e.clientY);
      if (C.walk) { if (hit) C.viewer.walkTo(hit); return; }
      if (!hit) select(null);
    },
    onDblClick: (e) => { if (C.walk) return; const hit = C.viewer.pick(e.clientX, e.clientY); if (hit) C.viewer.focusOn(hit.point); },
    onPinClick: (id) => select(id === C.sel ? null : id, !C.walk),
    canDrag: () => false,
  });
  page.querySelectorAll('.cv-mode button').forEach(b => { b.onclick = () => setMode(b.dataset.m); });
  if ($('#cvModel')) $('#cvModel').onchange = (e) => { C.model = e.target.value; select(null); applyVisibility(true); renderList(); };
  $('#cvListBtn').onclick = () => $('#cvList').classList.toggle('open');
  page.querySelectorAll('#cvPad button').forEach(b => {
    const k = b.dataset.k;
    const on = (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); C.viewer.walkKey(k, true); };
    const off = () => C.viewer.walkKey(k, false);
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  });
  renderList(); renderLegend(); renderHint();
}

function setLoading(msg) { const el = $('#cvLoad'); if (!el) return; el.style.display = msg ? '' : 'none'; if (msg) $('span', el).textContent = msg; }

async function loadModels() {
  const maxPoints = mobile() || coarse() ? 1e6 : 3e6;
  for (const f of C.floors) {
    try {
      setLoading(`กำลังโหลดโมเดล “${f.name}”…`);
      const buf = await fileOf(f, (m) => setLoading(`“${f.name}”: ${m.replace('กำลังโหลดไฟล์โมเดล', 'กำลังโหลด')}`));
      const obj = await parse(f.format, buf, { maxPoints, onProgress: (m) => setLoading(m) });
      C.viewer.addModel(viewRec(f), obj);
      C.loaded.add(f.id);
    } catch (e) { console.error(e); }
  }
  setLoading(null);
  if (!C.loaded.size) { const el = $('#cvHint'); if (el) { el.textContent = 'โหลดโมเดลไม่สำเร็จ ลองเปิดลิงก์ใหม่อีกครั้ง'; el.style.display = ''; } }
  applyVisibility(true);
}
function viewRec(f) {
  const vis = C.model === 'all' ? placedOk(f) : f.id === C.model;
  return { ...f, unitScale: UNITS[f.unit || 'm']?.[1] || 1, visible: vis };
}
function applyVisibility(fit) {
  C.floors.forEach(f => { if (C.loaded.has(f.id)) C.viewer.updateModel(viewRec(f)); });
  C.viewer.setLandmarks(C.floors.flatMap(f => (f.marks || []).map(m => ({ modelId: f.id, text: m.text, p: m.p }))), C.model === 'all' ? null : C.model);
  renderPins();
  if (fit) {
    if (C.walk) { C.viewer.setWalk(false); C.viewer.setView('iso'); setTimeout(() => { if (C.walk) C.viewer.setWalk(true); }, 500); }
    else C.viewer.setView('iso');
  }
}

function renderPins() {
  C.viewer.setItems(shownItems().map(d => {
    const col = colorOf(d);
    return { id: d.id, floorId: d.floorId, shape: d.shape, pts: d.pts, kind: 'defect', label: String(d.no ?? ''), color: col, textColor: textOn(col), sel: d.id === C.sel };
  }), []);
}

function renderList() {
  const box = $('#cvList'); if (!box) return;
  const items = shownItems();
  box.innerHTML = `<div class="cv-list-head">ความเสียหาย <span class="muted">${items.length} รายการ</span></div>`;
  if (!items.length) { box.appendChild(h('<p class="muted" style="padding:12px">ยังไม่มีรายการในพื้นที่นี้</p>')); return; }
  const wide = C.model === 'all';
  for (const d of items) {
    const tpl = tplOf(d), sf = fieldByRole(tpl, 'severity'), el = fieldByRole(tpl, 'element');
    const col = colorOf(d);
    const meta = [wide ? floorName(d.floorId) : '', el && d.data?.[el.key], sf && d.data?.[sf.key]].filter(Boolean).join(' • ');
    const row = h(`<button class="cv-item${d.id === C.sel ? ' on' : ''}"><span class="no" style="background:${col};color:${textOn(col)}">${esc(d.no ?? '')}</span><span class="txt"><b>${esc(defectTitle(C.project, d))}</b>${meta ? `<small>${esc(meta)}</small>` : ''}</span></button>`);
    row.onclick = () => { select(d.id, true); if (mobile()) box.classList.remove('open'); };
    box.appendChild(row);
  }
}

function renderLegend() {
  const box = $('#cvLegend'); if (!box) return;
  const seen = new Map();
  for (const d of C.defects) {
    const tpl = tplOf(d), sf = fieldByRole(tpl, 'severity'); if (!sf) continue;
    for (const o of sf.options || []) if (!seen.has(o.label)) seen.set(o.label, o.color);
  }
  box.innerHTML = [...seen].map(([t, c]) => `<span><i style="background:${c}"></i>${esc(t)}</span>`).join('');
  box.style.display = seen.size ? '' : 'none';
}

function renderHint() {
  const el = $('#cvHint'); if (!el) return;
  el.style.display = ''; el.classList.remove('gone');
  clearTimeout(C.hintT); C.hintT = setTimeout(() => el.classList.add('gone'), 9000);
  el.textContent = C.walk
    ? (coarse() ? 'ลากนิ้วเพื่อมองรอบตัว • แตะพื้นเพื่อเดินไปจุดนั้น • ใช้ปุ่มลูกศรเพื่อเดิน' : 'ลากเมาส์เพื่อมองรอบตัว • คลิกพื้นเพื่อเดินไปจุดนั้น • W A S D / ลูกศร เพื่อเดิน • Shift เดินเร็ว • Q / E ลง-ขึ้น')
    : (coarse() ? 'ลากนิ้วเพื่อหมุน • ถ่างนิ้วเพื่อซูม • สองนิ้วเพื่อเลื่อน • แตะหมายเลขเพื่อดูรายละเอียด' : 'ลากเพื่อหมุน • คลิกขวาเพื่อเลื่อน • ล้อเมาส์เพื่อซูม • ดับเบิลคลิกเพื่อหมุนรอบจุดนั้น • คลิกหมายเลขเพื่อดูรายละเอียด');
}

function setMode(m) {
  const walk = m === 'walk';
  if (walk === C.walk) return;
  C.walk = walk;
  C.root.querySelectorAll('.cv-mode button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
  C.viewer.setWalk(walk);
  if (!walk) C.viewer.setView('iso');
  $('#cvCanvas').classList.toggle('walk', walk);
  renderHint();
}

// ---------------------------------------------------------------- item detail
function select(id, fly = false) {
  C.sel = id;
  const d = C.defects.find(x => x.id === id);
  if (d && !shownFloors().some(f => f.id === d.floorId)) { C.model = d.floorId; if ($('#cvModel')) $('#cvModel').value = C.model; applyVisibility(false); }
  renderPins(); renderList();
  const box = $('#cvDetail');
  if (!d) { box.style.display = 'none'; return; }
  if (fly && C.viewer.models.has(d.floorId)) {
    const w = C.viewer.toWorld(d.floorId, d.shape === 'point' ? d.pts[0] : centroid3(d.pts));
    if (C.walk) C.viewer.walkLook(w); else C.viewer.focusOn(w, 5);
  }
  const tpl = tplOf(d), col = colorOf(d);
  const skip = new Set(['title']);
  const rows = (tpl.fields || []).filter(f => !f.hidden && !skip.has(f.role) && !skip.has(f.key)).map(f => {
    const v = d.data?.[f.key];
    const t = fieldText(f, v); if (!t) return '';
    return `<div class="kv-row"><span>${esc(f.label)}</span><b>${esc(t).replace(/\n/g, '<br>')}</b></div>`;
  }).join('');
  box.innerHTML = `<div class="cv-detail-head"><span class="no" style="background:${col};color:${textOn(col)}">${esc(d.no ?? '')}</span><b>${esc(defectTitle(C.project, d))}</b><button class="x" title="ปิด">✕</button></div>
    <div class="cv-detail-body">${C.floors.length > 1 ? `<div class="kv-row"><span>พื้นที่</span><b>${esc(floorName(d.floorId))}</b></div>` : ''}${rows}
    ${(d.photoIds || []).length ? `<div class="cv-photos">${d.photoIds.map(p => `<img data-p="${esc(p)}" alt="">`).join('')}</div>` : ''}</div>`;
  box.style.display = '';
  $('.x', box).onclick = () => select(null);
  box.querySelectorAll('img[data-p]').forEach(async (img) => {
    const u = await blobUrl(img.dataset.p); if (u) img.src = u;
    img.onclick = () => modal({ title: `ภาพประกอบ รายการ ${d.no ?? ''}`, body: `<img src="${img.src}" style="max-width:100%;display:block;margin:auto">`, wide: true, actions: [{ label: 'ปิด', kind: 'primary' }] });
  });
}

