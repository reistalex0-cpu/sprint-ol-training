/* Trainingsportal: Start, Kalender, Einheiten, Fitness (Daten aus intervals.icu). */
'use strict';
{
const T = window.TA;
const { h, s, rc, icu, LS, toast, ask, md, views, fmtD, fmtDs, fmtT, today, addDays, monday, daysBetween, hrs, isRun, uid } = T;

/* ---------- Formatierung ---------- */
const SPORT = { Run: 'Laufen', TrailRun: 'Trail', VirtualRun: 'Laufband', Ride: 'Velo', VirtualRide: 'Velo indoor', GravelRide: 'Gravel', MountainBikeRide: 'Bike', WeightTraining: 'Kraft', Workout: 'Training', Hike: 'Wandern', Walk: 'Gehen', NordicSki: 'Langlauf', BackcountrySki: 'Skitour', Snowshoe: 'Schneeschuh', Swim: 'Schwimmen', Yoga: 'Yoga', Other: 'Anderes' };
const sportName = t => SPORT[t] || t || 'Training';
function sportColor(t) {
  if (isRun(t)) return 'var(--run)';
  if (/ride|bike/i.test(t || '')) return 'var(--ride)';
  if (/weight|workout|yoga/i.test(t || '')) return 'var(--str)';
  if (/hike|walk|ski|snow/i.test(t || '')) return 'var(--hike)';
  return 'var(--note)';
}
const km = m => m ? (m / 1000).toFixed(m < 10000 ? 2 : 1) + ' km' : '';
const dur = sec => { if (!sec) return ''; const hh = Math.floor(sec / 3600), mm = Math.round(sec % 3600 / 60); return hh ? hh + ' h ' + String(mm).padStart(2, '0') : mm + ' min'; };
const pace = (mps) => mps ? fmtT(1000 / mps) + ' /km' : '';
const speedOrPace = a => !a.average_speed ? '' : isRun(a.type) || /hike|walk/i.test(a.type) ? pace(a.average_speed) : (a.average_speed * 3.6).toFixed(1) + ' km/h';
const num = (v, d = 0) => v == null || isNaN(v) ? '' : Number(v).toFixed(d);
const kpi = (v, l, col) => v === '' || v == null ? null : h('div', { class: 'kpi' }, h('b', col ? { style: 'color:' + col } : null, v), h('span', null, l));
const dOf = x => (x.start_date_local || '').slice(0, 10);
const isRaceEv = e => /^RACE/.test(e.category || '');

/* ---------- Geplant und absolviert zusammenführen ----------
   intervals.icu verknüpft eine geplante mit der absolvierten Einheit nur bei gleicher Sportart (paired_activity_id).
   Weicht die Aufzeichnung ab (z. B. Wandern geplant, Schneeschuh oder Gehen aufgezeichnet), bleibt beides stehen.
   Das Portal ordnet deshalb zusätzlich selbst zu: gleicher Tag, gleiche Sportfamilie, jede Aufzeichnung höchstens einmal. */
const sportFam = t => isRun(t) ? 'run' : /ride|bike|cycl/i.test(t || '') ? 'ride' : /weight|workout|yoga|strength/i.test(t || '') ? 'str' : /hike|walk|ski|snow/i.test(t || '') ? 'out' : /swim/i.test(t || '') ? 'swim' : String(t || '');
function pairUp(ac, ev) {
  const byEv = new Map(), byAc = new Map(), t = today();
  ev.forEach(e => { if (e.paired_activity_id == null) return; const a = ac.find(x => String(x.id) === String(e.paired_activity_id)); byEv.set(e.id, a || true); if (a) byAc.set(a.id, e); });
  ev.filter(e => !byEv.has(e.id) && e.category === 'WORKOUT' && dOf(e) <= t).forEach(e => {
    const cand = ac.filter(a => dOf(a) === dOf(e) && !byAc.has(a.id) && sportFam(a.type) === sportFam(e.type));
    if (!cand.length) return;
    const a = cand.sort((p, q) => Math.abs((p.moving_time || 0) - (e.moving_time || 0)) - Math.abs((q.moving_time || 0) - (e.moving_time || 0)))[0];
    byEv.set(e.id, a); byAc.set(a.id, e);
  });
  return { byEv, byAc };
}

/* ---------- Kennzahlen und Soll-Ist ---------- */
const steady = a => isRun(a.type) || /ride|ski|walk|hike/i.test(a.type || '');
const dev = (ist, soll) => { if (!ist || !soll) return ''; const p = Math.round((ist / soll - 1) * 100); return (p > 0 ? '+' : '') + p + ' %'; };
function metrics(a) {
  const out = [], hl = a.hr_load, pl = a.pace_load, wl = a.power_load, dc = a.decoupling, ef = a.icu_efficiency_factor;
  if ([hl, pl, wl].filter(x => x != null && x > 0).length) {
    const parts = [hl > 0 ? 'Puls ' + Math.round(hl) : '', pl > 0 ? 'Tempo ' + Math.round(pl) : '', wl > 0 ? 'Leistung ' + Math.round(wl) : ''].filter(Boolean), two = hl > 0 && pl > 0 ? Math.abs(hl - pl) / Math.max(hl, pl) : 0;
    out.push({ l: 'Load nach Quelle', v: parts.join(' · '), sub: parts.length < 2 ? 'Nur eine Quelle vorhanden, kein Vergleich möglich.' : two > .25 ? 'Puls und Tempo weichen um ' + Math.round(two * 100) + ' % ab. Im Gelände normal, auf flacher Strecke ein Hinweis auf unpassende Schwellen.' : 'Puls und Tempo stimmen gut überein, die Schwellen passen zur Einheit.', txt: 'Load aus ' + parts.join(', ') });
  }
  if (dc != null && steady(a) && (a.moving_time || 0) >= 1800) out.push({ l: 'Pulsdrift (Entkopplung)', v: Number(dc).toFixed(1) + ' %', sub: 'Anstieg des Pulses bei gleichem Tempo von der ersten zur zweiten Hälfte. Unter 5 % gilt bei gleichmässigen Einheiten als gut. Bei Intervallen, OL und im Gelände nicht aussagekräftig.', txt: 'Pulsdrift ' + Number(dc).toFixed(1) + ' %' });
  if (ef != null && ef > 0 && steady(a)) out.push({ l: 'Effizienzfaktor', v: Number(ef).toFixed(2), sub: 'Tempo oder Leistung im Verhältnis zum Puls. Steigt der Wert über Wochen bei vergleichbaren lockeren Einheiten, verbessert sich die Grundlage.', txt: 'Effizienzfaktor ' + Number(ef).toFixed(2) });
  return out;
}
function metricsCard(a) {
  const m = metrics(a); if (!m.length) return null;
  return h('section', { class: 'card', style: 'margin-bottom:12px' }, h('div', { class: 'spread' }, h('span', { class: 'lab' }, 'Kennzahlen')), m.map(q => h('div', { class: 'trow' }, h('div', null, q.l, h('div', { class: 'small muted' }, q.sub)), h('b', null, q.v))));
}
/* Steuerung mit Spielraum: Soll-Werte sind Richtwerte. Innerhalb des Spielraums gilt eine Einheit als «im Rahmen»,
   massgebend ist das Ziel der Einheit. Der Spielraum (in %) liegt in den Daten und gilt damit auf allen Geräten. */
const spielraum = () => { const v = Number(T.data.steuerung?.spielraum); return v >= 5 && v <= 50 ? v : 20; };
const einordnung = (ist, soll, tol) => { if (!ist || !soll) return ['', '']; const p = Math.round((ist / soll - 1) * 100); return Math.abs(p) <= tol ? ['im Rahmen', 'ok'] : [(p > 0 ? 'mehr' : 'weniger') + ' (' + (p > 0 ? '+' : '') + p + ' %)', 'ab']; };
const zielVon = pe => { const m = /^[\s\-•]*ZIEL(?: DER EINHEIT)?\s*:\s*(.+)$/im.exec(pe?.description || ''); return m ? m[1].trim() : ''; };
function planCard(a, pe) {
  if (!pe) return null;
  const tol = spielraum(), ziel = zielVon(pe);
  const line = (l, soll, ist, e) => h('tr', null, h('td', null, l), h('td', null, soll || '–'), h('td', null, ist || '–'), h('td', { class: 'eo ' + e[1] }, e[0]));
  return h('section', { class: 'card', style: 'margin-bottom:12px' }, h('div', { class: 'spread' }, h('span', { class: 'lab' }, 'Richtwert und Ist'), h('a', { class: 'small', href: '#plan-' + pe.id }, 'Plan: ' + (pe.name || sportName(pe.type)))),
    ziel ? h('p', { style: 'margin:8px 0 0' }, h('b', null, 'Ziel der Einheit: '), ziel) : null,
    h('table', { class: 'sollist' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, 'Richtwert'), h('th', null, 'Ist'), h('th', null, 'Einordnung'))), h('tbody', null,
      line('Dauer', dur(pe.moving_time), dur(a.moving_time), einordnung(a.moving_time, pe.moving_time, tol)), line('Load', pe.icu_training_load || '', a.icu_training_load ?? '', einordnung(a.icu_training_load, pe.icu_training_load, Math.round(tol * 1.25))),
      pe.distance ? line('Distanz', km(pe.distance), km(a.distance), einordnung(a.distance, pe.distance, tol)) : null)),
    h('p', { class: 'small muted', style: 'margin:8px 0 0' }, 'Richtwerte mit Spielraum (Dauer und Distanz ± ' + tol + ' %, Load ± ' + Math.round(tol * 1.25) + ' %). Massgebend ist, ob das Ziel der Einheit erreicht wurde, nicht die genaue Zahl.' + (pe.icu_training_load ? '' : ' Für diese Einheit war kein Load geplant.')));
}

/* ---------- Kurzauswertung pro Einheit ----------
   Claude beurteilt jede neue absolvierte Einheit kurz (Fazit, Einheit, Nutzen, nächste Tage). Die Auswertung wird in den
   Daten gespeichert (auswertungen[id]) und damit zwischen den Geräten abgeglichen. Automatisch ab AUTO_AB, höchstens 2 pro Aufruf. */
const AUTO_AB = '2026-12-21', assessing = new Map();
const assessOf = id => (T.data.auswertungen || {})[id] || null;
const verdict = txt => ((txt || '').split('\n').find(l => /Fazit|Urteil/i.test(l)) || (txt || '').split('\n')[0] || '').replace(/\*\*/g, '').replace(/^\s*(Fazit|Urteil):\s*/i, '').trim();
function assess(a, force) {
  if (!force && assessOf(a.id)) return Promise.resolve(assessOf(a.id));
  if (assessing.has(a.id)) return assessing.get(a.id);
  const p = (async () => {
    if (!T.chat) await new Promise(r => addEventListener('ta-chat-ready', r, { once: true }));
    if (!T.chat.hasKey()) throw new Error('Für die Kurzauswertung braucht es den Claude API-Schlüssel (Einstellungen).');
    const day = dOf(a), d = T.data;
    const [ac, ev, wl] = await Promise.all([icu.get('activities', addDays(day, -7), day), icu.get('events', day, day), icu.get('wellness', addDays(day, -1), day).catch(() => [])]);
    const plan = pairUp(ac.filter(x => x.type), ev).byAc.get(a.id), w = [...wl].reverse().find(x => x.ctl != null);
    const race = T.nextRaces(1, ['A'])[0], ph = T.curPhase(day), wk = d.wochen.find(x => x.ab === monday(day)), zt = a.icu_hr_zone_times;
    const line = x => [fmtDs(dOf(x)), sportName(x.type), x.name || '', dur(x.moving_time), km(x.distance), x.average_heartrate ? 'Puls ' + Math.round(x.average_heartrate) : '', x.icu_training_load ? 'Load ' + x.icu_training_load : ''].filter(Boolean).join(', ');
    const gdet = T.garmin && T.garmin.detailText ? await Promise.race([T.garmin.detailText(a).catch(() => ''), new Promise(r => setTimeout(() => r(''), 12000))]) : '';
    const text = ['EINHEIT: ' + [fmtD(day), sportName(a.type), a.name || ''].filter(Boolean).join(', '),
      [['Bewegungszeit', dur(a.moving_time)], ['Distanz', km(a.distance)], ['Tempo', speedOrPace(a)], ['Aufstieg', a.total_elevation_gain ? Math.round(a.total_elevation_gain) + ' m' : ''], ['Puls Mittel', a.average_heartrate ? Math.round(a.average_heartrate) : ''], ['Puls max.', a.max_heartrate || ''], ['Load', a.icu_training_load ?? ''], ['Intensität', a.icu_intensity ? Math.round(a.icu_intensity) + ' %' : ''], ['RPE', a.icu_rpe || a.perceived_exertion || ''], ['Gefühl 1 bis 5', a.feel || '']].filter(q => q[1] !== '' && q[1] != null).map(q => q[0] + ' ' + q[1]).join(', '),
      Array.isArray(zt) && zt.some(Boolean) ? 'Zeit in Pulszonen Z1 bis Z' + zt.length + ' (min): ' + zt.map(s => Math.round((s || 0) / 60)).join(', ') : '',
      a.description ? 'Notiz zur Einheit: ' + String(a.description).slice(0, 600) : '',
      metrics(a).length ? 'Kennzahlen: ' + metrics(a).map(q => q.txt).join('; ') : '',
      T.garmin ? T.garmin.activityText(a) : '',
      gdet,
      plan ? 'GEPLANT WAR: ' + [plan.name, sportName(plan.type), dur(plan.moving_time) ? 'Soll-Dauer ' + dur(plan.moving_time) + ' (Ist ' + dev(a.moving_time, plan.moving_time) + ')' : '', plan.icu_training_load ? 'Soll-Load ' + plan.icu_training_load + ' (Ist ' + dev(a.icu_training_load, plan.icu_training_load) + ')' : ''].filter(Boolean).join(', ') + (plan.description ? '\nBeschreibung Plan: ' + String(plan.description).slice(0, 900) : '') : 'GEPLANT WAR: keine zugeordnete geplante Einheit.',
      'STEUERUNG: Richtwerte mit Spielraum, Dauer ± ' + spielraum() + ' %, Load ± ' + Math.round(spielraum() * 1.25) + ' %. Massgebend ist das Ziel der Einheit.',
      'UMFELD: ' + [ph ? 'Phase ' + ph.name + (ph.schwerpunkt ? ' (' + ph.schwerpunkt + ')' : '') : '', wk ? 'Wochenziel ' + (wk.lauf ?? '-') + ' h Laufen, ' + (wk.total ?? '-') + ' h total' + (T.weekType(wk) ? ', Wochentyp ' + T.weekType(wk).typ : '') : '', w ? 'Fitness ' + num(w.ctl) + ', Ermüdung ' + num(w.atl) + ', Form ' + num(w.ctl - w.atl) : '', race ? 'Hauptziel ' + race.name + ' in ' + Math.max(0, daysBetween(day, race.von)) + ' Tagen' : '', d.werte?.schwellePuls ? 'Schwellenpuls ' + d.werte.schwellePuls : '', d.werte?.hfMax ? 'HFmax ' + d.werte.hfMax : ''].filter(Boolean).join('; '),
      T.garmin ? T.garmin.summary(addDays(day, 1) <= today() ? addDays(day, 1) : day, 4) : '',
      'LETZTE 7 TAGE DAVOR:\n' + (ac.filter(x => x.type && x.id !== a.id).map(line).join('\n') || 'keine Einheiten')].filter(Boolean).join('\n');
    const out = await T.chat.kurz(text);
    (d.auswertungen || (d.auswertungen = {}))[a.id] = { text: out, am: new Date().toISOString(), datum: day };
    const ids = Object.keys(d.auswertungen); if (ids.length > 400) ids.sort((p, q) => d.auswertungen[p].am < d.auswertungen[q].am ? -1 : 1).slice(0, ids.length - 400).forEach(i => delete d.auswertungen[i]);
    T.changed(); return d.auswertungen[a.id];
  })().finally(() => assessing.delete(a.id));
  assessing.set(a.id, p); return p;
}
/* Neue Einheiten der letzten 3 Tage selbständig beurteilen */
let autoBusy = false;
async function autoAssess(list) {
  if (autoBusy || !LS.get('autoAssess', true) || !T.chat || !T.chat.hasKey()) return 0;
  const t = today(), todo = list.filter(a => a.type && a.moving_time && dOf(a) >= AUTO_AB && dOf(a) >= addDays(t, -3) && !assessOf(a.id)).slice(-2);
  if (!todo.length) return 0; autoBusy = true; let n = 0;
  for (const a of todo) { try { await assess(a); n++; } catch (e) { console.warn('Kurzauswertung', e); break; } }
  autoBusy = false; return n;
}
function assessCard(a) {
  const box = h('section', { class: 'card', style: 'margin-bottom:12px' });
  const draw = (state, err) => { const q = assessOf(a.id);
    rc(box, h('div', { class: 'spread' }, h('span', { class: 'lab' }, 'Kurzauswertung'), q && !state ? h('span', { class: 'small muted' }, 'Claude, ' + fmtDs(q.am.slice(0, 10))) : null),
      state === 'run' ? h('p', { class: 'muted small', style: 'margin:8px 0 0' }, 'Claude beurteilt die Einheit …') : null,
      err ? h('p', { class: 'small', style: 'margin:8px 0;color:var(--bad)' }, err) : null,
      q && state !== 'run' ? h('div', { class: 'assess' }, md(q.text.replace(/\*\*Urteil:\*\*/g, '**Fazit:**'))) : null,
      state === 'run' ? null : h('div', { class: 'row', style: 'margin-top:8px' }, h('button', { class: 'ghost mini', onclick: () => go(true) }, q ? 'Neu beurteilen' : 'Einheit beurteilen'), h('span', { class: 'small muted' }, 'Beurteilt Einheit und Nutzen anhand von Plan, Phase und Belastung.'))); };
  const go = force => { draw('run'); assess(a, force).then(() => draw()).catch(e => draw(null, e.message)); };
  if (assessOf(a.id) || !a.moving_time || !LS.get('autoAssess', true) || dOf(a) < AUTO_AB) draw(); else go(false);
  return box;
}

/* ---------- Routen-Vorschau ---------- */
const thumbs = LS.get('thumbs', {});
function thumbSvg(pts, color) {
  const xs = pts.map(p => p[1]), ys = pts.map(p => p[0]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const kx = Math.cos((y0 + y1) / 2 * Math.PI / 180), w = (x1 - x0) * kx || 1e-6, hh = (y1 - y0) || 1e-6;
  const W = 120, H = 46, sc = Math.min((W - 6) / w, (H - 6) / hh), ox = (W - w * sc) / 2, oy = (H - hh * sc) / 2;
  return s('svg', { class: 'thumb', viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' },
    s('polyline', { points: pts.map(p => (ox + (p[1] - x0) * kx * sc).toFixed(1) + ',' + (H - oy - (p[0] - y0) * sc).toFixed(1)).join(' '), fill: 'none', stroke: color, 'stroke-width': 1.6, 'stroke-linejoin': 'round' }));
}
function latlngOf(streams) {
  const st = (streams || []).find(x => x.type === 'latlng'); if (!st || !st.data) return [];
  const out = [];
  if (Array.isArray(st.data[0])) st.data.forEach((p, i) => out.push(p && p[0] != null ? [p[0], p[1], i] : null));
  else if (st.data2) st.data.forEach((la, i) => out.push(la != null && st.data2[i] != null ? [la, st.data2[i], i] : null));
  return out;
}
const streamOf = (streams, type) => ((streams || []).find(x => x.type === type) || {}).data || null;
async function getStreams(id) { return icu.api('/activity/' + encodeURIComponent(id) + '/streams.json?types=latlng,time,distance,heartrate,altitude,velocity_smooth,cadence'); }
let thumbQueue = Promise.resolve();
function lazyThumb(a, box) {
  if (!a.distance || a.trainer || /weight|yoga|virtual/i.test(a.type || '')) return;
  const draw = pts => { if (pts && pts.length > 1) box.append(thumbSvg(pts, sportColor(a.type))); };
  if (thumbs[a.id]) return draw(thumbs[a.id]);
  if (thumbs[a.id] === 0) return;
  thumbQueue = thumbQueue.then(async () => {
    if (!box.isConnected) return;
    try {
      const ll = latlngOf(await getStreams(a.id)).filter(Boolean);
      const step = Math.max(1, Math.ceil(ll.length / 80));
      const pts = ll.filter((_, i) => i % step === 0).map(p => [+p[0].toFixed(5), +p[1].toFixed(5)]);
      thumbs[a.id] = pts.length > 1 ? pts : 0;
      const keys = Object.keys(thumbs); if (keys.length > 150) keys.slice(0, keys.length - 150).forEach(k => delete thumbs[k]);
      LS.set('thumbs', thumbs); draw(pts);
    } catch { /* ohne Vorschau weiter */ }
  });
}

/* ---------- Karten ---------- */
/* ---------- MapAnt (OL-Karte der Schweiz, OCAD AG, CC BY 4.0) ----------
   Kacheln liegen im Schweizer Koordinatensystem LV95 (1000 px, 512 bis 1 m pro Bildpunkt).
   Jede Leaflet-Kachel wird daraus auf einer Zeichenfläche entzerrt (affin je Kachel). */
const MAPANT = { e0: 2480000, n0: 1302000, res: [512, 256, 128, 64, 32, 16, 8, 4, 2, 1], w: [1, 2, 3, 6, 11, 22, 45, 89, 177, 354], h: [1, 1, 2, 4, 8, 15, 29, 57, 114, 227], cache: new Map() };
function lv95(lat, lng) { // Näherungsformeln swisstopo, Genauigkeit rund 1 m
  const f = (lat * 3600 - 169028.66) / 10000, l = (lng * 3600 - 26782.5) / 10000;
  return [2600072.37 + 211455.93 * l - 10938.51 * l * f - 0.36 * l * f * f - 44.54 * l * l * l,
    1200147.07 + 308807.95 * f + 3745.25 * l * l + 76.63 * f * f - 194.56 * l * l * f + 119.79 * f * f * f];
}
function mapantImg(lev, row, col) {
  const key = lev + '/' + row + '/' + col, c = MAPANT.cache;
  if (c.has(key)) { const v = c.get(key); c.delete(key); c.set(key, v); return v; }
  const pr = new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => { c.delete(key); res(null); }; im.src = 'https://www.mapant.ch/' + key + '.png'; });
  c.set(key, pr); if (c.size > 48) c.delete(c.keys().next().value);
  return pr;
}
function mapantLayer() {
  const Layer = L.GridLayer.extend({
    createTile(coords, done) {
      const ts = this.getTileSize().x, dpr = Math.min(2, window.devicePixelRatio || 1);
      const cv = document.createElement('canvas'); cv.width = cv.height = Math.round(ts * dpr);
      const map = this._map, z = coords.z, o = coords.scaleBy(this.getTileSize());
      const at = (dx, dy) => { const ll = map.unproject([o.x + dx, o.y + dy], z); return lv95(ll.lat, ll.lng); };
      const p0 = at(0, 0), p1 = at(ts, 0), p2 = at(0, ts), p3 = at(ts, ts);
      const ex = (p1[0] - p0[0]) / ts, nx = (p1[1] - p0[1]) / ts, ey = (p2[0] - p0[0]) / ts, ny = (p2[1] - p0[1]) / ts;
      const det = ex * ny - ey * nx, mpp = Math.hypot(ex, nx) / dpr;
      let lev = 9; while (lev > 0 && MAPANT.res[lev - 1] <= mpp * 1.45) lev--;
      const r = MAPANT.res[lev], size = 1000 * r;
      const es = [p0[0], p1[0], p2[0], p3[0]], ns = [p0[1], p1[1], p2[1], p3[1]];
      const c0 = Math.max(0, Math.floor((Math.min(...es) - MAPANT.e0) / size)), c1 = Math.min(MAPANT.w[lev] - 1, Math.floor((Math.max(...es) - MAPANT.e0) / size));
      const r0 = Math.max(0, Math.floor((MAPANT.n0 - Math.max(...ns)) / size)), r1 = Math.min(MAPANT.h[lev] - 1, Math.floor((MAPANT.n0 - Math.min(...ns)) / size));
      const jobs = [];
      for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) jobs.push(mapantImg(lev, row, col).then(im => ({ im, row, col })));
      if (!jobs.length || !det) { setTimeout(() => done(null, cv), 0); return cv; }
      Promise.all(jobs).then(list => {
        const ctx = cv.getContext('2d');
        for (const { im, row, col } of list) {
          if (!im) continue;
          const dE = MAPANT.e0 + col * size - p0[0], dN = MAPANT.n0 - row * size - p0[1];
          ctx.setTransform(dpr * ny * r / det, -dpr * nx * r / det, dpr * ey * r / det, -dpr * ex * r / det, dpr * (ny * dE - ey * dN) / det, dpr * (ex * dN - nx * dE) / det);
          ctx.drawImage(im, -0.3, -0.3, 1000.6, 1000.6);
        }
        done(null, cv);
      });
      return cv;
    }
  });
  return new Layer({ minZoom: 8, maxZoom: 20, bounds: [[45.75, 5.9], [47.85, 10.55]], attribution: '© <a href="https://www.mapant.ch" target="_blank" rel="noopener">MapAnt.ch</a>, OCAD AG (CC BY 4.0), Daten swisstopo' });
}
function baseLayers() {
  return {
    'OL-Karte (MapAnt)': mapantLayer(),
    'Landeskarte (swisstopo)': L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-farbe/default/current/3857/{z}/{x}/{y}.jpeg', { maxZoom: 19, maxNativeZoom: 18, attribution: '© swisstopo' }),
    'Luftbild (swisstopo)': L.tileLayer('https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/{z}/{x}/{y}.jpeg', { maxZoom: 20, maxNativeZoom: 19, attribution: '© swisstopo' }),
    'OpenStreetMap': L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' })
  };
}
const inCH = p => p[0] > 45.7 && p[0] < 47.9 && p[1] > 5.8 && p[1] < 10.6;
function trackMap(box, pts) {
  const map = L.map(box, { scrollWheelZoom: false });
  const bl = baseLayers(); (inCH(pts[0]) ? bl['Landeskarte (swisstopo)'] : bl['OpenStreetMap']).addTo(map);
  L.control.layers(bl).addTo(map);
  const line = L.polyline(pts.map(p => [p[0], p[1]]), { color: '#d81b60', weight: 3.5, opacity: .9 }).addTo(map);
  L.circleMarker(pts[0], { radius: 6, color: '#fff', weight: 2, fillColor: '#2e7d32', fillOpacity: 1 }).addTo(map).bindTooltip('Start');
  L.circleMarker(pts[pts.length - 1], { radius: 6, color: '#fff', weight: 2, fillColor: '#c62828', fillOpacity: 1 }).addTo(map).bindTooltip('Ende');
  map.fitBounds(line.getBounds(), { padding: [20, 20] });
  if (L.Browser.mobile) { map.dragging.disable(); box.title = 'Antippen, um die Karte zu bewegen'; }
  map.on('click', () => { map.scrollWheelZoom.enable(); map.dragging.enable(); });
  setTimeout(() => map.invalidateSize(), 50);
  return map;
}

/* ---------- Diagramme ---------- */
/* x: Werte der x-Achse, series: [{y, color, label, fmt}], onHover(index) */
/* Gemeinsamer Ausschnitt mehrerer Diagramme: range = [von, bis] in x-Einheiten oder null für alles */
function chartSync(onChange) {
  return { range: null, subs: new Set(), set(r) { this.range = r && r[1] > r[0] ? r : null; this.subs.forEach(f => f()); if (onChange) onChange(this.range); } };
}
function lineChart(x, ser, opt = {}) {
  const H = opt.h || 150, padL = 44, padB = 18, padT = 8, sync = opt.sync || null, multi = !!opt.multi;
  const svg = s('svg', { class: 'chart' + (sync ? ' zoomable' : ''), role: 'img', 'aria-label': opt.label || 'Diagramm', style: 'height:' + H + 'px' });
  const tip = h('div', { class: 'small muted', style: 'min-height:1.5em' }, opt.hint || '');
  const near = xv => { let lo = 0, hi = x.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (x[m] < xv) lo = m; else hi = m; } return Math.abs(x[lo] - xv) < Math.abs(x[hi] - xv) ? lo : hi; };
  const draw = () => {
    const W = svg.clientWidth || 600; svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.replaceChildren();
    if (x.length < 2) return;
    const rg = sync && sync.range ? sync.range : null, f0 = x[0], f1 = x[x.length - 1] || 1;
    const x0 = rg ? Math.max(f0, rg[0]) : f0, x1 = rg ? Math.min(f1, rg[1]) : f1, i0 = rg ? near(x0) : 0, i1 = rg ? near(x1) : x.length - 1;
    /* Wertebereich: im Ausschnitt aus den sichtbaren Werten (innerhalb allfälliger Grenzen), sonst aus allen */
    const span = (list, lo, hi) => {
      let mn = Infinity, mx = -Infinity; list.forEach(q => { for (let i = i0; i <= i1; i++) { const v = q.y[i]; if (v != null && isFinite(v)) { if (v < mn) mn = v; if (v > mx) mx = v; } } });
      if (mn === Infinity) return null;
      if (rg) { const p = (mx - mn) * .06 || 1; mn -= p; mx += p; if (lo != null) mn = Math.max(lo, mn); if (hi != null) mx = Math.min(hi, mx); } else { if (lo != null) mn = lo; if (hi != null) mx = hi; }
      if (mx <= mn) { mx = mn + 1; mn -= 1; } return [mn, mx];
    };
    const sc = multi ? ser.map(q => span([q], q.min, q.max)) : (r => ser.map(() => r))(span(ser, opt.min, opt.max));
    if (!sc.some(Boolean)) return;
    const X = v => padL + (v - x0) / (x1 - x0 || 1) * (W - padL - 6), yT = padT, yB = H - padB;
    const Yk = k => v => Math.min(yB, Math.max(yT, yT + (1 - (v - sc[k][0]) / (sc[k][1] - sc[k][0])) * (yB - yT)));
    const k0 = sc.findIndex(Boolean), Y0 = Yk(k0);
    for (let i = 0; i <= 3; i++) { const v = sc[k0][0] + (sc[k0][1] - sc[k0][0]) * i / 3, y = Y0(v); svg.append(s('line', { x1: padL, x2: W - 6, y1: y, y2: y, stroke: 'var(--line)', 'stroke-width': 1 }), s('text', { x: padL - 5, y: y + 4, 'text-anchor': 'end', 'font-size': 11, fill: multi ? ser[k0].color : 'var(--muted)' }, (ser[k0].fmt || (q => Math.round(q)))(v))); }
    if (!multi && opt.zero != null && sc[0][0] < opt.zero && sc[0][1] > opt.zero) svg.append(s('line', { x1: padL, x2: W - 6, y1: Y0(opt.zero), y2: Y0(opt.zero), stroke: 'var(--muted)', 'stroke-width': 1, 'stroke-dasharray': '3 3' }));
    const ticks = rg && opt.tick ? [1, 2, 3, 4].map(i => { const v = x0 + (x1 - x0) * i / 5; return [v, opt.tick(v)]; }) : (opt.xticks || []).filter(([v]) => v >= x0 && v <= x1);
    ticks.forEach(([v, l]) => svg.append(s('text', { x: X(v), y: H - 4, 'text-anchor': 'middle', 'font-size': 11, fill: 'var(--muted)' }, l)));
    const bands = opt.bands || [];
    bands.forEach((q, k) => {
      if (q.b <= x0 || q.a >= x1) return;
      const xa = X(Math.max(x0, q.a)), xb = X(Math.min(x1, q.b)), w = Math.max(1, xb - xa);
      svg.append(s('rect', { x: xa, y: padT, width: w, height: H - padT - padB, fill: q.work ? (q.color || 'var(--pri)') : 'var(--muted)', opacity: q.work ? .13 : (k % 2 ? .05 : 0) }));
      if (q.a >= x0) svg.append(s('line', { x1: xa, x2: xa, y1: padT, y2: H - padB, stroke: 'var(--muted)', 'stroke-width': .6, opacity: .55 }));
      if (q.short && w >= 13) svg.append(s('text', { x: xa + w / 2, y: padT + 11, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 600, fill: q.work ? 'var(--ink)' : 'var(--muted)' }, q.short));
    });
    (opt.marks || []).forEach(([v, l, c]) => { if (v < x0 || v > x1) return; svg.append(s('line', { x1: X(v), x2: X(v), y1: padT, y2: H - padB, stroke: c || 'var(--race)', 'stroke-width': 1.2, 'stroke-dasharray': '4 3' })); if (l) svg.append(s('text', { x: X(v) + 3, y: padT + 10, 'font-size': 10.5, fill: c || 'var(--race)' }, l)); });
    const step = Math.max(1, Math.floor((i1 - i0 + 1) / (W * 1.5)));
    ser.forEach((q, k) => {
      if (!sc[k]) return; const Y = Yk(k);
      let d = '', pen = false, xa = null, xb = null;
      for (let i = i0; i <= i1; i += step) { const v = q.y[i]; if (v == null || !isFinite(v)) { pen = false; continue; } const px = X(x[i]); if (xa == null) xa = px; xb = px; d += (pen ? 'L' : 'M') + px.toFixed(1) + ' ' + Y(v).toFixed(1); pen = true; }
      if (!d) return;
      if (q.fill) { const yb = multi ? yB : Y(Math.max(sc[k][0], opt.zero ?? sc[k][0])); svg.append(s('path', { d: d + `L${xb} ${yb}L${xa} ${yb}Z`, fill: q.color, opacity: multi ? .10 : .15, stroke: 'none' })); }
      svg.append(s('path', { d, fill: 'none', stroke: q.color, 'stroke-width': q.w || 1.8, 'stroke-linejoin': 'round' }));
    });
    const cur = s('line', { y1: padT, y2: H - padB, stroke: 'var(--ink)', 'stroke-width': 1, visibility: 'hidden' }), sel = s('rect', { y: padT, height: H - padT - padB, fill: 'var(--pri)', opacity: .2, visibility: 'hidden' }); svg.append(sel, cur);
    const xAt = cx => { const r = svg.getBoundingClientRect(); return x0 + Math.min(1, Math.max(0, (cx - r.left - padL) / (r.width - padL - 6))) * (x1 - x0); };
    const move = ev => {
      const i = Math.min(i1, Math.max(i0, near(xAt(ev.clientX))));
      cur.setAttribute('x1', X(x[i])); cur.setAttribute('x2', X(x[i])); cur.setAttribute('visibility', 'visible');
      tip.textContent = (opt.xfmt ? opt.xfmt(x[i], i) + ': ' : '') + ser.map(q => q.label + ' ' + (q.y[i] == null ? '-' : (q.fmt || (v => Math.round(v)))(q.y[i]))).join(' · ');
      const bd = bands.find(q => x[i] >= q.a && x[i] <= q.b); if (bd && bd.tip) tip.textContent += ' · ' + bd.tip;
      if (opt.onHover) opt.onHover(i);
    };
    /* Teilbereich markieren: ziehen mit Maus oder Finger, Doppelklick zeigt wieder alles */
    let a = null;
    svg.onpointermove = ev => { move(ev); if (a == null) return; const xa = X(xAt(a)), xb = X(xAt(ev.clientX)); sel.setAttribute('x', Math.min(xa, xb)); sel.setAttribute('width', Math.abs(xb - xa)); sel.setAttribute('visibility', Math.abs(ev.clientX - a) > 4 ? 'visible' : 'hidden'); };
    svg.onpointerdown = ev => { move(ev); if (!sync || (ev.pointerType === 'mouse' && ev.button !== 0)) return; a = ev.clientX; try { svg.setPointerCapture(ev.pointerId); } catch { /* ohne Bindung weiter */ } };
    svg.onpointerup = ev => { if (a == null) return; const va = xAt(a), vb = xAt(ev.clientX), far = Math.abs(ev.clientX - a) > 8; a = null; sel.setAttribute('visibility', 'hidden'); if (far) sync.set([Math.min(va, vb), Math.max(va, vb)]); };
    svg.onpointercancel = () => { a = null; sel.setAttribute('visibility', 'hidden'); };
    svg.ondblclick = () => { if (sync && sync.range) sync.set(null); };
  };
  if (sync) sync.subs.add(draw);
  new ResizeObserver(draw).observe(svg);
  return h('div', null, svg, tip);
}
const legend = items => h('div', { class: 'legend' }, items.map(([c, l]) => h('span', null, h('i', { style: 'background:' + c }), l)));
/* Einordnung der Form (Fitness minus Ermüdung) in Worten */
function formInfo(f) {
  if (f < -30) return ['Überlastet', 'Sehr hohe Ermüdung. Belastung senken, sonst steigt das Verletzungsrisiko.', 'var(--bad)'];
  if (f < -10) return ['Im Aufbau', 'Sie trainieren mehr als gewohnt. Das ist der gewünschte Bereich, um fitter zu werden.', 'var(--warn)'];
  if (f <= 5) return ['Ausgeglichen', 'Belastung und Erholung halten sich die Waage. Weder ermüdet noch besonders frisch.', 'var(--ink)'];
  if (f <= 20) return ['Frisch', 'Gut erholt. Idealer Bereich für Wettkämpfe.', 'var(--ok)'];
  return ['Sehr frisch', 'Sehr erholt, aber die Fitness sinkt, wenn das länger anhält.', 'var(--pri)'];
}
function fitTiles(now, prev) {
  const f = now.ctl - now.atl, fi = formInfo(f), dc = prev ? now.ctl - prev.ctl : null;
  const tile = (v, col, title, sub, wide) => h('div', { class: 'kpi', style: wide ? 'grid-column:1/-1' : null }, h('b', { style: 'color:' + col }, v), h('span', { style: 'color:var(--ink);font-weight:500;display:block' }, title), h('span', null, sub));
  return h('div', null,
    h('div', { class: 'kpis', style: 'grid-template-columns:1fr 1fr' },
      tile((f > 0 ? '+' : '') + num(f) + ' · ' + fi[0], fi[2], 'Form', 'Fitness minus Ermüdung. ' + fi[1], true),
      tile(num(now.ctl), 'var(--ctl)', 'Fitness', 'Ihr Trainingsstand: mittlere Belastung der letzten 6 Wochen.' + (dc != null ? ' ' + (Math.abs(dc) < 0.5 ? 'Stabil' : (dc > 0 ? 'Steigt: +' : 'Sinkt: ') + dc.toFixed(1)) + ' in 7 Tagen.' : '')),
      tile(num(now.atl), 'var(--atl)', 'Ermüdung', 'Belastung der letzten 7 Tage. ' + (now.atl > now.ctl * 1.3 ? 'Deutlich über Ihrem Trainingsstand.' : now.atl > now.ctl + 1 ? 'Etwas über Ihrem Trainingsstand.' : now.atl < now.ctl - 1 ? 'Unter Ihrem Trainingsstand.' : 'Auf Höhe Ihres Trainingsstands.'))),
    h('p', { class: 'muted small', style: 'margin:6px 2px 0' }, 'Skala Form: unter -30 überlastet, -30 bis -10 im Aufbau, -10 bis +5 ausgeglichen, +5 bis +20 frisch (Wettkampf), darüber sehr frisch.'));
}
const formColor = f => f > 5 ? 'var(--ok)' : f < -30 ? 'var(--bad)' : f < -10 ? 'var(--warn)' : null;

/* ---------- Start ---------- */
function chatSection(full) {
  const chatBox = h('section', { class: 'card chat' + (full ? ' full' : '') });
  const mountChat = () => { if (!chatBox.isConnected && T.chat && chatBox.dataset.m) return; chatBox.dataset.m = 1; T.chat ? T.chat.mount(chatBox) : rc(chatBox, h('div', { class: 'empty', style: 'margin:14px' }, 'Chat wird geladen …')); };
  mountChat(); if (!T.chat) addEventListener('ta-chat-ready', mountChat, { once: true });
  return chatBox;
}
views.chat = el => rc(el, chatSection(true));
views.heute = el => {
  const d = T.data, t = today();
  /* Am Handy ist der Chat ein eigener Reiter (views.chat), auf dem grossen Bildschirm steht er auf der Startseite. */
  const chatBox = isMob() ? null : chatSection();
  const race = T.nextRaces(1, ['A'])[0] || T.nextRaces(1)[0];
  const ph = T.curPhase(), wk = T.curWeek(), tp0 = T.taperAt(t);
  const dRace = race ? Math.max(0, daysBetween(t, race.von)) : null;
  const wt = T.weekType(wk), wkNr = ph && t >= ph.von && t <= ph.bis ? { n: Math.floor(daysBetween(T.monday(ph.von), T.monday(t)) / 7) + 1, von: Math.floor(daysBetween(T.monday(ph.von), T.monday(ph.bis)) / 7) + 1 } : null;
  const tile = (lab, pill, ...k) => h('section', { class: 'card tile' }, h('div', { class: 'spread' }, h('span', { class: 'lab' }, lab), pill ? h('span', { class: 'pill' }, pill) : null), k);
  const row = (l, v, sub) => v === '' || v == null ? null : h('div', { class: 'trow' }, h('div', null, l, sub ? h('div', { class: 'small muted' }, sub) : null), h('b', null, v));

  /* Kopf: Tagesfazit in einem Satz */
  const line1 = h('span', null, 'Trainingsportal.'), sub = h('p', { class: 'muted hero-s' }, icu.ok() ? 'Werte werden geladen …' : 'intervals.icu ist noch nicht verbunden.');
  const hero = h('header', { class: 'hero' },
    h('div', { class: 'eyebrow chips' }, h('span', { class: 'chip' }, T.parseD(t).toLocaleDateString('de-CH', { weekday: 'long', day: 'numeric', month: 'long' })), ph ? h('span', { class: 'chip' }, 'Phase ' + ph.name) : null,
      wt ? h('span', { class: 'chip wt wt-' + wt.typ.toLowerCase(), title: wt.auto ? 'Aus den Soll-Stunden im Trainingsplan abgeleitet. Unter Plan fest wählbar.' : 'Im Trainingsplan fest gewählt.' }, (wkNr ? 'Woche ' + wkNr.n + ' von ' + wkNr.von + ' · ' : '') + (/^(Aufbau|Peak|Deload)$/.test(wt.typ) ? wt.typ + 'woche' : wt.typ)) : null,
      tp0 ? h('span', { class: 'chip' }, (tp0.reduziert ? 'Tapering reduziert' : 'Tapering') + ' für ' + tp0.anlass.name) : null),
    h('h1', { class: 'hero-t' }, line1, h('br'), race ? (dRace ? 'Noch ' + dRace + (dRace === 1 ? ' Tag' : ' Tage') + ' bis ' + race.name + '.' : race.name + ' ist heute.') : 'Kein Anlass geplant.'), sub);

  const formBox = tile('Form', null, h('p', { class: 'muted small' }, icu.ok() ? 'Lade …' : 'Braucht die Verbindung zu intervals.icu.'));
  const volBox = tile('Wochenumfang', wk && wk.total != null ? 'Soll ' + wk.total + ' h' : null, h('p', { class: 'muted small' }, wk ? 'Soll: ' + (wk.lauf ?? '-') + ' h Laufen, ' + (wk.total ?? '-') + ' h total. ' + (wk.bemerkung || '') : 'Kein Wochenziel erfasst.'));
  const lastBox = tile('Letzte Einheit', null, h('p', { class: 'muted small' }, icu.ok() ? 'Lade …' : 'Braucht die Verbindung zu intervals.icu.'));
  const raceBox1 = tile('Nächster Anlass', race ? 'Stufe ' + race.prio : null, race ? [h('div', { class: 'big' }, dRace, h('small', null, dRace === 1 ? ' Tag' : ' Tage')), h('div', { style: 'font-weight:600' }, race.name), h('div', { class: 'small muted' }, fmtD(race.von) + (race.bis && race.bis !== race.von ? ' bis ' + fmtD(race.bis) : '')), h('p', { class: 'small muted', style: 'margin-top:8px' }, T.prioInfo(race.prio).text)] : h('p', { class: 'muted small' }, 'Kein Anlass erfasst.'));
  const loadBox = tile('Belastung', '6 Wochen', h('p', { class: 'muted small' }, icu.ok() ? 'Lade …' : 'Braucht die Verbindung zu intervals.icu.'));

  const dayBox = h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Nächste Einheiten'));
  const tasks = d.aufgaben.filter(a => !a.erledigt).sort((a, b) => (a.faellig || '9') < (b.faellig || '9') ? -1 : 1).slice(0, 5);
  const taskBox = h('div', { class: 'card' }, h('div', { class: 'spread' }, h('h2', { style: 'margin:0' }, 'Offene Aufgaben'), h('a', { href: '#aufgaben', class: 'small' }, 'Alle')),
    tasks.length ? h('ul', { class: 'list' }, tasks.map(a => h('li', null, h('div', { style: 'flex:1' }, a.text, a.faellig ? h('div', { class: 'small', style: a.faellig < t ? 'color:var(--bad)' : 'color:var(--muted)' }, 'fällig ' + fmtD(a.faellig)) : null)))) : h('p', { class: 'muted small' }, 'Keine offenen Aufgaben.'));
  const races = T.nextRaces(4);
  const raceBox = h('div', { class: 'card' }, h('div', { class: 'spread' }, h('h2', { style: 'margin:0' }, 'Anlässe'), h('a', { href: '#anlaesse', class: 'small' }, 'Alle')),
    h('ul', { class: 'list' }, races.map(a => h('li', null, h('span', { class: 'date' }, fmtDs(a.von)), h('div', { style: 'flex:1' }, a.name, ' ', h('span', { class: 'tag prio' + a.prio }, a.prio), h('div', { class: 'small muted' }, T.prioInfo(a.prio).text)), h('span', { class: 'small muted' }, daysBetween(t, a.von) > 0 ? daysBetween(t, a.von) + ' T' : 'jetzt')))));
  rc(el, hero, h('div', { class: 'tiles' }, formBox, T.garmin ? T.garmin.tile() : null, volBox, lastBox, raceBox1, loadBox),
    h('div', { class: chatBox ? 'home' : null, style: 'margin-top:14px' }, chatBox, h('div', { style: 'display:grid;gap:14px' }, dayBox, raceBox, taskBox)));

  if (!icu.ok()) { dayBox.append(T.noIcu()); return; }
  const mo = monday(t), body = (box, ...k) => { while (box.children.length > 1) box.lastChild.remove(); box.append(...k.flat(Infinity).filter(Boolean)); };

  icu.get('wellness', addDays(t, -42), t).then(w => {
    const W = w.filter(x => x.ctl != null).sort((a, b) => a.id < b.id ? -1 : 1), now = W[W.length - 1];
    if (!now) { sub.textContent = 'Noch keine Fitnesswerte in intervals.icu.'; body(formBox, h('p', { class: 'muted small' }, 'Noch keine Werte.')); body(loadBox, h('p', { class: 'muted small' }, 'Noch keine Werte.')); return; }
    const prev = W.find(x => x.id >= addDays(now.id, -7) && x.id < now.id), f = now.ctl - now.atl, fi = formInfo(f), dc = prev ? now.ctl - prev.ctl : null;
    line1.textContent = { 'Überlastet': 'Die Ermüdung ist sehr hoch.', 'Im Aufbau': 'Sie sind im Aufbau.', 'Ausgeglichen': 'Belastung und Erholung sind im Gleichgewicht.', 'Frisch': 'Sie sind frisch.', 'Sehr frisch': 'Sie sind sehr frisch.' }[fi[0]];
    const sleep = now.sleepSecs ? Math.floor(now.sleepSecs / 3600) + ' h ' + String(Math.round(now.sleepSecs % 3600 / 60)).padStart(2, '0') : '';
    sub.textContent = ['Form ' + (f > 0 ? '+' : '') + num(f) + ', ' + fi[0].toLowerCase(), 'Fitness ' + num(now.ctl), 'Ermüdung ' + num(now.atl), now.restingHR ? 'Ruhepuls ' + now.restingHR : '', now.hrv ? 'HRV ' + num(now.hrv) + ' ms' : '', sleep ? 'Schlaf ' + sleep : ''].filter(Boolean).join(' · ');
    /* Ring: Lage der Form auf der Skala von -40 (überlastet) bis +30 (sehr frisch) */
    const R = 62, C = 2 * Math.PI * R, frac = Math.min(1, Math.max(.03, (f + 40) / 70));
    const ring = s('svg', { class: 'ring', viewBox: '0 0 160 160', role: 'img', 'aria-label': 'Form ' + num(f) + ', ' + fi[0] },
      s('circle', { cx: 80, cy: 80, r: R, fill: 'none', stroke: 'var(--line)', 'stroke-width': 11 }),
      s('circle', { cx: 80, cy: 80, r: R, fill: 'none', stroke: fi[2] === 'var(--ink)' ? 'var(--pri)' : fi[2], 'stroke-width': 11, 'stroke-linecap': 'round', 'stroke-dasharray': (frac * C).toFixed(1) + ' ' + C.toFixed(1), transform: 'rotate(-90 80 80)' }),
      s('text', { x: 80, y: 88, 'text-anchor': 'middle', class: 'ring-v' }, (f > 0 ? '+' : '') + num(f)), s('text', { x: 80, y: 110, 'text-anchor': 'middle', class: 'ring-l' }, fi[0].toUpperCase()));
    formBox.querySelector('.spread').append(h('span', { class: 'pill' }, fi[0]));
    body(formBox, ring, h('p', { class: 'small muted', style: 'text-align:center;margin:2px 0 10px' }, 'Fitness minus Ermüdung. ' + fi[1]),
      row('Fitness', num(now.ctl), 'Trainingsstand, Mittel der letzten 6 Wochen.' + (dc != null ? ' ' + (Math.abs(dc) < 0.5 ? 'Stabil' : (dc > 0 ? 'Steigt: +' : 'Sinkt: ') + dc.toFixed(1)) + ' in 7 Tagen.' : '')),
      row('Ermüdung', num(now.atl), 'Belastung der letzten 7 Tage. ' + (now.atl > now.ctl * 1.3 ? 'Deutlich über Ihrem Trainingsstand.' : now.atl > now.ctl + 1 ? 'Etwas über Ihrem Trainingsstand.' : now.atl < now.ctl - 1 ? 'Unter Ihrem Trainingsstand.' : 'Auf Höhe Ihres Trainingsstands.')),
      row('Ruhepuls', now.restingHR || ''), row('HRV', now.hrv ? num(now.hrv) + ' ms' : ''), row('Schlaf', sleep),
      h('p', { class: 'muted small', style: 'margin:10px 0 0' }, 'Skala Form: unter -30 überlastet, -30 bis -10 im Aufbau, -10 bis +5 ausgeglichen, +5 bis +20 frisch (Wettkampf), darüber sehr frisch.'));
    const from = W[0].id;
    body(loadBox, lineChart(W.map(q => daysBetween(from, q.id)), [{ y: W.map(q => q.ctl), color: 'var(--ctl)', label: 'Fitness', w: 2.4, fill: true }, { y: W.map(q => q.atl), color: 'var(--atl)', label: 'Ermüdung', w: 1.4 }], { h: 130, xfmt: v => fmtDs(addDays(from, v)), label: 'Fitness und Ermüdung der letzten 6 Wochen' }),
      h('div', { class: 'row small', style: 'gap:14px;margin-top:4px' }, h('span', null, h('b', { style: 'color:var(--ctl)' }, '● '), 'Fitness ' + num(now.ctl)), h('span', null, h('b', { style: 'color:var(--atl)' }, '● '), 'Ermüdung ' + num(now.atl)), now.rampRate != null ? h('span', { class: 'muted' }, 'Steigerung ' + (now.rampRate > 0 ? '+' : '') + num(now.rampRate, 1) + ' pro Woche') : null),
      h('a', { href: '#fitness', class: 'small' }, 'Zur Fitness-Ansicht'));
  }).catch(() => { sub.textContent = 'Die Fitnesswerte konnten nicht geladen werden.'; });

  Promise.all([icu.get('activities', addDays(t, -14), t), icu.get('events', t, addDays(t, 6))]).then(([all, ev]) => {
    const ac = all.filter(a => dOf(a) >= mo), run = ac.filter(a => isRun(a.type)).reduce((x, a) => x + (a.moving_time || 0), 0), tot = ac.reduce((x, a) => x + (a.moving_time || 0), 0);
    const bar = (ist, soll, l) => h('div', { class: 'hbar' }, h('span', null, l), h('div', { class: 'bar' }, h('i', { style: 'width:' + (soll ? Math.min(100, ist / 3600 / soll * 100) : 0) + '%' })), h('span', null, hrs(ist) + (soll ? ' / ' + soll + ' h' : ' h')));
    const days = [0, 1, 2, 3, 4, 5, 6].map(i => { const dd = addDays(mo, i); return { dd, sec: ac.filter(a => dOf(a) === dd).reduce((x, a) => x + (a.moving_time || 0), 0) }; }), mx = Math.max(1, ...days.map(q => q.sec));
    body(volBox, h('div', { class: 'big' }, hrs(tot), h('small', null, ' h')), h('div', { class: 'small muted' }, 'Woche ab ' + fmtDs(mo) + ', ' + ac.length + (ac.length === 1 ? ' Einheit' : ' Einheiten')),
      h('div', { class: 'daybars', role: 'img', 'aria-label': 'Trainingszeit pro Tag: ' + days.map((q, i) => 'MDMDFSS'[i] + ' ' + (dur(q.sec) || '0')).join(', ') }, days.map((q, i) => h('div', { class: q.dd === t ? 'on' : null, title: fmtDs(q.dd) + ': ' + (dur(q.sec) || 'kein Training') }, h('i', { style: 'height:' + (q.sec ? Math.max(6, q.sec / mx * 100) : 0) + '%' }), h('span', null, 'MDMDFSS'[i])))),
      bar(run, wk?.lauf, 'Laufen'), bar(tot, wk?.total, 'Total'), wk?.bemerkung ? h('p', { class: 'small muted', style: 'margin:6px 0 0' }, wk.bemerkung) : null);
    const last = all.filter(a => a.type).sort((a, b) => a.start_date_local < b.start_date_local ? 1 : -1)[0];
    if (!last) body(lastBox, h('p', { class: 'muted small' }, 'In den letzten 14 Tagen wurde nichts aufgezeichnet.'));
    else {
      const th = h('div', { class: 'route' });
      lastBox.querySelector('.spread').append(h('span', { class: 'pill' }, dOf(last) === t ? 'Heute' : fmtDs(dOf(last))));
      body(lastBox, h('a', { href: '#akt-' + last.id, class: 'routelink', 'aria-label': 'Einheit öffnen: ' + (last.name || sportName(last.type)) }, th), h('div', { style: 'font-weight:600;margin-top:8px' }, last.name || sportName(last.type)),
        h('div', { class: 'small muted' }, [sportName(last.type), km(last.distance), dur(last.moving_time), speedOrPace(last), last.average_heartrate ? Math.round(last.average_heartrate) + ' Puls' : '', last.total_elevation_gain ? '+' + Math.round(last.total_elevation_gain) + ' m' : '', last.icu_training_load ? 'Load ' + last.icu_training_load : ''].filter(Boolean).join(' · ')));
      lazyThumb(last, th);
      const vd = h('p', { class: 'small verdict', style: 'margin:8px 0 0' }); lastBox.append(vd);
      const showV = () => { const q = assessOf(last.id); if (q) rc(vd, h('b', null, 'Fazit: '), verdict(q.text), ' ', h('a', { href: '#akt-' + last.id }, 'Auswertung')); };
      showV(); const runAuto = () => autoAssess(all).then(n => { if (n && vd.isConnected) showV(); });
      if (T.chat) runAuto(); else addEventListener('ta-chat-ready', runAuto, { once: true });
    }
    const pr0 = pairUp(all, ev);
    const list = ev.filter(e => !pr0.byEv.has(e.id)).sort((a, b) => a.start_date_local < b.start_date_local ? -1 : 1).slice(0, 7);
    dayBox.append(list.length ? h('ul', { class: 'list' }, list.map(e => h('li', null, h('span', { class: 'date' }, dOf(e) === t ? 'Heute' : fmtDs(dOf(e))),
      h('div', { style: 'flex:1' }, h('a', { href: '#plan-' + e.id }, h('b', null, e.name || sportName(e.type))), h('div', { class: 'small muted' }, [e.category === 'NOTE' ? 'Notiz' : sportName(e.type), dur(e.moving_time), e.icu_training_load ? 'Load ' + e.icu_training_load : ''].filter(Boolean).join(' · ')))))) : h('p', { class: 'muted small' }, 'In den nächsten 7 Tagen ist nichts geplant. Fragen Sie Claude im Chat nach einem Wochenvorschlag.'));
  }).catch(e => dayBox.append(h('p', { class: 'muted small' }, 'intervals.icu: ' + e.message)));
};

/* ---------- Import vorbereiteter Einheiten (JSON) nach intervals.icu ---------- */
async function importWorkouts(file) {
  if (!icu.ok()) { toast('Zuerst intervals.icu in den Einstellungen verbinden.'); location.hash = 'einstellungen'; return; }
  let j;
  try {
    let blob = file;
    if (!blob && T.store.ready()) blob = await T.store.getFile('import', 'einheiten.json');
    if (!blob) return null;
    j = JSON.parse(await blob.text());
  } catch (e) { toast('Importdatei nicht lesbar: ' + e.message, 6000); return; }
  const SP = ['Run', 'WeightTraining', 'Ride', 'Hike', 'NordicSki', 'Note'];
  const list = (j.einheiten || []).filter(w => /^\d{4}-\d{2}-\d{2}$/.test(w.datum || '') && w.name && SP.includes(w.sport)).sort((a, b) => a.datum < b.datum ? -1 : 1);
  if (j.typ !== 'trainingsportal-einheiten' || !list.length) { toast('Die Datei enthält keine Einheiten für das Trainingsportal.', 6000); return; }
  let have;
  try { have = await icu.get('events', list[0].datum, list[list.length - 1].datum, true); } catch (e) { toast(e.message, 6000); return; }
  const key = (d, n) => d + '|' + String(n).trim().toLowerCase(), seen = new Set(have.map(e => key(dOf(e), e.name)));
  const todo = list.filter(w => !seen.has(key(w.datum, w.name)));
  if (!todo.length) { toast('Alle ' + list.length + ' Einheiten stehen bereits in intervals.icu.', 5000); return 0; }
  if (!await ask('Einheiten übertragen?', todo.length + ' geplante Einheiten vom ' + fmtDs(todo[0].datum) + ' bis ' + fmtDs(todo[todo.length - 1].datum) + ' werden in intervals.icu eingetragen' + (list.length > todo.length ? ' (' + (list.length - todo.length) + ' sind schon vorhanden und werden übersprungen)' : '') + '.', 'Übertragen', 'Abbrechen')) return;
  let ok = 0, err = '';
  for (const w of todo) {
    const b = { start_date_local: w.datum + 'T00:00:00', name: w.name, description: w.beschreibung || '' };
    if (w.sport === 'Note') b.category = 'NOTE'; else { b.category = 'WORKOUT'; b.type = w.sport; if (w.minuten) b.moving_time = w.minuten * 60; if (w.load) b.icu_training_load = Math.round(w.load); }
    try { await icu.req('/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); ok++; toast('Übertrage … ' + ok + ' von ' + todo.length, 4000); } catch (e) { err = e.message; break; }
  }
  icu.clear(); toast(err ? ok + ' übertragen, dann Fehler: ' + err : ok + ' Einheiten in intervals.icu eingetragen', 7000); T.render(); return ok;
}

/* ---------- Aufträge von Claude ----------
   Claude kann von aussen nicht selbst nach intervals.icu schreiben (der Schlüssel liegt nur im Browser der Person).
   Stattdessen legt Claude Auftragsdateien in den Unterordner «auftraege» des Speicherordners. Das Portal führt sie aus,
   sobald es geöffnet und mit Speicher und intervals.icu verbunden ist. Erlaubt sind nur geplante Einheiten und Notizen
   ab heute (anlegen, ändern, löschen). Jeder Auftrag wird über seine Kennung genau einmal ausgeführt. */
let ordersBusy = false;
async function processOrders() {
  if (ordersBusy || !LS.get('orders', true) || !T.store.ready() || !icu.ok()) return;
  ordersBusy = true;
  try {
    const names = (await T.store.listFiles('auftraege')).filter(n => /\.json$/i.test(n)).sort().slice(0, 20);
    const t = today(), okD = x => /^\d{4}-\d{2}-\d{2}$/.test(x || ''), norm = x => String(x || '').trim().toLowerCase();
    for (const fn of names) {
      let j; try { const b = await T.store.getFile('auftraege', fn); if (!b) continue; j = JSON.parse(await b.text()); } catch { continue; }
      if (!j || j.typ !== 'trainingsportal-auftrag' || !j.id || !Array.isArray(j.aktionen)) continue;
      const done = T.data.auftraege || (T.data.auftraege = []);
      if (done.some(q => q.id === String(j.id))) { T.store.delFile('auftraege', fn).catch(() => {}); continue; }
      const acts = j.aktionen.slice(0, 40).filter(a => okD(a.datum) && (a.name || (a.art === 'loeschen' && a.sport))), log = [];
      const dates = acts.flatMap(a => [a.datum, a.neu && okD(a.neu.datum) ? a.neu.datum : null]).filter(Boolean).sort();
      let have = []; if (dates.length) have = await icu.get('events', dates[0], dates[dates.length - 1], true);
      const find = (d, n, sp) => have.filter(e => dOf(e) === d && !isRaceEv(e) && (n ? norm(e.name) === norm(n) : e.category === 'WORKOUT' && e.type === sp));
      const body = w => { const b = {}; if (okD(w.datum)) b.start_date_local = w.datum + 'T00:00:00'; if (w.name) b.name = String(w.name).slice(0, 200); if (w.beschreibung != null) b.description = String(w.beschreibung).slice(0, 6000);
        if (w.sport === 'Note') b.category = 'NOTE'; else if (w.sport) { if (!SPORT[w.sport]) throw new Error('Sportart unbekannt: ' + w.sport); b.category = 'WORKOUT'; b.type = w.sport; }
        if (w.minuten != null && w.sport !== 'Note') b.moving_time = Math.round(Number(w.minuten) * 60) || 0; if (w.load != null && w.sport !== 'Note') b.icu_training_load = Math.round(Number(w.load)) || 0; return b; };
      const J = { 'Content-Type': 'application/json' };
      for (const a of acts) {
        const lab = fmtDs(a.datum) + ' «' + (a.name || 'alle Einheiten ' + sportName(a.sport)) + '»';
        try {
          if (a.datum < t) { log.push(lab + ': übersprungen, liegt in der Vergangenheit'); continue; }
          if (a.art === 'anlegen') {
            if (find(a.datum, a.name).length) { log.push(lab + ': schon vorhanden'); continue; }
            if (!a.sport) throw new Error('Sportart fehlt');
            const r = await icu.req('/events', { method: 'POST', headers: J, body: JSON.stringify(body(a)) }); have.push({ id: r?.id, start_date_local: a.datum + 'T00:00:00', name: a.name, category: a.sport === 'Note' ? 'NOTE' : 'WORKOUT' }); log.push(lab + ': angelegt');
          } else if (a.art === 'loeschen') {
            const m = find(a.datum, a.name, a.sport).filter(e => !e.paired_activity_id); if (!m.length) { log.push(lab + ': nicht gefunden, nichts gelöscht'); continue; }
            for (const e of m) { await icu.req('/events/' + encodeURIComponent(e.id), { method: 'DELETE' }); have = have.filter(x => x !== e); } log.push(lab + ': gelöscht');
          } else if (a.art === 'aendern') {
            const m = find(a.datum, a.name)[0]; if (!m || !a.neu) { log.push(lab + ': nicht gefunden, nichts geändert'); continue; }
            if (a.neu.datum && (!okD(a.neu.datum) || a.neu.datum < t)) throw new Error('neues Datum ungültig');
            await icu.req('/events/' + encodeURIComponent(m.id), { method: 'PUT', headers: J, body: JSON.stringify(body({ ...a.neu, sport: a.neu.sport })) }); if (a.neu.name) m.name = a.neu.name; if (a.neu.datum) m.start_date_local = a.neu.datum + 'T00:00:00'; log.push(lab + ': geändert');
          } else log.push(lab + ': unbekannte Aktion');
        } catch (e) { log.push(lab + ': Fehler, ' + e.message); }
      }
      done.push({ id: String(j.id), titel: String(j.titel || '').slice(0, 120), am: new Date().toISOString(), ergebnis: log }); while (done.length > 40) done.shift();
      icu.clear(); T.changed(); T.store.delFile('auftraege', fn).catch(() => {});
      toast('Auftrag von Claude ausgeführt' + (j.titel ? ' («' + j.titel + '»)' : '') + ': ' + log.length + (log.length === 1 ? ' Schritt' : ' Schritte') + '. Details unter Einstellungen.', 9000);
      if (/^#?(heute|kalender)?$/.test(location.hash.replace('#', ''))) T.render();
    }
  } catch (e) { console.warn('Aufträge', e); }
  ordersBusy = false;
}
addEventListener('ta-store-ready', () => setTimeout(processOrders, 2500));
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(processOrders, 3000); });
setInterval(() => { if (document.visibilityState === 'visible') processOrders(); }, 60000);
setTimeout(processOrders, 4000);
T.processOrders = processOrders;
{ const base = views.einstellungen;
  views.einstellungen = (el, ...r) => { base(el, ...r);
    const list = (T.data.auftraege || []).slice(-5).reverse(), on = h('input', { type: 'checkbox', style: 'width:auto;min-height:0' }); on.checked = LS.get('orders', true);
    on.addEventListener('change', () => { LS.set('orders', on.checked); toast(on.checked ? 'Aufträge werden automatisch ausgeführt' : 'Aufträge werden nicht mehr ausgeführt'); if (on.checked) processOrders(); });
    const sr = h('select', { style: 'width:auto', 'aria-label': 'Spielraum der Steuerung' }, [[10, 'eng (± 10 %)'], [20, 'normal (± 20 %)'], [30, 'weit (± 30 %)']].map(q => h('option', { value: q[0], selected: spielraum() === q[0] ? '' : null }, q[1])));
    sr.addEventListener('change', () => { (T.data.steuerung || (T.data.steuerung = {})).spielraum = Number(sr.value); T.changed(); toast('Spielraum gespeichert'); });
    el.append(h('section', { class: 'card', style: 'margin-top:12px' }, h('h2', { style: 'margin-top:0' }, 'Steuerung mit Spielraum'),
      h('p', { class: 'muted small' }, 'Geplante Dauer und Load sind Richtwerte. Innerhalb des Spielraums gilt eine Einheit als «im Rahmen». Beurteilt wird, ob das Ziel der Einheit erreicht wurde. Tage tauschen oder eine gleichwertige Form wählen (z. B. Skitour statt Dauerlauf) ist erlaubt, solange der Reiz stimmt.'),
      h('label', { style: 'display:flex;gap:8px;align-items:center;color:var(--ink);font-size:14px' }, 'Spielraum für Dauer und Distanz', sr)));
    el.append(h('section', { class: 'card', style: 'margin-top:12px' }, h('h2', { style: 'margin-top:0' }, 'Aufträge von Claude'),
      h('p', { class: 'muted small' }, 'Claude legt Planänderungen als Auftrag in den Unterordner «auftraege» des Speicherordners. Das Portal überträgt sie nach intervals.icu, sobald es geöffnet und verbunden ist. Betroffen sind nur geplante Einheiten und Notizen ab heute, nie absolvierte Einheiten.'),
      h('label', { style: 'display:flex;gap:8px;align-items:center;color:var(--ink);font-size:14px' }, on, 'Aufträge automatisch ausführen'),
      (() => { const c2 = h('input', { type: 'checkbox', style: 'width:auto;min-height:0' }); c2.checked = LS.get('autoAssess', true); c2.addEventListener('change', () => { LS.set('autoAssess', c2.checked); toast(c2.checked ? 'Neue Einheiten werden automatisch beurteilt' : 'Keine automatische Kurzauswertung mehr'); }); return h('label', { style: 'display:flex;gap:8px;align-items:center;color:var(--ink);font-size:14px;margin-top:6px' }, c2, 'Neue Einheiten automatisch von Claude beurteilen (Kurzauswertung, nutzt Ihren Claude API-Schlüssel)'); })(),
      list.length ? h('ul', { class: 'list', style: 'margin-top:8px' }, list.map(q => h('li', null, h('div', { style: 'flex:1' }, h('b', null, q.titel || q.id), h('div', { class: 'small muted' }, new Date(q.am).toLocaleString('de-CH', { dateStyle: 'short', timeStyle: 'short' })), h('ul', { class: 'small', style: 'margin:4px 0 0;padding-left:18px' }, q.ergebnis.map(x => h('li', { style: 'display:list-item;border:0;padding:0' }, x))))))) : h('p', { class: 'muted small', style: 'margin-top:8px' }, 'Noch kein Auftrag ausgeführt.')));
  }; }

/* ---------- Kalender ---------- */
const isMob = () => matchMedia('(max-width:900px)').matches;
const calHome = () => addDays(monday(today()), isMob() ? 0 : -7);
let calStart = calHome(), toToday = isMob();
const WEEKS = 6;
/* Planungshorizont: nächste 7 Tage fixiert, bis 14 Tage spezifisch, bis 28 Tage Grobplanung */
function horizon(ws, t) { const we = addDays(ws, 6); if (we < t) return null; const d = daysBetween(t, ws); return d <= 0 ? ['fixiert', 'fix'] : d <= 7 ? [d <= 6 ? 'fixiert / spezifisch' : 'spezifisch', 'spez'] : d <= 13 ? ['spezifisch', 'spez'] : d <= 27 ? ['Grobplanung', 'grob'] : ['noch offen', 'offen']; }
views.kalender = el => {
  const d = T.data, t = today(), end = addDays(calStart, WEEKS * 7 - 1);
  const grid = h('div', { class: 'cal' });
  const go = n => { if (n == null) { calStart = calHome(); toToday = true; } else calStart = addDays(calStart, n * 7); T.render(); };
  const head = h('div', { class: 'spread', style: 'margin-bottom:10px' }, h('h1', { style: 'margin:0' }, 'Kalender'),
    h('div', { class: 'row' }, h('button', { class: 'ghost mini', onclick: () => go(-WEEKS + 1), 'aria-label': 'Früher' }, '‹ Früher'), h('button', { class: 'ghost mini', onclick: () => go(null) }, 'Heute'), h('button', { class: 'ghost mini', onclick: () => go(WEEKS - 1), 'aria-label': 'Später' }, 'Später ›'),
      (() => { const f = h('input', { type: 'file', accept: '.json,application/json', id: 'cal_imp' }); f.addEventListener('change', () => { if (f.files[0]) importWorkouts(f.files[0]); f.value = ''; });
        return h('button', { class: 'ghost mini', title: 'Vorbereitete Einheiten (Datei import/einheiten.json im Speicherordner oder eigene Datei) nach intervals.icu übertragen', onclick: async () => { const r = await importWorkouts(); if (r === null) f.click(); } }, 'Importieren', h('span', { style: 'position:absolute;left:-9999px' }, f)); })(),
      h('button', { class: 'mini', onclick: () => T.planWorkout(t) }, 'Einheit planen')));
  const draw = (ac = [], ev = [], wl = [], final = !icu.ok()) => {
    const pr = pairUp(ac, ev);
    const cells = [h('div', { class: 'hd' }, 'Woche'), ...['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(x => h('div', { class: 'hd' }, x))];
    for (let w = 0; w < WEEKS; w++) {
      const ws = addDays(calStart, w * 7), we = addDays(ws, 6);
      const wa = ac.filter(a => dOf(a) >= ws && dOf(a) <= we), wp = ev.filter(e => dOf(e) >= ws && dOf(e) <= we && !pr.byEv.has(e.id) && e.category === 'WORKOUT');
      const tot = wa.reduce((x, a) => x + (a.moving_time || 0), 0), run = wa.filter(a => isRun(a.type)), runKm = run.reduce((x, a) => x + (a.distance || 0), 0), load = wa.reduce((x, a) => x + (a.icu_training_load || 0), 0);
      const planT = wp.filter(e => dOf(e) >= t).reduce((x, e) => x + (e.moving_time || 0), 0);
      const soll = d.wochen.find(x => x.ab === ws), wlE = [...wl].reverse().find(x => x.id <= we && x.id >= ws && x.ctl != null);
      const kw = (() => { const dt = T.parseD(ws); dt.setDate(dt.getDate() + 3); const j = new Date(dt.getFullYear(), 0, 4); return 1 + Math.round(((dt - j) / 864e5 - 3 + (j.getDay() + 6) % 7) / 7); })();
      const hz = horizon(ws, t);
      cells.push(h('div', { class: 'sum' }, h('b', null, 'KW ' + kw), hz ? h('span', { class: 'hz ' + hz[1] }, hz[0]) : null, h('div', { class: 'muted' }, fmtDs(ws).slice(3) + ' bis ' + fmtDs(we).slice(3)),
        tot ? h('div', null, dur(tot), runKm ? ' · ' + (runKm / 1000).toFixed(0) + ' km Lauf' : '') : null,
        load ? h('div', null, 'Load ' + Math.round(load)) : null,
        planT ? h('div', { class: 'muted' }, 'geplant ' + dur(planT)) : null,
        soll && (soll.total || soll.lauf) ? h('div', { class: 'muted' }, 'Soll ' + (soll.total ?? '-') + ' h, Lauf ' + (soll.lauf ?? '-') + ' h') : null,
        soll?.phase ? h('div', { class: 'muted' }, 'Phase ' + soll.phase + (T.weekType(soll) ? ' · ' + T.weekType(soll).typ : '')) : null,
        wlE ? h('div', { style: 'margin-top:3px' }, h('span', { style: 'color:var(--ctl)' }, 'Fit ' + num(wlE.ctl)), ' ', h('span', { style: 'color:' + (formColor(wlE.ctl - wlE.atl) || 'var(--form)') }, 'Form ' + num(wlE.ctl - wlE.atl))) : null));
      for (let i = 0; i < 7; i++) {
        const day = addDays(ws, i), items = [];
        d.anlaesse.filter(a => day >= a.von && day <= (a.bis || a.von)).forEach(a => items.push(h('a', { class: 'ev race prio' + a.prio, href: '#anlaesse' }, h('b', null, a.name), (a.prio === 'Training' ? 'Training' : 'Anlass ' + a.prio) + (a.ort ? ' · ' + a.ort : ''))));
        const tp = T.taperAt(day); if (tp) items.unshift(h('div', { class: 'taper' + (tp.reduziert ? ' red' : ''), title: tp.anlass.name }, (tp.reduziert ? 'Tapering reduziert' : 'Tapering') + ' · noch ' + tp.tageBis + ' T'));
        ac.filter(a => dOf(a) === day).forEach(a => {
          const c = sportColor(a.type);
          const box = h('a', { class: 'ev done', href: '#akt-' + a.id, style: `--c:${c};border-left-color:${c}` }, h('b', null, a.name || sportName(a.type)),
            [dur(a.moving_time), km(a.distance), speedOrPace(a)].filter(Boolean).join(' · '),
            h('div', { class: 'muted' }, [a.average_heartrate ? 'HF ' + Math.round(a.average_heartrate) : '', a.icu_training_load ? 'Load ' + a.icu_training_load : '', a.total_elevation_gain ? Math.round(a.total_elevation_gain) + ' Hm' : ''].filter(Boolean).join(' · ')),
            (pe => pe ? h('div', { class: 'planned', title: 'Geplante Einheit, mit dieser Aufzeichnung erfüllt' }, '✓ Plan: ' + (pe.name || sportName(pe.type)) + (pe.moving_time || pe.icu_training_load ? ' (' + [dur(pe.moving_time), pe.icu_training_load ? 'Load ' + pe.icu_training_load : ''].filter(Boolean).join(', ') + ')' : '')) : null)(pr.byAc.get(a.id)));
          lazyThumb(a, box); items.push(box);
        });
        ev.filter(e => dOf(e) === day && !pr.byEv.has(e.id)).forEach(e => {
          const c = isRaceEv(e) ? 'var(--race)' : e.category === 'NOTE' ? 'var(--note)' : sportColor(e.type);
          const its = T.stepItems(e.description).filter(x => x.t !== 'h');
          items.push(h('a', { class: 'ev plan' + (isRaceEv(e) ? ' race' : ''), href: '#plan-' + e.id, style: 'border-left-color:' + c }, h('b', null, e.name || sportName(e.type)),
            [e.category === 'NOTE' ? 'Notiz' : isRaceEv(e) ? 'Wettkampf' : sportName(e.type), dur(e.moving_time), e.icu_training_load ? 'Load ' + e.icu_training_load : ''].filter(Boolean).join(' · '),
            its.length ? h('ul', { class: 'evsteps muted' }, its.slice(0, 3).map(x => h('li', null, x.x.length > 60 ? x.x.slice(0, 60) + ' …' : x.x)), its.length > 3 ? h('li', { class: 'more' }, '+ ' + (its.length - 3) + ' weitere') : null) : null));
        });
        cells.push(h('div', { class: (day === t ? 'today ' : '') + (day < t ? 'past ' : '') + (items.some(x => !x.classList.contains('taper')) || day === t ? '' : 'empty-day') + (isMob() && day < t && calStart === calHome() ? ' before-today' : '') },
          h('div', { class: 'dnum' }, h('span', null, fmtDs(day)), h('button', { type: 'button', title: 'Einheit planen', 'aria-label': 'Einheit planen am ' + fmtD(day), onclick: () => T.planWorkout(day) }, '+')), items));
      }
    }
    rc(grid, cells);
    if (toToday) requestAnimationFrame(() => { const c = grid.querySelector('.today'); if (c) c.scrollIntoView({ block: isMob() ? 'start' : 'center', behavior: 'instant' }); else scrollTo(0, 0); });
    if (final) toToday = false;
  };
  draw();
  rc(el, head, grid, icu.ok() ? h('p', { class: 'muted small', style: 'margin-top:8px' }, 'Ausgefüllt = absolviert, gestrichelt = geplant. Eine geplante Einheit verschwindet, sobald am selben Tag eine passende Aufzeichnung vorliegt, und erscheint dort als «✓ Plan». Ein Klick öffnet die Einheit mit allen Angaben und Karte. Planung: 4 Wochen voraus grob, bis 2 Wochen voraus spezifisch, die nächsten 7 Tage fixiert.') : T.noIcu());
  if (icu.ok()) Promise.all([icu.get('activities', calStart, end), icu.get('events', calStart, end), icu.get('wellness', calStart, end < t ? end : t).catch(() => [])])
    .then(([a, e, w]) => { if (grid.isConnected) draw(a.filter(x => x.type), e, w, true); }).catch(e => toast(e.message, 5000));
};

/* ---------- Geplante Einheit ---------- */
function stepsList(steps, depth = 0) {
  return h('ul', { style: 'margin:.2em 0;padding-left:1.2em' }, steps.map(st => {
    const tgt = st.hr ? 'Puls ' + [st.hr.start ?? st.hr.value, st.hr.end].filter(v => v != null).join(' bis ') + (st.hr.units === '%lthr' ? ' % Schwelle' : st.hr.units === 'hr_zone' ? ' (Zone)' : '') : st.pace ? 'Tempo ' + [st.pace.start ?? st.pace.value, st.pace.end].filter(v => v != null).join(' bis ') + ' ' + (st.pace.units || '') : st.power ? 'Leistung ' + [st.power.start ?? st.power.value, st.power.end].filter(v => v != null).join(' bis ') + ' ' + (st.power.units || '') : '';
    return h('li', null, [st.reps ? st.reps + 'x' : '', st.text || '', st.duration ? dur(st.duration) : '', st.distance ? km(st.distance) : '', tgt].filter(Boolean).join(' · '), st.steps ? stepsList(st.steps, depth + 1) : null);
  }));
}
views.einheit = (el, id) => {
  if (!icu.ok()) return rc(el, T.noIcu());
  rc(el, h('p', { class: 'muted' }, 'Lade Einheit …'));
  icu.req('/events/' + encodeURIComponent(id)).then(e => {
    const day = dOf(e), race = isRaceEv(e);
    rc(el, h('p', null, h('a', { href: '#kalender' }, '‹ Kalender')),
      h('div', { class: 'spread' }, h('h1', { style: 'margin:0' }, e.name || sportName(e.type)),
        h('div', { class: 'row' }, h('button', { class: 'ghost', onclick: () => T.planWorkout(day, e) }, 'Ändern'),
          h('button', { class: 'danger', onclick: async () => { if (!await ask('Einheit löschen?', '«' + (e.name || '') + '» vom ' + fmtD(day) + ' wird in intervals.icu gelöscht.', 'Löschen', 'Abbrechen')) return; try { await icu.req('/events/' + e.id, { method: 'DELETE' }); icu.clear(); toast('Gelöscht'); location.hash = 'kalender'; } catch (x) { toast(x.message, 5000); } } }, 'Löschen'))),
      h('p', { class: 'muted' }, fmtD(day) + ' · ' + (e.category === 'NOTE' ? 'Notiz' : race ? 'Wettkampf (' + e.category.replace('RACE_', '') + ')' : 'Geplant: ' + sportName(e.type)) + (day < today() ? ' · nicht als absolviert verknüpft' : '')),
      h('div', { class: 'kpis', style: 'margin:12px 0' }, kpi(dur(e.moving_time), 'Dauer'), kpi(km(e.distance), 'Distanz'), kpi(e.icu_training_load || '', 'Load geplant'), kpi(e.icu_intensity ? Math.round(e.icu_intensity) + ' %' : '', 'Intensität'), kpi(e.indoor ? 'Indoor' : '', 'Ort')),
      h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Beschreibung'), e.description ? T.steps(e.description) : h('p', { class: 'muted' }, 'Keine Beschreibung.'),
        e.workout_doc?.steps?.length ? [h('h3', null, 'Ablauf'), stepsList(e.workout_doc.steps)] : null),
      h('p', { class: 'small', style: 'margin-top:12px' }, h('a', { href: 'https://intervals.icu/?w=' + monday(day), target: '_blank', rel: 'noopener' }, 'In intervals.icu öffnen')));
  }).catch(T.catchView(el));
};

/* ---------- Absolvierte Einheit ---------- */
const ZCOL = ['#90a4ae', '#42a5f5', '#66bb6a', '#ffca28', '#ff7043', '#e53935', '#8e24aa'];
function zoneBar(times, title) {
  const tt = (times || []).map(z => typeof z === 'object' && z ? z.secs || 0 : z || 0), sum = tt.reduce((a, b) => a + b, 0); if (!sum) return null;
  return h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, title), tt.map((v, i) => v ? h('div', { class: 'hbar' }, h('span', null, 'Zone ' + (i + 1)), h('div', { class: 'bar' }, h('i', { style: 'width:' + v / sum * 100 + '%;background:' + ZCOL[i % 7] })), h('span', null, fmtT(v) + ' · ' + Math.round(v / sum * 100) + ' %')) : null));
}
views.aktivitaet = (el, id) => {
  if (!icu.ok()) return rc(el, T.noIcu());
  rc(el, h('p', { class: 'muted' }, 'Lade Einheit …'));
  icu.api('/activity/' + encodeURIComponent(id)).then(a => {
    const day = dOf(a), d = T.data;
    const mapBox = h('div', { class: 'map' }), charts = h('div'), ivBox = h('div'), planBox = h('div');
    Promise.all([icu.get('activities', day, day), icu.get('events', day, day)]).then(([ac, ev]) => { const pe = pairUp(ac.filter(x => x.type), ev).byAc.get(a.id) || pairUp([a], ev).byAc.get(a.id); const c = planCard(a, pe); if (c) rc(planBox, c); }).catch(() => {});
    const olRun = d.ollaeufe.find(r => r.icuId === a.id);
    const stub = !a.moving_time && /strava/i.test(a.source || '');
    rc(el, h('p', null, h('a', { href: '#kalender' }, '‹ Kalender')),
      h('div', { class: 'spread' }, h('h1', { style: 'margin:0' }, a.name || sportName(a.type)),
        h('div', { class: 'row' },
          h('button', { class: 'ghost', onclick: () => { let r = olRun; if (!r) { r = { id: uid(), datum: day, anlass: a.name || '', disziplin: 'Sprint', posten: [], icuId: a.id, km: a.distance ? +(a.distance / 1000).toFixed(1) : null }; d.ollaeufe.push(r); T.changed(); } location.hash = 'ol-' + r.id; } }, olRun ? 'OL-Auswertung öffnen' : 'Als OL-Lauf auswerten'),
          h('a', { class: 'btn ghost', style: 'display:inline-flex;align-items:center;text-decoration:none', href: 'https://intervals.icu/activities/' + encodeURIComponent(a.id), target: '_blank', rel: 'noopener' }, 'intervals.icu'))),
      h('p', { class: 'muted' }, fmtD(day) + ((a.start_date_local || '').length > 15 ? ', ' + a.start_date_local.slice(11, 16) + ' Uhr' : '') + ' · ' + sportName(a.type) + (a.device_name ? ' · ' + a.device_name : '')),
      stub ? h('div', { class: 'empty' }, 'Diese Einheit kommt von Strava. Strava gibt die Daten nicht an andere Programme weiter. Verbinden Sie die Uhr (z. B. Garmin, Polar, Suunto, Coros) direkt mit intervals.icu, dann erscheinen Karte und Verlauf.') : null,
      h('div', { class: 'kpis', style: 'margin:12px 0' },
        kpi(dur(a.moving_time), 'Bewegungszeit'), kpi(km(a.distance), 'Distanz'), kpi(speedOrPace(a), isRun(a.type) ? 'Ø Tempo' : 'Ø Geschwindigkeit'),
        kpi(a.average_heartrate ? Math.round(a.average_heartrate) : '', 'Ø Puls'), kpi(a.max_heartrate || '', 'Max. Puls'),
        kpi(a.total_elevation_gain ? Math.round(a.total_elevation_gain) + ' m' : '', 'Aufstieg'), kpi(a.icu_training_load ?? '', 'Load'), kpi(a.icu_intensity ? Math.round(a.icu_intensity) + ' %' : '', 'Intensität'),
        kpi(a.average_cadence ? Math.round(a.average_cadence * (isRun(a.type) && a.average_cadence < 120 ? 2 : 1)) : '', 'Kadenz'), kpi(a.icu_average_watts ? Math.round(a.icu_average_watts) + ' W' : '', 'Ø Leistung'),
        kpi(a.icu_rpe || a.perceived_exertion || '', 'RPE'), kpi(a.feel || '', 'Gefühl (1 bis 5)'), kpi(a.calories || '', 'kcal'), kpi(a.elapsed_time && a.elapsed_time - a.moving_time > 120 ? dur(a.elapsed_time) : '', 'Gesamtzeit')),
      stub ? null : assessCard(a),
      planBox, metricsCard(a), T.garmin ? T.garmin.activityCard(a) : null, T.garmin && T.garmin.detailBox ? T.garmin.detailBox(a) : null,
      a.description ? h('div', { class: 'card', style: 'margin-bottom:12px' }, T.steps(a.description)) : null,
      mapBox, charts,
      h('div', { class: 'grid', style: 'margin-top:12px' }, zoneBar(a.icu_hr_zone_times, 'Zeit in Pulszonen'), zoneBar(a.pace_zone_times, 'Zeit in Tempozonen'), zoneBar(a.icu_zone_times, 'Zeit in Leistungszonen')),
      ivBox);
    mapBox.hidden = true;
    const ivP = icu.api('/activity/' + encodeURIComponent(id) + '/intervals').catch(() => null);
    getStreams(a.id).then(async st => {
      const ivAll = ((await ivP) || {}).icu_intervals || [];
      const ll = latlngOf(st), pts = ll.filter(Boolean), time = streamOf(st, 'time'), dist = streamOf(st, 'distance');
      let marker = null, map = null;
      if (pts.length > 1) { mapBox.hidden = false; map = trackMap(mapBox, pts); marker = L.circleMarker(pts[0], { radius: 6, color: '#fff', weight: 2, fillColor: '#1565c0', fillOpacity: 1 }).addTo(map); }
      const useD = dist && dist[dist.length - 1] > 0, x = useD ? dist : time; if (!x) return;
      const xfmt = (v, i) => (useD ? (v / 1000).toFixed(2) + ' km' : '') + (time ? (useD ? ', ' : '') + fmtT(time[i]) : '');
      const xt = []; if (useD) { const stp = [0.5, 1, 2, 5, 10, 20].find(q => x[x.length - 1] / 1000 / q <= 10) || 50; for (let k = stp; k * 1000 < x[x.length - 1]; k += stp) xt.push([k * 1000, k + ' km']); } else { const stp = [300, 600, 900, 1800, 3600].find(q => x[x.length - 1] / q <= 10) || 7200; for (let k = stp; k < x[x.length - 1]; k += stp) xt.push([k, fmtT(k)]); }
      const onHover = i => { if (marker && ll[i]) marker.setLatLng([ll[i][0], ll[i][1]]); };
      const hr = streamOf(st, 'heartrate'), alt = streamOf(st, 'altitude'), vel = streamOf(st, 'velocity_smooth');
      /* Abschnitte und Intervalle als Bereiche in den Grafiken (Belastung farbig, Pause neutral) */
      const idxAt = sec => { if (!time) return 0; let lo = 0, hi = time.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (time[m] < sec) lo = m; else hi = m; } return hi; };
      let wn = 0;
      const bands = ivAll.length < 2 || ivAll.length > 80 ? [] : ivAll.map((q, k) => {
        const i0 = Math.min(x.length - 1, q.start_index ?? idxAt(q.start_time || 0)), i1 = Math.min(x.length - 1, q.end_index ?? idxAt(q.end_time ?? ((q.start_time || 0) + (q.elapsed_time || 0))));
        const work = q.type === 'WORK', art = work ? 'Belastung' : q.type === 'RECOVERY' ? 'Pause' : 'Abschnitt'; if (work) wn++;
        return { a: x[i0], b: x[i1], work, short: work ? String(wn) : '', tip: (work ? 'Intervall ' + wn : art + ' ' + (k + 1)) + (q.label ? ' «' + q.label + '»' : '') + ': ' + [fmtT(q.moving_time || q.elapsed_time), km(q.distance), q.average_speed ? pace(q.average_speed) : '', q.average_heartrate ? 'Ø Puls ' + Math.round(q.average_heartrate) : ''].filter(Boolean).join(', ') };
      }).filter(q => q.b > q.a);
      if (bands.length && !bands.some(q => q.work)) bands.forEach((q, k) => { q.short = String(k + 1); });
      const bandNote = bands.length ? (bands.some(q => q.work) ? 'Farbige Bereiche sind Belastungsintervalle (Nummer wie in der Tabelle unten), dazwischen Pausen. ' : 'Die Bereiche sind die Abschnitte der Einheit (Nummer wie in der Tabelle unten). ') : '';
      const card = (title, node) => h('div', { class: 'card', style: 'margin-top:12px' }, h('h2', { style: 'margin-top:0' }, title), node);
      /* Reihen: Puls, Tempo oder Geschwindigkeit, Höhe */
      const S = [];
      if (hr) S.push({ t: 'Puls', y: hr, color: '#ff6b6b', label: 'Puls', aria: 'Pulsverlauf' });
      let pcRaw = null;
      if (vel && (isRun(a.type) || /hike|walk|snow/i.test(a.type))) {
        pcRaw = vel.map(v => v && v > 0.8 ? Math.min(900, 1000 / v) : null); const ok = pcRaw.filter(Boolean).sort((p, q) => p - q);
        S.push({ t: 'Tempo', y: pcRaw.map(v => v == null ? null : -v), color: '#6cb4ff', label: 'Tempo', fmt: v => fmtT(-v), min: -(ok[Math.floor(ok.length * .97)] || 600), max: -(ok[Math.floor(ok.length * .01)] || 180), aria: 'Tempoverlauf in Minuten pro Kilometer' });
      } else if (vel) S.push({ t: 'Geschwindigkeit', y: vel.map(v => v == null ? null : v * 3.6), color: '#6cb4ff', label: 'km/h', fmt: v => v.toFixed(1) });
      if (alt) S.push({ t: 'Höhe', y: alt, color: '#c9a48d', label: 'Höhe m', fill: true, h: 110 });
      if (!S.length) return;
      const tick = v => useD ? (v / 1000).toFixed(2) + ' km' : fmtT(v);
      const info = h('span', { class: 'small muted', style: 'flex:1 1 240px' }), reset = h('button', { class: 'ghost mini', disabled: true, onclick: () => sync.set(null) }, 'Ganze Einheit');
      /* Kennwerte des markierten Teilbereichs */
      const onRange = r => {
        reset.disabled = !r;
        if (!r) { info.textContent = 'Teilbereich mit der Maus oder dem Finger im Diagramm markieren: Alle Diagramme und die Karte zeigen dann diesen Ausschnitt. Doppelklick zeigt wieder alles.'; if (map) map.fitBounds(L.latLngBounds(pts.map(p => [p[0], p[1]])), { padding: [20, 20] }); return; }
        let i0 = 0, i1 = x.length - 1; while (i0 < i1 && x[i0] < r[0]) i0++; while (i1 > i0 && x[i1] > r[1]) i1--;
        const avg = arr => { if (!arr) return null; let n = 0, sum = 0; for (let i = i0; i <= i1; i++) if (arr[i] != null && isFinite(arr[i])) { sum += arr[i]; n++; } return n ? sum / n : null; };
        const secs = time ? time[i1] - time[i0] : null, m = dist ? dist[i1] - dist[i0] : null, hrA = avg(hr); let up = 0; if (alt) { let last = null; for (let i = i0; i <= i1; i++) { const v = alt[i]; if (v == null) continue; if (last != null && v - last > 0) up += v - last; last = v; } }
        info.textContent = 'Ausschnitt: ' + [useD ? (x[i0] / 1000).toFixed(2) + ' bis ' + (x[i1] / 1000).toFixed(2) + ' km' : fmtT(x[i0]) + ' bis ' + fmtT(x[i1]), secs ? 'Dauer ' + fmtT(secs) : '', m ? km(m) : '', secs && m > 20 ? (pcRaw ? 'Ø ' + pace(m / secs) : 'Ø ' + (m / secs * 3.6).toFixed(1) + ' km/h') : '', hrA ? 'Ø Puls ' + Math.round(hrA) : '', alt ? '+' + Math.round(up) + ' m' : ''].filter(Boolean).join(' · ');
        if (map) { const seg = ll.slice(i0, i1 + 1).filter(Boolean); if (seg.length > 1) map.fitBounds(L.latLngBounds(seg.map(p => [p[0], p[1]])), { padding: [30, 30], maxZoom: 18 }); }
      };
      const sync = chartSync(onRange);
      const body = h('div');
      const build = () => {
        sync.subs.clear();
        const over = LS.get('chartMode', 'getrennt') === 'ueber' && S.length > 1, hint = bandNote + 'Über das Diagramm fahren: Der Punkt auf der Karte folgt.';
        if (over) rc(body, card('Verlauf', [legend(S.map(q => [q.color, q.label === 'km/h' ? 'Geschwindigkeit' : q.t])), lineChart(x, S.map(q => ({ ...q, fill: q.t === 'Höhe' })), { multi: true, sync, tick, xticks: xt, xfmt, onHover, bands, h: 300, label: 'Verlauf von ' + S.map(q => q.t).join(', ') + ' übereinander', hint: hint + ' Jede Kurve hat ihre eigene Skala, die Achse links gehört zur ersten Kurve.' })]));
        else rc(body, S.map((q, k) => card(q.t, lineChart(x, [q], { sync, tick, xticks: xt, xfmt, onHover, bands, min: q.min, max: q.max, h: q.h, label: q.aria || q.t, hint: k ? '' : hint }))));
        rc(modes, [['getrennt', 'Getrennt'], ['ueber', 'Übereinander']].map(([v, l]) => h('button', { class: ((LS.get('chartMode', 'getrennt') === v) ? '' : 'ghost ') + 'mini', 'aria-pressed': String(LS.get('chartMode', 'getrennt') === v), onclick: () => { LS.set('chartMode', v); build(); } }, l)));
      };
      const modes = h('div', { class: 'row', style: 'gap:6px' });
      charts.append(h('div', { class: 'card charttools', style: 'margin-top:12px' }, h('div', { class: 'row', style: 'gap:10px;align-items:center;flex-wrap:wrap' }, S.length > 1 ? modes : null, reset, info)), body);
      build(); onRange(null);
      /* Kurven der Uhr (Leistung, Laufdynamik) nachladen und mit den übrigen Diagrammen koppeln */
      if (T.garmin && T.garmin.curves && time) T.garmin.curves(a, time).then(extra => { if (extra && extra.length && document.body.contains(body)) { S.push(...extra); build(); } }).catch(e => console.error(e));
    }).catch(() => { charts.append(h('p', { class: 'muted small' }, 'Für diese Einheit liegen keine Verlaufsdaten vor.')); });
    ivP.then(iv => {
      if (!iv) return; let wn = 0; const hasW = (iv.icu_intervals || []).some(q => q.type === 'WORK');
      const list = (iv.icu_intervals || []).filter(q => q.type === 'WORK' || (iv.icu_intervals || []).length <= 40); if (list.length < 2) return;
      rc(ivBox, h('h2', null, 'Abschnitte und Intervalle'), h('div', { class: 'card scroll' }, h('table', null, h('thead', null, h('tr', null, ['Nr.', 'Art', 'Dauer', 'Distanz', 'Tempo', 'Ø Puls', 'Max. Puls'].map(q => h('th', null, q)))),
        h('tbody', null, list.map((q, i) => h('tr', null, h('td', null, hasW ? (q.type === 'WORK' ? ++wn : '') : i + 1, q.label ? h('span', { class: 'muted small' }, ' ' + q.label) : null), h('td', null, q.type === 'WORK' ? 'Belastung' : q.type === 'RECOVERY' ? 'Pause' : q.type || ''), h('td', null, fmtT(q.moving_time || q.elapsed_time)), h('td', null, km(q.distance)), h('td', null, q.average_speed ? pace(q.average_speed) : ''), h('td', null, q.average_heartrate ? Math.round(q.average_heartrate) : ''), h('td', null, q.max_heartrate || '')))))));
    }).catch(() => {});
  }).catch(T.catchView(el));
};

/* ---------- Fitness ---------- */
let fitDays = 180;
views.fitness = el => {
  if (!icu.ok()) return rc(el, h('h1', null, 'Fitness'), T.noIcu());
  const t = today(), from = addDays(t, -fitDays), to = addDays(t, 28);
  const body = h('div', null, h('p', { class: 'muted' }, 'Lade …'));
  rc(el, h('div', { class: 'spread' }, h('h1', { style: 'margin:0' }, 'Fitness'), h('div', { class: 'row' }, [[90, '3 Monate'], [180, '6 Monate'], [365, '1 Jahr']].map(([n, l]) => h('button', { class: (n === fitDays ? '' : 'ghost ') + 'mini', onclick: () => { fitDays = n; T.render(); } }, l)))), body);
  Promise.all([icu.get('wellness', from, to), icu.get('activities', from, t)]).then(([w, ac]) => {
    const W = w.filter(x => x.ctl != null).sort((a, b) => a.id < b.id ? -1 : 1); if (!W.length) return rc(body, h('div', { class: 'empty' }, 'Noch keine Fitnesswerte in intervals.icu.'));
    const x = W.map(q => daysBetween(from, q.id)), ctl = W.map(q => q.ctl), atl = W.map(q => q.atl), form = W.map(q => q.ctl - q.atl);
    const now = [...W].reverse().find(q => q.id <= t) || W[W.length - 1], f = now.ctl - now.atl;
    const xt = []; for (let dt = T.parseD(from); T.iso(dt) <= to; dt.setDate(dt.getDate() + 1)) if (dt.getDate() === 1) xt.push([daysBetween(from, T.iso(dt)), ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'][dt.getMonth()]]);
    const marks = [[daysBetween(from, t), 'heute', 'var(--muted)'], ...T.data.anlaesse.filter(a => a.prio === 'A' && a.von >= from && a.von <= to).map(a => [daysBetween(from, a.von), a.name.split(' ').slice(0, 2).join(' ')])];
    const xfmt = v => fmtDs(addDays(from, v));
    const weeks = {}; ac.forEach(a => { const k = monday(dOf(a)); const q = weeks[k] = weeks[k] || { run: 0, oth: 0, load: 0 }; if (isRun(a.type)) q.run += a.moving_time || 0; else q.oth += a.moving_time || 0; q.load += a.icu_training_load || 0; });
    const wk = Object.keys(weeks).sort(), mxW = Math.max(1, ...wk.map(k => weeks[k].run + weeks[k].oth));
    const bars = h('div', { style: 'display:flex;align-items:flex-end;gap:3px;height:140px' }, wk.map(k => { const q = weeks[k]; return h('div', { style: 'flex:1;max-width:34px;display:flex;flex-direction:column;justify-content:flex-end;height:100%', title: 'Woche ab ' + fmtDs(k) + ': ' + hrs(q.run + q.oth) + ' h, davon Laufen ' + hrs(q.run) + ' h, Load ' + Math.round(q.load) }, h('div', { style: `height:${q.oth / mxW * 100}%;background:var(--ride);opacity:.55` }), h('div', { style: `height:${q.run / mxW * 100}%;background:var(--run)` })); }));
    const hrv = W.filter(q => q.id <= t && (q.restingHR || q.hrv));
    rc(body,
      h('div', { style: 'margin:12px 0' }, fitTiles(now, W.find(q => q.id >= addDays(now.id, -7) && q.id < now.id))),
      h('div', { class: 'kpis', style: 'margin:12px 0' }, kpi(now.rampRate != null ? (now.rampRate > 0 ? '+' : '') + num(now.rampRate, 1) : '', 'Steigerung pro Woche'), kpi(now.restingHR || '', 'Ruhepuls'), kpi(now.hrv ? num(now.hrv) : '', 'HRV')),
      h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Fitness und Ermüdung'), legend([['var(--ctl)', 'Fitness'], ['var(--atl)', 'Ermüdung']]),
        lineChart(x, [{ y: ctl, color: 'var(--ctl)', label: 'Fitness', w: 2.4, fill: true }, { y: atl, color: 'var(--atl)', label: 'Ermüdung', w: 1.4 }], { xticks: xt, marks, xfmt, h: 220, min: 0, label: 'Verlauf Fitness und Ermüdung' })),
      h('div', { class: 'card', style: 'margin-top:12px' }, h('h2', { style: 'margin-top:0' }, 'Form'), h('p', { class: 'muted small' }, 'Fitness minus Ermüdung. Werte nach heute rechnen mit den geplanten Einheiten.'),
        lineChart(x, [{ y: form, color: 'var(--form)', label: 'Form', fmt: v => (v > 0 ? '+' : '') + Math.round(v) }], { xticks: xt, marks, xfmt, h: 150, zero: 0, label: 'Verlauf Form' })),
      h('div', { class: 'card', style: 'margin-top:12px' }, h('h2', { style: 'margin-top:0' }, 'Wochenumfang'), legend([['var(--run)', 'Laufen'], ['var(--ride)', 'Übriges']]), bars, h('div', { class: 'spread small muted' }, h('span', null, fmtDs(wk[0] || from)), h('span', null, 'max. ' + hrs(mxW) + ' h'), h('span', null, fmtDs(wk[wk.length - 1] || t)))),
      hrv.length > 5 ? h('div', { class: 'card', style: 'margin-top:12px' }, h('h2', { style: 'margin-top:0' }, 'Ruhepuls und HRV'), legend([['#e53935', 'Ruhepuls'], ['#00897b', 'HRV']]),
        lineChart(hrv.map(q => daysBetween(from, q.id)), [{ y: hrv.map(q => q.restingHR ?? null), color: '#e53935', label: 'Ruhepuls' }, { y: hrv.map(q => q.hrv ?? null), color: '#00897b', label: 'HRV' }], { xticks: xt, xfmt, h: 140 })) : null);
  }).catch(T.catchView(body));
};

Object.assign(T, { latlngOf, streamOf, getStreams, lineChart, baseLayers, sportName, sportColor, dur, km, pace, kpi, num, legend });
}
