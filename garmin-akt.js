/* Trainingsportal: Garmin-Detaildaten der Einheit
   Quelle: Garmin Connect Personal API über die eigene Weiterleitung (siehe garmin.js).
   - Originaldatei der Uhr (FIT, als ZIP geliefert): Kurven für Leistung und Laufdynamik, Runden
   - Detail der Einheit: Zusatzwerte, ausgeführtes Uhren-Training
   Die Daten werden nur für die Anzeige geladen und nicht gespeichert. */
(function () {
  'use strict';
  const T = window.TA; if (!T || !T.garmin) return;
  const { h, fmtT, pace, kpi, num, km } = T;

  /* ---------- ZIP: erste FIT-Datei auspacken ---------- */
  async function unzip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    if (u8.length > 12 && String.fromCharCode(u8[8], u8[9], u8[10], u8[11]) === '.FIT') return buf;
    if (dv.getUint32(0, true) !== 0x04034b50) throw new Error('Unbekanntes Dateiformat.');
    let e = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('ZIP-Datei unvollständig.');
    let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true);
    for (let k = 0; k < n && p + 46 <= u8.length; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
      if (/\.fit$/i.test(name) && usize < 60e6) {
        const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), data = u8.subarray(start, start + csize);
        if (method === 0) return data.slice().buffer;
        if (method !== 8) throw new Error('ZIP-Verfahren wird nicht unterstützt.');
        return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
      }
      p += 46 + nl + el + cl;
    }
    throw new Error('Keine FIT-Datei im Archiv.');
  }

  /* ---------- FIT lesen: Messpunkte (record) und Runden (lap) ---------- */
  const SIZE = [1, 1, 1, 2, 2, 4, 4, 1, 4, 8, 1, 2, 4, 1, 8, 8, 8];
  function fit(buf) {
    const dv = new DataView(buf), hs = dv.getUint8(0); if (hs < 12 || String.fromCharCode(dv.getUint8(8), dv.getUint8(9), dv.getUint8(10), dv.getUint8(11)) !== '.FIT') throw new Error('Keine FIT-Datei.');
    const end = Math.min(buf.byteLength, hs + dv.getUint32(4, true)); let p = hs, lastTs = 0; const defs = {}, rec = [], laps = [];
    const read = (o, bt, le) => {
      switch (bt) {
        case 0: case 2: case 10: case 13: { const v = dv.getUint8(o); return v === 0xFF || (bt === 10 && v === 0) ? null : v; }
        case 1: { const v = dv.getInt8(o); return v === 0x7F ? null : v; }
        case 3: { const v = dv.getInt16(o, le); return v === 0x7FFF ? null : v; }
        case 4: case 11: { const v = dv.getUint16(o, le); return v === 0xFFFF || (bt === 11 && v === 0) ? null : v; }
        case 5: { const v = dv.getInt32(o, le); return v === 0x7FFFFFFF ? null : v; }
        case 6: case 12: { const v = dv.getUint32(o, le); return v === 0xFFFFFFFF || (bt === 12 && v === 0) ? null : v; }
        case 8: { const v = dv.getFloat32(o, le); return isFinite(v) ? v : null; }
        case 9: { const v = dv.getFloat64(o, le); return isFinite(v) ? v : null; }
        default: return null;
      }
    };
    while (p < end) {
      const hd = dv.getUint8(p++); let lt, tsOff = null;
      if (hd & 0x80) { lt = (hd >> 5) & 3; tsOff = hd & 31; }
      else if (hd & 0x40) {
        lt = hd & 15; const le = dv.getUint8(p + 1) === 0, gm = dv.getUint16(p + 2, le), nf = dv.getUint8(p + 4); p += 5;
        const f = []; let len = 0; for (let i = 0; i < nf; i++) { const size = dv.getUint8(p + 1), bt = dv.getUint8(p + 2) & 31; f.push({ n: dv.getUint8(p), size, bt, off: len }); len += size; p += 3; }
        if (hd & 0x20) { const nd = dv.getUint8(p++); for (let i = 0; i < nd; i++) { len += dv.getUint8(p + 1); p += 3; } }
        defs[lt] = { gm, le, f, len }; continue;
      } else lt = hd & 15;
      const d = defs[lt]; if (!d) throw new Error('FIT-Datei nicht lesbar.');
      if (p + d.len > end) break;
      if (d.gm === 20 || d.gm === 19) {
        const o = {}; for (const q of d.f) { if (q.bt > 16 || q.size !== SIZE[q.bt]) continue; const v = read(p + q.off, q.bt, d.le); if (v != null) o[q.n] = v; }
        if (o[253] != null) lastTs = o[253]; else if (tsOff != null) { let ts = (lastTs & ~31) + tsOff; if (ts < lastTs) ts += 32; lastTs = ts; o[253] = ts; }
        (d.gm === 20 ? rec : laps).push(o);
      } else if (tsOff == null) { const q = d.f.find(x => x.n === 253 && x.bt === 6 && x.size === 4); if (q) { const v = read(p + q.off, 6, d.le); if (v != null) lastTs = v; } }
      p += d.len;
    }
    if (!rec.length) return null;
    const t0 = rec[0][253] || 0, col = (n, f) => rec.map(r => r[n] == null ? null : f(r[n]));
    const cad = rec.map(r => r[4] == null ? null : (r[4] + (r[53] || 0) / 128) * 2);
    return {
      t: rec.map(r => (r[253] || t0) - t0), t0,
      watt: col(7, v => v), kad: cad, gct: col(41, v => v / 10), schritt: col(85, v => v / 10000), vo: col(39, v => v / 100), vr: col(83, v => v / 100), bal: col(84, v => v / 100), atem: col(108, v => v / 100), temp: col(13, v => v), hf: col(3, v => v), dist: col(5, v => v / 100),
      laps: laps.map(l => ({ ende: (l[253] || 0) - t0, start: l[2] != null ? l[2] - t0 : null, zeit: l[8] != null ? l[8] / 1000 : l[7] != null ? l[7] / 1000 : null, dist: l[9] != null ? l[9] / 100 : null, hf: l[15] ?? null, hfMax: l[16] ?? null, watt: l[19] ?? null, auf: l[21] ?? null, ab: l[22] ?? null }))
    };
  }

  /* ---------- Laden, je Einheit einmal pro Sitzung ---------- */
  const mem = new Map();
  const load = (key, fn) => { if (!mem.has(key)) { mem.set(key, fn().catch(e => { setTimeout(() => mem.delete(key), 60000); throw e; })); if (mem.size > 24) mem.delete(mem.keys().next().value); } return mem.get(key); };
  const gid = a => { const q = T.garmin.forActivity(a); return q && /^\d{5,20}$/.test(String(q.id)) && T.garmin.directOn() ? String(q.id) : null; };
  const fitOf = id => load('fit' + id, async () => { const z = await T.garmin.api('/download-service/files/activity/' + id, true); return z ? fit(await unzip(z)) : null; });
  const detailOf = id => load('det' + id, () => T.garmin.api('/activity-service/activity/' + id));
  const workoutOf = id => load('wo' + id, () => T.garmin.api('/activity-service/activity/' + id + '/workouts').catch(() => null));

  const smooth = (a, n) => { const out = new Array(a.length); let sum = 0, cnt = 0; const q = []; for (let i = 0; i < a.length; i++) { q.push(a[i]); if (a[i] != null) { sum += a[i]; cnt++; } if (q.length > n) { const v = q.shift(); if (v != null) { sum -= v; cnt--; } } out[i] = a[i] == null || !cnt ? null : sum / cnt; } return out; };
  const enough = a => a.filter(v => v != null && v > 0).length > Math.max(20, a.length * .2);
  const range = (a, lo, hi) => { const s = a.filter(v => v != null && v > 0).sort((p, q) => p - q); return s.length ? { min: s[Math.floor(s.length * lo)], max: s[Math.floor(s.length * hi)] } : {}; };

  /* Kurven für die Diagramme der Einheit, ausgerichtet auf die Zeitachse von intervals.icu (Sekunden seit Start) */
  async function curves(a, time) {
    const id = gid(a); if (!id || !time || time.length < 10) return [];
    const F = await fitOf(id); if (!F || F.t.length < 10) return [];
    const map = new Int32Array(time.length); let j = 0;
    for (let i = 0; i < time.length; i++) { while (j < F.t.length - 1 && Math.abs(F.t[j + 1] - time[i]) <= Math.abs(F.t[j] - time[i])) j++; map[i] = Math.abs(F.t[j] - time[i]) <= 6 ? j : -1; }
    const on = (arr, n) => { const sm = smooth(arr, n); return Array.from(map, k => (k < 0 ? null : sm[k])); };
    const S = [], add = (t, arr, color, label, fmt, n, lo, hi, zero) => { if (!enough(arr)) return; const y = on(arr.map(v => (v != null && v > 0 ? v : null)), n), r = range(y, lo, hi); S.push({ t, y, color, label, fmt, min: zero ? 0 : r.min, max: r.max, h: 120, aria: 'Verlauf ' + t + ' laut Garmin', garmin: true }); };
    add('Leistung', F.watt, '#ffd54f', 'W', v => Math.round(v) + ' W', 10, .02, .995, true);
    add('Kadenz', F.kad, '#ba68c8', 'spm', v => Math.round(v), 10, .03, .995);
    add('Bodenkontaktzeit', F.gct, '#4dd0e1', 'ms', v => Math.round(v) + ' ms', 10, .01, .98);
    add('Schrittlänge', F.schritt, '#81c784', 'm', v => num(v, 2) + ' m', 10, .03, .995);
    add('Vertikalverhältnis', F.vr, '#ff8a65', '%', v => num(v, 1) + ' %', 10, .01, .98);
    add('Vertikalbewegung', F.vo, '#f48fb1', 'cm', v => num(v, 1) + ' cm', 10, .01, .98);
    add('Balance links', F.bal, '#90a4ae', '%', v => num(v, 1) + ' %', 20, .01, .99);
    add('Atemfrequenz', F.atem, '#9fa8da', '/min', v => num(v, 0), 20, .02, .995);
    return S;
  }

  /* Karte «Garmin im Detail»: Zusatzwerte, Uhren-Training, Runden */
  function detailBox(a) {
    const id = gid(a); if (!id) return null;
    const box = h('div');
    (async () => {
      const [D, W, F] = await Promise.all([detailOf(id).catch(e => ({ err: e })), workoutOf(id), fitOf(id).catch(e => ({ err: e }))]);
      const alt = (D && D.err && D.err.alt) || (F && F.err && F.err.alt);
      if (alt) { box.append(h('div', { class: 'card', style: 'margin-bottom:12px' }, h('p', { class: 'small', style: 'margin:0' }, 'Garmin-Detaildaten (Kurven für Leistung und Laufdynamik, Runden) sind verfügbar, sobald die Weiterleitung bei Cloudflare den aktuellen Code hat. Anleitung unter Erholung, «Einrichtung und Abruf».'))); return; }
      const s = (D && !D.err && D.summaryDTO) || {}, items = [
        kpi(s.maxPower ? Math.round(s.maxPower) + ' W' : '', 'Leistung maximal'), kpi(s.recoveryHeartRate ? Math.round(s.recoveryHeartRate) : '', 'Pulsabfall nach 2 min'),
        kpi(s.endPotentialStamina != null && s.beginPotentialStamina != null ? Math.round(s.beginPotentialStamina) + ' auf ' + Math.round(s.endPotentialStamina) + ' %' : '', 'Stamina'), kpi(s.minAvailableStamina != null ? Math.round(s.minAvailableStamina) + ' %' : '', 'Stamina tiefster Stand'),
        kpi(s.directWorkoutRpe ? num(s.directWorkoutRpe / 10, 0) + ' von 10' : '', 'Anstrengung (Eingabe Uhr)'), kpi(s.averageTemperature != null ? num(s.averageTemperature, 0) + ' °C' : '', 'Temperatur am Handgelenk'),
        kpi(s.waterEstimated ? Math.round(s.waterEstimated) + ' ml' : '', 'Schweissverlust geschätzt'), kpi(s.steps ? Math.round(s.steps).toLocaleString('de-CH') : '', 'Schritte'),
        kpi(s.vigorousIntensityMinutes || s.moderateIntensityMinutes ? (s.moderateIntensityMinutes || 0) + ' und ' + (s.vigorousIntensityMinutes || 0) + ' min' : '', 'Intensität moderat und hoch'), kpi(s.lactateThresholdSpeed ? pace(s.lactateThresholdSpeed < 1 ? s.lactateThresholdSpeed * 10 : s.lactateThresholdSpeed) : '', 'Schwellentempo erkannt')].filter(Boolean);
      const w = Array.isArray(W) && W[0] && typeof W[0].workoutName === 'string' ? W[0] : null;
      const L = F && !F.err && F.laps && F.laps.length > 1 && F.laps.length <= 60 ? F.laps : null;
      let table = null;
      if (L) {
        const mean = (arr, t0, t1) => { let n = 0, sum = 0; for (let i = 0; i < F.t.length; i++) { if (F.t[i] < t0) continue; if (F.t[i] > t1) break; const v = arr[i]; if (v != null && v > 0) { sum += v; n++; } } return n > 4 ? sum / n : null; };
        let prev = 0; const rows = L.map((l, i) => { const t0 = l.start != null ? l.start : prev, t1 = l.ende; prev = t1; return { i: i + 1, l, watt: l.watt || mean(F.watt, t0, t1), gct: mean(F.gct, t0, t1), sl: mean(F.schritt, t0, t1), kad: mean(F.kad, t0, t1) }; });
        const has = k => rows.some(r => r[k] != null), cols = [['Runde', r => r.i], ['Zeit', r => (r.l.zeit ? fmtT(Math.round(r.l.zeit)) : '')], ['Distanz', r => (r.l.dist ? km(r.l.dist) : '')], ['Tempo', r => (r.l.dist > 20 && r.l.zeit ? pace(r.l.dist / r.l.zeit) : '')], ['Ø Puls', r => r.l.hf ?? ''],
          has('watt') ? ['Ø Leistung', r => (r.watt ? Math.round(r.watt) + ' W' : '')] : null, has('kad') ? ['Kadenz', r => (r.kad ? Math.round(r.kad) : '')] : null, has('gct') ? ['Bodenkontakt', r => (r.gct ? Math.round(r.gct) + ' ms' : '')] : null, has('sl') ? ['Schrittlänge', r => (r.sl ? num(r.sl, 2) + ' m' : '')] : null].filter(Boolean);
        table = h('div', { style: 'overflow-x:auto;margin-top:10px' }, h('table', { class: 'small', style: 'width:100%;border-collapse:collapse' }, h('thead', null, h('tr', null, cols.map(c => h('th', { style: 'text-align:left;padding:4px 8px 4px 0;white-space:nowrap' }, c[0])))), h('tbody', null, rows.map(r => h('tr', null, cols.map(c => h('td', { style: 'padding:3px 8px 3px 0;white-space:nowrap' }, String(c[1](r)))))))));
      }
      if (!items.length && !w && !table) return;
      box.append(h('div', { class: 'card', style: 'margin-bottom:12px' }, h('div', { class: 'spread' }, h('h2', { style: 'margin:0' }, 'Garmin im Detail'), h('span', { class: 'small muted' }, 'Originaldaten der Uhr')),
        items.length ? h('div', { class: 'kpis', style: 'margin-top:10px' }, items) : null,
        w ? h('p', { class: 'small', style: 'margin:10px 0 0' }, 'Auf der Uhr ausgeführtes Training: ', h('b', null, w.workoutName.slice(0, 80)), Array.isArray(w.steps) && w.steps.length ? ' (' + w.steps.length + ' Schritte)' : '') : null,
        table ? h('p', { class: 'small muted', style: 'margin:10px 0 0' }, 'Runden laut Uhr, Mittelwerte aus den Messpunkten der Runde.') : null, table));
    })().catch(e => console.error(e));
    return box;
  }

  /* Text für Kurzauswertung und Chat: Zusatzwerte, Runden und Verlauf der Laufdynamik (erste gegen zweite Hälfte) */
  async function detailText(a) {
    const id = gid(a); if (!id) return '';
    const [D, W, F] = await Promise.all([detailOf(id).catch(() => null), workoutOf(id), fitOf(id).catch(() => null)]);
    const out = [], s = (D && D.summaryDTO) || {};
    const z = [s.maxPower ? 'Leistung maximal ' + Math.round(s.maxPower) + ' W' : '', s.recoveryHeartRate ? 'Pulsabfall nach 2 min ' + Math.round(s.recoveryHeartRate) : '', s.beginPotentialStamina != null && s.endPotentialStamina != null ? 'Stamina von ' + Math.round(s.beginPotentialStamina) + ' auf ' + Math.round(s.endPotentialStamina) + ' %' : '',
      s.directWorkoutRpe ? 'Anstrengung laut Eingabe auf der Uhr ' + num(s.directWorkoutRpe / 10, 0) + ' von 10' : '', s.averageTemperature != null ? 'Temperatur am Handgelenk ' + num(s.averageTemperature, 0) + ' °C' : '', s.waterEstimated ? 'Schweissverlust geschätzt ' + Math.round(s.waterEstimated) + ' ml' : ''].filter(Boolean);
    if (z.length) out.push('Zusatzwerte: ' + z.join(', '));
    const w = Array.isArray(W) && W[0] && typeof W[0].workoutName === 'string' ? W[0] : null;
    if (w) out.push('Auf der Uhr ausgeführtes Training: ' + w.workoutName.slice(0, 80));
    if (F && F.t.length > 10) {
      const mean = (arr, t0, t1) => { let n = 0, sum = 0; for (let i = 0; i < F.t.length; i++) { if (F.t[i] < t0) continue; if (F.t[i] > t1) break; const v = arr[i]; if (v != null && v > 0) { sum += v; n++; } } return n > 4 ? sum / n : null; };
      const end = F.t[F.t.length - 1], K = [['Leistung', F.watt, v => Math.round(v) + ' W'], ['Kadenz', F.kad, v => Math.round(v) + ' spm'], ['Bodenkontaktzeit', F.gct, v => Math.round(v) + ' ms'], ['Schrittlänge', F.schritt, v => num(v, 2) + ' m'], ['Vertikalverhältnis', F.vr, v => num(v, 1) + ' %'], ['Atemfrequenz', F.atem, v => Math.round(v) + ' pro min']];
      if (end >= 1200) { const hv = K.map(([n, arr, f]) => { const p = mean(arr, 0, end / 2), q = mean(arr, end / 2, end); return p && q ? n + ' ' + f(p) + ' / ' + f(q) : ''; }).filter(Boolean); if (hv.length) out.push('Verlauf erste / zweite Hälfte: ' + hv.join(', ')); }
      else { const hv = K.map(([n, arr, f]) => { const p = mean(arr, 0, end); return p ? n + ' ' + f(p) : ''; }).filter(Boolean); if (hv.length) out.push('Mittelwerte: ' + hv.join(', ')); }
      const L = F.laps && F.laps.length > 1 ? F.laps.slice(0, 40) : null;
      if (L) { let prev = 0; out.push('Runden laut Uhr (' + F.laps.length + '):\n' + L.map((l, i) => { const t0 = l.start != null ? l.start : prev, t1 = l.ende; prev = t1; const wt = l.watt || mean(F.watt, t0, t1), g = mean(F.gct, t0, t1), k = mean(F.kad, t0, t1);
        return [(i + 1) + '.', l.zeit ? fmtT(Math.round(l.zeit)) : '', l.dist ? km(l.dist) : '', l.dist > 20 && l.zeit ? pace(l.dist / l.zeit) : '', l.hf ? 'Puls ' + l.hf + (l.hfMax ? ' (max. ' + l.hfMax + ')' : '') : '', wt ? Math.round(wt) + ' W' : '', k ? 'Kadenz ' + Math.round(k) : '', g ? 'Bodenkontakt ' + Math.round(g) + ' ms' : ''].filter(Boolean).join(' '); }).join('\n')); }
    }
    return out.length ? 'GARMIN IM DETAIL (Originaldaten der Uhr):\n' + out.join('\n') : '';
  }

  Object.assign(T.garmin, { curves, detailBox, detailText, fit, unzip });
})();
