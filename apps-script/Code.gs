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
  const r = root_();
  const it = r.getFoldersByName(name);
  return it.hasNext() ? it.next() : r.createFolder(name);
}
function readJson_(folder, name) {
  const it = folder.getFilesByName(name);
  if (!it.hasNext()) return null;
  return JSON.parse(it.next().getBlob().getDataAsString('UTF-8'));
}
function writeJson_(folder, name, obj) {
  const s = JSON.stringify(obj);
  const it = folder.getFilesByName(name);
  if (it.hasNext()) it.next().setContent(s);
  else folder.createFile(name, s, MimeType.PLAIN_TEXT);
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

// ------------------------------------------------------------------ read (anyone)
function doGet(e) {
  try {
    const p = e.parameter || {};
    switch (p.action) {
      case 'ping': return out_({ ok: true, app: 'inspect-recorder-3d' });
      case 'index': return out_(index_());
      case 'version': {
        const ent = index_().projects[p.id];
        return out_({ version: ent ? ent.version : null });
      }
      case 'project': {
        const pf = readJson_(sub_('projects'), projFile_(p.id));
        return out_(pf || { missing: true });
      }
      case 'blob': {
        const it = sub_('blobs').getFilesByName(p.id);
        if (!it.hasNext()) return out_({ missing: true });
        const b = it.next().getBlob();
        return out_({ mime: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) });
      }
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
