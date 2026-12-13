// On-device storage for the phone app. IndexedDB, one document per block.
//
// Eight weeks of logs is a few hundred rows, so the whole block is read into
// memory once and written back on change. That keeps the data layer tiny and lets
// core/ work on a plain snapshot, exactly as it does against SQLite on the PC.

const DB_NAME = 'fitness-coach';
const DB_VERSION = 1;
const STORE = 'state';
const DOC_KEY = 'active';

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB unavailable'));
    req.onblocked = () => reject(new Error('IndexedDB blocked by another tab'));
  });
  return dbPromise;
}

function tx(mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const store = t.objectStore(STORE);
        let result;
        try {
          result = fn(store);
        } catch (e) {
          reject(e);
          return;
        }
        t.oncomplete = () => resolve(result && result.result !== undefined ? result.result : result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error || new Error('transaction aborted'));
      }),
  );
}

export const emptyDoc = () => ({
  block: null,
  sessions: [],
  cardio: [],
  checkins: [],
  tests: [],
  states: [],
  // Swaps, additions and removals you made to a session. See core/engine.mjs
  // sessionExercises(): the plan stays the plan, these are the changes to it.
  custom: [],
  // Exercise lists loaded from the user's own program file (core/rx-lists.mjs).
  // They are not part of the app, so they are kept here, with the logs.
  programs: {},
  settings: {},
  seq: 1,
  savedAt: null,
});

let cache = null;
let writeChain = Promise.resolve();

/** Read the whole block document. Cached after the first read. */
export async function load() {
  if (cache) return cache;
  let stored = null;
  try {
    stored = await tx('readonly', (s) => s.get(DOC_KEY));
  } catch (e) {
    // No IndexedDB (private mode, file://, storage blocked). Fall back to
    // localStorage so a session is still loggable, and say so loudly.
    stored = readFallback();
    if (stored === null) storageWarning = e.message;
  }
  cache = stored && typeof stored === 'object' ? { ...emptyDoc(), ...stored } : emptyDoc();
  return cache;
}

/** Persist the in-memory document. Writes are serialised so none overtake another. */
export function save() {
  const doc = cache;
  if (!doc) return Promise.resolve();
  doc.savedAt = new Date().toISOString();
  writeChain = writeChain.then(
    () => tx('readwrite', (s) => s.put(structuredClone(doc), DOC_KEY)).catch(() => writeFallback(doc)),
    () => {},
  );
  return writeChain;
}

/** Mutate the document and persist. `fn` receives the live doc. */
export async function update(fn) {
  const doc = await load();
  const out = fn(doc);
  await save();
  return out;
}

export async function nextId() {
  const doc = await load();
  return doc.seq++;
}

// ---- localStorage fallback, for when IndexedDB is unavailable ----

const LS_KEY = 'fitness-coach:doc';
export let storageWarning = null;

function readFallback() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeFallback(doc) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(doc));
    storageWarning = 'Saving to browser storage, not the database — export your data regularly.';
  } catch {
    storageWarning = 'This browser is not letting the app save. Export after every session.';
  }
}

/** True once something has actually been written and read back. */
export async function verifyPersistence() {
  try {
    await tx('readwrite', (s) => s.put({ probe: true }, '__probe'));
    const back = await tx('readonly', (s) => s.get('__probe'));
    await tx('readwrite', (s) => s.delete('__probe'));
    return !!(back && back.probe);
  } catch {
    return false;
  }
}

/** Ask the browser not to evict our data when storage runs low. */
export async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch { /* not supported */ }
  return false;
}

export async function exportDoc() {
  const doc = await load();
  return { exportedAt: new Date().toISOString(), app: 'fitness-coach', version: 1, ...doc };
}

/** Replace everything with an imported file. Returns a short description. */
export async function importDoc(incoming) {
  if (!incoming || typeof incoming !== 'object') throw new Error('Not a valid export file.');
  if (!('sessions' in incoming) || !('block' in incoming)) throw new Error('That file is not a Fitness Coach export.');
  const doc = { ...emptyDoc(), ...incoming };
  // A backup made before program files existed says nothing about them:
  // restoring it must not throw away the lists already on this device.
  if (!('programs' in incoming) && cache?.programs) doc.programs = cache.programs;
  delete doc.exportedAt;
  delete doc.app;
  delete doc.version;
  // Keep the id counter ahead of anything in the file.
  const ids = [
    ...doc.sessions.flatMap((s) => [s.id, ...(s.sets ?? []).map((r) => r.id)]),
    ...doc.cardio.map((c) => c.id),
    ...doc.checkins.map((c) => c.id),
    ...doc.tests.map((t) => t.id),
  ].filter((n) => typeof n === 'number');
  doc.seq = Math.max(doc.seq || 1, ids.length ? Math.max(...ids) + 1 : 1);
  cache = doc;
  await save();
  return `${doc.sessions.length} sessions, ${doc.cardio.length} cardio, ${doc.checkins.length} check-ins`;
}

export async function wipe() {
  cache = emptyDoc();
  await save();
}
