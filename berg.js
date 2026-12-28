/* Knotenzeichnungen fürs Bergwissen: Seilverlauf in Legereihenfolge, gezeichnet auf Canvas.
   Jeder Strich hat eine Ebene z (0 = hinter dem Balken, höher = weiter vorne) und einen Startpunkt s0 auf der Gesamtlänge. */
(function (root) {
  const cr = (P, n = 24) => { const out = []; for (let i = 0; i < P.length - 1; i++) { const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, f = a => .5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3); out.push([f(0), f(1)]); } } out.push(P[P.length - 1]); return out; };
  const lens = S => { const L = [0]; for (let i = 1; i < S.length; i++) L.push(L[i - 1] + Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1])); return L; };
  const crossings = S => { const X = []; for (let i = 0; i < S.length - 1; i++) for (let j = i + 3; j < S.length - 1; j++) { const a = S[i], b = S[i + 1], c = S[j], d = S[j + 1], den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]); if (!den) continue; const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den, u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den; if (t >= 0 && t < 1 && u >= 0 && u < 1) X.push([i + t, j + u]); } return X; };
  const cut = (S, L, a, b) => { const out = []; for (let i = 0; i < S.length; i++) if (L[i] >= a && L[i] <= b) out.push(S[i]); return out; };
  /* Freier Knoten: Kurve, an jeder Kreuzung abwechselnd oben und unten (erster Durchgang laut «first») */
  function frei(P, first) {
    const S = cr(P), L = lens(S), X = crossings(S), at = v => { const i = Math.floor(v); return L[i] + (v - i) * (L[i + 1] - L[i]); };
    const vis = []; X.forEach((x, k) => { vis.push({ s: at(x[0]), k }); vis.push({ s: at(x[1]), k }); }); vis.sort((a, b) => a.s - b.s);
    const strokes = [{ p: S, z: 1, s0: 0 }]; let over = first === 'O', okAlt = true; const seen = {};
    for (const v of vis) { if (seen[v.k] != null && seen[v.k] === over) okAlt = false; seen[v.k] = over; if (over) strokes.push({ p: cut(S, L, v.s - 13, v.s + 13), z: 2, s0: Math.max(0, v.s - 13) }); over = !over; }
    return { strokes, n: X.length, code: vis.map(v => v.k + 1).join(' '), okAlt };
  }
  const seg = (z, ...P) => ({ z, p: P.length > 2 ? cr(P, 10) : P });
  function kette(list, balken) { let s = 0; const strokes = list.map(o => { const L = lens(o.p), r = { p: o.p, z: o.z, s0: s }; s += L[L.length - 1]; return r; }); return { strokes, balken }; }
  const KNOTEN = {
    sackstich: { name: 'Sackstich', text: 'Grundform im einfachen Strang. Als Schlaufe oder zum Verbinden zweier Seile wird er mit doppeltem Strang gleich gelegt.', bau: () => frei([[15, 120], [70, 122], [130, 118], [185, 95], [200, 60], [175, 32], [140, 40], [125, 75], [140, 115], [175, 150], [215, 140], [225, 105], [205, 78], [170, 70], [130, 78], [90, 60], [40, 40]], 'O') },
    achter: { name: 'Achterknoten', text: 'Grundform, locker gelegt. Zum Anseilen wird das Seilende durch die Anseilschlaufen geführt und folgt dem Knoten parallel zurück (gesteckter Achter).', bau: () => frei([[10, 100], [60, 100], [100, 100], [140, 100], [185, 98], [205, 70], [185, 42], [120, 34], [70, 45], [58, 75], [60, 100], [62, 130], [78, 152], [100, 156], [124, 150], [138, 128], [140, 100], [138, 78], [120, 66], [104, 78], [100, 100], [100, 130], [100, 156], [100, 195]], 'O') },
    mastwurf: { name: 'Mastwurf', text: 'Zwei gleich gelegte Schlingen. Beide Seilstränge laufen unter dem schrägen Strang durch und verlassen den Knoten in entgegengesetzter Richtung. Am Stand im Verschlusskarabiner.', bau: () => kette([seg(1, [120, 185], [120, 80]), seg(0, [120, 80], [110, 110]), seg(3, [110, 110], [185, 80]), seg(0, [185, 80], [165, 110]), seg(1, [165, 110], [165, 15])], [20, 80, 260, 30]) },
    ankerstich: { name: 'Ankerstich', text: 'Die Schlinge wird um den Fixpunkt gelegt, beide Stränge laufen durch die Bucht. Zug gleichmässig auf beide Stränge.', bau: () => kette([seg(1, [140, 185], [140, 110]), seg(0, [140, 110], [115, 80]), seg(3, [115, 80], [115, 118], [122, 132], [150, 135], [178, 132], [185, 118], [185, 80]), seg(0, [185, 80], [160, 110]), seg(1, [160, 110], [160, 185])], [20, 80, 260, 30]) }
  };
  /* Zeichnen bis zum Anteil f (0 bis 1) */
  function zeichne(cv, K, f) {
    const ctx = cv.getContext('2d'), k = cv.width / 300; ctx.setTransform(k, 0, 0, k, 0, 0); ctx.clearRect(0, 0, 300, 200); ctx.lineCap = ctx.lineJoin = 'round';
    let tot = 0; const info = K.strokes.map(s => { const L = lens(s.p); tot = Math.max(tot, s.z > 1 && !K.balken ? 0 : s.s0 + L[L.length - 1]); return L; }), pos = f * tot;
    const order = K.strokes.map((s, i) => i).sort((a, b) => K.strokes[a].z - K.strokes[b].z || a - b); let pole = !K.balken;
    for (const i of order) {
      const s = K.strokes[i], L = info[i], vis = pos - s.s0;
      if (!pole && s.z > 0) { pole = true; balken(ctx, K.balken); }
      if (vis <= 0) continue;
      const path = () => { ctx.beginPath(); ctx.moveTo(s.p[0][0], s.p[0][1]); for (let j = 1; j < s.p.length; j++) { if (L[j] <= vis) ctx.lineTo(s.p[j][0], s.p[j][1]); else { const t = (vis - L[j - 1]) / (L[j] - L[j - 1]); ctx.lineTo(s.p[j - 1][0] + (s.p[j][0] - s.p[j - 1][0]) * t, s.p[j - 1][1] + (s.p[j][1] - s.p[j - 1][1]) * t); break; } } };
      ctx.lineCap = s.z > 1 ? 'butt' : 'round'; if (s.z > 1) { ctx.strokeStyle = '#141a22'; ctx.lineWidth = 15; path(); ctx.stroke(); }
      ctx.strokeStyle = s.z === 0 ? '#8a5a3a' : '#c96f33'; ctx.lineWidth = 9.5; path(); ctx.stroke(); ctx.strokeStyle = s.z === 0 ? '#a96d45' : '#ff9a57'; ctx.lineWidth = 6.5; path(); ctx.stroke();
    }
    if (!pole) balken(ctx, K.balken);
    /* Seilspitze */
    const last = K.strokes.filter(s => (K.balken || s.z === 1) && pos > s.s0).pop(); if (last && f < 1) { const L = lens(last.p), vis = Math.min(pos - last.s0, L[L.length - 1]); let j = 1; while (j < L.length - 1 && L[j] < vis) j++; const t = (vis - L[j - 1]) / (L[j] - L[j - 1] || 1), x = last.p[j - 1][0] + (last.p[j][0] - last.p[j - 1][0]) * t, y = last.p[j - 1][1] + (last.p[j][1] - last.p[j - 1][1]) * t; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 4.2, 0, 7); ctx.fill(); }
    ctx.lineCap = 'round';
  }
  function balken(ctx, b) { const g = ctx.createLinearGradient(0, b[1], 0, b[1] + b[3]); g.addColorStop(0, '#aeb7c2'); g.addColorStop(.5, '#7d8794'); g.addColorStop(1, '#4d5560'); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(b[0], b[1], b[2], b[3], b[3] / 2); ctx.fill(); }
  root.Knoten = { KNOTEN, zeichne, frei };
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
    K('k14', 'Knoten', 'Was gehört zum Partnercheck vor jedem Start?', 'Gurt: Schnalle und Sitz.', 'Anseilknoten: richtig geknüpft, festgezogen, durch beide Schlaufen.', 'Sicherung: Gerät richtig eingelegt, Karabiner verschlossen.', 'Seilende: Knoten im Ende, Seil lang genug.'),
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
    K('s12', 'Situation', 'Was gehört auf jede Tour, auch auf kurze?', 'Erste-Hilfe-Set, Rettungsdecke oder Biwaksack, Stirnlampe.', 'Wärmeschicht, Wind- und Nässeschutz, Handschuhe, Mütze.', 'Karte offline, geladenes Telefon, Notfallgerät ohne Netz (zum Beispiel Satellit).', 'Jemand kennt Route und Rückkehrzeit.')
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
    k14: ['Gurt, Anseilknoten, Sicherungsgerät mit Karabiner, Seilende', 'Schuhe, Helm, Wetter, Uhrzeit', 'Nur der Anseilknoten, der Rest ist Sache jeder Person', 'Topo, Expressschlingen, Magnesium, Seillänge'],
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

  views.berg = el => {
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
          const opts = mc.map((t, k) => ({ t, ok: k === 0 })).map(o => [Math.random(), o]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
          const box = h('div', { class: 'mc', role: 'group', 'aria-label': 'Antworten' }, opts.map(o => { const b = h('button', { type: 'button', class: 'ghost mcopt' }, o.t); b.onclick = () => { box.querySelectorAll('button').forEach((x, k) => { x.disabled = true; if (opts[k].ok) x.classList.add('right'); }); if (!o.ok) b.classList.add('wrong'); ans.hidden = false; rc(btn, h('b', { style: 'color:var(--' + (o.ok ? 'ok' : 'bad') + ')' }, o.ok ? 'Richtig.' : 'Nicht richtig.'), h('button', { type: 'button', onclick: () => rate(o.ok) }, 'Weiter')); }; return b; }));
          rc(btn); rc(stage, h('div', { class: 'card' }, h('div', { class: 'spread', style: 'margin-bottom:10px' }, h('span', { class: 'pill' }, name[c.t]), h('span', { class: 'small muted' }, 'Karte ' + (i + 1) + ' von ' + q.length)), h('h2', { style: 'margin:0 0 12px;font-size:20px;line-height:1.3' }, c.f), box, ans, btn)); return;
        }
        rc(btn, h('button', { type: 'button', onclick: () => { ans.hidden = false; rc(btn, h('button', { type: 'button', onclick: () => rate(true) }, 'Gewusst'), h('button', { type: 'button', class: 'ghost', onclick: () => rate(false) }, 'Nicht gewusst')); } }, 'Antwort zeigen'));
        rc(stage, h('div', { class: 'card' }, h('div', { class: 'spread', style: 'margin-bottom:10px' }, h('span', { class: 'pill' }, name[c.t]), h('span', { class: 'small muted' }, 'Karte ' + (i + 1) + ' von ' + q.length)), h('h2', { style: 'margin:0;font-size:20px;line-height:1.3' }, c.f), ans, btn));
      };
      if (!q.length) { rc(stage, h('div', { class: 'card' }, h('p', { style: 'margin:0' }, 'Heute ist nichts fällig.'))); return; }
      show(); stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    const sicher = KARTEN.filter(c => s[c.id] && s[c.id].s >= 4).length;
    rc(el, h('h1', null, 'Bergwissen'),
      h('p', { class: 'muted' }, 'Knoten, Wetter und Situationen zum Auffrischen. Was Sie wissen, kommt in wachsenden Abständen wieder (1, 3, 7, 16, 35, 80 Tage), was nicht, am nächsten Tag.'),
      h('div', { class: 'kpis', style: 'margin-bottom:12px' }, kpi(String(faellig().length), 'heute fällig'), kpi(sicher + ' von ' + KARTEN.length, 'sicher (ab 16 Tagen)'), kpi(String(KARTEN.length), 'Karten total')),
      h('div', { class: 'grid', style: 'margin-bottom:12px' }, themen.map(t => h('div', { class: 'card' }, h('div', { class: 'spread' }, h('b', null, name[t]), h('span', { class: 'pill' + (faellig(t).length ? ' warn' : '') }, faellig(t).length + ' fällig')),
        h('p', { class: 'small muted' }, KARTEN.filter(c => c.t === t).length + ' Karten'), h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => start(t) }, 'Fällige üben'), h('button', { type: 'button', class: 'ghost', onclick: () => start(t, true) }, 'Alle mischen'))))),
      h('div', { class: 'row', style: 'margin-bottom:12px' }, h('button', { type: 'button', onclick: () => start(null) }, 'Alle fälligen üben (höchstens 12)')),
      stage,
      h('h2', { style: 'margin-top:18px' }, 'Knoten animiert'),
      h('p', { class: 'muted small' }, 'Der Seilverlauf wird in der Reihenfolge des Legens gezeichnet. Antippen startet die Animation neu. Animiert sind bisher Sackstich, Achterknoten, Mastwurf und Ankerstich.'),
      h('div', { class: 'grid' }, Object.values(window.Knoten.KNOTEN).map(kn => { const cv = h('canvas', { width: 600, height: 400, style: 'width:100%;aspect-ratio:3/2;display:block;border-radius:12px;background:#141a22;cursor:pointer', role: 'img', 'aria-label': 'Animation ' + kn.name }), K = kn.bau(); let raf = 0;
        const play = () => { cancelAnimationFrame(raf); const t0 = performance.now(), D = 5200; const step = now => { const f = Math.min(1, (now - t0) / D); window.Knoten.zeichne(cv, K, f); if (f < 1 && document.body.contains(cv)) raf = requestAnimationFrame(step); }; raf = requestAnimationFrame(step); };
        cv.onclick = play; window.Knoten.zeichne(cv, K, 1); if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setTimeout(play, 400);
        return h('div', { class: 'card' }, h('div', { class: 'spread', style: 'margin-bottom:8px' }, h('b', null, kn.name), h('button', { type: 'button', class: 'ghost mini', onclick: play }, 'Abspielen')), cv, h('p', { class: 'small muted', style: 'margin:8px 0 0' }, kn.text)); })),
      h('p', { class: 'small muted', style: 'margin-top:12px' }, 'Auffrischung für Personen mit Ausbildung. Die Karten ersetzen weder einen Kurs noch das Üben am Seil. Knoten zusätzlich von Hand knüpfen. Grundlagen: Lehrmeinung der Bergsportverbände (SAC «Bergsport Sommer» und «Bergsport Winter»), SLF, Rega. Im Zweifel gilt die aktuelle Ausgabe dieser Quellen.'));
  };
  T.berg = { KARTEN, faellig, MC };
})();
