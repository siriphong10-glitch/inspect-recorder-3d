// 3D model files: format detection, storage (gzip + chunks) and parsing into three.js objects.
import * as THREE from 'three';
import { db } from './db.js';

export const CHUNK = 8 * 1024 * 1024;        // stored file piece (one Apps Script request each)
export const WARN_MB = 30, MAX_MB = 150;     // original file size

export const FORMATS = {
  glb: { label: 'glTF (.glb)', bin: true, up: 'y', unit: 'm' },
  gltf: { label: 'glTF (.gltf ฝังไฟล์)', bin: false, up: 'y', unit: 'm' },
  ifc: { label: 'IFC (Revit / BIM)', bin: true, up: 'y', unit: 'm' },
  fbx: { label: 'FBX', bin: true, up: 'y', unit: 'cm' },
  dae: { label: 'Collada (.dae) / SketchUp', bin: false, up: 'y', unit: 'm' },
  obj: { label: 'OBJ', bin: false, up: 'y', unit: 'm' },
  stl: { label: 'STL', bin: true, up: 'z', unit: 'mm' },
  ply: { label: 'PLY (mesh / point cloud)', bin: true, up: 'z', unit: 'm' },
  las: { label: 'LAS (point cloud)', bin: true, up: 'z', unit: 'm' },
  xyz: { label: 'XYZ / PTS / TXT (point cloud)', bin: false, up: 'z', unit: 'm' },
  c3d: { label: 'โมเดลโครงสร้างจาก Claude (.c3d.json)', bin: false, up: 'z', unit: 'm' },
};
export const ACCEPT = '.zip,.glb,.gltf,.ifc,.fbx,.dae,.obj,.stl,.ply,.las,.xyz,.pts,.txt,.json';
export const UNITS = { m: ['เมตร (ม.)', 1], cm: ['เซนติเมตร (ซม.)', 0.01], mm: ['มิลลิเมตร (มม.)', 0.001], ft: ['ฟุต', 0.3048], in: ['นิ้ว', 0.0254] };

export function detectFormat(name) {
  const n = name.toLowerCase();
  if (n.endsWith('.c3d.json') || n.endsWith('.json')) return 'c3d';
  const ext = n.split('.').pop();
  if (ext === 'pts' || ext === 'txt') return 'xyz';
  if (ext === 'laz') return 'laz';
  if (ext === 'rvt' || ext === 'rfa') return 'rvt';
  if (ext === 'skp') return 'skp';
  return FORMATS[ext] ? ext : null;
}

// ------------------------------------------------------------------ storage
async function gzip(buf) {
  if (typeof CompressionStream === 'undefined') return { data: new Blob([buf]), gz: false };
  const s = new Blob([buf]).stream().pipeThrough(new CompressionStream('gzip'));
  return { data: await new Response(s).blob(), gz: true };
}
async function gunzip(blob) {
  const s = blob.stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(s).arrayBuffer();
}

// Store a model file as gzip pieces; returns { blobIds, gz, stored }
export async function storeFile(buf, onProgress = () => {}) {
  onProgress('กำลังบีบอัดไฟล์…');
  const { data, gz } = await gzip(buf);
  const blobIds = [];
  for (let o = 0; o < data.size; o += CHUNK) {
    blobIds.push(await db.putBlob(data.slice(o, o + CHUNK, 'application/octet-stream')));
    onProgress(`เก็บไฟล์ ${Math.min(data.size, o + CHUNK) / data.size * 100 | 0}%`);
  }
  return { blobIds, gz, stored: data.size };
}

const bufCache = new Map();
export async function fileOf(rec, onProgress = () => {}) {
  if (bufCache.has(rec.id)) return bufCache.get(rec.id);
  const parts = [];
  for (let i = 0; i < rec.blobIds.length; i++) {
    onProgress(`กำลังโหลดไฟล์โมเดล ${i + 1}/${rec.blobIds.length}`);
    const b = await db.getBlob(rec.blobIds[i]);
    if (!b) throw new Error('ไฟล์โมเดลยังไม่ครบ (อาจยังอัปโหลดไม่เสร็จ)');
    parts.push(b);
  }
  const whole = new Blob(parts);
  const buf = rec.gz ? await gunzip(whole) : await whole.arrayBuffer();
  bufCache.set(rec.id, buf);
  return buf;
}

// ------------------------------------------------------------------ parsing
const text = (buf) => new TextDecoder().decode(buf);
const GRAY = () => new THREE.MeshStandardMaterial({ color: 0xb8bfcc, roughness: 0.75, metalness: 0.05, side: THREE.DoubleSide });

// opts: { maxPoints }
export async function parse(format, buf, opts = {}) {
  switch (format) {
    case 'glb': case 'gltf': {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const g = await new Promise((res, rej) => new GLTFLoader().parse(format === 'glb' ? buf : text(buf), '', res, rej));
      return g.scene;
    }
    case 'obj': {
      const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js');
      const o = new OBJLoader().parse(text(buf));
      o.traverse(m => { if (m.isMesh) m.material = GRAY(); });
      return o;
    }
    case 'fbx': {
      const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
      return new FBXLoader().parse(buf, '');
    }
    case 'dae': {
      const { ColladaLoader } = await import('three/addons/loaders/ColladaLoader.js');
      const c = new ColladaLoader().parse(text(buf), '');
      return c.scene;
    }
    case 'stl': {
      const { STLLoader } = await import('three/addons/loaders/STLLoader.js');
      const g = new STLLoader().parse(buf);
      if (!g.attributes.normal) g.computeVertexNormals();
      const grp = new THREE.Group(); grp.add(new THREE.Mesh(g, GRAY()));
      return grp;
    }
    case 'ply': {
      const { PLYLoader } = await import('three/addons/loaders/PLYLoader.js');
      const g = new PLYLoader().parse(buf);
      const grp = new THREE.Group();
      if (g.index) { if (!g.attributes.normal) g.computeVertexNormals(); grp.add(new THREE.Mesh(g, g.attributes.color ? new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }) : GRAY())); }
      else grp.add(pointsOf(decimate(g, opts.maxPoints)));
      return grp;
    }
    case 'las': return pointsGroup(parseLas(buf, opts.maxPoints));
    case 'xyz': return pointsGroup(parseXyz(text(buf), opts.maxPoints));
    case 'ifc': return await parseIfc(buf, opts.onProgress);
    case 'c3d': return buildStructure(JSON.parse(text(buf)));
  }
  throw new Error('ยังไม่รองรับไฟล์ชนิดนี้');
}

// ---------- point clouds
function pointsOf(g) {
  const m = new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: !!g.attributes.color, color: g.attributes.color ? 0xffffff : 0x8090a8 });
  const p = new THREE.Points(g, m);
  p.userData.isCloud = true;
  return p;
}
function pointsGroup(g) { const grp = new THREE.Group(); grp.add(pointsOf(g)); return grp; }
function decimate(g, max) {
  const n = g.attributes.position.count;
  if (!max || n <= max) return g;
  const step = n / max, out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) {
    const arr = new a.array.constructor(max * a.itemSize);
    for (let i = 0; i < max; i++) { const j = Math.floor(i * step); for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.array[j * a.itemSize + c]; }
    out.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
  }
  return out;
}
// LAS 1.0–1.4, point formats 0–10 (uncompressed). Coordinates kept relative to the header minimum (float precision); the shift goes to userData.shift
export function parseLas(buf, max = 3e6) {
  const v = new DataView(buf);
  if (String.fromCharCode(v.getUint8(0), v.getUint8(1), v.getUint8(2), v.getUint8(3)) !== 'LASF') throw new Error('ไม่ใช่ไฟล์ LAS');
  const minor = v.getUint8(25);
  const off = v.getUint32(96, true);
  const fmt = v.getUint8(104) & 0x3f;
  if (v.getUint8(104) & 0x80) throw new Error('ไฟล์นี้เป็น LAZ (บีบอัด) — กรุณาแปลงเป็น LAS ก่อน');
  const len = v.getUint16(105, true);
  let n = v.getUint32(107, true);
  if (minor >= 4 && !n) n = Number(v.getBigUint64(247, true));
  const sx = v.getFloat64(131, true), sy = v.getFloat64(139, true), sz = v.getFloat64(147, true);
  const ox = v.getFloat64(155, true), oy = v.getFloat64(163, true), oz = v.getFloat64(171, true);
  const minX = v.getFloat64(187, true), minY = v.getFloat64(203, true), minZ = v.getFloat64(219, true);
  const rgbAt = { 2: 20, 3: 28, 5: 28, 7: 30, 8: 30, 10: 30 }[fmt];
  const cnt = Math.min(n, max || n), step = n / cnt;
  const pos = new Float32Array(cnt * 3), col = new Float32Array(cnt * 3);
  let maxC = 255;
  if (rgbAt != null) for (let i = 0; i < Math.min(n, 2000); i++) { const b = off + Math.floor(i * n / 2000) * len + rgbAt; maxC = Math.max(maxC, v.getUint16(b, true), v.getUint16(b + 2, true), v.getUint16(b + 4, true)); }
  const cs = maxC > 255 ? 65535 : 255;
  let imax = 1;
  if (rgbAt == null) for (let i = 0; i < Math.min(n, 2000); i++) imax = Math.max(imax, v.getUint16(off + Math.floor(i * n / 2000) * len + 12, true));
  for (let i = 0; i < cnt; i++) {
    const b = off + Math.floor(i * step) * len;
    // stored z-up (x, y, z); converted to the app frame later by the up-axis setting
    pos[i * 3] = v.getInt32(b, true) * sx + ox - minX;
    pos[i * 3 + 1] = v.getInt32(b + 4, true) * sy + oy - minY;
    pos[i * 3 + 2] = v.getInt32(b + 8, true) * sz + oz - minZ;
    if (rgbAt != null) { col[i * 3] = v.getUint16(b + rgbAt, true) / cs; col[i * 3 + 1] = v.getUint16(b + rgbAt + 2, true) / cs; col[i * 3 + 2] = v.getUint16(b + rgbAt + 4, true) / cs; }
    else { const t = Math.min(1, v.getUint16(b + 12, true) / imax) * 0.8 + 0.2; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = t; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.userData.shift = [minX, minY, minZ];
  g.userData.total = n;
  return g;
}
function parseXyz(s, max = 3e6) {
  const lines = s.split(/\r?\n/).filter(l => /^\s*-?\d/.test(l));
  const n = lines.length, cnt = Math.min(n, max || n), step = n / cnt;
  const pos = new Float32Array(cnt * 3), col = new Float32Array(cnt * 3);
  let shift = null, hasCol = false;
  for (let i = 0; i < cnt; i++) {
    const p = lines[Math.floor(i * step)].trim().split(/[\s,;]+/).map(Number);
    if (!shift) shift = [p[0], p[1], p[2]];
    pos[i * 3] = p[0] - shift[0]; pos[i * 3 + 1] = p[1] - shift[1]; pos[i * 3 + 2] = p[2] - shift[2];
    // PTS: x y z intensity r g b • XYZ: x y z r g b
    const c = p.length >= 7 ? p.slice(4, 7) : p.length >= 6 ? p.slice(3, 6) : null;
    if (c) { hasCol = true; const k = Math.max(...c) > 1 ? 255 : 1; col[i * 3] = c[0] / k; col[i * 3 + 1] = c[1] / k; col[i * 3 + 2] = c[2] / k; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (hasCol) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.userData.shift = shift || [0, 0, 0];
  return g;
}

// ---------- IFC (web-ifc, loaded only when needed). Meshes are merged per colour; vertex attribute "eid" keeps the element id for picking
let ifcApi = null;
async function parseIfc(buf, onProgress = () => {}) {
  onProgress('กำลังเปิดตัวอ่านไฟล์ IFC…');
  const WebIFC = await import('../vendor/web-ifc/web-ifc-api.js');
  if (!ifcApi) {
    ifcApi = new WebIFC.IfcAPI();
    ifcApi.SetWasmPath(new URL('../vendor/web-ifc/', import.meta.url).href, true);
    await ifcApi.Init(undefined, true);
  }
  const api = ifcApi;
  const mid = api.OpenModel(new Uint8Array(buf), { COORDINATE_TO_ORIGIN: false });
  const groups = new Map();
  const mtx = new THREE.Matrix4(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
  let count = 0;
  api.StreamAllMeshes(mid, (mesh) => {
    const eid = mesh.expressID;
    const geoms = mesh.geometries;
    for (let i = 0; i < geoms.size(); i++) {
      const pg = geoms.get(i);
      const geo = api.GetGeometry(mid, pg.geometryExpressID);
      const va = api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize());
      const ia = api.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize());
      const c = pg.color;
      const key = [c.x, c.y, c.z, c.w].map(x => x.toFixed(2)).join(',');
      if (!groups.has(key)) groups.set(key, { c, pos: [], nor: [], idx: [], eid: [] });
      const G = groups.get(key);
      mtx.fromArray(pg.flatTransformation); nm.getNormalMatrix(mtx);
      const base = G.pos.length / 3;
      for (let k = 0; k < va.length; k += 6) {
        v.set(va[k], va[k + 1], va[k + 2]).applyMatrix4(mtx); G.pos.push(v.x, v.y, v.z);
        v.set(va[k + 3], va[k + 4], va[k + 5]).applyMatrix3(nm).normalize(); G.nor.push(v.x, v.y, v.z);
        G.eid.push(eid);
      }
      for (let k = 0; k < ia.length; k++) G.idx.push(base + ia[k]);
      geo.delete();
    }
    if (++count % 500 === 0) onProgress(`กำลังอ่านชิ้นส่วน IFC… ${count}`);
  });
  const root = new THREE.Group();
  for (const G of groups.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(G.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(G.nor, 3));
    g.setAttribute('eid', new THREE.Float32BufferAttribute(G.eid, 1));
    g.setIndex(G.idx);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: new THREE.Color(G.c.x, G.c.y, G.c.z), transparent: G.c.w < 0.99, opacity: G.c.w, side: THREE.DoubleSide, roughness: 0.8 }));
    m.userData.ifc = { mid };
    root.add(m);
  }
  root.userData.ifcInfo = (eid) => {
    try {
      const l = api.GetLine(mid, eid);
      const type = api.GetNameFromTypeCode ? api.GetNameFromTypeCode(api.GetLineType(mid, eid)) : '';
      return { id: l?.GlobalId?.value || String(eid), name: l?.Name?.value || '', type: String(type || '').replace(/^IFC/, 'Ifc') };
    } catch { return { id: String(eid) }; }
  };
  return root;
}

// ---------- structure model from Claude (members with section profiles), coordinates x=E, y=N, z=EL
const KIND = { COL: ['เสา', 0x5b6b86], BM: ['คาน', 0x9aa6bb], SB: ['คานรอง', 0x6f9fd8], BR: ['ค้ำยัน', 0xc97b3c], HB: ['ค้ำยันแนวราบ', 0xd1495b], ST: ['บันได', 0x2a9d8f] };
function profileShape(p) {
  const t = p[0], n = p.slice(1).split('X').map(v => Number(v) / 1000);
  let pts, d;
  if (t === 'H') { const [D, b, tw, tf] = n; d = D; pts = [[-b / 2, -D / 2], [b / 2, -D / 2], [b / 2, -D / 2 + tf], [tw / 2, -D / 2 + tf], [tw / 2, D / 2 - tf], [b / 2, D / 2 - tf], [b / 2, D / 2], [-b / 2, D / 2], [-b / 2, D / 2 - tf], [-tw / 2, D / 2 - tf], [-tw / 2, -D / 2 + tf], [-b / 2, -D / 2 + tf]]; }
  else if (t === 'T') { const [D, b, tw, tf] = n; d = D; pts = [[-b / 2, D / 2], [-b / 2, D / 2 - tf], [-tw / 2, D / 2 - tf], [-tw / 2, -D / 2], [tw / 2, -D / 2], [tw / 2, D / 2 - tf], [b / 2, D / 2 - tf], [b / 2, D / 2]]; }
  else if (t === 'C') { const [D, b, tw, tf] = n; d = D; pts = [[-b / 2, -D / 2], [b / 2, -D / 2], [b / 2, -D / 2 + tf], [-b / 2 + tw, -D / 2 + tf], [-b / 2 + tw, D / 2 - tf], [b / 2, D / 2 - tf], [b / 2, D / 2], [-b / 2, D / 2]]; }
  else if (t === 'L') { const [a, , th] = n; d = a; pts = [[-a / 2, -a / 2], [a / 2, -a / 2], [a / 2, -a / 2 + th], [-a / 2 + th, -a / 2 + th], [-a / 2 + th, a / 2], [-a / 2, a / 2]]; }
  else { const s = (n[0] || 0.2); d = s; pts = [[-s / 2, -s / 2], [s / 2, -s / 2], [s / 2, s / 2], [-s / 2, s / 2]]; }
  const sh = new THREE.Shape();
  pts.forEach((q, i) => (i ? sh.lineTo(q[0], q[1]) : sh.moveTo(q[0], q[1])));
  return [sh, d];
}
export function buildStructure(data) {
  if (data.format !== 'claude-3d-structure') throw new Error('ไฟล์ JSON นี้ไม่ใช่โมเดลโครงสร้างจาก Claude');
  // built z-up (x=E, y=N, z=EL); the importer turns it y-up like the other z-up formats
  const root = new THREE.Group();
  const mats = {};
  const mat = (k, fp) => { const key = fp ? 'FP' : k; return mats[key] || (mats[key] = new THREE.MeshStandardMaterial({ color: fp ? 0xc9b48a : (KIND[k]?.[1] || 0x9aa6bb), roughness: 0.6, metalness: 0.25 })); };
  const P = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const GX = data.grids?.x || {}, GY = data.grids?.y || {};
  const near = (o, v) => Object.keys(o).find(k => Math.abs(o[k] - v) < 1e-3);
  for (const m of data.members || []) {
    const A = P(m.a), B = P(m.b), D = B.clone().sub(A), L = D.length();
    if (L < 1e-6) continue;
    D.normalize();
    let V; // section "up" direction: vertical for beams/braces, east-west for columns
    if (Math.abs(D.z) > 0.99) V = new THREE.Vector3(1, 0, 0);
    else { V = new THREE.Vector3(0, 0, 1); V.sub(D.clone().multiplyScalar(V.dot(D))).normalize(); }
    const U = new THREE.Vector3().crossVectors(V, D);
    const [sh, d] = profileShape(m.prof || m.mark || 'B200');
    const g = new THREE.ExtrudeGeometry(sh, { depth: L, bevelEnabled: false });
    const mesh = new THREE.Mesh(g, mat(m.kind, m.fp));
    const o = A.clone(); if (['BM', 'SB', 'ST'].includes(m.kind) && Math.abs(m.a[2] - m.b[2]) < 1e-6) o.add(V.clone().multiplyScalar(-d / 2)); // beam top at the given level
    const mx = new THREE.Matrix4().makeBasis(U, V, D); mx.setPosition(o); mesh.applyMatrix4(mx);
    let label;
    if (m.kind === 'COL') label = `เสา ${near(GX, m.a[0]) || m.a[0]}/${near(GY, m.a[1]) || m.a[1]}`;
    else {
      const onX = Math.abs(m.a[1] - m.b[1]) < 1e-6, onY = Math.abs(m.a[0] - m.b[0]) < 1e-6;
      const ln = onX ? near(GY, m.a[1]) : onY ? near(GX, m.a[0]) : null;
      label = `${KIND[m.kind]?.[0] || 'ชิ้นส่วน'}${ln ? ' แนว ' + ln : ''} EL ${Math.max(m.a[2], m.b[2]).toFixed(3)}`;
      if (m.kind === 'ST' && m.note) label = m.note;
    }
    mesh.name = m.id;
    mesh.userData.member = { id: m.id, mark: m.mark || '', prof: (m.prof || '') + (m.est ? ' (ประมาณ)' : ''), label, kind: KIND[m.kind]?.[0] || '', fp: !!m.fp, src: m.src || '', note: m.note || '', len: +L.toFixed(3) };
    root.add(mesh);
  }
  // grid lines at the base level (not pickable)
  const z0 = data.grids?.z0 ?? 0, seg = [];
  const xs = Object.values(GX), ys = Object.values(GY);
  if (xs.length && ys.length) {
    const [x0, x1, y0, y1] = [Math.min(...xs) - 3, Math.max(...xs) + 3, Math.min(...ys) - 3, Math.max(...ys) + 3];
    xs.forEach(x => seg.push(x, y0, z0, x, y1, z0)); ys.forEach(y => seg.push(x0, y, z0, x1, y, z0));
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
    const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x8090b0, transparent: true, opacity: 0.6 }));
    lines.userData.noPick = true;
    root.add(lines);
    const bubble = (t, x, y) => {
      const c = document.createElement('canvas'); c.width = c.height = 128; const k = c.getContext('2d');
      k.fillStyle = '#fff'; k.strokeStyle = '#1f3a5f'; k.lineWidth = 8; k.beginPath(); k.arc(64, 64, 54, 0, 7); k.fill(); k.stroke();
      k.fillStyle = '#16202c'; k.font = `700 ${t.length > 1 ? 50 : 62}px sans-serif`; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(t, 64, 68);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
      sp.scale.set(1.2, 1.2, 1); sp.position.set(x, y, z0); sp.userData.noPick = true; sp.renderOrder = 5; root.add(sp);
    };
    for (const k in GX) bubble(k, GX[k], y0 - 1);
    for (const k in GY) bubble(k, x0 - 1, GY[k]);
  }
  root.userData.c3d = { name: data.name || '', count: (data.members || []).length };
  return root;
}

// Information about the element under a hit (shown with the pin and stored with it)
export function memberAt(hit) {
  if (!hit) return null;
  let o = hit.object;
  if (o.userData.member) return { ...o.userData.member };
  const eidA = o.geometry?.attributes?.eid;
  if (eidA && hit.face) {
    const eid = eidA.getX(hit.face.a);
    let r = o; while (r && !r.userData.ifcInfo) r = r.parent;
    const info = r ? r.userData.ifcInfo(eid) : { id: String(eid) };
    return { id: info.id, label: [info.type, info.name].filter(Boolean).join(' '), mark: info.name || '', kind: info.type || '' };
  }
  while (o && !o.name && o.parent) o = o.parent;
  return o?.name ? { id: o.name, label: o.name } : null;
}

// ------------------------------------------------------------------ surroundings tags (landmarks)
// file-frame point (file units, file up axis) -> model frame used for pins (metres, y up)
export function fileToModel(rec, p) {
  const s = UNITS[rec.unit || 'm']?.[1] || 1;
  const [x, y, z] = p.map(v => (+v || 0) * s);
  return rec.upAxis === 'z' ? [x, z, -y] : [x, y, z];
}
// tags from a Performax rack-model info file ({ format:'performax-rack-model', landmarks:[{text,label_th,position_mm}] })
export function marksFromInfo(info, rec) {
  if (!info || !Array.isArray(info.landmarks)) return [];
  const mm = rec ? (p) => fileToModel({ ...rec, unit: 'mm' }, p) : (p) => p.map(v => v / 1000);
  return info.landmarks.filter(l => l && (l.text || l.label_th) && Array.isArray(l.position_mm))
    .map((l, i) => ({ id: 'lm' + Date.now().toString(36) + i, text: String(l.text || l.label_th), side: l.label_th || '', p: mm(l.position_mm).map(v => Math.round(v * 1000) / 1000) }));
}
