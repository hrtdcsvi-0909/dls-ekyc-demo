// Local storage for the demo (IndexedDB). Nothing leaves the device.
const DB_NAME = "dls-demo-v2";
const DB_VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("licensees")) db.createObjectStore("licensees", { keyPath: "licenceNo" });
      for (const s of ["applications", "bookings", "staff", "violations"]) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: "id" });
      if (!db.objectStoreNames.contains("audit")) db.createObjectStore("audit", { keyPath: "id", autoIncrement: true });
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function tx(store, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error);
  }));
}

export const db = {
  put: (store, obj) => tx(store, "readwrite", s => s.put(obj)),
  get: (store, key) => tx(store, "readonly", s => s.get(key)),
  all: (store) => tx(store, "readonly", s => s.getAll()),
  del: (store, key) => tx(store, "readwrite", s => s.delete(key)),
  clear: (store) => tx(store, "readwrite", s => s.clear()),
};

export async function audit(actor, action, result, details = {}) {
  const { todayIso } = await import("./ui.js");
  const entry = { ts: new Date().toISOString(), demoDate: todayIso(), actor, action, result, ...details };
  await db.put("audit", entry);
  return entry;
}

export async function resetAll() {
  for (const s of ["licensees", "applications", "bookings", "staff", "violations", "audit"]) await db.clear(s);
}
