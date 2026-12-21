// Project overview (dashboard) + export as a sharp PNG for presenting to clients.
import { $, $$, esc, h, toast, download, loadScript, naturalCmp, safeName, thaiDateLong } from './utils.js';
import { polyArea3 } from './viewer3d.js';
import { fieldByRole, severityInfo, NO_SEVERITY_COLOR, defectTitle, TYPE_LABELS } from './templates.js';
import { presentItems, overheadView, isOverhead } from './overhead.js';
import { allTypes, evalTest, LEVEL, levelColor, codeOf, stationLabel, bandOf, ROLES, ELEMENTS } from './tests.js';

const NAVY = '#2c5282';
const LEVEL_ORDER = ['ok', 'warn', 'bad', 'na', 'info', 'none'];
const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);
const dayKey = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function computeStats({ project, floors, defects: rawD, tests: rawT }) {
  // overhead items count on the floor chosen in the project settings (where found / structure above)
  const defects = presentItems(project, floors, rawD), tests = presentItems(project, floors, rawT);
  const fo = new Map(floors.map((f, i) => [f.id, i]));
  const floorById = new Map(floors.map(f => [f.id, f]));
  // severity / urgency
  const sev = new Map(), urg = new Map(), heads = new Map();
  let worst = 0, urgent = 0, area = 0, areaN = 0;
  const sevRank = {};
  for (const d of defects) {
    const tpl = project.templates[d.type] || project.templates.structural;
    const sf = fieldByRole(tpl, 'severity'), uf = fieldByRole(tpl, 'urgency');
    const si = sf ? severityInfo(tpl, d.data?.[sf.key]) : null;
    const sKey = si ? si.label : 'ยังไม่ระบุ';
    if (!sev.has(sKey)) sev.set(sKey, { label: sKey, color: si ? si.color : '#cbd5e1', rank: si ? si.rank : -1, n: 0 });
    sev.get(sKey).n++;
    sevRank[d.id] = { label: sKey, color: si ? si.color : '#cbd5e1', rank: si ? si.rank : -1 };
    if (si && sf && si.rank === sf.options.length - 1) worst++;
    const u = uf ? (d.data?.[uf.key] || '') : '';
    const uKey = u || 'ยังไม่ระบุ';
    if (!urg.has(uKey)) urg.set(uKey, { label: uKey, n: 0, idx: uf ? uf.options.indexOf(u) : -1 });
    urg.get(uKey).n++;
    if (uf && u && uf.options.indexOf(u) === uf.options.length - 1) urgent++;
    const elF = fieldByRole(tpl, 'element');
    const title = defectTitle(project, d);
    const hk = `${elF ? (d.data?.[elF.key] || '') : ''}|${title}`;
    if (!heads.has(hk)) heads.set(hk, { label: title, el: elF ? d.data?.[elF.key] || '' : '', n: 0 });
    heads.get(hk).n++;
    const f = floorById.get(d.floorId);
    if (d.shape === 'area' && d.pts?.length >= 3) { area += polyArea3(d.pts).area * (f?.tf?.s || 1) ** 2; areaN++; }
  }
  const sevList = [...sev.values()].sort((a, b) => b.rank - a.rank);
  const urgList = [...urg.values()].sort((a, b) => b.idx - a.idx);
  const headList = [...heads.values()].sort((a, b) => b.n - a.n);
  // per floor, stacked by severity
  const perFloor = floors.map(f => {
    const ds = defects.filter(d => d.floorId === f.id);
    const segs = sevList.map(s => ({ ...s, n: ds.filter(d => sevRank[d.id].label === s.label).length })).filter(s => s.n);
    return { floor: f, n: ds.length, tests: tests.filter(t => t.floorId === f.id).length, segs };
  });
  // tests per type
  const types = allTypes(project, { includeHidden: true }).map(t => {
    const sts = tests.filter(s => s.tests?.[t.id]);
    if (!sts.length) return null;
    const lv = {}; const grades = new Map();
    let rec = 0;
    sts.forEach(s => {
      const e = evalTest(project, s, t.id);
      const l = e.level || 'none';
      lv[l] = (lv[l] || 0) + 1;
      if (e.recorded) rec++;
      const gl = e.grade || (e.recorded ? 'บันทึกแล้ว (ไม่มีเกณฑ์ประเมิน)' : null);
      if (gl) { const g = grades.get(gl) || { label: gl, level: l, n: 0 }; g.n++; grades.set(gl, g); }
    });
    return { t, total: sts.length, rec, lv, grades: [...grades.values()].sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level)) };
  }).filter(Boolean);
  const testTotal = types.reduce((s, x) => s + x.total, 0), testRec = types.reduce((s, x) => s + x.rec, 0);
  // field days & recorders
  const days = new Map(), people = new Map();
  for (const d of [...defects, ...tests]) {
    const k = dayKey(d.createdAt || 0);
    const r = days.get(k) || { day: k, defects: 0, tests: 0 };
    d.layer === 'test' ? r.tests++ : r.defects++;
    days.set(k, r);
    const who = d.createdBy || 'ไม่ระบุ';
    const p = people.get(who) || { who, defects: 0, tests: 0 };
    d.layer === 'test' ? p.tests++ : p.defects++;
    people.set(who, p);
  }
  // completeness (team only)
  const sevF = (d) => { const tpl = project.templates[d.type] || project.templates.structural; return fieldByRole(tpl, 'severity'); };
  const noPhoto = defects.filter(d => !d.photoIds?.length);
  const noSev = defects.filter(d => { const f = sevF(d); return f && !d.data?.[f.key]; });
  const noTitle = defects.filter(d => !(d.data?.title || '').trim());
  const notRecorded = [];
  tests.forEach(s => Object.keys(s.tests || {}).forEach(id => { if (!evalTest(project, s, id).recorded) notRecorded.push({ s, id }); }));
  return {
    totals: { defects: defects.length, worst, urgent, area, areaN, tests: tests.length, testTotal, testRec, floors: floors.length },
    sevList, urgList, headList, perFloor, types,
    days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    people: [...people.values()].sort((a, b) => (b.defects + b.tests) - (a.defects + a.tests)),
    gaps: { noPhoto, noSev, noTitle, notRecorded },
    floorName: (id) => floorById.get(id)?.name || '', fo,
  };
}


// ------------------------------------------------------------------ test results: statistics per method and per group
const num = (v) => (v === '' || v == null || isNaN(+v) ? null : +v);
// the value summarised for each method (what an engineer would average / quote in the report)
const METRIC = {
  ferro: { label: 'ระยะหุ้มต่ำสุด', unit: 'มม.', dec: 0, get: (e, v) => num(v.coverMin) },
  upv: { label: 'ความเร็วคลื่น', unit: 'm/s', dec: 0 },
  rebound: { label: 'ค่ารีบาวด์ตัวแทน (R)', unit: '', dec: 1 },
  core: { label: 'กำลังอัดหลังปรับแก้', unit: 'กก./ตร.ซม.', dec: 0 },
  halfcell: { label: 'ศักย์ไฟฟ้าติดลบมากที่สุด (CSE)', unit: 'mV', dec: 0 },
  carbonation: { label: 'ความลึกคาร์บอเนชันสูงสุด', unit: 'มม.', dec: 1, get: (e, v) => num(v.depthMax) ?? num(v.depthAvg) },
  chloride: { label: 'ปริมาณคลอไรด์', unit: '% โดยน้ำหนักซีเมนต์', dec: 3 },
  hardness: { label: 'Fu ประมาณการ', unit: 'กก./ตร.ซม.', dec: 0 },
  level: { label: 'ค่าระดับ', unit: 'ม.', dec: 3 },
  deflection: { label: 'ระยะแอ่นตัว', unit: 'มม.', dec: 1 },
  plumb: { label: 'ระยะเยื้องแนวดิ่ง', unit: 'มม.', dec: 1, get: (e, v) => num(v.offset) },
  crack: { label: 'ความกว้างรอยร้าวล่าสุด', unit: 'มม.', dec: 2 },
  loadtest: { label: 'การคืนตัว', unit: '%', dec: 1 },
  tsCrack: { label: 'ความกว้างรอยร้าวสูงสุด (Total Station)', unit: 'มม.', dec: 2, get: (e, v) => num(v.sum?.maxW) },
  tsBeam: { label: 'ค่าแอ่นตัวมากที่สุด (Total Station)', unit: 'มม.', dec: 1, get: (e, v) => (num(v.sum?.d) == null ? null : Math.abs(num(v.sum.d))) },
  levelCt: { label: 'ผลต่างระดับในพื้นที่สำรวจ', unit: 'มม.', dec: 0, get: (e, v) => (v.sum?.zmax != null && v.sum?.zmin != null ? Math.round((v.sum.zmax - v.sum.zmin) * 1000) : null) },
};
// methods whose criteria bands are applied directly to the summarised value (so the average can be graded too)
const BAND_ON_VALUE = new Set(['upv', 'rebound', 'halfcell', 'chloride']);
function metricOf(t) {
  if (METRIC[t.id]) return METRIC[t.id];
  const f = t.evalField && (t.fields || []).find(x => x.key === t.evalField);
  return { label: f?.label || 'ค่าที่ใช้ประเมิน', unit: f?.unit || '', dec: 2 };
}
function statsOf(vals) {
  const n = vals.length;
  if (!n) return null;
  const mean = vals.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : null;
  return { n, mean, min: Math.min(...vals), max: Math.max(...vals), sd, cov: sd != null && mean ? Math.abs(sd / mean) * 100 : null };
}
export const GROUP_BY = { element: 'ชิ้นส่วนโครงสร้าง', role: 'ประเภทจุด', model: 'โมเดล' };
// element group: a value picked from the element list wins; otherwise the member type from the 3D model;
// otherwise a category recognised in the text (older points stored the member name in "element")
function elementGroup(st) {
  const e = (st.element || '').trim();
  if (e && ELEMENTS.includes(e)) return e;
  if (st.member?.kind) return st.member.kind;
  const rules = [[/ค้ำยันแนวราบ/, 'ค้ำยันแนวราบ'], [/ค้ำยัน/, 'ค้ำยัน'], [/เสา/, 'เสา'], [/คานรอง|คานรับพื้น/, 'คานรอง'], [/บันได|ชานพัก/, 'บันได'], [/คาน/, 'คาน'], [/ท้องพื้น/, 'ท้องพื้น'], [/พื้น/, 'พื้น'], [/ผนัง/, 'ผนัง'], [/ฐานราก/, 'ฐานราก']];
  const hit = rules.find(([re]) => re.test(e));
  return hit ? hit[1] : (e || 'ไม่ระบุชิ้นส่วน');
}
export function groupKeyOf(st, by, floorName) {
  if (by === 'role') return st.role ? ROLES[st.role] || st.role : 'ไม่ระบุประเภทจุด';
  if (by === 'model') return floorName(st._found?.id || st.floorId) || 'ไม่ระบุโมเดล';
  return elementGroup(st);
}
const EVAL_LEVELS = ['ok', 'warn', 'bad'];
function countLv(items) { const c = { ok: 0, warn: 0, bad: 0, na: 0, info: 0, none: 0 }; items.forEach(x => { c[x.level] = (c[x.level] || 0) + 1; }); return c; }
const passPct = (c) => { const ev = c.ok + c.warn + c.bad; return ev ? Math.round(c.ok / ev * 100) : null; };

export function computeTestResults(project, tests, floorName, groupBy = 'element') {
  const types = allTypes(project, { includeHidden: true }).map(t => {
    const sts = tests.filter(s => s.tests?.[t.id]);
    if (!sts.length) return null;
    const prim = metricOf(t);
    const evs = sts.map(s => ({ s, e: evalTest(project, s, t.id) }));
    const usable = (l) => l !== 'na' && l !== 'none' && l != null;
    // candidates: the primary value, then every numeric calculated output (e.g. HLD average when Fu cannot be computed)
    const cands = [{ key: '', ...prim, pick: ({ s, e }) => (prim.get ? prim.get(e, s.tests[t.id] || {}) : num(e.value)) }];
    evs.forEach(({ e }) => (e.out || []).forEach(o => {
      if (typeof o.value === 'number' && isFinite(o.value) && !cands.some(c => c.key === o.key)) {
        cands.push({ key: o.key, label: o.label, unit: o.unit || '', dec: Number.isInteger(o.value) ? 0 : 2, pick: ({ e: x }) => { const f = (x.out || []).find(q => q.key === o.key); return f && typeof f.value === 'number' ? f.value : null; } });
      }
    }));
    const countOf = (c) => evs.filter(x => { if (!usable(x.e.level)) return false; const v = c.pick(x); return v != null && isFinite(v); }).length;
    const counts = cands.map(countOf);
    let ci = 0;
    if (counts[0] < Math.max(1, Math.ceil(evs.filter(x => usable(x.e.level)).length / 2))) { const best = counts.indexOf(Math.max(...counts)); if (counts[best] > counts[0]) ci = best; }
    const m = { ...cands[ci], fallback: ci > 0 ? prim.label : null };
    const items = evs.map(({ s, e }) => {
      const level = e.level || 'none';
      let val = usable(level) ? m.pick({ s, e }) : null;
      if (val != null && !isFinite(val)) val = null;
      return { s, code: codeOf(s, t.id), level, grade: e.grade || '', val, group: groupKeyOf(s, groupBy, floorName) };
    });
    const vals = items.map(x => x.val).filter(v => v != null && isFinite(v));
    const st = statsOf(vals);
    let meanBand = null;
    if (st && !m.fallback && (BAND_ON_VALUE.has(t.id) || t.custom || t.evalField)) {
      let bands = t.bands?.default;
      if (t.id === 'upv') {
        const grps = new Set(sts.map(s => s.tests.upv?.group || t.defaultVariant));
        bands = grps.size === 1 ? t.bands?.[[...grps][0]] : null;
      }
      meanBand = bands ? bandOf(bands, st.mean) : null;
    }
    const groups = new Map();
    items.forEach(x => { if (!groups.has(x.group)) groups.set(x.group, []); groups.get(x.group).push(x); });
    const groupRows = [...groups.entries()].map(([g, arr]) => ({ group: g, n: arr.length, c: countLv(arr), st: statsOf(arr.map(x => x.val).filter(v => v != null && isFinite(v))) }))
      .sort((a, b) => naturalCmp(a.group, b.group));
    const watch = items.filter(x => x.level === 'bad' || x.level === 'warn').sort((a, b) => (a.level === b.level ? naturalCmp(a.code, b.code) : a.level === 'bad' ? -1 : 1));
    return { t, m, items, c: countLv(items), st, meanBand, groupRows, watch };
  }).filter(Boolean);
  const all = types.flatMap(x => x.items);
  return { types, c: countLv(all), total: all.length, recorded: all.filter(x => x.level !== 'none').length };
}

const bar = (label, n, max, color, extra = '', title = '') => `
  <div class="db-row" ${extra} title="${esc(title || `${label}: ${n}`)}">
    <span class="db-lab">${esc(label)}</span>
    <span class="db-track"><span class="db-fill" style="width:${max ? Math.max(n ? 1.5 : 0, n / max * 100) : 0}%;background:${color}"></span></span>
    <span class="db-val">${n}</span></div>`;

const stacked = (segs, total, max) => `<span class="db-track"><span class="db-stack" style="width:${max ? total / max * 100 : 0}%">${segs.map(s => `<span style="flex:${s.n};background:${s.color}" title="${esc(s.label)}: ${s.n}"></span>`).join('')}</span></span>`;

export function renderDashboard(root, ctx) {
  const { project: p, editable } = ctx;
  const st = computeStats(ctx);
  const T = st.totals;
  const groupBy = GROUP_BY[localStorage.getItem('ir3_dash_group')] ? localStorage.getItem('ir3_dash_group') : 'element';
  const TR = computeTestResults(p, presentItems(p, ctx.floors, ctx.tests || []), st.floorName, groupBy);
  const evN = TR.c.ok + TR.c.warn + TR.c.bad;
  const sevMax = Math.max(1, ...st.sevList.map(s => s.n));
  const urgMax = Math.max(1, ...st.urgList.map(s => s.n));
  const headTop = st.headList.slice(0, 10);
  const headMax = Math.max(1, ...headTop.map(s => s.n));
  const floorMax = Math.max(1, ...st.perFloor.map(f => f.n));
  const dayMax = Math.max(1, ...st.days.map(d => d.defects + d.tests));
  const now = new Date();
  root.innerHTML = '';
  const el = h(`<div class="dash" id="dashRoot">
    <div class="db-head">
      <div><div class="db-code">${esc(p.code || '')}</div><h2>${esc(p.name)}</h2>
        <div class="db-meta">${[p.client, p.location, p.inspector ? 'ผู้ตรวจสอบ: ' + p.inspector : '', p.inspectDate ? 'วันที่ตรวจสอบ: ' + thaiDateLong(p.inspectDate) : ''].filter(Boolean).map(esc).join(' • ')}</div></div>
      <div class="db-asof">ข้อมูล ณ ${now.toLocaleDateString('th-TH', { day: 'numeric', month: 'long', year: 'numeric' })} ${now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.</div>
    </div>
    <div class="db-kpis">
      <div class="kpi"><span>จุดความเสียหาย</span><b>${T.defects}</b><small>ใน ${T.floors} โมเดล</small></div>
      <div class="kpi"><span>ระดับรุนแรงที่สุด</span><b style="color:#c62828">${T.worst}</b><small>${pct(T.worst, T.defects)}% ของจุดทั้งหมด</small></div>
      <div class="kpi"><span>เร่งด่วน</span><b style="color:#c2410c">${T.urgent}</b><small>${pct(T.urgent, T.defects)}% ของจุดทั้งหมด</small></div>
      <div class="kpi"><span>พื้นที่เสียหายรวม</span><b>${T.areaN ? T.area.toFixed(1) : '–'}</b><small>${T.areaN ? `ตร.ม. จาก ${T.areaN} พื้นที่ที่วาดบนโมเดล` : 'ยังไม่มีพื้นที่ที่คำนวณได้'}</small></div>
      <div class="kpi"><span>ผลการทดสอบ</span>${evN ? `<b style="color:${levelColor('ok')}">${pct(TR.c.ok, evN)}<i>%</i></b><small>ผ่านเกณฑ์ ${TR.c.ok}/${evN} รายการ${TR.c.bad ? ` • ไม่ผ่าน ${TR.c.bad}` : ''}${TR.c.warn ? ` • เฝ้าระวัง ${TR.c.warn}` : ''}</small>` : `<b>${T.testRec}<i>/${T.testTotal}</i></b><small>บันทึกผลแล้ว ${pct(T.testRec, T.testTotal)}% (${T.tests} จุด)</small>`}</div>
    </div>
    <div class="db-grid">
      <section class="db-card"><h3>ระดับความเสียหาย</h3>${st.sevList.map(s => bar(s.label, s.n, sevMax, s.color, '', `${s.label}: ${s.n} จุด (${pct(s.n, T.defects)}%)`)).join('') || '<p class="muted">ยังไม่มีข้อมูล</p>'}</section>
      <section class="db-card"><h3>ความเร่งด่วน</h3>${st.urgList.map(s => bar(s.label, s.n, urgMax, s.label === 'ยังไม่ระบุ' ? '#cbd5e1' : NAVY)).join('') || '<p class="muted">ยังไม่มีข้อมูล</p>'}</section>
      <section class="db-card wide"><h3>หัวข้อความเสียหายที่พบมากที่สุด${st.headList.length > 10 ? ` <small>(10 จาก ${st.headList.length} หัวข้อ)</small>` : ''}</h3>
        ${headTop.map(s => bar((s.el ? s.el + ' – ' : '') + s.label, s.n, headMax, NAVY)).join('') || '<p class="muted">ยังไม่มีข้อมูล</p>'}</section>
      <section class="db-card wide"><h3>จำนวนจุดความเสียหายแยกตามโมเดล <small>(สีตามระดับความเสียหาย • กดเพื่อเปิดโมเดลนั้น${[...(ctx.defects || []), ...(ctx.tests || [])].some(isOverhead) ? (overheadView(p) === 'structure' ? ' • ตำแหน่งเหนือศีรษะนับเป็นของชั้นโครงสร้างด้านบน' : ' • ตำแหน่งเหนือศีรษะนับเป็นของชั้นที่พบ') : ''})</small></h3>
        ${st.perFloor.map(f => `<div class="db-row click" data-floor="${f.floor.id}" title="${esc(f.floor.name)}: ${f.n} จุด${f.tests ? ` • จุดทดสอบ ${f.tests}` : ''}"><span class="db-lab">${esc(f.floor.name)}</span>${stacked(f.segs, f.n, floorMax)}<span class="db-val">${f.n}</span></div>`).join('') || '<p class="muted">ยังไม่มีโมเดล</p>'}
        <div class="db-legend">${st.sevList.map(s => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('')}</div></section>
      ${testsHtml(TR, groupBy)}
      <section class="db-card"><h3>การลงพื้นที่ (จำนวนจุดที่บันทึกต่อวัน)</h3>
        ${st.days.map(d => `<div class="db-row" title="${d.day}: ความเสียหาย ${d.defects} • ทดสอบ ${d.tests}"><span class="db-lab">${new Date(d.day + 'T00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' })}</span>
          ${stacked([{ n: d.defects, color: NAVY, label: 'ความเสียหาย' }, { n: d.tests, color: '#0f766e', label: 'จุดทดสอบ' }].filter(s => s.n), d.defects + d.tests, dayMax)}<span class="db-val">${d.defects + d.tests}</span></div>`).join('') || '<p class="muted">ยังไม่มีข้อมูล</p>'}
        <div class="db-legend"><span><i style="background:${NAVY}"></i>ความเสียหาย</span><span><i style="background:#0f766e"></i>จุดทดสอบ</span></div></section>
      <section class="db-card"><h3>ผู้บันทึก</h3>
        <table class="db-tbl"><thead><tr><th>ชื่อ</th><th>ความเสียหาย</th><th>จุดทดสอบ</th></tr></thead><tbody>
        ${st.people.map(x => `<tr><td>${esc(x.who)}</td><td>${x.defects}</td><td>${x.tests}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">ยังไม่มีข้อมูล</td></tr>'}</tbody></table></section>
      ${editable ? `<section class="db-card wide team-only"><h3>ความครบถ้วนของข้อมูล <small>(เห็นเฉพาะทีมในโหมดแก้ไข ไม่รวมในภาพที่ส่งออก)</small></h3>
        <div class="db-gaps">
          ${gapList('ความเสียหายที่ยังไม่มีรูป', st.gaps.noPhoto.map(d => ({ id: d.id, mode: 'defect', floor: d._found?.id || d.floorId, text: `จุดที่ ${d.no}`, sub: st.floorName(d._found?.id || d.floorId) })))}
          ${gapList('ยังไม่ระบุระดับความเสียหาย', st.gaps.noSev.map(d => ({ id: d.id, mode: 'defect', floor: d._found?.id || d.floorId, text: `จุดที่ ${d.no}`, sub: st.floorName(d._found?.id || d.floorId) })))}
          ${gapList('ยังไม่ระบุหัวข้อความเสียหาย', st.gaps.noTitle.map(d => ({ id: d.id, mode: 'defect', floor: d._found?.id || d.floorId, text: `จุดที่ ${d.no}`, sub: st.floorName(d._found?.id || d.floorId) })))}
          ${gapList('จุดทดสอบที่ยังไม่บันทึกค่า', st.gaps.notRecorded.map(({ s, id }) => ({ id: s.id, mode: 'test', floor: s._found?.id || s.floorId, text: codeOf(s, id), sub: st.floorName(s._found?.id || s.floorId) })))}
        </div></section>` : ''}
    </div>
    <div class="db-foot">${esc(ctx.org || '')}</div>
  </div>`);
  root.appendChild(el);
  $$('[data-floor]', el).forEach(r => r.onclick = () => ctx.onGoto('defect', r.dataset.floor));
  $$('[data-goto]', el).forEach(a => a.onclick = (e) => { e.preventDefault(); ctx.onGoto(a.dataset.mode, a.dataset.fl, a.dataset.goto); });
  $$('[data-gb]', el).forEach(b => b.onclick = () => { try { localStorage.setItem('ir3_dash_group', b.dataset.gb); } catch { /* */ } renderDashboard(root, ctx); });
}

const fmtN = (v, d) => (v == null || !isFinite(v) ? '–' : v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }));
const lvBar = (c, total) => `<div class="dt-stack">${LEVEL_ORDER.filter(l => c[l]).map(l => `<span style="flex:${c[l]};background:${l === 'none' ? '#e5e7eb' : levelColor(l)}" title="${esc(LEVEL[l].text)}: ${c[l]} (${pct(c[l], total)}%)"></span>`).join('')}</div>`;
const lvCells = (c) => `<td class="ok">${c.ok || ''}</td><td class="warn">${c.warn || ''}</td><td class="bad">${c.bad || ''}</td>`;

function testsHtml(TR, groupBy) {
  if (!TR.types.length) return '';
  const evAll = TR.c.ok + TR.c.warn + TR.c.bad;
  const summary = `<section class="db-card wide"><h3>สรุปผลการทดสอบ <small>(${TR.total} รายการทดสอบ • บันทึกผลแล้ว ${TR.recorded} • ประเมินตามเกณฑ์ได้ ${evAll})</small></h3>
    ${lvBar(TR.c, TR.total)}
    <div class="db-legend">${LEVEL_ORDER.filter(l => TR.c[l]).map(l => `<span><i style="background:${l === 'none' ? '#e5e7eb' : levelColor(l)}"></i>${esc(LEVEL[l].text)} ${TR.c[l]}</span>`).join('')}</div>
    <div class="db-scroll"><table class="db-tbl dt-sum"><thead><tr><th>วิธีทดสอบ</th><th>จุด</th><th>บันทึกแล้ว</th><th>ผ่าน</th><th>เฝ้าระวัง</th><th>ไม่ผ่าน</th><th>% ผ่าน</th><th>ค่าเฉลี่ย</th><th>ต่ำสุด – สูงสุด</th></tr></thead><tbody>
    ${TR.types.map(x => { const pp = passPct(x.c); return `<tr><td><b>${esc(x.t.short)}</b><div class="muted dt-metric">${esc(x.m.label)}${x.m.unit ? ` (${esc(x.m.unit)})` : ''}</div></td>
      <td>${x.items.length}</td><td>${x.items.length - x.c.none}</td>${lvCells(x.c)}
      <td>${pp == null ? '–' : `<span class="pp" style="color:${pp >= 80 ? levelColor('ok') : pp >= 50 ? levelColor('warn') : levelColor('bad')}">${pp}%</span>`}</td>
      <td>${x.st ? fmtN(x.st.mean, x.m.dec) : '–'}${x.meanBand ? `<div class="dt-band" style="color:${levelColor(x.meanBand.level)}">${esc(x.meanBand.label)}</div>` : ''}</td>
      <td>${x.st ? `${fmtN(x.st.min, x.m.dec)} – ${fmtN(x.st.max, x.m.dec)}` : '–'}</td></tr>`; }).join('')}
    </tbody></table></div>
    <p class="db-note">% ผ่าน คิดจากรายการที่ประเมินตามเกณฑ์ได้ (ไม่รวมรายการที่ยังไม่บันทึกค่า ประเมินไม่ได้ หรือไม่มีเกณฑ์) • ค่าเฉลี่ยไม่รวมรายการที่ประเมินไม่ได้</p></section>`;
  const ctl = `<span class="db-ctl seg">${Object.entries(GROUP_BY).map(([k, v]) => `<button type="button" data-gb="${k}" class="${groupBy === k ? 'on' : ''}">${v}</button>`).join('')}</span>`;
  const detail = `<section class="db-card wide"><h3 class="dt-h3">ผลการทดสอบแยกตามวิธีและ${esc(GROUP_BY[groupBy])} ${ctl}<small class="db-ctl-txt">(จัดกลุ่มตาม${esc(GROUP_BY[groupBy])})</small></h3>
    <div class="db-tests2">${TR.types.map(x => {
      const S = x.st, d = x.m.dec;
      return `<div class="db-test">
        <div class="dt-head"><b>${esc(x.t.short)}</b><span>บันทึกผลแล้ว ${x.items.length - x.c.none}/${x.items.length} จุด</span></div>
        ${lvBar(x.c, x.items.length)}
        ${S ? `<div class="dt-stats">
          <div><span>${esc(/เฉลี่ย/.test(x.m.label) ? x.m.label : x.m.label + ' เฉลี่ย')}</span><b>${fmtN(S.mean, d)}</b><i>${esc(x.m.unit)}</i>${x.meanBand ? `<em style="background:${levelColor(x.meanBand.level)}">${esc(x.meanBand.label)}</em>` : ''}</div>
          <div><span>ต่ำสุด / สูงสุด</span><b>${fmtN(S.min, d)} / ${fmtN(S.max, d)}</b></div>
          ${S.n >= 3 ? `<div><span>ส่วนเบี่ยงเบนมาตรฐาน</span><b>${fmtN(S.sd, d)}</b><i>CoV ${fmtN(S.cov, 1)}%</i></div>` : ''}
          <div><span>จำนวนค่าที่ใช้</span><b>${S.n}</b></div></div>` : '<p class="muted" style="font-size:13px;margin:4px 0">ยังไม่มีค่าที่ใช้คำนวณได้</p>'}
        <table class="db-tbl dt-grp"><thead><tr><th>${esc(GROUP_BY[groupBy])}</th><th>จุด</th><th>ผ่าน</th><th>เฝ้า<br>ระวัง</th><th>ไม่<br>ผ่าน</th><th>เฉลี่ย</th><th>ต่ำสุด–สูงสุด</th></tr></thead><tbody>
          ${x.groupRows.map(g => `<tr><td>${esc(g.group)}</td><td>${g.n}</td>${lvCells(g.c)}<td><b>${g.st ? fmtN(g.st.mean, d) : '–'}</b></td><td>${g.st ? (g.st.n > 1 ? `${fmtN(g.st.min, d)}–${fmtN(g.st.max, d)}` : fmtN(g.st.min, d)) : '–'}</td></tr>`).join('')}
        </tbody></table>
        ${x.watch.length ? `<div class="dt-watch"><b>จุดที่ไม่ผ่าน / ต้องเฝ้าระวัง (${x.watch.length})</b>
          <div>${x.watch.slice(0, 40).map(w => `<a href="#" data-goto="${w.s.id}" data-mode="test" data-fl="${w.s._found?.id || w.s.floorId}" title="${esc(w.grade)}${w.s.place ? ' • ' + esc(w.s.place) : ''}" style="--c:${levelColor(w.level)}">${esc(w.code)}${w.val != null ? ` <small>${fmtN(w.val, d)}</small>` : ''}</a>`).join('')}${x.watch.length > 40 ? ` <span class="muted">และอีก ${x.watch.length - 40}</span>` : ''}</div></div>` : (x.c.ok ? '<div class="dt-allok">✓ ทุกจุดที่ประเมินได้ผ่านเกณฑ์</div>' : '')}
        ${x.m.fallback ? `<p class="db-note">สรุปจาก “${esc(x.m.label)}” แทน “${esc(x.m.fallback)}” เนื่องจากจุดส่วนใหญ่ยังกรอกข้อมูลไม่ครบพอจะคำนวณ ${esc(x.m.fallback)} จึงยังประเมินผ่าน/ไม่ผ่านไม่ได้</p>` : ''}${x.t.criteriaNote ? `<p class="db-note">เกณฑ์: ${esc(x.t.criteriaNote)}</p>` : ''}
      </div>`; }).join('')}</div></section>`;
  return summary + detail;
}

function gapList(title, items) {
  const naturalItems = [...items].sort((a, b) => naturalCmp(a.text, b.text));
  return `<div class="db-gap"><b>${esc(title)} <span class="${items.length ? 'n bad' : 'n ok'}">${items.length}</span></b>
    ${items.length ? `<div class="db-gap-list">${naturalItems.slice(0, 60).map(i => `<a href="#" data-goto="${i.id}" data-mode="${i.mode}" data-fl="${i.floor}" title="${esc(i.sub)}">${esc(i.text)}</a>`).join('')}${items.length > 60 ? ` <span class="muted">และอีก ${items.length - 60}</span>` : ''}</div>` : '<div class="muted" style="font-size:13px">ครบแล้ว ✓</div>'}</div>`;
}

// Export the dashboard as a PNG (rendered at ~3x for projectors / slides). Team-only parts are left out.
export async function exportDashboardPng(project) {
  const src = $('#dashRoot');
  if (!src) return;
  await loadScript('vendor/html2canvas.min.js');
  try { await document.fonts.ready; } catch { /* */ }
  const holder = h('<div style="position:fixed;left:-10000px;top:0;width:1600px;background:#f4f6f8"></div>');
  const clone = src.cloneNode(true);
  clone.classList.add('dash-export');
  $$('.team-only, .db-ctl', clone).forEach(x => x.remove());
  $$('.db-ctl-txt', clone).forEach(x => { x.style.display = 'inline'; });
  holder.appendChild(clone);
  document.body.appendChild(holder);
  const busy = h('<div class="toast" style="position:fixed;bottom:80px;left:50%;transform:translateX(-50%);z-index:2100">กำลังสร้างภาพ…</div>');
  document.body.appendChild(busy);
  try {
    const c = await html2canvas(clone, { scale: 2.4, backgroundColor: '#f4f6f8', logging: false, windowWidth: 1600 });
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    download(blob, `${safeName(`${project.code ? project.code + ' ' : ''}${project.name}`)} - ภาพรวมโครงการ.png`);
    toast(`ส่งออกภาพ Dashboard แล้ว (${c.width}×${c.height} px)`, 'ok', 3500);
  } catch (e) { console.error(e); toast('สร้างภาพไม่สำเร็จ: ' + e.message, 'error'); }
  finally { holder.remove(); busy.remove(); }
}
