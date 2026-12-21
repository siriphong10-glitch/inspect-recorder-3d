// Crack lines from the Total Station crack system (ระบบบันทึกพิกัดรอยร้าว) placed on a 3D model.
// The camera readings stay in the camera system (edited there); this module reads a copy of that
// project (live or from its backup .json), computes every point per surface, places each surface on a
// model from 2 known points, and turns the crack lines into damage items.
import * as THREE from 'three';

const R = Math.PI / 180;
const dms = (a) => (Array.isArray(a) ? (+a[0] || 0) + (+a[1] || 0) / 60 + (+a[2] || 0) / 3600 : +a);
const filled = (o) => o && o.sd !== '' && o.sd != null && isFinite(+o.sd) && Array.isArray(o.ha) && o.ha[0] !== '' && Array.isArray(o.v) && o.v[0] !== '';

// ---------------------------------------------------------------- data from the camera system
// docs: { 'projects/P…': {...}, 'projects/P…/surfaces/S…': {...}, 'projects/P…/setups/T…': {...} }
export function readBackup(j) {
  if (j?.format === 'tscm-backup' && j.docs) return { pid: j.project || Object.keys(j.docs).find(p => /^projects\/[^/]+$/.test(p))?.split('/')[1], docs: j.docs };
  throw new Error('ไฟล์นี้ไม่ใช่ไฟล์สำรองของระบบบันทึกพิกัดรอยร้าว (tscm-backup)');
}
export function splitDocs(docs, pid) {
  const root = `projects/${pid}`;
  const project = docs[root] || {};
  const surfaces = [], setups = [];
  for (const [p, d] of Object.entries(docs)) {
    if (!d || d.deleted) continue;
    if (p.startsWith(root + '/surfaces/')) surfaces.push(d);
    else if (p.startsWith(root + '/setups/')) setups.push(d);
  }
  surfaces.sort((a, b) => String(a.name).localeCompare(String(b.name), 'th', { numeric: true }));
  return { project, surfaces, setups };
}
// keep only what this app needs (smaller project record)
export function slimDocs(docs, pid) {
  const out = {}, root = `projects/${pid}`;
  for (const [p, d] of Object.entries(docs)) if (p === root || p.startsWith(root + '/surfaces/') || p.startsWith(root + '/setups/')) out[p] = d;
  return out;
}

// ---------------------------------------------------------------- instrument → xyz (z up)
function xyz(o, set, tg) {
  if (!filled(o)) return null;
  let ha = dms(o.ha), v = dms(o.v);
  if (set.haDir === 'HL') ha = 360 - ha;
  let Z = set.vMode === 'zenith' || !set.vMode ? v : 90 - v;
  if (Z > 180) { Z = 360 - Z; ha += 180; }
  const mode = o.tm || tg?.mode || 'np';
  let sd = +o.sd; if (mode !== 'np') sd += (+(tg?.pc) || 0) / 1000;
  const hd = sd * Math.sin(Z * R);
  let z = sd * Math.cos(Z * R);
  const ph = +(o.ph !== undefined && o.ph !== '' ? o.ph : tg?.ph) || 0;
  if (mode === 'pf') z -= ph; else if (mode === 'pc') z += ph;
  return [hd * Math.sin(ha * R), hd * Math.cos(ha * R), z];
}
// total-least-squares plane: { c, n, rms }
function plane(pts) {
  const c = [0, 1, 2].map(i => pts.reduce((s, p) => s + p[i], 0) / pts.length);
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of pts) { const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i][j] += d[i] * d[j]; }
  // smallest eigenvector by inverse power iteration on (m + eps I)
  const A = new THREE.Matrix3().set(m[0][0] + 1e-9, m[0][1], m[0][2], m[1][0], m[1][1] + 1e-9, m[1][2], m[2][0], m[2][1], m[2][2] + 1e-9);
  const inv = A.clone().invert();
  let v = new THREE.Vector3(0.3, 0.5, 0.8).normalize();
  for (let k = 0; k < 60; k++) v = v.applyMatrix3(inv).normalize();
  const n = [v.x, v.y, v.z];
  const rms = Math.sqrt(pts.reduce((s, p) => s + ((p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1] + (p[2] - c[2]) * n[2]) ** 2, 0) / pts.length);
  return { c, n, rms };
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const rotZ = (p, t) => [p[0] * Math.cos(t) - p[1] * Math.sin(t), p[0] * Math.sin(t) + p[1] * Math.cos(t), p[2]];

// solve one surface: all setups brought into the frame of the first one
export function solveSurface(surf, setupsAll, set) {
  const lab = Object.fromEntries((surf.refs || []).map(r => [r.id, r.label]));
  const sets = setupsAll.filter(t => t.sid === surf.id).sort((a, b) => (a.id === surf.defSetup ? -1 : b.id === surf.defSetup ? 1 : (a.created || 0) - (b.created || 0)));
  if (!sets.length) return { err: 'ยังไม่มีชุดตั้งกล้อง' };
  const known = {}; // refId -> xyz in base frame
  const pts = [], notes = [];
  let base = null;
  for (const t of sets) {
    const loc = {};
    for (const [id, o] of Object.entries(t.refObs || {})) { if (o && o.use === false) continue; const p = xyz(o, set, t.tgt); if (p) loc[id] = p; }
    const own = (t.pts || []).map(o => ({ o, p: xyz(o, set, t.tgt) })).filter(x => x.p);
    let tf;
    if (!base) {
      const rp = Object.values(loc);
      if (rp.length < 3) { notes.push(`${t.name || 'ชุด'}: จุดอ้างอิงที่มีค่าไม่ถึง 3 จุด`); if (rp.length < 2) continue; }
      base = { plane: rp.length >= 3 ? plane(rp) : null, setup: t.id };
      tf = (p) => p;
    } else {
      const shared = Object.keys(loc).filter(id => known[id]);
      if (shared.length < 2) { notes.push(`${t.name || 'ชุด'}: จุดเชื่อมกับชุดก่อนหน้าไม่ถึง 2 จุด — ข้ามชุดนี้`); continue; }
      const A = shared.map(id => loc[id]), B = shared.map(id => known[id]);
      const ca = [0, 1, 2].map(i => A.reduce((s, p) => s + p[i], 0) / A.length), cb = [0, 1, 2].map(i => B.reduce((s, p) => s + p[i], 0) / B.length);
      let sxx = 0, sxy = 0, spread = 0;
      A.forEach((p, i) => { const a = sub(p, ca), b = sub(B[i], cb); sxx += a[0] * b[0] + a[1] * b[1]; sxy += a[0] * b[1] - a[1] * b[0]; spread = Math.max(spread, Math.hypot(a[0], a[1])); });
      let th;
      if (spread >= 0.15) th = Math.atan2(sxy, sxx);
      else { // vertical pair of link points: align the wall planes seen from both stations
        const pl = plane([...Object.values(loc), ...own.map(x => x.p)]);
        const nb = base.plane?.n; if (!nb) { notes.push(`${t.name}: หาแนวผนังไม่ได้`); continue; }
        const orient = (n, c) => (n[0] * c[0] + n[1] * c[1] + n[2] * c[2] > 0 ? n.map(v => -v) : n);
        const na = orient(pl.n, pl.c), nbo = orient(nb, base.plane.c);
        th = Math.atan2(nbo[1], nbo[0]) - Math.atan2(na[1], na[0]);
      }
      const ra = rotZ(ca, th), tr = sub(cb, ra);
      tf = (p) => { const q = rotZ(p, th); return [q[0] + tr[0], q[1] + tr[1], q[2] + tr[2]]; };
      const res = Math.max(...shared.map(id => Math.hypot(...sub(tf(loc[id]), known[id]))));
      if (res > 0.01) notes.push(`${t.name}: จุดเชื่อมคลาดกัน ${(res * 1000).toFixed(0)} มม.`);
    }
    for (const [id, p] of Object.entries(loc)) if (!known[id]) known[id] = tf(p);
    for (const x of own) pts.push({ line: x.o.line, seq: x.o.seq, note: x.o.note || '', w: x.o.w, p: tf(x.p) });
  }
  if (!base) return { err: 'ค่าจุดอ้างอิงยังไม่ครบ', notes };
  const pl = base.plane || plane(Object.values(known).concat(pts.map(x => x.p)));
  // wall normal toward the (first) instrument
  const n = (pl.n[0] * pl.c[0] + pl.n[1] * pl.c[1] + pl.n[2] * pl.c[2] > 0) ? pl.n.map(v => -v) : pl.n;
  const lines = {};
  for (const x of pts) (lines[x.line] ||= { type: surf.lines?.[x.line]?.type || 'crack', note: surf.lines?.[x.line]?.note || '', pts: [] }).pts.push(x);
  Object.values(lines).forEach(L => L.pts.sort((a, b) => parseFloat(a.seq) - parseFloat(b.seq)));
  const refs = Object.fromEntries(Object.entries(known).map(([id, p]) => [id, { label: lab[id] || id, p }]));
  return { refs, lines, n, rms: base.plane ? base.plane.rms : null, notes, nSetups: sets.length };
}

// polylines of one line: integer sequence = main chain, decimal (e.g. 11.5) = a short branch from point 11
export function polylines(L) {
  const main = L.pts.filter(x => Number.isInteger(parseFloat(x.seq)));
  const out = []; if (main.length >= 2) out.push(main.map(x => x.p));
  for (const x of L.pts) {
    const s = parseFloat(x.seq); if (Number.isInteger(s) || !isFinite(s)) continue;
    const from = [...main].reverse().find(m => parseFloat(m.seq) <= s) || main[0];
    if (from) out.push([from.p, x.p]);
  }
  if (!out.length && L.pts.length >= 2) out.push(L.pts.map(x => x.p));
  return out;
}

// ---------------------------------------------------------------- anchors and placement
// instrument frame (z up) → y-up frame like the model (x, z, -y)
export const yUp = (p) => [p[0], p[2], -p[1]];
export function anchorsOf(sol) {
  const a = [];
  for (const [id, r] of Object.entries(sol.refs || {})) a.push({ key: 'r:' + id, label: `จุดอ้างอิง ${r.label}`, p: r.p });
  for (const [name, L] of Object.entries(sol.lines || {})) for (const x of L.pts) a.push({ key: `p:${name}:${x.seq}`, label: `${L.type === 'outline' ? 'มุม/ขอบ' : 'รอยร้าว'} ${name} จุด ${x.seq}${x.note && L.type === 'outline' ? ' · ' + x.note : ''}`, p: x.p, outline: L.type === 'outline' });
  return a;
}
const ang = (x, z) => Math.atan2(-z, x);
// pairs: [{ p (instrument xyz), q (model xyz) }] ×2, normal: model normal of the wall face (fallback for a vertical pair)
export function solvePlace(pairs, solN, normalQ) {
  if (pairs.length === 1) { // one known point + the direction the surveyed face looks
    if (!normalQ) return { err: 'มีจุดเดียว — ต้องเลือกทิศที่ผิวหันไป หรือคลิกบนผิวตรงจุดนั้น' };
    const P0 = yUp(pairs[0].p), nP = yUp(solN), th = ang(normalQ[0], normalQ[2]) - ang(nP[0], nP[2]);
    const v = new THREE.Vector3(...P0).applyAxisAngle(new THREE.Vector3(0, 1, 0), th);
    return { th, t: [pairs[0].q[0] - v.x, pairs[0].q[1] - v.y, pairs[0].q[2] - v.z], how: 'จุดเดียว + แนวผนัง', dl: 0 };
  }
  const P = pairs.map(x => yUp(x.p)), Q = pairs.map(x => x.q);
  const vP = sub(P[1], P[0]), vQ = sub(Q[1], Q[0]);
  const hP = Math.hypot(vP[0], vP[2]), hQ = Math.hypot(vQ[0], vQ[2]);
  let th, how;
  if (hP >= 0.2 && hQ >= 0.2) { th = ang(vQ[0], vQ[2]) - ang(vP[0], vP[2]); how = 'จุด 2 จุด'; }
  else {
    if (!normalQ) return { err: 'จุด 2 จุดอยู่แนวดิ่งเดียวกัน — ต้องคลิกบนผิวผนังเพื่อใช้แนวผนังช่วยหาทิศ' };
    const nP = yUp(solN); th = ang(normalQ[0], normalQ[2]) - ang(nP[0], nP[2]); how = 'จุดแนวดิ่ง + แนวผนัง';
  }
  const rot = (p) => { const v = new THREE.Vector3(...p).applyAxisAngle(new THREE.Vector3(0, 1, 0), th); return [v.x, v.y, v.z]; };
  const rp = P.map(rot);
  const t = [0, 1, 2].map(i => (Q[0][i] + Q[1][i]) / 2 - (rp[0][i] + rp[1][i]) / 2);
  const dl = Math.abs(Math.hypot(...vP) - Math.hypot(...vQ));
  return { th, t, how, dl };
}
export function mapper(pl) {
  const v = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  return (p) => { const q = yUp(p); v.set(q[0], q[1], q[2]).applyAxisAngle(Y, pl.th); return [v.x + pl.t[0], v.y + pl.t[1], v.z + pl.t[2]]; };
}
export function normalOnModel(sol, pl) { const n = yUp(sol.n); const v = new THREE.Vector3(...n).applyAxisAngle(new THREE.Vector3(0, 1, 0), pl.th); return [v.x, v.y, v.z]; }

// suggested link points: ref pairs of this surface that match ref pairs of an already placed surface
// (same vertical and horizontal separation within 3 mm)
export function suggestLinks(sol, others) {
  const pairs = (s) => { const e = Object.entries(s.refs || {}); const o = []; for (let i = 0; i < e.length; i++) for (let j = i + 1; j < e.length; j++) { const [a, b] = e[i][1].p[2] >= e[j][1].p[2] ? [e[i], e[j]] : [e[j], e[i]]; const d = sub(a[1].p, b[1].p); o.push({ a, b, dz: d[2], dh: Math.hypot(d[0], d[1]) }); } return o; };
  const mine = pairs(sol), out = [];
  for (const o of others) for (const x of pairs(o.sol)) for (const m of mine) {
    const e = Math.max(Math.abs(x.dz - m.dz), Math.abs(x.dh - m.dh));
    if (e < 0.003 && Math.hypot(m.dz, m.dh) > 0.3) out.push({ err: e, sid: o.sid, name: o.name, mine: [m.a[0], m.b[0]], theirs: [x.a[0], x.b[0]], labels: [m.a[1].label, m.b[1].label, x.a[1].label, x.b[1].label] });
  }
  return out.sort((a, b) => a.err - b.err);
}

// ---------------------------------------------------------------- drawing (model frame)
export function crackObject(items) {
  // items: [{ pts:[[x,y,z]…] model frame, outline:bool, color }]
  const g = new THREE.Group(), up = new THREE.Vector3(0, 1, 0);
  for (const it of items) {
    const pw = it.pts.map(p => new THREE.Vector3(...p));
    if (it.outline) {
      const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pw), new THREE.LineDashedMaterial({ color: 0x94a3b8, dashSize: 0.08, gapSize: 0.05, depthTest: false }));
      ln.computeLineDistances(); ln.renderOrder = 4; g.add(ln); continue;
    }
    const base = new THREE.Color(it.color || '#ffe600');
    const mats = [[0.006, new THREE.MeshBasicMaterial({ color: base.clone().lerp(new THREE.Color(0xffffff), 0.4), depthWrite: false })],
      [0.016, new THREE.MeshBasicMaterial({ color: base, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })],
      [0.035, new THREE.MeshBasicMaterial({ color: base, transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending, depthWrite: false })]];
    for (let i = 1; i < pw.length; i++) {
      const A = pw[i - 1], B = pw[i], L = A.distanceTo(B); if (L < 1e-5) continue;
      for (const [r, m] of mats) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 8, 1, true), m);
        c.position.copy(A).add(B).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(up, B.clone().sub(A).normalize()); c.renderOrder = 4; g.add(c);
        const s = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), m); s.position.copy(B); s.renderOrder = 4; g.add(s);
      }
    }
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pw), new THREE.LineBasicMaterial({ color: base, depthTest: false }));
    ln.renderOrder = 5; g.add(ln);
  }
  return g;
}
export const polyLen = (pts) => pts.reduce((s, p, i) => (i ? s + Math.hypot(...sub(p, pts[i - 1])) : 0), 0);
