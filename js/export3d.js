// Exports for the 3D app: Excel / CSV tables and the data pack (.zip) used to write reports; re-import of a pack.
import { db, uid } from './db.js';
import { $, $$, esc, h, modal, toast, download, loadScript, naturalCmp, safeName, thaiDateLong } from './utils.js';
import { loadBundle } from './project.js';
import { TYPE_LABELS, fieldByRole, severityInfo, fieldText, defectTitle, groupKey, parseQty, repairQty, REPAIR_RULE } from './templates.js';
import { buildTestModel, addTestSheets } from './test-export.js';
import { coordOf, measureOf } from './workspace.js';
import { centroid3 } from './viewer3d.js';

const PACK_FORMAT = 'inspect-recorder-3d-pack';
const SHAPE_TH = { point: 'จุด', area: 'พื้นที่', line: 'เส้น' };

export const CATS = [
  { id: 'struct', label: 'งานโครงสร้าง' },
  { id: 'mep', label: 'งานระบบ' },
  { id: 'arch', label: 'งานสถาปัตยกรรม' },
];
export function catOf(project, d) {
  if ((d.type || 'structural') === 'structural') return 'struct';
  const tpl = project.templates[d.type] || project.templates.general;
  const f = fieldByRole(tpl, 'element');
  const v = String((f && d.data?.[f.key]) || '');
  if (/โครงสร้าง/.test(v)) return 'struct';
  if (/ระบบ|ไฟฟ้า|สุขาภิบาล|ประปา|ปรับอากาศ|ระบายอากาศ|อัคคีภัย|ลิฟต์|ลิฟท์|MEP/i.test(v)) return 'mep';
  return 'arch';
}

export const EXPORT_FORMATS = [
  { id: 'excel', label: 'Excel (.xlsx)', desc: 'รายการความเสียหายทุกจุด + สรุปตามหัวข้อ (+ ผลทดสอบ)', icon: 'X', color: '#217346' },
  { id: 'csv', label: 'CSV', desc: 'รายการความเสียหาย 1 แถวต่อ 1 จุด', icon: 'CSV', color: '#475569' },
  { id: 'pack', label: 'แพ็กข้อมูล (.zip)', desc: 'สำหรับเขียนรายงาน / สำรอง — ข้อมูล รูป ภาพมุมมองแต่ละจุด และไฟล์โมเดล', icon: 'ZIP', color: '#b45309' },
];

const fileBase = (p) => safeName(`${p.code ? p.code + ' ' : ''}${p.name}`);

// ---------------------------------------------------------------- rows
export async function buildRows(projectId, floorIds = null) {
  const { project, floors, defects } = await loadBundle(projectId);
  const fl = floorIds ? floors.filter(f => floorIds.includes(f.id)) : floors;
  const fo = new Map(fl.map((f, i) => [f.id, i]));
  const items = defects.filter(d => fo.has(d.floorId)).sort((a, b) => naturalCmp(a.no, b.no) || fo.get(a.floorId) - fo.get(b.floorId));
  // one column per form field (both forms), in form order
  const cols = [];
  for (const t of ['structural', 'general']) for (const f of project.templates[t]?.fields || []) {
    if (f.hidden || f.role === 'size') continue;
    if (!cols.find(c => c.label === f.label)) cols.push({ label: f.label });
  }
  const rows = items.map(d => {
    const tpl = project.templates[d.type] || project.templates.structural;
    const floor = fl[fo.get(d.floorId)];
    const sevF = fieldByRole(tpl, 'severity'), sizeF = fieldByRole(tpl, 'size');
    const fields = {};
    tpl.fields.forEach(f => { if (!f.hidden && f.role !== 'size') fields[f.label] = fieldText(f, d.data?.[f.key]); });
    const q = sizeF ? parseQty(d.data?.[sizeF.key]) : { v: null };
    const ms = measureOf(floor, d);
    const c = coordOf(floor, d.shape === 'point' ? d.pts[0] : centroid3(d.pts));
    return {
      d, floor, cat: catOf(project, d),
      title: defectTitle(project, d), key: groupKey(project, d),
      sev: sevF ? severityInfo(tpl, d.data?.[sevF.key]) : null,
      cells: {
        'ลำดับที่': d.no, 'โมเดล': floor?.name || '', 'ประเภทการตรวจสอบ': TYPE_LABELS[d.type] || '', 'รูปแบบ': SHAPE_TH[d.shape] || '',
        ...Object.fromEntries(cols.map(cl => [cl.label, fields[cl.label] ?? ''])),
        'ชิ้นส่วนในโมเดล': d.member ? [d.member.label || d.member.id, d.member.mark !== d.member.label ? d.member.mark : '', d.member.prof].filter(Boolean).join(' • ') : '',
        'ขนาดความเสียหาย': q.v ?? '', 'หน่วย': q.v != null ? (q.u || 'ตร.ม.') : '', 'ปริมาณคิดงานซ่อม': q.v != null ? repairQty(q.v) : '',
        'วัดจากโมเดล': ms ? +ms.v.toFixed(3) : '', 'หน่วยที่วัด': ms ? ms.u : '',
        'E (ม.)': +c.e.toFixed(3), 'N (ม.)': +c.n.toFixed(3), 'EL (ม.)': +c.z.toFixed(3),
        'จำนวนรูป': (d.photoIds || []).length, 'ผู้บันทึก': d.createdBy || '', 'วันที่บันทึก': d.createdAt ? new Date(d.createdAt).toLocaleDateString('th-TH') : '',
      },
    };
  });
  const head = ['ลำดับที่', 'โมเดล', 'ประเภทการตรวจสอบ', 'รูปแบบ', ...cols.map(c => c.label), 'ชิ้นส่วนในโมเดล', 'ขนาดความเสียหาย', 'หน่วย', 'ปริมาณคิดงานซ่อม', 'วัดจากโมเดล', 'หน่วยที่วัด', 'E (ม.)', 'N (ม.)', 'EL (ม.)', 'จำนวนรูป', 'ผู้บันทึก', 'วันที่บันทึก'];
  // groups (same element + title)
  const gm = new Map();
  rows.forEach(r => { if (!gm.has(r.key)) gm.set(r.key, { title: r.title, element: r.cells[fieldByRole(r.d.type === 'general' ? project.templates.general : project.templates.structural, 'element')?.label] || '', items: [] }); gm.get(r.key).items.push(r); });
  const groups = [...gm.values()].map((g, i) => {
    const qs = g.items.map(r => r.cells['ปริมาณคิดงานซ่อม']).filter(v => v !== '');
    const units = [...new Set(g.items.map(r => r.cells['หน่วย']).filter(Boolean))];
    const worst = g.items.map(r => r.sev).filter(Boolean).sort((a, b) => (b.rank ?? 0) - (a.rank ?? 0))[0];
    return { index: i + 1, title: g.title, element: g.element, count: g.items.length, points: g.items.map(r => r.d.no), worst: worst?.label || '', repairTotal: qs.length ? +qs.reduce((a, b) => a + b, 0).toFixed(2) : '', unit: units.join('/') };
  });
  return { project, floors: fl, rows, head, groups };
}

const csvCell = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

async function exportCsv(projectId, opts) {
  const m = await buildRows(projectId, opts.floorIds);
  const lines = [m.head.map(csvCell).join(',')].concat(m.rows.map(r => m.head.map(k => csvCell(r.cells[k])).join(',')));
  download(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${fileBase(m.project)} - รายการความเสียหาย.csv`);
}

async function exportXlsx(projectId, opts) {
  await loadScript('vendor/xlsx.full.min.js');
  const m = await buildRows(projectId, opts.floorIds);
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([m.head, ...m.rows.map(r => m.head.map(k => r.cells[k]))]);
  ws['!cols'] = m.head.map(k => ({ wch: Math.min(40, Math.max(8, k.length + 2, ...m.rows.slice(0, 200).map(r => String(r.cells[k] ?? '').length))) }));
  ws['!freeze'] = { xSplit: 1, ySplit: 1 };
  XLSX.utils.book_append_sheet(wb, ws, 'รายการความเสียหาย');
  const gh = ['ลำดับ', 'โครงสร้าง/หมวด', 'หัวข้อ', 'ระดับสูงสุด', 'จำนวนจุด', 'จุดที่', 'ปริมาณคิดงานซ่อมรวม', 'หน่วย'];
  const gs = XLSX.utils.aoa_to_sheet([gh, ...m.groups.map(g => [g.index, g.element, g.title, g.worst, g.count, g.points.join(', '), g.repairTotal, g.unit]), [], [REPAIR_RULE]]);
  gs['!cols'] = [{ wch: 6 }, { wch: 18 }, { wch: 36 }, { wch: 12 }, { wch: 9 }, { wch: 30 }, { wch: 14 }, { wch: 8 }];
  XLSX.utils.book_append_sheet(wb, gs, 'สรุปตามหัวข้อ');
  if (opts.tests) {
    try {
      const tm = await buildTestModel(projectId, opts.floorIds);
      if (tm.stations.length) addTestSheets(wb, tm, { includeEmpty: true, criteria: true }, 'ทดสอบ-');
    } catch (e) { console.warn(e); }
  }
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  download(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${fileBase(m.project)} - รายการความเสียหาย.xlsx`);
}

// ---------------------------------------------------------------- data pack
async function exportPack(projectId, opts, snap, prog) {
  await loadScript('vendor/jszip.min.js');
  const m = await buildRows(projectId);
  const { project: p, floors } = m;
  const all = await db.byProject('defects', projectId);
  const stations = all.filter(d => d.layer === 'test');
  const zip = new JSZip();
  const ext = (b) => (b?.type === 'image/png' ? 'png' : 'jpg');
  const safeNo = (no) => String(no).replace(/[^\w฀-๿-]+/g, '_');
  const blobsMap = {};
  const addBlob = async (id, path) => { const b = await db.getBlob(id); if (b) { zip.file(path, b); blobsMap[id] = path; } };
  if (p.coverBlobId) await addBlob(p.coverBlobId, `cover.${ext(await db.getBlob(p.coverBlobId))}`);
  if (opts.models) for (const f of floors) {
    prog(`ไฟล์โมเดล ${f.name}`, 0.05);
    for (let i = 0; i < (f.blobIds || []).length; i++) await addBlob(f.blobIds[i], `models/${safeName(f.name)}/part${String(i + 1).padStart(2, '0')}.bin`);
  }
  const photoPath = {};
  if (opts.photos) {
    for (const r of m.rows) for (let j = 0; j < (r.d.photoIds || []).length; j++) { const id = r.d.photoIds[j]; const path = `photos/P${safeNo(r.d.no)}_${j + 1}.jpg`; await addBlob(id, path); photoPath[id] = path; }
    for (const st of stations) for (let j = 0; j < (st.photoIds || []).length; j++) { const id = st.photoIds[j]; const path = `photos/T_${safeNo(st.code)}_${j + 1}.jpg`; await addBlob(id, path); photoPath[id] = path; }
  }
  const views = {};
  if (opts.views && snap) {
    const ov = await snap(null, { w: 2000, h: 1250, all: true });
    if (ov) zip.file('views/overview.png', await new Promise(res => ov.toBlob(res, 'image/png')));
    for (let i = 0; i < m.rows.length; i++) {
      const r = m.rows[i];
      prog(`ภาพมุมมองจุดที่ ${r.d.no}`, 0.1 + 0.8 * i / m.rows.length);
      const c = await snap(r.d, { w: 1400, h: 900 });
      if (!c) continue;
      const path = `views/P${safeNo(r.d.no)}.jpg`;
      zip.file(path, await new Promise(res => c.toBlob(res, 'image/jpeg', 0.88)));
      views[r.d.id] = path;
    }
  }
  zip.file('project.json', JSON.stringify({ format: PACK_FORMAT, version: 1, exportedAt: new Date().toISOString(), project: p, floors, defects: all, blobs: blobsMap, modelsIncluded: !!opts.models }, null, 2));
  const report = {
    project: { name: p.name, code: p.code, client: p.client, location: p.location, inspector: p.inspector, inspectDate: p.inspectDate, numbering: p.numbering === 'auto' ? 'อัตโนมัติ' : 'กำหนดเอง' },
    totals: { points: m.rows.length, models: floors.length, headings: m.groups.length, testPoints: stations.length },
    models: floors.map((f, i) => ({ order: i + 1, name: f.name, file: f.fileName, format: f.format, count: m.rows.filter(r => r.d.floorId === f.id).length })),
    coordinates: 'E/N/EL เป็นพิกัดในระบบของไฟล์โมเดลแต่ละไฟล์ (เมตร)',
    repairQuantityRule: REPAIR_RULE,
    groups: m.groups,
    defects: m.rows.map(r => ({ ...r.cells, ชิ้นส่วนรหัส: r.d.member?.id || '', รูป: (r.d.photoIds || []).map(id => photoPath[id]).filter(Boolean), ภาพมุมมอง: views[r.d.id] || '' })),
  };
  if (stations.length) {
    const { testsReport } = await import('./test-export.js');
    report.tests = testsReport(p, floors, stations);
  }
  zip.file('report.json', JSON.stringify(report, null, 2));
  zip.file('README.md', `# แพ็กข้อมูลความเสียหายบนโมเดล 3 มิติ: ${p.name}

ส่งออกจาก Inspect Recorder 3D เมื่อ ${new Date().toLocaleString('th-TH')}

- รหัสงาน: ${p.code || '-'} • ผู้ว่าจ้าง: ${p.client || '-'} • สถานที่ตั้ง: ${p.location || '-'}
- ผู้ตรวจสอบ: ${p.inspector || '-'} • วันที่ตรวจสอบ: ${thaiDateLong(p.inspectDate) || '-'}
- ความเสียหาย ${m.rows.length} ตำแหน่ง บน ${floors.length} โมเดล จำแนกได้ ${m.groups.length} หัวข้อ • จุดทดสอบ ${stations.length} จุด

| ไฟล์ / โฟลเดอร์ | เนื้อหา |
|---|---|
| \`report.json\` | ข้อมูลสำหรับเขียนรายงาน: \`groups\` = หัวข้อความเสียหาย, \`defects\` = รายละเอียดรายจุด (ชื่อช่องตามแบบฟอร์ม), \`tests\` = ผลทดสอบ |
| \`views/\` | ภาพมุมมองโมเดลของแต่ละจุด (\`P<เลขจุด>.jpg\`) และภาพรวม (\`overview.png\`) |
| \`photos/\` | รูปถ่ายประกอบ \`P<เลขจุด>_<ลำดับ>\` และ \`T_<รหัสจุดทดสอบ>_<ลำดับ>\` |
| \`models/\` | ไฟล์โมเดล (บีบอัด gzip แบ่งเป็นส่วน) สำหรับนำเข้ากลับ |
| \`project.json\` | ข้อมูลดิบสำหรับนำเข้ากลับเข้า Inspect Recorder 3D (หน้าแรก → “นำเข้าโครงการ”) |

${REPAIR_RULE}
`);
  prog('กำลังบีบอัด', 0.95);
  const blob = await zip.generateAsync({ type: 'blob' });
  download(blob, `${fileBase(p)} - แพ็กข้อมูล 3D.zip`);
}

export async function exportDialog(projectId, fmt = 'excel', snap = null) {
  const { project, floors } = await loadBundle(projectId);
  const body = h(`<div>
    <div class="sec-title" style="margin-top:0">1. เลือกรูปแบบไฟล์</div>
    <div class="exp-formats">${EXPORT_FORMATS.map(f => `<label><input type="radio" name="fmt" value="${f.id}" ${f.id === fmt ? 'checked' : ''}><span class="fi" style="background:${f.color}">${f.icon}</span><b>${esc(f.label)}</b><span>${esc(f.desc)}</span></label>`).join('')}</div>
    <div data-t="excel csv"><div class="sec-title">2. โมเดล</div><div class="floor-picks">${floors.map(f => `<label class="chip on"><input type="checkbox" name="fl" value="${f.id}" checked>${esc(f.name)}</label>`).join('')}</div></div>
    <div data-t="excel"><label class="ck"><input type="checkbox" name="tests" checked><span>รวมผลทดสอบเป็นชีตแยก (ถ้ามี)</span></label></div>
    <div data-t="pack" class="exp-opts">
      <label class="ck"><input type="checkbox" name="views" ${snap ? 'checked' : 'disabled'}><span>ภาพมุมมองโมเดลของแต่ละจุด${snap ? '' : ' (ต้องเปิดโครงการก่อน)'}</span></label>
      <label class="ck"><input type="checkbox" name="photos" checked><span>รูปถ่ายประกอบ</span></label>
      <label class="ck"><input type="checkbox" name="models" checked><span>ไฟล์โมเดล (ใช้สำรอง / นำเข้ากลับ — ไฟล์ใหญ่ขึ้น)</span></label>
    </div>
    <p class="hint" style="margin-top:10px">การส่งออก Word / PDF พร้อมภาพประกอบรายจุด จะเพิ่มในระยะถัดไป — ระหว่างนี้ใช้แพ็กข้อมูลให้ Claude เขียนรายงานต่อได้</p>
    <div id="expProg" style="display:none"><p class="muted" id="expMsg" style="margin:10px 0 0"></p><div class="progress"><div id="expBar"></div></div></div>
  </div>`);
  $$('.floor-picks .chip', body).forEach(c => $('input', c).onchange = (e) => c.classList.toggle('on', e.target.checked));
  const upd = () => { const f = $('[name=fmt]:checked', body).value; $$('[data-t]', body).forEach(x => { x.style.display = x.dataset.t.split(' ').includes(f) ? '' : 'none'; }); };
  $$('[name=fmt]', body).forEach(r => r.onchange = upd); upd();
  modal({
    title: `ส่งออก — ${project.name}`, body, wide: true,
    actions: [{ label: 'ยกเลิก', value: null }, { label: 'ส่งออก', kind: 'primary', onClick: async (b) => {
      const f = $('[name=fmt]:checked', b).value;
      const opts = { floorIds: $$('[name=fl]:checked', b).map(x => x.value), tests: $('[name=tests]', b).checked, views: $('[name=views]', b).checked, photos: $('[name=photos]', b).checked, models: $('[name=models]', b).checked };
      if (f !== 'pack' && !opts.floorIds.length) { toast('เลือกโมเดลอย่างน้อย 1 โมเดล', 'error'); return false; }
      $('#expProg', b).style.display = '';
      const prog = (msg, k) => { $('#expMsg', b).textContent = msg; if (k != null) $('#expBar', b).style.width = Math.round(k * 100) + '%'; };
      try {
        if (f === 'csv') await exportCsv(projectId, opts);
        else if (f === 'excel') await exportXlsx(projectId, opts);
        else await exportPack(projectId, opts, snap, prog);
        toast('ส่งออกแล้ว', 'ok');
        return true;
      } catch (e) { console.error(e); toast('ส่งออกไม่สำเร็จ: ' + e.message, 'error', 6000); $('#expProg', b).style.display = 'none'; return false; }
    } }],
  });
}

export async function importPack(file) {
  await loadScript('vendor/jszip.min.js');
  const zip = await JSZip.loadAsync(file);
  const pj = zip.file('project.json');
  if (!pj) throw new Error('ไม่พบ project.json ในไฟล์ zip');
  const data = JSON.parse(await pj.async('string'));
  if (data.format !== PACK_FORMAT) throw new Error('ไฟล์นี้ไม่ใช่แพ็กข้อมูลของ Inspect Recorder 3D');
  if (!data.modelsIncluded && data.floors.length) throw new Error('แพ็กนี้ส่งออกโดยไม่รวมไฟล์โมเดล จึงนำเข้ากลับไม่ได้');
  const newBlob = {};
  const blobFor = async (oldId, mime = 'application/octet-stream') => {
    if (!oldId) return null;
    if (newBlob[oldId]) return newBlob[oldId];
    const path = data.blobs[oldId];
    const zf = path && zip.file(path);
    if (!zf) return null;
    newBlob[oldId] = await db.putBlob(new Blob([await zf.async('arraybuffer')], { type: /\.png$/.test(path) ? 'image/png' : /\.jpg$/.test(path) ? 'image/jpeg' : mime }));
    return newBlob[oldId];
  };
  const existing = await db.get('projects', data.project.id);
  const p = { ...data.project, id: uid(), coverBlobId: await blobFor(data.project.coverBlobId), updatedAt: Date.now() };
  if (existing) p.name = p.name + ' (นำเข้า)';
  const fm = {};
  for (const f of data.floors) {
    const ids = []; for (const id of f.blobIds || []) { const n = await blobFor(id); if (!n) throw new Error(`ไฟล์โมเดล “${f.name}” ไม่ครบ`); ids.push(n); }
    const nf = { ...f, id: uid(), projectId: p.id, blobIds: ids };
    fm[f.id] = nf.id; await db.put('floors', nf);
  }
  p.floorOrder = (data.project.floorOrder || data.floors.map(f => f.id)).map(id => fm[id]).filter(Boolean);
  for (const d of data.defects) {
    if (!fm[d.floorId]) continue;
    const photoIds = []; for (const ph of d.photoIds || []) { const n = await blobFor(ph, 'image/jpeg'); if (n) photoIds.push(n); }
    await db.put('defects', { ...d, id: uid(), projectId: p.id, floorId: fm[d.floorId], photoIds });
  }
  await db.put('projects', p);
  return p;
}
