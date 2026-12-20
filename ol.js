/* Trainingsportal: OL-Karte hochladen (Foto oder PDF), Bahn einzeichnen, GPS-Spur einpassen, Routenanalyse. */
'use strict';
{
const T = window.TA;
const { h, rc, icu, store, toast, ask, md, fmtT, fmtDs, addDays } = T;

/* ---------- lokale Ablage der Kartenbilder (zusätzlich zum Speicherordner) ---------- */
function kdb() {
  return new Promise((res, rej) => { const q = indexedDB.open('trainingsportal-karten', 1); q.onupgradeneeded = () => q.result.createObjectStore('k'); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}
async function kGet(id) { try { const db = await kdb(); return await new Promise(r => { const q = db.transaction('k').objectStore('k').get(id); q.onsuccess = () => r(q.result || null); q.onerror = () => r(null); }); } catch { return null; } }
async function kSet(id, v) { try { const db = await kdb(); await new Promise(r => { const t = db.transaction('k', 'readwrite'); v == null ? t.objectStore('k').delete(id) : t.objectStore('k').put(v, id); t.oncomplete = r; t.onerror = r; }); } catch { /* nur Zwischenspeicher */ } }

/* Kartenbilder, die nur auf diesem Gerät liegen (Upload ohne Verbindung zum Speicher), nachträglich in den Speicherordner übertragen, damit sie auf allen Geräten erscheinen. */
let pushing = false;
async function pushMaps() {
  if (pushing || !store.ready()) return; pushing = true; let n = 0;
  try { for (const r of T.data.ollaeufe || []) { if (!r.karte || r.karte.imOrdner) continue; const blob = await kGet(r.id); if (!blob) continue; await store.putFile('karten', r.id + '.jpg', blob); r.karte.imOrdner = true; n++; } } catch (e) { console.warn('Kartenbild nicht übertragen', e); }
  pushing = false; if (n) { T.changed(); toast(n === 1 ? 'Kartenbild in den Speicherordner übertragen' : n + ' Kartenbilder in den Speicherordner übertragen', 5000); }
}
addEventListener('ta-store-ready', () => setTimeout(pushMaps, 2500));

/* ---------- Datei zu JPEG ---------- */
const MAXPX = 3000;
async function fileToCanvas(file) {
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdfjs = await import('./vendor/pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.mjs', document.baseURI).href;
    const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const page = await doc.getPage(1), v1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(5, MAXPX / Math.max(v1.width, v1.height)) });
    cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: ctx, canvas: cv, viewport: vp }).promise;
    return { cv, pages: doc.numPages };
  }
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, MAXPX / Math.max(bmp.width, bmp.height));
  cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  return { cv, pages: 1 };
}
const toJpeg = (cv, q = .88) => new Promise(r => cv.toBlob(r, 'image/jpeg', q));

/* ---------- Geometrie ---------- */
const RAD = Math.PI / 180;
function hav(a, b) { const dla = (b.la - a.la) * RAD, dlo = (b.lo - a.lo) * RAD, q = Math.sin(dla / 2) ** 2 + Math.cos(a.la * RAD) * Math.cos(b.la * RAD) * Math.sin(dlo / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(q)); }
/* Ähnlichkeitsabbildung w = a*z + b (komplex), kleinste Quadrate. z: GPS in Metern (y nach Süden), w: Bildpunkte. */
function solve(Z, W) {
  const n = Z.length; let zx = 0, zy = 0, wx = 0, wy = 0;
  for (let i = 0; i < n; i++) { zx += Z[i][0]; zy += Z[i][1]; wx += W[i][0]; wy += W[i][1]; }
  zx /= n; zy /= n; wx /= n; wy /= n;
  let re = 0, im = 0, den = 0;
  for (let i = 0; i < n; i++) { const ax = Z[i][0] - zx, ay = Z[i][1] - zy, bx = W[i][0] - wx, by = W[i][1] - wy; re += bx * ax + by * ay; im += by * ax - bx * ay; den += ax * ax + ay * ay; }
  if (!den) return null;
  const a = [re / den, im / den], b = [wx - (a[0] * zx - a[1] * zy), wy - (a[1] * zx + a[0] * zy)];
  let err = 0; for (let i = 0; i < n; i++) { const p = apply({ a, b }, Z[i]); err += (p[0] - W[i][0]) ** 2 + (p[1] - W[i][1]) ** 2; }
  return { a, b, rms: Math.sqrt(err / n), scale: Math.hypot(a[0], a[1]) };
}
const apply = (f, z) => [f.a[0] * z[0] - f.a[1] * z[1] + f.b[0], f.a[1] * z[0] + f.a[0] * z[1] + f.b[1]];

async function loadTrack(id) {
  const st = await T.getStreams(id), ll = T.latlngOf(st), time = T.streamOf(st, 'time'), dist = T.streamOf(st, 'distance'), hr = T.streamOf(st, 'heartrate');
  const P = []; let la0 = null, lo0 = null, acc = 0;
  ll.forEach((p, i) => {
    if (!p) return; if (la0 == null) { la0 = p[0]; lo0 = p[1]; }
    const q = { la: p[0], lo: p[1], t: time ? time[i] : i, hr: hr ? hr[i] : null, x: (p[1] - lo0) * Math.cos(la0 * RAD) * 111320, y: -(p[0] - la0) * 110540 };
    if (P.length) acc += hav(P[P.length - 1], q);
    q.d = dist && dist[i] != null ? dist[i] : acc; P.push(q);
  });
  if (P.length < 2) throw new Error('Diese Einheit enthält keine GPS-Spur.');
  P.o = { la: la0, lo: lo0 };
  return P;
}
function posAt(P, t) {
  if (t <= P[0].t) return { ...P[0], i: 0 };
  if (t >= P[P.length - 1].t) return { ...P[P.length - 1], i: P.length - 1 };
  let lo = 0, hi = P.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m].t <= t) lo = m; else hi = m; }
  const A = P[lo], B = P[hi], k = (t - A.t) / (B.t - A.t || 1), mix = key => A[key] + (B[key] - A[key]) * k;
  return { x: mix('x'), y: mix('y'), la: mix('la'), lo: mix('lo'), d: mix('d'), t, i: lo };
}

/* ---------- Baustein in der Laufansicht ---------- */
T.olExtra = (r, drawLegs) => {
  const sec = h('section');
  const mapBox = h('div', { class: 'map tall', hidden: true });
  const geoBox = h('div', { class: 'map', hidden: true, style: 'margin-top:8px' });
  const geoHint = h('p', { class: 'small', hidden: true, style: 'margin:8px 0 0;font-weight:600' });
  const status = h('p', { class: 'muted small', style: 'margin:8px 0 0' });
  const tools = h('div', { class: 'row', style: 'margin:10px 0' });
  const anaBox = h('div');
  let map = null, mode = null, imgUrl = null, edit = false, P = null, fit = null, course = null, trackL = null, selLeg = 0, busy = false;
  let refOn = false, pend = null, gmap = null, gLay = null;
  r.bahn = r.bahn || []; r.ref = r.ref || [];
  const proj = (la, lo) => [(lo - P.o.lo) * Math.cos(P.o.la * RAD) * 111320, -(la - P.o.la) * 110540];
  const numIcon = (n, col) => L.divIcon({ className: '', html: '<div style="width:22px;height:22px;margin:-5px;border-radius:4px;background:' + col + ';color:#fff;font:700 13px/22px sans-serif;text-align:center;box-shadow:0 0 0 2px #fff">' + n + '</div>', iconSize: [12, 12] });

  const legs = () => (r.posten || []).map(p => p.zeit).filter(z => z > 0);
  const cum = () => { const c = [0]; legs().forEach(z => c.push(c[c.length - 1] + z)); return c; };
  const off = () => Number(r.gpsOffset) || 0;
  const nCtl = () => Math.min(r.bahn.length, legs().length + 1);
  const R = () => r.karte ? Math.max(r.karte.w, r.karte.h) / 55 : 20;
  const ll = p => [-p[1], p[0]];
  const label = i => i === 0 ? 'Start' : (legs().length && i === legs().length ? 'Ziel' : String(i));

  function fitNow(auto) {
    fit = null; if (!P || !r.karte) return;
    /* Einpassung über Referenzpunkte (gleiche Stelle auf OL-Karte und Landeskarte): braucht keine Zwischenzeiten. */
    if (r.ref.length >= 2) {
      fit = solve(r.ref.map(q => proj(q.la, q.lo)), r.ref.map(q => q.img)); if (!fit) return; fit.ref = true;
      const m = nCtl(), cc = cum();
      if (auto && m >= 2 && legs().length) {
        const maxO = Math.max(0, P[P.length - 1].t - P[0].t - cc[m - 1]), step = Math.max(1, Math.ceil(maxO / 5000)); let be = Infinity, bo = null;
        for (let o = 0; o <= maxO; o += step) { let e = 0; for (let i = 0; i < m; i++) { const q = posAt(P, P[0].t + o + cc[i]), w = apply(fit, [q.x, q.y]); e += (w[0] - r.bahn[i][0]) ** 2 + (w[1] - r.bahn[i][1]) ** 2; } if (e < be) { be = e; bo = P[0].t + o; } }
        if (bo != null) r.gpsOffset = Math.round(bo);
      }
      return;
    }
    const n = nCtl(), c = cum(); if (n < 2) return;
    const W = r.bahn.slice(0, n);
    const at = o => solve(c.slice(0, n).map(t => { const q = posAt(P, o + t); return [q.x, q.y]; }), W);
    if (auto && n >= 3) {
      const maxO = Math.max(0, P[P.length - 1].t - P[0].t - c[n - 1]), step = Math.max(1, Math.ceil(maxO / 5000));
      let best = null, bo = 0;
      for (let o = 0; o <= maxO; o += step) { const f = at(P[0].t + o); if (f && (!best || f.rms < best.rms)) { best = f; bo = P[0].t + o; } }
      if (best) { r.gpsOffset = Math.round(bo); fit = best; return; }
    }
    fit = at(off());
  }
  function legGps() {
    if (!P || !legs().length) return false;
    const c = cum(), end = P[P.length - 1].t; let any = false;
    r.posten.forEach((p, i) => {
      const t0 = off() + c[i], t1 = off() + c[i + 1];
      if (!(p.zeit > 0) || t1 > end + 5) { delete p.gps; return; }
      const A = posAt(P, t0), B = posAt(P, t1); let hs = 0, hn = 0;
      for (let k = A.i; k <= B.i; k++) if (P[k].hr) { hs += P[k].hr; hn++; }
      p.gps = { dist: Math.round(B.d - A.d), luft: Math.round(hav(A, B)), hf: hn ? Math.round(hs / hn) : null }; any = true;
    });
    return any;
  }
  function draw() {
    if (!map) return;
    course.clearLayers(); trackL.clearLayers();
    const c = cum(), mg = '#c2185b';
    if (mode === 'img') {
      const rad = R(), B = r.bahn;
      for (let i = 1; i < B.length; i++) {
        const dx = B[i][0] - B[i - 1][0], dy = B[i][1] - B[i - 1][1], L0 = Math.hypot(dx, dy); if (L0 <= 2 * rad) continue;
        const ux = dx / L0 * rad, uy = dy / L0 * rad;
        L.polyline([ll([B[i - 1][0] + ux, B[i - 1][1] + uy]), ll([B[i][0] - ux, B[i][1] - uy])], { color: mg, weight: 2.5, interactive: false }).addTo(course);
      }
      B.forEach((p, i) => {
        const lb = label(i), o = { color: mg, weight: 2.5, fill: false, interactive: false };
        if (i === 0) L.polygon([0, 1, 2].map(k => { const an = -Math.PI / 2 + k * 2 * Math.PI / 3; return ll([p[0] + Math.cos(an) * rad * 1.15, p[1] + Math.sin(an) * rad * 1.15]); }), o).addTo(course);
        else { L.circle(ll(p), { ...o, radius: rad }).addTo(course); if (lb === 'Ziel') L.circle(ll(p), { ...o, radius: rad * .7 }).addTo(course); }
        L.marker(ll(p), { opacity: 0, interactive: false }).addTo(course).bindTooltip(lb, { permanent: true, direction: 'right', offset: [10, -10], className: 'ctl-lbl' });
        if (edit) {
          const m = L.marker(ll(p), { draggable: true, title: lb + ' verschieben', icon: L.divIcon({ className: '', html: '<div style="width:18px;height:18px;margin:-3px;border-radius:50%;background:#fff;border:3px solid #c2185b"></div>', iconSize: [12, 12] }) }).addTo(course);
          m.on('dragend', () => { const q = m.getLatLng(); r.bahn[i] = [Math.round(q.lng), Math.round(-q.lat)]; T.changed(); refit(); });
        }
      });
      if (refOn) { r.ref.forEach((q, i) => L.marker(ll(q.img), { icon: numIcon(i + 1, '#2e7d32'), interactive: false }).addTo(course)); if (pend) L.marker(ll(pend), { icon: numIcon(r.ref.length + 1, '#ef6c00'), interactive: false }).addTo(course); }
      if (P && fit) {
        const pts = P.map(q => ll(apply(fit, [q.x, q.y])));
        L.polyline(pts, { color: '#0d47a1', weight: 3, opacity: .8, interactive: false }).addTo(trackL);
        if (selLeg && c[selLeg] != null) { const a = posAt(P, off() + c[selLeg - 1]).i, b = posAt(P, off() + c[selLeg]).i + 1; const seg = L.polyline(pts.slice(a, b + 1), { color: '#ff6f00', weight: 5, opacity: .95, interactive: false }).addTo(trackL); if (seg.getLatLngs().length > 1) map.fitBounds(seg.getBounds().pad(.6)); }
      }
    } else if (P) {
      const pts = P.map(q => [q.la, q.lo]);
      L.polyline(pts, { color: '#0d47a1', weight: 3, opacity: .85 }).addTo(trackL);
      if (legs().length) c.forEach((t, i) => { const q = posAt(P, off() + t); L.circleMarker([q.la, q.lo], { radius: 9, color: mg, weight: 2.5, fill: false }).addTo(course).bindTooltip(label(i), { permanent: true, direction: 'right', offset: [8, -8], className: 'ctl-lbl' }); });
      if (selLeg && c[selLeg] != null) { const a = posAt(P, off() + c[selLeg - 1]).i, b = posAt(P, off() + c[selLeg]).i + 1; const seg = L.polyline(pts.slice(a, b + 1), { color: '#ff6f00', weight: 5 }).addTo(trackL); if (seg.getLatLngs().length > 1) map.fitBounds(seg.getBounds().pad(.6)); }
    }
    say();
  }
  function say() {
    const n = r.bahn.length, need = legs().length + 1, t = [];
    if (r.karte) t.push(n ? n + ' Punkte gesetzt' + (legs().length ? ' von ' + need + ' (Start, Posten, Ziel)' : '') + '.' : 'Bahn einzeichnen: «Posten setzen» einschalten und nacheinander Start, alle Posten und das Ziel antippen.');
    if (P && r.karte && !fit) t.push('Für die gelaufene Route auf der Karte «Route einpassen» wählen und mindestens 2 gemeinsame Punkte setzen. Das geht ohne Zwischenzeiten.' + (legs().length ? ' Alternativ Start und 2 Posten setzen, dann passt die App die Spur über die Postenzeiten ein.' : ''));
    if (P && fit && fit.ref) t.push('Route über ' + r.ref.length + ' Referenzpunkte eingepasst' + (r.ref.length >= 3 ? ', Abweichung im Mittel ' + (fit.rms / fit.scale).toFixed(0) + ' m.' : '. Ein dritter Punkt erhöht die Genauigkeit und zeigt die Abweichung.') + (legs().length ? ' Start der Laufzeit bei ' + fmtT(off()) + ' der Aufzeichnung.' : ''));
    if (P && fit && !fit.ref) t.push('GPS-Spur eingepasst, Abweichung an den Posten im Mittel ' + (fit.rms / fit.scale).toFixed(0) + ' m. Start der Laufzeit bei ' + fmtT(off()) + ' der Aufzeichnung.');
    if (P && !r.karte) t.push(legs().length ? 'Posten sind aus den Zwischenzeiten geschätzt (Start der Laufzeit bei ' + fmtT(off()) + ' der Aufzeichnung).' : 'Mit Zwischenzeiten werden die Posten auf der Spur markiert.');
    status.textContent = t.join(' ');
    geoHint.hidden = !refOn;
    geoHint.textContent = !refOn ? '' : pend ? 'Schritt 2: Dieselbe Stelle unten auf der Landeskarte antippen (Punkt ' + (r.ref.length + 1) + ').' : 'Schritt 1: Oben auf der OL-Karte eine eindeutige Stelle antippen, z. B. Wegkreuzung, Hausecke, Start. Punkte möglichst weit auseinander wählen.' + (r.ref.length ? ' Bisher ' + r.ref.length + ' gesetzt.' : '');
  }
  /* Landeskarte mit GPS-Spur für die Referenzpunkte */
  function drawGeo() { if (!gmap) return; gLay.clearLayers(); r.ref.forEach((q, i) => L.marker([q.la, q.lo], { icon: numIcon(i + 1, '#2e7d32'), interactive: false }).addTo(gLay)); }
  function setRef(on) {
    refOn = on && !!P && !!r.karte; pend = null; if (refOn) edit = false;
    if (gmap) { gmap.remove(); gmap = null; }
    geoBox.hidden = !refOn; mapBox.classList.toggle('half', refOn); geoBox.classList.toggle('half', refOn);
    if (refOn) {
      gmap = L.map(geoBox); const bl = T.baseLayers(), ch = P[0].la > 45.7 && P[0].la < 47.9 && P[0].lo > 5.8 && P[0].lo < 10.6;
      (ch ? bl['Landeskarte (swisstopo)'] : bl['OpenStreetMap']).addTo(gmap); L.control.layers(bl).addTo(gmap);
      L.polyline(P.map(q => [q.la, q.lo]), { color: '#0d47a1', weight: 3, opacity: .8, interactive: false }).addTo(gmap);
      gLay = L.layerGroup().addTo(gmap); gmap.fitBounds(L.latLngBounds(P.map(q => [q.la, q.lo])).pad(.15));
      gmap.on('click', e => {
        if (!pend) { toast('Zuerst oben auf der OL-Karte die Stelle antippen.'); return; }
        r.ref.push({ img: pend, la: +e.latlng.lat.toFixed(6), lo: +e.latlng.lng.toFixed(6) }); pend = null; T.changed(); drawGeo(); refit();
        if (r.ref.length === 2) toast('Route eingepasst. Weitere Punkte verbessern die Genauigkeit.', 5000);
      });
      drawGeo();
    }
    if (map) map.invalidateSize(); draw(); drawTools();
  }
  /* Postenzeiten aus der GPS-Spur: Für jeden Posten der Bahn wird in Laufrichtung der nächste Punkt der Spur gesucht. */
  function derive() {
    const n = r.bahn.length; if (!P || !fit || n < 2) return;
    const Q = P.map(q => apply(fit, [q.x, q.y])), N = Q.length; if (N <= n) return;
    const d2 = (i, k) => (Q[k][0] - r.bahn[i][0]) ** 2 + (Q[k][1] - r.bahn[i][1]) ** 2;
    let prev = new Float64Array(N); for (let k = 0; k < N; k++) prev[k] = d2(0, k);
    const back = [];
    for (let i = 1; i < n; i++) {
      const cur = new Float64Array(N).fill(Infinity), bk = new Int32Array(N).fill(-1); let best = Infinity, bi = -1;
      for (let k = i; k < N; k++) { if (prev[k - 1] < best) { best = prev[k - 1]; bi = k - 1; } cur[k] = best + d2(i, k); bk[k] = bi; }
      back.push(bk); prev = cur;
    }
    let k = 0; for (let j = 1; j < N; j++) if (prev[j] < prev[k]) k = j;
    const idx = new Array(n); idx[n - 1] = k; for (let i = n - 1; i >= 1; i--) { k = back[i - 1][k]; idx[i - 1] = k; }
    /* Start: letzter Punkt in der Nähe des Startpunkts, damit Wartezeit vor dem Loslaufen nicht mitzählt */
    const tol = Math.max(d2(0, idx[0]) * 2.25, (8 * fit.scale) ** 2); while (idx[0] + 1 < idx[1] && d2(0, idx[0] + 1) <= tol) idx[0]++;
    const old = r.posten || [], worst = Math.sqrt(Math.max(...idx.map((kk, i) => d2(i, kk)))) / fit.scale;
    r.posten = idx.slice(1).map((kk, i) => ({ zeit: Math.max(1, Math.round(P[kk].t - P[idx[i]].t)), best: old[i]?.best ?? null, fehler: old[i]?.fehler || '', notiz: old[i]?.notiz || '', verlust: old[i]?.verlust ?? null }));
    r.gpsOffset = Math.round(P[idx[0]].t); r.gpsManual = true; r.zeitenGps = true; T.changed();
    legGps(); drawLegs(); if (drawLegs.sync) drawLegs.sync(); draw(); drawTools();
    toast((n - 1) + ' Teilstrecken aus der GPS-Spur abgeleitet. Grösster Abstand der Spur zu einem Posten: ' + worst.toFixed(0) + ' m.' + (worst > 30 ? ' Bitte Posten oder Einpassung prüfen.' : ''), 8000);
  }
  function refit(auto = !r.gpsManual) { fitNow(auto); if (legGps()) { T.changed(); drawLegs(); } draw(); drawTools(); }
  function initMap() {
    if (map) { map.remove(); map = null; }
    mode = imgUrl && r.karte ? 'img' : P ? 'geo' : null;
    mapBox.hidden = !mode; if (!mode || !mapBox.isConnected) return;
    if (mode === 'img') {
      const b = [[-r.karte.h, 0], [0, r.karte.w]];
      map = L.map(mapBox, { crs: L.CRS.Simple, minZoom: -5, maxZoom: 3, zoomSnap: .25, attributionControl: false });
      L.imageOverlay(imgUrl, b).addTo(map); map.fitBounds(b);
      map.on('click', e => { if (refOn) { if (pend) toast('Jetzt dieselbe Stelle unten auf der Landeskarte antippen.'); else { pend = [Math.round(e.latlng.lng), Math.round(-e.latlng.lat)]; draw(); } return; } if (!edit) return; r.bahn.push([Math.round(e.latlng.lng), Math.round(-e.latlng.lat)]); T.changed(); refit(); });
    } else {
      map = L.map(mapBox); const bl = T.baseLayers(), ch = P[0].la > 45.7 && P[0].la < 47.9 && P[0].lo > 5.8 && P[0].lo < 10.6;
      (ch ? bl['Landeskarte (swisstopo)'] : bl['OpenStreetMap']).addTo(map); L.control.layers(bl).addTo(map);
      map.fitBounds(L.latLngBounds(P.map(q => [q.la, q.lo])).pad(.1));
    }
    trackL = L.layerGroup().addTo(map); course = L.layerGroup().addTo(map);
    if (P && legs().length && (r.posten.some(p => !p.gps) || (r.gpsOffset == null && nCtl() >= 3))) refit(); else { fitNow(false); draw(); }
  }

  /* Karte hochladen */
  const file = h('input', { type: 'file', accept: 'image/*,application/pdf,.pdf', id: 'ol_karte' });
  file.addEventListener('change', async () => {
    const f = file.files[0]; if (!f || busy) return; busy = true; toast('Karte wird verarbeitet …', 8000);
    try {
      const { cv, pages } = await fileToCanvas(f), blob = await toJpeg(cv);
      if (r.karte && r.bahn.length && !await ask('Karte ersetzen?', 'Die eingezeichnete Bahn passt danach nicht mehr und wird entfernt.', 'Ersetzen', 'Abbrechen')) { busy = false; return; }
      if (r.karte) { r.bahn = []; r.ref = []; }
      await kSet(r.id, blob);
      let where = 'auf diesem Gerät';
      if (store.ready()) { try { await store.putFile('karten', r.id + '.jpg', blob); where = 'im Speicherordner (Unterordner «karten»)'; } catch (e) { toast('Ablage im Speicherordner fehlgeschlagen: ' + e.message, 6000); } }
      r.karte = { w: cv.width, h: cv.height, name: f.name, imOrdner: where !== 'auf diesem Gerät', v: Date.now() }; await kSet(r.id + ':v', r.karte.v); T.changed();
      if (imgUrl) URL.revokeObjectURL(imgUrl); imgUrl = URL.createObjectURL(blob);
      initMap(); drawTools(); toast('Karte gespeichert ' + where + (pages > 1 ? '. Verwendet wird Seite 1 von ' + pages + '.' : '.'), 6000);
    } catch (e) { console.error(e); toast('Die Datei konnte nicht gelesen werden: ' + e.message, 6000); }
    busy = false; file.value = '';
  });

  /* Kartenbild um 90 Grad drehen. Bahn und Referenzpunkte drehen mit, das Bild wird neu gespeichert. */
  async function rotate(cw) {
    if (!imgUrl || !r.karte || busy) return; busy = true;
    try {
      const img = new Image(); img.src = imgUrl; await img.decode();
      const w0 = r.karte.w, h0 = r.karte.h, cv = document.createElement('canvas'); cv.width = h0; cv.height = w0;
      const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
      if (cw) { c.translate(h0, 0); c.rotate(Math.PI / 2); } else { c.translate(0, w0); c.rotate(-Math.PI / 2); }
      c.drawImage(img, 0, 0, w0, h0);
      const blob = await toJpeg(cv, .92), turn = p => cw ? [h0 - p[1], p[0]] : [p[1], w0 - p[0]];
      r.bahn = r.bahn.map(turn); r.ref.forEach(q => { q.img = turn(q.img); }); if (pend) pend = turn(pend);
      await kSet(r.id, blob); let inStore = false;
      if (store.ready()) { try { await store.putFile('karten', r.id + '.jpg', blob); inStore = true; } catch (e) { toast('Ablage im Speicherordner fehlgeschlagen: ' + e.message, 6000); } }
      r.karte = { ...r.karte, w: h0, h: w0, imOrdner: inStore, v: Date.now() }; await kSet(r.id + ':v', r.karte.v); T.changed();
      URL.revokeObjectURL(imgUrl); imgUrl = URL.createObjectURL(blob);
      initMap(); drawTools();
    } catch (e) { console.error(e); toast('Das Bild konnte nicht gedreht werden: ' + e.message, 6000); }
    busy = false;
  }

  /* GPS-Einheit wählen */
  const actSel = h('select', { id: 'ol_akt', 'aria-label': 'GPS-Aufzeichnung', style: 'max-width:340px' }, h('option', { value: '' }, icu.ok() ? 'GPS-Aufzeichnung wählen …' : 'intervals.icu nicht verbunden'));
  const useTrack = async id => {
    P = null; fit = null; if (refOn) setRef(false);
    if (id) { try { P = await loadTrack(id); } catch (e) { toast(e.message, 6000); } }
    initMap(); drawTools(); drawLegs();
  };
  actSel.addEventListener('change', () => { r.icuId = actSel.value || null; r.gpsOffset = null; r.gpsManual = false; r.zeitenGps = false; (r.posten || []).forEach(p => delete p.gps); T.changed(); useTrack(r.icuId); });
  if (icu.ok() && r.datum) icu.get('activities', addDays(r.datum, -1), addDays(r.datum, 1)).then(ac => {
    ac.filter(a => a.type && a.distance).forEach(a => actSel.append(h('option', { value: a.id, selected: String(a.id) === String(r.icuId) }, fmtDs(a.start_date_local.slice(0, 10)) + ' ' + (a.start_date_local.slice(11, 16)) + ' · ' + (a.name || a.type) + ' · ' + T.km(a.distance))));
    if (r.icuId && actSel.value !== String(r.icuId)) actSel.append(h('option', { value: r.icuId, selected: true }, 'Verknüpfte Einheit ' + r.icuId));
  }).catch(() => {});

  function drawTools() {
    const offIn = h('input', { type: 'number', style: 'width:90px', id: 'ol_off', 'aria-label': 'Start der Laufzeit in der Aufzeichnung, Sekunden' }); offIn.value = off();
    offIn.addEventListener('change', () => { r.gpsOffset = Number(offIn.value) || 0; r.gpsManual = true; T.changed(); refit(false); });
    const legSel = h('select', { style: 'max-width:200px', 'aria-label': 'Teilstrecke hervorheben', onchange: e => { selLeg = Number(e.target.value); if (!selLeg && map) { mode === 'img' ? map.fitBounds([[-r.karte.h, 0], [0, r.karte.w]]) : map.fitBounds(L.latLngBounds(P.map(q => [q.la, q.lo])).pad(.1)); } draw(); } },
      h('option', { value: 0 }, 'Ganze Bahn'), legs().map((z, i) => h('option', { value: i + 1, selected: selLeg === i + 1 }, 'Teilstrecke ' + (i ? i : 'Start') + ' → ' + label(i + 1) + ' (' + fmtT(z) + ')')));
    rc(tools,
      r.karte && P ? [h('button', { class: refOn ? 'mini' : 'ghost mini', 'aria-pressed': String(refOn), title: 'GPS-Route über gemeinsame Punkte auf die OL-Karte legen', onclick: () => setRef(!refOn) }, refOn ? 'Route einpassen: fertig' : (r.ref.length ? 'Einpassung ändern' : 'Route einpassen')),
        refOn && (pend || r.ref.length) ? h('button', { class: 'ghost mini', onclick: () => { if (pend) pend = null; else { r.ref.pop(); T.changed(); } drawGeo(); refit(); } }, 'Letzten Punkt entfernen') : null,
        refOn && r.ref.length ? h('button', { class: 'danger mini', onclick: async () => { if (await ask('Einpassung löschen?', 'Alle Referenzpunkte werden entfernt.', 'Löschen', 'Abbrechen')) { r.ref = []; pend = null; T.changed(); drawGeo(); refit(); } } }, 'Einpassung löschen') : null] : null,
      r.karte && !refOn ? [h('button', { class: edit ? 'mini' : 'ghost mini', 'aria-pressed': String(edit), onclick: () => { edit = !edit; draw(); drawTools(); } }, edit ? 'Posten setzen: ein' : 'Posten setzen'),
        r.bahn.length ? h('button', { class: 'ghost mini', onclick: () => { r.bahn.pop(); T.changed(); refit(); } }, 'Letzten entfernen') : null,
        r.bahn.length ? h('button', { class: 'danger mini', onclick: async () => { if (await ask('Bahn löschen?', 'Alle gesetzten Punkte werden entfernt.', 'Löschen', 'Abbrechen')) { r.bahn = []; T.changed(); refit(); } } }, 'Bahn löschen') : null] : null,
      P && fit && fit.ref && r.bahn.length >= 2 && !refOn ? h('button', { class: 'mini', title: 'Zeit an jedem Posten aus der GPS-Spur bestimmen (für Trainings ohne SI)', onclick: async () => { if (legs().length && !r.zeitenGps && !await ask('Zwischenzeiten ersetzen?', 'Die erfassten Zwischenzeiten werden durch die Zeiten aus der GPS-Spur ersetzt.', 'Ersetzen', 'Abbrechen')) return; derive(); } }, 'Postenzeiten aus GPS') : null,
      P && legs().length && !refOn ? [h('label', { style: 'display:flex;gap:6px;align-items:center' }, 'Start bei Sekunde', offIn), r.karte && nCtl() >= 3 && !r.ref.length ? h('button', { class: 'ghost mini', onclick: () => { r.gpsManual = false; refit(true); toast('GPS-Spur neu eingepasst'); } }, 'Automatisch einpassen') : null, legSel] : null,
      r.karte && imgUrl && !refOn ? [h('button', { class: 'ghost mini', title: 'Kartenbild 90 Grad nach links drehen', 'aria-label': 'Kartenbild nach links drehen', onclick: () => rotate(false) }, '↺ Drehen'), h('button', { class: 'ghost mini', title: 'Kartenbild 90 Grad nach rechts drehen', 'aria-label': 'Kartenbild nach rechts drehen', onclick: () => rotate(true) }, '↻ Drehen')] : null,
      r.karte ? h('button', { class: 'danger mini', onclick: async () => { if (!await ask('Karte entfernen?', 'Das Kartenbild und die eingezeichnete Bahn werden gelöscht.', 'Entfernen', 'Abbrechen')) return; await kSet(r.id, null); if (store.ready()) store.delFile('karten', r.id + '.jpg').catch(() => {}); r.karte = null; r.bahn = []; r.ref = []; imgUrl = null; if (refOn) setRef(false); T.changed(); initMap(); drawTools(); } }, 'Karte entfernen') : null);
  }

  /* Analyse mit Claude */
  async function composite() {
    if (!imgUrl || !r.karte) return null;
    const img = new Image(); img.src = imgUrl; await img.decode();
    const k = Math.min(1, 2000 / Math.max(r.karte.w, r.karte.h)), cv = document.createElement('canvas'); cv.width = Math.round(r.karte.w * k); cv.height = Math.round(r.karte.h * k);
    const c = cv.getContext('2d'); c.drawImage(img, 0, 0, cv.width, cv.height);
    if (P && fit) { c.strokeStyle = 'rgba(13,71,161,.85)'; c.lineWidth = Math.max(2, R() * k * .14); c.lineJoin = 'round'; c.beginPath(); P.forEach((q, i) => { const p = apply(fit, [q.x, q.y]); i ? c.lineTo(p[0] * k, p[1] * k) : c.moveTo(p[0] * k, p[1] * k); }); c.stroke(); }
    c.strokeStyle = '#c2185b'; c.fillStyle = '#c2185b'; c.lineWidth = Math.max(2, R() * k * .12); c.font = 'bold ' + Math.round(R() * k * 1.3) + 'px sans-serif';
    r.bahn.forEach((p, i) => { c.beginPath(); c.arc(p[0] * k, p[1] * k, R() * k, 0, 7); c.stroke(); c.fillText(label(i) === 'Start' ? 'S' : label(i) === 'Ziel' ? 'Z' : label(i), (p[0] + R() * 1.2) * k, (p[1] - R() * .8) * k); });
    return cv.toDataURL('image/jpeg', .85).split(',')[1];
  }
  function showAna() {
    rc(anaBox, r.analyse?.text ? h('div', { class: 'card', style: 'margin-top:12px' }, h('div', { class: 'spread' }, h('h3', { style: 'margin:0' }, 'Routenanalyse von Claude'), h('span', { class: 'small muted' }, r.analyse.datum ? fmtDs(r.analyse.datum) : '')), md(r.analyse.text)) : null);
  }
  const anaBtn = h('button', { onclick: async () => {
    if (!T.chat) return toast('Der Chat-Baustein ist noch nicht geladen.');
    if (!T.chat.hasKey()) { toast('Zuerst unter Einstellungen den Claude API-Schlüssel eintragen.', 5000); location.hash = 'einstellungen'; return; }
    anaBtn.disabled = true; const out = h('div', { class: 'card', style: 'margin-top:12px;white-space:pre-wrap' }, 'Claude analysiert …'); rc(anaBox, out);
    try {
      const c = T.olCalc(r), image = await composite();
      const rows = c.legs.map((p, i) => [i === 0 ? 'Start' : i, '→', label(i + 1), 'Zeit ' + fmtT(p.zeit), p.best ? 'Bestzeit ' + fmtT(p.best) : '', p.erw ? 'erwartet ' + fmtT(p.erw) : '', p.v ? 'Verlust ' + p.v + ' s' : '', p.fehler ? 'Fehlerart: ' + p.fehler : '', p.notiz ? 'Notiz: ' + p.notiz : '', p.gps ? 'gelaufen ' + p.gps.dist + ' m, Luftlinie ' + p.gps.luft + ' m' + (p.gps.hf ? ', Puls ' + p.gps.hf : '') : ''].filter(Boolean).join(' '));
      const text = ['Lauf: ' + (r.anlass || 'ohne Namen') + ', ' + r.datum + ', ' + (r.disziplin || ''), r.ort ? 'Ort, Karte: ' + r.ort : '', r.kategorie ? 'Kategorie: ' + r.kategorie : '', r.laufzeit ? 'Laufzeit: ' + r.laufzeit : '', r.rang ? 'Rang ' + r.rang + (r.teilnehmer ? ' von ' + r.teilnehmer : '') : '', r.rueckstand ? 'Rückstand: ' + r.rueckstand : '', r.km ? 'Bahn: ' + r.km + ' km' + (r.hm ? ', ' + r.hm + ' m Steigung' : '') : '', r.stempelProblem ? 'Stempelproblem gemeldet.' : '', r.fokus ? 'Technikfokus: ' + r.fokus : '', r.notiz ? 'Eigene Notizen: ' + r.notiz : '',
        r.art === 'Training' ? 'Art: Training ohne Rangliste' + (r.zeitenGps ? ', Postenzeiten aus der GPS-Spur abgeleitet, keine Vergleichszeiten' : '') + '.' : '',
        c.legs.length ? 'Zeitverlust total ' + fmtT(c.loss) + ' (' + c.lossPct.toFixed(1) + ' %), Leistungsindex ' + c.idx.toFixed(2) + '.\nTeilstrecken:\n' + rows.join('\n') : 'Keine Zwischenzeiten erfasst.',
        image ? 'Im Bild: OL-Karte' + (r.bahn.length ? ', Bahn in Magenta (S = Start, Z = Ziel)' : '') + (P && fit ? ', gelaufene GPS-Spur in Blau (eingepasst' + (fit.ref && r.ref.length < 3 ? '' : ', Abweichung ca. ' + (fit.rms / fit.scale).toFixed(0) + ' m') + ')' : '') + '.' : 'Kein Kartenbild vorhanden.'].filter(Boolean).join('\n');
      let acc = ''; const res = await T.chat.analyse({ image, text, onText: d => { acc += d; out.textContent = acc; } });
      r.analyse = { text: res, datum: T.today() }; T.changed(); showAna();
    } catch (e) { console.error(e); rc(anaBox, h('div', { class: 'empty', style: 'margin-top:12px' }, 'Analyse fehlgeschlagen: ' + e.message)); }
    anaBtn.disabled = false;
  } }, 'Routenanalyse mit Claude');

  rc(sec, h('h2', null, 'Karte und Route'),
    h('div', { class: 'card' },
      h('div', { class: 'grid2' }, h('label', null, 'Karte hochladen (Foto, Scan oder PDF)', file), h('label', null, 'GPS-Aufzeichnung aus intervals.icu', actSel)),
      tools, mapBox, geoHint, geoBox, status,
      h('div', { class: 'muted small md' }, h('p', null, h('b', null, 'Training ohne SI: '), 'Karte hochladen, GPS-Aufzeichnung wählen, «Route einpassen» (2 bis 4 gemeinsame Punkte auf OL-Karte und Landeskarte). Die gelaufene Route liegt dann auf der Karte. Mit «Posten setzen» die Bahn antippen und mit «Postenzeiten aus GPS» die Teilstrecken ableiten.'),
        h('p', null, h('b', null, 'Wettkampf mit Zwischenzeiten: '), 'Karte hochladen, Bahn antippen (Start, Posten der Reihe nach, Ziel), GPS-Aufzeichnung wählen und unten die Zwischenzeiten erfassen. Die App passt die Spur über die Postenzeiten ein. Pro Teilstrecke werden gelaufene Distanz, Umweg, Tempo und Puls berechnet.')),
      h('div', { class: 'row', style: 'margin-top:10px' }, anaBtn, h('span', { class: 'small muted' }, 'Sendet Kartenbild, Bahn, Spur und Zeiten an Claude.')),
      anaBox));
  sec.olMaps = () => ({ map, gmap });
  drawTools(); showAna();
  T.olRecalc = () => { if (sec.isConnected) refit(); };

  (async () => {
    let blob = r.karte ? await kGet(r.id) : null;
    const fetchMap = async () => { if (!r.karte || !store.ready()) return null; try { const b = await store.getFile('karten', r.id + '.jpg'); if (b) { kSet(r.id, b); kSet(r.id + ':v', r.karte.v || 0); } return b; } catch { return null; } };
    /* Das Bild wurde auf einem anderen Gerät gedreht oder ersetzt: der lokale Zwischenspeicher ist veraltet (andere Masse oder anderer Stand). */
    if (blob && r.karte.imOrdner) {
      let dims = false;
      try { const bm = await createImageBitmap(blob); dims = bm.width !== r.karte.w || bm.height !== r.karte.h; bm.close(); } catch { /* Bild nicht prüfbar */ }
      /* ohne lokalen Stand (Bilder aus älteren Versionen) einmalig aus dem Speicherordner neu holen */
      if (dims || (await kGet(r.id + ':v')) !== (r.karte.v || 0)) {
        const fresh = await fetchMap();
        if (fresh) blob = fresh; else if (dims) blob = null;
        else { const swap = async () => { removeEventListener('ta-store-ready', swap); if (!sec.isConnected) return; const b = await fetchMap(); if (b) { if (imgUrl) URL.revokeObjectURL(imgUrl); imgUrl = URL.createObjectURL(b); initMap(); drawTools(); } }; addEventListener('ta-store-ready', swap); }
      }
    }
    const missing = () => { status.textContent = store.ready() ? 'Das Kartenbild wurde auf einem anderen Gerät hochgeladen und ist noch nicht im Speicherordner. Öffnen Sie das Trainingsportal auf jenem Gerät und warten Sie, bis «Automatisch gespeichert» erscheint. Das Bild wird dann übertragen und erscheint hier nach dem Neuladen.' : 'Das Kartenbild wird geladen, sobald der Speicher verbunden ist (oben auf «Verbinden» tippen).'; };
    if (r.karte && !blob) {
      missing();
      /* Speicher war beim Öffnen noch nicht verbunden: Bild nachladen, sobald die Verbindung steht. */
      const later = async () => { if (!sec.isConnected) { removeEventListener('ta-store-ready', later); return; } if (imgUrl) return; const b = await fetchMap(); if (b) { imgUrl = URL.createObjectURL(b); initMap(); drawTools(); removeEventListener('ta-store-ready', later); } else missing(); };
      addEventListener('ta-store-ready', later);
    }
    if (blob) imgUrl = URL.createObjectURL(blob);
    if (blob && r.karte && !r.karte.imOrdner) pushMaps();
    if (r.icuId && icu.ok()) { try { P = await loadTrack(r.icuId); } catch { P = null; } }
    const start = () => { if (!sec.isConnected) return; initMap(); drawTools(); };
    sec.isConnected ? start() : requestAnimationFrame(() => requestAnimationFrame(start));
  })();
  return sec;
};
}
