/**
 * IndexedDB Storage + Settings + JSON Backup/Restore
 */

const DB_NAME = 'worddeck_db';
const DB_VERSION = 1;
const SETTINGS_KEY = 'worddeck_settings';

export const DEFAULT_SETTINGS = {
  dailyNewLimit: 20,
  dailyReviewLimit: 200,
  cardOrder: 'random', // 'random' | 'alphabetical'
  ttsAutoPlay: false,
  ttsAccent: 'en-US',
  ttsRate: 1.0,
  focusTimerSec: 0,
  theme: 'system' // 'system' | 'light' | 'dark'
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore quota errors
  }
}

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('progress')) {
        db.createObjectStore('progress', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('notes')) {
        db.createObjectStore('notes', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('dailyLogs')) {
        db.createObjectStore('dailyLogs', { keyPath: 'date' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getAllFromStore(storeName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function putInStore(storeName, value) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteFromStore(storeName, key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadAllProgress() {
  const rows = await getAllFromStore('progress');
  const map = new Map();
  for (const r of rows) {
    map.set(r.id, r);
  }
  return map;
}

export async function saveCardProgress(card) {
  return putInStore('progress', card);
}

export async function deleteCardProgress(id) {
  return deleteFromStore('progress', id);
}

export async function loadAllNotes() {
  const rows = await getAllFromStore('notes');
  const map = new Map();
  for (const r of rows) {
    map.set(r.id, r);
  }
  return map;
}

export async function saveNote(id, text) {
  const trimmed = (text || '').trim();
  if (!trimmed) {
    await deleteFromStore('notes', id);
    return null;
  }
  const obj = { id, text: trimmed, updatedAt: Date.now() };
  await putInStore('notes', obj);
  return obj;
}

export async function loadAllDailyLogs() {
  const rows = await getAllFromStore('dailyLogs');
  const map = new Map();
  for (const r of rows) {
    map.set(r.date, r);
  }
  return map;
}

export async function saveDailyLog(logObj) {
  return putInStore('dailyLogs', logObj);
}

export async function exportBackup() {
  const [progress, notes, dailyLogs] = await Promise.all([
    getAllFromStore('progress'),
    getAllFromStore('notes'),
    getAllFromStore('dailyLogs')
  ]);
  return {
    app: 'WordDeck',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: loadSettings(),
    progress,
    notes,
    dailyLogs
  };
}

export async function importBackup(data) {
  if (!data || data.app !== 'WordDeck' || !Array.isArray(data.progress)) {
    throw new Error('유효한 WordDeck 백업 JSON 파일이 아닙니다.');
  }
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['progress', 'notes', 'dailyLogs'], 'readwrite');
    const pStore = tx.objectStore('progress');
    const nStore = tx.objectStore('notes');
    const dStore = tx.objectStore('dailyLogs');

    pStore.clear();
    nStore.clear();
    dStore.clear();

    for (const p of data.progress) pStore.put(p);
    if (Array.isArray(data.notes)) {
      for (const n of data.notes) nStore.put(n);
    }
    if (Array.isArray(data.dailyLogs)) {
      for (const d of data.dailyLogs) dStore.put(d);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  if (data.settings && typeof data.settings === 'object') {
    saveSettings({ ...DEFAULT_SETTINGS, ...data.settings });
  }
}

export async function clearAllData() {
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['progress', 'notes', 'dailyLogs', 'meta'], 'readwrite');
    tx.objectStore('progress').clear();
    tx.objectStore('notes').clear();
    tx.objectStore('dailyLogs').clear();
    tx.objectStore('meta').clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
