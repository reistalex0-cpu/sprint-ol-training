/* Garmin Connect Personal API: Erholung, Schlaf, HRV, Body Battery, Stress, VO2max, Zonen und Zusatzwerte der Einheiten.
   Garmin lässt den Abruf aus dem Browser nicht zu. Darum holt ein kleines Programm auf dem PC die Daten
   (Ordner «garmin» im Speicherordner, Garmin-Abruf.cmd) und legt sie als garmin/garmin-roh.json ab.
   Der Garmin-Schlüssel bleibt auf dem PC. Das Portal liest nur diese Datei und führt die Tageswerte in den Daten nach. */
(() => {
  'use strict';
  const T = window.TA;
  const { h, rc, views, fmtD, fmtDs, today, addDays, daysBetween, lineChart, pace, kpi, num, legend } = T;
  const ROH = 'garmin-roh.json', SUB = 'garmin';
  const G = () => { const d = T.data; if (!d.garmin || typeof d.garmin !== 'object') d.garmin = {}; const g = d.garmin; for (const k of ['tage', 'akt', 'detail']) if (!g[k] || typeof g[k] !== 'object') g[k] = {}; if (!Array.isArray(g.zonen)) g.zonen = []; return g; };
  const has = () => { const g = T.data.garmin; return !!(g && g.tage && Object.keys(g.tage).length); };
  const arr = x => Array.isArray(x) ? x : x == null ? [] : [x];
  const put = (o, k, v) => { if (v != null && v !== '' && !(typeof v === 'number' && !isFinite(v))) o[k] = v; };
  const r1 = v => v == null || !isFinite(v) ? null : Math.round(v * 10) / 10;
  const rd = v => v == null || !isFinite(v) ? null : Math.round(v);
  const minOfDay = ms => { const d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); };
  const hm = min => min == null ? '' : Math.floor(min / 60) + ':' + String(Math.round(min % 60)).padStart(2, '0');
  const clock = min => String(Math.floor(min / 60) % 24).padStart(2, '0') + ':' + String(Math.round(min % 60)).padStart(2, '0');

  /* ---------- Rohdatei in kompakte Tageswerte überführen ---------- */
  function sleepDay(o, q) {
    if (!q || !q.calendarDate) return;
    put(o, 'schlaf', q.sleepTimeSeconds != null ? rd(q.sleepTimeSeconds / 60) : null); put(o, 'tief', q.deepSleepSeconds != null ? rd(q.deepSleepSeconds / 60) : null);
    put(o, 'leicht', q.lightSleepSeconds != null ? rd(q.lightSleepSeconds / 60) : null); put(o, 'rem', q.remSleepSeconds != null ? rd(q.remSleepSeconds / 60) : null);
    put(o, 'wach', q.awakeSleepSeconds != null ? rd(q.awakeSleepSeconds / 60) : null); put(o, 'nap', q.napTimeSeconds ? rd(q.napTimeSeconds / 60) : null);
    const sc = q.sleepScores && q.sleepScores.overall; put(o, 'schlafScore', sc && sc.value != null ? sc.value : null);
    const need = q.sleepNeed && q.sleepNeed.actual; put(o, 'schlafSoll', need != null ? need : null);
    put(o, 'schlafPuls', rd(q.avgHeartRate)); put(o, 'schlafStress', rd(q.avgSleepStress)); put(o, 'atemNacht', r1(q.averageRespirationValue)); put(o, 'spo2Nacht', rd(q.averageSpO2Value));
    const tm = s => typeof s === 'string' && /T\d\d:\d\d/.test(s) ? s.slice(11, 16) : (typeof s === 'number' ? clock(new Date(s).getUTCHours() * 60 + new Date(s).getUTCMinutes()) : null);
    put(o, 'bett', tm(q.sleepStartTimestampLocal)); put(o, 'auf', tm(q.sleepEndTimestampLocal));
  }
  function ingest(raw) {
    if (!raw || raw.typ !== 'trainingsportal-garmin' || !Array.isArray(raw.teile)) throw new Error('Die Datei hat nicht das erwartete Format.');
    const g = G(), day = k => (g.tage[k] = g.tage[k] || {}), det = k => (g.detail[k] = g.detail[k] || {}), isD = k => /^\d{4}-\d{2}-\d{2}$/.test(k || '');
    const skipped = [];
    for (const t of raw.teile) {
      const x = t.daten; if (x == null) continue;
      try {
        switch (t.name) {
          case 'hrv': for (const q of arr(x.hrvSummaries)) { if (!isD(q.calendarDate)) continue; const o = day(q.calendarDate); put(o, 'hrv', q.lastNightAvg); put(o, 'hrvW', q.weeklyAvg); put(o, 'hrvHoch', q.lastNight5MinHigh); put(o, 'hrvSt', q.status && q.status !== 'NONE' ? q.status : null); const b = q.baseline; if (b) { put(o, 'hrvU', b.balancedLow); put(o, 'hrvO', b.balancedUpper); put(o, 'hrvTief', b.lowUpper); } } break;
          case 'schlaf': for (const q of arr(x)) if (q && isD(q.calendarDate)) sleepDay(day(q.calendarDate), q); break;
          case 'schlaf_tag': { const q = x.dailySleepDTO || x; if (q && isD(q.calendarDate)) sleepDay(day(q.calendarDate), q); break; }
          case 'batterie': for (const q of arr(x)) {
            if (!isD(q.date)) continue; const o = day(q.date); put(o, 'bbLade', q.charged); put(o, 'bbVerbr', q.drained);
            const ds = arr(q.bodyBatteryValueDescriptorDTOList), ix = k => { const f = ds.find(z => z.bodyBatteryValueDescriptorKey === k); return f ? f.bodyBatteryValueDescriptorIndex : -1; };
            const it = ix('timestamp'), il = ix('bodyBatteryLevel'); if (it < 0 || il < 0) break;
            const pts = arr(q.bodyBatteryValuesArray).filter(v => Array.isArray(v) && typeof v[il] === 'number').map(v => [minOfDay(v[it]), v[il]]);
            if (pts.length) { put(o, 'bbMax', Math.max(...pts.map(p => p[1]))); put(o, 'bbMin', Math.min(...pts.map(p => p[1]))); det(q.date).bb = pts.slice(0, 300); }
          } break;
          case 'stress': for (const q of arr(x)) { if (!isD(q.calendarDate) || !q.values) continue; const o = day(q.calendarDate), v = q.values; put(o, 'stress', v.overallStressLevel > 0 ? rd(v.overallStressLevel) : null); put(o, 'stressHoch', v.highStressDuration != null ? rd(v.highStressDuration / 60) : null); put(o, 'ruhe', v.restStressDuration != null ? rd(v.restStressDuration / 60) : null); } break;
          case 'schritte': for (const q of arr(x)) if (isD(q.calendarDate)) put(day(q.calendarDate), 'schritte', q.totalSteps); break;
          case 'tage': for (const q of arr(x.data)) {
            if (!isD(q.calendarDate)) continue; const o = day(q.calendarDate), hr = q.heartRate || {}, st = q.stress || {}, b = q.bodyBattery || {}, mv = q.movement || {}, im = q.intensityMinutes || {}, ca = q.calories || {};
            put(o, 'rhr', hr.restingValue); put(o, 'hfMin', hr.minValue); put(o, 'hfMax', hr.maxValue);
            if (o.stress == null) put(o, 'stress', st.avgLevel > 0 ? st.avgLevel : null); if (o.stressHoch == null && st.highStressDurationInMillis != null) put(o, 'stressHoch', rd(st.highStressDurationInMillis / 60000));
            if (o.bbMax == null) put(o, 'bbMax', b.maxValue); if (o.bbMin == null) put(o, 'bbMin', b.minValue); if (o.bbLade == null) put(o, 'bbLade', b.chargedValue); if (o.bbVerbr == null) put(o, 'bbVerbr', b.drainedValue); put(o, 'bbAkt', b.latestValue);
            if (mv.steps && o.schritte == null) put(o, 'schritte', mv.steps.value); put(o, 'etagen', mv.floorsAscended && mv.floorsAscended.value);
            put(o, 'kcalAktiv', ca.burnedActive); put(o, 'kcal', ca.burnedTotal); if (im.moderate != null || im.vigorous != null) put(o, 'intMin', (im.moderate || 0) + 2 * (im.vigorous || 0));
            put(o, 'atem', q.respiration && q.respiration.avgValue); put(o, 'spo2', q.pulseOx && q.pulseOx.avgValue);
          } break;
          case 'vo2max': for (const q of arr(x)) { const a = q && q.generic, c = q && q.cycling; if (a && isD(a.calendarDate)) put(day(a.calendarDate), 'vo2', r1(a.vo2MaxPreciseValue || a.vo2MaxValue)); if (c && isD(c.calendarDate)) put(day(c.calendarDate), 'vo2Velo', r1(c.vo2MaxPreciseValue || c.vo2MaxValue)); } break;
          case 'gewicht': for (const q of arr(x)) { const k = isD(q.calendarDate) ? q.calendarDate : null; if (!k || q.weight == null) continue; const o = day(k); put(o, 'gewicht', r1(q.weight > 500 ? q.weight / 1000 : q.weight)); put(o, 'fett', r1(q.bodyFat)); } break;
          case 'trinken': for (const q of arr(x)) { if (!isD(q.calendarDate)) continue; const o = day(q.calendarDate); put(o, 'trink', q.valueInML > 0 ? rd(q.valueInML) : null); put(o, 'trinkZiel', q.goalInML > 0 ? rd(q.goalInML) : null); } break;
          case 'gewichtsziel': { const z = arr(x.userGoals).filter(q => q.goalValue > 0).pop(), r = arr(x.userGoalRanges).filter(q => q.lowWeightGoalInGrams > 0 || q.highWeightGoalInGrams > 0).pop();
            g.gewichtsziel = z || r ? { kg: z ? r1(z.goalValue / 1000) : null, von: r && r.lowWeightGoalInGrams ? r1(r.lowWeightGoalInGrams / 1000) : null, bis: r && r.highWeightGoalInGrams ? r1(r.highWeightGoalInGrams / 1000) : null } : null; } break;
          case 'aktiv_alltag': { const ts = v => typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v.replace(' ', 'T')) : NaN, list = [];
            for (const q of arr(x)) { const a = ts(q.startTimestampLocal), b = ts(q.endTimestampLocal), tag = isD(q.calendarDate) ? q.calendarDate : isFinite(a) ? new Date(a).toISOString().slice(0, 10) : null; if (!tag) continue;
              const o = { tag }; put(o, 'name', typeof q.activityName === 'string' ? q.activityName.slice(0, 60) : null); put(o, 'typ', typeof q.wellnessActivityType === 'string' ? q.wellnessActivityType.slice(0, 40) : null); put(o, 'min', isFinite(a) && isFinite(b) && b > a ? Math.round((b - a) / 60000) : null);
              for (const w of arr(q.summaryTypeDataList)) { if (/heart/i.test(w.summaryType || '')) put(o, 'puls', rd(w.avgValue)); if (/stress/i.test(w.summaryType || '')) put(o, 'stress', rd(w.avgValue)); if (/resp/i.test(w.summaryType || '')) put(o, 'atem', r1(w.avgValue)); } list.push(o); }
            g.wellAkt = list.sort((a, b) => a.tag < b.tag ? -1 : 1).slice(-30); } break;
          case 'spo2_tag': if (isD(x.calendarDate)) { const o = day(x.calendarDate); put(o, 'spo2Tief', x.lowestSpO2 > 50 ? rd(x.lowestSpO2) : null); put(o, 'spo2Tag', x.averageSpO2 > 50 ? rd(x.averageSpO2) : null); put(o, 'spo2Schlaf', x.avgSleepSpO2 > 50 ? rd(x.avgSleepSpO2) : null); put(o, 'spo2W', x.lastSevenDaysAvgSpO2 > 50 ? rd(x.lastSevenDaysAvgSpO2) : null); } break;
          case 'essen': { const c = x.dailyNutritionContent, z = x.dailyNutritionGoals, k = isD(x.mealDate) ? x.mealDate : t.von; if (c && c.calories > 0 && isD(k)) { const o = day(k); put(o, 'essKcal', rd(c.calories)); put(o, 'essKh', rd(c.carbs)); put(o, 'essEiw', rd(c.protein)); put(o, 'essFett', rd(c.fat)); put(o, 'essZiel', z && (z.adjustedCalories || z.calories) ? rd(z.adjustedCalories || z.calories) : null); } } break;
          case 'aktivitaeten': for (const q of arr(x)) {
            const st = typeof q.startTimeLocal === 'string' ? q.startTimeLocal.slice(0, 16).replace('T', ' ') : null; if (!st || !isD(st.slice(0, 10))) continue;
            const o = {}; put(o, 'id', q.activityId); put(o, 'name', q.activityName); put(o, 'typ', q.activityType && q.activityType.typeKey); put(o, 'dauer', rd(q.duration)); put(o, 'dist', rd(q.distance));
            put(o, 'te', r1(q.aerobicTrainingEffect)); put(o, 'teAn', r1(q.anaerobicTrainingEffect)); put(o, 'teLabel', q.trainingEffectLabel && q.trainingEffectLabel !== 'UNKNOWN' ? q.trainingEffectLabel : null); put(o, 'load', rd(q.activityTrainingLoad));
            put(o, 'vo2', r1(q.vO2MaxValue)); put(o, 'kad', rd(q.averageRunningCadenceInStepsPerMinute)); put(o, 'gct', rd(q.avgGroundContactTime)); put(o, 'schritt', rd(q.avgStrideLength)); put(o, 'vo', r1(q.avgVerticalOscillation)); put(o, 'vr', r1(q.avgVerticalRatio)); put(o, 'bal', r1(q.avgGroundContactBalance));
            put(o, 'gap', q.avgGradeAdjustedSpeed ? Math.round(q.avgGradeAdjustedSpeed * 1000) / 1000 : null); put(o, 'atem', r1(q.avgRespirationRate)); put(o, 'bb', q.differenceBodyBattery); put(o, 'ssl', r1(q.avgStepSpeedLossPercent)); put(o, 'impact', rd(q.impactLoad)); put(o, 'lt', rd(q.lactateThresholdBpm)); put(o, 'watt', rd(q.avgPower)); put(o, 'np', rd(q.normPower));
            put(o, 'stressDiff', q.differenceStress != null ? rd(q.differenceStress) : null);
            const z = [1, 2, 3, 4, 5].map(i => rd(q['hrTimeInZone_' + i]) || 0); if (z.some(Boolean)) o.zonen = z;
            g.akt[st] = o;
          } break;
          case 'zonen': g.zonen = arr(x).map(q => ({ sport: q.sport, methode: q.trainingMethod, z: [q.zone1Floor, q.zone2Floor, q.zone3Floor, q.zone4Floor, q.zone5Floor], max: q.maxHeartRateUsed, ruhe: q.restingHeartRateUsed, schwelle: q.lactateThresholdHeartRateUsed })).filter(q => q.z.some(v => v != null)); break;
          case 'fitnessalter': { const q = arr(x)[0]; if (q && q.fitnessAge != null) g.fitnessalter = { alter: r1(q.fitnessAge), echt: q.chronologicalAge, moeglich: r1(q.achievableFitnessAge) }; break; }
          case 'hrv_tag': { const k = (x.hrvSummary && x.hrvSummary.calendarDate) || t.von; if (!isD(k)) break; const pts = arr(x.hrvReadings).map(q => { const s = q.readingTimeLocal || ''; return /T\d\d:\d\d/.test(s) && q.hrvValue != null ? [s.slice(11, 16), q.hrvValue] : null; }).filter(Boolean); if (pts.length) det(k).hrv = pts.slice(0, 200); break; }
          case 'puls_tag': {
            const k = (x.calendarDate && x.calendarDate.localDate) || t.von; if (!isD(k)) break; put(day(k), 'rhr7', x.lastSevenDaysAvgRestingHeartRate); if (day(k).rhr == null) put(day(k), 'rhr', x.restingHeartRate);
            const ds = arr(x.heartRateValueDescriptors), it = (ds.find(z => z.key === 'timestamp') || { index: 0 }).index, iv = (ds.find(z => z.key === 'heartrate') || { index: 1 }).index;
            const b = new Map(); for (const v of arr(x.heartRateValues)) { if (!Array.isArray(v) || typeof v[iv] !== 'number') continue; const m = Math.floor(minOfDay(v[it]) / 6) * 6, q = b.get(m) || [0, 0]; q[0] += v[iv]; q[1]++; b.set(m, q); }
            const pts = [...b].sort((p, q) => p[0] - q[0]).map(([m, q]) => [m, Math.round(q[0] / q[1])]); if (pts.length) det(k).hf = pts; break;
          }
          case 'profil': break;
          default: break;
        }
      } catch (e) { console.error('Garmin-Teil ' + t.name, e); skipped.push(t.name); }
    }
    /* Umfang begrenzen: Verlauf innerhalb des Tages nur für die letzten vier Tage, Tageswerte zwei Jahre */
    const dk = Object.keys(g.detail).sort(); dk.slice(0, Math.max(0, dk.length - 4)).forEach(k => delete g.detail[k]);
    const tk = Object.keys(g.tage).sort(); tk.slice(0, Math.max(0, tk.length - 760)).forEach(k => delete g.tage[k]);
    /* Ältere Tage auf die Werte für den Verlauf kürzen, damit die Datendatei klein bleibt */
    const alt = addDays(today(), -60), NEBEN = ['hfMin', 'hfMax', 'etagen', 'kcal', 'ruhe', 'schlafPuls', 'schlafStress', 'atemNacht', 'spo2Nacht', 'bett', 'auf', 'bbLade', 'bbVerbr', 'bbAkt', 'hrvHoch', 'hrvTief', 'rhr7', 'nap', 'schlafSoll', 'intMin', 'atem', 'spo2'];
    for (const k of Object.keys(g.tage)) { if (k < alt) for (const f of NEBEN) delete g.tage[k][f]; if (!Object.keys(g.tage[k]).length) delete g.tage[k]; }
    const ak = Object.keys(g.akt).sort(); ak.slice(0, Math.max(0, ak.length - 500)).forEach(k => delete g.akt[k]);
    g.stand = raw.stand || new Date().toISOString(); g.bis = raw.bis || null; g.vollstaendig = raw.vollstaendig !== false;
    g.hinweise = [...arr(raw.fehler).map(String).slice(0, 12), ...skipped.map(n => n + ': nicht lesbar')];
    return g;
  }

  /* ---------- Einlesen aus dem Speicherordner ---------- */
  let state = '', busy = null;
  async function sync(force) {
    if (busy) return busy;
    if (!T.store.ready()) { state = 'Speicher nicht verbunden.'; return false; }
    if (!force && Date.now() - (T.LS.get('garminChk', 0) || 0) < 5 * 60000) return false;
    busy = (async () => {
      try {
        const f = await T.store.getFile(SUB, ROH); T.LS.set('garminChk', Date.now());
        if (!f) { state = 'Noch keine Garmin-Daten im Speicherordner (Datei garmin/' + ROH + ' fehlt).'; return false; }
        const raw = JSON.parse(await f.text());
        if (T.data.garmin && T.data.garmin.stand && String(raw.stand || '') <= T.data.garmin.stand) { state = ''; return false; }
        ingest(raw); T.changed(); state = '';
        if (/^#(erholung|heute)?$/.test(location.hash || '#')) T.render();
        return true;
      } catch (e) { console.error(e); state = 'Garmin-Daten nicht lesbar: ' + e.message; return false; }
      finally { busy = null; }
    })();
    return busy;
  }

  /* ---------- Direktabruf über die eigene Weiterleitung (ohne PC) ----------
     Garmin lässt Abrufe aus dem Browser nicht zu. Eine eigene Weiterleitung (Cloudflare Worker, Programm in
     garmin/weiterleitung-worker.js) reicht die Anfragen durch. Schlüssel und Adresse liegen nur auf diesem Gerät. */
  const TOKEN = '/personalapitoken-service/personal-api/personal-api-key/token', RELAY_RE = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.workers\.dev$/;
  const relay = () => String(T.LS.get('garminRelay', '') || '').replace(/\/+$/, ''), gkey = () => T.LS.get('garminKey', '') || '';
  const directOn = () => RELAY_RE.test(relay()) && !!gkey();
  const jwtExp = t => { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp || 0; } catch { return 0; } };
  async function gtoken(fresh) {
    const c = T.LS.get('garminTok', null);
    if (!fresh && c && c.t && c.exp - Date.now() / 1000 > 3600) return c.t;
    let r; try { r = await fetch(relay() + TOKEN, { method: 'POST', headers: { Authorization: 'ApiKey ' + gkey() }, cache: 'no-store' }); } catch { throw new Error('Weiterleitung nicht erreichbar. Adresse und Internetverbindung prüfen.'); }
    if (r.status === 401 || r.status === 403) throw new Error('Garmin lehnt den Schlüssel ab (HTTP ' + r.status + '). Abgelaufen oder gelöscht? Schlüssel neu erstellen und hier eintragen.');
    if (r.status === 429) throw new Error('Garmin meldet zu viele Anfragen. Später erneut versuchen.');
    if (!r.ok) throw new Error('Anmeldung bei Garmin fehlgeschlagen (HTTP ' + r.status + ').');
    const t = (await r.text()).trim(); if (t.split('.').length < 3) throw new Error('Garmin hat kein gültiges Zugriffstoken geliefert.');
    T.LS.set('garminTok', { t, exp: jwtExp(t) || Date.now() / 1000 + 23 * 3600 }); return t;
  }
  /* Einzelabfrage über die Weiterleitung, für die Detaildaten der Einheiten. Liefert null, wenn nichts da ist. */
  async function api(pfad, binaer) {
    if (!directOn()) return null;
    let tok = await gtoken(false), r = await fetch(relay() + pfad, { headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store' });
    if (r.status === 401) { tok = await gtoken(true); r = await fetch(relay() + pfad, { headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store' }); }
    if (r.status === 403) { const e = new Error('Die Weiterleitung lässt diese Abfrage noch nicht zu.'); e.alt = true; throw e; }
    if (r.status === 204 || r.status === 404) return null;
    if (!r.ok) throw new Error('Garmin antwortet mit HTTP ' + r.status + '.');
    if (binaer) return r.arrayBuffer();
    const tx = await r.text(); return tx.trim() ? JSON.parse(tx) : null;
  }
  let dbusy = null;
  function direct(tage = 35, onStep) {
    if (dbusy) return dbusy;
    if (!directOn()) return Promise.resolve(false);
    dbusy = (async () => {
      try {
        tage = Math.max(3, Math.min(365, tage));
        let tok = await gtoken(false), stop = false; const fehler = [], t = today(), von = addDays(t, -(tage - 1)), jobs = [];
        const job = (name, a, b, pfad, opt) => jobs.push({ name, von: a, bis: b, pfad, opt: !!opt }); let alt = false;
        for (let e = t; e >= von;) { let st = addDays(e, -27); if (st < von) st = von;
          job('hrv', st, e, `/hrv-service/hrv/daily/${st}/${e}`); job('schlaf', st, e, `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${st}&endDate=${e}`);
          job('batterie', st, e, `/wellness-service/wellness/bodyBattery/reports/daily?startDate=${st}&endDate=${e}&chunks=12`);
          job('stress', st, e, `/usersummary-service/stats/stress/daily/${st}/${e}`); job('schritte', st, e, `/usersummary-service/stats/steps/daily/${st}/${e}`); job('trinken', st, e, `/usersummary-service/stats/hydration/daily/${st}/${e}`, true); e = addDays(st, -1); }
        job('tage', von, t, `/usersummary-service/v2/dailysummaries?startDate=${von}&endDate=${t}`); job('vo2max', von, t, `/metrics-service/metrics/maxmet/daily/${von}/${t}`);
        const gv = tage > 364 ? addDays(t, -363) : von; job('gewicht', gv, t, `/weight-service/weight/all/${gv}/${t}`);
        job('aktivitaeten', von, t, `/activitylist-service/activities/search/activities?start=0&limit=200&startDate=${von}&endDate=${t}`);
        job('zonen', '', '', '/biometric-service/heartRateZones/v2'); job('profil', '', '', '/userprofile-service/userprofile/settings'); job('fitnessalter', t, t, `/fitnessage-service/fitnessage/v2/${t}`);
        for (let i = 0; i < 3; i++) { const d = addDays(t, -i); job('hrv_tag', d, d, `/hrv-service/hrv/${d}`); job('schlaf_tag', d, d, `/sleep-service/sleep/dailySleep?date=${d}`); job('puls_tag', d, d, `/wellness-service/wellness/dailyHeartRate?date=${d}`); }
        /* Zusatzabfragen: fehlen sie oder lässt die Weiterleitung sie noch nicht zu, gilt der Abruf trotzdem als vollständig */
        const v28 = addDays(t, -27) > von ? addDays(t, -27) : von;
        job('gewichtsziel', von, t, `/goal-service/goal/user/effective/weightgoal/${von}/${t}`, true); job('aktiv_alltag', v28, t, `/wellnessactivity-service/activity/summary/range/${v28}/${t}`, true);
        for (let i = 0; i < 3; i++) { const d = addDays(t, -i); job('spo2_tag', d, d, `/wellness-service/wellness/daily/spo2acclimation/${d}`, true); if (i < 2) job('essen', d, d, `/nutrition-service/food/logs/${d}`, true); }
        let done = 0, renew = null;
        const one = async (j, again) => {
          if (stop) { j.daten = null; return; }
          let r; try { r = await fetch(relay() + j.pfad, { headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store' }); } catch { stop = true; fehler.push(j.name + ': keine Verbindung'); j.daten = null; return; }
          if (r.status === 401 && !again) { renew = renew || gtoken(true); tok = await renew; return one(j, true); }
          if (r.status === 429) { stop = true; fehler.push(j.name + ': zu viele Anfragen (HTTP 429)'); j.daten = null; return; }
          if (r.status === 204 || r.status === 404) { j.daten = null; return; }
          if (j.opt && !r.ok) { if (r.status === 403 && /^\/(goal|nutrition|wellnessactivity)-service\//.test(j.pfad)) alt = true; j.daten = null; return; }
          if (!r.ok) { fehler.push(j.name + ': HTTP ' + r.status); j.daten = null; return; }
          try { const tx = await r.text(); j.daten = tx.trim() ? JSON.parse(tx) : null; } catch { fehler.push(j.name + ': Antwort nicht lesbar'); j.daten = null; }
        };
        let next = 0; const worker = async () => { while (next < jobs.length) { const j = jobs[next++]; await one(j, false); done++; if (onStep) onStep(done, jobs.length); } };
        await Promise.all([0, 1, 2].map(worker));
        if (!jobs.some(j => j.daten != null)) throw new Error(fehler[0] ? 'Kein Abruf möglich (' + fehler[0] + ').' : 'Garmin hat keine Daten geliefert.');
        ingest({ typ: 'trainingsportal-garmin', version: 1, stand: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), von, bis: t, vollstaendig: !fehler.length, fehler, teile: jobs.map(j => ({ name: j.name, von: j.von, bis: j.bis, daten: j.daten })) });
        T.data.garmin.relayAlt = alt || undefined; T.changed(); state = ''; T.LS.set('garminDir', Date.now());
        if (/^#(erholung|heute)?$/.test(location.hash || '#')) T.render();
        return true;
      } catch (e) { console.error(e); state = e.message; T.LS.set('garminDir', Date.now() - 105 * 60000); return false; }
      finally { dbusy = null; }
    })();
    return dbusy;
  }
  /* Selbständig: höchstens alle zwei Stunden, nach einem Fehler frühestens nach 15 Minuten */
  function auto() { if (document.hidden || !directOn() || !navigator.onLine) return; if (Date.now() - (T.LS.get('garminDir', 0) || 0) < 120 * 60000) return; const g = T.data.garmin; if (g && g.stand && Date.now() - new Date(g.stand).getTime() < 120 * 60000) return; direct(35); }
  addEventListener('ta-store-ready', () => setTimeout(async () => { await sync(true); auto(); }, 3500));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) Promise.resolve(sync(false)).then(auto); });
  setTimeout(auto, 6000);

  /* ---------- Auswertung ---------- */
  const days = (n, to) => { const out = [], t = to || today(); for (let i = n - 1; i >= 0; i--) out.push(addDays(t, -i)); return out; };
  const val = (k, f) => { const o = (T.data.garmin && T.data.garmin.tage || {})[k]; return o && o[f] != null ? o[f] : null; };
  const mean = a => { const v = a.filter(x => x != null); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; };
  const latest = (f, back = 3) => { const t = today(); for (let i = 0; i <= back; i++) { const k = addDays(t, -i), v = val(k, f); if (v != null) return { k, v }; } return null; };
  const ST = { BALANCED: ['ausgeglichen', 'ok'], UNBALANCED: ['unausgeglichen', 'warn'], LOW: ['tief', 'warn'], POOR: ['schwach', 'warn'] };
  const TE = { RECOVERY: 'Erholung', BASE: 'Grundlage', AEROBIC_BASE: 'Grundlage', TEMPO: 'Tempo', THRESHOLD: 'Schwelle', LACTATE_THRESHOLD: 'Schwelle', VO2MAX: 'VO2max', ANAEROBIC_CAPACITY: 'Anaerob', SPRINT: 'Sprint', SPEED: 'Schnelligkeit' };

  /* Einordnung nach festen, sichtbaren Regeln. Kein Garmin-Wert und keine Diagnose. */
  function status(day) {
    const t = day || today(), g = T.data.garmin; if (!g || !g.tage) return null;
    const o = g.tage[t] || g.tage[addDays(t, -1)]; if (!o) return null;
    const base = days(28, addDays(t, -1)), flags = [], gut = [];
    const k = g.tage[t] ? t : addDays(t, -1);
    if (o.hrv != null) {
      const u = o.hrvU, m = mean(base.map(x => val(x, 'hrv')));
      if (u != null ? o.hrv < u : (m != null && o.hrv < m * .88)) { let n = 0; for (let i = 0; i < 7; i++) { const kk = addDays(k, -i), v = val(kk, 'hrv'), uu = val(kk, 'hrvU') ?? u; if (v != null && (uu != null ? v < uu : v < m * .88)) n++; else break; } flags.push('HRV ' + o.hrv + ' ms unter dem Normalbereich' + (u != null ? ' (ab ' + u + ')' : '') + (n > 1 ? ', seit ' + n + ' Nächten' : '')); }
      else gut.push('HRV ' + o.hrv + ' ms im Normalbereich');
    }
    if (o.rhr != null) { const m = mean(base.map(x => val(x, 'rhr'))); if (m != null && o.rhr - m >= 5) flags.push('Ruhepuls ' + o.rhr + ', das sind ' + Math.round(o.rhr - m) + ' Schläge über dem Mittel der letzten 4 Wochen'); else if (m != null) gut.push('Ruhepuls ' + o.rhr); }
    if (o.schlaf != null) { const m7 = mean(days(7, k).map(x => val(x, 'schlaf'))); if (o.schlaf < 360) flags.push('Schlaf ' + hm(o.schlaf) + ' h'); else if (m7 != null && m7 < 405) flags.push('Schlaf im Mittel der Woche ' + hm(m7) + ' h'); else gut.push('Schlaf ' + hm(o.schlaf) + ' h'); }
    if (o.bbMax != null && o.bbMax < 55) flags.push('Body Battery lädt nur bis ' + o.bbMax);
    const stufe = flags.length >= 2 ? 2 : flags.length;
    return { tag: k, stufe, titel: ['Erholung unauffällig', 'Erholung leicht eingeschränkt', 'Erholung deutlich eingeschränkt'][stufe], flags, gut,
      rat: ['Training wie geplant.', 'Intensive Einheit nur bei gutem Gefühl, sonst locker beginnen und nach dem Einlaufen entscheiden.', 'Heute keine Laktat- oder Sprinteinheit. Locker oder Ruhetag, intensive Einheit verschieben.'][stufe] };
  }
  /* Kurztext für Chat und Kurzauswertung */
  function summary(day, n = 7) {
    if (!has()) return '';
    const t = day || today(), g = T.data.garmin, rows = [];
    for (const k of days(n, t)) { const o = g.tage[k]; if (!o) continue; const p = [o.hrv != null ? 'HRV ' + o.hrv + (o.hrvSt && ST[o.hrvSt] ? ' (' + ST[o.hrvSt][0] + ')' : '') : '', o.rhr != null ? 'Ruhepuls ' + o.rhr : '', o.schlaf != null ? 'Schlaf ' + hm(o.schlaf) + ' h' + (o.schlafScore != null ? ' Score ' + o.schlafScore : '') : '', o.bbMax != null ? 'Body Battery ' + (o.bbMin ?? '?') + ' bis ' + o.bbMax : '', o.stress != null ? 'Stress ' + o.stress : ''].filter(Boolean); if (p.length) rows.push(fmtDs(k) + ': ' + p.join(', ')); }
    if (!rows.length) return '';
    const s = status(t), o = g.tage[t] || {}, b = o.hrvU != null ? 'HRV-Normalbereich ' + o.hrvU + ' bis ' + o.hrvO + ' ms. ' : '', v = latest('vo2', 30);
    return 'GARMIN (Uhr, Stand ' + (g.stand || '').slice(0, 16).replace('T', ' ') + ' UTC): ' + b + (v ? 'VO2max ' + v.v + '. ' : '') + (s ? 'Einordnung nach Regeln des Portals: ' + s.titel + (s.flags.length ? ' (' + s.flags.join('; ') + ')' : '') + '.' : '') + '\n' + rows.join('\n');
  }
  /* Zusatzwerte von Garmin zu einer Einheit aus intervals.icu (gleicher Tag, Startzeit höchstens 20 min Abstand) */
  function forActivity(a) {
    const g = T.data.garmin; if (!g || !g.akt || !a || !a.start_date_local) return null;
    const day = a.start_date_local.slice(0, 10), tm = s => { const m = /(\d\d):(\d\d)/.exec(s.slice(11)); return m ? +m[1] * 60 + +m[2] : null; }, t0 = tm(a.start_date_local);
    let best = null, bd = 21;
    for (const k of Object.keys(g.akt)) { if (k.slice(0, 10) !== day) continue; const d = Math.abs(tm(k) - t0); if (d < bd) { bd = d; best = g.akt[k]; } }
    return best;
  }
  function activityText(a) {
    const q = forActivity(a); if (!q) return '';
    return 'GARMIN ZUR EINHEIT: ' + [q.te != null ? 'Training Effect aerob ' + q.te + (q.teAn != null ? ', anaerob ' + q.teAn : '') : '', q.teLabel ? 'Hauptnutzen laut Garmin ' + (TE[q.teLabel] || q.teLabel) : '', q.load != null ? 'Garmin-Load ' + q.load : '', q.bb != null ? 'Body Battery ' + q.bb : '', q.gct ? 'Bodenkontaktzeit ' + q.gct + ' ms' : '', q.kad ? 'Kadenz ' + q.kad : '', q.schritt ? 'Schrittlänge ' + q.schritt + ' cm' : '', q.vr ? 'Vertikalverhältnis ' + q.vr + ' %' : '', q.atem ? 'Atemfrequenz ' + q.atem : '', q.ssl ? 'Tempoverlust pro Schritt ' + q.ssl + ' %' : ''].filter(Boolean).join(', ');
  }
  function activityCard(a) {
    const q = forActivity(a); if (!q) return null;
    const zt = q.zonen, zs = zt ? zt.reduce((p, v) => p + v, 0) : 0;
    const items = [kpi(q.te != null ? num(q.te, 1) : '', 'Training Effect aerob'), kpi(q.teAn != null ? num(q.teAn, 1) : '', 'Training Effect anaerob'), kpi(q.teLabel ? (TE[q.teLabel] || q.teLabel.toLowerCase()) : '', 'Hauptnutzen'), kpi(q.load ?? '', 'Garmin-Load'), kpi(q.bb != null ? (q.bb > 0 ? '+' : '') + q.bb : '', 'Body Battery'), kpi(q.vo2 ?? '', 'VO2max'),
      kpi(q.gap ? pace(q.gap) : '', 'Tempo steigungsbereinigt'), kpi(q.kad ?? '', 'Kadenz'), kpi(q.gct ? q.gct + ' ms' : '', 'Bodenkontaktzeit'), kpi(q.bal ? num(q.bal, 1) + ' %' : '', 'Balance links'), kpi(q.schritt ? num(q.schritt / 100, 2) + ' m' : '', 'Schrittlänge'), kpi(q.vo ? num(q.vo, 1) + ' cm' : '', 'Vertikalbewegung'), kpi(q.vr ? num(q.vr, 1) + ' %' : '', 'Vertikalverhältnis'),
      kpi(q.ssl ? num(q.ssl, 1) + ' %' : '', 'Tempoverlust pro Schritt'), kpi(q.atem ?? '', 'Atemfrequenz'), kpi(q.np ? q.np + ' W' : '', 'Normalisierte Leistung'), kpi(q.lt ?? '', 'Schwellenpuls erkannt')].filter(Boolean);
    if (!items.length && !zs) return null;
    return h('div', { class: 'card', style: 'margin-bottom:12px' }, h('div', { class: 'spread' }, h('h2', { style: 'margin:0' }, 'Garmin-Werte'), h('span', { class: 'small muted' }, 'von der Uhr')),
      h('div', { class: 'kpis', style: 'margin-top:10px' }, items),
      zs ? h('p', { class: 'small muted', style: 'margin:10px 0 0' }, 'Zeit in Garmin-Pulszonen 1 bis 5: ' + zt.map(v => Math.round(v / 60) + ' min').join(', ')) : null,
      h('p', { class: 'small muted', style: 'margin:6px 0 0' }, 'Training Effect: 0 bis 5. Ab 3 verbessernd, ab 4 stark fordernd. Der Garmin-Load ist nicht mit dem Load von intervals.icu vergleichbar.'));
  }

  /* ---------- Kachel Startseite ---------- */
  function tile() {
    if (!has()) return null;
    const s = status(); if (!s) return null;
    const o = T.data.garmin.tage[s.tag] || {}, alt = daysBetween(s.tag, today());
    const row = (l, v, sub) => v === '' || v == null ? null : h('div', { class: 'trow' }, h('div', null, l, sub ? h('div', { class: 'small muted' }, sub) : null), h('b', null, v));
    return h('section', { class: 'card tile' }, h('div', { class: 'spread' }, h('span', { class: 'lab' }, 'Erholung'), h('span', { class: 'pill' + (s.stufe ? ' warn' : ' ok') }, ['unauffällig', 'leicht eingeschränkt', 'eingeschränkt'][s.stufe])),
      row('HRV letzte Nacht', o.hrv != null ? o.hrv + ' ms' : '', o.hrvU != null ? 'Normalbereich ' + o.hrvU + ' bis ' + o.hrvO : ''), row('Schlaf', o.schlaf != null ? hm(o.schlaf) + ' h' : '', o.schlafScore != null ? 'Score ' + o.schlafScore : ''), row('Ruhepuls', o.rhr ?? ''), row('Body Battery', o.bbMax != null ? (o.bbAkt != null && !alt ? o.bbAkt + ' von ' + o.bbMax : 'bis ' + o.bbMax) : ''),
      h('p', { class: 'small muted', style: 'margin:8px 0 0' }, s.rat + (alt > 0 ? ' Werte vom ' + fmtDs(s.tag) + '.' : '')),
      h('a', { href: '#erholung', class: 'small' }, 'Erholung im Detail'));
  }

  /* ---------- Ansicht Erholung ---------- */
  let span = 28;
  const bars = (ks, parts, max, title) => h('div', { style: 'display:flex;align-items:flex-end;gap:2px;height:130px' }, ks.map(k => { const vs = parts.map(p => p.v(k) || 0), tot = vs.reduce((a, b) => a + b, 0); return h('div', { style: 'flex:1;min-width:0;display:flex;flex-direction:column;justify-content:flex-end;height:100%', title: title(k, vs, tot) }, parts.map((p, i) => h('div', { style: `height:${vs[i] / max * 100}%;background:${p.c}` }))); }));
  const rangeBars = (ks, lo, hi, c) => h('div', { style: 'display:flex;gap:2px;height:120px' }, ks.map(k => { const a = lo(k), b = hi(k); return h('div', { style: 'flex:1;min-width:0;position:relative;height:100%;background:rgb(255 255 255/.03);border-radius:3px', title: fmtDs(k) + (b != null ? ': ' + (a ?? '?') + ' bis ' + b : ': keine Werte') }, b != null ? h('div', { style: `position:absolute;left:0;right:0;bottom:${a ?? 0}%;height:${Math.max(2, b - (a ?? 0))}%;background:${c};border-radius:3px` }) : null); }));
  const axis = ks => h('div', { class: 'spread small muted', style: 'margin-top:4px' }, h('span', null, fmtDs(ks[0])), h('span', null, fmtDs(ks[ks.length - 1])));
  const box = (title, sub, ...k) => h('div', { class: 'card', style: 'margin-top:12px' }, h('h2', { style: 'margin-top:0' }, title), sub ? h('p', { class: 'muted small' }, sub) : null, k);

  function directCard() {
    const url = h('input', { type: 'url', placeholder: 'https://garmin.ihr-name.workers.dev', value: relay(), autocomplete: 'off' }), key = h('input', { type: 'password', placeholder: gkey() ? 'gespeichert (leer lassen, um ihn zu behalten)' : 'Garmin-Schlüssel', autocomplete: 'off' });
    const msg = h('p', { class: 'small muted', style: 'margin:8px 0 0' }, directOn() ? 'Eingerichtet. Das Portal holt die Werte beim Öffnen selbst, höchstens alle zwei Stunden.' : 'Noch nicht eingerichtet.');
    const run = async tage => { msg.textContent = 'Abruf läuft …'; const ok = await direct(tage, (a, b) => { msg.textContent = 'Abruf läuft, ' + a + ' von ' + b + ' Abfragen …'; }); if (!ok) msg.textContent = 'Abruf fehlgeschlagen: ' + (state || 'unbekannter Fehler'); };
    return h('section', { class: 'card', style: 'margin-top:12px' }, h('h2', { style: 'margin-top:0' }, 'Abruf ohne PC (Handy und PC)'),
      h('p', null, 'Garmin lässt den Abruf aus dem Browser nicht zu. Eine eigene Weiterleitung bei Cloudflare (kostenlos) reicht die Anfragen durch. Sie speichert nichts, der Schlüssel liegt nur auf diesem Gerät. Die Schritte stehen in der Datei WEITERLEITUNG.txt. '), h('p', { class: 'small' }, h('a', { href: 'https://github.com/reistalex0-cpu/sprint-ol-training/blob/main/garmin/weiterleitung-worker.js', target: '_blank', rel: 'noopener' }, 'Aktueller Code der Weiterleitung'), ' · ', h('a', { href: 'https://github.com/reistalex0-cpu/sprint-ol-training/blob/main/garmin/WEITERLEITUNG.txt', target: '_blank', rel: 'noopener' }, 'Anleitung')),
      h('label', null, 'Adresse der Weiterleitung'), url, h('label', { style: 'margin-top:8px' }, 'Garmin-Schlüssel (Persönlicher API-Schlüssel)'), key,
      h('div', { class: 'row', style: 'margin-top:10px;flex-wrap:wrap' },
        h('button', { onclick: async () => { const u = url.value.trim().replace(/\/+$/, ''); if (!RELAY_RE.test(u)) { msg.textContent = 'Die Adresse muss mit https:// beginnen und auf .workers.dev enden.'; return; } if (!key.value.trim() && !gkey()) { msg.textContent = 'Bitte den Garmin-Schlüssel eintragen.'; return; }
          T.LS.set('garminRelay', u); if (key.value.trim()) { T.LS.set('garminKey', key.value.trim()); T.LS.del('garminTok'); key.value = ''; } await run(35); } }, 'Speichern und abrufen'),
        directOn() ? h('button', { class: 'ghost', onclick: () => run(365) }, 'Ein Jahr nachladen') : null,
        gkey() ? h('button', { class: 'ghost', onclick: () => { T.LS.del('garminKey'); T.LS.del('garminTok'); T.toast('Garmin-Schlüssel auf diesem Gerät entfernt'); T.render(); } }, 'Schlüssel entfernen') : null),
      msg, h('p', { class: 'small muted' }, 'Den Schlüssel nur hier oder im Abrufprogramm am PC eintragen, nie in einen Chat oder ein Dokument. Pro Gerät einmal eintragen. Bei Verdacht in Garmin Connect löschen und neu erstellen.'));
  }
  function setup() {
    return h('div', null, directCard(), h('details', { class: 'card', style: 'margin-top:12px' }, h('summary', null, 'Abruf über den PC (Abrufprogramm)'),
      h('p', null, 'Ein kleines Programm auf dem PC holt die Daten und legt sie in den Speicherordner. Der Garmin-Schlüssel bleibt auf dem PC. Es läuft nur, wenn der PC eingeschaltet ist.'),
      h('ol', null,
        h('li', null, 'In Garmin Connect den Schlüssel erstellen: ', h('a', { href: 'https://connect.garmin.com/app/settings/personalApiToken', target: '_blank', rel: 'noopener' }, 'connect.garmin.com, Persönlicher API-Schlüssel'), '. Er wird nur einmal angezeigt.'),
        h('li', null, 'Am PC im Speicherordner den Unterordner ', h('b', null, 'garmin'), ' öffnen und ', h('b', null, 'Garmin-Abruf.cmd'), ' doppelklicken, Schlüssel einfügen.'),
        h('li', null, 'Für den automatischen Abruf alle zwei Stunden einmal ', h('b', null, 'Garmin-automatisch-einrichten.cmd'), ' doppelklicken.'))));
  }

  views.erholung = el => {
    const g = T.data.garmin, t = today();
    const info = h('span', { class: 'muted small' }, has() ? 'Garmin-Daten vom ' + T.fmtDs((g.stand || '').slice(0, 10)) + ' ' + new Date(g.stand).toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit' }) + (g.vollstaendig === false ? ', unvollständig' : '') : (state || 'Noch keine Garmin-Daten.'));
    const head = h('div', { class: 'spread', style: 'flex-wrap:wrap;gap:8px' }, h('h1', { style: 'margin:0' }, 'Erholung'),
      h('div', { class: 'row' }, has() ? [[28, '4 Wochen'], [90, '3 Monate'], [365, '1 Jahr']].map(([n, l]) => h('button', { class: (n === span ? '' : 'ghost ') + 'mini', onclick: () => { span = n; T.render(); } }, l)) : null,
        h('button', { class: 'ghost mini', onclick: async () => { info.textContent = directOn() ? 'Abruf bei Garmin läuft …' : 'Lese Garmin-Daten …'; const ok = directOn() ? await direct(35, (a, b) => { info.textContent = 'Abruf läuft, ' + a + ' von ' + b + ' …'; }) : await sync(true); if (!ok) { info.textContent = state || 'Keine neuen Daten.'; if (!state) T.render(); } } }, directOn() ? 'Jetzt abrufen' : 'Jetzt einlesen')));
    if (!has()) return rc(el, head, h('p', null, info), setup());

    const ks = days(span, t), x = ks.map((k, i) => i), xfmt = v => fmtDs(ks[v]), col = f => ks.map(k => val(k, f));
    const xt = []; ks.forEach((k, i) => { const d = T.parseD(k); if (span <= 31 ? d.getDay() === 1 : d.getDate() === 1) xt.push([i, span <= 31 ? fmtDs(k).slice(3) : ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'][d.getMonth()]]); });
    const s = status(t), o = (s && g.tage[s.tag]) || {}, m28 = f => mean(days(28, addDays(t, -1)).map(k => val(k, f))), d7 = f => mean(days(7, t).map(k => val(k, f)));
    const vo2 = latest('vo2', 60), gew = latest('gewicht', 60), stK = o.hrvSt && ST[o.hrvSt];
    const anyOf = f => col(f).some(v => v != null);

    const top = h('div', { class: 'kpis', style: 'margin:12px 0' },
      kpi(o.hrv != null ? o.hrv + ' ms' : '', 'HRV letzte Nacht' + (stK ? ', ' + stK[0] : '')), kpi(o.hrvW != null ? o.hrvW + ' ms' : '', 'HRV Mittel 7 Tage'), kpi(o.rhr ?? '', 'Ruhepuls' + (m28('rhr') != null ? ', Mittel ' + Math.round(m28('rhr')) : '')),
      kpi(o.schlaf != null ? hm(o.schlaf) + ' h' : '', 'Schlaf' + (o.schlafScore != null ? ', Score ' + o.schlafScore : '')), kpi(o.schlafSoll ? hm(o.schlafSoll) + ' h' : '', 'Schlafbedarf laut Garmin'), kpi(o.bbMax != null ? (o.bbMin ?? '?') + ' bis ' + o.bbMax : '', 'Body Battery'),
      kpi(o.stress ?? '', 'Stress Tagesmittel'), kpi(vo2 ? num(vo2.v, 1) : '', 'VO2max'), kpi(g.fitnessalter ? num(g.fitnessalter.alter, 1) : '', 'Fitnessalter'), kpi(gew ? num(gew.v, 1) + ' kg' : '', 'Gewicht'));
    const verdict = s ? h('div', { class: 'card' }, h('div', { class: 'spread' }, h('h2', { style: 'margin:0' }, s.titel), h('span', { class: 'pill' + (s.stufe ? ' warn' : ' ok') }, fmtDs(s.tag))),
      s.flags.length ? h('ul', null, s.flags.map(f => h('li', null, f))) : null, s.gut.length ? h('p', { class: 'small muted', style: 'margin:8px 0 0' }, s.gut.join(' · ')) : null,
      h('p', { style: 'margin:8px 0 0' }, s.rat), h('p', { class: 'small muted', style: 'margin:6px 0 0' }, 'Einordnung nach festen Regeln des Portals (HRV unter Normalbereich, Ruhepuls 5 Schläge über dem 4-Wochen-Mittel, Schlaf unter 6 h oder Wochenmittel unter 6:45 h, Body Battery unter 55). Kein Garmin-Wert und keine medizinische Aussage.')) : null;

    const hrvBox = anyOf('hrv') ? box('HRV', 'Mittel über Nacht in ms. Die dünnen Linien zeigen den persönlichen Normalbereich laut Garmin.', legend([['#00bfa5', 'Nacht'], ['#7e8ea0', 'Mittel 7 Tage']]),
      lineChart(x, [{ y: col('hrv'), color: '#00bfa5', label: 'HRV', w: 2.2 }, { y: col('hrvW'), color: '#7e8ea0', label: 'Mittel 7 T', w: 1.4 }, { y: col('hrvU'), color: 'rgb(255 255 255/.28)', label: 'Normal ab', w: 1 }, { y: col('hrvO'), color: 'rgb(255 255 255/.28)', label: 'bis', w: 1 }], { xticks: xt, xfmt, h: 190, label: 'Verlauf HRV' })) : null;
    const rhrBox = anyOf('rhr') ? box('Ruhepuls', null, lineChart(x, [{ y: col('rhr'), color: '#ff6b6b', label: 'Ruhepuls', w: 2 }], { xticks: xt, xfmt, h: 140, label: 'Verlauf Ruhepuls' })) : null;
    const mxS = Math.max(480, ...col('schlaf').map(v => (v || 0) + 30));
    const sleepBox = anyOf('schlaf') ? box('Schlaf', 'Mittel 7 Tage: ' + (d7('schlaf') != null ? hm(d7('schlaf')) + ' h' : 'keine Werte') + (d7('schlafScore') != null ? ', Score ' + Math.round(d7('schlafScore')) : '') + '.', legend([['#3949ab', 'Tief'], ['#64b5f6', 'Leicht'], ['#ba68c8', 'REM'], ['#8d6e63', 'Wach']]),
      bars(ks, [{ v: k => val(k, 'wach'), c: '#8d6e63' }, { v: k => val(k, 'rem'), c: '#ba68c8' }, { v: k => val(k, 'leicht') ?? (val(k, 'tief') == null ? val(k, 'schlaf') : null), c: '#64b5f6' }, { v: k => val(k, 'tief'), c: '#3949ab' }], mxS,
        (k, vs) => fmtDs(k) + (val(k, 'schlaf') != null ? ': ' + hm(val(k, 'schlaf')) + ' h (tief ' + hm(vs[3]) + ', leicht ' + hm(vs[2]) + ', REM ' + hm(vs[1]) + ', wach ' + hm(vs[0]) + ')' + (val(k, 'bett') ? ', ' + val(k, 'bett') + ' bis ' + val(k, 'auf') : '') + (val(k, 'schlafScore') != null ? ', Score ' + val(k, 'schlafScore') : '') : ': keine Werte')), axis(ks),
      anyOf('schlafScore') ? lineChart(x, [{ y: col('schlafScore'), color: '#64b5f6', label: 'Schlaf-Score', w: 1.8 }], { xticks: xt, xfmt, h: 110, min: 0, max: 100, label: 'Verlauf Schlaf-Score' }) : null) : null;
    const bbBox = anyOf('bbMax') ? box('Body Battery', 'Tiefster und höchster Stand pro Tag (0 bis 100).', rangeBars(ks, k => val(k, 'bbMin'), k => val(k, 'bbMax'), '#42a5f5'), axis(ks)) : null;
    const stressBox = anyOf('stress') ? box('Stress', 'Tagesmittel laut Garmin (0 bis 100) und Minuten mit hohem Stress.', lineChart(x, [{ y: col('stress'), color: '#ffb74d', label: 'Stress', w: 2 }, { y: col('stressHoch'), color: '#ef5350', label: 'hoch (min)', w: 1.2 }], { xticks: xt, xfmt, h: 140, min: 0, label: 'Verlauf Stress' })) : null;
    const vo2Box = col('vo2').filter(v => v != null).length > 1 ? box('VO2max', 'Schätzung der Uhr aus den Läufen.', lineChart(x, [{ y: fill(col('vo2')), color: '#ead9bf', label: 'VO2max', w: 2, fmt: v => num(v, 1) }], { xticks: xt, xfmt, h: 130, label: 'Verlauf VO2max' })) : null;
    const gz = g.gewichtsziel, gzT = gz ? 'Ziel in Garmin: ' + (gz.kg ? num(gz.kg, 1) + ' kg' : '') + (gz.von && gz.bis ? ' (Bereich ' + num(gz.von, 1) + ' bis ' + num(gz.bis, 1) + ' kg)' : '') + '.' : null;
    const gewBox = col('gewicht').filter(v => v != null).length > 1 ? box('Gewicht', gzT, lineChart(x, [{ y: fill(col('gewicht')), color: '#c9a48d', label: 'kg', w: 2, fmt: v => num(v, 1) }], { xticks: xt, xfmt, h: 120, label: 'Verlauf Gewicht' })) : null;
    const actBox = anyOf('schritte') || anyOf('intMin') ? box('Alltag', 'Mittel 7 Tage: ' + [d7('schritte') != null ? Math.round(d7('schritte')).toLocaleString('de-CH') + ' Schritte' : '', d7('kcalAktiv') != null ? Math.round(d7('kcalAktiv')) + ' kcal aktiv' : '', d7('atem') != null ? 'Atemfrequenz ' + num(d7('atem'), 1) : '', d7('spo2') != null ? 'SpO2 ' + Math.round(d7('spo2')) + ' %' : '', o.spo2Tief != null ? 'tiefster SpO2 ' + o.spo2Tief + ' %' : ''].filter(Boolean).join(', ') + '.',
      lineChart(x, [{ y: col('schritte'), color: '#81c784', label: 'Schritte', w: 1.8 }], { xticks: xt, xfmt, h: 120, min: 0, label: 'Verlauf Schritte' })) : null;

    const foodBox = anyOf('trink') || anyOf('essKcal') ? box('Trinken und Ernährung', 'Nur Tage mit Einträgen in Garmin Connect.' + (d7('trink') != null ? ' Mittel 7 Tage: ' + num(d7('trink') / 1000, 1) + ' l.' : ''),
      anyOf('trink') ? lineChart(x, [{ y: col('trink').map(v => v == null ? null : v / 1000), color: '#4fc3f7', label: 'Trinkmenge l', w: 2, fmt: v => num(v, 1) }, { y: col('trinkZiel').map(v => v == null ? null : v / 1000), color: 'rgb(255 255 255/.3)', label: 'Ziel l', w: 1, fmt: v => num(v, 1) }], { xticks: xt, xfmt, h: 120, min: 0, label: 'Verlauf Trinkmenge' }) : null,
      o.essKcal != null ? h('div', { class: 'kpis', style: 'margin-top:8px' }, kpi(o.essKcal + ' kcal', 'Gegessen' + (o.essZiel ? ', Ziel ' + o.essZiel : '')), kpi(o.essKh != null ? o.essKh + ' g' : '', 'Kohlenhydrate'), kpi(o.essEiw != null ? o.essEiw + ' g' : '', 'Eiweiss'), kpi(o.essFett != null ? o.essFett + ' g' : '', 'Fett')) : null) : null;
    const WA = (g.wellAkt || []).slice(-8).reverse(), waBox = WA.length ? box('Weitere Aufzeichnungen', 'Von der Uhr erfasste Alltagsaktivitäten der letzten vier Wochen.',
      h('ul', { style: 'margin:0;padding-left:18px' }, WA.map(q => h('li', null, [fmtDs(q.tag), q.name || q.typ || 'Aufzeichnung', q.min ? q.min + ' min' : '', q.puls ? 'Ø Puls ' + q.puls : '', q.stress != null ? 'Stress ' + q.stress : '', q.atem ? 'Atemfrequenz ' + num(q.atem, 1) : ''].filter(Boolean).join(' · '))))) : null;
    const altBox = g.relayAlt ? h('div', { class: 'card', style: 'margin-bottom:12px' }, h('p', { style: 'margin:0' }, 'Die Weiterleitung bei Cloudflare ist auf einem älteren Stand. Für Detaildaten der Einheiten, Gewichtsziel und Ernährung den Code dort einmal durch die aktuelle Datei weiterleitung-worker.js ersetzen (Anleitung unter «Einrichtung und Abruf»).')) : null;

    /* Verlauf innerhalb des letzten Tages mit Werten */
    const dk = Object.keys(g.detail || {}).sort().reverse(), dKey = dk.find(k => g.detail[k].hf || g.detail[k].bb), nKey = dk.find(k => g.detail[k].hrv), D = dKey ? g.detail[dKey] : null;
    const dayBox = D ? box('Tagesverlauf ' + fmtD(dKey), null,
      D.hf ? h('div', null, h('p', { class: 'small', style: 'margin:0 0 2px;font-weight:600' }, 'Puls'), lineChart(D.hf.map(p => p[0]), [{ y: D.hf.map(p => p[1]), color: '#ff6b6b', label: 'Puls', w: 1.5 }], { xfmt: v => clock(v), xticks: [0, 6, 12, 18].map(hh => [hh * 60, String(hh).padStart(2, '0') + ':00']), h: 140, label: 'Puls über den Tag' })) : null,
      D.bb && D.bb.length > 1 ? h('div', null, h('p', { class: 'small', style: 'margin:8px 0 2px;font-weight:600' }, 'Body Battery'), lineChart(D.bb.map(p => p[0]), [{ y: D.bb.map(p => p[1]), color: '#42a5f5', label: 'Body Battery', w: 1.8, fill: true }], { xfmt: v => clock(v), xticks: [0, 6, 12, 18].map(hh => [hh * 60, String(hh).padStart(2, '0') + ':00']), h: 120, min: 0, max: 100, label: 'Body Battery über den Tag' })) : null) : null;
    const N = nKey ? g.detail[nKey].hrv : null;
    const nightBox = N && N.length > 3 ? box('HRV in der Nacht auf ' + fmtD(nKey), 'Messwerte alle fünf Minuten.', lineChart(N.map((p, i) => i), [{ y: N.map(p => p[1]), color: '#00bfa5', label: 'HRV', w: 1.6 }], { xfmt: v => N[v][0], xticks: N.map((p, i) => [i, p[0]]).filter((q, i) => i % Math.ceil(N.length / 6) === 0), h: 130, label: 'HRV über die Nacht' })) : null;

    const w = T.data.werte || {}, zo = g.zonen.find(q => q.sport === 'RUNNING') || g.zonen.find(q => q.sport === 'DEFAULT') || g.zonen[0];
    const zoneBox = zo ? box('Pulszonen in Garmin', 'Zum Abgleich mit den Werten im Portal' + (w.schwellePuls ? ' (Schwellenpuls ' + w.schwellePuls + (w.hfMax ? ', HFmax ' + w.hfMax : '') + ')' : '') + '. Weichen Schwelle oder Maximum ab, zeigen Uhr und Portal verschiedene Zonen.',
      h('div', { class: 'kpis' }, zo.z.map((v, i) => kpi(v != null ? v + (zo.z[i + 1] != null ? ' bis ' + (zo.z[i + 1] - 1) : ' bis ' + (zo.max || '')) : '', 'Zone ' + (i + 1))), kpi(zo.schwelle ?? '', 'Schwellenpuls'), kpi(zo.max ?? '', 'HFmax'), kpi(zo.ruhe ?? '', 'Ruhepuls'))) : null;
    const hint = (g.hinweise || []).length ? h('p', { class: 'small muted', style: 'margin-top:12px' }, 'Hinweise aus dem letzten Abruf: ' + g.hinweise.join('; ')) : null;
    const old = g.stand && Date.now() - Date.parse(g.stand) > 36 * 3600e3 ? h('div', { class: 'card', style: 'margin-bottom:12px' }, h('p', { style: 'margin:0' }, directOn() ? 'Die Garmin-Daten sind älter als 36 Stunden. «Jetzt abrufen» holt den aktuellen Stand, sofern die Uhr mit Garmin Connect synchronisiert hat.' : 'Die Garmin-Daten sind älter als 36 Stunden. Unter «Einrichtung und Abruf» den Abruf ohne PC einrichten oder am PC Garmin-Abruf.cmd starten.')) : null;

    rc(el, head, h('p', { style: 'margin:6px 0 0' }, info), old, altBox, top, verdict, h('div', { class: 'grid', style: 'align-items:start' }, hrvBox, rhrBox), sleepBox, h('div', { class: 'grid', style: 'align-items:start' }, bbBox, stressBox), dayBox, nightBox, h('div', { class: 'grid', style: 'align-items:start' }, vo2Box, gewBox), actBox, foodBox, waBox, zoneBox, hint,
      h('details', { style: 'margin-top:16px' }, h('summary', null, 'Einrichtung und Abruf'), setup()),
      h('p', { class: 'muted small', style: 'margin-top:12px' }, 'Quelle: Garmin Connect Personal API, eigene Daten, nur lesend.'));
  };
  /* Lücken für seltene Messwerte (VO2max, Gewicht) mit dem letzten Wert füllen, damit eine Linie entsteht */
  function fill(a) { let last = null; return a.map(v => (v != null ? (last = v) : last)); }

  T.garmin = { ingest, sync, direct, directOn, api, has, status, summary, forActivity, activityText, activityCard, tile, get state() { return state; } };
  dispatchEvent(new Event('ta-garmin-ready'));
})();
