// store.js — settings in localStorage, chats in IndexedDB (they hold blobs)
const SETTINGS_KEY = 'oqool.settings.v1';

export const DEFAULT_SETTINGS = {
  models: [],        // [{id,label,kind,base,model,key,preset}]
  selected: [],      // model ids picked for the next message
  system: '',
  onboarded: false,
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const s = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...s, models: Array.isArray(s.models) ? s.models : [] };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch (e) {
    console.warn('settings save failed', e);
  }
}

/* ---------- chats ---------- */
const DB_NAME = 'oqool-db';
const DB_VER = 1;
let dbp = null;

function openDB() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('chats')) {
        db.createObjectStore('chats', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

async function tx(mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction('chats', mode);
    const store = t.objectStore('chats');
    let result;
    try {
      result = fn(store);
    } catch (e) {
      reject(e);
      return;
    }
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export async function listChats() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction('chats', 'readonly');
    const req = t.objectStore('chats').getAll();
    req.onsuccess = () => {
      const all = req.result || [];
      all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      resolve(all);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getChat(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction('chats', 'readonly').objectStore('chats').get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function putChat(chat) {
  return tx('readwrite', (store) => store.put(chat));
}

export async function deleteChat(id) {
  return tx('readwrite', (store) => store.delete(id));
}

export async function clearChats() {
  return tx('readwrite', (store) => store.clear());
}
