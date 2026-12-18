// Shared by the app (live fallback) and scripts/build-data.mjs (weekly snapshot).
// No Leaflet or DOM in here, so Node can import it too.

export const CITY = '20.95,78.88,21.30,79.25';
export const WIDE = '20.70,78.55,21.32,79.32';
export const ZERO_MILE = [21.1497, 79.0806];

export const QUERY = `[out:json][timeout:120];(` +
  ['name', 'name:en', 'alt_name', 'name:mr'].map(k => `way["highway"]["${k}"~"ring ?road|रिंग ?रोड",i](${CITY});`).join('') +
  `way["highway"~"motorway|trunk"]["name"~"samruddhi|samrudhi|samruddi|समृद्धी|nagpur.*mumbai.*expressway|mumbai.*nagpur.*expressway",i](${WIDE});` +
  `way["highway"~"motorway|trunk"]["name:en"~"samruddhi|mumbai.*nagpur|nagpur.*mumbai",i](${WIDE});` +
  `way["highway"~"motorway|trunk"]["ref"~"^ME ?-? ?2$",i](${WIDE});` +
  `way["highway"~"trunk|primary|secondary"]["name"~"wardha ?road|वर्धा ?रोड",i](${WIDE});` +
  `way["highway"~"trunk|primary"]["ref"~"NH ?44",i](20.85,78.88,21.07,79.08);` +
  // the inner ring is state highway 260; the outer ring's west and north half is named Nagpur Bypass (NH353I)
  `way["highway"~"trunk|primary|secondary"]["ref"~"SH ?-?260",i](${CITY});` +
  `way["highway"~"motorway|trunk|primary"]["name"~"nagpur bypass",i](${WIDE});` +
  `way["highway"~"motorway|trunk|primary"]["ref"~"NH ?353 ?I",i](${CITY});` +
  `way["railway"~"^(subway|light_rail|monorail)$"](${WIDE});` +
  `way["railway"="construction"]["construction"~"subway|light_rail|monorail"](${WIDE});` +
  `nwr["railway"="station"]["station"~"subway|light_rail|monorail"](${WIDE});` +
  `nwr["public_transport"="station"]["subway"="yes"](${WIDE});` +
  `);out tags geom;`;

// Tested 18 Dec 2026: mail.ru is fresh but slow, private.coffee is fast, overpass-api.de refused browser requests (406).
export const ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter'
];

const SKIP = /^(footway|path|cycleway|service|track|steps|pedestrian|bridleway|construction|proposed)$/;
const KX = Math.cos(21.1 * Math.PI / 180) * 111320, KY = 110574;
const xy = p => [p[1] * KX, p[0] * KY];
export const meters = (a, b) => { const [ax, ay] = xy(a), [bx, by] = xy(b); return Math.hypot(ax - bx, ay - by); };
export const lengthKm = g => { let d = 0; for (let i = 1; i < g.length; i++) d += meters(g[i - 1], g[i]); return d / 1000; };

export function classify(t, g) {
  const rw = t.railway || '';
  if (/^(subway|light_rail|monorail)$/.test(rw)) return 'metroosm';
  if (rw === 'construction') return 'metro2osm';
  if (rw === 'station' || t.public_transport === 'station') return 'stnosm';
  const s = ['name', 'name:en', 'alt_name', 'official_name', 'name:mr', 'ref'].map(k => t[k] || '').join(' ').toLowerCase();
  const mid = g[Math.floor(g.length / 2)];
  if (/samruddhi|samrudhi|samruddi|समृद्धी|expressway/.test(s) || /^me ?-? ?2$/i.test(t.ref || '')) return 'samosm';
  if (/wardha ?road|वर्धा ?रोड/.test(s)) return 'wardhaosm';
  // south of the city OpenStreetMap only tags Wardha Road as NH44, with no name
  if (!/ring/.test(s) && /nh ?44/i.test(t.ref || '') && mid[0] < 21.07) return 'wardhaosm';
  if (/sh ?-?260/i.test(t.ref || '')) return 'irr';
  if (/nagpur bypass/.test(s) || /nh ?353 ?i\b/i.test(t.ref || '')) return 'orr1';
  if (/inner|आंतर|अंतर्गत|आतील/.test(s)) return 'irr';
  if (/outer|बाह्य/.test(s)) return 'orr1';
  // plain "Ring Road": inner if it is close to the centre
  if (/ring ?road|रिंग/.test(s)) return meters(ZERO_MILE, mid) < 9000 ? 'irr' : 'orr1';
  return null;
}

/* Overpass reply -> flat list of pieces: {id, ty, c, pt, n, mr, ref, lanes, g:[[lat,lng]...]} */
export function parse(d) {
  const out = [];
  for (const e of d.elements || []) {
    const t = e.tags || {};
    if (SKIP.test(t.highway || '')) continue;
    let g = null;
    if (e.type === 'node' && e.lat != null) g = [[+e.lat.toFixed(5), +e.lon.toFixed(5)]];
    else if (Array.isArray(e.geometry) && e.geometry.length > 1) g = e.geometry.filter(p => p && p.lat != null).map(p => [+p.lat.toFixed(5), +p.lon.toFixed(5)]);
    if (!g || !g.length) continue;
    const c = classify(t, g);
    if (!c) continue;
    if (c === 'stnosm' && g.length > 1) { const n = g.length; g = [[+(g.reduce((s, p) => s + p[0], 0) / n).toFixed(5), +(g.reduce((s, p) => s + p[1], 0) / n).toFixed(5)]]; }
    if (c !== 'stnosm' && g.length < 2) continue;
    out.push({ id: e.id, ty: e.type, c, pt: c === 'stnosm', n: t.name || t['name:en'] || '', mr: t['name:mr'] || '', ref: t.ref || '', lanes: t.lanes || '', g });
  }
  // a station must sit within 400 m of a metro line; one dot per name
  const segs = out.filter(w => w.c === 'metroosm' || w.c === 'metro2osm').flatMap(w => w.g.slice(1).map((p, i) => [xy(w.g[i]), xy(p)]));
  const near = pt => { const [px, py] = xy(pt); return segs.some(([[ax, ay], [bx, by]]) => { const L2 = (bx - ax) ** 2 + (by - ay) ** 2; let k = L2 ? ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / L2 : 0; k = Math.max(0, Math.min(1, k)); return Math.hypot(px - ax - k * (bx - ax), py - ay - k * (by - ay)) < 400; }); };
  const seen = new Set();
  return out.filter(w => { if (!w.pt) return true; if (!near(w.g[0])) return false; const k = w.n.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}

/* Join the hundreds of short pieces into continuous lines, so dashes and outlines run cleanly */
export function stitch(list) {
  const K = p => p[0] + ',' + p[1], idx = new Map(), add = (k, l) => { if (!idx.has(k)) idx.set(k, []); idx.get(k).push(l); };
  const lines = list.map(w => ({ g: w.g, ws: [w] }));
  lines.forEach(l => { add(K(l.g[0]), l); add(K(l.g[l.g.length - 1]), l); });
  const used = new Set(), out = [];
  for (const l of lines) {
    if (used.has(l)) continue; used.add(l);
    let g = l.g.slice(), ws = l.ws.slice();
    for (;;) { const k = K(g[g.length - 1]), m = (idx.get(k) || []).find(x => !used.has(x)); if (!m) break; used.add(m); const mg = K(m.g[0]) === k ? m.g : m.g.slice().reverse(); g = g.concat(mg.slice(1)); ws = ws.concat(m.ws); }
    for (;;) { const k = K(g[0]), m = (idx.get(k) || []).find(x => !used.has(x)); if (!m) break; used.add(m); const mg = K(m.g[m.g.length - 1]) === k ? m.g : m.g.slice().reverse(); g = mg.slice(0, -1).concat(g); ws = m.ws.concat(ws); }
    out.push({ g, ws });
  }
  return out;
}

/* Douglas-Peucker in metres: drops points that don't change the shape by more than eps */
export function simplify(pts, eps = 3) {
  if (pts.length < 3) return pts;
  const a = xy(pts[0]), b = xy(pts[pts.length - 1]); let mx = 0, ix = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = xy(pts[i]), L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
    let k = L2 ? ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / L2 : 0; k = Math.max(0, Math.min(1, k));
    const d = Math.hypot(p[0] - a[0] - k * (b[0] - a[0]), p[1] - a[1] - k * (b[1] - a[1]));
    if (d > mx) { mx = d; ix = i; }
  }
  if (mx <= eps) return [pts[0], pts[pts.length - 1]];
  return simplify(pts.slice(0, ix + 1), eps).slice(0, -1).concat(simplify(pts.slice(ix), eps));
}

/* compact coordinates: integers at 1e-5 degrees, each point stored as the change from the last */
export const encode = g => { let a0 = 0, b0 = 0; const o = []; for (const [la, lo] of g) { const a = Math.round(la * 1e5), b = Math.round(lo * 1e5); o.push(a - a0, b - b0); a0 = a; b0 = b; } return o; };
export const decode = v => { const o = []; let a = 0, b = 0; for (let i = 0; i < v.length; i += 2) { a += v[i]; b += v[i + 1]; o.push([a / 1e5, b / 1e5]); } return o; };

/* pieces -> snapshot the app draws without any further work */
export function pack(pieces, meta) {
  const by = {};
  for (const w of pieces) (by[w.c] = by[w.c] || []).push(w);
  const layers = {};
  for (const [c, list] of Object.entries(by)) {
    if (c === 'stnosm') { layers[c] = list.map(w => ({ n: w.n, mr: w.mr, id: w.ty[0] + w.id, p: w.g[0] })); continue; }
    layers[c] = stitch(list).map(r => {
      const names = [...new Set(r.ws.map(w => w.n).filter(Boolean))];
      const refs = [...new Set(r.ws.map(w => w.ref).filter(Boolean))];
      const lanes = [...new Set(r.ws.map(w => w.lanes).filter(Boolean))];
      return { n: names, ref: refs, lanes, id: r.ws[0].ty[0] + r.ws[0].id, k: r.ws.length, g: encode(simplify(r.g, 2)) };
    });
  }
  return Object.assign({ v: 1 }, meta, { layers });
}
/* snapshot -> the same shape the app draws: {c: [{names, refs, lanes, id, k, g:[[lat,lng]]}] } */
export function unpack(s) {
  const out = {};
  for (const [c, list] of Object.entries(s.layers || {})) out[c] = c === 'stnosm' ? list : list.map(r => Object.assign({}, r, { g: decode(r.g) }));
  return out;
}

/* Ask the servers in order and return the first good answer, or with {freshest: true} ask them all and return
   the most recent data: mirrors can lag months behind (one served July data in December 2026). */
export async function fetchOverpass(fetchFn = fetch, { timeoutMs = 60000, log = () => {}, freshest = false } = {}) {
  const errs = [], good = [];
  for (const ep of ENDPOINTS) {
    // stop early once an answer is less than 3 days old, to go easy on these free servers
    if (good.length && (!freshest || Date.now() - Math.max(...good.map(g => g.asof)) < 3 * 864e5)) break;
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), timeoutMs);
    try {
      log('asking ' + new URL(ep).host);
      const r = await fetchFn(ep + '?data=' + encodeURIComponent(QUERY), { signal: ac.signal, headers: { 'Accept': 'application/json' } });
      if (!r.ok) { errs.push(new URL(ep).host + ': HTTP ' + r.status); continue; }
      const txt = await r.text(); let d = null; try { d = JSON.parse(txt); } catch (e) {}
      if (d && Array.isArray(d.elements)) {
        const asof = d.osm3s && Date.parse(d.osm3s.timestamp_osm_base) || 0;
        log('  ' + new URL(ep).host + ' answered, data as of ' + (asof ? new Date(asof).toISOString().slice(0, 10) : 'unknown'));
        good.push({ data: d, host: new URL(ep).host, asof });
      } else errs.push(new URL(ep).host + ': bad reply');
    } catch (e) { errs.push(new URL(ep).host + ': ' + (e.name === 'AbortError' ? 'timed out' : 'unreachable')); }
    finally { clearTimeout(t); }
  }
  if (good.length) return good.sort((a, b) => b.asof - a.asof)[0];
  const err = new Error('All OpenStreetMap servers failed: ' + errs.join('; ')); err.details = errs; throw err;
}
