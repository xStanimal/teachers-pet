/* =========================================================
   Datenformat und Zusammenführen beim Sync (vor app.js geladen)
   - STATE_SCHEMA_VERSION + migrateState: eine Stelle, die alte Stände auf das aktuelle Format bringt
     (beim Laden, beim Import einer Sicherung, beim Wiederherstellen und beim Abholen aus der Cloud).
   - syncMerge3: Drei-Wege-Zusammenführung von Basis (letzter gemeinsamer Stand), diesem Gerät und der Cloud.
   - Sync-Basis: der zuletzt mit der Cloud abgeglichene Stand, nur lokal in IndexedDB (nie in der Cloud).
   ========================================================= */

/* Bei jeder Formatänderung hochzählen und in migrateState einen Schritt ergänzen.
   Ältere App-Fassungen (z. B. ein noch offener Tab) überschreiben einen neueren Stand nie. */
const STATE_SCHEMA_VERSION = 1;

/* Bringt einen gelesenen Stand auf STATE_SCHEMA_VERSION. Gibt null zurück, wenn es kein Stand der App ist.
   Stände aus einer neueren App-Fassung bleiben unverändert (Prüfung über stateIsFromNewerApp). */
function migrateState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const s = raw;
  const v = Number(s.schemaVersion) || 0;
  if (v > STATE_SCHEMA_VERSION) return s;
  // 0 → 1: Sammlungen sicher als Listen, Versionsnummer setzen (Module normalisieren ihre Teile weiter beim Lesen)
  if (v < 1) {
    ['courses', 'timetable', 'lessons', 'drafts'].forEach(k => { if (!Array.isArray(s[k])) s[k] = []; });
  }
  // Weitere Schritte hier anhängen: if (v < 2) { … }
  s.schemaVersion = STATE_SCHEMA_VERSION;
  return s;
}

function stateIsFromNewerApp(raw) {
  return !!raw && (Number(raw.schemaVersion) || 0) > STATE_SCHEMA_VERSION;
}

/* ---------- Drei-Wege-Zusammenführung ----------
   Regeln (rekursiv):
   - Objekte: Schlüssel für Schlüssel.
   - Listen, deren Einträge alle eine eindeutige id haben (Kurse, Schüler, Stunden, Spalten …): Eintrag für Eintrag über die id.
     Neu auf einer Seite → übernehmen. Auf einer Seite gelöscht und auf der anderen unverändert → löschen.
     Gelöscht und auf der anderen Seite geändert → die Änderung bleibt (lieber zu viel behalten als Daten verlieren).
   - Alles andere (Zahlen, Texte, Listen ohne id): Hat nur eine Seite geändert, gilt sie. Haben beide geändert, gilt der
     neuere Gesamtstand (localWins).
   Ohne Basis (erster Abgleich dieses Geräts) wird vereinigt: nichts wird gelöscht, bei Unterschieden gilt der neuere Stand. */
const SYNC_MERGE_SKIP_KEYS = new Set(['updatedAt', 'schemaVersion']);

function syncDeepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!syncDeepEqual(a[i], b[i])) return false;
    return true;
  }
  const ka = Object.keys(a).filter(k => a[k] !== undefined);
  const kb = Object.keys(b).filter(k => b[k] !== undefined);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!Object.prototype.hasOwnProperty.call(b, k) || !syncDeepEqual(a[k], b[k])) return false;
  return true;
}

function syncIsPlainObject(x) {
  return x !== null && typeof x === 'object' && !Array.isArray(x);
}

function syncIdList(arr) {
  if (!Array.isArray(arr) || !arr.length) return Array.isArray(arr) ? [] : null;
  const ids = [];
  const seen = new Set();
  for (const it of arr) {
    if (!syncIsPlainObject(it) || (typeof it.id !== 'string' && typeof it.id !== 'number')) return null;
    if (seen.has(it.id)) return null;
    seen.add(it.id);
    ids.push(it.id);
  }
  return ids;
}

const SYNC_ABSENT = undefined;

/* base/local/remote dürfen SYNC_ABSENT sein (Eintrag fehlt dort). hasBase = es gibt überhaupt eine Basis. */
function syncMergeValue(base, local, remote, localWins, hasBase) {
  if (syncDeepEqual(local, remote)) return local;
  if (hasBase) {
    if (syncDeepEqual(base, local)) return remote;    // nur die Cloud hat geändert
    if (syncDeepEqual(base, remote)) return local;    // nur dieses Gerät hat geändert
  } else {
    if (local === SYNC_ABSENT) return remote;          // ohne Basis: nichts löschen
    if (remote === SYNC_ABSENT) return local;
  }
  // Beide haben geändert
  if (local === SYNC_ABSENT) return remote;            // gelöscht gegen geändert: Änderung bleibt
  if (remote === SYNC_ABSENT) return local;
  if (syncIsPlainObject(local) && syncIsPlainObject(remote)) {
    return syncMergeObject(syncIsPlainObject(base) ? base : SYNC_ABSENT, local, remote, localWins, hasBase && syncIsPlainObject(base));
  }
  if (Array.isArray(local) && Array.isArray(remote)) {
    const lIds = syncIdList(local), rIds = syncIdList(remote);
    const bIds = Array.isArray(base) ? syncIdList(base) : [];
    if (lIds && rIds && bIds) return syncMergeIdList(Array.isArray(base) ? base : [], local, remote, localWins, hasBase && Array.isArray(base));
  }
  return localWins ? local : remote;
}

function syncMergeObject(base, local, remote, localWins, hasBase) {
  const out = {};
  const keys = new Set([...Object.keys(localWins ? local : remote), ...Object.keys(localWins ? remote : local)]);
  for (const k of keys) {
    if (SYNC_MERGE_SKIP_KEYS.has(k)) continue;
    const b = hasBase && base ? base[k] : SYNC_ABSENT;
    const v = syncMergeValue(b, local[k], remote[k], localWins, hasBase);
    if (v !== SYNC_ABSENT) out[k] = v;
  }
  return out;
}

function syncMergeIdList(base, local, remote, localWins, hasBase) {
  const byId = (arr) => new Map(arr.map(it => [it.id, it]));
  const bm = byId(base), lm = byId(local), rm = byId(remote);
  // Reihenfolge: die des bevorzugten Stands, Einträge nur von der anderen Seite an ihrer Stelle einfügen
  const first = localWins ? local : remote;
  const second = localWins ? remote : local;
  const order = first.map(it => it.id);
  const inOrder = new Set(order);
  second.forEach((it, i) => {
    if (inOrder.has(it.id)) return;
    // hinter den Vorgänger aus der anderen Liste setzen, sonst ans Ende
    const prev = i > 0 ? second[i - 1].id : null;
    const at = prev !== null && inOrder.has(prev) ? order.indexOf(prev) + 1 : order.length;
    order.splice(at, 0, it.id);
    inOrder.add(it.id);
  });
  const out = [];
  for (const id of order) {
    const v = syncMergeValue(hasBase ? bm.get(id) : SYNC_ABSENT, lm.get(id), rm.get(id), localWins, hasBase);
    if (v !== SYNC_ABSENT) out.push(v);
  }
  return out;
}

/* Ergebnis: zusammengeführter Stand (ohne updatedAt, den setzt der Aufrufer). */
function syncMerge3(base, local, remote, localWins) {
  const hasBase = syncIsPlainObject(base);
  const merged = syncMergeObject(hasBase ? base : SYNC_ABSENT, local || {}, remote || {}, !!localWins, hasBase);
  merged.schemaVersion = STATE_SCHEMA_VERSION;
  return merged;
}

/* ---------- Sync-Basis in IndexedDB ----------
   { userId, ts, state }: ts = updatedAt des Cloud-Stands, mit dem dieses Gerät zuletzt gleich war.
   IndexedDB statt localStorage, weil dort viel mehr Platz ist (localStorage hat rund 5 MB für alles). */
const SYNC_DB_NAME = 'notenmanager_sync_v1';
const SYNC_DB_STORE = 'base';
let syncBaseMemory = null;     // Rückfall, falls IndexedDB fehlt (z. B. privater Modus mancher Browser)

function syncOpenDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error('IndexedDB fehlt'));
    const req = indexedDB.open(SYNC_DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(SYNC_DB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function syncBaseLoad(userId) {
  try {
    const db = await syncOpenDb();
    const rec = await new Promise((resolve, reject) => {
      const r = db.transaction(SYNC_DB_STORE, 'readonly').objectStore(SYNC_DB_STORE).get('base');
      r.onsuccess = () => resolve(r.result || null);
      r.onerror = () => reject(r.error);
    });
    db.close();
    return rec && rec.userId === userId ? rec : null;
  } catch (e) {
    return syncBaseMemory && syncBaseMemory.userId === userId ? syncBaseMemory : null;
  }
}

async function syncBaseSave(userId, ts, stateObj) {
  const rec = { userId, ts, state: JSON.parse(JSON.stringify(stateObj)) };
  syncBaseMemory = rec;
  try {
    const db = await syncOpenDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(SYNC_DB_STORE, 'readwrite');
      tx.objectStore(SYNC_DB_STORE).put(rec, 'base');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (e) { /* bleibt im Speicher, beim nächsten Start ohne Basis = vereinigen */ }
}
