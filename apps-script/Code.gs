/**
 * Inspect Recorder 3D — ส่วนเก็บข้อมูลกลางบน Google Drive (โฟลเดอร์ "web app 3D")
 *
 * วิธีติดตั้ง (ทำครั้งเดียว)
 *   1) ใส่รหัสผ่านแรกใน FIRST_KEY และชื่อกำกับใน FIRST_KEY_NAME
 *   2) เลือกฟังก์ชัน setup แล้วกด Run (อนุญาตสิทธิ์ Google Drive)
 *   3) ลบรหัสใน FIRST_KEY ออกให้เป็น '' แล้วบันทึก (รหัสถูกเก็บเป็นค่า hash แล้ว)
 *   4) Deploy > New deployment > Web app   Execute as: Me  •  Who has access: Anyone
 *   5) คัดลอก Web app URL ใส่ใน js/config.js
 * รหัสเพิ่มเติม (สูงสุด 5 รหัส) เพิ่ม/ลบได้จากในแอป เมนู ⋯ → จัดการรหัสผ่าน
 * การดูข้อมูลต้องใช้รหัสของทีม ส่วนลูกค้าเข้าดูผ่าน “ลิงก์ลูกค้า” ที่เห็นได้เฉพาะโครงการเดียว (สร้าง/ยกเลิกในแอป เมนู ⋯)
 */

const FIRST_KEY = '';
const FIRST_KEY_NAME = 'รหัสที่ 1';
const ROOT_NAME = 'web app 3D';
const MAX_KEYS = 5;

// ------------------------------------------------------------------ setup
function setup() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SALT')) props.setProperty('SALT', Utilities.getUuid());
  const keys = keys_();
  if (FIRST_KEY) {
    if (!keys.some(k => k.hash === hash_(FIRST_KEY))) {
      keys.push({ id: Utilities.getUuid().slice(0, 8), name: FIRST_KEY_NAME, hash: hash_(FIRST_KEY), createdAt: Date.now() });
      saveKeys_(keys);
    }
  }
  if (!keys_().length) throw new Error('กรุณาใส่ FIRST_KEY ก่อนกด Run setup');
  const r = root_();
  Logger.log('พร้อมใช้งาน — โฟลเดอร์ข้อมูล: ' + r.getUrl() + ' • จำนวนรหัส: ' + keys_().length);
}

// ------------------------------------------------------------------ keys
function hash_(s) {
  const salt = PropertiesService.getScriptProperties().getProperty('SALT') || '';
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + s, Utilities.Charset.UTF_8);
  return b.map(x => ('0' + (x & 255).toString(16)).slice(-2)).join('');
}
function keys_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('KEYS') || '[]'); } catch (e) { return []; }
}
function saveKeys_(k) { PropertiesService.getScriptProperties().setProperty('KEYS', JSON.stringify(k)); }
function who_(key) {
  if (!key) return null;
  const h = hash_(String(key));
  return keys_().find(k => k.hash === h) || null;
}

// ------------------------------------------------------------------ helpers
function root_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('ROOT_ID');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* recreate */ } }
  const f = DriveApp.createFolder(ROOT_NAME);
  props.setProperty('ROOT_ID', f.getId());
  return f;
}
function sub_(name) {
  const props = PropertiesService.getScriptProperties();
  const k = 'D:' + name;
  const id = props.getProperty(k);
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* gone */ } }
  const r = root_();
  const it = r.getFoldersByName(name);
  const f = it.hasNext() ? it.next() : r.createFolder(name);
  props.setProperty(k, f.getId());
  return f;
}
// Drive's search by name can lag a few seconds behind a newly created file, so data files are tracked by id
// (Script Properties) — otherwise a quick second request may not "see" the file and write a duplicate.
function fileFor_(folder, name) {
  const props = PropertiesService.getScriptProperties();
  const k = 'F:' + folder.getId() + ':' + name;
  const id = props.getProperty(k);
  if (id) { try { const f = DriveApp.getFileById(id); if (!f.isTrashed()) return f; } catch (e) { /* gone */ } props.deleteProperty(k); }
  const it = folder.getFilesByName(name);
  if (!it.hasNext()) return null;
  const f = it.next();
  props.setProperty(k, f.getId());
  return f;
}
function readJson_(folder, name) {
  const f = fileFor_(folder, name);
  return f ? JSON.parse(f.getBlob().getDataAsString('UTF-8')) : null;
}
function writeJson_(folder, name, obj) {
  const s = JSON.stringify(obj);
  const f = fileFor_(folder, name);
  if (f) f.setContent(s);
  else {
    const nf = folder.createFile(name, s, MimeType.PLAIN_TEXT);
    PropertiesService.getScriptProperties().setProperty('F:' + folder.getId() + ':' + name, nf.getId());
  }
}
function trashByName_(folder, name) {
  const it = folder.getFilesByName(name);
  while (it.hasNext()) it.next().setTrashed(true);
}
function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function index_() { return readJson_(root_(), 'index.json') || { projects: {} }; }
function projFile_(id) { return 'p_' + id + '.json'; }

// ------------------------------------------------------------------ client view links
// One link = one project, view only. The token is a long random string kept in Script Properties;
// a link works until it is cancelled from the app (no expiry).
function shares_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('SHARES') || '[]'); } catch (e) { return []; }
}
function saveShares_(a) { PropertiesService.getScriptProperties().setProperty('SHARES', JSON.stringify(a)); }
function shareBy_(token) {
  if (!token || String(token).length < 40) return null;
  return shares_().find(x => x.token === String(token)) || null;
}
const SHARE_FLOOR_KEYS = ['id', 'projectId', 'name', 'format', 'unit', 'upAxis', 'tf', 'shift', 'blobIds', 'gz', 'ref', 'marks', 'levels', 'points', 'pointsShown', 'visible'];
// what a client sees: the models and the damage records only (no tests, notes, contour, survey data or names of staff)
function shareView_(pf) {
  const pr = pf.project || {};
  const floors = {}, defects = {};
  Object.keys(pf.floors || {}).forEach(id => {
    const f = pf.floors[id], o = {};
    SHARE_FLOOR_KEYS.forEach(k => { if (f[k] !== undefined) o[k] = f[k]; });
    floors[id] = o;
  });
  Object.keys(pf.defects || {}).forEach(id => {
    const d = pf.defects[id];
    if (!d || d.layer === 'test' || !floors[d.floorId]) return;
    defects[id] = { id: d.id, floorId: d.floorId, no: d.no, type: d.type, shape: d.shape, pts: d.pts, data: d.data || {}, photoIds: d.photoIds || [] };
  });
  return {
    project: { id: pr.id, name: pr.name, templates: pr.templates, floorOrder: pr.floorOrder },
    floors: floors, defects: defects, version: pf.version,
  };
}
function shareBlobOk_(sh, blobId) {
  if (!blobId) return false;
  const cache = CacheService.getScriptCache(), ck = 'sb:' + sh.id;
  let ids = null;
  try { ids = JSON.parse(cache.get(ck) || 'null'); } catch (e) { ids = null; }
  if (!ids) {
    const pf = readJson_(sub_('projects'), projFile_(sh.pid));
    if (!pf) return false;
    const v = shareView_(pf);
    ids = [];
    Object.keys(v.floors).forEach(id => (v.floors[id].blobIds || []).forEach(b => ids.push(b)));
    Object.keys(v.defects).forEach(id => (v.defects[id].photoIds || []).forEach(b => ids.push(b)));
    try { cache.put(ck, JSON.stringify(ids), 300); } catch (e) { /* too large to cache */ }
  }
  return ids.indexOf(blobId) >= 0;
}
function blobOut_(id) {
  const it = sub_('blobs').getFilesByName(id);
  if (!it.hasNext()) return out_({ missing: true });
  const b = it.next().getBlob();
  return out_({ mime: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) });
}

// ------------------------------------------------------------------ read (team password, or a client link for its one project)
function doGet(e) {
  try {
    const p = e.parameter || {};
    if (p.action === 'ping') return out_({ ok: true, app: 'inspect-recorder-3d' });
    if (p.s) {
      const sh = shareBy_(p.s);
      if (!sh) return out_({ error: 'share' });
      if (p.action === 'share') {
        const pf = readJson_(sub_('projects'), projFile_(sh.pid));
        return out_(pf && pf.project ? shareView_(pf) : { missing: true });
      }
      if (p.action === 'blob') return shareBlobOk_(sh, String(p.id || '')) ? blobOut_(String(p.id)) : out_({ error: 'share' });
      return out_({ error: 'share' });
    }
    if (!who_(p.key)) return out_({ error: 'auth' });
    switch (p.action) {
      case 'index': return out_(index_());
      case 'version': {
        const ent = index_().projects[p.id];
        return out_({ version: ent ? ent.version : null });
      }
      case 'project': {
        const pf = readJson_(sub_('projects'), projFile_(p.id));
        return out_(pf || { missing: true });
      }
      case 'blob': return blobOut_(p.id);
    }
    return out_({ error: 'unknown action' });
  } catch (err) {
    return out_({ error: String(err) });
  }
}

// ------------------------------------------------------------------ write (needs a password)
function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return out_({ error: 'bad request' }); }
  const me = who_(body.key);
  if (!me) return out_({ error: 'auth' });
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    switch (body.action) {
      case 'check': return out_({ ok: true, name: me.name, id: me.id });
      case 'ops': return out_(applyOps_(body.ops || [], me));
      case 'putBlob': {
        const folder = sub_('blobs');
        if (!folder.getFilesByName(body.id).hasNext()) {
          folder.createFile(Utilities.newBlob(Utilities.base64Decode(body.data), body.mime || 'application/octet-stream', body.id));
        }
        return out_({ ok: true });
      }
      case 'delBlobs': {
        // files are moved to the backup folder instead of being deleted at once
        const folder = sub_('blobs'), bk = sub_('backup');
        (body.ids || []).forEach(id => { const it = folder.getFilesByName(id); while (it.hasNext()) it.next().moveTo(bk); });
        return out_({ ok: true });
      }
      case 'shares': return out_({ ok: true, shares: shares_().filter(x => !body.pid || x.pid === body.pid) });
      case 'addShare': {
        const pid = String(body.pid || ''), name = String(body.name || '').trim().slice(0, 80);
        if (!pid || !index_().projects[pid]) return out_({ error: 'ไม่พบโครงการนี้ในระบบกลาง' });
        const a = shares_();
        if (a.length >= 200) return out_({ error: 'มีลิงก์ลูกค้าครบ 200 ลิงก์แล้ว ยกเลิกลิงก์ที่ไม่ใช้ก่อน' });
        const sh = { id: Utilities.getUuid().slice(0, 8), token: (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''), pid: pid, name: name || 'ลูกค้า', createdAt: Date.now(), by: me.name };
        a.push(sh); saveShares_(a);
        return out_({ ok: true, share: sh });
      }
      case 'delShare': {
        saveShares_(shares_().filter(x => x.id !== body.id));
        try { CacheService.getScriptCache().remove('sb:' + body.id); } catch (e) { /* */ }
        return out_({ ok: true });
      }
      case 'keys': return out_({ ok: true, keys: keys_().map(k => ({ id: k.id, name: k.name, createdAt: k.createdAt, me: k.id === me.id })) });
      case 'addKey': {
        const ks = keys_();
        const name = String(body.name || '').trim(), pass = String(body.pass || '');
        if (!name || pass.length < 6) return out_({ error: 'ต้องมีชื่อกำกับ และรหัสอย่างน้อย 6 ตัวอักษร' });
        if (ks.length >= MAX_KEYS) return out_({ error: 'มีรหัสครบ ' + MAX_KEYS + ' รหัสแล้ว' });
        if (ks.some(k => k.hash === hash_(pass))) return out_({ error: 'รหัสนี้มีอยู่แล้ว' });
        ks.push({ id: Utilities.getUuid().slice(0, 8), name: name, hash: hash_(pass), createdAt: Date.now(), by: me.name });
        saveKeys_(ks);
        return out_({ ok: true });
      }
      case 'delKey': {
        const ks = keys_();
        if (ks.length <= 1) return out_({ error: 'ต้องเหลืออย่างน้อย 1 รหัส' });
        if (body.id === me.id) return out_({ error: 'ลบรหัสที่กำลังใช้อยู่ไม่ได้ ให้เข้าด้วยรหัสอื่นก่อน' });
        saveKeys_(ks.filter(k => k.id !== body.id));
        return out_({ ok: true });
      }
    }
    return out_({ error: 'unknown action' });
  } catch (err) {
    return out_({ error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function summary_(pf) {
  return {
    project: pf.project,
    version: pf.version,
    counts: { floors: Object.keys(pf.floors).length, defects: Object.keys(pf.defects).length },
  };
}

function stamp_() { return Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd-HHmmss'); }

function applyOps_(ops, me) {
  const pfolder = sub_('projects');
  const idx = index_();
  const files = {}, prev = {}, deleted = {};
  const load = (pid) => {
    if (!(pid in files)) {
      files[pid] = readJson_(pfolder, projFile_(pid));
      prev[pid] = files[pid] ? files[pid].version : null;
    }
    return files[pid];
  };
  ops.forEach(op => {
    const pid = op.kind === 'project' ? op.id : op.projectId;
    if (!pid) return;
    if (op.kind === 'project' && op.op === 'del') {
      // keep a full backup of the project (data file stays restorable; files are kept in blobs/)
      const it = pfolder.getFilesByName(projFile_(pid));
      while (it.hasNext()) { const f = it.next(); f.setName('deleted_' + stamp_() + '_' + projFile_(pid)); f.moveTo(sub_('backup')); }
      PropertiesService.getScriptProperties().deleteProperty('F:' + pfolder.getId() + ':' + projFile_(pid));
      delete idx.projects[pid];
      files[pid] = null; deleted[pid] = true;
      return;
    }
    let pf = load(pid);
    if (!pf) {
      if (op.kind !== 'project' || op.op !== 'put') return; // project gone: ignore stale child ops
      pf = files[pid] = { project: null, floors: {}, defects: {}, version: 0 };
      delete deleted[pid];
    }
    const bucket = op.kind === 'project' ? null : (op.kind === 'floor' ? pf.floors : pf.defects);
    if (op.kind === 'project') pf.project = op.record;
    else if (op.op === 'put') bucket[op.id] = op.record;
    else delete bucket[op.id];
    pf.dirty = true;
  });
  const versions = {};
  Object.keys(files).forEach(pid => {
    const pf = files[pid];
    if (!pf || !pf.dirty) { if (deleted[pid]) versions[pid] = { prev: prev[pid], now: null, deleted: true }; return; }
    delete pf.dirty;
    pf.version = (pf.version || 0) + 1;
    pf.updatedBy = me.name;
    writeJson_(pfolder, projFile_(pid), pf);
    if (pf.project) idx.projects[pid] = summary_(pf);
    versions[pid] = { prev: prev[pid], now: pf.version };
  });
  writeJson_(root_(), 'index.json', idx);
  return { ok: true, versions };
}

// One-off repair: where a data file exists more than once, keep the copy with the most data / highest version,
// move the others to backup/ and remember the kept one. Run from the editor (select fixDuplicates → Run).
function fixDuplicates() {
  const props = PropertiesService.getScriptProperties();
  const fix = (folder) => {
    const seen = {};
    const it = folder.getFiles();
    while (it.hasNext()) { const f = it.next(); if (!/\.json$/.test(f.getName())) continue; (seen[f.getName()] = seen[f.getName()] || []).push(f); }
    Object.keys(seen).forEach(name => {
      const list = seen[name];
      const score = (f) => { try { const j = JSON.parse(f.getBlob().getDataAsString('UTF-8')); return (j.version || 0) * 1e6 + Object.keys(j.floors || {}).length * 1e3 + Object.keys(j.defects || j.projects || {}).length; } catch (e) { return -1; } };
      list.sort((a, b) => score(b) - score(a) || b.getLastUpdated() - a.getLastUpdated());
      props.setProperty('F:' + folder.getId() + ':' + name, list[0].getId());
      list.slice(1).forEach(f => { f.setName('dup_' + stamp_() + '_' + name); f.moveTo(sub_('backup')); });
      if (list.length > 1) Logger.log('รวมไฟล์ซ้ำ ' + name + ': เก็บ 1 จาก ' + list.length);
    });
  };
  ['projects', 'blobs', 'backup'].forEach(n => {
    const it = root_().getFoldersByName(n), all = [];
    while (it.hasNext()) all.push(it.next());
    if (all.length < 2) return;
    const keep = all[0]; props.setProperty('D:' + n, keep.getId());
    all.slice(1).forEach(d => { const fi = d.getFiles(); while (fi.hasNext()) fi.next().moveTo(keep); d.setTrashed(true); });
    Logger.log('รวมโฟลเดอร์ซ้ำ ' + n + ': ' + all.length + ' โฟลเดอร์');
  });
  fix(root_()); fix(sub_('projects'));
  // rebuild the index from the project files
  const idx = { projects: {} };
  const it = sub_('projects').getFiles();
  while (it.hasNext()) { const f = it.next(); if (!/^p_.*\.json$/.test(f.getName())) continue; const pf = JSON.parse(f.getBlob().getDataAsString('UTF-8')); if (pf.project) idx.projects[pf.project.id] = summary_(pf); }
  writeJson_(root_(), 'index.json', idx);
  Logger.log('เสร็จ — โครงการ ' + Object.keys(idx.projects).length + ' โครงการ');
}
