// Contour in the 3D app. One level-survey pin (test "levelCt") = one surveyed area:
//   value = { data (survey, topo.js), refs3 [{ id, p:[x,y,z] }], exag, sum, imgId, at }
// Two ways to show it (both kept):
//   1. a contour map image (PNG) made from the survey alone — stored as the pin's first photo, so it is in the card,
//      the data pack and the Word/PDF report without any placing;
//   2. on the model: 2–3 survey points matched to spots clicked on the model (refs3) → a coloured level surface and
//      contour lines drawn in that model's own frame (follows the model's alignment).
import * as THREE from 'three';
import { Topo, computeSurvey, fixData, fitPlan, decOf, sgn } from './topo.js';
import { ramp, CT_COLOR, drawContour, contourNote } from './contour.js';

export const CT_TEST = 'levelCt';
const clone = (x) => JSON.parse(JSON.stringify(x));
export const surveyOf = (v) => computeSurvey(fixData(clone(v.data)));

// ---------------------------------------------------------------- placing on the model
// survey (E, N) → model plane (x, z) by a similarity fit (fitPlan mirrors N, and the model's north is −z, so a
// north-up model needs no rotation); height: survey level + the mean offset seen at the reference points.
export function fit3(v, Sv = null) {
  const refs = (v?.refs3 || []).filter(r => r?.id && r.p);
  if (refs.length < 2) return null;
  Sv = Sv || surveyOf(v);
  const pairs = refs.filter(r => Sv.coords.has(r.id)).map(r => { const c = Sv.coords.get(r.id); return { id: r.id, src: [c.x, c.y], pt: [r.p[0], r.p[2]], y: r.p[1] }; });
  if (pairs.length < 2) return null;
  const F = fitPlan(pairs, 'sim');
  if (!F) return null;
  const zOf = new Map(Sv.pts.map(p => [p.id, p.z]));
  const dys = pairs.filter(p => zOf.has(p.id)).map(p => p.y - zOf.get(p.id));
  const dy = dys.length ? dys.reduce((a, b) => a + b, 0) / dys.length : pairs.reduce((a, p) => a + p.y, 0) / pairs.length - (Sv.Z.length ? Sv.Z.reduce((a, b) => a + b, 0) / Sv.Z.length : 0);
  const dyRes = dys.length > 1 ? Math.max(...dys.map(d => Math.abs(d - dy))) : null;
  return { ...F, dy, dyRes, scaleDev: Math.abs(F.pxPerM - 1) * 100 };
}

export function ctSummary(v) {
  try {
    const Sv = surveyOf(v);
    const F = fit3(v, Sv);
    return { n: Sv.Z.length, zmin: Sv.Z.length ? +Sv.zmin.toFixed(4) : null, zmax: Sv.Z.length ? +Sv.zmax.toFixed(4) : null, iv: Sv.iv,
      fitted: !!F, ready: !!(Sv.T.length && Sv.levels.length) };
  } catch { return null; }
}

// coloured surface + contour lines, in the model's own frame
export function contourObject(v) {
  if (!v?.data) return null;
  const Sv = surveyOf(v);
  if (!Sv.T.length) return null;
  const F = fit3(v, Sv);
  if (!F) return null;
  const ex = +v.exag > 0 ? +v.exag : 1;
  const zm = (Sv.zmin + Sv.zmax) / 2, span = (Sv.zmax - Sv.zmin) || 1, lift = 0.012;
  const yOf = (z) => (z - zm) * ex + zm + F.dy + lift;
  const at = (x, y) => F.f(x + Sv.ox, y + Sv.oy); // shifted survey coords → [x, z]
  const g = new THREE.Group(); g.name = 'contour';
  // surface (banded colours like the 2D map: one colour per contour interval, split at the band edges by vertex colours)
  const pos = [], col = [];
  const band = (z) => ramp((Sv.base + (Math.floor((z - Sv.base) / Sv.iv + 1e-9) + 0.5) * Sv.iv - Sv.zmin) / span);
  for (const [a, b, c] of Sv.T) for (const i of [a, b, c]) {
    const [x, z] = at(Sv.P[i].x, Sv.P[i].y); pos.push(x, yOf(Sv.Z[i]), z);
    const rgb = band(Sv.Z[i]); col.push(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  mesh.renderOrder = 2; g.add(mesh);
  // contour lines
  for (const major of [false, true]) {
    const seg = [];
    for (const lv of Sv.levels) {
      if (!!lv.major !== major) continue;
      const y = yOf(lv.L) + 0.004;
      for (const ln of lv.lines) {
        const P = ln.draw.map(([x, yy]) => at(x, yy));
        for (let i = 1; i < P.length; i++) seg.push(P[i - 1][0], y, P[i - 1][1], P[i][0], y, P[i][1]);
        if (ln.closed && P.length > 2) seg.push(P[P.length - 1][0], y, P[P.length - 1][1], P[0][0], y, P[0][1]);
      }
    }
    if (!seg.length) continue;
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
    const ls = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: major ? CT_COLOR.major : CT_COLOR.minor, transparent: true, opacity: 0.95, depthWrite: false }));
    ls.renderOrder = 3; g.add(ls);
  }
  // ±0.000 point
  const di = Sv.pts.findIndex(p => p.id === Sv.datum);
  if (di >= 0) {
    const [x, z] = at(Sv.P[di].x, Sv.P[di].y);
    const r = Math.max(0.06, Math.sqrt((Sv.P.reduce((a, p) => Math.max(a, p.x), 0) ** 2 + Sv.P.reduce((a, p) => Math.max(a, p.y), 0) ** 2)) / 60);
    const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.6, r, 24), new THREE.MeshBasicMaterial({ color: CT_COLOR.datum, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(x, yOf(Sv.Z[di]) + 0.006, z); ring.renderOrder = 4; g.add(ring);
  }
  return g;
}

// level at a model-frame point (for the hover read-out); null outside the surveyed area
export function levelAt3(v, p) {
  const Sv = surveyOf(v); const F = fit3(v, Sv);
  if (!F || !Sv.T.length) return null;
  const [E, N] = F.inv(p[0], p[2]);
  const r = Topo.sample(Sv.P, Sv.Z, Sv.T, E - Sv.ox, N - Sv.oy);
  return r ? { ...r, E, N, S: Sv } : null;
}

// ---------------------------------------------------------------- contour map image (survey coordinates, north up)
export async function contourPng(v, label = '', { w = 1600, h = 1130 } = {}) {
  if (!v?.data) return null;
  const Sv = surveyOf(v);
  if (!Sv.T.length || !Sv.levels.length) return null;
  const xs = Sv.P.map(p => p.x), ys = Sv.P.map(p => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = 70, top = 64, bottom = 96;
  const k = Math.min((w - 2 * pad) / Math.max(1e-6, x1 - x0), (h - top - bottom - pad) / Math.max(1e-6, y1 - y0));
  const toPx = (x, y) => [pad + (x - x0) * k + ((w - 2 * pad) - (x1 - x0) * k) / 2, top + pad / 2 + (y1 - y) * k];
  // two far-apart survey points give an exact similarity fit survey → image pixels for drawContour()
  const ids = Sv.pts.map(p => p.id);
  const A = Sv.pts[0], B = Sv.pts.reduce((m, p) => ((p.x - A.x) ** 2 + (p.y - A.y) ** 2 > (m.x - A.x) ** 2 + (m.y - A.y) ** 2 ? p : m), Sv.pts[0]);
  if (!ids.length || A === B) return null;
  const refs = [A, B].map(p => ({ id: p.id, pt: toPx(p.x - Sv.ox, p.y - Sv.oy) }));
  const src = { legacy: true, id: 'img:' + Math.random().toString(36).slice(2), contour: { data: v.data, refs, fit: 'sim', opacity: 0.8 }, h, name: label };
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  try { await document.fonts?.load('700 20px Sarabun'); } catch { /* */ }
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
  const pxPerMm = w / 260;
  drawContour(ctx, src, 0, 0, 1, pxPerMm, { note: false });
  // survey points
  ctx.fillStyle = '#1f2937';
  Sv.P.forEach(p => { const [x, y] = toPx(p.x, p.y); ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill(); });
  // title, note, north arrow, scale bar
  ctx.fillStyle = '#111827'; ctx.font = '700 26px Sarabun, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(`แผนที่เส้นชั้นความสูง (Contour)${label ? ' · ' + label : ''}`, pad, 34);
  ctx.font = '400 19px Sarabun, sans-serif'; ctx.fillStyle = '#374151';
  const m = { S: Sv };
  ctx.fillText(`${contourNote(m)} · ระดับต่ำสุด ${sgn(Sv.zmin)} ม. สูงสุด ${sgn(Sv.zmax)} ม. · ผลต่าง ${Math.round((Sv.zmax - Sv.zmin) * 1000)} มม. · ${Sv.Z.length} จุด`, pad, h - 58);
  // scale bar (nice length ≈ 1/5 width)
  const target = (w - 2 * pad) / 5 / k, pow = 10 ** Math.floor(Math.log10(target));
  const len = [1, 2, 5, 10].map(q => q * pow).reduce((b, q) => (Math.abs(q - target) < Math.abs(b - target) ? q : b));
  const bx = pad, by = h - 26, bl = len * k;
  ctx.strokeStyle = '#111827'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + bl, by); ctx.moveTo(bx, by - 7); ctx.lineTo(bx, by + 7); ctx.moveTo(bx + bl, by - 7); ctx.lineTo(bx + bl, by + 7); ctx.stroke();
  ctx.fillStyle = '#111827'; ctx.font = '400 17px Sarabun, sans-serif'; ctx.fillText(`${+len.toFixed(3)} ม.`, bx + bl + 10, by);
  // legend (colour ramp)
  const lw = 260, lx = w - pad - lw, ly = h - 34;
  for (let i = 0; i < lw; i++) { const [r, g, b] = ramp(i / lw); ctx.fillStyle = `rgb(${r},${g},${b})`; ctx.fillRect(lx + i, ly - 9, 1, 18); }
  ctx.strokeStyle = '#6b7280'; ctx.lineWidth = 1; ctx.strokeRect(lx, ly - 9, lw, 18);
  ctx.fillStyle = '#111827'; ctx.textAlign = 'right'; ctx.fillText(sgn(Sv.zmin), lx - 8, ly); ctx.textAlign = 'left'; ctx.fillText(sgn(Sv.zmax), lx + lw + 8, ly);
  // north arrow
  const nx = w - pad, ny = 40;
  ctx.fillStyle = '#111827'; ctx.beginPath(); ctx.moveTo(nx, ny - 22); ctx.lineTo(nx - 10, ny + 10); ctx.lineTo(nx, ny + 3); ctx.lineTo(nx + 10, ny + 10); ctx.closePath(); ctx.fill();
  ctx.font = '700 17px Sarabun, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('N', nx, ny + 24);
  return await new Promise(r => c.toBlob(r, 'image/png'));
}
export { decOf };
