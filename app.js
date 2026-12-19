/* Sprint OL Training: Trainingsplanung und OL-Auswertung.
   Daten: eine JSON-Datei (trainingsapp-daten.json) im eigenen Ordner, wahlweise
   ueber den lokalen Google-Drive-Ordner (PC) oder die Google Drive API (alle Geraete).
   Trainingsdaten: intervals.icu API v1 mit persoenlichem API-Schluessel. */
'use strict';
{
const VERSION = '1.0.0';
const FILE = 'trainingsapp-daten.json';
const LS = {
  get(k, d) { try { const v = localStorage.getItem('ta.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ta.' + k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem('ta.' + k); } catch {} }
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
  return { schema: 1, aktualisiert: new Date().toISOString(), profil: { text: '' }, werte: {}, phasen: [], wochen: [], plan: [], anlaesse: [], aufgaben: [], reise: '', lawinen: { regionen: [{ name: 'Alpstein, Alvier (Säntis)', id: '3222' }, { name: 'Appenzeller Alpen (Kronberg)', id: '3211' }] }, tagebuch: [], ollaeufe: [] };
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
  clearTimeout(changed.t); changed.t = setTimeout(() => store.ready() && save(), 4000);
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
    await idbSet('dir', this.dir); this.granted = true;
  },
  async regrant() {
    if (!this.dir) return this.pick();
    this.granted = (await this.dir.requestPermission({ mode: 'readwrite' })) === 'granted';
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
          LS.set('gtoken', this.token); res();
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
    if (!this.fileId) return '';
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
  label() { return 'Google Drive «' + LS.get('drivePath', '02_Sport/Trainingsapp') + '»'; }
};

const store = {
  kind() { return LS.get('store', folder.supported() ? 'folder' : 'drive'); },
  impl() { return this.kind() === 'folder' ? folder : drive; },
  ready() { return this.impl().ready(); }
};
let baseMod = LS.get('baseMod', null);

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
    if (dirty && baseMod != null && String(r.mod) !== String(baseMod)) {
      const keep = await ask('Zwei Versionen gefunden', 'Die Datei im Speicher wurde seit dem letzten Abgleich geändert (' + new Date(r.json.aktualisiert || r.mod).toLocaleString('de-CH') + '). Auf diesem Gerät gibt es ungespeicherte Änderungen.', 'Meine Änderungen speichern', 'Version aus dem Speicher laden');
      if (keep) { await save(true); return; }
    }
    data = normalize(r.json); baseMod = r.mod; LS.set('baseMod', baseMod);
    LS.set('data', data); dirty = false; LS.set('dirty', false);
    render();
  } catch (e) { toast('Laden fehlgeschlagen: ' + e.message, 5000); }
  updateSync();
}

let saving = false;
async function save(force) {
  if (!store.ready()) { updateSync(); if (force === 'button') connect(); return; }
  if (saving) return; saving = true; setSync('Speichere …');
  try {
    const impl = store.impl();
    if (!force && baseMod != null) {
      const rm = await impl.remoteMod();
      if (rm && String(rm) !== String(baseMod)) {
        saving = false;
        const keep = await ask('Datei wurde anderswo geändert', 'Seit Ihrem letzten Laden wurde die Datendatei auf einem anderen Gerät gespeichert.', 'Meine Version speichern', 'Andere Version laden');
        if (keep) return save(true);
        dirty = false; return load();
      }
    }
    await impl.write(JSON.stringify(data, null, 1));
    baseMod = impl.lastMod; LS.set('baseMod', baseMod);
    dirty = false; LS.set('dirty', false);
  } catch (e) { toast('Speichern fehlgeschlagen: ' + e.message, 5000); }
  saving = false; updateSync();
}
function setSync(t, cls) { const p = $('#syncState'); p.textContent = t; p.className = 'pill' + (cls ? ' ' + cls : ''); }
function updateSync() {
  const ok = store.ready();
  $('#btnGoogle').textContent = store.kind() === 'folder' ? (folder.dir ? 'Ordner freigeben' : 'Ordner wählen') : 'Mit Google verbinden';
  $('#btnGoogle').hidden = ok;
  if (!ok) setSync(dirty ? 'Nur lokal, nicht gespeichert' : 'Nicht verbunden', 'warn');
  else setSync(dirty ? 'Ungespeichert' : 'Gespeichert', dirty ? 'warn' : 'ok');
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
  clear() { this.cache = {}; }
};
const isRun = t => /run/i.test(t || '');

/* ---------- Dialoge ---------- */
function ask(title, text, yes, no) {
  return new Promise(res => {
    const d = $('#dlg'), f = $('#dlgForm'); f.replaceChildren(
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
    f.replaceChildren(h('h2', null, title), h('div', { class: 'grid2' }, els), extra ? extra(inputs) : null,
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
function editableText(title, get, set) {
  const wrap = h('section', { class: 'card', style: 'margin-bottom:16px' });
  const show = () => wrap.replaceChildren(h('div', { class: 'spread' }, h('h2', { style: 'margin-top:0' }, title), h('button', { class: 'ghost mini', onclick: edit }, 'Bearbeiten')), md(get()));
  const edit = () => {
    const ta = h('textarea', { class: 'code', rows: 18, 'aria-label': title }); ta.value = get();
    wrap.replaceChildren(h('h2', { style: 'margin-top:0' }, title),
      h('p', { class: 'muted small' }, 'Absätze, Listen mit «- », Tabellen mit «| Spalte | Spalte |», Zwischentitel mit «### », Links als [Text](https://…).'), ta,
      h('div', { class: 'row end', style: 'margin-top:8px' }, h('button', { class: 'ghost', onclick: show }, 'Abbrechen'), h('button', { onclick: () => { set(ta.value); changed(); show(); } }, 'Übernehmen')));
    ta.focus();
  };
  show(); return wrap;
}

/* ---------- Gemeinsame Bausteine ---------- */
function curPhase(d = today()) { return data.phasen.find(p => d >= p.von && d <= p.bis) || data.phasen.find(p => p.von > d); }
function curWeek(d = today()) { const m = monday(d); return data.wochen.find(w => w.ab === m); }
function nextRaces(n = 3, prio) {
  const t = today();
  return data.anlaesse.filter(a => (a.bis || a.von) >= t && (!prio || prio.includes(a.prio))).sort((a, b) => a.von < b.von ? -1 : 1).slice(0, n);
}
function noIcu() {
  return h('div', { class: 'empty' }, 'intervals.icu ist nicht verbunden. ', h('a', { href: '#einstellungen' }, 'API-Schlüssel eintragen'), '.');
}
function catchView(el) { return e => el.replaceChildren(h('div', { class: 'empty' }, 'Daten konnten nicht geladen werden: ' + e.message)); }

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

views.heute = el => {
  const t = today(); const nA = nextRaces(1, ['A'])[0]; const ph = curPhase(); const wk = curWeek();
  const label = h('div', { style: 'position:absolute;left:16px;bottom:16px;right:16px;background:var(--land);border-radius:12px;padding:14px 16px;box-shadow:0 2px 10px rgb(0 0 0/.15)' },
    nA ? [h('div', { class: 'big' }, daysBetween(t, nA.von), h('span', { style: 'font-size:20px' }, ' Tage')), h('div', { style: 'font-weight:800;font-size:20px' }, nA.name), h('div', { class: 'muted small' }, fmtD(nA.von) + (nA.ort ? ', ' + nA.ort : ''))]
      : h('div', null, 'Kein A-Wettkampf geplant. ', h('a', { href: '#anlaesse' }, 'Anlass erfassen')));
  const kp = h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('b', null, '…'), h('span', null, 'Fitness CTL')), h('div', { class: 'kpi' }, h('b', null, '…'), h('span', null, 'Ermüdung ATL')), h('div', { class: 'kpi' }, h('b', null, '…'), h('span', null, 'Form')));
  const spark = h('div');
  const soll = h('div');
  const side = h('div', { class: 'card' },
    h('h2', { style: 'margin-top:0' }, ph ? 'Phase ' + ph.name : 'Keine Phase'),
    ph ? h('p', { class: 'muted small' }, (ph.von > t ? 'Beginnt am ' : 'Seit ') + fmtD(ph.von) + ', bis ' + fmtD(ph.bis)) : null,
    h('p', null, ph ? ph.schwerpunkt : 'Phasen im Plan erfassen.'),
    wk ? h('p', { class: 'muted small' }, 'Woche ab ' + fmtDs(wk.ab) + ': Soll ' + (wk.lauf ?? '-') + ' h Laufen, ' + (wk.total ?? '-') + ' h total. ' + (wk.bemerkung || '')) : null,
    soll, kp, spark);
  const week = h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Diese Woche'), h('p', { class: 'muted' }, 'Lade …'));
  const fr = h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Fristen und nächste Anlässe'));
  const ol = h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'OL-Fehlerbild'));
  el.replaceChildren(h('h1', null, 'Sprint-OL-Saison 2027'), h('div', { class: 'hero' }, courseMap(label), side), h('div', { class: 'grid' }, week, fr, ol));

  // Fristen
  const due = data.aufgaben.filter(a => !a.erledigt && a.faellig && daysBetween(t, a.faellig) <= 60).sort((a, b) => a.faellig < b.faellig ? -1 : 1);
  const ul = h('ul', { class: 'list' });
  due.forEach(a => ul.append(h('li', null, h('span', { class: 'date' }, fmtDs(a.faellig)), h('span', null, a.text, ' ', h('span', { class: 'tag ' + (daysBetween(t, a.faellig) < 14 ? 'prioA' : 'prioC') }, daysBetween(t, a.faellig) < 0 ? 'überfällig' : 'in ' + daysBetween(t, a.faellig) + ' T')))));
  nextRaces(4).forEach(a => ul.append(h('li', null, h('span', { class: 'date' }, fmtDs(a.von)), h('span', null, a.name, ' ', h('span', { class: 'tag prio' + a.prio }, a.prio)))));
  fr.append(ul.children.length ? ul : h('p', { class: 'muted' }, 'Nichts fällig.'));

  // OL
  const runs = [...data.ollaeufe].sort((a, b) => a.datum < b.datum ? 1 : -1).slice(0, 5);
  if (!runs.length) ol.append(h('p', { class: 'muted' }, 'Noch keine OL-Läufe ausgewertet. ', h('a', { href: '#ol' }, 'Ersten Lauf erfassen')));
  else {
    const st = olStats(data.ollaeufe);
    ol.append(h('p', null, 'Ø Zeitverlust ' + st.avgPct.toFixed(1) + ' %, häufigste Fehlerart: ', h('b', null, st.topType || 'keine')));
    runs.forEach(r => { const a = olCalc(r); ol.append(h('div', { class: 'hbar' }, h('span', null, fmtDs(r.datum) + ' ' + (r.anlass || '')), h('div', { class: 'bar' }, h('i', { style: 'width:' + Math.min(100, a.lossPct * 4) + '%' })), h('span', null, a.lossPct.toFixed(1) + ' %'))); });
  }

  if (!icu.ok()) { week.replaceChildren(h('h2', { style: 'margin-top:0' }, 'Diese Woche'), noIcu()); kp.remove(); return; }
  const m = monday(t), sun = addDays(m, 6);
  Promise.all([icu.get('events', m, sun), icu.get('activities', m, sun), icu.get('wellness', addDays(t, -90), t)]).then(([ev, ac, we]) => {
    const ul2 = h('ul', { class: 'list' });
    for (let i = 0; i < 7; i++) {
      const d = addDays(m, i);
      const items = [...ev.filter(e => e.start_date_local.slice(0, 10) === d).map(e => h('div', null, '○ ' + (e.name || e.category))), ...ac.filter(a => a.start_date_local.slice(0, 10) === d).map(a => h('div', { style: 'color:var(--ok)' }, '✓ ' + (a.name || a.type) + ' · ' + fmtT(a.moving_time) + (a.distance ? ' · ' + (a.distance / 1000).toFixed(1) + ' km' : '')))];
      if (items.length) ul2.append(h('li', { style: d === t ? 'font-weight:700' : null }, h('span', { class: 'date' }, fmtDs(d)), h('div', null, items)));
    }
    week.replaceChildren(h('h2', { style: 'margin-top:0' }, 'Diese Woche'), ul2.children.length ? ul2 : h('p', { class: 'muted' }, 'Keine Einträge.'));
    const run = ac.filter(a => isRun(a.type)).reduce((x, a) => x + (a.moving_time || 0), 0), tot = ac.reduce((x, a) => x + (a.moving_time || 0), 0);
    if (wk) soll.replaceChildren(
      h('div', { class: 'hbar' }, h('span', null, 'Laufen'), h('div', { class: 'bar' }, h('i', { style: 'width:' + Math.min(100, run / 36 / (wk.lauf || 1)) + '%' })), h('span', null, hrs(run) + '/' + (wk.lauf ?? '-'))),
      h('div', { class: 'hbar' }, h('span', null, 'Total'), h('div', { class: 'bar soll' }, h('i', { style: 'width:' + Math.min(100, tot / 36 / (wk.total || 1)) + '%' })), h('span', null, hrs(tot) + '/' + (wk.total ?? '-'))));
    const w = we.filter(x => x.ctl != null);
    if (w.length) {
      const last = w[w.length - 1], prev = w[w.length - 2] || last;
      const form = prev.ctl - prev.atl;
      kp.replaceChildren(h('div', { class: 'kpi' }, h('b', null, Math.round(last.ctl)), h('span', null, 'Fitness CTL')), h('div', { class: 'kpi' }, h('b', null, Math.round(last.atl)), h('span', null, 'Ermüdung ATL')), h('div', { class: 'kpi' }, h('b', null, (form > 0 ? '+' : '') + Math.round(form)), h('span', null, 'Form TSB')));
      spark.replaceChildren(h('p', { class: 'muted small', style: 'margin:10px 0 0' }, 'CTL (magenta) und ATL (braun), 90 Tage'), sparkline([w.map(x => x.ctl), w.map(x => x.atl)], ['var(--route)', 'var(--contour)']));
    }
  }).catch(catchView(week));
};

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
views.kalender = el => {
  const t = today(), end = addDays(calStart, 6);
  const grid = h('div', { class: 'week' });
  el.replaceChildren(
    h('div', { class: 'spread' }, h('h1', null, 'Woche ab ' + fmtDs(calStart)),
      h('div', { class: 'row' },
        h('button', { class: 'ghost', onclick: () => { calStart = addDays(calStart, -7); render(); } }, '‹ Vorwoche'),
        h('button', { class: 'ghost', onclick: () => { calStart = monday(today()); render(); } }, 'Heute'),
        h('button', { class: 'ghost', onclick: () => { calStart = addDays(calStart, 7); render(); } }, 'Nächste ›'),
        h('button', { onclick: () => planWorkout(t) }, 'Einheit planen'))),
    (() => { const w = data.wochen.find(x => x.ab === calStart); const p = curPhase(calStart); return h('p', { class: 'muted' }, (p ? 'Phase ' + p.name + '. ' : '') + (w ? 'Soll ' + (w.lauf ?? '-') + ' h Laufen, ' + (w.total ?? '-') + ' h total. ' + (w.bemerkung || '') : '')); })(),
    grid, icu.ok() ? null : noIcu());
  const fill = (ev = [], ac = []) => {
    grid.replaceChildren();
    for (let i = 0; i < 7; i++) {
      const d = addDays(calStart, i);
      const items = [];
      data.anlaesse.filter(a => d >= a.von && d <= (a.bis || a.von)).forEach(a => items.push(h('div', { class: 'ev race' }, h('b', null, a.prio + ' '), a.name)));
      ev.filter(e => e.start_date_local.slice(0, 10) === d).forEach(e => items.push(h('div', { class: 'ev' }, h('b', null, e.name || e.category), e.moving_time ? ' · ' + Math.round(e.moving_time / 60) + ' min' : '', e.description ? h('div', { class: 'muted small' }, e.description.slice(0, 160)) : null,
        h('div', { class: 'row' }, h('button', { class: 'ghost', onclick: () => planWorkout(d, e) }, 'Ändern'), h('button', { class: 'danger', onclick: async () => { if (await ask('Einheit löschen?', (e.name || '') + ' am ' + fmtD(d) + ' wird in intervals.icu gelöscht.', 'Löschen', 'Abbrechen')) { try { await icu.req('/events/' + e.id, { method: 'DELETE' }); icu.clear(); toast('Gelöscht'); render(); } catch (x) { toast(x.message); } } } }, 'Löschen')))));
      ac.filter(a => a.start_date_local.slice(0, 10) === d).forEach(a => items.push(h('div', { class: 'ev done' }, '✓ ', h('b', null, a.name || a.type), h('div', { class: 'small' }, fmtT(a.moving_time) + (a.distance ? ' · ' + (a.distance / 1000).toFixed(1) + ' km' : '') + (a.icu_training_load ? ' · Last ' + a.icu_training_load : '') + (a.average_heartrate ? ' · Ø ' + Math.round(a.average_heartrate) + ' bpm' : '')))));
      data.tagebuch.filter(x => x.datum === d).forEach(x => items.push(h('div', { class: 'ev log' }, 'Tagebuch: ' + (x.einheit || '') + (x.rpe ? ' · RPE ' + x.rpe : '') + (x.wade ? ' · Wade ' + x.wade : '') + (x.knie ? ' · Knie ' + x.knie : ''))));
      data.ollaeufe.filter(x => x.datum === d).forEach(x => items.push(h('div', { class: 'ev race' }, h('a', { href: '#ol-' + x.id }, 'OL: ' + (x.anlass || 'Lauf')))));
      grid.append(h('div', { class: 'day' + (d === t ? ' today' : '') }, h('h4', null, fmtDs(d)), items, h('button', { class: 'ghost mini', onclick: () => planWorkout(d), 'aria-label': 'Einheit planen am ' + fmtD(d) }, '+')));
    }
  };
  fill();
  if (icu.ok()) Promise.all([icu.get('events', calStart, end), icu.get('activities', calStart, end)]).then(([e, a]) => fill(e, a)).catch(x => toast(x.message, 5000));
};
async function planWorkout(date, ev) {
  if (!icu.ok()) { toast('Zuerst intervals.icu in den Einstellungen verbinden.'); return; }
  const sports = ['Run', 'WeightTraining', 'Ride', 'Hike', 'NordicSki', 'Note'];
  const v = await form(ev ? 'Einheit ändern' : 'Einheit planen', [
    { k: 'datum', l: 'Datum', t: 'date' }, { k: 'sport', l: 'Sportart', t: 'select', o: sports },
    { k: 'name', l: 'Titel', full: true }, { k: 'min', l: 'Dauer (min)', t: 'number', min: 0 },
    { k: 'beschr', l: 'Beschreibung', t: 'textarea', full: true }
  ], ev ? { datum: ev.start_date_local.slice(0, 10), sport: ev.category === 'NOTE' ? 'Note' : ev.type, name: ev.name, min: ev.moving_time ? Math.round(ev.moving_time / 60) : null, beschr: ev.description || '' } : { datum: date, sport: 'Run' },
  ev ? null : inp => h('label', null, 'Vorlage', h('select', { onchange: e => { const tp = TEMPLATES[e.target.value]; if (!tp) return; inp.name.value = tp.n; inp.sport.value = tp.sport; inp.min.value = tp.min; inp.beschr.value = tp.d; } }, h('option', { value: '' }, 'Vorlage wählen …'), TEMPLATES.map((tp, i) => h('option', { value: i }, tp.n)))));
  if (!v) return;
  const body = { start_date_local: v.datum + 'T00:00:00', name: v.name || 'Training', description: v.beschr };
  if (v.sport === 'Note') body.category = 'NOTE'; else { body.category = 'WORKOUT'; body.type = v.sport; if (v.min) body.moving_time = v.min * 60; }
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
  runs.forEach(r => { const c = olCalc(r); pct += c.lossPct; errs += c.nErr; for (const [k, v] of Object.entries(c.byType)) by[k] = (by[k] || 0) + v; if (r.stempelProblem || (r.posten || []).some(p => p.fehler === 'Stempel nicht quittiert')) stamp++; });
  const top = Object.entries(by).filter(([k]) => k !== 'nicht zugeordnet').sort((a, b) => b[1] - a[1])[0];
  return { by, avgPct: runs.length ? pct / runs.length : 0, stamp, errs, topType: top && top[0] };
}
views.ol = el => {
  const runs = [...data.ollaeufe].sort((a, b) => a.datum < b.datum ? 1 : -1);
  const st = olStats(runs);
  const head = h('div', { class: 'spread' }, h('h1', null, 'OL-Auswertung'), h('button', { onclick: () => { const r = { id: uid(), datum: today(), anlass: '', disziplin: 'Sprint', posten: [] }; data.ollaeufe.push(r); changed(); location.hash = 'ol-' + r.id; } }, 'Lauf erfassen'));
  if (!runs.length) { el.replaceChildren(head, h('div', { class: 'empty' }, 'Noch keine Läufe. Erfassen Sie Wettkämpfe und OL-Trainings mit Zwischenzeiten, dann zeigt die App Zeitverlust pro Posten, Fehlerarten und den Verlauf.')); return; }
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
    h('tbody', null, runs.map(r => { const c = olCalc(r); const top = Object.entries(c.byType).sort((a, b) => b[1] - a[1])[0]; return h('tr', null, h('td', null, fmtDs(r.datum)), h('td', null, h('a', { href: '#ol-' + r.id }, r.anlass || 'ohne Namen')), h('td', null, r.disziplin), h('td', null, r.laufzeit || fmtT(c.tot)), h('td', null, r.rang ? r.rang + (r.teilnehmer ? '/' + r.teilnehmer : '') : ''), h('td', null, c.loss ? fmtT(c.loss) + ' (' + c.lossPct.toFixed(1) + ' %)' : ''), h('td', null, top ? top[0] : '')); })));
  el.replaceChildren(head, kpis, h('div', { class: 'grid', style: 'margin-top:16px' }, types, trend, kmL), h('h2', null, 'Alle Läufe'), h('div', { class: 'card scroll' }, tbl));
};
function parseList(t) { return String(t).split(/[\n\t;, ]+/).map(x => x.trim()).filter(Boolean).map(parseT); }
function legsFrom(list, cum) { if (!cum) return list; return list.map((v, i) => v - (i ? list[i - 1] : 0)); }
views.olEdit = (el, id) => {
  const r = data.ollaeufe.find(x => x.id === id);
  if (!r) { el.replaceChildren(h('div', { class: 'empty' }, 'Lauf nicht gefunden. ', h('a', { href: '#ol' }, 'Zur Übersicht'))); return; }
  const F = [['datum', 'Datum', 'date'], ['anlass', 'Anlass oder Training'], ['disziplin', 'Disziplin', 'select', DISZ], ['ort', 'Ort, Karte'], ['kategorie', 'Kategorie'], ['laufzeit', 'Laufzeit (h:mm:ss)'], ['rang', 'Rang', 'number'], ['teilnehmer', 'Teilnehmende', 'number'], ['rueckstand', 'Rückstand auf Sieger (m:ss)'], ['km', 'Bahnlänge km', 'number'], ['hm', 'Steigung m', 'number'], ['gefuehl', 'Gefühl (1 bis 10)', 'number']];
  const set = (k, v) => { r[k] = v; changed(); };
  const fields = h('div', { class: 'grid2' }, F.map(([k, l, t, o]) => {
    const inp = t === 'select' ? h('select', null, o.map(x => h('option', { selected: r[k] === x }, x))) : h('input', { type: t || 'text', step: k === 'km' ? '0.1' : null });
    if (t !== 'select') inp.value = r[k] ?? '';
    inp.id = 'ol_' + k; inp.addEventListener('change', () => set(k, t === 'number' ? (inp.value === '' ? null : Number(inp.value)) : inp.value)); return h('label', null, l, inp);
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
    if (!c.legs.length) { legBox.replaceChildren(h('p', { class: 'muted' }, 'Noch keine Postenzeiten.')); return; }
    legBox.replaceChildren(
      h('div', { class: 'kpis', style: 'grid-template-columns:repeat(auto-fit,minmax(130px,1fr));margin:10px 0' },
        h('div', { class: 'kpi' }, h('b', null, fmtT(c.tot)), h('span', null, 'Summe Teilstrecken')),
        h('div', { class: 'kpi' }, h('b', { style: 'color:var(--route)' }, fmtT(c.loss)), h('span', null, 'Zeitverlust (' + c.lossPct.toFixed(1) + ' %)')),
        h('div', { class: 'kpi' }, h('b', null, c.idx.toFixed(2)), h('span', null, 'Leistungsindex (1.00 = Bestzeit)'))),
      h('div', { class: 'scroll' }, h('table', { class: 'legs' }, h('thead', null, h('tr', null, ['Posten', 'Eigene', 'Beste', 'Erwartet', 'Verlust (s)', 'Fehlerart', 'Notiz'].map(x => h('th', null, x)))),
        h('tbody', null, c.legs.map((p, i) => {
          const vIn = h('input', { type: 'number', min: 0, style: 'width:80px;min-height:36px', 'aria-label': 'Verlust Posten ' + (i + 1), placeholder: p.auto >= 1 ? String(Math.round(p.auto)) : '0' });
          vIn.value = r.posten[i].verlust ?? ''; vIn.addEventListener('change', () => { r.posten[i].verlust = vIn.value === '' ? null : Number(vIn.value); changed(); drawLegs(); });
          const sel = h('select', { 'aria-label': 'Fehlerart Posten ' + (i + 1), onchange: e => { r.posten[i].fehler = e.target.value; changed(); drawLegs(); } }, FEHLER.map(f => h('option', { value: f, selected: (p.fehler || '') === f }, f || '(kein Fehler)')));
          const nIn = h('input', { style: 'min-height:36px', 'aria-label': 'Notiz Posten ' + (i + 1) }); nIn.value = p.notiz || ''; nIn.addEventListener('change', () => { r.posten[i].notiz = nIn.value; changed(); });
          return h('tr', null, h('td', null, i === c.legs.length - 1 && r.zielPosten ? 'Ziel' : String(i + 1)), h('td', null, fmtT(p.zeit)), h('td', null, fmtT(p.best)), h('td', { class: 'muted' }, p.erw ? fmtT(p.erw) : ''), h('td', { class: p.v > 0 ? 'loss' : 'ok' }, vIn), h('td', null, sel), h('td', null, nIn));
        })))),
      h('p', { class: 'muted small' }, 'Erwartet = Bestzeit mal Ihr Leistungsindex (Median über alle Posten). Ein Verlust ab 10 s und 10 % wird als Fehler vorgeschlagen. Sie können den Verlust pro Posten überschreiben.'));
  };
  const calc = () => {
    const o = legsFrom(parseList(own.value), cum.checked), b = legsFrom(parseList(best.value), cum.checked);
    if (o.some(x => x == null) || b.some(x => x == null)) { toast('Zeiten nicht lesbar. Format m:ss, eine Zeit pro Zeile.'); return; }
    const old = r.posten || [];
    r.posten = o.map((z, i) => ({ zeit: z, best: b[i] ?? null, fehler: old[i]?.fehler || '', notiz: old[i]?.notiz || '', verlust: old[i]?.verlust ?? null }));
    changed(); drawLegs(); toast(r.posten.length + ' Teilstrecken übernommen');
  };
  drawLegs();
  el.replaceChildren(
    h('p', null, h('a', { href: '#ol' }, '‹ OL-Auswertung')),
    h('h1', null, r.anlass || 'Neuer Lauf'),
    h('div', { class: 'card' }, fields, h('label', { style: 'display:flex;gap:10px;align-items:center;margin-top:12px' }, chk, 'Stempel nicht registriert oder nachgestempelt'), h('label', { style: 'margin-top:12px' }, 'Technikfokus', fokus), h('label', { style: 'margin-top:12px' }, 'Notizen zum Lauf (Routenwahlen, Erkenntnisse)', note)),
    h('h2', null, 'Zwischenzeiten'),
    h('div', { class: 'card' },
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
    wtab.replaceChildren(...data.wochen.map((w, i) => {
      const e = addDays(w.ab, 6), mine = act.filter(a => { const d = a.start_date_local.slice(0, 10); return d >= w.ab && d <= e; });
      const run = mine.filter(a => isRun(a.type)).reduce((x, a) => x + a.moving_time, 0), tot = mine.reduce((x, a) => x + a.moving_time, 0);
      const past = w.ab <= t;
      const inp = (k, step) => { const x = h('input', { type: k === 'bemerkung' ? 'text' : 'number', step, style: 'min-height:34px;padding:4px 6px;font-size:14px', 'aria-label': k + ' Woche ' + w.ab }); x.value = w[k] ?? ''; x.addEventListener('change', () => { w[k] = k === 'bemerkung' ? x.value : (x.value === '' ? null : Number(x.value)); changed(); }); return x; };
      return h('tr', { class: t >= w.ab && t <= e ? 'now' : null }, h('td', null, fmtDs(w.ab)), h('td', null, w.phase), h('td', { style: 'width:80px' }, inp('lauf', '0.5')), h('td', null, past && icu.ok() ? hrs(run) : ''), h('td', { style: 'width:80px' }, inp('total', '0.5')), h('td', null, past && icu.ok() ? hrs(tot) : ''), h('td', null, inp('bemerkung')));
    }));
  };
  fillW();
  const secs = h('div');
  const drawSecs = () => secs.replaceChildren(...data.plan.map((sec, i) => {
    const box = editableText(sec.titel, () => sec.text, v => { sec.text = v; });
    box.querySelector('.spread').append(h('div', { class: 'row' },
      i > 0 ? h('button', { class: 'ghost mini', 'aria-label': 'Nach oben', onclick: () => { data.plan.splice(i - 1, 0, data.plan.splice(i, 1)[0]); changed(); drawSecs(); } }, '↑') : null,
      h('button', { class: 'ghost mini', onclick: async () => { const v = await form('Abschnitt umbenennen', [{ k: 'titel', l: 'Titel', full: true }], { titel: sec.titel }); if (v) { sec.titel = v.titel; changed(); drawSecs(); } } }, 'Titel'),
      h('button', { class: 'danger mini', onclick: async () => { if (await ask('Abschnitt löschen?', '«' + sec.titel + '» wird aus dem Plan entfernt.', 'Löschen', 'Abbrechen')) { data.plan.splice(i, 1); changed(); drawSecs(); } } }, 'Löschen')));
    return box;
  }));
  drawSecs();
  el.replaceChildren(
    h('h1', null, 'Trainingsplan'), tl,
    h('div', { class: 'grid' }, P.map((p, i) => h('div', { class: 'card', style: 'border-top:6px solid ' + cols[i % cols.length] }, h('b', null, p.name), h('div', { class: 'small muted' }, fmtDs(p.von) + ' bis ' + fmtDs(p.bis)), h('p', { class: 'small' }, p.schwerpunkt)))),
    h('div', { class: 'spread' }, h('h2', null, 'Wochen: Soll und Ist'), h('button', { class: 'ghost mini', onclick: () => { const last = data.wochen[data.wochen.length - 1]; data.wochen.push({ ab: last ? addDays(last.ab, 7) : monday(t), phase: last?.phase || '', lauf: null, total: null, bemerkung: '' }); changed(); render(); } }, 'Woche anfügen')),
    h('p', { class: 'muted small' }, 'Soll in Stunden, direkt änderbar. Ist aus intervals.icu (Laufen = alle Lauf-Aktivitäten).'),
    h('div', { class: 'card scroll' }, h('table', { class: 'stack' }, h('thead', null, h('tr', null, ['Woche ab', 'Phase', 'Soll Laufen', 'Ist Laufen', 'Soll total', 'Ist total', 'Bemerkung'].map(x => h('th', null, x)))), wtab)),
    h('div', { class: 'spread' }, h('h2', null, 'Planabschnitte'), h('button', { class: 'ghost mini', onclick: async () => { const v = await form('Neuer Abschnitt', [{ k: 'titel', l: 'Titel', full: true }]); if (v && v.titel) { data.plan.push({ titel: v.titel, text: '' }); changed(); drawSecs(); } } }, 'Abschnitt hinzufügen')),
    secs);
  if (icu.ok() && data.wochen.length) icu.get('activities', data.wochen[0].ab, t).then(fillW).catch(e => toast(e.message));
};

/* ---------- Anlaesse ---------- */
const ANL_F = [{ k: 'name', l: 'Name', full: true }, { k: 'von', l: 'Von', t: 'date' }, { k: 'bis', l: 'Bis', t: 'date' }, { k: 'ort', l: 'Ort' }, { k: 'prio', l: 'Priorität', t: 'select', o: ['A', 'B', 'C'] }, { k: 'kategorie', l: 'Kategorie' }, { k: 'status', l: 'Anmeldung, Status' }, { k: 'link', l: 'Link (https://…)', full: true }, { k: 'notiz', l: 'Notiz', t: 'textarea', full: true, rows: 3 }];
views.anlaesse = el => {
  const t = today();
  const up = data.anlaesse.filter(a => (a.bis || a.von) >= t).sort((a, b) => a.von < b.von ? -1 : 1);
  const past = data.anlaesse.filter(a => (a.bis || a.von) < t).sort((a, b) => a.von < b.von ? 1 : -1);
  const item = a => h('li', null, h('span', { class: 'date' }, fmtDs(a.von)),
    h('div', { style: 'flex:1' }, h('b', null, a.link && a.link.startsWith('https://') ? h('a', { href: a.link, target: '_blank', rel: 'noopener' }, a.name) : a.name), ' ', h('span', { class: 'tag prio' + a.prio }, a.prio),
      h('div', { class: 'small muted' }, [a.bis && a.bis !== a.von ? 'bis ' + fmtDs(a.bis) : '', a.ort, a.kategorie, a.status].filter(Boolean).join(' · ')),
      a.notiz ? h('div', { class: 'small' }, a.notiz) : null),
    h('div', { class: 'row' }, a.von >= t ? h('span', { class: 'tag prioC' }, daysBetween(t, a.von) + ' T') : null,
      h('button', { class: 'ghost mini', onclick: async () => { const v = await form('Anlass bearbeiten', ANL_F, a); if (v) { Object.assign(a, v); changed(); render(); } } }, 'Bearbeiten'),
      h('button', { class: 'danger mini', onclick: async () => { if (await ask('Anlass löschen?', a.name + ' wird entfernt.', 'Löschen', 'Abbrechen')) { data.anlaesse = data.anlaesse.filter(x => x !== a); changed(); render(); } } }, 'Löschen')));
  el.replaceChildren(
    h('div', { class: 'spread' }, h('h1', null, 'Anlässe'), h('button', { onclick: async () => { const v = await form('Neuer Anlass', ANL_F, { prio: 'C', von: t }); if (v && v.name) { data.anlaesse.push({ id: uid(), ...v, bis: v.bis || v.von }); changed(); render(); } } }, 'Anlass erfassen')),
    h('p', { class: 'muted' }, 'A = Saisonhöhepunkt, B = wichtig, C = Trainingswettkampf.'),
    h('div', { class: 'card' }, h('ul', { class: 'list' }, up.map(item))),
    past.length ? [h('h2', null, 'Vergangen'), h('div', { class: 'card' }, h('ul', { class: 'list' }, past.map(item)))] : null);
};

/* ---------- Tagebuch ---------- */
const TB_F = [{ k: 'datum', l: 'Datum', t: 'date' }, { k: 'einheit', l: 'Einheit' }, { k: 'dauer', l: 'Dauer (min)', t: 'number', min: 0 }, { k: 'rpe', l: 'Anstrengung RPE (1 bis 10)', t: 'number', min: 1, max: 10 }, { k: 'wade', l: 'Wade links (0 bis 10)', t: 'number', min: 0, max: 10 }, { k: 'knie', l: 'Knie (0 bis 10)', t: 'number', min: 0, max: 10 }, { k: 'schlaf', l: 'Schlaf (h)', t: 'number', step: '0.5', min: 0 }, { k: 'letzteSauber', l: 'Letzte Wiederholung sauber', t: 'checkbox' }, { k: 'notiz', l: 'Notiz', t: 'textarea', full: true, rows: 3 }];
views.tagebuch = el => {
  const list = [...data.tagebuch].sort((a, b) => a.datum < b.datum ? 1 : -1);
  const last = [...list].slice(0, 30).reverse();
  const add = async (pre = {}) => { const v = await form('Eintrag', TB_F, { datum: today(), letzteSauber: true, ...pre }); if (v) { data.tagebuch.push({ id: uid(), ...v }); changed(); render(); } };
  const fromIcu = h('div');
  if (icu.ok()) icu.get('activities', addDays(today(), -7), today()).then(ac => {
    const open = ac.filter(a => !data.tagebuch.some(x => x.icuId === a.id));
    if (open.length) fromIcu.replaceChildren(h('p', { class: 'muted small' }, 'Aus intervals.icu übernehmen:'), h('div', { class: 'row' }, open.slice(0, 6).map(a => h('button', { class: 'ghost mini', onclick: async () => { const v = await form('Eintrag', TB_F, { datum: a.start_date_local.slice(0, 10), einheit: a.name || a.type, dauer: Math.round((a.moving_time || 0) / 60), letzteSauber: true }); if (v) { data.tagebuch.push({ id: uid(), icuId: a.id, ...v }); changed(); render(); } } }, fmtDs(a.start_date_local.slice(0, 10)) + ' ' + (a.name || a.type)))));
  }).catch(() => {});
  el.replaceChildren(
    h('div', { class: 'spread' }, h('h1', null, 'Tagebuch'), h('button', { onclick: () => add() }, 'Eintrag erfassen')),
    h('p', { class: 'muted' }, 'Nach jeder Einheit: RPE, Gefühl in Wade und Knie (0 = beschwerdefrei), ob die letzte Wiederholung sauber lief.'),
    fromIcu,
    last.length > 2 ? h('div', { class: 'card', style: 'margin:12px 0' }, h('b', null, 'Wade (magenta) und Knie (braun), letzte Einträge'), sparkline([last.map(x => x.wade ?? 0), last.map(x => x.knie ?? 0)], ['var(--route)', 'var(--contour)'], 100)) : null,
    list.length ? h('div', { class: 'card scroll' }, h('table', { class: 'stack' }, h('thead', null, h('tr', null, ['Datum', 'Einheit', 'Dauer', 'RPE', 'Wade', 'Knie', 'Schlaf', 'Notiz', ''].map(x => h('th', null, x)))),
      h('tbody', null, list.map(x => h('tr', null, h('td', null, fmtDs(x.datum)), h('td', null, x.einheit), h('td', null, x.dauer ? x.dauer + ' min' : ''), h('td', null, x.rpe ?? ''), h('td', { style: x.wade >= 3 ? 'color:var(--route);font-weight:700' : null }, x.wade ?? ''), h('td', { style: x.knie >= 3 ? 'color:var(--route);font-weight:700' : null }, x.knie ?? ''), h('td', null, x.schlaf ?? ''), h('td', null, (x.letzteSauber === false ? 'Letzte Wdh. nicht sauber. ' : '') + (x.notiz || '')),
        h('td', null, h('div', { class: 'row' }, h('button', { class: 'ghost mini', onclick: async () => { const v = await form('Eintrag', TB_F, x); if (v) { Object.assign(x, v); changed(); render(); } } }, 'Ändern'), h('button', { class: 'danger mini', onclick: async () => { if (await ask('Eintrag löschen?', fmtD(x.datum), 'Löschen', 'Abbrechen')) { data.tagebuch = data.tagebuch.filter(y => y !== x); changed(); render(); } } }, 'Löschen')))))))) : h('div', { class: 'empty' }, 'Noch keine Einträge.'));
};

/* ---------- Aufgaben ---------- */
views.aufgaben = el => {
  const list = [...data.aufgaben].sort((a, b) => (a.erledigt - b.erledigt) || ((a.faellig || '9') < (b.faellig || '9') ? -1 : 1));
  const txt = h('input', { id: 'auf_text', placeholder: 'Neue Aufgabe' }), due = h('input', { type: 'date', id: 'auf_due', style: 'max-width:180px' });
  el.replaceChildren(h('h1', null, 'Aufgaben und Fristen'),
    h('form', { class: 'row', style: 'margin-bottom:16px', onsubmit: e => { e.preventDefault(); if (!txt.value.trim()) return; data.aufgaben.push({ id: uid(), text: txt.value.trim(), faellig: due.value, erledigt: false }); txt.value = ''; due.value = ''; changed(); render(); } }, h('div', { style: 'flex:1 1 240px' }, txt), due, h('button', null, 'Hinzufügen')),
    h('div', { class: 'card' }, h('ul', { class: 'list' }, list.map(a => h('li', null,
      h('input', { type: 'checkbox', checked: a.erledigt, style: 'width:24px;min-height:24px;margin-top:2px', 'aria-label': 'erledigt', onchange: e => { a.erledigt = e.target.checked; changed(); render(); } }),
      h('div', { style: 'flex:1;' + (a.erledigt ? 'text-decoration:line-through;opacity:.6' : '') }, a.text, a.faellig ? h('div', { class: 'small muted' }, 'fällig ' + fmtD(a.faellig)) : null),
      h('button', { class: 'danger mini', onclick: () => { data.aufgaben = data.aufgaben.filter(x => x !== a); changed(); render(); } }, 'Löschen'))))));
};

views.reise = el => el.replaceChildren(h('h1', null, 'Reise und Logistik'), editableText('Reiseplanung', () => data.reise, v => { data.reise = v; }));
views.profil = el => {
  const w = data.werte;
  el.replaceChildren(h('h1', null, 'Athletenprofil'),
    h('div', { class: 'kpis', style: 'grid-template-columns:repeat(auto-fit,minmax(140px,1fr));margin-bottom:16px' }, [['schwelleTempo', 'Schwellentempo'], ['schwellePuls', 'Schwellenpuls'], ['hfMax', 'HF max'], ['ftp', 'FTP Velo (W)']].map(([k, l]) => h('div', { class: 'kpi' }, h('b', null, w[k] ?? '-'), h('span', null, l)))),
    h('div', { class: 'row', style: 'margin-bottom:16px' }, h('button', { class: 'ghost mini', onclick: async () => { const v = await form('Werte', [{ k: 'schwelleTempo', l: 'Schwellentempo (m:ss/km)' }, { k: 'schwellePuls', l: 'Schwellenpuls', t: 'number' }, { k: 'hfMax', l: 'HF max', t: 'number' }, { k: 'ftp', l: 'FTP (W)', t: 'number' }], w); if (v) { Object.assign(w, v); changed(); render(); } } }, 'Werte ändern')),
    editableText('Profil', () => data.profil.text, v => { data.profil.text = v; }));
};
views.lawinen = el => {
  el.replaceChildren(h('h1', null, 'Lawinenbulletin für Touren'),
    h('p', null, data.lawinen.hinweis || ''),
    h('div', { class: 'grid' }, data.lawinen.regionen.map(r => h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, r.name), h('p', { class: 'muted small' }, 'SLF-Warnregion ' + r.id),
      h('div', { class: 'row' }, h('a', { class: 'btn', style: 'display:inline-flex;align-items:center;text-decoration:none', href: 'https://aws.slf.ch/api/bulletin/document/regional/de/' + encodeURIComponent(r.id), target: '_blank', rel: 'noopener' }, 'Regionales Bulletin (PDF)'))))),
    h('h2', null, 'Weitere Quellen'),
    h('ul', null, h('li', null, h('a', { href: 'https://www.slf.ch/de/lawinenbulletin-und-schneesituation/', target: '_blank', rel: 'noopener' }, 'SLF Lawinenbulletin und Schneesituation')), h('li', null, h('a', { href: 'https://whiterisk.ch/de/conditions', target: '_blank', rel: 'noopener' }, 'White Risk Verhältnisse'))),
    h('p', { class: 'muted small' }, 'Regel im Plan: Tour ersetzt den langen oder einen lockeren Lauf. Am Folgetag keine Laktat- oder Sprinteinheit.'));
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
    try { const j = JSON.parse(await f.text()); if (!j.schema) throw new Error('keine Trainings-App-Datei');
      if (await ask('Daten importieren?', 'Die aktuellen Daten werden durch «' + f.name + '» ersetzt. Im Speicherordner bleibt eine Tagessicherung.', 'Importieren', 'Abbrechen')) { data = normalize(j); changed(); render(); toast('Importiert'); }
    } catch (e) { toast('Import fehlgeschlagen: ' + e.message, 5000); }
  });
  el.replaceChildren(h('h1', null, 'Einstellungen'),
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
    h('section', { class: 'card', style: 'margin-top:16px' }, h('h2', { style: 'margin-top:0' }, 'Daten'),
      h('div', { class: 'row' },
        h('button', { class: 'ghost', onclick: () => { const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })), download: 'trainingsapp-export_' + today() + '.json' }); document.body.append(a); a.click(); a.remove(); } }, 'Export als JSON'),
        h('label', { class: 'btn ghost', style: 'display:inline-flex;align-items:center;background:transparent;color:var(--ink)' }, 'Import aus JSON', h('span', { style: 'position:absolute;left:-9999px' }, imp)),
        h('button', { class: 'ghost', onclick: () => load(true) }, 'Neu laden aus Speicher')),
      h('p', { class: 'small muted' }, 'Stand der Daten: ' + new Date(data.aktualisiert).toLocaleString('de-CH') + '. App-Version ' + VERSION + '.')));
};

/* ---------- Router ---------- */
function render() {
  const hsh = (location.hash || '#heute').slice(1);
  const v = $('#view');
  let name = hsh, arg;
  if (hsh.startsWith('ol-')) { name = 'olEdit'; arg = hsh.slice(3); }
  if (!views[name]) name = 'heute';
  document.querySelectorAll('#tabs a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + (name === 'olEdit' ? 'ol' : name)) || a.removeAttribute('aria-current'));
  document.querySelectorAll('#tabs a[aria-current]').forEach(a => a.setAttribute('aria-current', 'page'));
  try { views[name](v, arg); } catch (e) { console.error(e); v.replaceChildren(h('div', { class: 'empty' }, 'Fehler in der Ansicht: ' + e.message)); }
}
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
$('#btnGoogle').addEventListener('click', connect);
$('#btnSave').addEventListener('click', () => save('button'));
addEventListener('beforeunload', e => { if (dirty && store.ready()) { save(); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && store.ready() && !dirty) load(); });

(async () => {
  if (store.kind() === 'folder' && folder.supported()) await folder.init();
  updateSync(); render();
  if (store.ready()) await load();
  else if (!data.anlaesse.length && !data.plan.length) {
    toast('Willkommen. Bitte unter Einstellungen den Speicherort wählen.', 6000);
    if (!location.hash) location.hash = 'einstellungen';
  }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
}
