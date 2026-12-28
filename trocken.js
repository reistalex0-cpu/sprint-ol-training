/* Trockentraining OL: Routenwahl auf einer vereinfachten Karte im Sprint-Stil.
   Die Karte entsteht im Browser aus offenen Daten von OpenStreetMap (Overpass). Es ist eine Übungskarte, keine echte Sprintkarte:
   Mauern, Zäune und Durchgänge sind nur so vollständig wie die Daten. Die kürzeste Route wird auf einem Raster von 1.5 m gerechnet. */
(function () {
  const T = window.TA; if (!T) return;
  const { h, rc, views, toast, today, uid, changed, kpi, num, fmtD } = T;
  const ORTE = [['Nürnberg Altstadt', 49.4539, 11.0773], ['München Altstadt', 48.1374, 11.5755], ['Brügge Zentrum', 51.2085, 3.2247], ['Winterthur Altstadt', 47.4996, 8.7290], ['Schaffhausen Altstadt', 47.6965, 8.6350], ['Frauenfeld Altstadt', 47.5560, 8.8980], ['St. Gallen Klosterviertel', 47.4235, 9.3770], ['Bern Altstadt', 46.9480, 7.4510]];
  const R = 320, CELL = 1.5, N = Math.round(2 * R / CELL), PXM = 3, SERIE = 10;
  const API = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  const mem = new Map();

  /* ---------- Daten holen ---------- */
  async function load(lat, lon) {
    const key = lat.toFixed(4) + ',' + lon.toFixed(4); if (mem.has(key)) return mem.get(key);
    const dLat = R / 110540, dLon = R / (111320 * Math.cos(lat * Math.PI / 180)), bb = [lat - dLat, lon - dLon, lat + dLat, lon + dLon].map(v => v.toFixed(6)).join(',');
    const q = '[out:json][timeout:25];(way["building"](' + bb + ');relation["building"](' + bb + ');way["highway"](' + bb + ');way["barrier"](' + bb + ');way["natural"~"water|wood|scrub|grassland"](' + bb + ');relation["natural"="water"](' + bb + ');way["waterway"](' + bb + ');way["landuse"~"grass|meadow|forest|village_green|recreation_ground|cemetery"](' + bb + ');way["leisure"~"park|garden|pitch|playground"](' + bb + ');way["amenity"="parking"](' + bb + ');way["railway"="rail"](' + bb + '););out geom;';
    let err;
    for (const u of API) {
      try {
        const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q) });
        if (!r.ok) throw new Error('Kartendienst antwortet mit ' + r.status);
        const j = await r.json(), m = build(j.elements || [], lat, lon); mem.set(key, m); if (mem.size > 4) mem.delete(mem.keys().next().value); return m;
      } catch (e) { err = e; }
    }
    throw new Error('Die Kartendaten konnten nicht geladen werden (' + (err && err.message || 'keine Verbindung') + '). Bitte später erneut versuchen.');
  }

  /* ---------- Karte und Passierbarkeit zeichnen ---------- */
  const W = { motorway: 0, trunk: 0, primary: 10, secondary: 9, tertiary: 8, residential: 7, unclassified: 7, living_street: 6, service: 4.5, pedestrian: 7, track: 3.5, cycleway: 3, footway: 3, path: 3, steps: 3, bridleway: 3, corridor: 3 };
  function build(els, lat0, lon0) {
    const kx = 111320 * Math.cos(lat0 * Math.PI / 180), P = g => g.map(p => [(p.lon - lon0) * kx + R, -(p.lat - lat0) * 110540 + R]);
    const L = { gruen: [], wald: [], platz: [], weg: [], bau: [], wasser: [], bach: [], sperre: [], hecke: [], tunnel: [], bahn: [] };
    const closed = g => g.length > 3 && g[0].lat === g[g.length - 1].lat && g[0].lon === g[g.length - 1].lon;
    for (const e of els) {
      const t = e.tags || {};
      if (e.type === 'relation') { const rings = (e.members || []).filter(m => m.geometry && m.geometry.length > 1).map(m => P(m.geometry)); if (rings.length) (t.building ? L.bau : L.wasser).push({ rings }); continue; }
      if (!e.geometry || e.geometry.length < 2) continue; const g = P(e.geometry), cl = closed(e.geometry);
      if (t.building) { if (cl) L.bau.push({ rings: [g] }); continue; }
      if (t.highway) {
        const w = W[t.highway]; if (w == null || /^(private|no)$/.test(t.access || '') || t.highway === 'proposed' || t.highway === 'construction') continue;
        if (!w) { L.sperre.push({ g, w: 12 }); continue; }
        if (cl && (t.area === 'yes' || t.highway === 'pedestrian' && t.area !== 'no' && !t.name)) L.platz.push({ rings: [g] });
        const o = { g, w, steps: t.highway === 'steps' };
        if (t.indoor === 'yes' || t.level && t.highway === 'corridor') continue;
        (t.tunnel || t.covered === 'yes' || t.bridge ? L.tunnel : L.weg).push(o); continue;
      }
      if (t.barrier) { if (/^(wall|fence|retaining_wall|city_wall|guard_rail|handrail)$/.test(t.barrier)) L.sperre.push({ g, w: 1.2 }); else if (t.barrier === 'hedge') L.hecke.push({ g, w: 1.6 }); continue; }
      if (t.natural === 'water') { if (cl) L.wasser.push({ rings: [g] }); continue; }
      if (t.waterway) { if (!t.tunnel) L.bach.push({ g, w: /river|canal/.test(t.waterway) ? 8 : 2.5 }); continue; }
      if (t.railway) { if (!t.tunnel) L.bahn.push({ g, w: 3 }); continue; }
      if (t.amenity === 'parking') { if (cl && !/^(private|no)$/.test(t.access || '')) L.platz.push({ rings: [g] }); continue; }
      if (cl) (/(wood|scrub|forest)/.test((t.natural || '') + (t.landuse || '')) ? L.wald : L.gruen).push({ rings: [g] });
    }
    const paint = (ctx, s, mask) => {
      const area = (list, col) => { ctx.fillStyle = col; for (const a of list) { ctx.beginPath(); for (const r of a.rings) { r.forEach((p, i) => (i ? ctx.lineTo(p[0] * s, p[1] * s) : ctx.moveTo(p[0] * s, p[1] * s))); ctx.closePath(); } ctx.fill('evenodd'); } };
      const line = (list, col, add = 0, min = 0, dash) => { ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; for (const a of list) { ctx.lineWidth = Math.max(min, a.w + add) * s; ctx.setLineDash(dash && a.steps ? [1.2 * s, 1.2 * s] : []); if (dash && a.steps) ctx.lineCap = 'butt'; ctx.beginPath(); a.g.forEach((p, i) => (i ? ctx.lineTo(p[0] * s, p[1] * s) : ctx.moveTo(p[0] * s, p[1] * s))); ctx.stroke(); ctx.lineCap = 'round'; } ctx.setLineDash([]); };
      const on = mask ? '#fff' : null, off = mask ? '#000' : null;
      ctx.fillStyle = off || '#7c8a3c'; ctx.fillRect(0, 0, 2 * R * s, 2 * R * s);
      area(L.gruen, on || '#f6c95a'); area(L.wald, on || '#b9dba6'); area(L.platz, on || '#e8d2ae');
      if (!mask) line(L.weg, '#6b5a43', 1);
      line(L.weg, on || '#e8d2ae', 0, mask ? 3 : 0, !mask);
      line(L.bahn, off || '#222', 0, mask ? 3 : 0);
      area(L.bau, off || '#4f5358'); if (!mask) { ctx.strokeStyle = '#1c1e21'; ctx.lineWidth = .5 * s; for (const a of L.bau) for (const r of a.rings) { ctx.beginPath(); r.forEach((p, i) => (i ? ctx.lineTo(p[0] * s, p[1] * s) : ctx.moveTo(p[0] * s, p[1] * s))); ctx.stroke(); } }
      area(L.wasser, off || '#3fa9e0'); line(L.bach, off || '#3fa9e0', 0, mask ? 3 : 0);
      line(L.sperre, off || '#111', 0, mask ? 3 : 0); line(L.hecke, off || '#1f7a35', 0, mask ? 3 : 0);
      line(L.tunnel, on || '#cfc7b8', 0, mask ? 3 : 0, !mask);
      /* Wege, die eine Sperre kreuzen, gelten als Durchgang (Tor): schmal darüber zeichnen */
      ctx.strokeStyle = on || '#e8d2ae'; ctx.lineWidth = (mask ? 3 : 1.6) * s; for (const a of L.weg) { ctx.beginPath(); a.g.forEach((p, i) => (i ? ctx.lineTo(p[0] * s, p[1] * s) : ctx.moveTo(p[0] * s, p[1] * s))); ctx.stroke(); }
    };
    const mc = document.createElement('canvas'); mc.width = mc.height = N; const mx = mc.getContext('2d', { willReadFrequently: true }); paint(mx, 1 / CELL, true);
    const px = mx.getImageData(0, 0, N, N).data, ok = new Uint8Array(N * N); for (let i = 0; i < N * N; i++) ok[i] = px[i * 4] > 140 ? 1 : 0;
    const map = document.createElement('canvas'); map.width = map.height = 2 * R * PXM; paint(map.getContext('2d'), PXM, false);
    /* Punkte auf dem Wegnetz als mögliche Start- und Postenstandorte */
    const pts = []; for (const a of [...L.weg, ...L.tunnel]) for (let i = 1; i < a.g.length; i++) { const [x0, y0] = a.g[i - 1], [x1, y1] = a.g[i], d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(d / 12)); for (let k = 0; k < n; k++) { const x = x0 + (x1 - x0) * k / n, y = y0 + (y1 - y0) * k / n; if (x > 40 && y > 40 && x < 2 * R - 40 && y < 2 * R - 40 && ok[cell(x, y)]) pts.push([x, y]); } }
    return { map, ok, pts, leer: pts.length < 30 };
  }
  const cell = (x, y) => Math.max(0, Math.min(N - 1, Math.floor(y / CELL))) * N + Math.max(0, Math.min(N - 1, Math.floor(x / CELL)));

  /* ---------- Kürzeste Wege (Dijkstra auf dem Raster, Diagonalen nur, wenn beide Nachbarn frei sind) ---------- */
  function dijkstra(ok, src) {
    const dist = new Float64Array(N * N).fill(Infinity), prev = new Int32Array(N * N).fill(-1), heap = [], S2 = Math.SQRT2;
    const push = (d, i) => { let k = heap.length; heap.push([d, i]); while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= d) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    dist[src] = 0; push(0, src);
    while (heap.length) {
      const [d, i] = pop(); if (d > dist[i]) continue; const x = i % N, y = (i - x) / N;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue; const j = ny * N + nx; if (!ok[j]) continue;
        if (dx && dy && (!ok[y * N + nx] || !ok[ny * N + x])) continue;
        const nd = d + (dx && dy ? S2 : 1); if (nd < dist[j]) { dist[j] = nd; prev[j] = i; push(nd, j); }
      }
    }
    return { dist, prev };
  }
  function leg(M, rnd = Math.random) {
    let best = null;
    for (let tries = 0; tries < 14; tries++) {
      const a = M.pts[Math.floor(rnd() * M.pts.length)], D = dijkstra(M.ok, cell(a[0], a[1])), cand = [];
      for (let k = 0; k < 220; k++) { const b = M.pts[Math.floor(rnd() * M.pts.length)], luft = Math.hypot(b[0] - a[0], b[1] - a[1]); if (luft < 110 || luft > 300) continue; const d = D.dist[cell(b[0], b[1])] * CELL; if (!isFinite(d)) continue; const q = d / luft; if (q >= 1.18 && q < 3) cand.push({ b, d, q }); if (!best || q > best.q && q < 3) best = { a, b, d, q, D }; }
      if (cand.length) { cand.sort((p, q) => q.q - p.q); const c = cand[Math.floor(rnd() * Math.min(cand.length, 12))]; best = { a, b: c.b, d: c.d, q: c.q, D }; break; }
    }
    if (!best) return null;
    const path = []; for (let i = cell(best.b[0], best.b[1]); i >= 0; i = best.D.prev[i]) { const x = i % N; path.push([(x + .5) * CELL, ((i - x) / N + .5) * CELL]); }
    path.reverse(); return { a: best.a, b: best.b, opt: best.d, path };
  }
  /* Gezeichnete Route beurteilen: Länge und Anteil in nicht passierbarem Gebiet (ein Rasterfeld Toleranz) */
  function judge(M, L, route) {
    const pts = [L.a, ...route, L.b]; let len = 0, n = 0, bad = 0;
    for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], d = Math.hypot(x1 - x0, y1 - y0); len += d; const st = Math.max(1, Math.ceil(d)); for (let k = 0; k < st; k++) { const x = x0 + (x1 - x0) * k / st, y = y0 + (y1 - y0) * k / st; n++; let free = false; for (let dy = -1; dy <= 1 && !free; dy++) for (let dx = -1; dx <= 1; dx++) if (M.ok[cell(x + dx * CELL, y + dy * CELL)]) { free = true; break; } if (!free) bad++; } }
    return { len, gesperrt: bad / Math.max(1, n) > .04, mehr: (len / L.opt - 1) * 100 };
  }

  /* ---------- Ansicht ---------- */
  views.trocken = el => {
    const d = T.data, list = d.trocken || [];
    const sel = h('select', { 'aria-label': 'Ort' }, ORTE.map((o, i) => h('option', { value: i }, o[0])), h('option', { value: 'x' }, 'Anderer Ort …')), such = h('input', { type: 'search', placeholder: 'Ort, zum Beispiel «Regensburg Altstadt»', 'aria-label': 'Ort suchen', hidden: true, style: 'flex:1;min-width:180px' });
    sel.addEventListener('change', () => { such.hidden = sel.value !== 'x'; if (!such.hidden) such.focus(); });
    const stage = h('div'), go = h('button', { type: 'button' }, 'Serie starten');
    go.onclick = async () => {
      go.disabled = true; rc(stage, h('p', { class: 'muted' }, 'Karte wird aufgebaut …'));
      try {
        let name, lat, lon;
        if (sel.value === 'x') { const qv = such.value.trim(); if (!qv) throw new Error('Bitte einen Ort eingeben.'); const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(qv)); const j = r.ok ? await r.json() : []; if (!j.length) throw new Error('Ort nicht gefunden.'); name = qv; lat = +j[0].lat; lon = +j[0].lon; } else [name, lat, lon] = ORTE[+sel.value];
        const M = await load(lat, lon); if (M.leer) throw new Error('Für diesen Ort gibt es zu wenig Kartendaten.');
        run(stage, M, name, () => { go.disabled = false; T.render(); });
      } catch (e) { rc(stage, h('p', { style: 'color:var(--bad)' }, e.message || String(e))); go.disabled = false; }
    };
    const mean = (k, f) => { const v = list.slice(-5).map(x => x[k]).filter(x => x != null); return v.length ? f(v.reduce((p, q) => p + q, 0) / v.length) : ''; };
    rc(el, h('h1', null, 'Trockentraining'),
      h('p', { class: 'muted' }, 'Routenwahl unter Zeitdruck auf unbekanntem Gelände. Das Portal zeichnet eine vereinfachte Karte im Sprint-Stil und stellt ' + SERIE + ' Teilstrecken. Sie zeichnen Ihre Route vom Start zum Posten, danach sehen Sie die kürzeste.'),
      h('div', { class: 'card', style: 'margin-bottom:12px' }, h('div', { class: 'row' }, sel, such, go),
        h('p', { class: 'small muted', style: 'margin:10px 0 0' }, 'Übungskarte aus OpenStreetMap, keine echte Sprintkarte: Mauern, Zäune und Durchgänge sind nur so vollständig wie die Daten. Olivgrün gilt als nicht betretbar, dunkelgrau sind Gebäude, hellgrau gedeckte Durchgänge.')),
      stage,
      list.length ? h('div', { class: 'card', style: 'margin-top:12px' }, h('div', { class: 'spread' }, h('h2', { style: 'margin:0' }, 'Verlauf'), h('span', { class: 'small muted' }, 'Mittel der letzten 5 Serien')),
        h('div', { class: 'kpis', style: 'margin:10px 0' }, kpi(mean('mehr', v => '+' + num(v, 1) + ' %'), 'Umweg zur kürzesten Route'), kpi(mean('zeit', v => num(v, 1) + ' s'), 'Entscheidzeit'), kpi(mean('fehler', v => num(v, 1)), 'Routen durch Sperrgebiet'), kpi(String(list.length), 'Serien total')),
        h('div', { style: 'overflow-x:auto' }, h('table', { class: 'small', style: 'width:100%;border-collapse:collapse' }, h('thead', null, h('tr', null, ['Datum', 'Ort', 'Umweg', 'Entscheidzeit', 'Sperrgebiet'].map(x => h('th', { style: 'text-align:left;padding:4px 8px 4px 0' }, x)))),
          h('tbody', null, list.slice(-12).reverse().map(x => h('tr', null, [fmtD(x.am), x.ort, x.mehr != null ? '+' + num(x.mehr, 1) + ' %' : '', x.zeit != null ? num(x.zeit, 1) + ' s' : '', x.fehler + ' von ' + x.n].map(v => h('td', { style: 'padding:3px 8px 3px 0;white-space:nowrap' }, v)))))))) : null,
      h('p', { class: 'small muted', style: 'margin-top:12px' }, 'Kartendaten © OpenStreetMap-Mitwirkende (ODbL). Echte Läufe mit Routen anderer finden Sie auf ', h('a', { href: 'https://www.livelox.com/', target: '_blank', rel: 'noopener' }, 'Livelox'), '. Die Karten dort gehören den Vereinen und werden nicht ins Portal übernommen.'));
  };

  function run(stage, M, ort, done) {
    const res = []; let nr = 0;
    const next = () => {
      const L = leg(M); if (!L) { rc(stage, h('p', { style: 'color:var(--bad)' }, 'Auf dieser Karte liess sich keine Teilstrecke bilden.')); return; }
      nr++;
      /* Ausschnitt: Start, Posten und kürzeste Route mit Rand, quadratisch */
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of [L.a, L.b, ...L.path]) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
      const size = Math.min(2 * R, Math.max(240, Math.max(x1 - x0, y1 - y0) + 130)), cx = Math.min(2 * R - size / 2, Math.max(size / 2, (x0 + x1) / 2)), cy = Math.min(2 * R - size / 2, Math.max(size / 2, (y0 + y1) / 2)), ox = cx - size / 2, oy = cy - size / 2;
      const cv = h('canvas', { width: 900, height: 900, style: 'width:100%;max-width:640px;aspect-ratio:1;display:block;margin:0 auto;border-radius:12px;touch-action:none;cursor:crosshair;background:#7c8a3c', role: 'img', 'aria-label': 'Übungskarte mit Start und Posten' }), ctx = cv.getContext('2d'), k = 900 / size;
      const info = h('p', { class: 'small', style: 'margin:10px 0 0;min-height:2.8em' }, 'Zeichnen Sie Ihre Route vom Dreieck (Start) zum Kreis (Posten). Die Zeit läuft.'), btn = h('div', { class: 'row', style: 'margin-top:10px' });
      window.__leg = { a: L.a, b: L.b, path: L.path, ox, oy, size };
      let route = [], drawing = false, fertig = null; const t0 = performance.now(); let tFirst = null;
      const X = p => [(p[0] - ox) * k, (p[1] - oy) * k];
      const draw = () => {
        ctx.drawImage(M.map, ox * PXM, oy * PXM, size * PXM, size * PXM, 0, 0, 900, 900);
        const [ax, ay] = X(L.a), [bx, by] = X(L.b), ang = Math.atan2(by - ay, bx - ax); ctx.strokeStyle = '#c4007a'; ctx.lineWidth = 3.5; ctx.setLineDash([]);
        ctx.beginPath(); for (let i = 0; i < 3; i++) { const a2 = ang + i * 2 * Math.PI / 3, px = ax + 20 * Math.cos(a2), py = ay + 20 * Math.sin(a2); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.arc(bx, by, 17, 0, 7); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ax + 22 * Math.cos(ang), ay + 22 * Math.sin(ang)); ctx.lineTo(bx - 18 * Math.cos(ang), by - 18 * Math.sin(ang)); ctx.lineWidth = 2; ctx.stroke();
        const poly = (pts, col, w) => { if (pts.length < 2) return; ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineJoin = ctx.lineCap = 'round'; ctx.beginPath(); pts.forEach((p, i) => { const [x, y] = X(p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); };
        if (fertig) { poly(L.path, '#fff', 8); poly(L.path, '#0a9d4a', 5); }
        if (route.length) { poly([L.a, ...route, ...(fertig ? [L.b] : [])], '#fff', 7); poly([L.a, ...route, ...(fertig ? [L.b] : [])], fertig && fertig.gesperrt ? '#d62828' : '#1d4ed8', 4); }
        /* Massstab 50 m */
        ctx.fillStyle = 'rgb(255 255 255/.85)'; ctx.fillRect(14, 864, 50 * k + 12, 24); ctx.fillStyle = '#111'; ctx.fillRect(20, 878, 50 * k, 3); ctx.font = '600 13px system-ui'; ctx.fillText('50 m', 20, 875);
      };
      const pos = e => { const r = cv.getBoundingClientRect(); return [ox + (e.clientX - r.left) / r.width * size, oy + (e.clientY - r.top) / r.height * size]; };
      const finish = () => {
        fertig = judge(M, L, route); const zeit = ((tFirst || performance.now()) - t0) / 1000; res.push({ mehr: fertig.gesperrt ? null : Math.max(0, fertig.mehr), zeit, gesperrt: fertig.gesperrt }); draw();
        rc(info, h('b', null, fertig.gesperrt ? 'Route führt durch nicht passierbares Gebiet. ' : fertig.mehr < 3 ? 'Kürzeste Route getroffen. ' : fertig.mehr < 12 ? 'Gute Wahl. ' : 'Es gab eine deutlich kürzere Route. '),
          'Ihre Route ' + Math.round(fertig.len) + ' m, kürzeste ' + Math.round(L.opt) + ' m' + (fertig.gesperrt ? '' : ' (+' + num(Math.max(0, fertig.mehr), 0) + ' %)') + '. Entscheidzeit ' + num(zeit, 1) + ' s. Grün: kürzeste Route.');
        rc(btn, h('button', { type: 'button', onclick: nr >= SERIE ? end : next }, nr >= SERIE ? 'Auswertung' : 'Nächste Teilstrecke'), h('button', { type: 'button', class: 'ghost', onclick: end }, 'Serie beenden'));
      };
      cv.addEventListener('pointerdown', e => { if (fertig) return; const p = pos(e); if (Math.hypot(p[0] - L.a[0], p[1] - L.a[1]) > Math.max(18, size * .07)) { info.textContent = 'Bitte beim Start (Dreieck) beginnen.'; return; } e.preventDefault(); cv.setPointerCapture(e.pointerId); drawing = true; route = [p]; if (tFirst == null) tFirst = performance.now(); draw(); });
      cv.addEventListener('pointermove', e => { if (!drawing) return; const p = pos(e), q = route[route.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1.5) { route.push(p); draw(); } });
      const up = e => { if (!drawing) return; drawing = false; const q = route[route.length - 1]; if (Math.hypot(q[0] - L.b[0], q[1] - L.b[1]) > Math.max(18, size * .07)) { route = []; draw(); info.textContent = 'Die Route muss im Posten (Kreis) enden. Bitte neu zeichnen, die Zeit läuft weiter.'; return; } finish(); };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', () => { drawing = false; route = []; draw(); });
      rc(btn, h('button', { type: 'button', class: 'ghost', onclick: end }, 'Serie beenden'));
      rc(stage, h('div', { class: 'card' }, h('div', { class: 'spread', style: 'margin-bottom:10px' }, h('b', null, ort), h('span', { class: 'pill' }, 'Teilstrecke ' + nr + ' von ' + SERIE)), cv, info, btn)); draw();
      stage.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    const end = () => {
      if (res.length) { const ok = res.filter(r => r.mehr != null), avg = a => (a.length ? Math.round(a.reduce((p, q) => p + q, 0) / a.length * 10) / 10 : null);
        (T.data.trocken || (T.data.trocken = [])).push({ id: uid(), am: today(), ort, n: res.length, mehr: avg(ok.map(r => r.mehr)), zeit: avg(res.map(r => r.zeit)), fehler: res.filter(r => r.gesperrt).length }); if (T.data.trocken.length > 200) T.data.trocken.splice(0, T.data.trocken.length - 200); changed(); toast('Serie gespeichert'); }
      done();
    };
    next();
  }
  T.trocken = { build, dijkstra, leg, judge, load, N, CELL, R, cell };
})();
