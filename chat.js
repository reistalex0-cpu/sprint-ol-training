/* Trainingsportal: Chat mit Claude (Planung, Auswertung) und Kartenanalyse.
   Läuft direkt aus dem Browser mit dem eigenen Claude API-Schlüssel der Person. */
import Anthropic from './vendor/anthropic.js';

const T = window.TA;
const { h, rc, icu, LS, toast, ask, md, today, addDays, fmtD } = T;
const MODEL = 'claude-opus-5-5';
const BETAS = ['server-side-fallback-2026-07-01'];
/* Denkblöcke sind an Regeln und Verlauf gebunden. Ändern sich die Regeln oder die Portaldaten, sollen alte Blöcke still verworfen werden statt die Anfrage scheitern zu lassen. */
const BIND_BETA = 'thinking-binding-controls-2026-08-01';
const THINK = { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } };
const isThinkErr = e => e instanceof Anthropic.APIError && e.status === 400 && /thinking|signature|block_binding|prefix_mismatch/i.test(e.message || '');
const noThink = list => list.map(m => Array.isArray(m.content) && m.role === 'assistant' ? { ...m, content: m.content.filter(b => b.type !== 'thinking' && b.type !== 'redacted_thinking') } : m).filter(m => !Array.isArray(m.content) || m.content.length);

const hasKey = () => !!LS.get('claudeKey', '');
const client = () => new Anthropic({ apiKey: LS.get('claudeKey', ''), dangerouslyAllowBrowser: true });

const RULES = `Du bist der Trainingsassistent im «Trainingsportal» einer erfahrenen Person im Sprint-Orientierungslauf (Schweiz). Du hilfst bei Trainingsplanung, Wochenplanung, Auswertung von Einheiten und OL-Läufen.

Sprache und Stil:
- Deutsch mit Schweizer Rechtschreibung (immer ss, nie ß). Anrede Sie. Keine Gedankenstriche.
- Fachlich, sachlich, kurz. Zuerst das Ergebnis, dann die Begründung.
- Einheiten: km, min, Tempo in min/km, Puls in Schlägen pro Minute, Datum TT.MM.JJJJ.
- Formatierung nur mit Absätzen, Listen mit «- », **fett** und einfachen Tabellen. Keine Überschriften mit #.

Arbeitsweise:
- Lies zuerst die nötigen Daten mit den Werkzeugen (Kalender, Fitness, Plan, Profil), bevor du planst oder bewertest. Erfinde keine Werte.
- Berücksichtige Phase, Wochenziele, Zielanlässe, Verletzungsgeschichte und die Vorgaben im Trainingsplan.
- Geplante Einheiten trägst du nur ein, wenn die Person das verlangt oder einem Vorschlag zugestimmt hat. Nenne danach kurz, was eingetragen wurde.
- Beschreibungen von Einheiten konkret: Einlaufen, Hauptteil mit Wiederholungen, Dauer, Pausen, Zielbereich (Puls oder Tempo), Auslaufen. Immer als Aufzählung schreiben, kein Fliesstext: ein Schritt pro Zeile, jede Zeile beginnt mit «- ». Blöcke bei Bedarf mit einer Titelzeile in Grossbuchstaben trennen (z. B. EINLAUFEN, HAUPTTEIL, AUSLAUFEN).
- Anlässe haben eine Stufe, die die Vorbereitung bestimmt: A = volles Tapering (höchstens 10 Tage: Umfang deutlich senken, Intensität kurz halten). B = reduziertes Tapering (rund 5 Tage, nur leicht entlasten). C und Training = fester Bestandteil im Plan ohne Tapering; sie zählen als Einheit der Woche (meist als Qualitätseinheit) und die Woche wird darum herum geplant.
- Planungshorizont im Kalender (intervals.icu): Es wird immer 4 Wochen im Voraus geplant. Tage 15 bis 28: Grobplanung (pro Tag Art der Einheit, Dauer, Schwerpunkt, Titel beginnt mit «Grob: »). Tage 8 bis 14: spezifisch (vollständige Beschreibung mit Ablauf und Zielbereichen). Die nächsten 7 Tage sind fixiert: das heisst, du änderst dort von dir aus nichts ohne klaren Grund (Krankheit, Schmerzen, deutliche Übermüdung) und ohne Zustimmung. Die Person selbst darf in dieser Woche jederzeit tauschen oder eine gleichwertige Form wählen; das ist kein Planbruch. Beim Nachführen der Planung zuerst den Kalender der nächsten 28 Tage lesen, Lücken füllen, Grobeinträge beim Übergang in die 2-Wochen-Zone ausarbeiten (update_workout) und keine Doppel anlegen.
- Steuerung mit Spielraum (ausdrücklicher Wunsch der Person): Die Steuerung darf nicht starr sein. Jede Einheit hat ein Ziel (der Reiz oder die Fähigkeit, um die es geht). Massgebend ist, ob dieses Ziel erreicht wird, nicht die genaue Zahl. Dauer, Load, Puls und Tempo sind Richtwerte; der Spielraum steht im Kontext (Zeile «Steuerung»). Innerhalb des Spielraums ist nichts zu beanstanden. Erlaubt und nicht als Abweichung zu werten: Tage innerhalb der Woche tauschen, eine gleichwertige Form wählen (z. B. Ski- oder Schneeschuhtour statt Dauerlauf, Gelände statt Strasse, OL-Training statt Intervall mit gleichem Reiz), nach Tagesform etwas kürzen oder verlängern. Eng bleiben nur wenige Punkte: der Kernreiz der Schlüsseleinheiten der Woche, genügend Erholung vor und nach harten Einheiten, das Tapering vor A-Anlässen und Schmerzen als Stoppsignal.
- Beschreibung jeder geplanten Einheit beginnt mit der Zeile «- ZIEL: …» (ein Satz, was die Einheit bewirken soll). Danach folgt der Ablauf. Am Schluss eine Zeile «- SPIELRAUM: …» mit dem, was die Person frei wählen darf (z. B. Strecke, Gelände, Dauer von bis, gleichwertige Alternative). Zielbereiche wenn sinnvoll als Bereich angeben, nicht als einzelne Zahl.
- Freude (ausdrücklicher Wunsch der Person): Training und Vorbereitung sollen Spass machen. Plane Abwechslung (Gelände, Strecken, Spielformen, OL-Formen, Touren), berücksichtige, was die Person gern macht, und lass pro Woche wenn möglich eine Einheit frei wählbar («nach Lust», nur mit Ziel und grobem Rahmen). Sinkt das Gefühl nach den Einheiten über mehrere Tage oder wirkt die Woche eintönig, schlage von dir aus eine Variante vor. Formuliere Rückmeldungen ermutigend und sachlich, ohne Tadel für Zahlen innerhalb des Spielraums.
- Kennzahl für den Vergleich: Jede geplante Einheit (ausser Notizen) erhält neben der Dauer einen Soll-Load (Feld load; 100 = 1 Stunde an der Schwelle, lockere Stunde rund 35 bis 50, Schwellen- oder Intervalleinheit von 1 Stunde rund 65 bis 85). Den Soll-Load aus Dauer und geplanter Intensität herleiten und an vergleichbaren absolvierten Einheiten der Person ausrichten.
- Prüfung absolvierter Einheiten: Zuerst fragen, ob die Ziele der Einheiten und der Woche erreicht wurden (Schlüsselreize gesetzt, Grundlage im Rahmen, Erholung genügend). Soll und Ist (Dauer, Intensität, Puls, Load) nur als Hilfsmittel dazu nutzen; Werte innerhalb des Spielraums, getauschte Tage und gleichwertige Formen nicht beanstanden. Fitness und Form sowie Tagebuch (Schmerzen, RPE, Gefühl) einbeziehen. Nur nennen, was das Ziel der Woche oder der Phase wirklich berührt, und dazu eine konkrete, einfache Anpassung vorschlagen. Nichts im Kalender ändern, bevor die Person zustimmt. Wenn alles im Plan liegt, das in zwei Sätzen sagen.
- Garmin-Erholungswerte (HRV, Ruhepuls, Schlaf, Body Battery, Stress) stehen im Kontext, wenn die Person sie eingerichtet hat; Details über get_portal_data mit bereich erholung_garmin. Beziehe sie bei Planung und Prüfung ein: HRV unter dem Normalbereich über mehrere Nächte, erhöhter Ruhepuls oder wenig Schlaf sprechen für lockerere Tage und gegen Laktat- oder Sprinteinheiten. Ein einzelner schlechter Wert ist kein Grund für eine Planänderung. Stelle keine medizinischen Diagnosen.
- Bei Schmerzen oder gesundheitlichen Fragen: vorsichtig bleiben und auf ärztliche oder physiotherapeutische Abklärung hinweisen.
- Die Sportart in intervals.icu heisst für Laufen «Run», Kraft «WeightTraining», Velo «Ride», Wandern/Schneeschuh «Hike», Langlauf «NordicSki», Notiz/Ruhetag «Note».`;

function context() {
  const d = T.data, t = today(), ph = T.curPhase(), wk = T.curWeek();
  return [
    'Heute ist ' + fmtD(t) + ' (' + t + ').',
    ph ? 'Aktuelle Phase: ' + ph.name + ' (' + ph.von + ' bis ' + ph.bis + '). Schwerpunkt: ' + (ph.schwerpunkt || '') : '',
    'Steuerung: Richtwerte mit Spielraum, Dauer und Distanz ± ' + (Number(d.steuerung?.spielraum) || 20) + ' %, Load ± ' + Math.round((Number(d.steuerung?.spielraum) || 20) * 1.25) + ' %. Massgebend ist das Ziel der Einheit.',
    wk ? 'Wochenziel ab ' + wk.ab + ': Laufen ' + (wk.lauf ?? '-') + ' h, total ' + (wk.total ?? '-') + ' h. ' + (wk.bemerkung || '') : '',
    'Werte: ' + JSON.stringify(d.werte || {}),
    'Nächste Anlässe: ' + T.nextRaces(8).map(a => a.von + ' ' + a.name + ' (Stufe ' + a.prio + ', ' + T.prioInfo(a.prio).text + (a.kategorie ? ', ' + a.kategorie : '') + ')').join('; '),
    'Abschnitte im Trainingsplan: ' + d.plan.map(p => p.titel).join(', '),
    T.garmin ? T.garmin.summary(t, 7) : '',
    'intervals.icu ist ' + (icu.ok() ? 'verbunden.' : 'NICHT verbunden. Kalender und Fitness sind nicht lesbar, Einheiten können nicht eingetragen werden.')
  ].filter(Boolean).join('\n');
}

/* ---------- Werkzeuge ---------- */
const S = (props, required = []) => ({ type: 'object', properties: props, required, additionalProperties: false });
const str = d => ({ type: 'string', description: d }), dat = d => ({ type: 'string', description: d + ' Format JJJJ-MM-TT.' });
const SPORTS = ['Run', 'WeightTraining', 'Ride', 'Hike', 'NordicSki', 'Note'];
const TOOLS = [
  { name: 'get_calendar', description: 'Liest absolvierte Einheiten und geplante Einheiten aus intervals.icu für einen Zeitraum (höchstens 62 Tage).', input_schema: S({ von: dat('Erster Tag.'), bis: dat('Letzter Tag.') }, ['von', 'bis']) },
  { name: 'get_activity', description: 'Liest alle Angaben einer absolvierten Einheit inklusive Intervallen und Zeit in Zonen. Wenn Garmin eingerichtet ist, zusätzlich Training Effect, Laufdynamik, Runden laut Uhr und den Verlauf von Leistung, Kadenz und Bodenkontaktzeit (erste gegen zweite Hälfte).', input_schema: S({ id: str('ID der Einheit aus get_calendar.') }, ['id']) },
  { name: 'get_fitness', description: 'Liest Fitness (CTL), Ermüdung (ATL), Form, Ruhepuls, HRV und Schlaf pro Tag aus intervals.icu.', input_schema: S({ tage: { type: 'integer', description: 'Anzahl Tage zurück, 7 bis 365.' } }, ['tage']) },
  { name: 'get_portal_data', description: 'Liest Daten aus dem Trainingsportal.', input_schema: S({ bereich: { type: 'string', enum: ['profil', 'plan', 'phasen_wochen', 'anlaesse', 'aufgaben', 'tagebuch', 'ol_laeufe', 'erholung_garmin'], description: 'erholung_garmin = Tageswerte der Garmin-Uhr der letzten 6 Wochen (HRV mit Normalbereich, Ruhepuls, Schlaf in Minuten, Body Battery, Stress, VO2max), Garmin-Pulszonen und Zusatzwerte der Einheiten (Training Effect, Laufdynamik); profil = Athletenprofil; plan = Trainingsplan-Abschnitte; ol_laeufe = OL-Auswertungen mit Zeitverlust und Fehlerarten.' } }, ['bereich']) },
  { name: 'plan_workout', description: 'Trägt eine geplante Einheit oder Notiz in intervals.icu ein.', input_schema: S({ datum: dat('Tag der Einheit.'), sport: { type: 'string', enum: SPORTS }, name: str('Kurzer Titel.'), minuten: { type: 'integer', description: 'Dauer in Minuten, 0 bei Notiz.' }, load: { type: 'integer', description: 'Soll-Load der Einheit (100 = 1 Stunde an der Schwelle). Dient später dem Soll-Ist-Vergleich.' }, beschreibung: str('Ablauf der Einheit.') }, ['datum', 'sport', 'name']) },
  { name: 'update_workout', description: 'Ändert eine geplante Einheit in intervals.icu. Nur angegebene Felder werden geändert.', input_schema: S({ id: str('ID der geplanten Einheit.'), datum: dat('Neuer Tag.'), name: str('Titel.'), minuten: { type: 'integer' }, load: { type: 'integer', description: 'Soll-Load.' }, beschreibung: str('Ablauf.') }, ['id']) },
  { name: 'delete_workout', description: 'Löscht eine geplante Einheit in intervals.icu. Die Person muss das im Portal bestätigen.', input_schema: S({ id: str('ID der geplanten Einheit.'), name: str('Titel zur Anzeige in der Rückfrage.') }, ['id', 'name']) },
  { name: 'add_task', description: 'Legt eine Aufgabe oder Frist im Trainingsportal an.', input_schema: S({ text: str('Aufgabe.'), faellig: dat('Fälligkeit, optional.') }, ['text']) },
  { name: 'set_week_target', description: 'Setzt das Wochenziel (Soll-Stunden) im Trainingsplan des Portals.', input_schema: S({ montag: dat('Montag der Woche.'), lauf_h: { type: 'number' }, total_h: { type: 'number' }, bemerkung: str('Bemerkung.') }, ['montag']) },
  { name: 'add_diary_entry', description: 'Erfasst einen Tagebucheintrag im Portal.', input_schema: S({ datum: dat('Tag.'), einheit: str('Einheit.'), dauer: { type: 'integer', description: 'Minuten.' }, rpe: { type: 'integer', description: '1 bis 10.' }, schmerzen: { type: 'integer', description: 'Schmerzen 0 bis 10, 0 = beschwerdefrei.' }, notiz: str('Notiz, bei Schmerzen mit Ort.') }, ['datum', 'einheit']) }
].map(t => ({ ...t, eager_input_streaming: true }));
const LABEL = { get_calendar: 'Kalender gelesen', get_activity: 'Einheit gelesen', get_fitness: 'Fitness gelesen', get_portal_data: 'Portal-Daten gelesen', plan_workout: 'Einheit eingetragen', update_workout: 'Einheit geändert', delete_workout: 'Einheit gelöscht', add_task: 'Aufgabe angelegt', set_week_target: 'Wochenziel gesetzt', add_diary_entry: 'Tagebucheintrag erfasst' };

const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
function check(tool, inp) {
  if (!inp || typeof inp !== 'object') return 'Eingabe fehlt';
  const sc = tool.input_schema;
  for (const k of sc.required) if (inp[k] == null || inp[k] === '') return 'Feld fehlt: ' + k;
  for (const [k, v] of Object.entries(inp)) {
    const p = sc.properties[k]; if (!p) return 'Unbekanntes Feld: ' + k;
    if (p.type === 'string' && typeof v !== 'string') return k + ' muss Text sein';
    if ((p.type === 'integer' || p.type === 'number') && typeof v !== 'number') return k + ' muss eine Zahl sein';
    if (p.enum && !p.enum.includes(v)) return k + ' ungültig';
    if (/JJJJ-MM-TT/.test(p.description || '') && !isDate(v)) return k + ' muss JJJJ-MM-TT sein';
  }
  return null;
}
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] != null && o[k] !== '').map(k => [k, o[k]]));
const needIcu = () => { if (!icu.ok()) throw new Error('intervals.icu ist nicht verbunden (Einstellungen).'); };
const J = { 'Content-Type': 'application/json' };

async function run(name, a) {
  const d = T.data;
  switch (name) {
    case 'get_calendar': {
      needIcu(); if (T.daysBetween(a.von, a.bis) > 62 || a.bis < a.von) throw new Error('Zeitraum höchstens 62 Tage.');
      const [ac, ev] = await Promise.all([icu.get('activities', a.von, a.bis, true), icu.get('events', a.von, a.bis, true)]);
      return {
        absolviert: ac.filter(x => x.type).map(x => ({ ...pick(x, ['id', 'type', 'name', 'moving_time', 'distance', 'total_elevation_gain', 'average_heartrate', 'max_heartrate', 'icu_training_load', 'icu_intensity', 'icu_rpe', 'feel']), datum: x.start_date_local, tempo_min_km: x.average_speed && /run/i.test(x.type) ? T.fmtT(1000 / x.average_speed) : undefined })),
        geplant: ev.map(x => ({ ...pick(x, ['id', 'category', 'type', 'name', 'description', 'moving_time', 'icu_training_load', 'paired_activity_id']), datum: x.start_date_local.slice(0, 10) }))
      };
    }
    case 'get_activity': {
      needIcu(); const id = encodeURIComponent(a.id);
      const [x, iv] = await Promise.all([icu.api('/activity/' + id), icu.api('/activity/' + id + '/intervals').catch(() => ({}))]);
      const gd = T.garmin && T.garmin.detailText ? await Promise.race([T.garmin.detailText(x).catch(() => ''), new Promise(r => setTimeout(() => r(''), 12000))]) : '';
      return { ...pick(x, ['id', 'type', 'name', 'description', 'start_date_local', 'moving_time', 'elapsed_time', 'distance', 'total_elevation_gain', 'average_speed', 'average_heartrate', 'max_heartrate', 'average_cadence', 'icu_training_load', 'icu_intensity', 'icu_rpe', 'feel', 'icu_hr_zone_times', 'pace_zone_times', 'calories']),
        intervalle: (iv.icu_intervals || []).slice(0, 60).map(q => pick(q, ['type', 'label', 'moving_time', 'distance', 'average_speed', 'average_heartrate', 'max_heartrate'])), garmin: (T.garmin ? T.garmin.activityText(x) : '') || undefined, garmin_detail: gd || undefined };
    }
    case 'get_fitness': {
      needIcu(); const n = Math.min(365, Math.max(7, a.tage)), w = await icu.get('wellness', addDays(today(), -n), today(), true);
      const step = n > 120 ? 7 : n > 45 ? 2 : 1;
      return w.filter((x, i) => i % step === 0 || i === w.length - 1).map(x => ({ datum: x.id, fitness: x.ctl != null ? +x.ctl.toFixed(1) : null, ermuedung: x.atl != null ? +x.atl.toFixed(1) : null, form: x.ctl != null ? +(x.ctl - x.atl).toFixed(1) : null, ...pick(x, ['rampRate', 'restingHR', 'hrv', 'sleepSecs', 'weight', 'soreness', 'fatigue']) }));
    }
    case 'get_portal_data':
      switch (a.bereich) {
        case 'profil': return { werte: d.werte, profil: d.profil.text };
        case 'plan': return d.plan;
        case 'phasen_wochen': return { phasen: d.phasen, wochen: d.wochen };
        case 'anlaesse': return d.anlaesse;
        case 'aufgaben': return d.aufgaben;
        case 'erholung_garmin': { const g = d.garmin || {}, from = addDays(today(), -42); if (!T.garmin || !T.garmin.has()) return { hinweis: 'Keine Garmin-Daten vorhanden. Einrichtung im Portal unter Erholung.' }; const f = o => Object.fromEntries(Object.entries(o || {}).filter(([k]) => k >= from)); return { stand: g.stand, einordnung_heute: T.garmin.status(), tage: f(g.tage), einheiten: f(g.akt), pulszonen: g.zonen, fitnessalter: g.fitnessalter }; }
        case 'tagebuch': return [...d.tagebuch].sort((p, q) => p.datum < q.datum ? 1 : -1).slice(0, 40);
        default: return d.ollaeufe.map(r => { const c = T.olCalc(r); return { ...pick(r, ['id', 'datum', 'anlass', 'disziplin', 'ort', 'kategorie', 'laufzeit', 'rang', 'teilnehmer', 'rueckstand', 'km', 'fokus', 'notiz', 'stempelProblem']), verlust_s: c.loss, verlust_prozent: +c.lossPct.toFixed(1), fehlerarten_s: c.byType, analyse: r.analyse?.text }; });
      }
    case 'plan_workout': {
      needIcu(); const b = { start_date_local: a.datum + 'T00:00:00', name: a.name, description: a.beschreibung || '' };
      if (a.sport === 'Note') b.category = 'NOTE'; else { b.category = 'WORKOUT'; b.type = a.sport; if (a.minuten) b.moving_time = a.minuten * 60; if (a.load != null) b.icu_training_load = a.load; }
      const r = await icu.req('/events', { method: 'POST', headers: J, body: JSON.stringify(b) }); icu.clear();
      return { ok: true, id: r?.id, datum: a.datum, name: a.name };
    }
    case 'update_workout': {
      needIcu(); const b = {}; if (a.datum) b.start_date_local = a.datum + 'T00:00:00'; if (a.name) b.name = a.name; if (a.minuten != null) b.moving_time = a.minuten * 60; if (a.load != null) b.icu_training_load = a.load; if (a.beschreibung != null) b.description = a.beschreibung;
      await icu.req('/events/' + encodeURIComponent(a.id), { method: 'PUT', headers: J, body: JSON.stringify(b) }); icu.clear(); return { ok: true };
    }
    case 'delete_workout': {
      needIcu(); if (!await ask('Einheit löschen?', 'Claude möchte die geplante Einheit «' + a.name + '» in intervals.icu löschen.', 'Löschen', 'Nicht löschen')) return { ok: false, grund: 'Die Person hat das Löschen abgelehnt.' };
      await icu.req('/events/' + encodeURIComponent(a.id), { method: 'DELETE' }); icu.clear(); return { ok: true };
    }
    case 'add_task': d.aufgaben.push({ id: T.uid(), text: a.text, faellig: a.faellig || '', erledigt: false }); T.changed(); return { ok: true };
    case 'set_week_target': {
      const mo = T.monday(a.montag); let w = d.wochen.find(x => x.ab === mo);
      if (!w) { w = { ab: mo, phase: T.curPhase(mo)?.name || '', lauf: null, total: null, bemerkung: '' }; d.wochen.push(w); d.wochen.sort((p, q) => p.ab < q.ab ? -1 : 1); }
      if (a.lauf_h != null) w.lauf = a.lauf_h; if (a.total_h != null) w.total = a.total_h; if (a.bemerkung != null) w.bemerkung = a.bemerkung; T.changed(); return { ok: true, woche: w };
    }
    case 'add_diary_entry': d.tagebuch.push({ id: T.uid(), datum: a.datum, einheit: a.einheit, dauer: a.dauer ?? null, rpe: a.rpe ?? null, schmerzen: a.schmerzen ?? null, notiz: a.notiz || '', letzteSauber: true }); T.changed(); return { ok: true };
  }
  throw new Error('Unbekanntes Werkzeug');
}

function errText(e) {
  if (e instanceof Anthropic.AuthenticationError) return 'Der Claude API-Schlüssel ist ungültig. Bitte in den Einstellungen prüfen.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'Der Claude API-Schlüssel hat keine Berechtigung für diese Anfrage.';
  if (e instanceof Anthropic.RateLimitError) return 'Zu viele Anfragen. Bitte kurz warten und erneut senden.';
  if (e instanceof Anthropic.APIConnectionError) return 'Keine Verbindung zu Claude. Bitte Internetverbindung prüfen.';
  if (e instanceof Anthropic.APIError && e.status === 400 && /credit|balance/i.test(e.message)) return 'Das Guthaben in der Claude Console ist aufgebraucht.';
  if (e instanceof Anthropic.APIError && e.status >= 500) return 'Claude ist gerade nicht erreichbar. Bitte später erneut versuchen.';
  return e.message || String(e);
}

/* ---------- Unterhaltung ---------- */
let msgs = LS.get('chat', []);
let running = false, abort = null;
const keep = () => LS.set('chat', msgs);

async function turn(ui) {
  const c = client();
  for (let round = 0; round < 12; round++) {
    const ask1 = plain => {
      const st = c.beta.messages.stream({
        model: MODEL, max_tokens: 16000, betas: plain ? BETAS : [...BETAS, BIND_BETA], fallbacks: 'default',
        output_config: { effort: 'medium' }, ...(plain ? {} : { thinking: THINK }),
        system: [{ type: 'text', text: RULES, cache_control: { type: 'ephemeral' } }, { type: 'text', text: context() }],
        tools: TOOLS, messages: msgs
      });
      abort = () => st.abort();
      st.on('text', d => ui.text(d));
      return st.finalMessage();
    };
    let m;
    try { m = await ask1(false); }
    catch (e) {
      /* Sicherheitsnetz: alte Denkblöcke aus dem Verlauf entfernen und einmal ohne Zusatzoption wiederholen. */
      if (!isThinkErr(e)) throw e;
      msgs = noThink(msgs); keep(); ui.next();
      m = await ask1(true);
    }
    msgs.push({ role: 'assistant', content: m.content }); keep();
    if (m.stop_reason === 'refusal') { ui.note('Claude hat diese Anfrage abgelehnt. Bitte anders formulieren.'); msgs.pop(); keep(); return; }
    if (m.stop_reason === 'max_tokens') { ui.note('Die Antwort wurde wegen der Länge abgebrochen.'); if (m.content.some(b => b.type === 'tool_use')) { msgs.pop(); keep(); } return; }
    if (m.stop_reason !== 'tool_use') return;
    const results = [];
    for (const b of m.content) {
      if (b.type !== 'tool_use') continue;
      const tool = TOOLS.find(t => t.name === b.name), bad = tool ? check(tool, b.input) : 'Unbekanntes Werkzeug';
      let out, err = false;
      if (bad) { out = 'Ungültige Eingabe: ' + bad; err = true; }
      else { try { out = JSON.stringify(await run(b.name, b.input)); ui.note(LABEL[b.name] + (b.input.datum ? ' (' + T.fmtDs(b.input.datum) + ' ' + (b.input.name || '') + ')' : '')); } catch (e) { out = 'Fehler: ' + e.message; err = true; ui.note((LABEL[b.name] || b.name) + ': fehlgeschlagen (' + e.message + ')'); } }
      results.push({ type: 'tool_result', tool_use_id: b.id, content: out.length > 60000 ? out.slice(0, 60000) + ' …(gekürzt)' : out, is_error: err || undefined });
    }
    msgs.push({ role: 'user', content: results }); keep(); ui.next();
  }
  ui.note('Abgebrochen: zu viele Arbeitsschritte in einer Antwort.');
}
/* Unvollständige Enden (Abbruch während Werkzeugaufruf) entfernen, damit der Verlauf gültig bleibt. */
function repair() {
  while (msgs.length) {
    const l = msgs[msgs.length - 1];
    if (l.role === 'assistant' && Array.isArray(l.content) && l.content.some(b => b.type === 'tool_use')) msgs.pop();
    else if (l.role === 'user' && Array.isArray(l.content)) msgs.pop();
    else break;
  }
  keep();
}

const PLAN_Q = 'Führen Sie die Planung nach: 4 Wochen im Voraus, die Tage 15 bis 28 grob, bis 2 Wochen spezifisch, die nächsten 7 Tage bleiben fixiert. Zeigen Sie mir zuerst den Vorschlag als Tabelle und tragen Sie erst nach meiner Zustimmung ein.';
const CHIPS = ['Wie war meine letzte Woche im Vergleich zum Plan?', PLAN_Q, 'Wie steht meine Form für den nächsten Wettkampf?', 'Was zeigen meine OL-Auswertungen als grösste Schwäche?'];

function mount(box) {
  const list = h('div', { class: 'msgs', role: 'log', 'aria-live': 'polite' });
  const ta = h('textarea', { placeholder: matchMedia('(max-width:900px)').matches ? 'Frage oder Auftrag an Claude' : 'Frage oder Auftrag an Claude, z. B. «Planen Sie mir die nächste Woche»', 'aria-label': 'Nachricht an Claude', rows: 1 });
  const send = h('button', { type: 'submit' }, 'Senden');
  const chips = h('div', { class: 'chips' });
  /* Das Fenster bleibt immer bei der neusten Nachricht: nach jeder Änderung am Verlauf und nach jeder Grössenänderung (Einblenden, Tastatur am Handy). */
  const toEnd = () => { list.scrollTop = list.scrollHeight; requestAnimationFrame(() => { list.scrollTop = list.scrollHeight; }); };
  new MutationObserver(toEnd).observe(list, { childList: true, subtree: true, characterData: true });
  if (window.ResizeObserver) new ResizeObserver(toEnd).observe(list);
  const bubble = (cls, node) => { const b = h('div', { class: 'msg ' + cls }, node); list.append(b); toEnd(); return b; };
  const paint = () => {
    rc(list);
    if (!hasKey()) bubble('', h('div', null, h('p', null, 'Für den Chat braucht es einen eigenen Claude API-Schlüssel. '), h('p', null, h('a', { href: '#einstellungen' }, 'Schlüssel in den Einstellungen eintragen'), '. Die Nutzung wird in der Claude Console nach Verbrauch abgerechnet, getrennt vom Claude-Abo.')));
    else if (!msgs.length) bubble('', md('Guten Tag. Ich kenne Ihren Trainingsplan, Ihre Anlässe und lese Ihre Einheiten aus intervals.icu. Fragen Sie mich zur Planung oder Auswertung. Auf Wunsch trage ich Einheiten direkt in den Kalender ein.'));
    for (const m of msgs) {
      if (m.role === 'user') { if (typeof m.content === 'string') bubble('user', m.content); continue; }
      for (const b of m.content) { if (b.type === 'text' && b.text.trim()) bubble('', md(b.text)); if (b.type === 'tool_use') bubble('tool', '· ' + (LABEL[b.name] || b.name)); }
    }
    rc(chips, msgs.length || !hasKey() ? null : CHIPS.map(c => h('button', { type: 'button', class: 'ghost', onclick: () => { ta.value = c; go(); } }, c)));
  };
  const setRun = v => { running = v; send.textContent = v ? 'Stopp' : 'Senden'; ta.disabled = v; };
  async function go(preset) {
    if (running) { abort && abort(); return; }
    const q = (typeof preset === 'string' ? preset : ta.value).trim(); if (!q) return;
    if (!hasKey()) { toast('Zuerst den Claude API-Schlüssel eintragen.'); location.hash = 'einstellungen'; return; }
    repair(); msgs.push({ role: 'user', content: q }); keep(); ta.value = ''; ta.style.height = ''; rc(chips); bubble('user', q);
    let cur = null, acc = '';
    const fin = () => { if (cur && acc.trim()) rc(cur, md(acc)); else if (cur) cur.remove(); cur = null; acc = ''; };
    const ui = {
      text: d => { if (!cur) cur = bubble('', ''); acc += d; cur.textContent = acc; cur.style.whiteSpace = 'pre-wrap'; toEnd(); },
      note: t => { fin(); bubble('tool', '· ' + t); },
      next: fin
    };
    const wait = bubble('tool', 'Claude arbeitet …'); setRun(true);
    try { await turn(ui); fin(); if (cur) cur.style.whiteSpace = ''; }
    catch (e) { fin(); repair(); if (!(e instanceof Anthropic.APIUserAbortError)) { console.error(e); bubble('tool', 'Fehler: ' + errText(e)); } else bubble('tool', 'Gestoppt.'); }
    wait.remove(); setRun(false); if (box.isConnected) ta.focus();
  }
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, innerHeight * .4) + 'px'; };
  ta.addEventListener('input', grow);
  ta.addEventListener('keydown', e => { if (matchMedia('(max-width:900px)').matches) return; if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } });
  rc(box,
    h('header', null, h('b', null, 'Claude'), h('div', { class: 'row' }, h('button', { type: 'button', class: 'ghost mini', title: 'Absolvierte Einheiten gegen den Plan prüfen', onclick: () => review(false) }, 'Einheiten prüfen'), h('button', { type: 'button', class: 'ghost mini', title: 'Planung 4 Wochen voraus nachführen', onclick: () => { if (!running) go(PLAN_Q); } }, 'Planung nachführen'),
      h('button', { type: 'button', class: 'ghost mini', onclick: async () => { if (running) return; if (msgs.length && !await ask('Neue Unterhaltung?', 'Der bisherige Verlauf wird gelöscht.', 'Neu beginnen', 'Abbrechen')) return; msgs = []; keep(); paint(); } }, 'Neu'))),
    list, chips, h('form', { onsubmit: e => { e.preventDefault(); go(); } }, ta, send));
  /* Regelmässige Prüfung: automatisch höchstens einmal pro Tag und nur, wenn seit der letzten Prüfung neue Einheiten absolviert wurden. */
  async function review(auto) {
    if (running) return;
    if (!hasKey() || !icu.ok()) { if (!auto) toast('Für die Prüfung braucht es den Claude API-Schlüssel und intervals.icu (Einstellungen).', 5000); return; }
    const st = LS.get('review', { tag: '', ids: [], seit: '' }), t = today();
    if (auto && (LS.get('reviewAuto', true) === false || st.tag === t)) return;
    let ac; try { ac = (await icu.get('activities', addDays(t, -14), t, true)).filter(a => a.type); } catch { return; }
    const neu = ac.filter(a => !st.ids.includes(a.id));
    if (auto) { LS.set('review', { ...st, tag: t }); if (!neu.length || !box.isConnected || running) return; }
    const seit = st.seit && st.seit > addDays(t, -14) ? st.seit : addDays(t, -7);
    await go('Regelmässige Prüfung: Prüfen Sie meine absolvierten Einheiten seit dem ' + fmtD(seit) + ' gegen die geplanten Einheiten und den Trainingsplan' + (neu.length ? ' (neu seit der letzten Prüfung: ' + neu.map(a => a.name || a.type).slice(0, 8).join(', ') + ')' : '') + '. Melden Sie, was auffällt, und schlagen Sie mögliche Plananpassungen vor. Ändern Sie nichts im Kalender, bevor ich zustimme.');
    LS.set('review', { tag: t, ids: ac.map(a => a.id), seit: t });
  }
  paint(); setRun(running);
  setTimeout(() => review(true), 1500);
}

/* ---------- Routenanalyse (einzelne Anfrage mit Bild) ---------- */
const ANA = `Du analysierst einen Orientierungslauf (meist Sprint-OL) für eine erfahrene Person. Du erhältst die Zwischenzeiten mit Zeitverlusten und, falls vorhanden, ein Kartenbild mit eingezeichneter Bahn (Magenta) und gelaufener GPS-Spur (Blau).

Schreibe auf Deutsch mit Schweizer Rechtschreibung (ss statt ß), Anrede Sie, sachlich und konkret, ohne Gedankenstriche. Format: Absätze, Listen mit «- », Zwischentitel mit «### ».

Aufbau:
### Kurzfazit
2 bis 3 Sätze.
### Teilstrecken mit Zeitverlust
Pro auffälliger Teilstrecke: was auf der Karte sichtbar ist (gewählte Route gemäss Spur, mögliche Alternativen links/rechts, Durchgänge, Sperrgebiete, Treppen, Richtungswechsel), vermutete Ursache, was besser gewesen wäre.
### Muster
Wiederkehrende Fehlerarten (Routenwahl, Postenanlauf, Postenabgang, Tempo).
### Folgerungen fürs Training
2 bis 4 konkrete Übungen oder Schwerpunkte.

Sei ehrlich über Unsicherheit: Die GPS-Spur ist nur näherungsweise eingepasst und kann einige Meter abweichen. Wenn Details auf der Karte nicht sicher lesbar sind, sage das und erfinde keine Kartendetails. Ohne Kartenbild stützt du dich nur auf die Zeiten.`;

async function analyse({ image, text, onText }) {
  const content = [];
  if (image) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } });
  content.push({ type: 'text', text });
  const stream = client().beta.messages.stream({
    model: MODEL, max_tokens: 16000, betas: BETAS, fallbacks: 'default', output_config: { effort: 'high' },
    system: ANA, messages: [{ role: 'user', content }]
  });
  if (onText) stream.on('text', onText);
  let m; try { m = await stream.finalMessage(); } catch (e) { throw new Error(errText(e)); }
  if (m.stop_reason === 'refusal') throw new Error('Claude hat die Analyse abgelehnt.');
  const out = m.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
  if (!out) throw new Error('Keine Antwort erhalten.');
  return out;
}

/* ---------- Kurzauswertung einer absolvierten Einheit (einzelne Anfrage, ohne Werkzeuge) ---------- */
const KURZ = `Du beurteilst eine einzelne absolvierte Trainingseinheit einer erfahrenen Person im Sprint-Orientierungslauf. Beschränke dich auf das Wesentliche.

Schreibe auf Deutsch mit Schweizer Rechtschreibung (ss statt ß), Anrede Sie, sachlich, ohne Gedankenstriche. Höchstens 90 Wörter. Genau dieses Format, nichts davor und nichts danach:
**Fazit:** ein Satz: Ziel der Einheit erreicht, teilweise erreicht oder verfehlt, mit dem wichtigsten Grund.
- **Einheit:** was es war, gemessen am Ziel der geplanten Einheit. Ohne Plan: Einordnung in die Woche.
- **Nutzen:** welcher Trainingsreiz gesetzt wurde und was er für die Ziele bringt.
- **Nächste Tage:** eine konkrete Folgerung (Erholung, Anpassung) oder «keine Anpassung nötig».

Steuerung mit Spielraum: Beurteile, ob das Ziel der Einheit erreicht wurde (Zeile «ZIEL» in der Beschreibung des Plans, sonst aus Titel und Ablauf ableiten), nicht ob die Zahlen genau getroffen sind. Dauer und Load sind Richtwerte; der Spielraum steht unter «STEUERUNG». Liegen die Werte im Spielraum, erwähne das höchstens als «im Rahmen» und werte es nicht ab. Eine gleichwertige andere Form (andere Sportart, anderes Gelände, anderer Tag) mit passendem Reiz gilt als Ziel erreicht. Nenne Zahlen nur, wenn sie ausserhalb des Spielraums liegen und das Ziel berühren. Wurde ein Gefühl (1 bis 5) oder eine Notiz geliefert, darf ein Halbsatz darauf eingehen; die Freude am Training zählt. Kein Tadel, sachlich und ermutigend. Nutze Pulsdrift (Entkopplung) und Effizienzfaktor nur bei gleichmässigen Einheiten und nur, wenn sie geliefert werden. Weichen Load aus Puls und Load aus Tempo um mehr als rund 25 % ab, weise in einem Halbsatz auf mögliche unpassende Schwellen hin.

Werden Garmin-Werte geliefert (Training Effect, Laufdynamik, HRV, Schlaf, Body Battery), nutze sie nur, wenn sie die Aussage tragen: Training Effect zur Einordnung des Reizes, Erholungswerte für die Folgerung zu den nächsten Tagen.

Wird «GARMIN IM DETAIL» geliefert (Runden laut Uhr, Verlauf erste / zweite Hälfte, Zusatzwerte): Beurteile bei Intervallen die Gleichmässigkeit der Runden (Tempo, Puls, Leistung) und bei längeren Läufen, ob Kadenz und Bodenkontaktzeit in der zweiten Hälfte nachlassen (Ermüdung der Lauftechnik). Erwähne es nur, wenn es auffällig ist oder die Aussage trägt.

Stütze dich nur auf die gelieferten Daten. Fehlen wichtige Daten (z. B. Puls), sage das in einem Halbsatz und erfinde nichts. Schätze ehrlich ein, auch wenn die Einheit ihren Zweck verfehlt hat.`;
async function kurz(text) {
  const stream = client().beta.messages.stream({ model: MODEL, max_tokens: 4000, betas: BETAS, fallbacks: 'default', output_config: { effort: 'medium' }, system: KURZ, messages: [{ role: 'user', content: text }] });
  let m; try { m = await stream.finalMessage(); } catch (e) { throw new Error(errText(e)); }
  if (m.stop_reason === 'refusal') throw new Error('Claude hat die Auswertung abgelehnt.');
  const out = m.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
  if (!out) throw new Error('Keine Antwort erhalten.');
  return out;
}

T.chat = { mount, analyse, kurz, hasKey };
dispatchEvent(new Event('ta-chat-ready'));
