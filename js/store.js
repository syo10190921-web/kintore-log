// 保存層：IndexedDB（ブラウザ）/ メモリ（テスト）。起動時に全件をメモリへ読み込み、書き込みは即時反映。
import { DEFAULT_CHECKLIST } from './parser.js';

const STORES = ['days', 'workouts', 'cardio', 'photos', 'kv'];
const DB_NAME = 'kintore-log';
const DB_VER = 1;

export function idbBackend() {
  let dbp = null;
  const open = () => dbp ||= new Promise((res, rej) => {
    const rq = indexedDB.open(DB_NAME, DB_VER);
    rq.onupgradeneeded = () => {
      const db = rq.result;
      if (!db.objectStoreNames.contains('days')) db.createObjectStore('days', { keyPath: 'date' });
      if (!db.objectStoreNames.contains('workouts')) db.createObjectStore('workouts', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('cardio')) db.createObjectStore('cardio', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'key' });
    };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  });
  const tx = async (store, mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const os = t.objectStore(store);
      let out;
      Promise.resolve(fn(os)).then(v => { out = v; });
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  };
  const reqP = (rq) => new Promise((res, rej) => { rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });
  return {
    async getAll(store) { const db = await open(); return reqP(db.transaction(store).objectStore(store).getAll()); },
    async get(store, key) { const db = await open(); return reqP(db.transaction(store).objectStore(store).get(key)); },
    put(store, val) { return tx(store, 'readwrite', os => { os.put(val); }); },
    putMany(store, vals) { return tx(store, 'readwrite', os => { for (const v of vals) os.put(v); }); },
    del(store, key) { return tx(store, 'readwrite', os => { os.delete(key); }); },
    clear(store) { return tx(store, 'readwrite', os => { os.clear(); }); },
  };
}

export function memoryBackend() {
  const data = Object.fromEntries(STORES.map(s => [s, new Map()]));
  const keyOf = (s, v) => s === 'days' ? v.date : s === 'kv' ? v.key : v.id;
  const clone = (v) => structuredClone(v);
  return {
    data,
    async getAll(s) { return [...data[s].values()].map(clone); },
    async get(s, k) { const v = data[s].get(k); return v ? clone(v) : undefined; },
    async put(s, v) { data[s].set(keyOf(s, v), clone(v)); },
    async putMany(s, vs) { for (const v of vs) data[s].set(keyOf(s, v), clone(v)); },
    async del(s, k) { data[s].delete(k); },
    async clear(s) { data[s].clear(); },
  };
}

export function defaultSettings() {
  return {
    targetWeight: 73,
    proteinTarget: null,
    kcalTarget: null,
    checklist: DEFAULT_CHECKLIST.map(x => ({ ...x })),
    restTimes: { '脚': 90, '体幹': 60 },
    defaultRest: 90,
  };
}

export class Store {
  constructor(backend) {
    this.b = backend;
    this.days = new Map(); this.workouts = new Map(); this.cardio = new Map();
    this.photoMeta = new Map(); // id -> {id,date,slot,type,createdAt}（Blobは必要時に読む）
    this.settings = defaultSettings();
    this.applied = new Set(); this.proposals = []; this.importReport = null;
    this.listeners = new Set();
    this.rev = 0;
  }
  async load() {
    this.rev++;
    const [days, wos, cardio, photos, kv] = await Promise.all(['days', 'workouts', 'cardio', 'photos', 'kv'].map(s => this.b.getAll(s)));
    this.days = new Map(days.map(d => [d.date, d]));
    this.workouts = new Map(wos.map(w => [w.id, w]));
    this.cardio = new Map(cardio.map(c => [c.id, c]));
    this.photoMeta = new Map(photos.map(p => [p.id, { id: p.id, date: p.date, slot: p.slot, type: p.type, createdAt: p.createdAt, note: p.note || '' }]));
    const kvm = new Map(kv.map(x => [x.key, x.value]));
    this.settings = { ...defaultSettings(), ...(kvm.get('settings') || {}) };
    this.applied = new Set(kvm.get('applied') || []);
    this.proposals = kvm.get('proposals') || [];
    this.importReport = kvm.get('importReport') || null;
  }
  emit() { for (const f of this.listeners) f(); }

  day(date) { return this.days.get(date) || null; }
  ensureDay(date) {
    let d = this.days.get(date);
    if (!d) { d = { date, weight: null, bodyFat: null, muscleMass: null, checks: {}, meals: {}, steps: null, notes: '', rest: false, photos: [] }; }
    return structuredClone(d);
  }
  async putDay(d) { d.updatedAt = Date.now(); this.days.set(d.date, d); await this.b.put('days', d); }
  async putWorkout(e) { this.rev++; e.updatedAt = Date.now(); e.createdAt ||= Date.now(); this.workouts.set(e.id, e); await this.b.put('workouts', e); }
  async putWorkouts(es) { this.rev++; const t = Date.now(); for (const e of es) { e.updatedAt = t; e.createdAt ||= t; this.workouts.set(e.id, e); } await this.b.putMany('workouts', es); }
  async deleteWorkout(id) { this.rev++; this.workouts.delete(id); await this.b.del('workouts', id); }
  async putCardio(c) { c.updatedAt = Date.now(); c.createdAt ||= Date.now(); this.cardio.set(c.id, c); await this.b.put('cardio', c); }
  async putCardios(cs) { const t = Date.now(); for (const c of cs) { c.updatedAt = t; c.createdAt ||= t; this.cardio.set(c.id, c); } await this.b.putMany('cardio', cs); }
  async deleteCardio(id) { this.cardio.delete(id); await this.b.del('cardio', id); }
  async deleteDay(date) { this.days.delete(date); await this.b.del('days', date); }
  async putDays(ds) { const t = Date.now(); for (const d of ds) { d.updatedAt = t; this.days.set(d.date, d); } await this.b.putMany('days', ds); }
  async saveSettings() { await this.b.put('kv', { key: 'settings', value: this.settings }); }
  async saveApplied() { await this.b.put('kv', { key: 'applied', value: [...this.applied] }); }
  async saveProposals() { await this.b.put('kv', { key: 'proposals', value: this.proposals }); }
  async saveImportReport(r) { this.importReport = r; await this.b.put('kv', { key: 'importReport', value: r }); }

  async putPhoto(p) { // {id,date,slot,type,blob|dataUrl,createdAt}
    await this.b.put('photos', p);
    this.photoMeta.set(p.id, { id: p.id, date: p.date, slot: p.slot, type: p.type, createdAt: p.createdAt, note: p.note || '' });
  }
  async getPhoto(id) { return this.b.get('photos', id); }
  async updatePhoto(id, patch) {
    const p = await this.b.get('photos', id); if (!p) return;
    Object.assign(p, patch); await this.b.put('photos', p);
    const m = this.photoMeta.get(id); if (m) Object.assign(m, patch);
  }
  async deletePhoto(id) { this.photoMeta.delete(id); await this.b.del('photos', id); }
  photosFor(date, slot) {
    return [...this.photoMeta.values()].filter(p => p.date === date && (!slot || p.slot === slot)).sort((a, b) => a.createdAt - b.createdAt);
  }

  workoutList() { return [...this.workouts.values()]; }
  cardioList() { return [...this.cardio.values()]; }
  dayList() { return [...this.days.values()]; }

  // 全データ書き出し（写真はdataURLで含める）
  async exportAll(blobToDataUrl) {
    const photos = await this.b.getAll('photos');
    const outPhotos = [];
    for (const p of photos) {
      const o = { ...p };
      if (p.blob && blobToDataUrl) { o.dataUrl = await blobToDataUrl(p.blob); delete o.blob; }
      outPhotos.push(o);
    }
    return {
      app: 'kintore-log', version: 1, exportedAt: new Date().toISOString(),
      days: this.dayList(), workouts: this.workoutList(), cardio: this.cardioList(), photos: outPhotos,
      kv: { settings: this.settings, applied: [...this.applied], proposals: this.proposals, importReport: this.importReport },
    };
  }
  async importAll(data, dataUrlToBlob) {
    if (!data || data.app !== 'kintore-log') throw new Error('筋トレログのバックアップファイルではありません');
    for (const s of STORES) await this.b.clear(s);
    await this.b.putMany('days', data.days || []);
    await this.b.putMany('workouts', data.workouts || []);
    await this.b.putMany('cardio', data.cardio || []);
    const photos = [];
    for (const p of data.photos || []) {
      const o = { ...p };
      if (p.dataUrl && dataUrlToBlob) { o.blob = await dataUrlToBlob(p.dataUrl); delete o.dataUrl; }
      photos.push(o);
    }
    await this.b.putMany('photos', photos);
    const kv = data.kv || {};
    await this.b.putMany('kv', Object.entries(kv).map(([key, value]) => ({ key, value })));
    await this.load();
  }
}
