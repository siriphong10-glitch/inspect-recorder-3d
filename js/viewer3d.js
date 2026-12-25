// three.js viewer: models, pins (HTML badges over the canvas), drawn areas, picking, section cut, camera views, snapshots.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { memberAt } from './models.js';

const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const arr = (v) => [+v.x.toFixed(4), +v.y.toFixed(4), +v.z.toFixed(4)];

// Area of a 3D polygon (Newell's method) and its unit normal
export function polyArea3(pts) {
  const n = new THREE.Vector3();
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    n.x += (a[1] - b[1]) * (a[2] + b[2]); n.y += (a[2] - b[2]) * (a[0] + b[0]); n.z += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const area = n.length() / 2;
  return { area, normal: area > 0 ? n.normalize() : new THREE.Vector3(0, 1, 0) };
}
export function centroid3(pts) {
  const c = [0, 0, 0];
  pts.forEach(p => { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; });
  return c.map(v => v / pts.length);
}
export function pathLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  return L;
}

function triangulate(ptsW) {
  // project on the best-fit plane, triangulate in 2D
  const { normal } = polyArea3(ptsW.map(arr));
  const u = Math.abs(normal.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(normal).normalize() : new THREE.Vector3(1, 0, 0).cross(normal).normalize();
  const w = new THREE.Vector3().crossVectors(normal, u);
  const c2 = ptsW.map(p => new THREE.Vector2(p.dot(u), p.dot(w)));
  let tris = [];
  try { tris = THREE.ShapeUtils.triangulateShape(c2, []); } catch { tris = []; }
  const g = new THREE.BufferGeometry();
  const lift = normal.clone().multiplyScalar(0.01);
  g.setAttribute('position', new THREE.Float32BufferAttribute(ptsW.flatMap(p => { const q = p.clone().add(lift); return [q.x, q.y, q.z]; }), 3));
  g.setIndex(tris.flat());
  return g;
}

export class Viewer {
  constructor(host, opts = {}) {
    this.host = host; this.o = opts;
    this.lowPower = !!opts.lowPower;
    host.classList.add('v3d');
    host.innerHTML = '<canvas class="v3d-canvas"></canvas><div class="pins3d"></div>';
    this.canvas = host.querySelector('canvas'); this.pinLayer = host.querySelector('.pins3d');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.lowPower, alpha: true, preserveDrawingBuffer: false });
    this.renderer.localClippingEnabled = false;
    this.setLowPower(this.lowPower);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.05, 5000);
    this.camera.position.set(20, 20, 20);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.15; this.controls.screenSpacePanning = true;
    this.controls.addEventListener('change', () => this.request());
    this.controls.addEventListener('start', () => { this.moving = true; this.host.classList.add('moving'); });
    this.controls.addEventListener('end', () => { this.moving = false; this.host.classList.remove('moving'); this.scheduleOcclusion(); });
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x7d8597, 1.6));
    this.sun = new THREE.DirectionalLight(0xffffff, 1.3); this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.modelsRoot = new THREE.Group(); this.scene.add(this.modelsRoot);
    this.areaRoot = new THREE.Group(); this.scene.add(this.areaRoot);
    this.draftRoot = new THREE.Group(); this.scene.add(this.draftRoot);
    this.models = new Map();   // id -> { rec, outer, inner, obj }
    this.items = []; this.other = []; this.pinEls = new Map();
    this.cutY = null; this.cutLo = null; this.plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0); this.planeLo = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.raycaster = new THREE.Raycaster();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    this.bindPointer();
    this.resize();
  }

  destroy() { this.setWalk(false); this.ro.disconnect(); cancelAnimationFrame(this.raf); this.controls.dispose(); this.renderer.dispose(); this.dead = true; }
  setLowPower(on) {
    this.lowPower = on;
    this.renderer.setPixelRatio(on ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.models?.forEach(m => m.obj.traverse(o => { if (o.isPoints) o.material.size = on ? 1.5 : 2; }));
    if (this.camera) this.resize();
  }
  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h || !this.camera) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.request();
  }
  request() { if (!this.raf && !this.dead) this.raf = requestAnimationFrame(() => this.frame()); }
  frame() {
    this.raf = null;
    const moved = this.walk ? this.walkStep() : this.controls.update();
    if (this.anim) { const done = this.anim(); if (done) this.anim = null; }
    this.sun.position.copy(this.camera.position).add(new THREE.Vector3(10, 30, 10)); this.sun.target.position.copy(this.controls.target);
    this.renderer.render(this.scene, this.camera);
    this.layoutPins();
    if (moved || this.anim) this.request();
    if (this.o.onFrame) this.o.onFrame();
  }

  // ------------------------------------------------------------ models
  // rec: { id, unit factor via scale, upAxis, tf:{x,y,z,rot,s}, visible }
  addModel(rec, obj) {
    this.removeModel(rec.id);
    const outer = new THREE.Group(), inner = new THREE.Group();
    inner.add(obj); outer.add(inner);
    outer.userData.modelId = rec.id;
    this.modelsRoot.add(outer);
    this.models.set(rec.id, { rec, outer, inner, obj });
    (this.ovl || []).forEach(o => { if (o.modelId === rec.id) outer.add(o.obj); });
    obj.traverse(o => { if (o.isPoints) o.material.size = this.lowPower ? 1.5 : 2; });
    this.updateModel(rec);
  }
  updateModel(rec) {
    const m = this.models.get(rec.id); if (!m) return;
    m.rec = rec;
    const s = rec.unitScale || 1;
    m.inner.scale.setScalar(s);
    m.inner.rotation.set(rec.upAxis === 'z' ? -Math.PI / 2 : 0, 0, 0);
    const tf = rec.tf || {};
    m.outer.position.set(tf.x || 0, tf.y || 0, tf.z || 0);
    m.outer.rotation.set(0, (tf.rot || 0) * Math.PI / 180, 0);
    m.outer.scale.setScalar(tf.s || 1);
    m.outer.visible = rec.visible !== false;
    m.outer.updateMatrixWorld(true);
    this.request();
  }
  removeModel(id) { const m = this.models.get(id); if (!m) return; this.modelsRoot.remove(m.outer); this.models.delete(id); this.request(); }
  // name tags above each visible model (several areas of one building) — list: [{ id, text, on }]
  setModelLabels(list = [], onClick = null) {
    (this.mlabEls || []).forEach(e => e.remove());
    this.mlabEls = list.filter(l => this.models.has(l.id)).map(l => {
      const el = document.createElement('div'); el.className = 'mlab3d' + (l.on ? ' on' : '');
      el.innerHTML = `<span>${escHtml(l.text)}</span>`; el._mid = l.id;
      const b = this.modelBox(l.id); el._w = b.isEmpty() ? null : new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2);
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      el.addEventListener('click', (e) => { e.stopPropagation(); onClick?.(l.id); });
      this.pinLayer.appendChild(el);
      return el;
    });
    this.request();
  }
  // text tags for surroundings (building wall, aisle, next rack…) — list: [{ modelId, text, p:[x,y,z] model frame }]
  // only the tags of the model in focus are shown (other models' tags would sit on top of it)
  setLandmarks(list = [], focusId = null) {
    this.lmkFocus = focusId;
    (this.lmkEls || []).forEach(e => e.remove());
    this.lmk = list.filter(l => this.models.has(l.modelId) && l.p && String(l.text || '').trim());
    this.lmkEls = this.lmk.map(l => {
      const el = document.createElement('div'); el.className = 'lmk3d';
      el.innerHTML = `<span>${escHtml(l.text)}</span>`; el._l = l;
      this.pinLayer.appendChild(el); return el;
    });
    this.request();
  }
  // extra objects drawn in a model's own frame (contour surfaces…): not pickable, follow the model's alignment
  setOverlays(list = []) {
    (this.ovl || []).forEach(o => o.obj.parent?.remove(o.obj));
    this.ovl = list.filter(o => this.models.has(o.modelId));
    this.ovl.forEach(o => { o.obj.traverse(x => { x.userData.noPick = true; }); this.models.get(o.modelId).outer.add(o.obj); });
    this.request();
  }
  bounds(onlyVisible = true) {
    const b = new THREE.Box3();
    this.models.forEach(m => { if (!onlyVisible || m.outer.visible) b.expandByObject(m.outer); });
    return b;
  }
  // point stored in a model's own frame (metres, y-up, before alignment) <-> world
  toWorld(modelId, p) { const m = this.models.get(modelId); const v = V3(p); return m ? m.outer.localToWorld(v) : v; }
  toLocal(modelId, v) { const m = this.models.get(modelId); return arr(m ? m.outer.worldToLocal(v.clone()) : v); }

  // ------------------------------------------------------------ camera
  setView(kind, box = null) {
    const b = box || this.bounds();
    if (b.isEmpty()) return;
    const c = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3()).length() || 10;
    const d = size * (this.camera.aspect < 1 ? 1.25 : 0.85);
    const dir = { iso: [1, 0.8, 1.15], top: [0, 1, 0.0001], front: [0, 0.12, 1], side: [1, 0.12, 0], back: [0, 0.12, -1] }[kind] || [1, 0.8, 1.15];
    const to = c.clone().add(new THREE.Vector3(...dir).normalize().multiplyScalar(d));
    this.camera.near = Math.max(0.01, size / 2000); this.camera.far = size * 20 + 100; this.camera.updateProjectionMatrix();
    this.animateTo(to, c);
  }
  animateTo(pos, target, ms = 450) {
    const p0 = this.camera.position.clone(), t0 = this.controls.target.clone(), st = performance.now();
    this.anim = () => {
      const k = Math.min(1, (performance.now() - st) / ms), e = 1 - Math.pow(1 - k, 3);
      this.camera.position.lerpVectors(p0, pos, e); this.controls.target.lerpVectors(t0, target, e);
      if (k >= 1) { this.scheduleOcclusion(); return true; }
      return false;
    };
    this.request();
  }
  // zoom buttons: move the camera toward / away from what it looks at (walk mode: step forward / back)
  zoomBy(k) {
    if (this.walk) { const d = new THREE.Vector3(); this.camera.getWorldDirection(d); d.y = 0; d.normalize().multiplyScalar(k < 1 ? 1.2 : -1.2); this.camera.position.add(d); this.controls.target.add(d); this.request(); return; }
    const t = this.controls.target.clone(), off = this.camera.position.clone().sub(t).multiplyScalar(k);
    this.animateTo(t.clone().add(off), t, 220);
  }
  getCam() { return { p: arr(this.camera.position), t: arr(this.controls.target) }; }
  setCam(c, animate = true) { if (!c) return; animate ? this.animateTo(V3(c.p), V3(c.t)) : (this.camera.position.copy(V3(c.p)), this.controls.target.copy(V3(c.t)), this.request()); }
  focusOn(worldPt, dist = null) {
    const dir = this.camera.position.clone().sub(this.controls.target);
    const L = dist || Math.min(Math.max(dir.length(), 3), 14);
    this.animateTo(worldPt.clone().add(dir.setLength(L)), worldPt.clone());
  }

  // ------------------------------------------------------------ first-person walk (eye at 1.6 m above the floor)
  // drag = look around • W/S or ↑/↓ = forward/back • A/D = step sideways • ←/→ = turn • Q/E = down/up • Shift = faster
  // click a floor = walk there • the eye follows floors and steps (rays straight down), walls stop you
  walkHits(origin, dir, far) {
    this.raycaster.set(origin, dir); this.raycaster.far = far; this.raycaster.params.Points.threshold = 0.04;
    const h = this.raycaster.intersectObjects(this.pickables(), false);
    this.raycaster.far = Infinity;
    return h;
  }
  floorBelow(p, from = 0.6, far = 6) {
    const h = this.walkHits(new THREE.Vector3(p.x, p.y + from, p.z), new THREE.Vector3(0, -1, 0), far + from);
    return h.length ? h[0].point.y : null;
  }
  setWalk(on, eye = 1.6) {
    if (!!on === !!this.walk) return;
    if (!on) {
      const W = this.walk; this.walk = null;
      window.removeEventListener('keydown', W.kd); window.removeEventListener('keyup', W.ku); window.removeEventListener('blur', W.bl);
      this.canvas.removeEventListener('pointerdown', W.pd); window.removeEventListener('pointermove', W.pm); window.removeEventListener('pointerup', W.pu);
      this.camera.fov = W.fov || 45; this.camera.updateProjectionMatrix();
      const dir = new THREE.Vector3(); this.camera.getWorldDirection(dir);
      this.controls.target.copy(this.camera.position).add(dir.multiplyScalar(4));
      this.controls.enabled = true; this.host.classList.remove('walking');
      this.request(); return;
    }
    const dir = new THREE.Vector3(); this.camera.getWorldDirection(dir);
    // start on the floor under the point being looked at (or the middle of what is shown)
    // start a few metres back from the point being looked at (or the middle of what is shown), on the floor below, facing it
    let t = this.controls.target.clone();
    const b = this.bounds(); if (!b.isEmpty() && !b.containsPoint(t)) t = b.getCenter(new THREE.Vector3());
    const back = new THREE.Vector3(this.camera.position.x - t.x, 0, this.camera.position.z - t.z);
    if (back.lengthSq() < 1e-6) back.set(0, 0, 1);
    back.normalize();
    // pick the most open spot near it (rays all round at eye height), so the walk never starts boxed in by walls
    const up = new THREE.Vector3(0, 1, 0);
    let c = t.clone(), fy = null, best = -1, bestYaw = null;
    for (const dist of [0, 3, 6]) for (let k = 0; k < (dist ? 8 : 1); k++) {
      const d = back.clone().applyAxisAngle(up, k * Math.PI / 4);
      const q = t.clone().add(d.multiplyScalar(dist));
      const y = this.floorBelow(new THREE.Vector3(q.x, t.y, q.z), 0.5, 200);
      if (y == null) continue;
      const o = new THREE.Vector3(q.x, y + eye, q.z);
      let sum = 0, mn = Infinity, far = 0, farYaw = 0;
      for (let j = 0; j < 8; j++) {
        const r = back.clone().applyAxisAngle(up, j * Math.PI / 4);
        const hh = this.walkHits(o, r, 15); const L = hh.length ? hh[0].distance : 15;
        sum += L; mn = Math.min(mn, L); if (L > far) { far = L; farYaw = Math.atan2(-r.x, -r.z); }
      }
      const score = mn < 0.6 ? sum * 0.2 : sum + (dist === 0 ? 2 : 0);
      if (score > best) { best = score; c = q; fy = y; bestYaw = Math.abs(Math.atan2(-(t.x - q.x), -(t.z - q.z))) > 0 && dist ? Math.atan2(-(t.x - q.x), -(t.z - q.z)) : farYaw; if (far < 3) bestYaw = farYaw; }
    }
    if (fy == null) { c = t.clone(); fy = this.floorBelow(c, 0.5, 200); }
    if (fy == null) fy = b.isEmpty() ? 0 : b.min.y;
    const W = this.walk = { eye, yaw: bestYaw ?? Math.atan2(-dir.x, -dir.z), pitch: 0, fov: this.camera.fov, keys: new Set(), feet: fy, t: performance.now(), tg: 0, go: null };
    this.camera.position.set(c.x, fy + eye, c.z);
    this.camera.near = 0.05; this.camera.fov = 70; this.camera.updateProjectionMatrix();
    this.controls.enabled = false; this.host.classList.add('walking');
    const KEYS = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', KeyD: 'r', ArrowLeft: 'tl', ArrowRight: 'tr', KeyQ: 'dn', KeyE: 'up', PageDown: 'dn', PageUp: 'up', ShiftLeft: 'fast', ShiftRight: 'fast' };
    W.kd = (e) => { if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return; const k = KEYS[e.code]; if (!k) return; e.preventDefault(); this.walkKey(k, true); };
    W.ku = (e) => { const k = KEYS[e.code]; if (k) this.walkKey(k, false); };
    W.bl = () => { W.keys.clear(); };
    let drag = null;
    W.pd = (e) => { drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; };
    W.pm = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const k = e.pointerType === 'touch' ? 0.006 : 0.004;
      W.yaw += (e.clientX - drag.x) * k; W.pitch = Math.max(-1.45, Math.min(1.45, W.pitch + (e.clientY - drag.y) * k));
      drag.x = e.clientX; drag.y = e.clientY; W.go = null; this.request();
    };
    W.pu = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
    window.addEventListener('keydown', W.kd); window.addEventListener('keyup', W.ku); window.addEventListener('blur', W.bl);
    this.canvas.addEventListener('pointerdown', W.pd); window.addEventListener('pointermove', W.pm); window.addEventListener('pointerup', W.pu);
    this.request();
  }
  walkKey(k, down) { if (!this.walk) return; down ? this.walk.keys.add(k) : this.walk.keys.delete(k); if (down) this.walk.go = null; this.request(); }
  // walk to a picked point: a floor → stand on it; a wall / column → stop in front of it, facing it
  walkTo(hit) {
    const W = this.walk; if (!W || !hit) return;
    const p = hit.point.clone(), cam = this.camera.position;
    let feet, xz;
    if (hit.normal && hit.normal.y > 0.6) { feet = p.y; xz = p; }
    else {
      const back = new THREE.Vector3(cam.x - p.x, 0, cam.z - p.z); if (back.lengthSq() < 1e-6) back.set(0, 0, 1);
      let L = 1.8; const hb = this.walkHits(new THREE.Vector3(p.x, p.y, p.z).add(back.clone().setLength(0.05)), back.clone().normalize(), 2.2);
      if (hb.length) L = Math.max(0.6, Math.min(L, hb[0].distance - 0.4));
      xz = p.clone().add(back.setLength(L));
      feet = this.floorBelow(new THREE.Vector3(xz.x, Math.max(p.y, W.feet), xz.z), 0.6, 4) ?? W.feet;
      W.yaw = Math.atan2(-(p.x - xz.x), -(p.z - xz.z));
    }
    // keep clear of walls: 0.6 m all round, 1.5 m ahead (so the view is not filled by a wall)
    const to = new THREE.Vector3(xz.x, feet + W.eye, xz.z), upv = new THREE.Vector3(0, 1, 0);
    const ahead = new THREE.Vector3(-Math.sin(W.yaw), 0, -Math.cos(W.yaw));
    for (let j = 0; j < 8; j++) {
      const r = ahead.clone().applyAxisAngle(upv, j * Math.PI / 4), need = j === 0 ? 1.5 : 0.6;
      const hh = this.walkHits(to.clone().add(new THREE.Vector3(0, -0.5, 0)), r, need);
      if (hh.length) to.add(r.clone().multiplyScalar(-(need - hh[0].distance)));
    }
    W.go = { from: cam.clone(), to, feet, t0: performance.now(), ms: Math.min(2200, 300 + cam.distanceTo(p) * 220) };
    this.request();
  }
  // stand 2.5 m from a point, looking at it (e.g. an item chosen from the list)
  walkLook(pt) {
    const W = this.walk; if (!W) return;
    const cam = this.camera.position;
    const back = new THREE.Vector3(cam.x - pt.x, 0, cam.z - pt.z); if (back.lengthSq() < 1e-6) back.set(0, 0, 1);
    const xz = pt.clone().add(back.setLength(2.5));
    let feet = this.floorBelow(new THREE.Vector3(xz.x, pt.y + 0.5, xz.z), 0.6, 4);
    if (feet == null) feet = this.floorBelow(new THREE.Vector3(pt.x, pt.y + 0.5, pt.z), 0.6, 4) ?? pt.y - 1.2;
    const to = new THREE.Vector3(xz.x, feet + W.eye, xz.z), d = pt.clone().sub(to);
    W.yaw = Math.atan2(-d.x, -d.z); W.pitch = Math.max(-1.2, Math.min(1.2, Math.atan2(d.y, Math.hypot(d.x, d.z))));
    W.go = { from: cam.clone(), to, feet, t0: performance.now(), ms: 700 };
    this.request();
  }
  walkStep() {
    const W = this.walk, now = performance.now(), dt = Math.min(0.06, (now - W.t) / 1000); W.t = now;
    const cam = this.camera.position, K = W.keys;
    let busy = false;
    if (W.go) {
      const k = Math.min(1, (now - W.go.t0) / W.go.ms), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      cam.lerpVectors(W.go.from, W.go.to, e);
      if (k >= 1) { W.feet = W.go.feet; W.go = null; this.scheduleOcclusion(); } else busy = true;
    } else if (K.size && !(K.size === 1 && K.has('fast'))) {
      busy = true;
      if (K.has('tl')) W.yaw += 1.6 * dt;
      if (K.has('tr')) W.yaw -= 1.6 * dt;
      const sp = (K.has('fast') ? 4 : 1.4) * dt;
      const fw = new THREE.Vector3(-Math.sin(W.yaw), 0, -Math.cos(W.yaw)), rt = new THREE.Vector3(Math.cos(W.yaw), 0, -Math.sin(W.yaw));
      const mv = new THREE.Vector3();
      if (K.has('f')) mv.add(fw); if (K.has('b')) mv.sub(fw); if (K.has('r')) mv.add(rt); if (K.has('l')) mv.sub(rt);
      if (mv.lengthSq() > 0) {
        mv.setLength(sp);
        // walls: a ray at knee and chest height along the move
        if (now - (W.tw || 0) > 90 || W.wallDir?.dot(mv) <= 0) {
          W.tw = now; W.wallDir = mv.clone().normalize();
          const feetY = cam.y - W.eye;
          W.blocked = [0.7, 1.3].some(hgt => { const h = this.walkHits(new THREE.Vector3(cam.x, feetY + hgt, cam.z), W.wallDir, 0.45); return h.length > 0; });
        }
        if (!W.blocked) cam.add(mv);
      }
      if (K.has('up')) { cam.y += 1.5 * dt; W.feet = cam.y - W.eye; }
      if (K.has('dn')) { cam.y -= 1.5 * dt; W.feet = cam.y - W.eye; }
      // floors and steps (up to 0.6 m) under the feet
      if (!K.has('up') && !K.has('dn') && now - W.tg > 100) {
        W.tg = now;
        const fy = this.floorBelow(new THREE.Vector3(cam.x, cam.y - W.eye, cam.z), 0.6, 3);
        if (fy != null) W.feet = fy;
      }
      const ty = W.feet + W.eye;
      if (!K.has('up') && !K.has('dn')) cam.y += (ty - cam.y) * Math.min(1, dt * 10);
      if (Math.abs(cam.y - ty) > 0.005) busy = true;
    }
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(W.pitch, W.yaw, 0);
    const dir = new THREE.Vector3(); this.camera.getWorldDirection(dir);
    this.controls.target.copy(cam).add(dir.multiplyScalar(2));
    if (busy) { this.moving = true; this.host.classList.add('moving'); }
    else if (this.moving) { this.moving = false; this.host.classList.remove('moving'); this.scheduleOcclusion(); }
    return busy;
  }

  // ------------------------------------------------------------ section cut (horizontal, keeps what is below)
  setCut(y, lo = null) {
    this.cutY = y; this.cutLo = lo;
    const planes = [];
    if (y != null) { this.plane.constant = y; planes.push(this.plane); }
    if (lo != null) { this.planeLo.constant = -lo; planes.push(this.planeLo); }
    this.renderer.clippingPlanes = planes;
    this.request(); this.scheduleOcclusion();
  }
  inCut(y, tol = 1e-4) { return (this.cutY == null || y <= this.cutY + tol) && (this.cutLo == null || y >= this.cutLo - tol); }
  // storey levels of a model: heights (world y) of large upward-facing surfaces, from the mesh (or the point cloud)
  detectLevels(id) {
    const m = this.models.get(id); if (!m) return [];
    const bins = new Map(), BIN = 0.05, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    let total = 0;
    m.inner.updateMatrixWorld(true);
    m.inner.traverse(o => {
      const g = o.geometry, pos = g?.attributes?.position; if (!pos) return;
      const M = o.matrixWorld;
      if (o.isPoints) {
        const step = Math.max(1, Math.floor(pos.count / 400000));
        for (let i = 0; i < pos.count; i += step) { a.fromBufferAttribute(pos, i).applyMatrix4(M); const k = Math.round(a.y / BIN); bins.set(k, (bins.get(k) || 0) + 1); total++; }
        return;
      }
      if (!o.isMesh) return;
      const idx = g.index, tri = idx ? idx.count / 3 : pos.count / 3;
      for (let i = 0; i < tri; i++) {
        const i0 = idx ? idx.getX(i * 3) : i * 3, i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1, i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
        a.fromBufferAttribute(pos, i0).applyMatrix4(M); b.fromBufferAttribute(pos, i1).applyMatrix4(M); c.fromBufferAttribute(pos, i2).applyMatrix4(M);
        n.subVectors(b, a).cross(c.clone().sub(a)); const ar = n.length() / 2; if (ar < 1e-6) continue;
        if (n.y / (2 * ar) < 0.95) continue;   // upward faces only (floor tops)
        const k = Math.round((a.y + b.y + c.y) / 3 / BIN); bins.set(k, (bins.get(k) || 0) + ar); total += ar;
      }
    });
    if (!bins.size) return [];
    // merge neighbouring bins, keep the big ones, at least 1.2 m apart
    const keys = [...bins.keys()].sort((x, y) => x - y);
    const peaks = [];
    for (const k of keys) { const v = (bins.get(k - 1) || 0) + bins.get(k) + (bins.get(k + 1) || 0); peaks.push({ y: k * BIN, v }); }
    const max = Math.max(...peaks.map(p => p.v));
    const big = peaks.filter(p => p.v >= max * 0.12).sort((x, y) => y.v - x.v);
    const out = [];
    for (const p of big) if (!out.some(q => Math.abs(q.y - p.y) < 1.2)) out.push(p);
    return out.sort((x, y) => x.y - y.y).map(p => +p.y.toFixed(3));
  }

  // ------------------------------------------------------------ picking
  ndc(cx, cy) {
    const r = this.canvas.getBoundingClientRect();
    return new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1);
  }
  pickables() {
    const out = [];
    this.models.forEach(m => { if (m.outer.visible) m.outer.traverse(o => { if ((o.isMesh || o.isPoints) && o.visible && !o.userData.noPick) out.push(o); }); });
    return out;
  }
  pick(cx, cy) {
    this.raycaster.setFromCamera(this.ndc(cx, cy), this.camera);
    const dist = this.camera.position.distanceTo(this.controls.target);
    this.raycaster.params.Points.threshold = Math.max(0.01, dist * 0.006);
    const hits = this.raycaster.intersectObjects(this.pickables(), false)
      .filter(h => this.inCut(h.point.y));
    if (!hits.length) return null;
    // for point clouds take the hit nearest to the ray among the closest few
    let h = hits[0];
    if (h.object.isPoints) { const near = hits.filter(x => x.distance < h.distance + this.raycaster.params.Points.threshold * 3); h = near.sort((a, b) => a.distanceToRay - b.distanceToRay)[0]; }
    let o = h.object; while (o && o.userData.modelId == null) o = o.parent;
    const modelId = o?.userData.modelId;
    let normal = null;
    if (h.face) normal = h.face.normal.clone().transformDirection(h.object.matrixWorld);
    return { point: h.point.clone(), modelId, local: this.toLocal(modelId, h.point), normal, member: memberAt(h), distance: h.distance };
  }

  // straight up from a point on a model to the first downward-facing surface (slab soffit / beam underside)
  castUp(id, p, max = 25) {
    const m = this.models.get(id); if (!m) return null;
    const rc = new THREE.Raycaster(p.clone().add(new THREE.Vector3(0, 0.03, 0)), new THREE.Vector3(0, 1, 0), 0, max);
    rc.params.Points.threshold = 0.05;
    const objs = []; m.outer.traverse(o => { if ((o.isMesh || o.isPoints) && !o.userData.noPick) objs.push(o); });
    // scanned / surface models often have one-sided faces whose normal can point either way: test both sides
    const sides = []; objs.forEach(o => { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(mt => { if (mt && mt.side !== THREE.DoubleSide) { sides.push([mt, mt.side]); mt.side = THREE.DoubleSide; } }); });
    let hits; try { hits = rc.intersectObjects(objs, false); } finally { sides.forEach(([mt, sd]) => { mt.side = sd; }); }
    const h = hits.find(x => x.distance >= 0.08);
    return h ? { point: h.point.clone(), local: this.toLocal(id, h.point), member: memberAt(h) } : null;
  }

  // ------------------------------------------------------------ pointer (click vs drag), dbl-click, pin dragging
  bindPointer() {
    let down = null;
    this.canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now(), n: (down?.n || 0) }; });
    this.canvas.addEventListener('pointerup', (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (moved < 6 && performance.now() - down.t < 600 && e.button === 0) this.o.onClick?.(e);
      down = null;
    });
    this.canvas.addEventListener('dblclick', (e) => this.o.onDblClick?.(e));
    this.canvas.addEventListener('pointermove', (e) => { if (!this.moving && !down) this.o.onHover?.(e); });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    // dragging pins / vertices (HTML elements)
    this.pinLayer.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('[data-pin],[data-vx]');
      if (!el) return;
      e.stopPropagation();
      const id = el.dataset.pin || el.dataset.vid, vi = el.dataset.vx != null ? +el.dataset.vx : null;
      const start = { x: e.clientX, y: e.clientY }; let dragging = false;
      el.setPointerCapture(e.pointerId);
      const move = (ev) => {
        if (!dragging && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 5 && this.o.canDrag?.(id, vi)) { dragging = true; this.controls.enabled = false; el.classList.add('drag'); }
        if (dragging) { el.style.pointerEvents = 'none'; const hit = this.pick(ev.clientX, ev.clientY); el.style.pointerEvents = ''; if (hit) this.o.onDrag?.(id, vi, hit, false); }
      };
      const up = (ev) => {
        el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
        this.controls.enabled = true; el.classList.remove('drag');
        if (dragging) { el.style.pointerEvents = 'none'; const hit = this.pick(ev.clientX, ev.clientY); el.style.pointerEvents = ''; this.o.onDrag?.(id, vi, hit, true); }
        else if (vi == null) this.o.onPinClick?.(id, ev);
      };
      el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    });
  }

  // ------------------------------------------------------------ pins + areas
  // item: { id, floorId (model), shape, pts (model frame), label, color, kind:'defect'|'test', sel, faded }
  // crack-only view: a bright core with a soft glow, no pin / number
  neonLine(pw, color) {
    const base = new THREE.Color(color || '#ffe600');
    const mats = [[0.006, new THREE.MeshBasicMaterial({ color: base.clone().lerp(new THREE.Color(0xffffff), 0.4), depthWrite: false })],
      [0.016, new THREE.MeshBasicMaterial({ color: base, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false })],
      [0.035, new THREE.MeshBasicMaterial({ color: base, transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending, depthWrite: false })]];
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 1; i < pw.length; i++) {
      const A = pw[i - 1], B = pw[i], L = A.distanceTo(B); if (L < 1e-5) continue;
      for (const [r, m] of mats) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 8, 1, true), m);
        c.position.copy(A).add(B).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(up, B.clone().sub(A).normalize()); c.renderOrder = 4; this.areaRoot.add(c);
        const s = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), m); s.position.copy(B); s.renderOrder = 4; this.areaRoot.add(s);
      }
    }
    // thin always-on-top line so a crack stays visible from far away
    const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pw), new THREE.LineBasicMaterial({ color: base, depthTest: false }));
    ln.renderOrder = 5; this.areaRoot.add(ln);
  }
  setItems(items, other = []) {
    this.items = items; this.other = other;
    // areas
    this.areaRoot.clear();
    for (const it of [...other.map(x => ({ ...x, faded: true })), ...items]) {
      if (it.shape === 'point' || !this.models.has(it.floorId) || !this.models.get(it.floorId).outer.visible) continue;
      const pw = it.pts.map(p => this.toWorld(it.floorId, p));
      const col = new THREE.Color(it.color);
      if (it.shape === 'line' && it.bare) { this.neonLine(pw, it.color); continue; }
      if (it.shape === 'line') {
        const lg = new THREE.BufferGeometry().setFromPoints(pw);
        const ln = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: it.faded ? 0.3 : 1, depthTest: false }));
        ln.renderOrder = 3; this.areaRoot.add(ln);
        continue;
      }
      if (pw.length >= 3) {
        const fill = new THREE.Mesh(triangulate(pw), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: it.faded ? 0.12 : it.sel ? 0.45 : 0.32, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
        fill.renderOrder = 2; this.areaRoot.add(fill);
      }
      const lg = new THREE.BufferGeometry().setFromPoints([...pw, pw[0]]);
      const ln = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: it.sel ? 0x1f3a5f : col, transparent: true, opacity: it.faded ? 0.35 : 1, depthTest: false }));
      ln.renderOrder = 3; this.areaRoot.add(ln);
    }
    // pin elements
    const keep = new Set();
    const all = [...other.map(x => ({ ...x, faded: true })), ...items].filter(it => !it.bare && !it.nopin);
    for (const it of all) {
      const key = (it.faded ? 'o:' : '') + it.id;
      keep.add(key);
      let el = this.pinEls.get(key);
      if (!el) { el = document.createElement('div'); this.pinLayer.appendChild(el); this.pinEls.set(key, el); }
      const shapeCls = it.kind === 'test' ? 'tst' : it.shape === 'point' ? 'pt' : 'ar';
      el.className = `pin3d ${shapeCls}${it.sel ? ' sel' : ''}${it.faded ? ' faded' : ''}${it.noLabel ? ' nolabel' : ''}${it.over ? ' over' : ''}`;
      el.style.setProperty('--c', it.color); el.style.setProperty('--t', it.textColor || '#fff');
      el.innerHTML = it.kind === 'test' ? `<i></i>${it.noLabel ? '' : `<b>${escHtml(it.label)}</b>`}` : `<span>${it.noLabel ? '' : escHtml(it.label)}</span>`;
      if (it.faded) delete el.dataset.pin; else el.dataset.pin = it.id;
      const vis = this.models.get(it.floorId)?.outer.visible;
      el._w = vis && it.pts?.length ? this.toWorld(it.floorId, it.shape === 'point' ? it.pts[0] : centroid3(it.pts)) : null;
      el._occ = el._occ || false;
    }
    for (const [k, el] of this.pinEls) if (!keep.has(k)) { el.remove(); this.pinEls.delete(k); }
    // vertex handles for the selected area
    this.pinLayer.querySelectorAll('.vx3d').forEach(x => x.remove());
    const sel = items.find(i => i.sel && i.shape !== 'point' && i.editVerts);
    if (sel) sel.pts.forEach((p, i) => { const v = document.createElement('div'); v.className = 'vx3d'; v.dataset.vx = i; v.dataset.vid = sel.id; v._w = this.toWorld(sel.floorId, p); this.pinLayer.appendChild(v); });
    this.request(); this.scheduleOcclusion();
  }
  layoutPins() {
    const w = this.host.clientWidth, h = this.host.clientHeight, v = new THREE.Vector3();
    const place = (el) => {
      if (!el._w || !this.inCut(el._w.y, 0.05)) { el.style.display = 'none'; return; }
      v.copy(el._w).project(this.camera);
      if (v.z > 1 || v.z < -1) { el.style.display = 'none'; return; }
      el.style.display = '';
      el.style.transform = `translate(${(v.x + 1) / 2 * w}px, ${(1 - v.y) / 2 * h}px)`;
      el.classList.toggle('occ', !!el._occ);
    };
    this.pinEls.forEach(place);
    (this.mlabEls || []).forEach(el => {
      if (!el._w || !this.models.get(el._mid)?.outer.visible) { el.style.display = 'none'; return; }
      v.copy(el._w).project(this.camera);
      if (v.z > 1 || v.z < -1) { el.style.display = 'none'; return; }
      const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h;
      el.style.display = x < -40 || x > w + 40 || y > h + 10 ? 'none' : '';
      el.style.transform = `translate(${Math.max(60, Math.min(w - 60, x))}px, ${Math.max(36, y)}px)`;
    });
    (this.lmkEls || []).forEach(el => {
      if (el._l.modelId !== this.lmkFocus || !this.models.get(el._l.modelId)?.outer.visible) { el.style.display = 'none'; return; }
      el._w = this.toWorld(el._l.modelId, el._l.p); place(el);
    });
    this.pinLayer.querySelectorAll('.vx3d').forEach(place);
    this.draftEls?.forEach(place);
  }
  scheduleOcclusion() { clearTimeout(this.occT); this.occT = setTimeout(() => this.occlusion(), 180); }
  occlusion() {
    if (this.dead || this.moving) return;
    const objs = this.pickables().filter(o => !o.isPoints);
    if (!objs.length || this.pinEls.size > 400) { this.pinEls.forEach(el => { el._occ = false; }); this.request(); return; }
    const ray = new THREE.Raycaster(), cam = this.camera.position;
    this.pinEls.forEach(el => {
      if (!el._w) return;
      const d = el._w.distanceTo(cam);
      ray.set(cam, el._w.clone().sub(cam).normalize()); ray.far = d;
      const hit = ray.intersectObjects(objs, false).find(x => this.inCut(x.point.y));
      el._occ = !!hit && hit.distance < d - Math.max(0.08, d * 0.01);
    });
    this.request();
  }

  // ------------------------------------------------------------ drafts (drawing an area / pending point)
  // pts: world vectors
  setDraft(pts = [], { closed = false, hover = null, color = '#ff5a4e' } = {}) {
    this.draftRoot.clear();
    this.draftEls?.forEach(e => e.remove()); this.draftEls = [];
    const all = hover ? [...pts, hover] : pts;
    if (all.length >= 2) {
      const lg = new THREE.BufferGeometry().setFromPoints(closed ? [...all, all[0]] : all);
      const ln = new THREE.Line(lg, new THREE.LineDashedMaterial({ color, dashSize: 0.15, gapSize: 0.08, depthTest: false }));
      ln.computeLineDistances(); ln.renderOrder = 4; this.draftRoot.add(ln);
    }
    if (all.length >= 3 && closed) {
      const f = new THREE.Mesh(triangulate(all), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }));
      this.draftRoot.add(f);
    }
    pts.forEach((p, i) => { const d = document.createElement('div'); d.className = 'dft3d' + (i === 0 ? ' first' : ''); d._w = p; this.pinLayer.appendChild(d); this.draftEls.push(d); });
    this.request();
  }
  screenOf(world) {
    const v = world.clone().project(this.camera);
    return { x: (v.x + 1) / 2 * this.host.clientWidth, y: (1 - v.y) / 2 * this.host.clientHeight };
  }

  // ------------------------------------------------------------ snapshot (for exports): renders a view with pins drawn on top
  // camera that frames a box for a given picture aspect (no animation)
  camFit(box, kind = 'iso', aspect = 1.5) {
    const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).length() || 10;
    const fov = this.camera.fov * Math.PI / 180, fit = (size / 2) / Math.tan(fov / 2) * (aspect < 1 ? 1.15 / aspect : 1.05);
    const dir = { iso: [1, 0.8, 1.15], top: [0, 1, 0.0001], front: [0, 0.12, 1], side: [1, 0.12, 0] }[kind] || [1, 0.8, 1.15];
    return { p: arr(c.clone().add(new THREE.Vector3(...dir).normalize().multiplyScalar(fit))), t: arr(c) };
  }
  modelBox(id) { const m = this.models.get(id); const b = new THREE.Box3(); if (m) { const v = m.outer.visible; m.outer.visible = true; b.expandByObject(m.inner); m.outer.visible = v; } return b; }
  async snapshot({ cam = null, w = 1600, h = 1000, items = null, only = null, markerScale = 1, lmkModels = null, callout = null } = {}) {
    const co = callout || { mode: 'one', color: '#000000' };
    const oldCam = this.getCam(), r = this.renderer;
    const vis = new Map(); if (only) this.models.forEach((m, id) => { vis.set(id, m.outer.visible); m.outer.visible = only.includes(id); });
    const oldNear = this.camera.near, oldFar = this.camera.far;
    if (cam) { const d = V3(cam.p).distanceTo(V3(cam.t)); this.camera.near = Math.max(0.01, d / 2000); this.camera.far = Math.max(oldFar, d * 20 + 100); }
    const oldSize = new THREE.Vector2(); r.getSize(oldSize); const oldPR = r.getPixelRatio();
    r.setPixelRatio(1); r.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (cam) { this.camera.position.copy(V3(cam.p)); this.controls.target.copy(V3(cam.t)); this.camera.lookAt(this.controls.target); }
    this.camera.updateMatrixWorld();
    r.render(this.scene, this.camera);
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const k = out.getContext('2d');
    k.fillStyle = '#eef1f6'; k.fillRect(0, 0, w, h);
    k.drawImage(this.canvas, 0, 0, w, h);
    const v = new THREE.Vector3();
    // surroundings tags (drawn under the pins)
    const lmkOf = lmkModels || only || [this.lmkFocus];
    for (const l of this.lmk || []) {
      if (!lmkOf.includes(l.modelId) || !this.models.get(l.modelId)?.outer.visible) continue;
      v.copy(this.toWorld(l.modelId, l.p)).project(this.camera);
      if (v.z > 1 || Math.abs(v.x) > 1.02 || Math.abs(v.y) > 1.02) continue;
      const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h, fs = Math.round(Math.min(h, w * 0.75) / 48 * markerScale);
      k.font = `600 ${fs}px Sarabun, sans-serif`;
      const tw = k.measureText(l.text).width + fs * 1.1, th = fs * 1.7, ty = y - fs * 0.7 - th;
      k.fillStyle = '#334155'; k.beginPath(); k.arc(x, y, fs * 0.28, 0, Math.PI * 2); k.fill();
      k.strokeStyle = '#334155'; k.lineWidth = Math.max(1.5, fs / 10); k.beginPath(); k.moveTo(x, y); k.lineTo(x, ty + th); k.stroke();
      const bx = Math.max(2, Math.min(w - tw - 2, x - tw / 2));
      k.fillStyle = 'rgba(255,255,255,.95)'; k.strokeStyle = '#334155'; k.lineWidth = Math.max(1.5, fs / 12);
      k.beginPath(); k.roundRect(bx, ty, tw, th, 5); k.fill(); k.stroke();
      k.fillStyle = '#1e293b'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(l.text, bx + tw / 2, ty + th / 2 + 1);
    }
    // pins: tags set out at the left / right edges with an arrow to the pinned spot, so no tag covers a member
    const marks = [];
    for (const it of items || this.items) {
      if (!it.pts?.length || !this.models.get(it.floorId)?.outer.visible) continue;
      v.copy(this.toWorld(it.floorId, it.shape === 'point' ? it.pts[0] : it.shape === 'line' ? midAlong(it.pts) : centroid3(it.pts)));
      if (!this.inCut(v.y, 0.05)) continue;
      v.project(this.camera);
      if (v.z > 1 || Math.abs(v.x) > 1.02 || Math.abs(v.y) > 1.02) continue;
      marks.push({ it, x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h });
    }
    if (marks.length && co.mode === 'none') {
      // tags on the pins themselves
      for (const m of marks) {
        const it = m.it, fs = Math.round(Math.min(h, w * 0.75) / 42 * markerScale);
        k.font = `700 ${fs}px Sarabun, sans-serif`;
        const tw = Math.max(fs * 1.9, k.measureText(it.label).width + fs * 0.9), th = fs * 1.75;
        k.fillStyle = it.color; k.strokeStyle = it.sel ? '#1f3a5f' : '#fff'; k.lineWidth = it.sel ? 4 : 2.5;
        k.beginPath(); k.roundRect(m.x - tw / 2, m.y - th / 2, tw, th, it.shape === 'point' && it.kind !== 'test' ? th / 2 : 6); k.fill(); k.stroke();
        if (it.over) overFrame(k, m.x, m.y, tw, th, fs);
        k.fillStyle = it.textColor || '#fff'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(it.label, m.x, m.y + 1);
      }
    } else if (marks.length) {
      const pad = Math.round(Math.min(w, h) * 0.02);
      let fs = Math.round(Math.min(h, w * 0.75) / 42 * markerScale);
      // where the visible model sits in the picture: tag columns go just beside it
      let bx0 = w, bx1 = 0; const cv = new THREE.Vector3();
      this.models.forEach((mm, id) => {
        if (!mm.outer.visible) return; const bb = new THREE.Box3().expandByObject(mm.inner); if (bb.isEmpty()) return;
        for (let i = 0; i < 8; i++) { cv.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).project(this.camera); if (cv.z > 1) continue; const sx = (cv.x + 1) / 2 * w; bx0 = Math.min(bx0, sx); bx1 = Math.max(bx1, sx); }
      });
      const sides = { L: [], R: [] };
      const zone = fs * 4.5;   // a pin closer than this to an edge gets its tag on the other side
      marks.forEach(m => { let s = m.x < w / 2 ? 'L' : 'R'; if (s === 'L' && m.x < pad + zone) s = 'R'; else if (s === 'R' && m.x > w - pad - zone) s = 'L'; sides[s].push(m); });
      // keep the two columns roughly balanced when one is crowded
      const cap = () => Math.floor((h - 2 * pad) / (fs * 1.75 * 1.3));
      while (Math.abs(sides.L.length - sides.R.length) > 1 && Math.max(sides.L.length, sides.R.length) > cap()) {
        const [from, to] = sides.L.length > sides.R.length ? ['L', 'R'] : ['R', 'L'];
        sides[from].sort((a, b) => (from === 'L' ? a.x - b.x : b.x - a.x)); sides[to].push(sides[from].pop());
      }
      const most = Math.max(sides.L.length, sides.R.length);
      fs = Math.max(10, Math.min(fs, Math.floor((h - 2 * pad) / (most * 1.75 * 1.3))));
      const th = fs * 1.75, gap = th * 0.3;
      k.font = `700 ${fs}px Sarabun, sans-serif`;
      const twOf = (m) => Math.max(fs * 1.9, k.measureText(m.it.label).width + fs * 0.9);
      for (const [side, list] of Object.entries(sides)) {
        if (!list.length) continue;
        list.sort((a, b) => a.y - b.y);
        // spread the tags down the column near their own height, never overlapping
        const ys = list.map(m => Math.min(Math.max(m.y, pad + th / 2), h - pad - th / 2));
        for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + th + gap);
        const over = ys[ys.length - 1] - (h - pad - th / 2);
        if (over > 0) { ys[ys.length - 1] -= over; for (let i = ys.length - 2; i >= 0; i--) ys[i] = Math.min(ys[i], ys[i + 1] - th - gap); }
        const colW = Math.max(...list.map(twOf)), gapM = fs * 1.5;
        // column edge next to the model when there is room, else at the picture edge
        const cL = Math.max(pad + colW, Math.min(bx0 - gapM, w / 2 - gapM)), cR = Math.min(w - pad - colW, Math.max(bx1 + gapM, w / 2 + gapM));
        list.forEach((m, i) => {
          const it = m.it, tw = twOf(m), ty = ys[i];
          const tx = side === 'L' ? cL - tw / 2 : cR + tw / 2;
          const ex = side === 'L' ? tx + tw / 2 : tx - tw / 2;   // tag edge the leader starts from
          const ang = Math.atan2(m.y - ty, m.x - ex), ah = Math.max(7, fs * 0.55), lw = Math.max(1.5, fs / 11);
          const endX = m.x - Math.cos(ang) * fs * 0.32, endY = m.y - Math.sin(ang) * fs * 0.32;
          // leader with a light halo so it reads over the model
          k.lineCap = 'round';
          k.strokeStyle = 'rgba(255,255,255,.9)'; k.lineWidth = lw + 3; k.beginPath(); k.moveTo(ex, ty); k.lineTo(endX, endY); k.stroke();
          const ac = co.mode === 'tag' ? it.color : (co.color || '#000000');
          k.strokeStyle = ac; k.lineWidth = lw; k.beginPath(); k.moveTo(ex, ty); k.lineTo(endX, endY); k.stroke();
          // arrow head at the pinned spot
          k.fillStyle = ac; k.strokeStyle = '#fff'; k.lineWidth = 1.5;
          k.beginPath(); k.moveTo(endX, endY);
          k.lineTo(endX - ah * Math.cos(ang - 0.42), endY - ah * Math.sin(ang - 0.42));
          k.lineTo(endX - ah * Math.cos(ang + 0.42), endY - ah * Math.sin(ang + 0.42)); k.closePath(); k.fill(); k.stroke();
          k.beginPath(); k.arc(m.x, m.y, Math.max(3, fs * 0.2), 0, Math.PI * 2); k.fillStyle = it.color; k.fill(); k.strokeStyle = '#fff'; k.lineWidth = 1.5; k.stroke();
          // the tag
          k.fillStyle = it.color; k.strokeStyle = it.sel ? '#1f3a5f' : '#fff'; k.lineWidth = it.sel ? 3 : 2.5;
          k.beginPath(); k.roundRect(tx - tw / 2, ty - th / 2, tw, th, it.shape === 'point' && it.kind !== 'test' ? th / 2 : 6); k.fill(); k.stroke();
          if (it.over) overFrame(k, tx, ty, tw, th, fs);
          k.fillStyle = it.textColor || '#fff'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(it.label, tx, ty + 1);
        });
      }
    }
    // restore
    vis.forEach((v, id) => { this.models.get(id).outer.visible = v; });
    this.camera.near = oldNear; this.camera.far = oldFar;
    r.setPixelRatio(oldPR); r.setSize(oldSize.x, oldSize.y, false);
    this.camera.aspect = oldSize.x / oldSize.y; this.camera.updateProjectionMatrix();
    this.setCam(oldCam, false);
    return out;
  }
}

// point half way along a polyline (a tag arrow lands on the crack itself, not beside a curved one)
// dashed frame around a tag = overhead (slab soffit / beam underside), as in the 2D plans
function overFrame(k, x, y, tw, th, fs) {
  const g = Math.max(3, fs * 0.22);
  k.save(); k.setLineDash([Math.max(3, fs * 0.25), Math.max(2, fs * 0.18)]); k.lineWidth = Math.max(1.5, fs / 12); k.strokeStyle = '#1f3a5f';
  k.beginPath(); k.roundRect(x - tw / 2 - g, y - th / 2 - g, tw + 2 * g, th + 2 * g, 6 + g); k.stroke(); k.restore();
}
function midAlong(pts) {
  if (pts.length < 2) return pts[0];
  const L = []; let tot = 0;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); L.push(d); tot += d; }
  let need = tot / 2;
  for (let i = 0; i < L.length; i++) { if (need <= L[i] || i === L.length - 1) { const f = L[i] ? Math.min(1, need / L[i]) : 0; return pts[i].map((v, j) => v + (pts[i + 1][j] - v) * f); } need -= L[i]; }
  return pts[0];
}
function escHtml(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
