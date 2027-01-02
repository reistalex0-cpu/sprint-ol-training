/* Trainingsportal: Trainingsplanung und OL-Auswertung.
   Daten: eine JSON-Datei (trainingsapp-daten.json) im eigenen Ordner, wahlweise
   ueber den lokalen Google-Drive-Ordner (PC) oder die Google Drive API (alle Geraete).
   Trainingsdaten: intervals.icu API v1 mit persoenlichem API-Schluessel. */
'use strict';
{
const VERSION = '2.30.0';
const FILE = 'trainingsapp-daten.json';
/* Schutz vor Einbettung in fremde Seiten (Clickjacking) */
if (window.top !== window.self) { document.documentElement.hidden = true; throw new Error('Einbettung nicht erlaubt'); }
/* ---------- App-Sperre: Schlüssel und Daten liegen mit Passwort verschlüsselt im Browser ----------
   Verfahren: PBKDF2 (SHA-256, 600'000 Runden) leitet aus dem Passwort einen AES-256-GCM-Schlüssel ab. Der Tresor «ta.vault» im
   localStorage enthält alle geschützten Einträge. Nach dem Entsperren liegen sie nur für die laufende Sitzung im sessionStorage. */
const VKEYS = ['icuKey', 'claudeKey', 'gtoken', 'data', 'chat', 'review', 'thumbs', 'solvName', 'icuAthlete', 'base', 'garminKey', 'garminTok'];
const b64 = { enc: u => { const b = new Uint8Array(u); let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(t); }, dec: t => Uint8Array.from(atob(t), c => c.charCodeAt(0)) };
const vault = {
  ITER: 2000000, IDLE: 10 * 60000,
  meta() { try { return JSON.parse(localStorage.getItem('ta.vault')); } catch { return null; } },
  get on() { return !!localStorage.getItem('ta.vault'); },
  get open() { return this.on && sessionStorage.getItem('ta.vk') != null; },
  get locked() { return this.on && !this.open; },
  async derive(pw, salt, iter) { const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter || this.ITER }, base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']); },
  async sessKey() { return crypto.subtle.importKey('raw', b64.dec(sessionStorage.getItem('ta.vk')), 'AES-GCM', false, ['encrypt', 'decrypt']); },
  async decrypt(key) { const m = this.meta(); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.dec(m.iv) }, key, b64.dec(m.ct)))); },
  fill(obj) { VKEYS.forEach(k => sessionStorage.removeItem('ta.s.' + k)); for (const [k, v] of Object.entries(obj)) sessionStorage.setItem('ta.s.' + k, v); },
  async persist() {
    if (!this.open) return; clearTimeout(this.t);
    const obj = {}; VKEYS.forEach(k => { const v = sessionStorage.getItem('ta.s.' + k); if (v != null) obj[k] = v; });
    const iv = crypto.getRandomValues(new Uint8Array(12)), ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await this.sessKey(), new TextEncoder().encode(JSON.stringify(obj)));
    const m = this.meta() || {}; this.own = Date.now(); localStorage.setItem('ta.vault', JSON.stringify({ v: 1, salt: sessionStorage.getItem('ta.vsalt') || m.salt, iter: Number(sessionStorage.getItem('ta.viter')) || m.iter || 600000, iv: b64.enc(iv), ct: b64.enc(ct) }));
  },
  touch() { clearTimeout(this.t); this.t = setTimeout(() => this.persist().catch(e => console.error(e)), 200); },
  async unlock(pw) { const m = this.meta(), key = await this.derive(pw, b64.dec(m.salt), m.iter || 600000); await this.openWith(key); },
  async openWith(key) { const m = this.meta(), obj = await this.decrypt(key); sessionStorage.setItem('ta.vk', b64.enc(await crypto.subtle.exportKey('raw', key))); sessionStorage.setItem('ta.vsalt', m.salt); sessionStorage.setItem('ta.viter', m.iter || 600000); this.fill(obj); sessionStorage.setItem('ta.vseen', Date.now()); },
  /* Biometrie: Ein Passkey des Geräts (Fingerabdruck, Gesicht, Windows Hello) liefert über die PRF-Erweiterung von WebAuthn ein Geheimnis,
     mit dem der Tresorschlüssel zusätzlich verschlüsselt abgelegt wird («ta.bio»). Ohne erfolgreiche Prüfung am Gerät gibt es dieses Geheimnis nicht. */
  bio: {
    get on() { return !!localStorage.getItem('ta.bio'); },
    async supported() { try { return !!(window.PublicKeyCredential && crypto.subtle && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; } },
    async wrapKey(prf) { return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', prf), 'AES-GCM', false, ['encrypt', 'decrypt']); },
    async prf(id, salt) {
      const a = await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: location.hostname, allowCredentials: [{ type: 'public-key', id }], userVerification: 'required', timeout: 60000, extensions: { prf: { eval: { first: salt } } } } });
      const out = a.getClientExtensionResults().prf; if (!out || !out.results || !out.results.first) throw new Error('Dieses Gerät gibt für die biometrische Entsperrung kein Geheimnis heraus (PRF wird nicht unterstützt).');
      return out.results.first;
    },
    async enroll() {
      if (!vault.open) throw new Error('Zuerst mit der PIN entsperren.');
      const salt = crypto.getRandomValues(new Uint8Array(32));
      const c = await navigator.credentials.create({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'Trainingsportal', id: location.hostname }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'Trainingsportal', displayName: 'Trainingsportal App-Sperre' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' }, timeout: 60000, extensions: { prf: { eval: { first: salt } } } } });
      const ext = c.getClientExtensionResults().prf; if (!ext || ext.enabled === false) throw new Error('Dieses Gerät unterstützt die biometrische Entsperrung für die Verschlüsselung nicht (PRF fehlt). Die PIN bleibt aktiv.');
      const id = new Uint8Array(c.rawId), secret = ext.results && ext.results.first ? ext.results.first : await this.prf(id, salt);
      const iv = crypto.getRandomValues(new Uint8Array(12)), ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await this.wrapKey(secret), b64.dec(sessionStorage.getItem('ta.vk')));
      localStorage.setItem('ta.bio', JSON.stringify({ id: b64.enc(id), salt: b64.enc(salt), iv: b64.enc(iv), ct: b64.enc(ct) }));
    },
    async unlock() {
      const m = JSON.parse(localStorage.getItem('ta.bio')), secret = await this.prf(b64.dec(m.id), b64.dec(m.salt));
      const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.dec(m.iv) }, await this.wrapKey(secret), b64.dec(m.ct));
      await vault.openWith(await crypto.subtle.importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt']));
    },
    off() { localStorage.removeItem('ta.bio'); }
  },
  async enable(pw) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), key = await this.derive(pw, salt), was = this.open;
    if (!was) VKEYS.forEach(k => { const v = localStorage.getItem('ta.' + k); if (v != null) sessionStorage.setItem('ta.s.' + k, v); });
    sessionStorage.setItem('ta.vk', b64.enc(await crypto.subtle.exportKey('raw', key))); sessionStorage.setItem('ta.vsalt', b64.enc(salt)); sessionStorage.setItem('ta.viter', this.ITER); sessionStorage.setItem('ta.vseen', Date.now());
    this.bio.off(); /* neuer Schlüssel: Biometrie muss neu eingerichtet werden */
    if (!was) localStorage.setItem('ta.vault', '{}');
    await this.persist(); VKEYS.forEach(k => localStorage.removeItem('ta.' + k));
  },
  async disable() { if (!this.open) return; VKEYS.forEach(k => { const v = sessionStorage.getItem('ta.s.' + k); if (v != null) localStorage.setItem('ta.' + k, v); }); localStorage.removeItem('ta.vault'); this.bio.off(); this.clearSession(); },
  clearSession() { ['ta.vk', 'ta.vsalt', 'ta.viter', 'ta.vseen', ...VKEYS.map(k => 'ta.s.' + k)].forEach(k => sessionStorage.removeItem(k)); },
  async lock() { try { await this.persist(); } catch (e) { console.error(e); } this.clearSession(); location.reload(); },
  reset() { localStorage.removeItem('ta.vault'); this.bio.off(); this.clearSession(); location.reload(); }
};
/* Nach 10 Minuten im Hintergrund oder ohne Nutzung wird beim nächsten Öffnen wieder das Passwort verlangt. */
if (vault.open && Date.now() - Number(sessionStorage.getItem('ta.vseen') || 0) > vault.IDLE) vault.clearSession();
const LS = {
  get(k, d) { try { const sec = vault.on && VKEYS.includes(k); if (sec && !vault.open) return d; const v = sec ? sessionStorage.getItem('ta.s.' + k) : localStorage.getItem('ta.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { if (vault.on && VKEYS.includes(k)) { if (!vault.open) return; sessionStorage.setItem('ta.s.' + k, JSON.stringify(v)); vault.touch(); } else localStorage.setItem('ta.' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { if (vault.on && VKEYS.includes(k)) { if (!vault.open) return; sessionStorage.removeItem('ta.s.' + k); vault.touch(); } else localStorage.removeItem('ta.' + k); } catch {} }
};

/* ---------- Hilfen ---------- */
const $ = s => document.querySelector(s);
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k === 'value') e.value = v;
    else if (k === 'checked') e.checked = !!v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
  return e;
}
const SVGNS = 'http://www.w3.org/2000/svg';
function s(tag, attrs, ...kids) {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v);
  for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : String(c));
  return e;
}
const rc = (el, ...k) => el.replaceChildren(...k.flat(Infinity).filter(x => x != null && x !== false));
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => iso(new Date());
const parseD = str => { const [y, m, d] = String(str).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (str, n) => { const d = parseD(str); d.setDate(d.getDate() + n); return iso(d); };
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
const monday = str => { const d = parseD(str); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return iso(d); };
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const fmtD = str => { if (!str) return ''; const d = parseD(str); return WD[d.getDay()] + ' ' + pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.' + d.getFullYear(); };
const fmtDs = str => { if (!str) return ''; const d = parseD(str); return WD[d.getDay()] + ' ' + pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '.'; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function fmtT(sec) {
  if (sec == null || isNaN(sec)) return '';
  const neg = sec < 0; sec = Math.round(Math.abs(sec));
  const hh = Math.floor(sec / 3600), mm = Math.floor(sec % 3600 / 60), ss = sec % 60;
  return (neg ? '-' : '') + (hh ? hh + ':' + pad(mm) : mm) + ':' + pad(ss);
}
function parseT(t) {
  t = String(t).trim().replace(',', '.');
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return parseFloat(t);
  const p = t.split(':').map(Number);
  if (p.some(isNaN)) return null;
  return p.reduce((a, b) => a * 60 + b, 0);
}
const hrs = sec => (sec / 3600).toFixed(1);
function toast(msg, ms = 3000) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------- Daten ---------- */
function emptyData() {
  return { schema: 1, aktualisiert: new Date().toISOString(), profil: { text: '' }, werte: {}, phasen: [], wochen: [], plan: [], anlaesse: [], aufgaben: [], reise: '', lawinen: { regionen: [{ name: 'Alpstein, Alvier (Säntis)', id: '3222' }, { name: 'Appenzeller Alpen (Kronberg)', id: '3211' }] }, tagebuch: [], ollaeufe: [], auftraege: [], auswertungen: {}, garmin: {} };
}
function normalize(d) {
  const e = emptyData();
  for (const k of Object.keys(e)) if (d[k] == null) d[k] = e[k];
  return d;
}
let data = normalize(LS.get('data', emptyData()));
let dirty = LS.get('dirty', false);
function changed() {
  data.aktualisiert = new Date().toISOString();
  LS.set('data', data); dirty = true; LS.set('dirty', true);
  updateSync();
  clearTimeout(changed.t); changed.t = setTimeout(() => store.ready() && save(), 1500);
}

/* ---------- Speicher: lokaler Ordner (File System Access API) ---------- */
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('trainingsapp', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function idbGet(k) { const db = await idb(); return new Promise(r => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); }
async function idbSet(k, v) { const db = await idb(); return new Promise(r => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => r(); t.onerror = () => r(); }); }

const folder = {
  dir: null, granted: false, lastMod: 0,
  supported: () => 'showDirectoryPicker' in window,
  async init() {
    try { this.dir = await idbGet('dir'); } catch { this.dir = null; }
    if (this.dir) this.granted = (await this.dir.queryPermission({ mode: 'readwrite' })) === 'granted';
  },
  async pick() {
    this.dir = await window.showDirectoryPicker({ id: 'trainingsapp', mode: 'readwrite' });
    await idbSet('dir', this.dir); this.granted = true; LS.set('autoConnect', true);
  },
  async regrant() {
    if (!this.dir) return this.pick();
    this.granted = (await this.dir.requestPermission({ mode: 'readwrite' })) === 'granted';
    if (this.granted) LS.set('autoConnect', true);
  },
  ready() { return !!(this.dir && this.granted); },
  async read() {
    try {
      const fh = await this.dir.getFileHandle(FILE);
      const f = await fh.getFile(); this.lastMod = f.lastModified;
      return { json: JSON.parse(await f.text()), mod: f.lastModified };
    } catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
  },
  async remoteMod() { try { const f = await (await this.dir.getFileHandle(FILE)).getFile(); return f.lastModified; } catch { return 0; } },
  async write(text) {
    const fh = await this.dir.getFileHandle(FILE, { create: true });
    const w = await fh.createWritable(); await w.write(text); await w.close();
    this.lastMod = (await fh.getFile()).lastModified;
    await this.backup(text);
  },
  async backup(text) {
    const name = 'trainingsapp-daten_' + today() + '.json';
    const bd = await this.dir.getDirectoryHandle('backups', { create: true });
    try { await bd.getFileHandle(name); return; } catch {}
    const w = await (await bd.getFileHandle(name, { create: true })).createWritable(); await w.write(text); await w.close();
    const names = []; for await (const [n] of bd.entries()) if (n.startsWith('trainingsapp-daten_')) names.push(n);
    names.sort(); while (names.length > 30) await bd.removeEntry(names.shift());
  },
  async putFile(sub, name, blob) {
    const d = await this.dir.getDirectoryHandle(sub, { create: true });
    const w = await (await d.getFileHandle(name, { create: true })).createWritable(); await w.write(blob); await w.close();
  },
  async getFile(sub, name) {
    try { const d = await this.dir.getDirectoryHandle(sub); return await (await d.getFileHandle(name)).getFile(); } catch (e) { if (e.name === 'NotFoundError') return null; throw e; }
  },
  async delFile(sub, name) { try { const d = await this.dir.getDirectoryHandle(sub); await d.removeEntry(name); } catch {} },
  async listFiles(sub) { try { const d = await this.dir.getDirectoryHandle(sub), out = []; for await (const [n, hd] of d.entries()) if (hd.kind === 'file') out.push(n); return out; } catch { return []; } },
  label() { return this.dir ? 'Ordner «' + this.dir.name + '»' : 'Ordner'; }
};

/* ---------- Speicher: Google Drive API ---------- */
const drive = {
  token: LS.get('gtoken', null), folderId: null, fileId: null, lastMod: '', client: null,
  api: 'https://www.googleapis.com/drive/v3/files',
  ready() { return !!(this.token && this.token.exp > Date.now() + 60000); },
  connect() {
    const cid = LS.get('clientId', '');
    if (!cid) { toast('Zuerst unter Einstellungen die Google Client-ID eintragen.'); location.hash = 'einstellungen'; return Promise.reject(new Error('no client id')); }
    if (!window.google?.accounts?.oauth2) { toast('Google-Anmeldung ist noch nicht geladen. Bitte kurz warten.'); return Promise.reject(new Error('gis')); }
    return new Promise((res, rej) => {
      const c = google.accounts.oauth2.initTokenClient({
        client_id: cid, scope: 'https://www.googleapis.com/auth/drive',
        callback: r => {
          if (r.error) return rej(new Error(r.error));
          this.token = { t: r.access_token, exp: Date.now() + (r.expires_in - 60) * 1000 };
          LS.set('gtoken', this.token); LS.set('autoConnect', true); res();
        },
        error_callback: e => rej(new Error(e.type || 'popup'))
      });
      c.requestAccessToken({ prompt: '' });
    });
  },
  async req(url, opt = {}) {
    if (!this.ready()) throw new Error('Google-Anmeldung abgelaufen');
    opt.headers = Object.assign({ Authorization: 'Bearer ' + this.token.t }, opt.headers || {});
    const r = await fetch(url, opt);
    if (r.status === 401) { this.token = null; LS.del('gtoken'); updateSync(); throw new Error('Google-Anmeldung abgelaufen'); }
    if (!r.ok) throw new Error('Google Drive ' + r.status + ': ' + (await r.text()).slice(0, 200));
    return r;
  },
  async find(name, parent, folderOnly) {
    let q = "name = '" + name.replace(/'/g, "\\'") + "' and '" + parent + "' in parents and trashed = false";
    if (folderOnly) q += " and mimeType = 'application/vnd.google-apps.folder'";
    const r = await this.req(this.api + '?fields=files(id,name,modifiedTime)&q=' + encodeURIComponent(q));
    return (await r.json()).files[0] || null;
  },
  async mkdir(name, parent) {
    const r = await this.req(this.api + '?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, parents: [parent], mimeType: 'application/vnd.google-apps.folder' }) });
    return (await r.json()).id;
  },
  async ensureFolder() {
    if (this.folderId) return this.folderId;
    let parent = 'root';
    for (const part of LS.get('drivePath', '02_Sport/Trainingsapp').split('/').filter(Boolean)) {
      const f = await this.find(part, parent, true);
      parent = f ? f.id : await this.mkdir(part, parent);
    }
    return (this.folderId = parent);
  },
  async read() {
    const fid = await this.ensureFolder();
    const f = await this.find(FILE, fid);
    if (!f) return null;
    this.fileId = f.id; this.lastMod = f.modifiedTime;
    const r = await this.req(this.api + '/' + f.id + '?alt=media');
    return { json: JSON.parse(await r.text()), mod: f.modifiedTime };
  },
  async remoteMod() {
    if (!this.fileId) { const f = await this.find(FILE, await this.ensureFolder()); if (!f) return ''; this.fileId = f.id; return f.modifiedTime; }
    const r = await this.req(this.api + '/' + this.fileId + '?fields=modifiedTime');
    return (await r.json()).modifiedTime;
  },
  async write(text) {
    const fid = await this.ensureFolder();
    if (!this.fileId) { const f = await this.find(FILE, fid); if (f) this.fileId = f.id; }
    let r;
    if (this.fileId) {
      r = await this.req('https://www.googleapis.com/upload/drive/v3/files/' + this.fileId + '?uploadType=media&fields=id,modifiedTime', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: text });
    } else {
      const b = 'ta' + uid();
      const body = '--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify({ name: FILE, parents: [fid], mimeType: 'application/json' }) + '\r\n--' + b + '\r\nContent-Type: application/json\r\n\r\n' + text + '\r\n--' + b + '--';
      r = await this.req('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body });
    }
    const j = await r.json(); this.fileId = j.id; this.lastMod = j.modifiedTime;
    await this.backup();
  },
  async backup() {
    const name = 'trainingsapp-daten_' + today() + '.json';
    const bf = (await this.find('backups', this.folderId, true))?.id || await this.mkdir('backups', this.folderId);
    if (await this.find(name, bf)) return;
    await this.req(this.api + '/' + this.fileId + '/copy?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, parents: [bf] }) });
    const q = "'" + bf + "' in parents and trashed = false and name contains 'trainingsapp-daten_'";
    const list = (await (await this.req(this.api + '?orderBy=name&pageSize=100&fields=files(id,name)&q=' + encodeURIComponent(q))).json()).files;
    while (list.length > 30) await this.req(this.api + '/' + list.shift().id, { method: 'DELETE' });
  },
  async sub(name, create) {
    const fid = await this.ensureFolder();
    const f = await this.find(name, fid, true);
    return f ? f.id : (create ? await this.mkdir(name, fid) : null);
  },
  async putFile(sub, name, blob) {
    const pid = await this.sub(sub, true);
    let f = await this.find(name, pid);
    if (!f) f = await (await this.req(this.api + '?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, parents: [pid] }) })).json();
    await this.req('https://www.googleapis.com/upload/drive/v3/files/' + f.id + '?uploadType=media', { method: 'PATCH', headers: { 'Content-Type': blob.type || 'application/octet-stream' }, body: blob });
  },
  async getFile(sub, name) {
    const pid = await this.sub(sub); if (!pid) return null;
    const f = await this.find(name, pid); if (!f) return null;
    return await (await this.req(this.api + '/' + f.id + '?alt=media')).blob();
  },
  async delFile(sub, name) {
    const pid = await this.sub(sub); if (!pid) return;
    const f = await this.find(name, pid); if (f) await this.req(this.api + '/' + f.id, { method: 'DELETE' });
  },
  async listFiles(sub) {
    const pid = await this.sub(sub); if (!pid) return [];
    const q = "'" + pid + "' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'";
    return ((await (await this.req(this.api + '?pageSize=100&orderBy=name&fields=files(id,name)&q=' + encodeURIComponent(q))).json()).files || []).map(f => f.name);
  },
  label() { return 'Google Drive «' + LS.get('drivePath', '02_Sport/Trainingsapp') + '»'; }
};

const store = {
  kind() { return LS.get('store', folder.supported() ? 'folder' : 'drive'); },
  impl() { return this.kind() === 'folder' ? folder : drive; },
  ready() { return this.impl().ready(); },
  putFile(a, b, c) { return this.impl().putFile(a, b, c); },
  getFile(a, b) { return this.impl().getFile(a, b); },
  delFile(a, b) { return this.impl().delFile(a, b); },
  listFiles(a) { return this.impl().listFiles(a); }
};
let baseMod = LS.get('baseMod', null);
/* Abgleich zwischen Geräten: «base» ist der Stand beim letzten Laden oder Speichern. Hat ein anderes Gerät inzwischen gespeichert,
   werden beide Stände Eintrag für Eintrag und Feld für Feld zusammengeführt (Dreiwege-Abgleich), statt dass ein Gerät das andere überschreibt. */
let base = LS.get('base', null);
const setBase = () => { base = JSON.parse(JSON.stringify(data)); LS.set('base', base); };
const jeq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
const mkey = x => isObj(x) ? (x.id ?? x.ab ?? x.titel ?? x.name ?? null) : null;
const keyed = a => { if (!Array.isArray(a)) return null; const m = new Map(); for (const x of a) { const k = mkey(x); if (k == null || m.has(String(k))) return null; m.set(String(k), x); } return m; };
function merge3(B, L, R) {
  if (jeq(L, B)) return R; if (jeq(R, B) || jeq(L, R)) return L;
  if (Array.isArray(L) && Array.isArray(R)) {
    const lm = keyed(L), rm = keyed(R), bm = keyed(Array.isArray(B) ? B : []); if (!lm || !rm || !bm) return L;
    const out = [];
    for (const [k, r] of rm) { if (lm.has(k)) out.push(merge3(bm.get(k), lm.get(k), r)); else if (!bm.has(k) || !jeq(bm.get(k), r)) out.push(r); }
    for (const [k, l] of lm) if (!rm.has(k) && (!bm.has(k) || !jeq(bm.get(k), l))) out.push(l);
    return out;
  }
  if (isObj(L) && isObj(R)) {
    const out = {}, b = isObj(B) ? B : {};
    for (const k of new Set([...Object.keys(R), ...Object.keys(L)])) { const v = merge3(b[k], L[k], R[k]); if (v !== undefined) out[k] = v; }
    return out;
  }
  return L;
}
function mergeRemote(json) {
  const stamp = [data.aktualisiert, json.aktualisiert].filter(Boolean).sort().pop();
  data = normalize(merge3(base, data, normalize(json))); data.aktualisiert = stamp;
  for (const k of ['wochen']) data[k].sort((p, q) => p.ab < q.ab ? -1 : 1);
  LS.set('data', data);
}
const typing = () => { const a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) || !!document.querySelector('dialog[open]'); };

async function connect() {
  try {
    if (store.kind() === 'folder') {
      if (!folder.supported()) { toast('Dieser Browser kann keine Ordner öffnen. Bitte Google Drive wählen.'); return; }
      await folder.regrant();
    } else await drive.connect();
    await load(true);
  } catch (e) { if (e.name !== 'AbortError') toast('Verbindung fehlgeschlagen: ' + e.message, 5000); }
  updateSync();
}

async function load(interactive) {
  if (!store.ready()) return;
  setSync('Lade …');
  try {
    const r = await store.impl().read();
    if (!r) {
      setSync('Neu');
      if (interactive) toast('Im Ordner liegt noch keine Datendatei. Sie wird beim Speichern angelegt.');
      if (data.anlaesse.length || data.plan.length) await save();
      return;
    }
    if (dirty) {
      /* lokale Änderungen offen: nie überschreiben, sondern zusammenführen und speichern */
      if (String(r.mod) !== String(baseMod)) { mergeRemote(r.json); baseMod = r.mod; LS.set('baseMod', baseMod); render(); }
      await save(true); return;
    }
    const same = jeq(data, r.json);
    data = normalize(r.json); baseMod = r.mod; LS.set('baseMod', baseMod);
    LS.set('data', data); LS.set('dirty', false); setBase();
    if (!same) render();
  } catch (e) { toast('Laden fehlgeschlagen: ' + e.message, 5000); }
  updateSync();
}

let saving = false, lastSave = '';
async function save(force) {
  if (!store.ready()) { updateSync(); if (force === 'button') connect(); return; }
  if (saving) return; saving = true; setSync('Speichere …'); let merged = false;
  try {
    const impl = store.impl();
    if (force !== true && baseMod != null) {
      const rm = await impl.remoteMod();
      if (rm && String(rm) !== String(baseMod)) {
        const r = await impl.read();
        if (r) { mergeRemote(r.json); merged = true; }
      }
    }
    const sent = JSON.stringify(data, null, 1);
    await impl.write(sent);
    baseMod = impl.lastMod; LS.set('baseMod', baseMod); base = JSON.parse(sent); LS.set('base', base);
    if (JSON.stringify(data, null, 1) === sent) { dirty = false; LS.set('dirty', false); }
    if (merged) { toast('Änderungen vom anderen Gerät übernommen', 4000); if (!typing()) render(); }
    lastSave = new Date().toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' });
  } catch (e) { toast('Speichern fehlgeschlagen: ' + e.message, 5000); }
  saving = false; updateSync();
}
function setSync(t, cls) { const p = $('#syncState'); p.textContent = t; p.className = 'pill' + (cls ? ' ' + cls : ''); }
function updateSync() {
  const ok = store.ready();
  if (ok && !updateSync.was) setTimeout(() => dispatchEvent(new Event('ta-store-ready')), 0);
  updateSync.was = ok;
  $('#btnGoogle').textContent = store.kind() === 'folder' ? (folder.dir ? 'Ordner freigeben' : 'Ordner wählen') : 'Mit Google verbinden';
  $('#btnGoogle').hidden = ok;
  if (!ok) setSync(dirty ? 'Noch nicht gespeichert' : 'Nicht verbunden', 'warn');
  else setSync(dirty ? 'Speichere …' : 'Automatisch gespeichert' + (lastSave ? ' ' + lastSave : ''), dirty ? 'warn' : 'ok');
  $('#btnSave').hidden = ok && !dirty;
}

/* ---------- intervals.icu ---------- */
const icu = {
  key: () => LS.get('icuKey', ''),
  ath: () => LS.get('icuAthlete', '0') || '0',
  ok() { return !!this.key(); },
  cache: {},
  async req(path, opt = {}) {
    const url = 'https://intervals.icu/api/v1/athlete/' + encodeURIComponent(this.ath()) + path;
    opt.headers = Object.assign({ Authorization: 'Basic ' + btoa('API_KEY:' + this.key()) }, opt.headers || {});
    const r = await fetch(url, opt);
    if (!r.ok) throw new Error('intervals.icu ' + r.status);
    const t = await r.text(); return t ? JSON.parse(t) : null;
  },
  async get(kind, oldest, newest, fresh) {
    const k = kind + oldest + newest;
    if (!fresh && this.cache[k] && Date.now() - this.cache[k].t < 300000) return this.cache[k].v;
    const v = await this.req('/' + kind + '?oldest=' + oldest + '&newest=' + newest);
    this.cache[k] = { t: Date.now(), v }; return v;
  },
  clear() { this.cache = {}; },
  async api(path, blob) {
    const k = 'api' + path;
    if (this.cache[k] && Date.now() - this.cache[k].t < 600000) return this.cache[k].v;
    const r = await fetch('https://intervals.icu/api/v1' + path, { headers: { Authorization: 'Basic ' + btoa('API_KEY:' + this.key()) } });
    if (!r.ok) throw new Error('intervals.icu ' + r.status);
    const v = blob ? await r.blob() : await r.json();
    this.cache[k] = { t: Date.now(), v }; return v;
  }
};
const isRun = t => /run/i.test(t || '');

/* ---------- Dialoge ---------- */
function ask(title, text, yes, no) {
  return new Promise(res => {
    const d = $('#dlg'), f = $('#dlgForm'); rc(f, 
      h('h2', null, title), h('p', null, text),
      h('div', { class: 'row end' }, h('button', { class: 'ghost', value: 'no' }, no), h('button', { value: 'yes' }, yes)));
    d.onclose = () => res(d.returnValue === 'yes'); d.returnValue = ''; d.showModal();
  });
}
/* fields: [{k,l,t:'text|date|number|select|textarea|checkbox',o:[options],full}] */
function form(title, fields, vals = {}, extra) {
  return new Promise(res => {
    const d = $('#dlg'), f = $('#dlgForm');
    const inputs = {};
    const els = fields.map(fd => {
      let inp;
      if (fd.t === 'select') inp = h('select', null, fd.o.map(o => h('option', { value: o, selected: vals[fd.k] === o }, o)));
      else if (fd.t === 'textarea') inp = h('textarea', { rows: fd.rows || 6 });
      else if (fd.t === 'checkbox') inp = h('input', { type: 'checkbox', style: 'width:auto;min-height:24px', checked: !!vals[fd.k] });
      else inp = h('input', { type: fd.t || 'text', step: fd.step || null, min: fd.min ?? null, max: fd.max ?? null, placeholder: fd.ph || null });
      if (fd.t !== 'checkbox' && vals[fd.k] != null) inp.value = vals[fd.k];
      inp.id = 'f_' + fd.k; inputs[fd.k] = inp;
      return h('label', { style: fd.full ? 'grid-column:1/-1' : null }, fd.l, inp);
    });
    rc(f, h('h2', null, title), h('div', { class: 'grid2' }, els), extra ? extra(inputs) : null,
      h('div', { class: 'row end' }, h('button', { class: 'ghost', value: 'cancel', formnovalidate: true }, 'Abbrechen'), h('button', { value: 'ok' }, 'Übernehmen')));
    d.onclose = () => {
      if (d.returnValue !== 'ok') return res(null);
      const out = {};
      for (const fd of fields) { const i = inputs[fd.k]; out[fd.k] = fd.t === 'checkbox' ? i.checked : fd.t === 'number' ? (i.value === '' ? null : Number(i.value)) : i.value.trim(); }
      res(out);
    };
    d.returnValue = ''; d.showModal();
  });
}

/* ---------- Mini-Markdown (Text, Listen, Tabellen, Links) ---------- */
function inline(text) {
  const out = []; const re = /\[([^\]]+)\]\((https:\/\/[^)\s]+)\)|\*\*([^*]+)\*\*/g; let i = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > i) out.push(text.slice(i, m.index));
    out.push(m[2] ? h('a', { href: m[2], target: '_blank', rel: 'noopener' }, m[1]) : h('b', null, m[3]));
    i = re.lastIndex;
  }
  out.push(text.slice(i)); return out;
}
function md(text) {
  const box = h('div', { class: 'md' }); const lines = String(text || '').split('\n'); let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (/^#{3,}\s/.test(l)) { box.append(h('h3', null, inline(l.replace(/^#+\s/, '')))); i++; continue; }
    if (l.startsWith('|')) {
      const rows = []; while (i < lines.length && lines[i].startsWith('|')) { if (!/^\|\s*-{3}/.test(lines[i])) rows.push(lines[i].replace(/^\|\s?|\s?\|$/g, '').split(' | ')); i++; }
      const [head, ...body] = rows;
      box.append(h('div', { class: 'scroll' }, h('table', { class: head.length > 4 ? 'stack' : null }, h('thead', null, h('tr', null, head.map(c => h('th', null, inline(c))))), h('tbody', null, body.map(r => h('tr', null, r.map(c => h('td', null, inline(c)))))))));
      continue;
    }
    if (/^\s*- /.test(l)) {
      const ul = h('ul'); while (i < lines.length && /^\s*- /.test(lines[i])) { ul.append(h('li', null, inline(lines[i].replace(/^\s*- /, '')))); i++; }
      box.append(ul); continue;
    }
    box.append(h('p', null, inline(l))); i++;
  }
  return box;
}
/* Beschreibung einer Einheit als Aufzählung: Zeilen, Sätze und Komma-Ketten werden zu einzelnen Punkten, Titelzeilen zu Zwischentiteln. */
const ABBR = /(?:^|[\s(])(?:[A-Za-zÄÖÜäöü]|ca|min|max|inkl|exkl|bzw|evtl|Nr|usw|vgl|resp|ev|sog|Std|Min|Sek|\d+)\.$/;
function sentences(t) {
  const out = []; let cur = '', depth = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i]; cur += c;
    if (c === '(') depth++; else if (c === ')') depth = Math.max(0, depth - 1);
    if (depth || !/[.!?]/.test(c) || !/\s/.test(t[i + 1] || '') || !/[A-ZÄÖÜ0-9«]/.test(t.slice(i + 1).trimStart()[0] || '')) continue;
    if (c === '.' && ABBR.test(cur)) continue;
    out.push(cur.trim()); cur = '';
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function commaParts(t) {
  const out = []; let cur = '', depth = 0;
  for (const c of t) { if (c === '(') depth++; else if (c === ')') depth = Math.max(0, depth - 1); if (c === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += c; }
  out.push(cur.trim());
  const p = out.filter(Boolean);
  if (p.length < 2 || /^(Wenn|Falls|Sobald|Weil|Da|Obwohl|Solange|Bevor|Nachdem|Während)\s/.test(t)) return [t];
  if (p.length < 3 && !p.slice(1).some(x => /^\d/.test(x))) return [t];
  return p;
}
const clean = x => { x = x.trim().replace(/[.;]$/, ''); return x ? x[0].toUpperCase() + x.slice(1) : ''; };
function stepItems(text) {
  const items = [];
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    const l = raw.trim(); if (!l) continue;
    let m;
    if (/^#{1,6}\s/.test(l)) { items.push({ t: 'h', x: l.replace(/^#+\s*/, '') }); continue; }
    if (l.length > 2 && l.length < 60 && /[A-ZÄÖÜ]/.test(l) && !/[a-zäöüß]/.test(l) && !/^\d/.test(l) || /^[^.,]{3,40}:$/.test(l)) { items.push({ t: 'h', x: l.replace(/:$/, '') }); continue; }
    if ((m = l.match(/^(\d{1,2})[.)]\s+(.*)$/))) { items.push({ t: 'n', n: m[1], x: clean(m[2]) }); continue; }
    if ((m = l.match(/^[-•*–]\s+(.*)$/))) { items.push({ t: 'b', x: clean(m[1]) }); continue; }
    for (const sn of sentences(l)) for (const part of commaParts(sn)) { const x = clean(part); if (x) items.push({ t: 'b', x }); }
  }
  return items;
}
function steps(text) {
  const box = h('div', { class: 'md steps' }); let ul = null;
  for (const it of stepItems(text)) {
    if (it.t === 'h') { ul = null; box.append(h('h3', null, it.x[0] + it.x.slice(1).toLowerCase())); continue; }
    if (!ul) { ul = h('ul'); box.append(ul); }
    ul.append(it.t === 'n' ? h('li', { class: 'num' }, h('span', { class: 'n' }, it.n + '.'), h('span', null, inline(it.x))) : h('li', null, inline(it.x)));
  }
  return box;
}
function editableText(title, get, set) {
  const wrap = h('section', { class: 'card', style: 'margin-bottom:16px' });
  const show = () => rc(wrap, h('div', { class: 'spread' }, h('h2', { style: 'margin-top:0' }, title), h('button', { class: 'ghost mini', onclick: edit }, 'Bearbeiten')), md(get()));
  const edit = () => {
    const ta = h('textarea', { class: 'code', rows: 18, 'aria-label': title }); ta.value = get();
    rc(wrap, h('h2', { style: 'margin-top:0' }, title),
      h('p', { class: 'muted small' }, 'Absätze, Listen mit «- », Tabellen mit «| Spalte | Spalte |», Zwischentitel mit «### », Links als [Text](https://…).'), ta,
      h('div', { class: 'row end', style: 'margin-top:8px' }, h('button', { class: 'ghost', onclick: show }, 'Abbrechen'), h('button', { onclick: () => { set(ta.value); changed(); show(); } }, 'Übernehmen')));
    ta.focus();
  };
  show(); return wrap;
}

/* ---------- Gemeinsame Bausteine ---------- */
function curPhase(d = today()) { return data.phasen.find(p => d >= p.von && d <= p.bis) || data.phasen.find(p => p.von > d); }
function curWeek(d = today()) { const m = monday(d); return data.wochen.find(w => w.ab === m); }
/* Wochentyp: fest gewählt (w.typ) oder aus den Soll-Stunden abgeleitet. Deload = Soll mindestens 12 % unter der Vorwoche, Peak = letzte Woche vor einem Deload, sonst Aufbau. */
const WTYP = ['Aufbau', 'Peak', 'Deload'];
function weekType(w) {
  if (!w) return null;
  if (WTYP.includes(w.typ)) return { typ: w.typ, auto: false };
  const ph = data.phasen.find(p => w.ab >= monday(p.von) && w.ab <= p.bis), pn = ph ? ph.name : '';
  if (/taper/i.test(pn)) return { typ: 'Tapering', auto: true };
  if (/wettkampf/i.test(pn)) return { typ: 'Wettkampf', auto: true };
  const ws = [...data.wochen].sort((a, b) => (a.ab < b.ab ? -1 : 1)), i = ws.indexOf(w), v = x => (x ? (x.total ?? x.lauf) : null), cur = v(w), prev = v(ws[i - 1]), next = v(ws[i + 1]);
  if (cur == null) return null;
  if (prev != null && cur <= prev * .88) return { typ: 'Deload', auto: true };
  if (next != null && next <= cur * .88) return { typ: 'Peak', auto: true };
  return { typ: 'Aufbau', auto: true };
}
function nextRaces(n = 3, prio) {
  const t = today();
  return data.anlaesse.filter(a => (a.bis || a.von) >= t && (!prio || prio.includes(a.prio))).sort((a, b) => a.von < b.von ? -1 : 1).slice(0, n);
}
function noIcu() {
  return h('div', { class: 'empty' }, 'intervals.icu ist nicht verbunden. ', h('a', { href: '#einstellungen' }, 'API-Schlüssel eintragen'), '.');
}
function catchView(el) { return e => rc(el, h('div', { class: 'empty' }, 'Daten konnten nicht geladen werden: ' + e.message)); }

/* Dekoratives Bild: Sprint-OL-Bahn auf Stadtkarte */
function courseMap(label) {
  const svg = s('svg', { viewBox: '0 0 600 340', preserveAspectRatio: 'xMidYMid slice', role: 'img', 'aria-label': 'Sprint-OL-Bahn auf einer Stadtkarte' });
  const blocks = [[20, 20, 120, 70], [160, 10, 90, 100], [270, 30, 140, 60], [430, 15, 150, 90], [30, 120, 80, 120], [130, 140, 130, 70], [290, 120, 100, 110], [410, 130, 70, 80], [500, 140, 90, 120], [40, 260, 160, 70], [230, 240, 120, 90], [380, 240, 100, 80], [500, 275, 90, 60]];
  blocks.forEach(([x, y, w, hh]) => svg.append(s('rect', { x, y, width: w, height: hh, fill: '#7a7a7a', opacity: '.55', rx: 2 })));
  svg.append(s('path', { d: 'M0 225 C 120 210 220 238 600 222', stroke: '#2f8fd1', 'stroke-width': 10, fill: 'none', opacity: '.7' }));
  for (let i = 0; i < 4; i++) svg.append(s('path', { d: `M${-20 + i * 14} 340 C ${120 + i * 20} ${290 - i * 18}, ${260} ${330 - i * 14}, ${360 + i * 30} 340`, stroke: '#a8551b', 'stroke-width': 1.6, fill: 'none' }));
  const pts = [[70, 95], [205, 125], [345, 105], [460, 118], [540, 245], [300, 300], [150, 240]];
  const c = '#d6127e';
  svg.append(s('polygon', { points: '62,80 80,108 44,108', fill: 'none', stroke: c, 'stroke-width': 4 }));
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i - 1], [x2, y2] = pts[i], dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, r = 16;
    svg.append(s('line', { x1: x1 + ux * r, y1: y1 + uy * r, x2: x2 - ux * r, y2: y2 - uy * r, stroke: c, 'stroke-width': 3.5 }));
    if (i < pts.length - 1) { svg.append(s('circle', { cx: x2, cy: y2, r, fill: 'none', stroke: c, 'stroke-width': 4 })); svg.append(s('text', { x: x2 + 20, y: y2 - 14, fill: c, 'font-size': 20, 'font-weight': 800, 'font-family': 'Overpass,sans-serif' }, String(i))); }
  }
  const [fx, fy] = pts[pts.length - 1];
  svg.append(s('circle', { cx: fx, cy: fy, r: 18, fill: 'none', stroke: c, 'stroke-width': 4 }), s('circle', { cx: fx, cy: fy, r: 11, fill: 'none', stroke: c, 'stroke-width': 4 }));
  return h('div', { class: 'map' }, svg, label);
}
function sparkline(vals, color, h0 = 120) {
  const svg = s('svg', { class: 'spark', role: 'img', 'aria-label': 'Verlauf' });
  const draw = () => {
    const w = svg.clientWidth || 300; svg.setAttribute('viewBox', `0 0 ${w} ${h0}`); svg.replaceChildren();
    const series = Array.isArray(vals[0]) ? vals : [vals]; const all = series.flat().filter(v => v != null);
    if (!all.length) return;
    const mn = Math.min(...all), mx = Math.max(...all), rg = mx - mn || 1;
    series.forEach((v, si) => {
      const n = v.length; const p = v.map((y, i) => y == null ? null : [i / Math.max(1, n - 1) * (w - 8) + 4, h0 - 18 - (y - mn) / rg * (h0 - 30)]).filter(Boolean);
      svg.append(s('polyline', { points: p.map(q => q.join(',')).join(' '), fill: 'none', stroke: Array.isArray(color) ? color[si] : color, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
    });
    svg.append(s('text', { x: 4, y: 12, 'font-size': 12, fill: 'currentColor' }, Math.round(mx)), s('text', { x: 4, y: h0 - 4, 'font-size': 12, fill: 'currentColor' }, Math.round(mn)));
  };
  const ro = new ResizeObserver(draw); ro.observe(svg); return svg;
}

/* ================= Ansichten ================= */
const views = {};

/* ---------- Kalender ---------- */
let calStart = monday(today());
const TEMPLATES = [
  { n: 'Grundlage Z1', sport: 'Run', min: 55, d: 'Locker, Puls unter 140.' },
  { n: 'Subschwelle 3x10 min', sport: 'Run', min: 60, d: '15 min einlaufen, 3x 10 min bei Puls 145 bis 158, 2 min Trab, auslaufen.' },
  { n: 'Schwelle 3x10 min Z2', sport: 'Run', min: 60, d: '15 min einlaufen, Lauf-ABC, 3x 10 min Z2 (160 bis 172), 2 min Pause, auslaufen.' },
  { n: 'Laktattoleranz 10x1 min', sport: 'Run', min: 55, d: '15 min einlaufen, Lauf-ABC, 3 Steigerungen. 10x 1 min 3000-m-Tempo, 1 min Trab. Bei Ziehen in der Wade abbrechen.' },
  { n: 'VO2max 5x3 min Z3', sport: 'Run', min: 60, d: '15 min einlaufen, 5x 3 min Z3 (175 bis 184), 2 min Trab, auslaufen.' },
  { n: 'Sprint-OL-Intervalle', sport: 'Run', min: 60, d: '8 bis 10x 2 bis 3 min auf Stadtkarte, Z3. Stempelquittung bei jedem Posten prüfen.' },
  { n: 'Doppelsprint-Simulation', sport: 'Run', min: 75, d: '2x 14 min Sprint-OL Wettkampftempo, 20 min Pause, Regenerationsroutine üben.' },
  { n: 'Langer Lauf', sport: 'Run', min: 90, d: 'Z1, Puls unter 140.' },
  { n: 'Kraft und Wade/Sprunggelenk', sport: 'WeightTraining', min: 45, d: 'Kraft gemäss Phase, Block Wade und Sprunggelenk, Rumpf.' },
  { n: 'Berg- oder Schneeschuhtour', sport: 'Hike', min: 180, d: 'Grundlage. Lawinenbulletin prüfen, Stöcke, Abstiege ruhig.' },
  { n: 'Ruhetag', sport: 'Note', min: 0, d: '' }
];
async function planWorkout(date, ev) {
  if (!icu.ok()) { toast('Zuerst intervals.icu in den Einstellungen verbinden.'); return; }
  const sports = ['Run', 'WeightTraining', 'Ride', 'Hike', 'NordicSki', 'Note'];
  const v = await form(ev ? 'Einheit ändern' : 'Einheit planen', [
    { k: 'datum', l: 'Datum', t: 'date' }, { k: 'sport', l: 'Sportart', t: 'select', o: sports },
    { k: 'name', l: 'Titel', full: true }, { k: 'min', l: 'Dauer (min)', t: 'number', min: 0 }, { k: 'load', l: 'Soll-Load (100 = 1 h an der Schwelle)', t: 'number', min: 0 },
    { k: 'beschr', l: 'Beschreibung', t: 'textarea', full: true }
  ], ev ? { datum: ev.start_date_local.slice(0, 10), sport: ev.category === 'NOTE' ? 'Note' : ev.type, name: ev.name, min: ev.moving_time ? Math.round(ev.moving_time / 60) : null, load: ev.icu_training_load || null, beschr: ev.description || '' } : { datum: date, sport: 'Run' },
  ev ? null : inp => h('label', null, 'Vorlage', h('select', { onchange: e => { const tp = TEMPLATES[e.target.value]; if (!tp) return; inp.name.value = tp.n; inp.sport.value = tp.sport; inp.min.value = tp.min; inp.beschr.value = tp.d; } }, h('option', { value: '' }, 'Vorlage wählen …'), TEMPLATES.map((tp, i) => h('option', { value: i }, tp.n)))));
  if (!v) return;
  const body = { start_date_local: v.datum + 'T00:00:00', name: v.name || 'Training', description: v.beschr };
  if (v.sport === 'Note') body.category = 'NOTE'; else { body.category = 'WORKOUT'; body.type = v.sport; if (v.min) body.moving_time = v.min * 60; if (v.load) body.icu_training_load = Math.round(v.load); }
  try {
    if (ev) await icu.req('/events/' + ev.id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    else await icu.req('/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    icu.clear(); toast('In intervals.icu eingetragen'); render();
  } catch (e) { toast(e.message, 5000); }
}

/* ---------- OL-Auswertung ---------- */
const FEHLER = ['', 'Routenwahl', 'Postenanlauf', 'Postenabgang', 'Kartenlesen, Richtung', 'Verbotenes Gebiet, Durchgang übersehen', 'Stempel nicht quittiert', 'Konzentration', 'Tempo, körperlich', 'Anderes'];
const DISZ = ['Sprint', 'Doppelsprint', 'Knock-out-Sprint', 'Urban Long', 'Mitteldistanz', 'Langdistanz', 'Sprintstaffel', 'Staffel', 'Training Sprint', 'Training Wald'];
/* Erwartete Zeit je Posten: Bestzeit x persoenlicher Index (Median eigener/bester Zeit), wie bei WinSplits.
   Verlust = eigene Zeit minus erwartete Zeit; als Fehler markiert ab 10 s und 10 %. */
function olCalc(r) {
  const P = r.posten || []; const ratios = P.filter(p => p.zeit && p.best).map(p => p.zeit / p.best).sort((a, b) => a - b);
  const idx = ratios.length ? ratios[Math.floor(ratios.length / 2)] : 1;
  let loss = 0, tot = 0, nErr = 0; const byType = {};
  const legs = P.map(p => {
    const erw = p.best ? p.best * idx : null;
    const auto = erw != null ? Math.max(0, p.zeit - erw) : 0;
    const v = p.verlust != null && p.verlust !== '' ? Number(p.verlust) : (auto >= 10 && auto >= erw * 0.1 ? Math.round(auto) : 0);
    tot += p.zeit || 0; loss += v; if (v > 0 || p.fehler) nErr++;
    if (v > 0 && p.fehler) byType[p.fehler] = (byType[p.fehler] || 0) + v;
    if (v > 0 && !p.fehler) byType['nicht zugeordnet'] = (byType['nicht zugeordnet'] || 0) + v;
    return { ...p, erw, auto, v };
  });
  return { idx, legs, loss, tot, nErr, byType, lossPct: tot ? loss / tot * 100 : 0 };
}
function olStats(runs) {
  const by = {}; let pct = 0, stamp = 0, errs = 0;
  let nPct = 0;
  runs.forEach(r => { const c = olCalc(r); if ((r.posten || []).some(p => p.best)) { pct += c.lossPct; nPct++; } errs += c.nErr; for (const [k, v] of Object.entries(c.byType)) by[k] = (by[k] || 0) + v; if (r.stempelProblem || (r.posten || []).some(p => p.fehler === 'Stempel nicht quittiert')) stamp++; });
  const top = Object.entries(by).filter(([k]) => k !== 'nicht zugeordnet').sort((a, b) => b[1] - a[1])[0];
  return { by, avgPct: nPct ? pct / nPct : 0, stamp, errs, topType: top && top[0] };
}
views.ol = el => {
  const runs = [...data.ollaeufe].sort((a, b) => a.datum < b.datum ? 1 : -1);
  const st = olStats(runs);
  const head = h('div', { class: 'spread' }, h('h1', null, 'OL-Auswertung'), h('div', { class: 'row' }, h('button', { class: 'ghost', onclick: () => { const r = { id: uid(), datum: today(), anlass: '', art: 'Training', disziplin: 'Training Wald', posten: [] }; data.ollaeufe.push(r); changed(); location.hash = 'ol-' + r.id; } }, 'Training erfassen'), h('button', { onclick: () => { const r = { id: uid(), datum: today(), anlass: '', art: 'Wettkampf', disziplin: 'Sprint', posten: [] }; data.ollaeufe.push(r); changed(); location.hash = 'ol-' + r.id; } }, 'Wettkampf erfassen')));
  if (!runs.length) { rc(el, head, h('div', { class: 'empty' }, 'Noch keine Läufe. Erfassen Sie Wettkämpfe und OL-Trainings mit Zwischenzeiten, dann zeigt die App Zeitverlust pro Posten, Fehlerarten und den Verlauf.')); return; }
  const maxT = Math.max(1, ...Object.values(st.by));
  const kpis = h('div', { class: 'kpis', style: 'grid-template-columns:repeat(auto-fit,minmax(140px,1fr))' },
    h('div', { class: 'kpi' }, h('b', null, runs.length), h('span', null, 'Läufe ausgewertet')),
    h('div', { class: 'kpi' }, h('b', null, st.avgPct.toFixed(1) + ' %'), h('span', null, 'Ø Zeitverlust durch Fehler')),
    h('div', { class: 'kpi' }, h('b', null, (st.errs / runs.length).toFixed(1)), h('span', null, 'Fehler pro Lauf')),
    h('div', { class: 'kpi' }, h('b', { style: st.stamp ? 'color:var(--route)' : null }, st.stamp), h('span', null, 'Läufe mit Stempelproblem')));
  const types = h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Zeitverlust nach Fehlerart'), Object.entries(st.by).sort((a, b) => b[1] - a[1]).map(([k, v]) => h('div', { class: 'hbar' }, h('span', null, k), h('div', { class: 'bar' }, h('i', { style: 'width:' + v / maxT * 100 + '%' })), h('span', null, fmtT(v)))));
  const trend = h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Verlauf Zeitverlust'), [...runs].reverse().slice(-12).map(r => { const c = olCalc(r); return h('div', { class: 'hbar' }, h('span', null, fmtDs(r.datum)), h('div', { class: 'bar' }, h('i', { style: 'width:' + Math.min(100, c.lossPct * 4) + '%' })), h('span', null, c.lossPct.toFixed(1) + ' %')); }));
  const byD = {}; runs.forEach(r => { if (r.km && r.laufzeit) { const k = r.disziplin; (byD[k] = byD[k] || []).push(parseT(r.laufzeit) / 60 / r.km); } });
  const kmL = h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'km-Leistung nach Disziplin'), Object.keys(byD).length ? h('table', null, h('tbody', null, Object.entries(byD).map(([k, v]) => h('tr', null, h('td', null, k), h('td', null, fmtT(v.reduce((a, b) => a + b, 0) / v.length * 60) + ' min/km'), h('td', { class: 'muted' }, v.length + ' Läufe'))))) : h('p', { class: 'muted' }, 'Laufzeit und Bahnlänge erfassen.'));
  const tbl = h('table', { class: 'stack' }, h('thead', null, h('tr', null, ['Datum', 'Anlass', 'Disziplin', 'Zeit', 'Rang', 'Verlust', 'Hauptfehler'].map(x => h('th', null, x)))),
    h('tbody', null, runs.map(r => { const c = olCalc(r); const top = Object.entries(c.byType).sort((a, b) => b[1] - a[1])[0]; return h('tr', null, h('td', null, fmtDs(r.datum)), h('td', null, h('a', { href: '#ol-' + r.id }, r.anlass || 'ohne Namen'), isTrain(r) ? [' ', h('span', { class: 'tag prioTraining' }, 'Training')] : null), h('td', null, r.disziplin), h('td', null, r.laufzeit || fmtT(c.tot)), h('td', null, r.rang ? r.rang + (r.teilnehmer ? '/' + r.teilnehmer : '') : ''), h('td', null, c.loss ? fmtT(c.loss) + ' (' + c.lossPct.toFixed(1) + ' %)' : ''), h('td', null, top ? top[0] : '')); })));
  rc(el, head, kpis, h('div', { class: 'grid', style: 'margin-top:16px' }, types, trend, kmL), h('h2', null, 'Alle Läufe'), h('div', { class: 'card scroll' }, tbl));
};
const isTrain = r => r.art ? r.art === 'Training' : /^Training/.test(r.disziplin || '');
/* ---------- Ranglisten mit Zwischenzeiten von Swiss Orienteering (o-l.ch) ---------- */
const SOLV = 'https://gateway.swiss-orienteering.ch/cgi-bin/';
const solv = {
  async lists(year) { const r = await fetch(SOLV + 'fixtures?&mode=results&year=' + encodeURIComponent(year) + '&json=1'); if (!r.ok) throw new Error('Swiss Orienteering antwortet mit ' + r.status); return (await r.json()).ResultLists || []; },
  async csv(id) { const r = await fetch(SOLV + 'results?type=rang&rl_id=' + encodeURIComponent(id) + '&kind=all&zwizt=1&csv=1'); if (!r.ok) throw new Error(r.status === 404 ? 'Zu diesem Lauf gibt es keine Rangliste mit Zwischenzeiten.' : 'Swiss Orienteering antwortet mit ' + r.status); return new TextDecoder('windows-1252').decode(await r.arrayBuffer()); },
  time(t) { t = String(t || '').trim(); return /^\d+(:\d{1,2}){1,2}$/.test(t) ? t.split(':').map(Number).reduce((a, b) => a * 60 + b, 0) : null; },
  /* CSV: Kategorie;Laenge;Steigung;PoAnz;Rang;Name;Jahrgang;Ort;Club;Zeit;Startzeit;Zielzeit; danach Paare Postennummer;kumulierte Zeit */
  parse(text) {
    const rows = text.split(/\r?\n/).slice(1).filter(l => l.trim()).map(l => {
      const f = l.split(';'), zeit = solv.time(f[9]), cum = [];
      for (let i = 12; i + 1 < f.length; i += 2) cum.push({ code: f[i], t: solv.time(f[i + 1]) });
      const legs = cum.map((c, i) => c.t != null && (i === 0 || cum[i - 1].t != null) ? c.t - (i ? cum[i - 1].t : 0) : null);
      legs.push(zeit != null && (!cum.length || cum[cum.length - 1].t != null) ? zeit - (cum.length ? cum[cum.length - 1].t : 0) : null);
      return { kat: f[0], km: parseFloat(f[1]) || null, hm: parseFloat(f[2]) || null, rang: parseInt(f[4]) || null, name: f[5] || '', jg: f[6] || '', club: f[8] || '', zeit, codes: cum.map(c => c.code).join(','), legs };
    });
    const kats = {}; rows.forEach(x => (kats[x.kat] = kats[x.kat] || []).push(x)); return kats;
  },
  /* Beste Teilzeit pro Teilstrecke unter allen mit gleicher Postenfolge in der Kategorie */
  best(list, me) { return me.legs.map((_, i) => { let b = null; list.forEach(x => { if (x.codes === me.codes && x.legs[i] > 0 && (b == null || x.legs[i] < b)) b = x.legs[i]; }); return b; }); }
};
function solvBox(r, done) {
  const box = h('div', { class: 'card', style: 'margin-bottom:12px' });
  const msg = t => h('p', { class: 'muted small', style: 'margin:8px 0 0' }, t);
  const start = () => rc(box, h('div', { class: 'spread' }, h('div', null, h('b', null, 'Rangliste von Swiss Orienteering'), h('div', { class: 'small muted' }, r.solv ? 'Übernommen: ' + r.solv.name + ', ' + r.solv.kat + '. Erneut laden überschreibt die Zeiten.' : 'Zwischenzeiten, Bestzeiten pro Teilstrecke, Rang und Rückstand direkt aus der offiziellen Rangliste übernehmen.')), h('button', { class: 'ghost', onclick: load }, 'Rangliste laden')));
  async function load() {
    rc(box, msg('Ranglisten werden geladen …'));
    try {
      const year = (r.datum || today()).slice(0, 4), all = await solv.lists(year);
      const near = all.filter(x => Math.abs(daysBetween(x.EventDate, r.datum || today())) <= 1), list = (near.length ? near : all).sort((a, b) => a.EventDate < b.EventDate ? 1 : -1);
      if (!list.length) { rc(box, msg('Für ' + year + ' sind keine Ranglisten veröffentlicht.'), h('button', { class: 'ghost mini', onclick: start }, 'Zurück')); return; }
      const sel = h('select', { 'aria-label': 'Lauf' }, list.map(x => h('option', { value: x.ResultListID }, fmtDs(x.EventDate) + ' · ' + x.EventName + (x.SubTitle ? ' (' + x.SubTitle + ')' : '') + (x.EventMap ? ' · ' + x.EventMap : ''))));
      rc(box, h('b', null, 'Rangliste von Swiss Orienteering'), near.length ? null : msg('Am ' + fmtD(r.datum) + ' ist kein Lauf mit Rangliste verzeichnet. Zur Auswahl stehen alle Läufe ' + year + '.'),
        h('div', { class: 'row', style: 'margin-top:8px' }, h('label', { style: 'flex:1;min-width:220px' }, 'Lauf', sel), h('button', { onclick: () => pick(list.find(x => String(x.ResultListID) === sel.value)) }, 'Weiter'), h('button', { class: 'ghost', onclick: start }, 'Abbrechen')));
    } catch (e) { rc(box, msg('Die Ranglisten konnten nicht geladen werden: ' + e.message), h('button', { class: 'ghost mini', onclick: start }, 'Zurück')); }
  }
  async function pick(ev) {
    rc(box, msg('Rangliste «' + ev.EventName + '» wird geladen …'));
    try {
      const kats = solv.parse(await solv.csv(ev.ResultListID)), names = Object.keys(kats); if (!names.length) throw new Error('Die Rangliste ist leer.');
      const mine = LS.get('solvName', ''), lc = s0 => String(s0).toLowerCase();
      let kat0 = r.kategorie && kats[r.kategorie] ? r.kategorie : names[0];
      if (mine) { const k = names.find(n => kats[n].some(x => lc(x.name) === lc(mine))); if (k) kat0 = k; }
      const kSel = h('select', { 'aria-label': 'Kategorie' }, names.map(n => h('option', { selected: n === kat0 }, n))), pSel = h('select', { 'aria-label': 'Läuferin oder Läufer' });
      const fill = () => rc(pSel, kats[kSel.value].map((x, i) => h('option', { value: i, selected: mine && lc(x.name) === lc(mine) }, (x.rang ? x.rang + '. ' : '') + x.name + (x.zeit ? ' · ' + fmtT(x.zeit) : ''))));
      kSel.addEventListener('change', fill); fill();
      rc(box, h('b', null, ev.EventName), h('div', { class: 'grid2', style: 'margin-top:8px' }, h('label', null, 'Kategorie', kSel), h('label', null, 'Läuferin oder Läufer', pSel)),
        h('div', { class: 'row end', style: 'margin-top:10px' }, h('button', { class: 'ghost', onclick: start }, 'Abbrechen'), h('button', { onclick: async () => {
          const list = kats[kSel.value], me = list[Number(pSel.value)]; if (!me) return;
          if (me.legs.some(z => !(z > 0))) { toast('Bei diesem Eintrag fehlen Zwischenzeiten (Posten nicht gestempelt oder nicht klassiert). Die Zeiten können nicht übernommen werden.', 7000); return; }
          if ((r.posten || []).length && !await ask('Zwischenzeiten ersetzen?', 'Die erfassten Zeiten werden durch die Rangliste ersetzt. Fehlerarten und Notizen bleiben, wenn die Postenzahl gleich ist.', 'Ersetzen', 'Abbrechen')) return;
          const best = solv.best(list, me), old = (r.posten || []).length === me.legs.length ? r.posten : [], win = list.find(x => x.rang === 1);
          r.posten = me.legs.map((z, i) => ({ zeit: z, best: best[i], fehler: old[i]?.fehler || '', notiz: old[i]?.notiz || '', verlust: old[i]?.verlust ?? null }));
          r.art = 'Wettkampf'; r.zeitenGps = false; r.kategorie = me.kat; r.laufzeit = fmtT(me.zeit); r.rang = me.rang; r.teilnehmer = list.filter(x => x.rang).length || list.length;
          r.rueckstand = win && win.zeit && me.zeit ? fmtT(me.zeit - win.zeit) : ''; if (me.km) r.km = me.km; if (me.hm) r.hm = me.hm;
          if (!r.anlass) r.anlass = ev.EventName; if (!r.ort) r.ort = ev.EventMap || ev.EventCity || '';
          r.solv = { id: ev.ResultListID, name: me.name, kat: me.kat }; LS.set('solvName', me.name); r.gpsOffset = null; r.gpsManual = false;
          changed(); toast(me.legs.length + ' Teilstrecken aus der Rangliste übernommen'); done();
        } }, 'Übernehmen')));
    } catch (e) { rc(box, msg('Die Rangliste konnte nicht geladen werden: ' + e.message), h('button', { class: 'ghost mini', onclick: start }, 'Zurück')); }
  }
  start(); return box;
}
function parseList(t) { return String(t).split(/[\n\t;, ]+/).map(x => x.trim()).filter(Boolean).map(parseT); }
function legsFrom(list, cum) { if (!cum) return list; return list.map((v, i) => v - (i ? list[i - 1] : 0)); }
views.olEdit = (el, id) => {
  const r = data.ollaeufe.find(x => x.id === id);
  if (!r) { rc(el, h('div', { class: 'empty' }, 'Lauf nicht gefunden. ', h('a', { href: '#ol' }, 'Zur Übersicht'))); return; }
  if (!r.art) r.art = isTrain(r) ? 'Training' : 'Wettkampf';
  const train = r.art === 'Training';
  /* Training: keine Rangliste und keine SI-Zwischenzeiten nötig. Die Auswertung läuft über Karte und GPS-Route. */
  const F = [['datum', 'Datum', 'date'], ['art', 'Art', 'select', ['Wettkampf', 'Training']], ['anlass', train ? 'Training (Name)' : 'Anlass'], ['disziplin', 'Disziplin', 'select', DISZ], ['ort', 'Ort, Karte'], ...(train ? [] : [['kategorie', 'Kategorie']]), ['laufzeit', 'Laufzeit (h:mm:ss)'], ...(train ? [] : [['rang', 'Rang', 'number'], ['teilnehmer', 'Teilnehmende', 'number'], ['rueckstand', 'Rückstand auf Sieger (m:ss)']]), ['km', 'Bahnlänge km', 'number'], ['hm', 'Steigung m', 'number'], ['gefuehl', 'Gefühl (1 bis 10)', 'number']];
  const set = (k, v) => { r[k] = v; changed(); };
  const fields = h('div', { class: 'grid2' }, F.map(([k, l, t, o]) => {
    const inp = t === 'select' ? h('select', null, o.map(x => h('option', { selected: r[k] === x }, x))) : h('input', { type: t || 'text', step: k === 'km' ? '0.1' : null });
    if (t !== 'select') inp.value = r[k] ?? '';
    inp.id = 'ol_' + k; inp.addEventListener('change', () => { set(k, t === 'number' ? (inp.value === '' ? null : Number(inp.value)) : inp.value); if (k === 'art') { if (r.art === 'Training' && !/^Training/.test(r.disziplin || '')) r.disziplin = 'Training Wald'; if (r.art === 'Wettkampf' && /^Training/.test(r.disziplin || '')) r.disziplin = 'Sprint'; render(); } }); return h('label', null, l, inp);
  }));
  const chk = h('input', { type: 'checkbox', style: 'width:auto;min-height:24px', checked: !!r.stempelProblem, id: 'ol_stempel', onchange: e => set('stempelProblem', e.target.checked) });
  const note = h('textarea', { id: 'ol_notiz', rows: 4 }); note.value = r.notiz || ''; note.addEventListener('change', () => set('notiz', note.value));
  const fokus = h('input', { id: 'ol_fokus', placeholder: 'z. B. Stempelquittung, Vorauslesen' }); fokus.value = r.fokus || ''; fokus.addEventListener('change', () => set('fokus', fokus.value));
  const own = h('textarea', { class: 'code', rows: 5, id: 'ol_own', placeholder: '0:42\n1:15\n0:58 …' }); own.value = (r.posten || []).map(p => fmtT(p.zeit)).join('\n');
  const best = h('textarea', { class: 'code', rows: 5, id: 'ol_best', placeholder: '0:40\n1:02\n0:55 …' }); best.value = (r.posten || []).map(p => p.best ? fmtT(p.best) : '').join('\n');
  const cum = h('input', { type: 'checkbox', style: 'width:auto;min-height:24px', id: 'ol_cum' });
  const legBox = h('div');
  const drawLegs = () => {
    const c = olCalc(r);
    if (!c.legs.length) { rc(legBox, h('p', { class: 'muted' }, 'Noch keine Postenzeiten.')); return; }
    rc(legBox, 
      h('div', { class: 'kpis', style: 'grid-template-columns:repeat(auto-fit,minmax(130px,1fr));margin:10px 0' },
        h('div', { class: 'kpi' }, h('b', null, fmtT(c.tot)), h('span', null, 'Summe Teilstrecken')),
        h('div', { class: 'kpi' }, h('b', { style: 'color:var(--route)' }, fmtT(c.loss)), h('span', null, 'Zeitverlust (' + c.lossPct.toFixed(1) + ' %)')),
        h('div', { class: 'kpi' }, h('b', null, c.idx.toFixed(2)), h('span', null, 'Leistungsindex (1.00 = Bestzeit)'))),
      h('div', { class: 'scroll' }, h('table', { class: 'legs stack' }, h('thead', null, h('tr', null, ['Posten', 'Eigene', 'Beste', 'Erwartet', 'Verlust (s)', 'Fehlerart', 'Notiz', ...(c.legs.some(p => p.gps) ? ['Gelaufen', 'Luftlinie', 'Umweg', 'Tempo', 'Puls'] : [])].map(x => h('th', null, x)))),
        h('tbody', null, c.legs.map((p, i) => {
          const vIn = h('input', { type: 'number', min: 0, style: 'width:80px;min-height:36px', 'aria-label': 'Verlust Posten ' + (i + 1), placeholder: p.auto >= 1 ? String(Math.round(p.auto)) : '0' });
          vIn.value = r.posten[i].verlust ?? ''; vIn.addEventListener('change', () => { r.posten[i].verlust = vIn.value === '' ? null : Number(vIn.value); changed(); drawLegs(); });
          const sel = h('select', { 'aria-label': 'Fehlerart Posten ' + (i + 1), onchange: e => { r.posten[i].fehler = e.target.value; changed(); drawLegs(); } }, FEHLER.map(f => h('option', { value: f, selected: (p.fehler || '') === f }, f || '(kein Fehler)')));
          const nIn = h('input', { style: 'min-height:36px', 'aria-label': 'Notiz Posten ' + (i + 1) }); nIn.value = p.notiz || ''; nIn.addEventListener('change', () => { r.posten[i].notiz = nIn.value; changed(); });
          return h('tr', null, h('td', null, i === c.legs.length - 1 && r.zielPosten ? 'Ziel' : String(i + 1)), h('td', null, fmtT(p.zeit)), h('td', null, fmtT(p.best)), h('td', { class: 'muted' }, p.erw ? fmtT(p.erw) : ''), h('td', { class: p.v > 0 ? 'loss' : 'ok' }, vIn), h('td', null, sel), h('td', null, nIn), ...(c.legs.some(q => q.gps) ? (p.gps ? [h('td', null, Math.round(p.gps.dist) + ' m'), h('td', null, Math.round(p.gps.luft) + ' m'), h('td', { class: p.gps.dist / p.gps.luft > 1.25 ? 'loss' : null }, p.gps.luft ? '+' + Math.round((p.gps.dist / p.gps.luft - 1) * 100) + ' %' : ''), h('td', null, p.gps.dist ? fmtT(p.zeit / p.gps.dist * 1000) + '/km' : ''), h('td', null, p.gps.hf ? Math.round(p.gps.hf) : '')] : [h('td'), h('td'), h('td'), h('td'), h('td')]) : []));
        })))),
      h('p', { class: 'muted small' }, 'Erwartet = Bestzeit mal Ihr Leistungsindex (Median über alle Posten). Ein Verlust ab 10 s und 10 % wird als Fehler vorgeschlagen. Sie können den Verlust pro Posten überschreiben.'));
  };
  const calc = () => {
    const o = legsFrom(parseList(own.value), cum.checked), b = legsFrom(parseList(best.value), cum.checked);
    if (o.some(x => x == null) || b.some(x => x == null)) { toast('Zeiten nicht lesbar. Format m:ss, eine Zeit pro Zeile.'); return; }
    const old = r.posten || [];
    r.posten = o.map((z, i) => ({ zeit: z, best: b[i] ?? null, fehler: old[i]?.fehler || '', notiz: old[i]?.notiz || '', verlust: old[i]?.verlust ?? null }));
    changed(); drawLegs(); if (window.TA.olRecalc) window.TA.olRecalc(); toast(r.posten.length + ' Teilstrecken übernommen');
  };
  drawLegs.sync = () => { own.value = (r.posten || []).map(p => fmtT(p.zeit)).join('\n'); best.value = (r.posten || []).map(p => p.best ? fmtT(p.best) : '').join('\n'); cum.checked = false; };
  drawLegs();
  rc(el, 
    h('p', null, h('a', { href: '#ol' }, '‹ OL-Auswertung')),
    h('h1', null, r.anlass || (train ? 'Neues Training' : 'Neuer Lauf')),
    h('div', { class: 'card' }, fields, train ? null : h('label', { style: 'display:flex;gap:10px;align-items:center;margin-top:12px' }, chk, 'Stempel nicht registriert oder nachgestempelt'), h('label', { style: 'margin-top:12px' }, 'Technikfokus', fokus), h('label', { style: 'margin-top:12px' }, 'Notizen zum Lauf (Routenwahlen, Erkenntnisse)', note)),
    window.TA.olExtra ? window.TA.olExtra(r, drawLegs) : null,
    h('h2', null, train ? 'Zwischenzeiten (optional)' : 'Zwischenzeiten'),
    train ? null : solvBox(r, () => render()),
    h('div', { class: 'card' },
      train ? h('p', { class: 'small' }, 'Für Trainings ohne SI braucht es hier keine Eingabe. Oben «Route einpassen», Posten setzen und «Postenzeiten aus GPS» wählen, dann erscheinen die Teilstrecken hier.') : null,
      h('p', { class: 'muted small' }, 'Teilstrecken aus SportIdent-Auszug, WinSplits oder Livelox einfügen, eine Zeit pro Zeile (auch durch Tab oder Leerzeichen getrennt). Beste Zeiten = schnellste Teilstrecke im Feld oder der Kategorie.'),
      h('div', { class: 'grid2' }, h('label', null, 'Eigene Teilstrecken', own), h('label', null, 'Beste Teilstrecken', best)),
      h('div', { class: 'row', style: 'margin-top:10px' }, h('label', { style: 'display:flex;gap:8px;align-items:center' }, cum, 'Zeiten sind kumuliert (Laufzeit bei Posten)'), h('button', { onclick: calc }, 'Berechnen')),
      legBox),
    h('div', { class: 'row end', style: 'margin-top:20px' }, h('button', { class: 'danger', onclick: async () => { if (await ask('Lauf löschen?', 'Die Auswertung «' + (r.anlass || 'ohne Namen') + '» wird entfernt.', 'Löschen', 'Abbrechen')) { data.ollaeufe = data.ollaeufe.filter(x => x !== r); changed(); location.hash = 'ol'; } } }, 'Lauf löschen'), h('a', { class: 'btn', href: '#ol', style: 'display:inline-flex;align-items:center;text-decoration:none' }, 'Fertig')));
};

/* ---------- Plan ---------- */
views.plan = el => {
  const t = today(); const P = data.phasen;
  const cols = ['#13242e', '#2f8fd1', '#a8551b', '#5b8a3a', '#d6127e'];
  let tl = null;
  if (P.length) {
    const a = P[0].von, b = P[P.length - 1].bis, L = daysBetween(a, b) + 1;
    tl = h('div', { class: 'timeline', role: 'img', 'aria-label': 'Phasen der Saison' }, P.map((p, i) => h('div', { style: `flex:${daysBetween(p.von, p.bis) + 1};background:${cols[i % cols.length]}`, title: p.name + ': ' + fmtD(p.von) + ' bis ' + fmtD(p.bis) }, p.name)));
    if (t >= a && t <= b) tl.append(h('span', { class: 'today', style: 'left:' + daysBetween(a, t) / L * 100 + '%' }));
  }
  const wtab = h('tbody');
  const fillW = (act = []) => {
    rc(wtab, ...data.wochen.map((w, i) => {
      const e = addDays(w.ab, 6), mine = act.filter(a => { const d = a.start_date_local.slice(0, 10); return d >= w.ab && d <= e; });
      const run = mine.filter(a => isRun(a.type)).reduce((x, a) => x + a.moving_time, 0), tot = mine.reduce((x, a) => x + a.moving_time, 0);
      const past = w.ab <= t;
      const inp = (k, step) => { const x = h('input', { type: k === 'bemerkung' ? 'text' : 'number', step, style: 'min-height:34px;padding:4px 6px;font-size:14px', 'aria-label': k + ' Woche ' + w.ab }); x.value = w[k] ?? ''; x.addEventListener('change', () => { w[k] = k === 'bemerkung' ? x.value : (x.value === '' ? null : Number(x.value)); changed(); }); return x; };
      const wt = weekType(w), sel = h('select', { style: 'min-height:34px;padding:4px 6px;font-size:14px', 'aria-label': 'Wochentyp Woche ' + w.ab }, h('option', { value: '' }, 'Automatisch' + (wt && wt.auto ? ' (' + wt.typ + ')' : '')), WTYP.map(x => h('option', { value: x }, x))); sel.value = WTYP.includes(w.typ) ? w.typ : ''; sel.addEventListener('change', () => { if (sel.value) w.typ = sel.value; else delete w.typ; changed(); fillW(act); });
      return h('tr', { class: t >= w.ab && t <= e ? 'now' : null }, h('td', null, fmtDs(w.ab)), h('td', null, w.phase), h('td', null, sel), h('td', { style: 'width:80px' }, inp('lauf', '0.5')), h('td', null, past && icu.ok() ? hrs(run) : ''), h('td', { style: 'width:80px' }, inp('total', '0.5')), h('td', null, past && icu.ok() ? hrs(tot) : ''), h('td', null, inp('bemerkung')));
    }));
  };
  fillW();
  const secs = h('div');
  const drawSecs = () => rc(secs, ...data.plan.map((sec, i) => {
    const box = editableText(sec.titel, () => sec.text, v => { sec.text = v; });
    box.querySelector('.spread').append(h('div', { class: 'row' },
      i > 0 ? h('button', { class: 'ghost mini', 'aria-label': 'Nach oben', onclick: () => { data.plan.splice(i - 1, 0, data.plan.splice(i, 1)[0]); changed(); drawSecs(); } }, '↑') : null,
      h('button', { class: 'ghost mini', onclick: async () => { const v = await form('Abschnitt umbenennen', [{ k: 'titel', l: 'Titel', full: true }], { titel: sec.titel }); if (v) { sec.titel = v.titel; changed(); drawSecs(); } } }, 'Titel'),
      h('button', { class: 'danger mini', onclick: async () => { if (await ask('Abschnitt löschen?', '«' + sec.titel + '» wird aus dem Plan entfernt.', 'Löschen', 'Abbrechen')) { data.plan.splice(i, 1); changed(); drawSecs(); } } }, 'Löschen')));
    return box;
  }));
  drawSecs();
  rc(el, 
    h('h1', null, 'Trainingsplan'), tl,
    h('div', { class: 'grid' }, P.map((p, i) => h('div', { class: 'card', style: 'border-top:6px solid ' + cols[i % cols.length] }, h('b', null, p.name), h('div', { class: 'small muted' }, fmtDs(p.von) + ' bis ' + fmtDs(p.bis)), h('p', { class: 'small' }, p.schwerpunkt)))),
    h('div', { class: 'spread' }, h('h2', null, 'Wochen: Soll und Ist'), h('button', { class: 'ghost mini', onclick: () => { const last = data.wochen[data.wochen.length - 1]; data.wochen.push({ ab: last ? addDays(last.ab, 7) : monday(t), phase: last?.phase || '', lauf: null, total: null, bemerkung: '' }); changed(); render(); } }, 'Woche anfügen')),
    h('p', { class: 'muted small' }, 'Soll in Stunden, direkt änderbar. Ist aus intervals.icu (Laufen = alle Lauf-Aktivitäten). Typ «Automatisch» leitet Aufbau, Peak und Deload aus den Soll-Stunden ab: Deload ab 12 % weniger als in der Vorwoche, Peak ist die Woche davor.'),
    h('div', { class: 'card scroll' }, h('table', { class: 'stack' }, h('thead', null, h('tr', null, ['Woche ab', 'Phase', 'Typ', 'Soll Laufen', 'Ist Laufen', 'Soll total', 'Ist total', 'Bemerkung'].map(x => h('th', null, x)))), wtab)),
    h('div', { class: 'spread' }, h('h2', null, 'Planabschnitte'), h('button', { class: 'ghost mini', onclick: async () => { const v = await form('Neuer Abschnitt', [{ k: 'titel', l: 'Titel', full: true }]); if (v && v.titel) { data.plan.push({ titel: v.titel, text: '' }); changed(); drawSecs(); } } }, 'Abschnitt hinzufügen')),
    secs);
  if (icu.ok() && data.wochen.length) icu.get('activities', data.wochen[0].ab, t).then(fillW).catch(e => toast(e.message));
};

/* ---------- Anlaesse ---------- */
/* Stufe des Anlasses bestimmt die Vorbereitung: A = Tapering, B = reduziertes Tapering, C und Training = fester Bestandteil im Plan. */
const PRIO = {
  A: { text: 'Tapering', tage: 10 },
  B: { text: 'reduziertes Tapering', tage: 5 },
  C: { text: 'fester Bestandteil im Plan, kein Tapering', tage: 0 },
  Training: { text: 'fester Bestandteil im Plan, kein Tapering', tage: 0 }
};
const prioInfo = p => PRIO[p] || PRIO.C;
/* Tapering, das an einem Tag läuft: { anlass, reduziert, tageBis } oder null */
function taperAt(day) {
  let best = null;
  for (const a of data.anlaesse) { const n = prioInfo(a.prio).tage; if (!n || day >= a.von) continue; const d = daysBetween(day, a.von); if (d <= n && (!best || (a.prio === 'A' && best.anlass.prio !== 'A') || (a.prio === best.anlass.prio && d < best.tageBis))) best = { anlass: a, reduziert: a.prio === 'B', tageBis: d }; }
  return best;
}
const ANL_F = [{ k: 'name', l: 'Name', full: true }, { k: 'von', l: 'Von', t: 'date' }, { k: 'bis', l: 'Bis', t: 'date' }, { k: 'ort', l: 'Ort' }, { k: 'prio', l: 'Priorität', t: 'select', o: ['A', 'B', 'C', 'Training'] }, { k: 'kategorie', l: 'Kategorie' }, { k: 'status', l: 'Anmeldung, Status' }, { k: 'link', l: 'Link (https://…)', full: true }, { k: 'notiz', l: 'Notiz', t: 'textarea', full: true, rows: 3 }];
views.anlaesse = el => {
  const t = today();
  const up = data.anlaesse.filter(a => (a.bis || a.von) >= t).sort((a, b) => a.von < b.von ? -1 : 1);
  const past = data.anlaesse.filter(a => (a.bis || a.von) < t).sort((a, b) => a.von < b.von ? 1 : -1);
  const item = a => h('li', null, h('span', { class: 'date' }, fmtDs(a.von)),
    h('div', { style: 'flex:1' }, h('b', null, a.link && a.link.startsWith('https://') ? h('a', { href: a.link, target: '_blank', rel: 'noopener' }, a.name) : a.name), ' ', h('span', { class: 'tag prio' + a.prio }, a.prio), ' ', h('span', { class: 'small muted' }, prioInfo(a.prio).text),
      h('div', { class: 'small muted' }, [a.bis && a.bis !== a.von ? 'bis ' + fmtDs(a.bis) : '', a.ort, a.kategorie, a.status].filter(Boolean).join(' · ')),
      a.notiz ? h('div', { class: 'small' }, a.notiz) : null),
    h('div', { class: 'row acts' }, a.von >= t ? h('span', { class: 'tag prioC' }, daysBetween(t, a.von) + ' T') : null,
      h('select', { class: 'mini', style: 'width:auto;min-height:30px;padding:2px 6px', 'aria-label': 'Stufe von ' + a.name, onchange: e => { a.prio = e.target.value; changed(); render(); toast(a.name + ': ' + a.prio + ', ' + prioInfo(a.prio).text); } }, ['A', 'B', 'C', 'Training'].map(o => h('option', { value: o, selected: a.prio === o }, o))),
      h('button', { class: 'ghost mini', onclick: async () => { const v = await form('Anlass bearbeiten', ANL_F, a); if (v) { Object.assign(a, v); changed(); render(); } } }, 'Bearbeiten'),
      h('button', { class: 'danger mini', onclick: async () => { if (await ask('Anlass löschen?', a.name + ' wird entfernt.', 'Löschen', 'Abbrechen')) { data.anlaesse = data.anlaesse.filter(x => x !== a); changed(); render(); } } }, 'Löschen')));
  rc(el, 
    h('div', { class: 'spread' }, h('h1', null, 'Anlässe'), h('span', { class: 'small muted' }, 'Version ' + VERSION), h('button', { onclick: async () => { const v = await form('Neuer Anlass', ANL_F, { prio: 'C', von: t }); if (v && v.name) { data.anlaesse.push({ id: uid(), ...v, bis: v.bis || v.von }); changed(); render(); } } }, 'Anlass erfassen')),
    h('div', { class: 'card', style: 'margin-bottom:12px' }, h('table', { class: 'priotab' }, h('tbody', null, [['A', 'Saisonhöhepunkt', 'Tapering (höchstens ' + PRIO.A.tage + ' Tage vor dem Anlass)'], ['B', 'Wichtiger Wettkampf', 'Reduziertes Tapering (' + PRIO.B.tage + ' Tage)'], ['C', 'Trainingswettkampf', 'Fester Bestandteil im Plan, kein Tapering'], ['Training', 'Fixes Training (Club, Kader, Kartentraining)', 'Fester Bestandteil im Plan, kein Tapering']].map(([p, was, regel]) => h('tr', null, h('td', null, h('span', { class: 'tag prio' + p }, p)), h('td', null, was), h('td', null, regel)))))),
    h('div', { class: 'card' }, h('ul', { class: 'list' }, up.map(item))),
    past.length ? [h('h2', null, 'Vergangen'), h('div', { class: 'card' }, h('ul', { class: 'list' }, past.map(item)))] : null);
};

/* ---------- Tagebuch ---------- */
/* Schmerzen ersetzt die früheren Felder Wade und Knie; alte Einträge zeigen den höheren der beiden Werte. */
const pain = x => x.schmerzen ?? (x.wade != null || x.knie != null ? Math.max(x.wade ?? 0, x.knie ?? 0) : null);
const TB_F = [{ k: 'datum', l: 'Datum', t: 'date' }, { k: 'einheit', l: 'Einheit' }, { k: 'dauer', l: 'Dauer (min)', t: 'number', min: 0 }, { k: 'rpe', l: 'Anstrengung RPE (1 bis 10)', t: 'number', min: 1, max: 10 }, { k: 'schmerzen', l: 'Schmerzen (0 bis 10)', t: 'number', min: 0, max: 10 }, { k: 'schlaf', l: 'Schlaf (h)', t: 'number', step: '0.5', min: 0 }, { k: 'letzteSauber', l: 'Letzte Wiederholung sauber', t: 'checkbox' }, { k: 'notiz', l: 'Notiz', t: 'textarea', full: true, rows: 3 }];
views.tagebuch = el => {
  const list = [...data.tagebuch].sort((a, b) => a.datum < b.datum ? 1 : -1);
  const last = [...list].slice(0, 30).reverse();
  const add = async (pre = {}) => { const v = await form('Eintrag', TB_F, { datum: today(), letzteSauber: true, ...pre }); if (v) { data.tagebuch.push({ id: uid(), ...v }); changed(); render(); } };
  const fromIcu = h('div');
  if (icu.ok()) icu.get('activities', addDays(today(), -7), today()).then(ac => {
    const open = ac.filter(a => !data.tagebuch.some(x => x.icuId === a.id));
    if (open.length) rc(fromIcu, h('p', { class: 'muted small' }, 'Aus intervals.icu übernehmen:'), h('div', { class: 'row' }, open.slice(0, 6).map(a => h('button', { class: 'ghost mini', onclick: async () => { const v = await form('Eintrag', TB_F, { datum: a.start_date_local.slice(0, 10), einheit: a.name || a.type, dauer: Math.round((a.moving_time || 0) / 60), letzteSauber: true }); if (v) { data.tagebuch.push({ id: uid(), icuId: a.id, ...v }); changed(); render(); } } }, fmtDs(a.start_date_local.slice(0, 10)) + ' ' + (a.name || a.type)))));
  }).catch(() => {});
  rc(el, 
    h('div', { class: 'spread' }, h('h1', null, 'Tagebuch'), h('button', { onclick: () => add() }, 'Eintrag erfassen')),
    h('p', { class: 'muted' }, 'Nach jeder Einheit: RPE, Schmerzen (0 = beschwerdefrei, Ort in der Notiz), ob die letzte Wiederholung sauber lief.'),
    fromIcu,
    last.length > 2 ? h('div', { class: 'card', style: 'margin:12px 0' }, h('b', null, 'Schmerzen, letzte Einträge'), sparkline([last.map(x => pain(x) ?? 0)], ['var(--route)'], 100)) : null,
    list.length ? h('div', { class: 'card scroll' }, h('table', { class: 'stack' }, h('thead', null, h('tr', null, ['Datum', 'Einheit', 'Dauer', 'RPE', 'Schmerzen', 'Schlaf', 'Notiz', ''].map(x => h('th', null, x)))),
      h('tbody', null, list.map(x => h('tr', null, h('td', null, fmtDs(x.datum)), h('td', null, x.einheit), h('td', null, x.dauer ? x.dauer + ' min' : ''), h('td', null, x.rpe ?? ''), h('td', { style: pain(x) >= 3 ? 'color:var(--route);font-weight:700' : null }, pain(x) ?? ''), h('td', null, x.schlaf ?? ''), h('td', null, (x.letzteSauber === false ? 'Letzte Wdh. nicht sauber. ' : '') + (x.notiz || '')),
        h('td', null, h('div', { class: 'row' }, h('button', { class: 'ghost mini', onclick: async () => { const v = await form('Eintrag', TB_F, { ...x, schmerzen: pain(x) }); if (v) { Object.assign(x, v); delete x.wade; delete x.knie; changed(); render(); } } }, 'Ändern'), h('button', { class: 'danger mini', onclick: async () => { if (await ask('Eintrag löschen?', fmtD(x.datum), 'Löschen', 'Abbrechen')) { data.tagebuch = data.tagebuch.filter(y => y !== x); changed(); render(); } } }, 'Löschen')))))))) : h('div', { class: 'empty' }, 'Noch keine Einträge.'));
};

/* ---------- Aufgaben ---------- */
views.aufgaben = el => {
  const list = [...data.aufgaben].sort((a, b) => (a.erledigt - b.erledigt) || ((a.faellig || '9') < (b.faellig || '9') ? -1 : 1));
  const txt = h('input', { id: 'auf_text', placeholder: 'Neue Aufgabe' }), due = h('input', { type: 'date', id: 'auf_due', style: 'max-width:180px' });
  rc(el, h('h1', null, 'Aufgaben und Fristen'),
    h('form', { class: 'row', style: 'margin-bottom:16px', onsubmit: e => { e.preventDefault(); if (!txt.value.trim()) return; data.aufgaben.push({ id: uid(), text: txt.value.trim(), faellig: due.value, erledigt: false }); txt.value = ''; due.value = ''; changed(); render(); } }, h('div', { style: 'flex:1 1 240px' }, txt), due, h('button', null, 'Hinzufügen')),
    h('div', { class: 'card' }, h('ul', { class: 'list' }, list.map(a => h('li', null,
      h('input', { type: 'checkbox', checked: a.erledigt, style: 'width:24px;min-height:24px;margin-top:2px', 'aria-label': 'erledigt', onchange: e => { a.erledigt = e.target.checked; changed(); render(); } }),
      h('div', { style: 'flex:1;' + (a.erledigt ? 'text-decoration:line-through;opacity:.6' : '') }, a.text, a.faellig ? h('div', { class: 'small muted' }, 'fällig ' + fmtD(a.faellig)) : null),
      h('button', { class: 'danger mini', onclick: () => { data.aufgaben = data.aufgaben.filter(x => x !== a); changed(); render(); } }, 'Löschen'))))));
};

views.profil = el => {
  const w = data.werte;
  rc(el, h('h1', null, 'Athletenprofil'),
    h('div', { class: 'kpis', style: 'grid-template-columns:repeat(auto-fit,minmax(140px,1fr));margin-bottom:16px' }, [['schwelleTempo', 'Schwellentempo'], ['schwellePuls', 'Schwellenpuls'], ['hfMax', 'HF max'], ['ftp', 'FTP Velo (W)']].map(([k, l]) => h('div', { class: 'kpi' }, h('b', null, w[k] ?? '-'), h('span', null, l)))),
    h('div', { class: 'row', style: 'margin-bottom:16px' }, h('button', { class: 'ghost mini', onclick: async () => { const v = await form('Werte', [{ k: 'schwelleTempo', l: 'Schwellentempo (m:ss/km)' }, { k: 'schwellePuls', l: 'Schwellenpuls', t: 'number' }, { k: 'hfMax', l: 'HF max', t: 'number' }, { k: 'ftp', l: 'FTP (W)', t: 'number' }], w); if (v) { Object.assign(w, v); changed(); render(); } } }, 'Werte ändern')),
    editableText('Profil', () => data.profil.text, v => { data.profil.text = v; }));
};
/* SLF-Bulletin: öffentliche CAAML-Schnittstelle. Die Gesamtdatei ist gross (ca. 2 MB), deshalb wird nur der Auszug der eigenen Regionen 30 min zwischengespeichert. */
const SLF = {
  url: 'https://aws.slf.ch/api/bulletin/caaml/de/json', key: 'ta.slf', max: 30 * 60000, busy: null,
  stufe: { low: [1, 'gering', '#ccff66'], moderate: [2, 'mässig', '#ffff00'], considerable: [3, 'erheblich', '#ff9900'], high: [4, 'gross', '#ff0000'], very_high: [5, 'sehr gross', '#a00000'], no_snow: [0, 'kein Schnee', '#cccccc'], no_rating: [0, 'keine Angabe', '#cccccc'] },
  sub: { minus: '-', neutral: '=', plus: '+' },
  problem: { new_snow: 'Neuschnee', wind_slab: 'Triebschnee', persistent_weak_layers: 'Altschnee', wet_snow: 'Nassschnee', gliding_snow: 'Gleitschnee', favourable_situation: 'Günstige Situation', no_distinct_avalanche_problem: 'Kein ausgeprägtes Lawinenproblem', cornices: 'Wechten' },
  zeit: { all_day: '', earlier: 'Vormittag', later: 'Nachmittag' },
  cached() { try { return JSON.parse(localStorage.getItem(this.key)); } catch { return null; } },
  pick(j, ids) {
    const out = {};
    for (const b of j.bulletins || []) for (const id of ids) if ((b.regions || []).some(r => r.regionID === 'CH-' + id)) {
      const ch = (b.customData || {}).CH || {};
      out[id] = { gueltig: b.validTime, publiziert: b.publicationTime, naechste: b.nextUpdate,
        stufen: (b.dangerRatings || []).map(d => ({ w: d.mainValue, sub: ((d.customData || {}).CH || {}).subdivision, zeit: d.validTimePeriod })),
        probleme: (b.avalancheProblems || []).map(p => ({ typ: p.problemType, w: p.dangerRatingValue, zeit: p.validTimePeriod, text: p.comment, kern: ((p.customData || {}).CH || {}).coreZoneText, exp: p.aspects, hoehe: p.elevation })),
        verlauf: (ch.dangerRatingEvolution || []).map(e => ({ d: e.date, w: (e.dangerRating || {}).mainValue })).sort((a, b) => a.d < b.d ? -1 : 1),
        schnee: (b.snowpackStructure || {}).comment, wetter: (b.weatherForecast || {}).comment, tendenz: (b.tendency || []).map(t => t.comment).filter(Boolean).join('') };
    }
    return out;
  },
  async load(ids, force) {
    const c = this.cached(), want = ids.join(',');
    if (!force && c && c.ids === want && Date.now() - c.am < this.max && !(c.naechste && Date.now() > Date.parse(c.naechste) + 5 * 60000 && Date.now() - c.am > 5 * 60000)) return c;
    if (!this.busy) this.busy = (async () => {
      const r = await fetch(this.url, { cache: 'no-store' }); if (!r.ok) throw new Error('SLF antwortet mit ' + r.status);
      const reg = this.pick(await r.json(), ids), n = Object.values(reg)[0];
      const o = { am: Date.now(), ids: want, naechste: n && n.naechste, reg }; localStorage.setItem(this.key, JSON.stringify(o)); return o;
    })().finally(() => { this.busy = null; });
    return this.busy;
  },
  /* SLF liefert Texte teils als HTML. Es wird nur der Text übernommen, nie Markup. */
  text(html) {
    if (!html) return [];
    const dec = t => new DOMParser().parseFromString(t.replace(/<[^>]*>/g, ' ').replace(/</g, '&lt;'), 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
    const out = []; let ul = null, typ = 'p';
    String(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').split(/(<\/?(?:h[1-6]|p|li|ul|ol|br)\b[^>]*>)/i).forEach(tok => {
      const m = /^<(\/?)(h[1-6]|p|li|ul|ol|br)\b/i.exec(tok);
      if (m) { if (!m[1]) typ = /^h/i.test(m[2]) ? 'h' : /^li$/i.test(m[2]) ? 'li' : 'p'; else if (/^(ul|ol)$/i.test(m[2])) typ = 'p'; return; }
      const t = dec(tok); if (!t) return;
      if (typ === 'li') { if (!ul) { ul = h('ul', null); out.push(ul); } ul.append(h('li', null, t)); }
      else { ul = null; out.push(typ === 'h' ? h('p', { class: 'small', style: 'font-weight:600;margin-bottom:2px' }, t) : h('p', null, t)); }
    });
    return out;
  },
  zt(iso) { if (!iso) return ''; const d = new Date(iso); return pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '. ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); },
  badge(w, sub) { const s = this.stufe[w] || [0, w || '?', '#cccccc']; return h('span', { class: 'pill', style: 'background:' + s[2] + ';color:' + (s[0] >= 4 ? '#fff' : '#14181d') + ';font-weight:700' }, (s[0] || '') + (sub && this.sub[sub] ? this.sub[sub] : '') + ' ' + s[1]); },
  hoehe(e) { if (!e) return ''; const f = v => /^\d+$/.test(v) ? v + ' m' : v === 'treeline' ? 'Waldgrenze' : v; return e.lowerBound && e.upperBound ? f(e.lowerBound) + ' bis ' + f(e.upperBound) : e.lowerBound ? 'über ' + f(e.lowerBound) : e.upperBound ? 'unter ' + f(e.upperBound) : ''; },
  card(b) {
    if (!b) return h('p', { class: 'muted' }, 'Für diese Region liegt aktuell kein Bulletin vor.');
    return h('div', null,
      h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:center' }, b.stufen.map(s => h('span', null, this.badge(s.w, s.sub), this.zeit[s.zeit] ? h('span', { class: 'muted small' }, ' ' + this.zeit[s.zeit]) : null))),
      h('p', { class: 'muted small' }, 'Gültig ' + this.zt(b.gueltig && b.gueltig.startTime) + ' bis ' + this.zt(b.gueltig && b.gueltig.endTime) + (b.naechste ? '. Nächste Ausgabe ' + this.zt(b.naechste) : '')),
      b.probleme.map(p => h('div', { style: 'margin:10px 0' },
        h('p', { style: 'margin-bottom:2px' }, h('b', null, this.problem[p.typ] || p.typ), this.zeit[p.zeit] ? ' (' + this.zeit[p.zeit] + ')' : ''),
        h('p', { class: 'small', style: 'margin:2px 0' }, p.kern ? p.kern : [(p.exp || []).join(', '), this.hoehe(p.hoehe)].filter(Boolean).join(', ')),
        this.text(p.text))),
      b.verlauf.length ? h('p', { class: 'small' }, 'Verlauf: ', b.verlauf.map((v, i) => [i ? '  ' : '', fmtDs(v.d) + ' ', this.badge(v.w)])) : null,
      b.schnee ? h('details', null, h('summary', null, 'Schneedecke'), this.text(b.schnee)) : null,
      b.wetter ? h('details', null, h('summary', null, 'Wetter'), this.text(b.wetter)) : null,
      b.tendenz ? h('details', null, h('summary', null, 'Tendenz'), this.text(b.tendenz)) : null);
  }
};
views.lawinen = el => {
  const regs = data.lawinen.regionen, ids = regs.map(r => String(r.id)), boxes = {}, stand = h('span', { class: 'muted small' }, 'Bulletin wird geladen …');
  const fill = c => { regs.forEach(r => rc(boxes[r.id], SLF.card(c.reg[r.id]))); stand.textContent = 'Stand SLF ' + SLF.zt((Object.values(c.reg)[0] || {}).publiziert) + ', abgerufen ' + SLF.zt(c.am); };
  const laden = force => SLF.load(ids, force).then(fill).catch(e => { const c = SLF.cached(); if (c && c.ids === ids.join(',')) fill(c); stand.textContent = 'Abruf nicht möglich (' + e.message + ')' + (c ? '. Angezeigt wird der Stand von ' + SLF.zt(c.am) + '.' : '. Bitte PDF oder SLF-Seite verwenden.'); });
  rc(el, h('h1', null, 'Lawinenbulletin für Touren'),
    h('p', null, data.lawinen.hinweis || ''),
    h('div', { class: 'row', style: 'gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px' }, h('button', { class: 'ghost', onclick: () => { stand.textContent = 'Bulletin wird geladen …'; laden(true); } }, 'Aktualisieren'), stand),
    h('div', { class: 'grid' }, regs.map(r => h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, r.name), h('p', { class: 'muted small' }, 'SLF-Warnregion ' + r.id),
      boxes[r.id] = h('div', { class: 'slf' }, h('p', { class: 'muted' }, '…')),
      h('div', { class: 'row' }, h('a', { class: 'btn', style: 'display:inline-flex;align-items:center;text-decoration:none', href: 'https://aws.slf.ch/api/bulletin/document/regional/de/' + encodeURIComponent(r.id), target: '_blank', rel: 'noopener' }, 'Regionales Bulletin (PDF)'))))),
    h('p', { class: 'muted small' }, 'Quelle: WSL-Institut für Schnee- und Lawinenforschung SLF. Massgebend ist das Bulletin auf slf.ch oder in White Risk.'),
    h('h2', null, 'Weitere Quellen'),
    h('ul', null, h('li', null, h('a', { href: 'https://www.slf.ch/de/lawinenbulletin-und-schneesituation/', target: '_blank', rel: 'noopener' }, 'SLF Lawinenbulletin und Schneesituation')), h('li', null, h('a', { href: 'https://whiterisk.ch/de/conditions', target: '_blank', rel: 'noopener' }, 'White Risk Verhältnisse'))),
    h('p', { class: 'muted small' }, 'Regel im Plan: Tour ersetzt den langen oder einen lockeren Lauf. Am Folgetag keine Laktat- oder Sprinteinheit.'));
  laden(false);
};

/* ---------- Einstellungen ---------- */
views.einstellungen = el => {
  const kind = store.kind();
  const cid = h('input', { id: 'set_cid', placeholder: '1234…apps.googleusercontent.com' }); cid.value = LS.get('clientId', '');
  const path = h('input', { id: 'set_path' }); path.value = LS.get('drivePath', '02_Sport/Trainingsapp');
  const key = h('input', { id: 'set_key', type: 'password', autocomplete: 'off' }); key.value = icu.key();
  const ath = h('input', { id: 'set_ath', placeholder: '0 = eigenes Konto' }); ath.value = LS.get('icuAthlete', '0');
  const imp = h('input', { type: 'file', accept: '.json,application/json', id: 'set_imp' });
  imp.addEventListener('change', async () => {
    const f = imp.files[0]; if (!f) return;
    try { const j = JSON.parse(await f.text()); if (!j.schema) throw new Error('keine Trainingsportal-Datei');
      if (await ask('Daten importieren?', 'Die aktuellen Daten werden durch «' + f.name + '» ersetzt. Im Speicherordner bleibt eine Tagessicherung.', 'Importieren', 'Abbrechen')) { data = normalize(j); changed(); render(); toast('Importiert'); }
    } catch (e) { toast('Import fehlgeschlagen: ' + e.message, 5000); }
  });
  rc(el, h('h1', null, 'Einstellungen'),
    h('section', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Speicherort'),
      h('p', null, 'Alle Daten liegen in einer Datei ', h('b', null, FILE), ' in Ihrem Ordner ', h('b', null, 'Meine Ablage/02_Sport/Trainingsapp'), '. Täglich wird eine Sicherung im Unterordner «backups» abgelegt (30 Tage).'),
      h('div', { class: 'grid' },
        h('div', null, h('h3', null, 'PC: Google-Drive-Ordner'), h('p', { class: 'small' }, 'Mit Google Drive für Desktop (Laufwerk G:). Ordner G:\\Meine Ablage\\02_Sport\\Trainingsapp einmal wählen. Braucht Chrome oder Edge.'),
          folder.supported() ? h('div', { class: 'row' }, h('button', { class: kind === 'folder' ? null : 'ghost', onclick: async () => { LS.set('store', 'folder'); try { await folder.pick(); await load(true); } catch (e) { if (e.name !== 'AbortError') toast(e.message); } updateSync(); render(); } }, folder.dir ? 'Anderen Ordner wählen' : 'Ordner wählen'), folder.dir ? h('span', { class: 'small muted' }, 'Gewählt: ' + folder.dir.name) : null) : h('p', { class: 'muted small' }, 'In diesem Browser nicht verfügbar.')),
        h('div', null, h('h3', null, 'Alle Geräte: Google Drive API'), h('p', { class: 'small' }, 'Für Handy und andere Geräte. Braucht eine eigene Google Client-ID (siehe Anleitung).'),
          h('label', null, 'Google OAuth Client-ID', cid), h('label', { style: 'margin-top:8px' }, 'Pfad in Meine Ablage', path),
          h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: kind === 'drive' ? null : 'ghost', onclick: async () => { LS.set('clientId', cid.value.trim()); LS.set('drivePath', path.value.trim() || '02_Sport/Trainingsapp'); LS.set('store', 'drive'); drive.folderId = null; drive.fileId = null; await connect(); render(); } }, 'Google Drive verwenden')))),
      h('p', { class: 'small muted', style: 'margin-top:12px' }, 'Aktiv: ' + store.impl().label() + (store.ready() ? ', verbunden.' : ', nicht verbunden.'))),
    h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', { style: 'margin-top:0' }, 'intervals.icu'),
      h('p', { class: 'small' }, 'API-Schlüssel in intervals.icu unter Settings, Developer Settings erstellen. Er bleibt nur auf diesem Gerät gespeichert.'),
      h('div', { class: 'grid2' }, h('label', null, 'API-Schlüssel', key), h('label', null, 'Athleten-ID', ath)),
      h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { onclick: async () => { LS.set('icuKey', key.value.trim()); LS.set('icuAthlete', ath.value.trim() || '0'); icu.clear(); try { const a = await icu.req(''); toast('Verbunden mit ' + (a?.name || 'intervals.icu')); } catch (e) { toast('Test fehlgeschlagen: ' + e.message, 5000); } } }, 'Speichern und testen'),
        h('button', { class: 'ghost', onclick: () => { LS.del('icuKey'); key.value = ''; icu.clear(); toast('Schlüssel entfernt'); } }, 'Schlüssel entfernen'))),
    (() => {
      const ck = h('input', { id: 'set_claude', type: 'password', autocomplete: 'off', placeholder: 'sk-ant-…' }); ck.value = LS.get('claudeKey', '');
      return h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', { style: 'margin-top:0' }, 'Claude (Chat und Kartenanalyse)'),
        h('p', { class: 'small' }, 'Für den Chat auf der Startseite und die Routenanalyse braucht die App einen eigenen Claude API-Schlüssel aus der ', h('a', { href: 'https://platform.claude.com/settings/keys', target: '_blank', rel: 'noopener' }, 'Claude Console'), '. Die Nutzung wird dort nach Verbrauch abgerechnet, getrennt vom Claude-Abo. Der Schlüssel bleibt nur auf diesem Gerät.'),
        h('label', null, 'Claude API-Schlüssel', ck),
        h('label', { style: 'display:flex;gap:10px;align-items:center;margin-top:10px;color:var(--ink)' }, h('input', { type: 'checkbox', id: 'set_review', style: 'width:auto;min-height:24px', checked: LS.get('reviewAuto', true) !== false, onchange: e => LS.set('reviewAuto', e.target.checked) }), 'Absolvierte Einheiten automatisch prüfen (beim Öffnen der Startseite, höchstens einmal pro Tag und nur bei neuen Einheiten)'),
        h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { onclick: () => { LS.set('claudeKey', ck.value.trim()); toast('Schlüssel gespeichert'); } }, 'Speichern'), h('button', { class: 'ghost', onclick: () => { LS.del('claudeKey'); ck.value = ''; toast('Schlüssel entfernt'); } }, 'Schlüssel entfernen')));
    })(),
    (() => {
      const p1 = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'new-password', id: 'lock_p1', placeholder: 'mindestens 6 Ziffern' }), p2 = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'new-password', id: 'lock_p2' });
      const setPw = async () => {
        if (p1.value.length < 6) { toast('Die PIN braucht mindestens 6 Zeichen.'); return; }
        if (/^(\d)\1+$/.test(p1.value) || '01234567890123456789'.includes(p1.value) || '98765432109876543210'.includes(p1.value)) { toast('Diese PIN ist zu einfach (gleiche oder fortlaufende Ziffern).', 5000); return; }
        if (p1.value !== p2.value) { toast('Die beiden Eingaben stimmen nicht überein.'); return; }
        if (!crypto.subtle) { toast('Dieser Browser unterstützt die Verschlüsselung nicht.'); return; }
        if (dirty && store.ready()) await save();
        toast('Wird verschlüsselt …', 8000);
        try { const was = vault.on; await vault.enable(p1.value); toast(was ? 'PIN geändert. Fingerabdruck oder Gesicht bitte neu einrichten.' : 'App-Sperre eingeschaltet', 5000); render(); } catch (e) { console.error(e); toast('Die Sperre konnte nicht eingerichtet werden: ' + e.message, 6000); }
      };
      const bioRow = h('div', { style: 'margin-top:14px' });
      if (vault.on) vault.bio.supported().then(ok => rc(bioRow, h('b', null, 'Fingerabdruck oder Gesicht'),
        h('p', { class: 'muted small', style: 'margin:4px 0 8px' }, vault.bio.on ? 'Eingerichtet. Auf dem Sperrbildschirm entsperren Sie mit Fingerabdruck, Gesicht oder Windows Hello. Die PIN bleibt als Rückfall.' : ok ? 'Entsperren mit Fingerabdruck, Gesicht oder Windows Hello statt PIN. Das Gerät legt dafür einen Passkey an. Die PIN bleibt als Rückfall.' : 'Auf diesem Gerät oder in diesem Browser steht keine biometrische Prüfung zur Verfügung. Es gilt die PIN.'),
        vault.bio.on ? h('button', { class: 'ghost', onclick: () => { vault.bio.off(); toast('Biometrische Entsperrung entfernt'); render(); } }, 'Biometrie entfernen')
          : ok ? h('button', { id: 'bio_on', onclick: async () => { try { await vault.bio.enroll(); toast('Biometrische Entsperrung eingerichtet', 4000); render(); } catch (e) { console.warn(e); toast(e.name === 'NotAllowedError' ? 'Abgebrochen.' : e.message, 7000); } } }, 'Fingerabdruck oder Gesicht einrichten') : null));
      return h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', { style: 'margin-top:0' }, 'App-Sperre'),
        h('p', { class: 'muted small' }, (vault.on ? 'Eingeschaltet. ' : 'Ausgeschaltet. Mit der Sperre liegen ') + (vault.on ? 'Die Schlüssel für Claude und intervals.icu, die Google-Anmeldung, die lokale Kopie Ihrer Daten und der Chat-Verlauf liegen auf diesem Gerät verschlüsselt (AES-256).' : 'die Schlüssel für Claude und intervals.icu, die lokale Kopie Ihrer Daten und der Chat-Verlauf auf diesem Gerät verschlüsselt (AES-256).') + ' Entsperrt wird beim Öffnen und nach 10 Minuten ohne Nutzung, mit PIN oder mit Fingerabdruck oder Gesicht. Die PIN wird nirgends gespeichert und lässt sich nicht wiederherstellen.'),
        h('div', { class: 'grid2' }, h('label', null, vault.on ? 'Neue PIN' : 'PIN', p1), h('label', null, 'PIN wiederholen', p2)),
        h('p', { class: 'muted small', style: 'margin:6px 0 0' }, 'Je länger die PIN, desto besser der Schutz. Empfohlen sind 8 Ziffern oder mehr. Buchstaben sind ebenfalls erlaubt.'),
        h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { onclick: setPw }, vault.on ? 'PIN ändern' : 'Sperre einschalten'),
          vault.on ? h('button', { class: 'ghost', onclick: () => vault.lock() }, 'Jetzt sperren') : null,
          vault.on ? h('button', { class: 'danger', onclick: async () => { if (await ask('Sperre ausschalten?', 'Schlüssel und Daten liegen danach wieder unverschlüsselt im Browser dieses Geräts.', 'Ausschalten', 'Abbrechen')) { await vault.disable(); toast('App-Sperre ausgeschaltet'); render(); } } }, 'Sperre ausschalten') : null),
        bioRow,
        h('p', { class: 'muted small', style: 'margin-top:10px' }, 'Die Sperre gilt pro Gerät und Browser. Richten Sie sie am Handy und am PC je einmal ein. Die Daten im Speicherordner auf Google Drive sind durch Ihr Google-Konto geschützt, nicht durch diese PIN.'));
    })(),
    h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', { style: 'margin-top:0' }, 'Daten'),
      h('div', { class: 'row' },
        h('button', { class: 'ghost', onclick: () => { const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })), download: 'trainingsapp-export_' + today() + '.json' }); document.body.append(a); a.click(); a.remove(); } }, 'Export als JSON'),
        h('label', { class: 'btn ghost', style: 'display:inline-flex;align-items:center;background:transparent;color:var(--ink)' }, 'Import aus JSON', h('span', { style: 'position:absolute;left:-9999px' }, imp)),
        h('button', { class: 'ghost', onclick: () => load(true) }, 'Neu laden aus Speicher')),
      h('p', { class: 'small muted' }, 'Stand der Daten: ' + new Date(data.aktualisiert).toLocaleString('de-CH') + '. App-Version ' + VERSION + '.')));
};

views.mehr = el => rc(el, h('h1', null, 'Mehr'), h('div', { class: 'card' }, h('ul', { class: 'list morelist' }, [...document.querySelectorAll('#tabs a.it')].map(a => h('li', { class: a.classList.contains('sub') ? 'subli' : null }, h('a', { href: a.getAttribute('href') }, a.textContent))))));

/* ---------- Menü: Oberkategorien ---------- */
const mobil = () => matchMedia('(max-width:900px)').matches;
function setGrp(g, auf) { g.classList.toggle('zu', !auf); g.querySelector('.gh').setAttribute('aria-expanded', String(auf)); }
document.querySelectorAll('#tabs .grp').forEach(g => {
  const zu = LS.get('menuZu', []); if (zu.includes(g.dataset.g)) setGrp(g, false);
  g.querySelector('.gh').addEventListener('click', () => {
    if (mobil()) { location.hash = (LS.get('menuLetzt', {})[g.dataset.g]) || g.querySelector('a.it').getAttribute('href'); return; }
    const auf = g.classList.contains('zu'); setGrp(g, auf); LS.set('menuZu', [...document.querySelectorAll('#tabs .grp.zu')].map(x => x.dataset.g));
  });
});

/* ---------- Router ---------- */
function render() {
  const hsh = (location.hash || '#heute').slice(1);
  const v = $('#view');
  let name = hsh, arg;
  if (hsh.startsWith('ol-')) { name = 'olEdit'; arg = hsh.slice(3); }
  if (hsh.startsWith('akt-')) { name = 'aktivitaet'; arg = hsh.slice(4); }
  if (hsh.startsWith('plan-')) { name = 'einheit'; arg = hsh.slice(5); }
  if (hsh.startsWith('berg-')) { name = 'berg'; arg = hsh.slice(5); }
  if (!views[name]) name = 'heute';
  const cur = '#' + ({ olEdit: 'ol', aktivitaet: 'kalender', einheit: 'kalender' }[name] || name);
  document.querySelectorAll('#tabs a').forEach(a => a.getAttribute('href') === cur ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('#tabs').classList.toggle('auf-berg', name === 'berg'); document.querySelectorAll('#tabs a.sub').forEach(s => s.classList.toggle('akt', s.getAttribute('href') === '#' + hsh));
  /* Oberkategorien: aktive Gruppe markieren und öffnen, am Handy die Unterpunkte oben in der Ansicht zeigen */
  const st = $('#subtabs'); let grp = null;
  document.querySelectorAll('#tabs .grp').forEach(g => { const on = !!g.querySelector('a[aria-current]'); g.classList.toggle('on', on); if (on) { grp = g; setGrp(g, true); } });
  if (grp) rc(st, [...grp.querySelectorAll('a.it:not(.sub)')].map(a => h('a', { href: a.getAttribute('href'), 'aria-current': a.hasAttribute('aria-current') ? 'page' : null }, a.textContent))); st.hidden = !grp;
  if (grp) { const l = LS.get('menuLetzt', {}); l[grp.dataset.g] = cur; LS.set('menuLetzt', l); }
  try { views[name](v, arg); } catch (e) { console.error(e); rc(v, h('div', { class: 'empty' }, 'Fehler in der Ansicht: ' + e.message)); }
}
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
$('#btnGoogle').addEventListener('click', connect);
$('#btnSave').addEventListener('click', () => save('button'));
addEventListener('beforeunload', e => { if (dirty && store.ready()) { save(); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && store.ready() && !dirty) load(); if (document.visibilityState === 'hidden' && dirty && store.ready()) save(); });
/* Automatisches Speichern ohne Zutun: Die Verbindung zum Speicher (Google-Anmeldung läuft nach rund einer Stunde ab,
   Ordnerfreigabe nach Browser-Neustart) wird beim nächsten Klick still erneuert. Browser erlauben das nur nach einer Nutzeraktion. */
let renewAt = 0;
document.addEventListener('click', e => {
  if (!LS.get('autoConnect', false) || Date.now() < renewAt || e.target.closest('#btnGoogle, dialog') || location.hash === '#einstellungen') return;
  const isDrive = store.kind() === 'drive';
  const need = isDrive ? (!drive.token || drive.token.exp < Date.now() + 600000) && !!LS.get('clientId', '') && !!window.google?.accounts?.oauth2 : !!folder.dir && !folder.granted;
  if (!need) return;
  renewAt = Date.now() + 60000;
  (isDrive ? drive.connect() : folder.regrant()).then(async () => { if (!store.ready()) return; if (dirty) await save(); else await load(); updateSync(); }).catch(() => updateSync());
}, true);
setInterval(() => { if (dirty && store.ready() && !saving) save(); updateSync(); }, 30000);
/* Änderungen anderer Geräte laufend abholen, solange das Fenster sichtbar ist */
let polling = false;
setInterval(async () => {
  if (polling || saving || dirty || !store.ready() || document.visibilityState !== 'visible' || typing() || vault.locked) return;
  polling = true;
  try { const rm = await store.impl().remoteMod(); if (rm && String(rm) !== String(baseMod) && !dirty && !typing()) await load(); } catch (e) { /* nächster Versuch */ }
  polling = false;
}, 20000);

window.TA = { h, s, $, rc, get data() { return data; }, changed, icu, store, LS, toast, ask, form, md, steps, stepItems, views, render, fmtD, fmtDs, fmtT, parseT, today, addDays, monday, daysBetween, iso, parseD, uid, hrs, isRun, olCalc, olStats, sparkline, noIcu, catchView, planWorkout, curPhase, curWeek, weekType, WTYP, nextRaces, TEMPLATES, VERSION, PRIO, prioInfo, taperAt };

/* Spaltentitel fuer die gestapelte Tabellenansicht auf schmalen Bildschirmen */
function labelCells(root) {
  root.querySelectorAll('table.stack').forEach(t => { const hd = [...t.querySelectorAll('thead th')].map(x => x.textContent); t.querySelectorAll('tbody tr').forEach(tr => [...tr.children].forEach((td, i) => { if (hd[i] && !td.dataset.l) td.dataset.l = hd[i]; })); });
}
/* Sperrbildschirm */
function lockScreen() {
  document.querySelector('.app').hidden = true; $('#tabs').hidden = true;
  const pw = h('input', { type: 'password', inputmode: 'numeric', autocomplete: 'current-password', 'aria-label': 'PIN', placeholder: 'PIN', style: 'font-size:20px;letter-spacing:.15em;text-align:center' });
  const bioGo = async () => { err.textContent = 'Bitte am Gerät bestätigen …'; try { await vault.bio.unlock(); location.reload(); } catch (e) { console.warn(e); err.textContent = e.name === 'NotAllowedError' ? 'Abgebrochen. Bitte erneut versuchen oder die PIN eingeben.' : 'Biometrische Entsperrung nicht möglich. Bitte die PIN eingeben.'; } };
  let bioBusy = false; const bioAuto = async () => { if (bioBusy || document.visibilityState !== 'visible') return; bioBusy = true; try { await bioGo(); } finally { bioBusy = false; } };
  const bioBtn = vault.bio.on ? h('button', { type: 'button', style: 'width:100%;min-height:48px;margin-bottom:14px', onclick: () => bioAuto() }, 'Mit Fingerabdruck oder Gesicht entsperren') : null;
  const err = h('p', { class: 'small', style: 'color:var(--bad);min-height:1.4em;margin:8px 0 0' });
  const btn = h('button', { type: 'submit', class: vault.bio.on ? 'ghost' : null, style: 'width:100%;margin-top:10px;min-height:44px' }, 'Mit PIN entsperren');
  const box = h('div', { class: 'lockscreen' }, h('form', { class: 'card', onsubmit: async e => {
    e.preventDefault(); if (!pw.value) return; btn.disabled = true; err.textContent = 'Wird geprüft …';
    try { await vault.unlock(pw.value); location.reload(); } catch { err.textContent = 'Die PIN stimmt nicht.'; btn.disabled = false; pw.select(); }
  } }, h('h1', { style: 'margin-top:0' }, 'Trainingsportal'), h('p', { class: 'muted' }, 'Die App ist gesperrt. Schlüssel und Daten auf diesem Gerät sind verschlüsselt.'), bioBtn, pw, btn, err,
    h('p', { class: 'small muted', style: 'margin-top:16px' }, 'PIN vergessen? ', h('button', { type: 'button', class: 'ghost mini', onclick: async () => { if (await ask('Sperre zurücksetzen?', 'Die verschlüsselten Schlüssel (Claude, intervals.icu) und die lokale Kopie der Daten auf diesem Gerät werden gelöscht. Ihre Daten im Speicherordner auf Google Drive bleiben erhalten. Sie müssen die Schlüssel danach neu eintragen.', 'Zurücksetzen', 'Abbrechen')) vault.reset(); } }, 'Sperre zurücksetzen'))));
  document.body.append(box); if (bioBtn) bioBtn.focus(); else pw.focus();
  /* Biometrische Abfrage direkt beim Öffnen und bei jeder Rückkehr zur gesperrten App, ohne zusätzlichen Tipp */
  if (bioBtn) {
    bioAuto(); document.addEventListener('visibilitychange', bioAuto);
  }
}
addEventListener('DOMContentLoaded', async () => {
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  if (vault.locked) { lockScreen(); return; }
  if (vault.open) {
    const seen = () => sessionStorage.setItem('ta.vseen', Date.now());
    seen(); addEventListener('pointerdown', seen, true); addEventListener('keydown', seen, true);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') vault.persist().catch(() => {}); else if (Date.now() - Number(sessionStorage.getItem('ta.vseen') || 0) > vault.IDLE) vault.lock(); else seen(); });
    setInterval(() => { if (Date.now() - Number(sessionStorage.getItem('ta.vseen') || 0) > vault.IDLE) vault.lock(); }, 15000);
    /* Anderes Fenster hat den Tresor geändert: Stand übernehmen */
    addEventListener('storage', async e => { if (e.key !== 'ta.vault' || Date.now() - (vault.own || 0) < 3000) return; if (!e.newValue) { vault.clearSession(); location.reload(); return; } try { vault.fill(await vault.decrypt(await vault.sessKey())); if (!dirty) location.reload(); } catch { vault.clearSession(); location.reload(); } });
  }
  new MutationObserver(() => labelCells($('#view'))).observe($('#view'), { childList: true, subtree: true });
  if (store.kind() === 'folder' && folder.supported()) await folder.init();
  if ((store.kind() === 'drive' && LS.get('clientId', '')) || folder.dir) LS.set('autoConnect', true);
  updateSync(); render();
  if (store.ready()) await load();
  else if (!data.anlaesse.length && !data.plan.length) {
    toast('Willkommen. Bitte unter Einstellungen den Speicherort wählen.', 6000);
    if (!location.hash) location.hash = 'einstellungen';
  }
});
}
