/* Knotenzeichnungen fürs Bergwissen: Seilverlauf als Schrittfolge mit Hand, gezeichnet auf Canvas (300 x 200).
   Jeder Strich hat eine Ebene z (0 = hinter Karabiner oder Seil, höher = weiter vorne), einen Start s0 und optional ein Ende e0. */
(function (root) {
  const cr = (P, n = 24) => { const out = []; for (let i = 0; i < P.length - 1; i++) { const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, f = a => .5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3); out.push([f(0), f(1)]); } } out.push(P[P.length - 1]); return out; };
  const lens = S => { const L = [0]; for (let i = 1; i < S.length; i++) L.push(L[i - 1] + Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1])); return L; };
  const crossings = S => { const X = []; for (let i = 0; i < S.length - 1; i++) for (let j = i + 3; j < S.length - 1; j++) { const a = S[i], b = S[i + 1], c = S[j], d = S[j + 1], den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]); if (!den) continue; const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den, u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den; if (t >= 0 && t < 1 && u >= 0 && u < 1) X.push([i + t, j + u]); } return X; };
  const cut = (S, L, a, b) => { const out = []; for (let i = 0; i < S.length; i++) if (L[i] >= a && L[i] <= b) out.push(S[i]); return out; };
  /* Freier Knoten: eine Kurve, an jeder Kreuzung abwechselnd oben und unten (erster Durchgang laut «first»). schritte: [[Anteil, Text], ...] */
  function frei(P, first, schritte, fertig) {
    const S = cr(P), L = lens(S), X = crossings(S), at = v => { const i = Math.floor(v); return L[i] + (v - i) * (L[i + 1] - L[i]); };
    const vis = []; X.forEach((x, k) => { vis.push({ s: at(x[0]), k }); vis.push({ s: at(x[1]), k }); }); vis.sort((a, b) => a.s - b.s);
    const strokes = [{ p: S, z: 1, s0: 0 }]; let over = first === 'O', okAlt = true; const seen = {};
    for (const v of vis) { v.over = over; if (seen[v.k] != null && seen[v.k] === over) okAlt = false; seen[v.k] = over; if (over) strokes.push({ p: cut(S, L, v.s - 13, v.s + 13), z: 2, s0: Math.max(0, v.s - 13) }); over = !over; }
    const tot = L[L.length - 1];
    return { strokes, n: X.length, code: vis.map(v => v.k + 1).join(' '), okAlt, tot, besuche: vis.map(v => [v.s, v.over ? 1 : -1]), schritte: (schritte || []).map(([a, t]) => [a * tot, t]), fertig };
  }
  const seg = (z, ...P) => ({ z, p: P.length > 2 ? cr(P, 10) : P });
  const st = (t, o, mehr) => Object.assign(o, { t }, mehr);
  /* Schrittfolge: Einträge nacheinander, ein Array als Eintrag läuft gleichzeitig. t = Text zum Schritt, bis = Index des Eintrags, bei dessen Beginn der Strich verschwindet, fuehr = nur Führungslinie für die Hand */
  function kette(list, fix, mehr) {
    let s = 0; const strokes = [], start = [], schritte = [];
    list.forEach((it, i) => { const g = Array.isArray(it) ? it : [it]; start[i] = s; let len = 0; for (const o of g) { const L = lens(o.p); strokes.push({ p: o.p, z: o.z, s0: s, bis: o.bis, fuehr: o.fuehr }); len = Math.max(len, L[L.length - 1]); if (o.t) schritte.push([s, o.t]); } s += len; });
    for (const r of strokes) if (r.bis != null) r.e0 = start[r.bis];
    return Object.assign({ strokes, lagen: true, tot: s, schritte }, fix, mehr);
  }
  /* Eine durchgehende Kurve, an Stützpunkten in Stücke mit eigener Ebene zerlegt: teile(P, [bisIndex, z], ...) */
  const teile = (P, ...St) => { const n = 12, S = cr(P, n); let a = 0; return St.map(([b, z]) => { const r = { z, p: S.slice(a * n, b * n + 1) }; a = b; return r; }); };
  const KAR = { kar: true }, SEIL = { balken: [138, 6, 24, 188] };
  const KNOTEN = {
    halbmastwurf: { name: 'Halbmastwurf (HMS)', video: 'https://youtu.be/sQ8-QSjjF5U', seiten: true, text: 'Bremsschlinge im HMS-Karabiner zum Sichern im Vor- und Nachstieg und zum Ablassen. Das Seil läuft über den Karabiner, vorne um das Lastseil herum und in Gegenrichtung nochmals über den Karabiner. Das Bremsseil liegt auf der Seite des Karabinerrückens, nie über dem Verschluss. Darum den Karabiner je nach Bremshand anders einhängen.',
      bau: () => kette([
        st('Seil in die Hand nehmen. Das Lastseil läuft vorne hoch.', seg(1, [118, 194], [118, 82])),
        st('Nach hinten umlegen: Das ist die erste Schlaufe.', seg(0, [118, 82], [102, 108])),
        Object.assign(seg(0, [102, 108], [98, 150], [96, 194]), { bis: 3 }),
        st('Bremsseil fassen und vorne um das Lastseil führen.', seg(3, [102, 108], [106, 126], [130, 134], [154, 126], [160, 108])),
        st('Nach hinten zur zweiten Schlaufe legen. Beide Schlaufen liegen nebeneinander.', seg(0, [160, 108], [178, 82])),
        st('Das Bremsseil läuft vorne herunter, auf der Seite des Karabinerrückens.', seg(1, [178, 82], [186, 130], [192, 194]))
      ], KAR, { marken: [[84, 190, 'Lastseil'], [238, 190, 'Bremsseil'], [38, 16, 'Verschluss'], [270, 20, 'Rücken']], fertig: 'Fertig. Verschluss zuschrauben. Die Bremshand bleibt immer am Bremsseil.' }) },
    mastwurf: { name: 'Mastwurf', video: 'https://www.youtube.com/watch?v=s8xcZzWsdUY', text: 'Zur Selbstsicherung am Stand im Verschlusskarabiner. Zwei gleich gerichtete Schlingen, beide Stränge laufen unter dem schrägen Strang durch. Länge einstellen: Mittelsteg aufziehen und Seil verschieben.',
      bau: () => kette([
        st('Seil in die Hand nehmen. Der erste Strang läuft vorne hoch.', seg(1, [122, 194], [122, 82])),
        st('Nach hinten umlegen: erste Schlaufe.', seg(0, [122, 82], [108, 108])),
        st('Vorne schräg über den ersten Strang kreuzen.', seg(3, [108, 108], [184, 82])),
        st('Wieder nach hinten: zweite, gleich gerichtete Schlaufe.', seg(0, [184, 82], [166, 108])),
        st('Vorne unter dem schrägen Strang durchstecken.', seg(1, [166, 108], [166, 82])),
        st('Der zweite Strang hängt hinten herunter. Beide Schlaufen zusammenhalten.', seg(0, [166, 82], [172, 108], [176, 194]))
      ], KAR, { marken: [[38, 16, 'Verschluss']], fertig: 'Fertig. Beide Stränge festziehen, Verschluss zuschrauben.' }) },
    achter: { name: 'Achterknoten', video: 'https://www.youtube.com/watch?v=bG-HAIK342g', text: 'Grundform, locker gelegt. Zum Anseilen wird das Seilende durch die Anseilschlaufen geführt und folgt dem Knoten parallel zurück (gesteckter Achter). Zum Schluss an allen Strängen festziehen und kontrollieren.',
      bau: () => frei([[10, 100], [60, 100], [100, 100], [140, 100], [185, 98], [205, 70], [185, 42], [120, 34], [70, 45], [58, 75], [60, 100], [62, 130], [78, 152], [100, 156], [124, 150], [138, 128], [140, 100], [138, 78], [120, 66], [104, 78], [100, 100], [100, 130], [100, 156], [100, 195]], 'O', [[0, 'Seilende zu einer Bucht zurücklegen.'], [.42, 'Das Ende einmal ganz um das feste Seil herumführen.'], [.8, 'Das Ende durch die Bucht stecken.']], 'Fertig. Die Form der Acht ist erkennbar, alle Stränge festziehen.') },
    sackstich: { name: 'Sackstich', video: 'https://www.youtube.com/watch?v=83uF-b3HKIo', text: 'Grundform im einfachen Strang. Zum Verbinden zweier Seilenden (Abseilen) liegen beide Stränge parallel und werden gemeinsam gleich gelegt, mit langen Enden und sauber festgezogen.',
      bau: () => frei([[15, 120], [70, 122], [130, 118], [185, 95], [200, 60], [175, 32], [140, 40], [125, 75], [140, 115], [175, 150], [215, 140], [225, 105], [205, 78], [170, 70], [130, 78], [90, 60], [40, 40]], 'O', [[0, 'Mit dem Seilende eine Schlaufe legen.'], [.55, 'Das Ende durch die Schlaufe führen.']], 'Fertig. Festziehen, das Ende bleibt lang.') },
    ankerstich: { name: 'Ankerstich', video: 'https://www.youtube.com/watch?v=FhIgziJCm20', text: 'Schnelle Verbindung von Bandschlingen, zum Fixieren einer Schlinge am Baum oder der Selbstsicherungsschlinge am Gurt und im Karabiner. Empfindlich, wenn er unter Last am Fels aufliegt und scheuert.',
      bau: () => kette([
        st('Die Bucht der Schlinge nach vorne legen.', seg(3, [118, 82], [118, 122], [126, 138], [150, 142], [174, 138], [182, 122], [182, 82])),
        [st('Beide Stränge nach hinten umlegen.', seg(0, [118, 82], [140, 108])), seg(0, [182, 82], [160, 108])],
        [st('Den Rest der Schlinge durch die Bucht ziehen.', seg(1, [140, 108], [140, 194])), seg(1, [160, 108], [160, 194])]
      ], KAR, { marken: [[38, 16, 'Verschluss']], fertig: 'Fertig. Zug gleichmässig auf beide Stränge.' }) },
    prusik: { name: 'Prusikknoten', video: 'https://www.youtube.com/watch?v=H-62E9BKRaU', text: 'Klemmknoten aus Reepschnur (5 bis 6 mm), abhängig von der Seildicke zwei bis drei Wicklungen. Klemmt unter Last, entlastet verschiebbar. Beim Abseilen als Selbstsicherung um beide Seilstränge. Gezeichnet ist je ein Strang der Schlinge oberhalb und unterhalb der Brücke.',
      bau: () => kette([
        st('Die Bucht der Reepschnur ans Seil legen. Sie bildet die Brücke.', seg(3, [162, 52], [176, 54], [184, 70], [185, 100], [184, 130], [176, 146], [162, 148])),
        [st('Das Knotenende hinter dem Seil herum führen.', seg(0, [162, 52], [138, 62])), seg(0, [162, 148], [138, 138])],
        [st('Vorne zurück und durch die Bucht.', seg(1, [138, 62], [162, 70])), seg(1, [138, 138], [162, 130])],
        [st('Zweite Wicklung innerhalb der ersten anlegen.', seg(0, [162, 70], [138, 80])), seg(0, [162, 130], [138, 120])],
        [seg(1, [138, 80], [162, 88]), seg(1, [138, 120], [162, 112])],
        [st('Beide Stränge laufen unter der Brücke heraus.', seg(1, [162, 88], [292, 88])), seg(1, [162, 112], [292, 112])]
      ], SEIL, { marken: [[240, 76, 'zum Gurt'], [112, 24, 'Seil']], fertig: 'Fertig. Wicklungen sauber ordnen, festziehen und Klemmwirkung prüfen.' }) },
    klemmknoten: { name: 'Bandschlingen-Klemmknoten', text: 'Alternative zum Prusik für Bandmaterial, auch schmale Schlingen klemmen so gut. Die doppelt liegende Schlinge ist als ein Band gezeichnet. Hält nur in Zugrichtung des langen Endes, in die Gegenrichtung lässt er sich verschieben.',
      bau: () => kette([
        st('Das kurze Auge der Schlinge bleibt frei.', seg(0, [207, 112], [216, 128], [212, 146], [203, 152])), seg(3, [203, 152], [194, 142], [196, 124], [207, 112]),
        st('Die Schlinge oben ans Seil legen.', seg(3, [207, 112], [198, 90], [182, 66], [162, 50])),
        st('Nach unten um das Seil wickeln, drei bis vier Wicklungen.', seg(0, [162, 50], [138, 60])), seg(1, [138, 60], [162, 70]), seg(0, [162, 70], [138, 80]), seg(1, [138, 80], [162, 90]), seg(0, [162, 90], [138, 100]), seg(1, [138, 100], [162, 110]), seg(0, [162, 110], [138, 120]),
        st('Das lange Ende durch das Auge führen.', seg(1, [138, 120], [162, 128], [204, 133], [250, 142], [292, 152]))
      ], SEIL, { marken: [[238, 112, 'Auge'], [262, 170, 'Zug'], [112, 24, 'Seil']], fertig: 'Fertig. Zug am langen Ende, Klemmwirkung prüfen.' }) },
    weichesauge: { name: 'Weiches Auge (doppelter Bulin)', video: 'https://www.youtube.com/watch?v=Z-5dAdMcJfs', text: 'Zentralpunkt am Standplatz aus einer 120 cm Bandschlinge, vor der Tour vorbereitet. Die Schlinge liegt doppelt und ist als ein Band gezeichnet. Hohe Festigkeit, belastet das Band wenig und zieht sich unter Last nicht zu.',
      bau: () => { const T = teile([[150, 4], [150, 40], [150, 96], [136, 116], [108, 114], [96, 90], [112, 68], [150, 70], [176, 80], [188, 104], [190, 130], [196, 152], [184, 180], [150, 192], [118, 182], [104, 160], [112, 136], [122, 116], [126, 92], [126, 70], [126, 52], [130, 40], [146, 52], [170, 42], [168, 22], [148, 14], [128, 24], [130, 40]], [2, 1], [5, 3], [8, 2], [16, 1], [18, 1], [21, 3], [23, 3], [27, 0]);
        return kette([
          st('Die Bandschlinge doppelt nehmen.', T[0]),
          st('Eine kleine Schlaufe legen, der weiterführende Teil liegt oben.', T[1]), T[2],
          st('Das Auge in der gewünschten Grösse bilden.', T[3]),
          st('Die Bucht von unten durch die kleine Schlaufe führen.', T[4]), T[5],
          Object.assign(seg(3, [130, 40], [120, 26], [104, 22], [96, 34], [108, 46], [130, 40]), { bis: 8 }),
          st('Die Bucht öffnen und über das ganze Auge stülpen.', seg(5, [104, 30], [72, 78], [76, 150], [110, 190], [150, 197], [192, 186], [214, 140], [206, 82], [180, 44], [156, 30]), { fuehr: true }),
          st('Die Bucht oberhalb der kleinen Schlaufe um die Stränge legen.', T[6]), T[7]
        ], null, { marken: [[226, 14, 'zu den Fixpunkten'], [244, 186, 'Zentralpunkt']], fertig: 'Fertig. Festziehen. In das Auge kommen die Karabiner für Selbst- und Partnersicherung.' }); } }
  };
  /* Zeichnen bis zum Anteil f (0 bis 1). opt.spiegel = seitenverkehrt. Gibt den Text zum aktuellen Schritt zurück. */
  function zeichne(cv, K, f, opt) {
    const ctx = cv.getContext('2d'), k = cv.width / 300, sp = opt && opt.spiegel; ctx.setTransform(k, 0, 0, k, 0, 0); ctx.clearRect(0, 0, 300, 200); ctx.lineCap = ctx.lineJoin = 'round'; ctx.setLineDash([]);
    if (sp) { ctx.translate(300, 0); ctx.scale(-1, 1); }
    const tot = K.tot, pos = f * tot, info = K.strokes.map(s => lens(s.p));
    const order = K.strokes.map((s, i) => i).sort((a, b) => K.strokes[a].z - K.strokes[b].z || a - b); let fix = !(K.kar || K.balken);
    const fixZ = () => { fix = true; if (K.kar) karabiner(ctx); else balken(ctx, K.balken); };
    const punkt = (s, L, vis) => { let j = 1; while (j < L.length - 1 && L[j] < vis) j++; const t = Math.max(0, Math.min(1, (vis - L[j - 1]) / (L[j] - L[j - 1] || 1))); return [s.p[j - 1][0] + (s.p[j][0] - s.p[j - 1][0]) * t, s.p[j - 1][1] + (s.p[j][1] - s.p[j - 1][1]) * t, Math.atan2(s.p[j][1] - s.p[j - 1][1], s.p[j][0] - s.p[j - 1][0])]; };
    const tips = [];
    for (const i of order) {
      const s = K.strokes[i], L = info[i], len = L[L.length - 1], vis = pos - s.s0;
      if (!fix && s.z > 0) fixZ();
      if (vis <= 0 || (s.e0 != null && pos >= s.e0)) continue;
      const aktiv = f < 1 && vis < len && (K.lagen || s.z === 1); if (aktiv && s.e0 == null) tips.push(punkt(s, L, vis));
      const path = () => { ctx.beginPath(); ctx.moveTo(s.p[0][0], s.p[0][1]); for (let j = 1; j < s.p.length; j++) { if (L[j] <= vis) ctx.lineTo(s.p[j][0], s.p[j][1]); else { const t = (vis - L[j - 1]) / (L[j] - L[j - 1]); ctx.lineTo(s.p[j - 1][0] + (s.p[j][0] - s.p[j - 1][0]) * t, s.p[j - 1][1] + (s.p[j][1] - s.p[j - 1][1]) * t); break; } } };
      if (s.fuehr) { if (aktiv) { ctx.setLineDash([5, 6]); ctx.strokeStyle = '#e9eef5'; ctx.lineWidth = 1.6; path(); ctx.stroke(); ctx.setLineDash([]); } continue; }
      if (s.z > 1) { ctx.lineCap = 'butt'; ctx.strokeStyle = '#141a22'; ctx.lineWidth = 15; path(); ctx.stroke(); }
      ctx.lineCap = K.lagen || s.z > 1 ? 'butt' : 'round';
      ctx.strokeStyle = s.z === 0 ? '#8a5a3a' : '#c96f33'; ctx.lineWidth = 9.5; path(); ctx.stroke(); if (K.lagen && vis >= len - 4) ctx.lineCap = 'round'; ctx.strokeStyle = s.z === 0 ? '#a96d45' : '#ff9a57'; ctx.lineWidth = 6.5; path(); ctx.stroke();
    }
    if (!fix) fixZ();
    ctx.lineCap = 'round';
    if (tips.length) { const x = tips.reduce((a, t) => a + t[0], 0) / tips.length, y = tips.reduce((a, t) => a + t[1], 0) / tips.length; hand(ctx, x, y, tips.length > 1 ? 0 : tips[0][2], tips.length > 1 ? Math.abs(tips[0][1] - tips[tips.length - 1][1]) : 0); }
    if (K.marken && f >= 1) { ctx.setTransform(k, 0, 0, k, 0, 0); ctx.font = '600 11px system-ui, sans-serif'; ctx.fillStyle = '#9aa7b6'; ctx.textAlign = 'center'; for (const m of K.marken) ctx.fillText(m[2], sp ? 300 - m[0] : m[0], m[1]); }
    if (f >= 1) return K.fertig || '';
    let txt = ''; for (const [s, t] of K.schritte || []) if (pos >= s) txt = t; return txt;
  }
  function balken(ctx, b) { const g = b[2] >= b[3] ? ctx.createLinearGradient(0, b[1], 0, b[1] + b[3]) : ctx.createLinearGradient(b[0], 0, b[0] + b[2], 0); g.addColorStop(0, '#aeb7c2'); g.addColorStop(.5, '#7d8794'); g.addColorStop(1, '#4d5560'); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(b[0], b[1], b[2], b[3], Math.min(b[2], b[3]) / 2); ctx.fill(); }
  /* Ganzer HMS-Karabiner: unterer Schenkel waagrecht auf y = 95 (Kanten 82 und 108), Verschluss links */
  function karabiner(ctx) {
    const p = () => { ctx.beginPath(); ctx.moveTo(96, 95); ctx.lineTo(204, 95); ctx.bezierCurveTo(238, 95, 248, 70, 232, 50); ctx.lineTo(208, 30); ctx.bezierCurveTo(194, 15, 150, 13, 134, 26); ctx.lineTo(70, 64); ctx.bezierCurveTo(52, 78, 64, 95, 96, 95); ctx.closePath(); };
    ctx.lineCap = 'butt'; ctx.strokeStyle = '#4d5560'; ctx.lineWidth = 26; p(); ctx.stroke(); ctx.strokeStyle = '#7d8794'; ctx.lineWidth = 21; p(); ctx.stroke(); ctx.strokeStyle = '#aeb7c2'; ctx.lineWidth = 6; p(); ctx.stroke();
    /* Verschluss mit Schraubhülse */
    ctx.strokeStyle = '#3c434d'; ctx.lineWidth = 27; ctx.beginPath(); ctx.moveTo(126.3, 30.6); ctx.lineTo(79.6, 58.3); ctx.stroke(); ctx.strokeStyle = '#c8a45a'; ctx.lineWidth = 22; ctx.beginPath(); ctx.moveTo(124.4, 31.7); ctx.lineTo(81.5, 57.2); ctx.stroke();
    ctx.strokeStyle = '#8f7335'; ctx.lineWidth = 1.5; for (const t of [.3, .42, .54, .66]) { const x = 124.4 - 42.9 * t, y = 31.7 + 25.5 * t; ctx.beginPath(); ctx.moveTo(x - 5.6, y - 9.4); ctx.lineTo(x + 5.6, y + 9.4); ctx.stroke(); }
    ctx.lineCap = 'round';
  }
  /* Hand: Daumen und Zeigefinger fassen das Seil an der Spitze (x, y), a = Laufrichtung, spreiz = Abstand zweier Stränge */
  function hand(ctx, x, y, a, spreiz) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(.85, .85); const d = 7 + (spreiz || 0) / 2;
    const finger = (x0, y0, x1, y1, w) => { ctx.lineCap = 'round'; ctx.strokeStyle = '#8c6239'; ctx.lineWidth = w + 2.4; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.strokeStyle = '#f0c9a2'; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
    ctx.globalAlpha = .96;
    /* Handfläche hinter der Spitze, Finger greifen von beiden Seiten */
    ctx.fillStyle = '#8c6239'; ctx.beginPath(); ctx.ellipse(-27, 0, 15.2, 13.2 + (spreiz || 0) / 4, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#f0c9a2'; ctx.beginPath(); ctx.ellipse(-27, 0, 14, 12 + (spreiz || 0) / 4, 0, 0, 7); ctx.fill();
    finger(-22, -8, 1, -d, 7.5); finger(-22, 8, 1, d, 8.5); finger(-30, -11, -12, -d - 7, 6.5);
    ctx.restore();
  }

  /* ---------- Räumliche Darstellung ---------- */
  const KARP = (() => { const P = [], bz = (a, b, c, d) => { for (let i = 1; i <= 14; i++) { const t = i / 14, u = 1 - t; P.push([u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]]); } }, ln = (a, b, n) => { for (let i = 1; i <= n; i++) P.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); };
    P.push([96, 95]); ln([96, 95], [204, 95], 24); bz([204, 95], [238, 95], [248, 70], [232, 50]); ln([232, 50], [208, 30], 7); bz([208, 30], [194, 15], [150, 13], [134, 26]); const gA = P.length - 1; ln([134, 26], [70, 64], 16); const gB = P.length - 1; bz([70, 64], [52, 78], [64, 95], [96, 95]); return { P, gA, gB }; })();
  /* Weg, auf dem der Karabiner durch die Schlaufen gleitet: Verschlusslinie, Nase, Bogen, breiter Schenkel */
  const BAHN = (() => { const Q = [], d = [64 / 74.43, -38 / 74.43]; for (let i = 0; i <= 14; i++) Q.push([70 + d[0] * 70 * (1 - i / 14), 64 + d[1] * 70 * (1 - i / 14)]); for (let i = KARP.gB + 1; i < KARP.P.length; i++) Q.push(KARP.P[i]); for (let x = 100; x <= 150; x += 5) Q.push([x, 95]);
    const L = [0]; for (let i = 1; i < Q.length; i++) L.push(L[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
    return { L: L[L.length - 1], sN: 70, pt: s => { let i = 1; while (i < Q.length - 1 && L[i] < s) i++; const a = Q[i - 1], b = Q[i], t = Math.max(0, Math.min(1, (s - L[i - 1]) / (L[i] - L[i - 1]))), l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / l, (b[1] - a[1]) / l]; } }; })();
  for (const [id, m] of [['ankerstich', 'band'], ['klemmknoten', 'band'], ['weichesauge', 'band'], ['prusik', 'reep']]) { const b0 = KNOTEN[id].bau; KNOTEN[id].bau = () => Object.assign(b0(), { mat: m }); }
  const MAT = { seil: { r: 4.75, c: [226, 96, 52], a: [255, 214, 120], b: [52, 62, 84] }, reep: { r: 3.7, c: [150, 96, 206], a: [240, 232, 250], b: null }, band: { r: 4.9, c: [58, 136, 212], a: [176, 214, 248], b: null, band: true }, trag: { r: 11, c: [84, 158, 112], a: [226, 238, 170], b: [34, 70, 60] }, alu: { c: [196, 204, 216] }, huelse: { c: [226, 160, 60] } };
  const weich = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  /* Tiefe je Strich aus der Ebene, an den Übergängen weich verbunden. Ergebnis: je Strich Punkte [x, y, z, s] */
  function raum(K) {
    if (K.r3) return K.r3;
    const Rf = K.kar ? 10 : K.balken ? 11 : 0, tief = z => Rf ? (z <= 0 ? -(Rf + 5) : z === 1 ? Rf + 5 : z === 2 ? Rf + 11 : z >= 5 ? Rf + 24 : Rf + 14) : (z - 1) * 9;
    const dicht = p => { const o = [p[0]]; for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)); for (let k = 1; k <= n; k++) o.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return o; };
    if (!K.lagen) { const s = K.strokes[0], p = dicht(s.p), L = lens(p); K.r3 = [p.map((q, i) => { let z = 0; for (const [bs, o] of K.besuche) { const d = Math.abs(L[i] - bs) / 20; if (d < 1) z += o * 6.5 * (1 + Math.cos(Math.PI * d)) / 2; } return [q[0], q[1], z, L[i]]; })]; return K.r3; }
    const key = q => Math.round(q[0]) + ',' + Math.round(q[1]), enden = {};
    K.strokes.forEach((s, i) => { if (s.fuehr) return; for (const e of [0, 1]) { const k = key(s.p[e ? s.p.length - 1 : 0]); (enden[k] = enden[k] || []).push(i); } });
    K.r3 = K.strokes.map((s, i) => { const p = dicht(s.p), L = lens(p), len = L[L.length - 1], d0 = tief(s.z), r = Math.min(13, len / 2);
      const ziel = e => { const n = (enden[key(s.p[e ? s.p.length - 1 : 0])] || []).filter(j => j !== i && K.strokes[j].e0 == null); return n.length ? (d0 + tief(K.strokes[n[0]].z)) / 2 : d0; }, za = s.fuehr ? d0 : ziel(0), zb = s.fuehr ? d0 : ziel(1);
      return p.map((q, j) => { let z = d0; if (L[j] < r) z = d0 + (za - d0) * (1 - L[j] / r); else if (len - L[j] < r) z = d0 + (zb - d0) * (1 - (len - L[j]) / r); return [q[0], q[1], z, s.s0 + L[j]]; }); });
    return K.r3;
  }
  const farbe = (c, k) => 'rgb(' + c.map(v => Math.max(0, Math.min(255, Math.round(v * k)))).join(',') + ')';
  /* Dauer der Animation in ms. Karabinerknoten brauchen Zeit für das Einhängen. */
  const dauer = K => K.kar ? Math.max(13000, K.tot * 24 / .55) : Math.max(8000, K.tot * 24);
  /* 3D-Bild bis zum Anteil f. opt: spiegel, yaw, pitch (Bogenmass), hand (false = ohne). Gibt den Schritttext zurück.
     Karabinerknoten: zuerst wird der Knoten in der Hand gelegt, dann wird der Karabiner mit offenem Verschluss eingehängt. */
  function zeichne3(cv, K, f, opt) {
    opt = opt || {}; const ctx = cv.getContext('2d'), k = cv.width / 300, sp = opt.spiegel, ya = opt.yaw == null ? -.45 : opt.yaw, pi = opt.pitch == null ? .3 : opt.pitch, ca = Math.cos(ya), sa = Math.sin(ya), cb = Math.cos(pi), sb = Math.sin(pi);
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.lineJoin = 'round'; ctx.setLineDash([]);
    const bg = ctx.createRadialGradient(140, 80, 10, 150, 100, 210); bg.addColorStop(0, '#27313f'); bg.addColorStop(1, '#10151c'); ctx.fillStyle = bg; ctx.fillRect(0, 0, 300, 200);
    const A = K.kar ? .55 : 1, pos = (f >= 1 ? 1 : Math.min(1, f / A)) * K.tot;
    let kk = 1, th = 0, C = [150, 95], offen = 0, schraub = 1, cam = 1, cap = null;
    if (K.kar && f < 1) { let s = 48, off = 62; kk = .62; schraub = 0; cam = weich((f - .62) / .3);
      if (f >= A) { const a = weich((f - A) / .08); off = 62 * (1 - a); offen = a; cap = 'Karabiner ansetzen: Die Stränge drücken den Verschluss nach innen auf.'; }
      if (f >= .63) { s = 48 + (BAHN.L - 48) * weich((f - .63) / .26); offen = 1 - weich((s - BAHN.sN - 8) / 30); cap = offen > .05 ? 'Die Nase des Karabiners durch alle Schlaufen führen.' : 'Verschluss schnappt zu. Das Seil gleitet in den breiten Bogen.'; }
      if (f >= .9) { const c = weich((f - .9) / .09); kk = .62 + .38 * c; schraub = c; cap = 'Knoten ordnen und Verschluss zuschrauben.'; }
      const q = BAHN.pt(s); th = Math.atan2(q[3], q[2]); C = [q[0] - q[3] * off, q[1] + q[2] * off]; }
    const sc = .64 + .28 * cam, cy = 52 + 48 * cam, ct = Math.cos(-th), stn = Math.sin(-th);
    const T3 = (x, y, z) => { x = (sp ? 300 - x : x) - 150; y -= cy; const x1 = x * ca + z * sa, z1 = -x * sa + z * ca; return [x1 * sc + 150, (y * cb - z1 * sb) * sc + 100, y * sb + z1 * cb]; };
    const KW = p => { const x = p[0] - C[0], y = p[1] - C[1]; return [x * ct - y * stn + 150, x * stn + y * ct + 95, 0]; };
    const R = raum(K), items = [], add = (a, b, r, m, s) => { const A1 = T3(a[0], a[1], a[2]), B1 = T3(b[0], b[1], b[2]); items.push([(A1[2] + B1[2]) / 2, A1, B1, r * sc / .92, m, s]); };
    if (K.kar) { const P = KARP.P.map(p => p.slice()), h = P[KARP.gA], w = -.6 * offen, cw = Math.cos(w), sw = Math.sin(w), n = KARP.gB - KARP.gA;
      for (let i = KARP.gA + 1; i <= KARP.gB; i++) { const x = P[i][0] - h[0], y = P[i][1] - h[1]; P[i] = [h[0] + x * cw - y * sw, h[1] + x * sw + y * cw]; }
      const h0 = .12 + .3 * schraub, h1 = h0 + .5;
      for (let i = 1; i < P.length; i++) { if (i === KARP.gB + 1 && offen > .03) continue; const g = (i - KARP.gA) / n, tor = i > KARP.gA && i <= KARP.gB, hu = tor && g > h0 && g <= h1; add(KW(P[i - 1]), KW(P[i]), hu ? 11.6 : tor ? 8.6 : 10, hu ? MAT.huelse : MAT.alu, i); } }
    if (K.balken) for (let y = -60; y < 260; y += 3) add([150, y, 0], [150, y + 3, 0], 11, MAT.trag, y + 60);
    const M = MAT[K.mat || 'seil']; let tip = null, n = 0, fuehr = null;
    const kx = q => [150 + (q[0] - 150) * kk, q[1], q[2]];
    K.strokes.forEach((s, i) => {
      if (!K.lagen && i) return; const p = R[K.lagen ? i : 0]; if (pos <= s.s0 || (s.e0 != null && pos >= s.e0 && f < 1) || (s.e0 != null && f >= 1)) return;
      const ende = p[p.length - 1][3], laeuft = f < A && pos < ende; if (s.fuehr) { if (laeuft) fuehr = p.filter(q => q[3] <= pos); return; }
      let last = null; for (let j = 1; j < p.length; j++) { if (p[j][3] > pos) break; add(kx(p[j - 1]), kx(p[j]), M.r, M, p[j][3]); last = j; }
      if (last != null) { add(kx(p[0]), kx(p[0]), M.r, M, 'kugel'); add(kx(p[last]), kx(p[last]), M.r, M, 'kugel'); }
      if (laeuft && last != null && s.e0 == null) { const A1 = T3(...kx(p[Math.max(0, last - 1)])), B1 = T3(...kx(p[last])); tip = tip ? [(tip[0] * n + B1[0]) / (n + 1), (tip[1] * n + B1[1]) / (n + 1), 0, Math.max(tip[3], Math.abs(tip[1] - B1[1]))] : [B1[0], B1[1], Math.atan2(B1[1] - A1[1], B1[0] - A1[0]), 0]; n++; }
    });
    /* Schatten auf der Wand: je Dicke ein Zug, damit sich nichts aufsummiert */
    const sch = new Map(); for (const it of items) { if (it[5] === 'kugel') continue; const key = Math.round(it[3]); if (!sch.has(key)) sch.set(key, new Path2D()); const pa = sch.get(key); pa.moveTo(it[1][0] + 7, it[1][1] + 9); pa.lineTo(it[2][0] + 7, it[2][1] + 9); }
    ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.22)'; for (const [r, pa] of sch) { ctx.lineWidth = 2 * r + 2; ctx.stroke(pa); }
    items.sort((a, b) => a[0] - b[0]);
    let ux = 0, uy = 0; const zug = (A1, B1, ox, oy, w, c) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(A1[0] + ox - ux, A1[1] + oy - uy); ctx.lineTo(B1[0] + ox + ux, B1[1] + oy + uy); ctx.stroke(); };
    ctx.lineCap = 'butt';
    for (const [z, A1, B1, r, m, s] of items) { const h = Math.max(.6, Math.min(1.08, .86 + z / 110)), c = m.c, dx = B1[0] - A1[0], dy = B1[1] - A1[1], l = Math.hypot(dx, dy) || 1, px = -dy / l, py = dx / l;
      if (s === 'kugel') { ctx.fillStyle = '#0b0f14'; ctx.beginPath(); ctx.arc(A1[0], A1[1], r + 1.2, 0, 7); ctx.fill(); ctx.fillStyle = farbe(c, h * .7); ctx.beginPath(); ctx.arc(A1[0], A1[1], r, 0, 7); ctx.fill(); ctx.fillStyle = farbe(c, h); ctx.beginPath(); ctx.arc(A1[0] - r * .2, A1[1] - r * .25, r * .6, 0, 7); ctx.fill(); continue; }
      ux = dx / l * .7; uy = dy / l * .7; zug(A1, B1, 0, 0, 2 * r + 2.4, '#0b0f14'); zug(A1, B1, 0, 0, 2 * r, farbe(c, h * .6));
      zug(A1, B1, -r * .1, -r * .12, 1.6 * r, farbe(c, h * .82)); zug(A1, B1, -r * .2, -r * .25, 1.1 * r, farbe(c, h)); zug(A1, B1, -r * .36, -r * .44, .36 * r, farbe(c, h * (m.a ? 1.14 : 1.45)));
      if (m.a) { const t = Math.floor(s / (r > 8 ? 5 : 3.2));
        if (m.band) { zug(A1, B1, 0, 0, .26 * r, farbe(m.a, h * .9)); zug(A1, B1, px * r * .74, py * r * .74, .2 * r, farbe(c, h * .5)); zug(A1, B1, -px * r * .74, -py * r * .74, .2 * r, farbe(c, h * .5)); }
        else if (t % 2 === 0) zug(A1, B1, px * r * .42, py * r * .42, .36 * r, farbe(m.a, h)); else zug(A1, B1, -px * r * .42, -py * r * .42, .36 * r, farbe(m.b || m.a, h * (m.b ? 1 : .8))); } }
    if (fuehr && fuehr.length > 1) { ctx.setLineDash([5, 6]); ctx.strokeStyle = '#e9eef5'; ctx.lineWidth = 1.6; ctx.beginPath(); fuehr.forEach((q, i) => { const A1 = T3(q[0], q[1], q[2]); i ? ctx.lineTo(A1[0], A1[1]) : ctx.moveTo(A1[0], A1[1]); }); ctx.stroke(); ctx.setLineDash([]); }
    if (opt.hand !== false) { if (tip) hand(ctx, tip[0], tip[1], n > 1 ? 0 : tip[2], n > 1 ? tip[3] : 0); else if (cap && K.kar) { const a = KW([236, 66]), b = KW([222, 40]), A1 = T3(a[0], a[1], 14), B1 = T3(b[0], b[1], 14); hand(ctx, A1[0], A1[1], Math.atan2(A1[1] - B1[1], A1[0] - B1[0]), 0); } }
    if (K.marken && f >= 1 && opt.marken !== false) { ctx.font = '600 10.5px system-ui, sans-serif'; ctx.fillStyle = '#9aa7b6'; ctx.textAlign = 'center'; for (const m of K.marken) { const A1 = T3(m[0], m[1], 0); ctx.fillText(m[2], Math.max(28, Math.min(272, A1[0])), Math.max(10, Math.min(194, A1[1]))); } }
    if (f >= 1) return K.fertig || ''; if (cap) return cap;
    let txt = ''; for (const [s, t] of K.schritte || []) if (pos >= s) txt = t; return txt;
  }
  root.Knoten = { KNOTEN, zeichne, zeichne3, dauer, raum, frei, FOLGE: ['halbmastwurf', 'mastwurf', 'achter', 'sackstich', 'ankerstich', 'prusik', 'klemmknoten', 'weichesauge'] };
})(typeof window !== 'undefined' ? window : globalThis);

/* Bergwissen: Lernkarten zu Knoten, Wetter und Situationen mit Wiederholung in wachsenden Abständen (Karteikasten).
   Auffrischung für Personen mit Ausbildung. Ersetzt weder Kurs noch Übung am Seil. */
(function () {
  const T = window.TA; if (!T) return;
  const { h, rc, views, today, addDays, changed, kpi } = T;
  const STUFEN = [0, 1, 3, 7, 16, 35, 80];
  const K = (id, t, f, ...a) => ({ id, t, f, a });
  const KARTEN = [
    K('k1', 'Knoten', 'Achterknoten gesteckt: Wofür und worauf achten?', 'Standard zum Anseilen am Gurt und für Fixpunkte.', 'Seil durch beide Anseilschlaufen (Bein und Hüfte) führen, dem Achter parallel zurück folgen.', 'Sauber legen, alle vier Stränge festziehen, Seilende mindestens 10 cm (Faustbreite).', 'Partnercheck: Knoten, Gurt, Karabiner, Seilende.'),
    K('k2', 'Knoten', 'Mastwurf: Einsatz und Eigenschaften?', 'Selbstsicherung am Stand und Fixieren des Seils im Karabiner.', 'In der Länge verstellbar, ohne das Seil auszuhängen.', 'Nur im Verschlusskarabiner, Laststrang liegt am Karabinerrücken.', 'Kann bei wechselnder Belastung wandern, darum festziehen.'),
    K('k3', 'Knoten', 'Halbmastwurf (HMS): Einsatz und typische Fehler?', 'Sichern und Ablassen ohne Gerät, Nachsichern am Stand.', 'Nur im HMS-Karabiner (birnenförmig) mit Verschluss.', 'Bremsseil darf nicht über den Schnapper laufen (Verschluss kann sich aufdrehen).', 'Krangelt das Seil. Bremshand bleibt immer am Seil.'),
    K('k4', 'Knoten', 'Wie wird ein Halbmastwurf unter Last blockiert?', 'Schleifknoten direkt vor dem HMS um das Lastseil legen.', 'Schlaufe mit Spierenstich oder Karabiner ins Lastseil hinterlegen.', 'Unter Last wieder lösbar: Grundlage für Flaschenzug und Rettung.'),
    K('k5', 'Knoten', 'Prusik: Einsatz und Bedingungen?', 'Klemmknoten für Selbstaufstieg, Rücksicherung beim Abseilen, Flaschenzug.', 'Reepschnur 5 bis 6 mm, deutlich dünner als das Seil.', 'Zwei bis drei Wicklungen, sauber parallel legen.', 'Klemmt in beide Richtungen. Auf nassen oder vereisten Seilen eine Wicklung mehr und prüfen.'),
    K('k6', 'Knoten', 'Sackstich: Wofür, wofür nicht?', 'Seile verbinden zum Abseilen (Enden mindestens 30 cm, fest anziehen).', 'Als Schlaufe für Fixpunkte und Mittelmann am Gletscher.', 'Bremsknoten im Gletscherseil.', 'Nach hoher Belastung schwer zu lösen.'),
    K('k7', 'Knoten', 'Doppelter Spierenstich: Einsatz?', 'Reepschnur dauerhaft zur Schlinge verbinden (Prusikschlinge, Sanduhr).', 'Sichern von Knotenenden.', 'Sehr fest, nach Belastung kaum lösbar. Enden mindestens 5 cm.'),
    K('k8', 'Knoten', 'Ankerstich: Einsatz und Grenze?', 'Bandschlinge am Gurt, an Bäumen, Felsköpfen oder Sanduhren befestigen.', 'Schnell und ohne Karabiner.', 'Schwächt die Schlinge. Nicht um scharfe Kanten, Zug in Richtung der Schlinge.'),
    K('k9', 'Knoten', 'Bandschlingenknoten: Worauf achten?', 'Verbindet offenes Bandmaterial zur Schlinge.', 'Bänder flach und parallel, ohne Verdrehung.', 'Enden mindestens 8 cm, vor jedem Gebrauch prüfen: Der Knoten lockert sich mit der Zeit.'),
    K('k10', 'Knoten', 'Schmetterlingsknoten: Einsatz?', 'Fixe Schlaufe mitten im Seil, in drei Richtungen belastbar.', 'Mittelperson in der Seilschaft, Fixseil, schadhafte Seilstelle überbrücken.', 'Auch nach Belastung gut lösbar.'),
    K('k11', 'Knoten', 'Kreuzklemmknoten und Kurzprusik beim Abseilen: Anordnung?', 'Rücksicherung unterhalb des Abseilgeräts, in der Beinschlaufe oder am Anseilring, Gerät verlängert.', 'Schlinge darf nicht bis ans Gerät reichen.', 'Seilenden mit Knoten sichern.', 'Vor dem Aushängen der Selbstsicherung Gerät und Klemmknoten belasten.'),
    K('k12', 'Knoten', 'Gardaklemme: Was ist das und wo ist die Grenze?', 'Rücklaufsperre aus zwei gleichen Karabinern, zum Beispiel für die lose Rolle.', 'Sperrt in eine Richtung, unter Last nicht lösbar.', 'Nicht zum Sichern von Personen im Vorstieg oder Nachstieg.'),
    K('k13', 'Knoten', 'Bremsknoten im Gletscherseil: Wann und wie?', 'In Zweierseilschaft auf verschneitem Gletscher.', 'Mehrere Knoten im Seil zwischen den Personen. Anzahl und Abstände nach aktueller Lehrmeinung (SAC) knüpfen.', 'Bremsen im Spaltenrand. Erschweren aber den Flaschenzug, darum Rettung mit loser Rolle am Restseil.'),
    K('k14', 'Knoten', 'Welche fünf Punkte gehören zum Partnercheck?', 'Gurt: korrekt angelegt und geschlossen.', 'Anseilknoten: im Gurt korrekt geknüpft.', 'Sicherung: Gerät richtig eingelegt, HMS-Karabiner geschlossen und verriegelt.', 'Material: ausreichend am Gurt der kletternden Person.', 'Seil: lang genug, Seilende durch einen Knoten gesichert.'),
    K('k15', 'Knoten', 'Weiches Auge (doppelter Bulin): Wofür und wie?', 'Zentralpunkt am Standplatz für Selbst- und Partnersicherung.', 'Aus einer 120 cm Bandschlinge mit doppeltem Bulin gelegt, vor der Tour vorbereitet, mit zwei Verschlusskarabinern griffbereit.', 'Belastet das Bandmaterial wenig, hohe Festigkeit, zieht sich unter Last nicht zu.'),
    K('k16', 'Knoten', 'Bandschlingen-Klemmknoten: Was unterscheidet ihn vom Prusik?', 'Alternative zum Prusik, besonders für Bandmaterial: auch schmale Schlingen klemmen gut.', 'Hält nur in eine Richtung optimal, in die andere lässt er sich verschieben.', 'Der Prusik klemmt in beide Richtungen.'),
    K('k17', 'Knoten', 'Welche drei Knotenarten werden unterschieden?', 'Anseilknoten (zum Beispiel gesteckter Achter).', 'Verbindungsknoten (zum Beispiel Sackstich, Ankerstich).', 'Sicherungs- und Klemmknoten (zum Beispiel Halbmastwurf, Mastwurf, Prusik).', 'Jeder Knoten schwächt Seil oder Band, darum präzis und sauber legen.'),
    K('w1', 'Wetter', 'Woran erkennen Sie eine nahende Kaltfront?', 'Föhn oder Südwestwind vorher, hohe Schleierwolken, die dichter werden.', 'Luftdruck fällt, Wind dreht und frischt auf.', 'Mit der Front: rascher Temperatursturz, Schauer, Gewitter, Schnee bis in tiefere Lagen.', 'Sicht und Fels werden schnell schlecht: früh umkehren.'),
    K('w2', 'Wetter', 'Anzeichen für Wärmegewitter am Nachmittag?', 'Schwüle am Morgen, Dunst, früh Quellwolken.', 'Quellwolken wachsen vor Mittag rasch in die Höhe, werden oben faserig (Amboss).', 'Türmchenwolken am Morgen (Altocumulus castellanus).', 'Folge: früh starten, mittags vom Grat und Gipfel weg sein.'),
    K('w3', 'Wetter', 'Wie schätzen Sie die Entfernung eines Gewitters?', 'Sekunden zwischen Blitz und Donner durch 3 ergibt rund Kilometer.', 'Unter 10 Sekunden: akute Gefahr.', 'Nach dem letzten Donner rund 30 Minuten warten.'),
    K('w4', 'Wetter', 'Föhn: Was bedeutet er für eine Tour?', 'Sturm in Föhntälern und auf Kämmen, oft gute Sicht.', 'Am Alpenhauptkamm und südlich davon Stau mit Niederschlag.', 'Bricht mit der Front rasch zusammen: Wettersturz.', 'Im Winter Triebschnee im Lee, Durchfeuchtung in tiefen Lagen.'),
    K('w5', 'Wetter', 'Wie verändert sich die Temperatur mit der Höhe und mit Wind?', 'Im Mittel rund 0.65 °C kälter pro 100 Höhenmeter.', 'Nullgradgrenze aus dem Bergwetter entscheidet über Vereisung und Schneefallgrenze.', 'Wind kühlt stark aus: bei 0 °C und 40 km/h fühlt es sich wie rund -8 °C an.'),
    K('w6', 'Wetter', 'Die Uhr zeigt eine steigende Höhe, obwohl Sie am gleichen Ort bleiben. Was bedeutet das?', 'Steigt die angezeigte Höhe am gleichen Ort, fällt der Druck: Verschlechterung.', 'Rund 1 hPa entspricht rund 8 m.', 'Rascher Druckfall über wenige Stunden: Front oder Sturm naht.'),
    K('w7', 'Wetter', 'Welche Quellen gehören zur Tourenplanung in der Schweiz?', 'MeteoSchweiz: Bergwetter, Gefahrenkarte, Niederschlagsradar.', 'SLF: Lawinenbulletin und Schneekarten (White Risk).', 'Webcams und Messstationen im Gebiet.', 'Am Vorabend und am Morgen prüfen, unterwegs laufend beobachten.'),
    K('w8', 'Wetter', 'Nebel oder Whiteout kündigt sich an: Was tun Sie vorher?', 'Standort sichern: Karte, Höhe, GPS-Punkt.', 'Rückweg und Auffanglinien festlegen (Grat, Bach, Weg).', 'Gruppe zusammenhalten, Abstände verkürzen.', 'Früh entscheiden: Umkehr ist bei Sicht einfacher.'),
    K('w9', 'Wetter', 'Welche Windzeichen deuten auf Triebschnee?', 'Schneefahnen an Graten, Wechten, Dünen und Windgangeln.', 'Frischer Triebschnee ist oft spröde und leicht auslösbar.', 'Liegt im Windschatten: Mulden, Rinnen, hinter Geländekanten.'),
    K('w10', 'Wetter', 'Wann ist ein stabiles Hoch trotzdem heikel?', 'Sommer: Tageserwärmung, Steinschlag und weiche Schneebrücken am Nachmittag.', 'Winter: Inversion mit Nebel unten, oben mild.', 'Frühling: Nassschneelawinen im Tagesgang, darum früh zurück sein.'),
    K('w11', 'Wetter', 'Wärmegewitter: Welche Alarmzeichen?', 'Keine oder wenig Taubildung am Morgen.', 'Schwülwarme Luft und wenig Wind.', 'Scharfe Wolkenränder und starke Quellung schon am Vormittag (Cumulus, dann zinnenartig, dann Amboss).', 'Möglich auch bei stabiler Hochdrucklage.'),
    K('w12', 'Wetter', 'Frontgewitter: Woran erkennen und was ist anders?', 'Dunkle Wolkenwand aus der Wetterrichtung.', 'Länger anhaltende Wetterverschlechterung über grosse Räume, ganzjährig möglich.', 'Meist mit Temperatursturz: Vereisung und Schneefall in der Höhe.', 'Wird in guten lokalen Wetterberichten angekündigt, darum in der Planung beachten.'),
    K('s1', 'Situation', 'Gewitter überrascht Sie am Grat. Was tun Sie?', 'Grat, Gipfel und Einzelbäume sofort verlassen, wenn möglich absteigen.', 'Abstand zu Drahtseilen, Leitern und Wasserläufen.', 'Kauerstellung auf isolierender Unterlage, Füsse zusammen, nicht an die Wand lehnen.', 'Gruppe verteilen, Metall weglegen, in absturzgefährdetem Gelände gesichert bleiben.'),
    K('s2', 'Situation', 'Wie lautet der Notruf in den Schweizer Bergen und was melden Sie?', 'Rega 1414 (App mit Standort), Wallis 144, europaweit 112.', 'Wo (Koordinaten, Höhe), was ist passiert, wie viele Verletzte, Zustand.', 'Wetter und Sicht vor Ort, Hindernisse für den Helikopter (Kabel, Seile).', 'Erreichbar bleiben, Akku schonen.'),
    K('s3', 'Situation', 'Alpines Notsignal und Zeichen für den Helikopter?', 'Notsignal: 6 Zeichen pro Minute (Licht, Pfiff, Ruf), eine Minute Pause, wiederholen.', 'Antwort: 3 Zeichen pro Minute.', 'Beide Arme schräg nach oben (Y): Ja, wir brauchen Hilfe.', 'Ein Arm oben, einer unten (N): Nein, keine Hilfe nötig.'),
    K('s4', 'Situation', 'Seilpartner stürzt in eine Spalte. Erste Schritte?', 'Sturz halten, stabile Position.', 'Verankerung bauen (T-Anker oder Eisschraube), Last übertragen, selbst gesichert bleiben.', 'Zum Spaltenrand vorgehen (gesichert), Kontakt aufnehmen, Rand entschärfen.', 'Rettung: Selbstaufstieg, Mannschaftszug oder lose Rolle. Bei Unsicherheit früh alarmieren.'),
    K('s5', 'Situation', 'Lawinenunfall: Ablauf der Kameradenrettung?', 'Überblick: Verschwindepunkt merken, eigene Sicherheit, alarmieren.', 'Alle LVS auf Suchen. Signalsuche, Grobsuche, Feinsuche am Schnee, dann sondieren.', 'Schaufeln von der Seite, zuerst Kopf und Atemwege frei.', 'Die ersten 15 Minuten entscheiden. Danach Erste Hilfe und Wärmeschutz.'),
    K('s6', 'Situation', 'Wie beurteilen Sie die Lawinengefahr systematisch?', 'Drei Filter: Planung zu Hause, Beurteilung im Gebiet, Einzelhang.', 'Je drei Faktoren: Verhältnisse, Gelände, Mensch.', 'Grafische Reduktionsmethode: Gefahrenstufe und Hangneigung kombinieren.', 'Kernzone des Bulletins beachten (Exposition, Höhe), Abstände halten.'),
    K('s7', 'Situation', 'Sie haben sich im Nebel verstiegen. Vorgehen?', 'Anhalten, Ruhe, Gruppe zusammen.', 'Standort bestimmen: GPS, Höhe, Geländeform.', 'Zum letzten sicheren Punkt zurück, nicht in unbekanntes Steilgelände absteigen.', 'Wenn es nicht weitergeht: geschützt warten, Wärmeschutz, alarmieren.'),
    K('s8', 'Situation', 'Unterkühlung erkennen und handeln?', 'Zeichen: Kältezittern, später Teilnahmslosigkeit, verwaschene Sprache, Zittern hört auf.', 'Vor Wind und Nässe schützen, trockene Kleider, Rettungsdecke, Isolation vom Boden.', 'Bei klarem Bewusstsein warme, gezuckerte Getränke.', 'Schwere Unterkühlung: nur schonend bewegen, flach lagern, alarmieren.'),
    K('s9', 'Situation', 'Steinschlaggefahr: Wie verhalten Sie sich?', 'Helm auf, Zonen einzeln und zügig queren.', 'Nicht in der Falllinie anderer aufsteigen oder rasten.', 'Früh unterwegs sein, bevor Sonne und Tauwetter Steine lösen.', 'Bei Auslösung laut «Stein» rufen. Deckung an die Wand, Kopf schützen.'),
    K('s10', 'Situation', 'Wann kehren Sie um?', 'Vorher festgelegte Umkehrzeit ist erreicht.', 'Wetter, Verhältnisse oder Gruppe entsprechen nicht dem Plan.', 'Mehrere kleine Warnzeichen kommen zusammen.', 'Entscheid an vorher bestimmten Checkpunkten treffen, nicht erst am Gipfelhang.'),
    K('s11', 'Situation', 'Verletzte Person kann nicht mehr gehen. Was sichern Sie zuerst?', 'Eigene Sicherheit und die der Gruppe, Unfallstelle sichern.', 'Bewusstsein, Atmung, starke Blutung prüfen und behandeln.', 'Wärmeschutz und Lagerung, Person nicht allein lassen.', 'Alarmieren, Landeplatz oder Windenstelle vorbereiten, lose Gegenstände sichern.'),
    K('s12', 'Situation', 'Was gehört auf jede Tour, auch auf kurze?', 'Erste-Hilfe-Set, Rettungsdecke oder Biwaksack, Stirnlampe.', 'Wärmeschicht, Wind- und Nässeschutz, Handschuhe, Mütze.', 'Karte offline, geladenes Telefon, Notfallgerät ohne Netz (zum Beispiel Satellit).', 'Jemand kennt Route und Rückkehrzeit.'),
    K('s13', 'Situation', 'Abseilen: Wie ist der Ablauf?', 'Selbstsicherung am Abseilstand einhängen.', 'Seil durchfädeln, zwei Seile mit Sackstich verbinden, Seilenden je mit Knoten sichern, Stränge einzeln auswerfen.', 'Kurzprusik um beide Stränge legen und in den Gurt hängen, dann Abseilgerät einlegen.', 'Seil straffen, Last auf das Gerät bringen, erst dann Selbstsicherung aushängen.', 'Abseilen in hüftbreiter Stellung, beide Hände unter dem Gerät, Seilenden im Blick.', 'Unten zuerst Selbstsicherung, dann Seil freigeben.'),
    K('s14', 'Situation', 'Standplatz: Reihenschaltung oder Kräfteverteilung?', 'Reihenschaltung bei soliden Fixpunkten (Bohrhaken): der untere Punkt trägt, der zweite ist Redundanz.', 'Kräfteverteilung bei fraglichen oder mobilen Fixpunkten: Last möglichst gleich auf alle Punkte.', 'Bricht ein Punkt aus, darf kein Ruck entstehen.', 'An fraglichen Fixpunkten immer Kräfteverteilung.'),
    K('s15', 'Situation', 'Baum als Fixpunkt: Worauf achten?', 'Baum lebt (grün), nicht abgestorben oder morsch.', 'Durchmesser mindestens beindick.', 'Schlinge mit Ankerstich um den Stamm, damit sie nicht nach oben wandert.', 'Nie das Seil direkt um den Baum umlenken, sondern über Schlinge und Karabiner.'),
    K('s16', 'Situation', 'Seilpartner kommt im Nachstieg nicht weiter: Wie hilft der Expressflaschenzug?', 'Sicherung mit Schleifknoten fixieren (bei Sicherungsplatte nicht nötig), Hände frei.', 'Kurzprusik auf den belasteten Strang, Karabiner einhängen, Bremsseil darin umlenken und nach oben führen.', 'Schleifknoten lösen, ziehen, Prusik jeweils wieder nach unten schieben.', 'Zughilfe, keine vollwertige Bergung.'),
    K('s17', 'Situation', 'Kein Netz für den Notruf: Was tun?', 'Notruffunktion des Telefons nutzen (112), sie sucht auch fremde Netze.', 'Standort wechseln.', 'SMS versuchen: Kontaktperson vor der Tour instruieren (Unfallort, Problem), sie alarmiert.', 'Sonst alpines Notsignal, auch nach einer Antwort weiter geben.'),
    K('s18', 'Situation', 'Ungeplantes Biwak: Was zählt?', 'Platz sicher vor Steinschlag, Lawinen, Gewitter und Absturz, windgeschützt.', 'Isolierende Unterlage: Seil, Rucksack oder Ausrüstung.', 'Zu zweit im Biwaksack, Körperwärme teilen.', 'Signalfarbe hilft den Suchenden.')
  ];
  /* Multiple Choice: je Karte die richtige Antwort zuerst, danach drei falsche. Reihenfolge wird beim Üben gemischt. */
  const MC = {
    k1: ['Durch beide Anseilschlaufen, parallel zurückgesteckt, festgezogen, Seilende rund 10 cm', 'Nur durch die Hüftschlaufe, Seilende möglichst kurz', 'In die Materialschlaufe, mit Karabiner gesichert', 'Durch beide Schlaufen, locker lassen, damit er sich leicht löst'],
    k2: ['Selbstsicherung am Stand, in der Länge verstellbar, im Verschlusskarabiner', 'Sichern des Vorsteigers mit dynamischer Bremswirkung', 'Verbinden zweier Seile zum Abseilen', 'Klemmknoten für den Aufstieg am Seil'],
    k3: ['Im HMS-Karabiner mit Verschluss, Bremsseil läuft nicht über den Schnapper', 'In jedem Karabiner, das Bremsseil läuft über den Schnapper', 'Nur zum Fixieren, nicht zum Sichern', 'Im Schnappkarabiner ohne Verschluss, damit das Seil frei läuft'],
    k4: ['Mit einem Schleifknoten um das Lastseil, hinterlegt mit Spierenstich oder Karabiner', 'Mit einem zweiten Halbmastwurf im selben Karabiner', 'Mit einem Sackstich im Bremsseil direkt am Karabiner', 'Gar nicht, er blockiert von selbst'],
    k5: ['Reepschnur deutlich dünner als das Seil, zwei bis drei saubere Wicklungen', 'Reepschnur gleich dick wie das Seil, eine Wicklung', 'Bandschlinge aus Dyneema, eine Wicklung genügt immer', 'Je dicker die Schnur, desto besser klemmt er'],
    k6: ['Seile verbinden zum Abseilen, Enden mindestens 30 cm, fest angezogen', 'Anseilen am Gurt beim Sportklettern', 'Sichern des Nachsteigers', 'Dauerhaftes Verbinden von Bandmaterial'],
    k7: ['Reepschnur dauerhaft zur Schlinge verbinden', 'Selbstsicherung am Stand', 'Anseilen in der Seilmitte', 'Blockieren des Halbmastwurfs unter Last lösbar'],
    k8: ['Schlinge schnell an Baum, Felskopf oder Gurt befestigen, schwächt aber die Schlinge', 'Zwei Seile verbinden', 'Dynamisch sichern', 'Rücklaufsperre im Flaschenzug'],
    k10: ['Fixe Schlaufe mitten im Seil, in drei Richtungen belastbar', 'Klemmknoten, der nur in eine Richtung hält', 'Knoten am Seilende gegen das Durchrutschen', 'Verbindung von Seil und Bandschlinge'],
    k12: ['Rücklaufsperre aus zwei gleichen Karabinern, nicht zum Sichern von Personen', 'Dynamische Sicherung für den Vorstieg', 'Knoten zum Anseilen am Gletscher', 'Klemmknoten aus Reepschnur für das Abseilen'],
    k14: ['Gurt, Anseilknoten, Sicherungsgerät mit verriegeltem Karabiner, Material, Seillänge und Seilende', 'Schuhe, Helm, Wetter, Uhrzeit, Topo', 'Nur der Anseilknoten, der Rest ist Sache jeder Person', 'Topo, Expressschlingen, Magnesium, Seillänge, Verpflegung'],
    k15: ['Zentralpunkt am Standplatz, aus einer 120 cm Bandschlinge, zieht sich unter Last nicht zu', 'Anseilknoten am Gurt für das Sportklettern', 'Klemmknoten für den Aufstieg am Seil', 'Verbindung zweier Seile zum Abseilen'],
    k16: ['Er hält nur in eine Richtung optimal und eignet sich besonders für Bandmaterial', 'Er klemmt in beide Richtungen und braucht Reepschnur', 'Er ist ein Anseilknoten', 'Er dient zum dynamischen Sichern im Karabiner'],
    k17: ['Anseilknoten, Verbindungsknoten, Sicherungs- und Klemmknoten', 'Feste Knoten, lose Knoten, Zierknoten', 'Seilknoten, Bandknoten, Karabinerknoten', 'Sommerknoten, Winterknoten, Rettungsknoten'],
    w11: ['Wenig Tau am Morgen, schwülwarme Luft, starke Quellwolken schon am Vormittag', 'Starker Tau, kühle trockene Luft, wolkenloser Himmel', 'Dunkle Wolkenwand aus der Wetterrichtung mit Temperatursturz', 'Hochnebel im Tal und Fernsicht in der Höhe'],
    w12: ['Dunkle Wolkenwand aus der Wetterrichtung, grossräumig, meist mit Temperatursturz', 'Lokale Quellwolke nach einem schwülen Vormittag', 'Sie treten nur im Hochsommer auf', 'Sie kommen ohne Vorzeichen und stehen in keinem Wetterbericht'],
    s13: ['?Abseilen: Wann wird die Selbstsicherung ausgehängt?', 'Erst wenn das Seil gestrafft ist und die Last auf dem Abseilgerät liegt', 'Sobald das Seil durch den Abseilpunkt gefädelt ist', 'Vor dem Einlegen des Abseilgeräts, damit die Hände frei sind', 'Sobald die Kurzprusik am Gurt hängt'],
    s14: ['?Zwei fragliche Fixpunkte am Stand: Welche Schaltung?', 'Immer eine Kräfteverteilung auf alle Punkte', 'Eine Reihenschaltung, der untere Punkt trägt allein', 'Nur den besseren der beiden Punkte verwenden', 'Am Körper sichern und auf den Stand verzichten'],
    s15: ['Lebend, mindestens beindick, Schlinge mit Ankerstich, Seil nie direkt um den Stamm', 'Jeder Baum genügt, das Seil wird direkt um den Stamm gelegt', 'Nur abgestorbene Bäume, weil sie trocken sind', 'Mindestens armdick, Schlinge lose über einen Ast'],
    s16: ['Sicherung fixieren, Kurzprusik auf den Laststrang, Bremsseil im Karabiner umlenken und ziehen', 'Seil ausbinden und zum Partner absteigen', 'Das Seil mit beiden Händen direkt hochziehen', 'Den Partner am Sicherungsgerät sofort ablassen'],
    s17: ['Notruffunktion (112) versuchen, Standort wechseln, SMS an instruierte Kontaktperson, sonst alpines Notsignal', 'Telefon ausschalten, um Akku zu sparen, und warten', 'Sofort allein absteigen und die verletzte Person zurücklassen', 'Nur rufen, Lichtsignale gelten nicht als Notsignal'],
    s18: ['Sicherer und windgeschützter Platz, isolierende Unterlage, zu zweit im Biwaksack', 'Auf dem Grat bleiben, damit man gesehen wird', 'Direkt auf den Fels setzen, der speichert Wärme', 'Getrennt lagern, damit jede Person mehr Platz hat'],
    w1: ['Schleierwolken werden dichter, Druck fällt, Wind dreht und frischt auf', 'Druck steigt, Wind schläft ein, klare Fernsicht', 'Morgennebel im Tal löst sich auf', 'Tau am Morgen und wolkenloser Himmel'],
    w2: ['Schwüle am Morgen und Quellwolken, die vor Mittag rasch in die Höhe wachsen', 'Kalte, trockene Luft und stahlblauer Himmel', 'Hochnebel mit Obergrenze auf 1500 m', 'Gleichmässig grauer Himmel mit Nieselregen'],
    w3: ['Sekunden zwischen Blitz und Donner durch 3 ergibt rund Kilometer', 'Sekunden mal 3 ergibt Kilometer', 'Die Helligkeit des Blitzes zeigt die Entfernung', 'Sekunden zwischen Blitz und Donner ergeben direkt Kilometer'],
    w4: ['Sturm auf Kämmen, Stau im Süden, Wettersturz beim Zusammenbruch', 'Windstille und stabile Verhältnisse für mehrere Tage', 'Dichter Nebel auf der Alpennordseite', 'Kälteeinbruch mit Schnee im Norden bei Föhnbeginn'],
    w5: ['Rund 0.65 °C kälter pro 100 Höhenmeter', 'Rund 0.1 °C kälter pro 100 Höhenmeter', 'Rund 2 °C kälter pro 100 Höhenmeter', 'Die Temperatur ändert sich mit der Höhe nicht'],
    w6: ['Der Luftdruck fällt, das Wetter verschlechtert sich eher', 'Der Luftdruck steigt, das Wetter bessert sich', 'Der Höhenmesser ist defekt', 'Es wird wärmer'],
    w9: ['Schneefahnen an Graten, Wechten, Dünen und frische Ablagerungen im Windschatten', 'Harter Harschdeckel am Morgen', 'Nasser Schnee an Südhängen am Nachmittag', 'Reif an Bäumen im Tal'],
    s1: ['Grat verlassen, Abstand zu Drahtseilen, Kauerstellung mit geschlossenen Füssen', 'Unter dem höchsten Einzelbaum Schutz suchen', 'Sich flach auf den Boden legen', 'Am Drahtseil bleiben, weil es den Strom ableitet'],
    s2: ['Rega 1414, im Wallis 144, europaweit 112', 'Rega 117, im Wallis 118', 'Überall 1818', 'Rega 144, im Wallis 1414'],
    s3: ['6 Zeichen pro Minute, eine Minute Pause, wiederholen', '3 Zeichen pro Minute, eine Minute Pause', 'Dauerton von einer Minute', '10 Zeichen pro Minute ohne Pause'],
    s5: ['Überblick und Alarm, LVS-Suche, sondieren, schaufeln, zuerst Atemwege frei', 'Zuerst ins Tal absteigen und Hilfe holen', 'Sofort überall sondieren, das LVS erst danach', 'Auf die organisierte Rettung warten, um keine Spuren zu zerstören'],
    s6: ['Verhältnisse, Gelände, Mensch auf drei Stufen: Planung, Gebiet, Einzelhang', 'Nur die Gefahrenstufe des Bulletins', 'Schneehöhe, Temperatur, Uhrzeit', 'Erfahrung der Gruppe, Spuren anderer, Bauchgefühl'],
    s8: ['Kältezittern, später Teilnahmslosigkeit und verwaschene Sprache; vor Wind und Nässe schützen', 'Rotes Gesicht und Schwitzen; kühlen und Schatten suchen', 'Starker Durst; viel kaltes Wasser geben', 'Kopfschmerz in der Höhe; sofort weiter aufsteigen'],
    s10: ['Wenn die festgelegte Umkehrzeit erreicht ist oder Wetter, Verhältnisse oder Gruppe nicht zum Plan passen', 'Erst wenn jemand verletzt ist', 'Nie, wenn der Gipfel weniger als eine Stunde entfernt ist', 'Nur wenn die ganze Gruppe einstimmig dafür ist']
  };
  const stand = () => { const d = T.data; if (!d.berg) d.berg = { k: {} }; if (!d.berg.k) d.berg.k = {}; return d.berg.k; };
  const faellig = thema => { const s = stand(), t = today(); return KARTEN.filter(c => (!thema || c.t === thema) && (!s[c.id] || s[c.id].f <= t)); };

  const SEITEN = [['', 'Übersicht'], ['knoten', 'Knotenkunde'], ['wetter', 'Wetterkunde'], ['situation', 'Situationskunde']];
  views.berg = (el, teil) => {
    teil = SEITEN.some(x => x[0] === teil) ? teil : '';
    const s = stand(), themen = ['Knoten', 'Wetter', 'Situation'], name = { Knoten: 'Knotenkunde', Wetter: 'Wetterkunde', Situation: 'Situationskunde' };
    const stage = h('div');
    const start = (thema, alle) => {
      let q = alle ? KARTEN.filter(c => !thema || c.t === thema) : faellig(thema); q = q.map(c => [Math.random(), c]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, 12); let i = 0, gut = 0;
      const show = () => {
        if (i >= q.length) { rc(stage, h('div', { class: 'card' }, h('h2', { style: 'margin-top:0' }, 'Runde beendet'), h('p', null, gut + ' von ' + q.length + ' gewusst. Nicht gewusste Karten kommen morgen wieder.'), h('button', { type: 'button', onclick: () => T.render() }, 'Zur Übersicht'))); return; }
        const c = q[i], ans = h('ul', { hidden: true, style: 'margin:12px 0 0;padding-left:20px' }, c.a.map(x => h('li', { style: 'margin:5px 0' }, x))), btn = h('div', { class: 'row', style: 'margin-top:14px' });
        const rate = ok => { const cur = s[c.id] ? s[c.id].s : 0, st = ok ? Math.min(STUFEN.length - 1, cur + 1) : 1; s[c.id] = { s: st, f: addDays(today(), ok ? STUFEN[st] : 1) }; if (ok) gut++; changed(); i++; show(); };
        const mc = MC[c.id];
        if (mc) {
          const eig = mc[0][0] === '?', frage = eig ? mc[0].slice(1) : c.f;
          const opts = (eig ? mc.slice(1) : mc).map((t, k) => ({ t, ok: k === 0 })).map(o => [Math.random(), o]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
          const box = h('div', { class: 'mc', role: 'group', 'aria-label': 'Antworten' }, opts.map(o => { const b = h('button', { type: 'button', class: 'ghost mcopt' }, o.t); b.onclick = () => { box.querySelectorAll('button').forEach((x, k) => { x.disabled = true; if (opts[k].ok) x.classList.add('right'); }); if (!o.ok) b.classList.add('wrong'); ans.hidden = false; rc(btn, h('b', { style: 'color:var(--' + (o.ok ? 'ok' : 'bad') + ')' }, o.ok ? 'Richtig.' : 'Nicht richtig.'), h('button', { type: 'button', onclick: () => rate(o.ok) }, 'Weiter')); }; return b; }));
          rc(btn); rc(stage, h('div', { class: 'card' }, h('div', { class: 'spread', style: 'margin-bottom:10px' }, h('span', { class: 'pill' }, name[c.t]), h('span', { class: 'small muted' }, 'Karte ' + (i + 1) + ' von ' + q.length)), h('h2', { style: 'margin:0 0 12px;font-size:20px;line-height:1.3' }, frage), box, ans, btn)); return;
        }
        rc(btn, h('button', { type: 'button', onclick: () => { ans.hidden = false; rc(btn, h('button', { type: 'button', onclick: () => rate(true) }, 'Gewusst'), h('button', { type: 'button', class: 'ghost', onclick: () => rate(false) }, 'Nicht gewusst')); } }, 'Antwort zeigen'));
        rc(stage, h('div', { class: 'card' }, h('div', { class: 'spread', style: 'margin-bottom:10px' }, h('span', { class: 'pill' }, name[c.t]), h('span', { class: 'small muted' }, 'Karte ' + (i + 1) + ' von ' + q.length)), h('h2', { style: 'margin:0;font-size:20px;line-height:1.3' }, c.f), ans, btn));
      };
      if (!q.length) { rc(stage, h('div', { class: 'card' }, h('p', { style: 'margin:0' }, 'Heute ist nichts fällig.'))); return; }
      show(); stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    const sicher = KARTEN.filter(c => s[c.id] && s[c.id].s >= 4).length, T1 = { knoten: 'Knoten', wetter: 'Wetter', situation: 'Situation' }[teil];
    const menu = h('nav', { class: 'subnav', 'aria-label': 'Bergwissen' }, SEITEN.map(([id, t]) => h('a', { href: '#berg' + (id ? '-' + id : ''), 'aria-current': id === teil ? 'page' : null }, t, id && faellig(T1 && id === teil ? T1 : { knoten: 'Knoten', wetter: 'Wetter', situation: 'Situation' }[id]).length ? h('span', { class: 'pill warn' }, String(faellig({ knoten: 'Knoten', wetter: 'Wetter', situation: 'Situation' }[id]).length)) : null)));
    const hinweis = h('p', { class: 'small muted', style: 'margin-top:14px' }, 'Auffrischung für Personen mit Ausbildung. Die Karten ersetzen weder einen Kurs noch das Üben am Seil. Knoten zusätzlich von Hand knüpfen. Grundlagen: Ortovox Safety Academy Lab Rock (mit dem Verband Deutscher Berg- und Skiführer), Lehrmeinung der Bergsportverbände (SAC «Bergsport Sommer» und «Bergsport Winter»), SLF, Rega. Im Zweifel gilt die aktuelle Ausgabe dieser Quellen.');
    const uebenKarte = t => h('div', { class: 'card' }, h('div', { class: 'spread' }, h('b', null, 'Üben: ' + name[t]), h('span', { class: 'pill' + (faellig(t).length ? ' warn' : '') }, faellig(t).length + ' fällig')),
      h('p', { class: 'small muted' }, KARTEN.filter(c => c.t === t).length + ' Karten, davon ' + KARTEN.filter(c => c.t === t && MC[c.id]).length + ' mit Auswahlantworten'), h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => start(t) }, 'Fällige üben'), h('button', { type: 'button', class: 'ghost', onclick: () => start(t, true) }, 'Alle mischen')));
    const nachschlagen = t => h('div', { class: 'card', style: 'margin-top:12px' }, h('h2', { style: 'margin-top:0' }, 'Nachschlagen'), KARTEN.filter(c => c.t === t).map(c => h('details', { class: 'nach' }, h('summary', null, c.f), h('ul', { style: 'margin:8px 0 4px;padding-left:20px' }, c.a.map(x => h('li', { style: 'margin:4px 0' }, x))))));
    if (!teil) {
      rc(el, h('h1', null, 'Bergwissen'), menu,
        h('p', { class: 'muted' }, 'Knoten, Wetter und Situationen zum Auffrischen. Was Sie wissen, kommt in wachsenden Abständen wieder (1, 3, 7, 16, 35, 80 Tage), was nicht, am nächsten Tag.'),
        h('div', { class: 'kpis', style: 'margin-bottom:12px' }, kpi(String(faellig().length), 'heute fällig'), kpi(sicher + ' von ' + KARTEN.length, 'sicher (ab 16 Tagen)'), kpi(String(KARTEN.length), 'Karten total')),
        h('div', { class: 'row', style: 'margin-bottom:12px' }, h('button', { type: 'button', onclick: () => start(null) }, 'Alle fälligen üben (höchstens 12)')),
        stage,
        h('div', { class: 'grid', style: 'margin-top:12px' }, [['knoten', 'Knoten', 'Acht Knoten als Animation mit Handgriffen, dazu die Karten zur Anwendung.'], ['wetter', 'Wetter', 'Wetterzeichen, Gewitter, Föhn, Temperatur und Wind.'], ['situation', 'Situation', 'Notfall, Abseilen, Standplatz, Lawine, Umkehr.']].map(([id, t, txt]) => h('a', { class: 'card tile', href: '#berg-' + id, style: 'text-decoration:none;color:inherit' }, h('div', { class: 'spread' }, h('b', null, name[t]), h('span', { class: 'pill' + (faellig(t).length ? ' warn' : '') }, faellig(t).length + ' fällig')), h('p', { class: 'small muted', style: 'margin:8px 0 0' }, txt)))),
        hinweis);
      return;
    }
    if (teil !== 'knoten') { rc(el, h('h1', null, name[T1]), menu, uebenKarte(T1), stage, nachschlagen(T1), hinweis); return; }
    /* Knotenkunde: ein Knoten gross, Auswahl über Unterpunkte */
    const buehne = h('div'), wahl = h('div', { class: 'subnav knw', role: 'group', 'aria-label': 'Knoten wählen' });
    const zeige = id => {
      const kn = window.Knoten.KNOTEN[id]; T.LS.set('bergKnoten', id);
      wahl.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.id === id)));
      const mk = t => h('canvas', { width: 900, height: 600, style: 'width:100%;aspect-ratio:3/2;display:block;border-radius:12px;background:#141a22;touch-action:none', role: 'img', 'aria-label': t + ' ' + kn.name });
      const cv = mk('Animation'), fix = mk('Fertiger Knoten in 3D'), K = kn.bau(), cap = h('p', { class: 'kcap' }, K.fertig || ''); let raf = 0, spiegel = false, yaw = .6, pitch = .4; cv.style.cursor = 'pointer'; fix.style.cursor = 'grab';
      const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const bild = (f, t) => { const txt = window.Knoten.zeichne3(cv, K, f, { spiegel, yaw: -.42 + (ruhig ? 0 : .16 * Math.sin(t / 1700)), pitch: .3 }); if (cap.textContent !== txt) cap.textContent = txt; };
      const fertig = () => window.Knoten.zeichne3(fix, K, 1, { spiegel, yaw, pitch, marken: false });
      const play = () => { cancelAnimationFrame(raf); const t0 = performance.now(), D = window.Knoten.dauer(K); const step = now => { const f = Math.min(1, (now - t0) / D); bild(f, now - t0); if (f < 1 && document.body.contains(cv)) raf = requestAnimationFrame(step); }; raf = requestAnimationFrame(step); };
      cv.onclick = play; bild(1, 0); fertig(); if (!ruhig) setTimeout(play, 300);
      /* Fertigen Knoten mit Maus oder Finger drehen */
      let zieh = null; fix.onpointerdown = e => { zieh = [e.clientX, e.clientY, yaw, pitch]; fix.setPointerCapture(e.pointerId); fix.style.cursor = 'grabbing'; };
      fix.onpointermove = e => { if (!zieh) return; yaw = zieh[2] + (e.clientX - zieh[0]) / 110; pitch = Math.max(-1.2, Math.min(1.2, zieh[3] + (e.clientY - zieh[1]) / 110)); fertig(); }; fix.onpointerup = fix.onpointercancel = () => { zieh = null; fix.style.cursor = 'grab'; };
      fix.tabIndex = 0; fix.onkeydown = e => { const d = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, -.15], ArrowDown: [0, .15] }[e.key]; if (!d) return; e.preventDefault(); yaw += d[0]; pitch = Math.max(-1.2, Math.min(1.2, pitch + d[1])); fertig(); };
      const seite = kn.seiten ? h('div', { class: 'row', role: 'group', 'aria-label': 'Bremshand', style: 'margin:10px 0 0' }, ['Bremshand rechts', 'Bremshand links'].map((t, i) => { const b = h('button', { type: 'button', class: i ? 'ghost mini' : 'mini', 'aria-pressed': String(!i) }, t); b.onclick = () => { spiegel = !!i; seite.querySelectorAll('button').forEach((x, k) => { x.className = k === i ? 'mini' : 'ghost mini'; x.setAttribute('aria-pressed', String(k === i)); }); fertig(); play(); }; return b; })) : null;
      rc(buehne, h('div', { class: 'card knoten' }, h('div', { class: 'spread', style: 'margin-bottom:8px' }, h('h2', { style: 'margin:0' }, kn.name), h('button', { type: 'button', class: 'ghost mini', onclick: play }, 'Abspielen')),
        h('div', { class: 'kngrid' }, h('div', null, h('div', { class: 'small muted', style: 'margin-bottom:4px' }, 'Schritt für Schritt'), cv, cap, seite), h('div', null, h('div', { class: 'small muted', style: 'margin-bottom:4px' }, 'Fertiger Knoten, zum Drehen ziehen'), fix)),
        h('p', { style: 'margin:12px 0 0' }, kn.text), kn.seiten ? h('p', { class: 'small muted' }, 'Bremshand rechts: Verschluss links, Bremsseil rechts am Karabinerrücken. Bremshand links: Karabiner umgekehrt einhängen, alles seitenverkehrt.') : null, kn.video ? h('p', { class: 'small' }, h('a', { href: kn.video, target: '_blank', rel: 'noopener noreferrer' }, 'Video von Ortovox ansehen')) : null));
    };
    window.Knoten.FOLGE.forEach(id => { const b = h('button', { type: 'button', class: 'ghost mini', 'aria-pressed': 'false' }, window.Knoten.KNOTEN[id].name.replace(/ \(.*/, '')); b.dataset.id = id; b.onclick = () => zeige(id); wahl.append(b); });
    rc(el, h('h1', null, 'Knotenkunde'), menu,
      h('p', { class: 'muted small' }, 'Die acht Knoten der Ortovox Safety Academy Lab Rock. In der Animation führt die Hand Seil, Reepschnur oder Bandschlinge Schritt für Schritt in 3D, der Text darunter nennt den Handgriff. Bei Halbmastwurf, Mastwurf und Ankerstich wird der Knoten zuerst in der Hand gelegt, dann wird der Karabiner mit offenem Verschluss eingehängt und zugeschraubt. Daneben (am Handy darunter) steht der fertige Knoten als 3D-Bild, das sich mit Maus oder Finger drehen lässt. Antippen der Animation startet sie neu. Die Zeichnungen sind eigene, vereinfachte Darstellungen, das Video zeigt das Legen am echten Seil.'),
      wahl, buehne, h('div', { style: 'height:12px' }), uebenKarte('Knoten'), stage, nachschlagen('Knoten'), hinweis);
    zeige(window.Knoten.KNOTEN[T.LS.get('bergKnoten', '')] ? T.LS.get('bergKnoten', '') : window.Knoten.FOLGE[0]);
  };
  T.berg = { KARTEN, faellig, MC };
})();
