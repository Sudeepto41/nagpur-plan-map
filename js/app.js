import * as OSM from './osm.js';
import * as WB from './wayback.js';

const L = window.L;
const $ = id => document.getElementById(id);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const km = lls => { let d = 0; for (let i = 1; i < lls.length; i++) d += L.latLng(lls[i - 1]).distanceTo(lls[i]); return d / 1000; };
const ha = lls => { const lat0 = lls[0].lat * Math.PI / 180; let a = 0; for (let i = 0; i < lls.length; i++) { const p = lls[i], q = lls[(i + 1) % lls.length];
  a += (p.lng * Math.cos(lat0) * 111320) * (q.lat * 110574) - (q.lng * Math.cos(lat0) * 111320) * (p.lat * 110574); } return Math.abs(a) / 2 / 1e4; };
const fmtD = d => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const ymd = s => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const uid = () => Math.random().toString(36).slice(2, 9);

/* ================= layer catalogue ================= */
const KEY = 'nagpur-plan-map-v2';
const CATS = [
  { id: 'metroosm', grp: 'osm', name: 'Metro lines', color: '#ff8a00', w: 4, live: true },
  { id: 'stnosm', grp: 'osm', name: 'Metro stations', color: '#ff8a00', dot: true, live: true },
  { id: 'metro2osm', grp: 'osm', name: 'Metro under construction', color: '#ff8a00', w: 4, dash: '8 6', live: true },
  { id: 'wardhaosm', grp: 'osm', name: 'Wardha Road (NH44)', color: '#ffffff', w: 4, live: true },
  { id: 'irr', grp: 'osm', name: 'Inner Ring Road', color: '#2ee6ff', w: 4, live: true },
  { id: 'orr1', grp: 'osm', name: 'Outer Ring Road and Nagpur Bypass', color: '#ff4f9a', w: 5, live: true },
  { id: 'samosm', grp: 'osm', name: 'Samruddhi Mahamarg', color: '#ffd23f', w: 5, live: true },
  { id: 'metro2', grp: 'est', name: 'Metro Phase 2 to Butibori', color: '#ffb347', w: 3, dash: '6 6' },
  { id: 'orr', grp: 'est', name: 'New 148 km ring (planned)', color: '#ff6f59', w: 3, dash: '3 7' },
  { id: 'mihan', grp: 'est', name: 'Airport and MIHAN SEZ', color: '#5ad1e6', w: 2, fill: true },
  { id: 'newnagpur', grp: 'est', name: 'New Nagpur (IBFC)', color: '#c6f432', w: 2, fill: true },
  { id: 'places', grp: 'est', name: 'Landmarks', color: '#ffffff', dot: true },
  { id: 'metro', grp: 'est', name: 'Orange Line (fallback sketch)', color: '#ff8a00', w: 3, dash: '6 6' },
  { id: 'roads', grp: 'est', name: 'Wardha Road (fallback sketch)', color: '#ffffff', w: 3, dash: '6 6' },
  { id: 'samruddhi', grp: 'est', name: 'Samruddhi (fallback sketch)', color: '#ffd23f', w: 3, dash: '6 6' },
  { id: 'mine', grp: 'mine', name: 'My notes and plots', color: '#ff4fd8', w: 4, fill: true }
];
const GRP = { osm: 'From OpenStreetMap (exact)', est: 'My estimates (rough)', mine: 'Yours' };
const C = Object.fromEntries(CATS.map(c => [c.id, c]));
const STATUS = { operating: 'Running', construction: 'Under construction', planned: 'Planned / approved', existing: 'Existing', note: 'My note' };
const LIVE = CATS.filter(c => c.live).map(c => c.id);
const EDIT_CATS = CATS.filter(c => !c.live);
// once the exact version is in, hide my sketch of the same thing (OpenStreetMap barely has Phase 2, so that sketch stays)
const SKETCH = { samosm: 'samruddhi', wardhaosm: 'roads', metroosm: 'metro' };

/* hand-placed data: positions are estimates */
const orange = [
  ['Congress Nagar', 21.1392, 79.0752], ['Rahate Colony', 21.1322, 79.0738], ['Ajni Square', 21.1197, 79.0715],
  ['Chhatrapati Square', 21.1105, 79.0702], ['Jaiprakash Nagar', 21.1047, 79.0690], ['Ujjwal Nagar', 21.0957, 79.0668],
  ['Airport', 21.0875, 79.0650], ['Airport South', 21.0770, 79.0632], ['New Airport', 21.0660, 79.0615], ['Khapri', 21.0458, 79.0590]];
const ph2 = [
  ['Eco Park', 21.0375, 79.0545], ['Metro City', 21.0300, 79.0490], ['Ashokvan', 21.0185, 79.0395], ['Dongargaon', 21.0050, 79.0255],
  ['Mohgaon', 20.9890, 79.0085], ['Meghdoot CIDCO', 20.9735, 78.9915], ['Butibori Police Station', 20.9585, 78.9760],
  ['MHADA Colony', 20.9455, 78.9620], ['MIDC KEC', 20.9330, 78.9480], ['MIDC ESR', 20.9210, 78.9350]];
const RAW = [
  { c: 'roads', t: 'line', n: 'Wardha Road (NH44)', s: 'existing', note: 'Fallback sketch, hidden once OpenStreetMap loads.', pts: [...orange.map(s => [s[1], s[2]]), [21.035, 79.052], [21.018, 79.039], [21.000, 79.022], [20.975, 78.995], [20.940, 78.958], [20.905, 78.925]] },
  { c: 'metro', t: 'line', n: 'Orange Line', s: 'operating', src: 'Maha Metro', note: 'Fallback sketch, hidden once OpenStreetMap loads.', pts: orange.map(s => [s[1], s[2]]) },
  { c: 'metro2', t: 'line', n: 'Phase 2: Khapri to Butibori MIDC ESR', s: 'construction', src: 'Maha Metro Phase 2 DPR; Nagpur Today, Mar 2026', note: 'About 18.5 km, 10 stations. Eco Park and Metro City are at grade. OpenStreetMap has barely mapped it, so this is my sketch along Wardha Road.', pts: [[21.0458, 79.0590], ...ph2.map(s => [s[1], s[2]])] },
  ...ph2.map(s => ({ c: 'metro2', t: 'pt', n: s[0], s: 'construction', src: 'Maha Metro Phase 2', pts: [[s[1], s[2]]] })),
  { c: 'samruddhi', t: 'line', n: 'Samruddhi Mahamarg', s: 'operating', src: 'MSRDC', note: 'Fallback sketch, hidden once OpenStreetMap loads.', pts: [[21.030, 78.9935], [21.000, 78.975], [20.965, 78.950], [20.935, 78.895], [20.900, 78.850]] },
  { c: 'places', t: 'pt', n: 'Samruddhi zero point, Shivmadka', s: 'operating', src: 'MSRDC; position from OpenStreetMap', pts: [[21.0300, 78.9935]] },
  { c: 'orr', t: 'line', n: 'New 148 km Outer Ring Road (planned)', s: 'planned', src: 'NMRDA / HUDCO MoU, Sep 2025', note: 'HUDCO is funding Rs 4,800 crore for land. Alignment not published, so only a loose sketch of the southern arc. The pink line is the existing outer ring road.', pts: [[21.110, 78.930], [21.080, 78.945], [21.050, 78.960], [21.025, 78.985], [21.005, 79.010], [21.010, 79.045], [21.025, 79.090], [21.045, 79.130], [21.070, 79.165]] },
  { c: 'mihan', t: 'poly', n: 'Dr Babasaheb Ambedkar International Airport', s: 'operating', src: 'MADC', pts: [[21.108, 79.030], [21.100, 79.024], [21.082, 79.047], [21.076, 79.061], [21.083, 79.066], [21.101, 79.049]] },
  { c: 'mihan', t: 'poly', n: 'MIHAN SEZ', s: 'operating', src: 'MADC master plan', note: 'Rough outline. Check the MADC land use plan for real plot lines.', pts: [[21.078, 79.030], [21.070, 79.050], [21.050, 79.056], [21.030, 79.049], [21.024, 79.020], [21.035, 78.995], [21.056, 78.989], [21.073, 79.005]] },
  { c: 'places', t: 'pt', n: 'AIIMS Nagpur', s: 'operating', pts: [[21.0460, 79.0410]] },
  { c: 'places', t: 'pt', n: 'VCA Stadium, Jamtha', s: 'existing', pts: [[21.0160, 79.0410]] },
  { c: 'newnagpur', t: 'poly', n: 'New Nagpur: International Business and Finance Centre', s: 'planned', src: 'NMRDA, NBCC, HUDCO; cabinet approval Sep 2025', note: 'About 692 ha in Godhani (Rithi) and Ladgaon (Rithi), Hingna. Location here is a guess: confirm on the NMRDA plan.', pts: [[21.052, 78.963], [21.050, 78.979], [21.040, 78.988], [21.028, 78.984], [21.026, 78.968], [21.036, 78.958]] }
];
function toFC() {
  return { type: 'FeatureCollection', features: RAW.map(r => {
    const ll = r.pts.map(p => [p[1], p[0]]);
    const g = r.t === 'pt' ? { type: 'Point', coordinates: ll[0] } : r.t === 'line' ? { type: 'LineString', coordinates: ll } : { type: 'Polygon', coordinates: [[...ll, ll[0]]] };
    return { type: 'Feature', geometry: g, properties: { id: uid(), c: r.c, n: r.n, s: r.s || '', src: r.src || '', note: r.note || '' } };
  }) };
}
function loadFC() { try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); return d && Array.isArray(d.features) ? d : null; } catch (e) { return null; } }
let fc = loadFC();
if (!fc) { fc = toFC(); try { const old = JSON.parse(localStorage.getItem('nagpur-plan-map-v1') || 'null');
  if (old && Array.isArray(old.features)) fc.features.push(...old.features.filter(f => f.properties && f.properties.c === 'mine')); } catch (e) {} }

/* ================= map ================= */
const map = L.map('map', { zoomControl: false, attributionControl: false, wheelPxPerZoomLevel: 90, zoomSnap: 1 });
L.control.zoom({ position: 'topright' }).addTo(map);
L.control.attribution({ position: 'topright', prefix: false }).addTo(map);
L.control.scale({ imperial: false, position: 'topleft' }).addTo(map);
map.createPane('time').style.zIndex = 250; map.getPane('time').classList.add('leaflet-time-pane');
map.createPane('labels').style.zIndex = 350; map.getPane('labels').style.pointerEvents = 'none';
map.createPane('casing').style.zIndex = 395; map.getPane('casing').style.pointerEvents = 'none';
const cvs = L.canvas({ padding: .5, tolerance: 8 });           // OpenStreetMap lines on one canvas: smooth panning
const cvsCase = L.canvas({ padding: .5, pane: 'casing' });     // dark outlines under every line so it reads on imagery
const E = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
// crossOrigin lets the offline cache store tiles compactly
const tile = (u, o) => L.tileLayer(u, Object.assign({ maxZoom: 20, maxNativeZoom: 19, crossOrigin: true, keepBuffer: 4 }, o));
const sat = tile(E + 'World_Imagery/MapServer/tile/{z}/{y}/{x}', { attribution: 'Imagery &copy; Esri, Vantor, Earthstar Geographics' });
const lbl = tile(E + 'Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { pane: 'labels' });
const trn = tile(E + 'Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', { pane: 'labels', opacity: .7 });
const osm = tile('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap contributors' });
const BASE = { sat: [sat], hyb: [sat, trn, lbl], osm: [osm] };
function setBase(b) { Object.values(BASE).flat().forEach(l => map.removeLayer(l)); BASE[b].forEach(l => l.addTo(map));
  document.querySelectorAll('#base button').forEach(x => x.classList.toggle('on', x.dataset.b === b)); }
$('base').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setBase(b.dataset.b); });
setBase('sat');

/* view from the address, so a reload keeps your place */
const H = (() => { const p = location.hash.slice(1).split('/'); return p.length >= 3 && !isNaN(+p[0]) ? { z: +p[0], lat: +p[1], lng: +p[2], src: p[3] || 'off', fid: p[4] || '' } : null; })();
if (H) map.setView([H.lat, H.lng], H.z); else map.fitBounds([[20.93, 78.90], [21.23, 79.18]]);

const groups = {}, casings = {};
CATS.forEach(c => { groups[c.id] = L.featureGroup().addTo(map); casings[c.id] = L.layerGroup().addTo(map); });
const byId = {};
let editing = false;

/* ================= hand-placed layers ================= */
const lineStyle = c => ({ color: c.color, weight: c.w || 3, opacity: 1, dashArray: c.dash || null, lineCap: 'round', lineJoin: 'round', fill: !!c.fill, fillColor: c.color, fillOpacity: c.fill ? .12 : 0 });
const caseStyle = c => ({ renderer: cvsCase, color: '#06110e', weight: (c.w || 3) + 3, opacity: .6, lineCap: 'round', lineJoin: 'round', interactive: false, fill: false });
function popup(layer, edit) {
  const p = layer.feature.properties, box = el('div', 'pp');
  if (!edit) {
    box.append(el('h3', null, p.n || 'Untitled'));
    if (p.s) box.append(el('span', 'pill ' + p.s, STATUS[p.s] || p.s));
    if (p.note) box.append(el('p', null, p.note));
    let meas = '';
    if (layer instanceof L.Polygon) meas = 'Area about ' + Math.round(ha(layer.getLatLngs()[0])) + ' ha';
    else if (layer instanceof L.Polyline) meas = 'Length about ' + km(layer.getLatLngs()).toFixed(1) + ' km';
    if (meas) box.append(el('p', 'm', meas));
    if (p.src) box.append(el('p', 'm', 'Source: ' + p.src));
    box.append(el('p', 'm', p.c === 'mine' ? 'Drawn by you' : 'Position: hand-placed estimate'));
    const b = el('button', null, 'Edit details'); b.onclick = () => layer.setPopupContent(popup(layer, true)); box.append(b);
  } else {
    const lab = (x, f) => { const l = el('label', null, x); l.htmlFor = f; l.style.fontSize = '12px'; return l; };
    const n = el('input'); n.value = p.n || ''; n.id = 'pp-n';
    const s = el('select'); s.id = 'pp-s'; Object.entries(STATUS).forEach(([k, v]) => { const o = el('option', null, v); o.value = k; o.selected = k === p.s; s.append(o); });
    const t = el('textarea'); t.rows = 3; t.value = p.note || ''; t.id = 'pp-t';
    const sv = el('button', null, 'Save'); sv.onclick = () => { p.n = n.value.trim() || 'Untitled'; p.s = s.value; p.note = t.value.trim(); save(); render(); openFor(p.id); };
    const dl = el('button', 'del', 'Delete'); dl.style.marginLeft = '6px'; dl.onclick = () => { fc.features = fc.features.filter(f => f.properties.id !== p.id); map.closePopup(); persist(); render(); };
    box.append(lab('Name', 'pp-n'), n, lab('Status', 'pp-s'), s, lab('Note', 'pp-t'), t, sv, dl);
  }
  return box;
}
function render() {
  EDIT_CATS.forEach(c => { groups[c.id].clearLayers(); casings[c.id].clearLayers(); });
  for (const k in byId) delete byId[k];
  fc.features.forEach(f => {
    const p = f.properties || (f.properties = {}); if (!p.id) p.id = uid(); if (!C[p.c] || C[p.c].live) p.c = 'mine';
    const c = C[p.c], g = f.geometry; if (!g) return; let l;
    if (g.type === 'Point') { const [x, y] = g.coordinates;
      l = L.circleMarker([y, x], { radius: 5, color: '#fff', weight: 2, fillColor: c.color, fillOpacity: 1 });
      l.bindTooltip(p.n || '', { permanent: true, direction: 'right', offset: [8, 0], className: 'lbl', pri: c.id === 'places' ? 3 : 1, minZ: c.id === 'places' ? 11 : 13 });
    } else if (g.type === 'LineString') { const ll = g.coordinates.map(([x, y]) => [y, x]);
      l = L.polyline(ll, lineStyle(c)); l.bindTooltip(p.n || '', { sticky: true, className: 'lbl' }); casings[p.c].addLayer(L.polyline(ll, caseStyle(c)));
    } else if (g.type === 'Polygon') { const ll = g.coordinates[0].slice(0, -1).map(([x, y]) => [y, x]);
      l = L.polygon(ll, Object.assign(lineStyle(c), { dashArray: p.c === 'mine' ? null : '6 5' })); l.bindTooltip(p.n || '', { sticky: true, className: 'lbl' });
    } else return;
    l.feature = f; l.bindPopup(() => popup(l, false), { maxWidth: 300 });
    l.on('pm:edit pm:dragend', save);
    groups[p.c].addLayer(l); byId[p.id] = l;
  });
  counts(); declutter();
  if (editing) map.pm.enableGlobalEditMode({ allowSelfIntersection: true });
}
function openFor(id) { const l = byId[id]; if (l) l.openPopup(l.getLatLng ? l.getLatLng() : l.getBounds().getCenter()); }
function persist() { try { localStorage.setItem(KEY, JSON.stringify(fc)); } catch (e) {} }
function save() { const out = [];
  EDIT_CATS.forEach(c => groups[c.id].eachLayer(l => { const gj = l.toGeoJSON(); gj.properties = l.feature.properties; out.push(gj); }));
  fc = { type: 'FeatureCollection', features: out }; persist(); }

/* layer list, grouped */
const LL = $('layers'), INTO = $('into');
LL.innerHTML = Object.keys(GRP).map(g => `<h3 class="grp">${GRP[g]}</h3>` + CATS.filter(c => c.grp === g).map(c => `<label class="layer"><input type="checkbox" id="ly-${c.id}" data-c="${c.id}" checked>
 <i class="sw ${c.dot ? 'dot' : c.fill ? 'fill' : c.dash ? 'dash' : ''}" style="border-color:${c.dot ? '#fff' : c.color};${c.dot ? 'background:' + c.color : ''}${c.fill ? 'background:' + c.color + '26' : ''}"></i>
 <span class="n">${c.name}</span><small id="ct-${c.id}"></small></label>`).join('')).join('');
INTO.innerHTML = EDIT_CATS.map(c => `<option value="${c.id}"${c.id === 'mine' ? ' selected' : ''}>${c.name}</option>`).join('');
function setVis(id, on) { const cb = $('ly-' + id); if (cb) cb.checked = on;
  if (on) { groups[id].addTo(map); casings[id].addTo(map); } else { map.removeLayer(groups[id]); map.removeLayer(casings[id]); } declutter(); }
LL.addEventListener('change', e => { const id = e.target.dataset.c; if (id) setVis(id, e.target.checked); });
function counts() { CATS.forEach(c => { const ls = groups[c.id].getLayers(); let t = '';
  if (c.live && !c.dot) { const k = ls.reduce((s, l) => s + (l.getLatLngs ? km(l.getLatLngs()) : 0), 0); t = k ? Math.round(k) + ' km' : ''; } else t = ls.length || '';
  $('ct-' + c.id).textContent = t; }); }
render();

/* ================= label decluttering ================= */
function declutter() {
  const z = map.getZoom(), items = [];
  map.eachLayer(l => { const t = l.getTooltip && l.getTooltip(); if (t && t.options.permanent && t.getElement()) items.push({ t, l }); });
  items.sort((a, b) => (b.t.options.pri || 0) - (a.t.options.pri || 0));
  const boxes = [], sz = map.getSize();
  items.forEach(({ t, l }) => { const e = t.getElement(); let show = z >= (t.options.minZ || 13);
    if (show) { const p = map.latLngToContainerPoint(l.getLatLng()), w = (t.getContent() || '').length * 6.3 + 16, b = [p.x + 4, p.y - 10, p.x + 8 + w, p.y + 10];
      const on = !(b[2] < 0 || b[0] > sz.x || b[3] < 0 || b[1] > sz.y);
      if (on && boxes.some(o => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) show = false;
      if (show && on) boxes.push(b); }
    e.style.display = show ? '' : 'none'; });
}
map.on('zoomend moveend', declutter);

/* ================= OpenStreetMap layers: local snapshot first, live only as a fallback ================= */
const st = $('ringst'), toast = $('toast');
function say(t, keep) { st.textContent = t; toast.textContent = t; toast.hidden = false; clearTimeout(say.h); if (!keep) say.h = setTimeout(() => toast.hidden = true, 4000); }
toast.onclick = () => toast.hidden = true;
const KIND = { irr: 'Inner ring (SH260)', orr1: 'Outer ring', samosm: 'Samruddhi Mahamarg', wardhaosm: 'Wardha Road', metroosm: 'Metro line', metro2osm: 'Metro under construction', stnosm: 'Metro station' };
const osmLink = id => { const t = id[0], n = id.slice(1); return 'https://www.openstreetmap.org/' + (t === 'n' ? 'node' : t === 'r' ? 'relation' : 'way') + '/' + encodeURIComponent(n); };
function osmPopup(c, r, l) {
  const b = el('div', 'pp'), names = r.n || [];
  b.append(el('h3', null, names[0] || KIND[c]));
  b.append(el('span', 'pill operating', KIND[c]));
  if (names.length > 1) b.append(el('p', 'm', 'Includes: ' + names.slice(1, 5).join(', ')));
  [r.mr, r.ref && r.ref.length && ('Road number ' + r.ref.join(', ')), r.lanes && r.lanes.length && (r.lanes.join(' / ') + ' lanes'), c !== 'stnosm' && ('This stretch about ' + km(l.getLatLngs()).toFixed(1) + ' km')]
    .filter(Boolean).forEach(x => b.append(el('p', 'm', x)));
  b.append(el('p', 'm', 'Traced from OpenStreetMap, so it follows the real road as volunteers mapped it.'));
  const a = el('a', null, 'Open on OpenStreetMap' + (r.k > 1 ? ' (first of ' + r.k + ' pieces)' : '')); a.href = osmLink(r.id); a.target = '_blank'; a.rel = 'noopener'; b.append(a);
  return b;
}
function drawOSM(layers) {
  LIVE.forEach(k => { groups[k].clearLayers(); casings[k].clearLayers(); });
  for (const [k, list] of Object.entries(layers)) {
    const c = C[k]; if (!c) continue;
    if (c.dot) { list.forEach(s => { const l = L.circleMarker(s.p, { renderer: cvs, radius: 5, color: '#fff', weight: 2, fillColor: c.color, fillOpacity: 1 });
      l.bindTooltip(s.n || 'Metro station', { permanent: true, direction: 'right', offset: [8, 0], className: 'lbl', pri: 2, minZ: 13 });
      l.bindPopup(() => osmPopup(k, { n: [s.n], mr: s.mr, id: s.id, k: 1 }, l), { maxWidth: 300 }); groups[k].addLayer(l); }); continue; }
    list.forEach(r => {
      casings[k].addLayer(L.polyline(r.g, caseStyle(c)));
      const l = L.polyline(r.g, { renderer: cvs, color: c.color, weight: c.w, opacity: 1, dashArray: c.dash || null, lineCap: 'round', lineJoin: 'round', smoothFactor: 1 });
      l.bindTooltip((r.n && r.n[0]) || KIND[k], { sticky: true, className: 'lbl' }); l.bindPopup(() => osmPopup(k, r, l), { maxWidth: 300 });
      groups[k].addLayer(l);
    });
  }
  Object.entries(SKETCH).forEach(([live, sk]) => { if (groups[live].getLayers().length && $('ly-' + sk).checked) setVis(sk, false); });
  groups.stnosm.eachLayer(l => l.bringToFront());
  counts(); declutter();
}
const when = t => fmtD(new Date(t));
let snapInfo = '';
async function loadOSM() {
  // 1. the snapshot built weekly on GitHub: same-origin, cached offline, draws instantly
  try {
    const r = await fetch('data/osm.json');
    if (r.ok) { const s = await r.json(); drawOSM(OSM.unpack(s));
      snapInfo = 'OpenStreetMap snapshot' + (s.asof ? ' as of ' + when(s.asof) : '') + '.';
      st.textContent = snapInfo; return; }
  } catch (e) {}
  // 2. a copy saved in this browser from an earlier live fetch
  try { const s = JSON.parse(localStorage.getItem('nagpur-osm-snap') || 'null');
    if (s && s.layers) { drawOSM(OSM.unpack(s)); st.textContent = 'Saved live copy' + (s.asof ? ' as of ' + when(s.asof) : '') + '.'; return; } } catch (e) {}
  // 3. live
  return fetchLive();
}
async function fetchLive() {
  say('Fetching roads and metro live from OpenStreetMap… 15 to 30 seconds.', true);
  try {
    const { data, host } = await OSM.fetchOverpass(fetch, { timeoutMs: 35000 });
    const snap = OSM.pack(OSM.parse(data), { asof: data.osm3s && data.osm3s.timestamp_osm_base, source: host });
    drawOSM(OSM.unpack(snap));
    try { localStorage.setItem('nagpur-osm-snap', JSON.stringify(snap)); } catch (e) {}
    say('Live OpenStreetMap data' + (snap.asof ? ' as of ' + when(snap.asof) : '') + ' loaded.');
  } catch (e) {
    say('Couldn’t reach OpenStreetMap right now' + (snapInfo ? ', still showing the snapshot.' : '. Tap "Fetch live now" in a minute.'), true);
  }
}
$('ringload').onclick = fetchLive;
$('ringzoom').onclick = () => { const b = L.featureGroup(LIVE.flatMap(k => groups[k].getLayers()));
  if (b.getLayers().length) map.fitBounds(b.getBounds().pad(.02)); else map.setView(OSM.ZERO_MILE, 11); };

/* ================= imagery timeline ================= */
const S2Y = [2016, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025]; // 2017 has no usable layer
const S2 = S2Y.map(y => ({ id: 's2-' + y, date: new Date(y, 6, 1), label: String(y), max: 15,
  tpl: 'https://tiles.maps.eox.at/wmts/1.0.0/' + (y === 2016 ? 's2cloudless_3857' : 's2cloudless-' + y + '_3857') + '/default/g/{z}/{y}/{x}.jpg',
  meta: 'Sentinel-2 cloud-free mosaic of ' + y + ' · 10 m per pixel · zoom out for a sharp view' }));
const ATTR = { wb: 'Esri World Imagery Wayback', s2: 'Sentinel-2 cloudless by <a href="https://s2maps.eu">EOX IT Services</a> (modified Copernicus Sentinel data)' };
const T = { src: 'off', frames: [], idx: -1, A: null, B: null, cur: null, gen: 0, play: null, cmp: false, swX: .5, scan: null, scanAt: null, cell: null };
const trackEl = $('track'), rail = $('rail'), thumb = $('thumb');
const wbFrame = (n, date, meta) => ({ id: 'wb-' + n, rel: n, date: ymd(date), label: fmtD(ymd(date)), tpl: WB.TILE_URL + n + '/{z}/{y}/{x}', max: 19, metaUrl: meta });

function mkLayers(src) {
  [T.A, T.B].forEach(l => l && map.removeLayer(l));
  const o = { pane: 'time', maxZoom: 20, maxNativeZoom: src === 's2' ? 15 : 19, opacity: 0, keepBuffer: 3, crossOrigin: true, attribution: ATTR[src] };
  T.A = L.tileLayer('', o); T.B = L.tileLayer('', o); T.cur = null;
  // an empty template requests nothing until a frame is chosen
  T.A.getTileUrl = T.B.getTileUrl = function (c) { return this._tpl ? L.Util.template(this._tpl, { z: this._getZoomForUrl(), x: c.x, y: c.y }) : L.Util.emptyImageUrl; };
  T.A.addTo(map); T.B.addTo(map);
}
function setSrc(src) {
  if (src === T.src && src !== 'off') return;
  stopPlay(); T.src = src; T.cell = null;
  document.querySelectorAll('#tsrc button').forEach(b => b.classList.toggle('on', b.dataset.s === src));
  const on = src !== 'off'; $('tctl').hidden = !on; trackEl.hidden = !on; $('tcmp').disabled = !on;
  if (!on) { [T.A, T.B].forEach(l => l && map.removeLayer(l)); T.A = T.B = T.cur = null; T.frames = []; T.idx = -1; setCmp(false);
    $('tdate').textContent = 'Latest imagery'; $('tmeta').textContent = 'Pick Esri archive or Sentinel yearly to go back in time'; hashOut(); return; }
  mkLayers(src);
  if (src === 's2') setFrames(S2, H && H.src === 's2' ? H.fid : null);
  else { T.frames = []; drawTrack(); $('tdate').textContent = 'Esri archive'; wbHere(true); }
}
$('tsrc').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setSrc(b.dataset.s); });

function setFrames(frames, wantId) {
  const keep = T.frames[T.idx];
  T.frames = frames.slice().sort((a, b) => a.date - b.date);
  let i = -1;
  if (wantId) i = T.frames.findIndex(f => f.id === wantId);
  if (i < 0 && keep) i = nearest(+keep.date);
  if (i < 0) i = T.frames.length - 1;
  drawTrack(); if (T.frames.length) show(i, keep && T.frames[i] && T.frames[i].id === keep.id);
}
const span = () => { const a = +T.frames[0].date, b = +T.frames[T.frames.length - 1].date; return [a, b === a ? a + 1 : b]; };
const posOf = d => { const [a, b] = span(); return (d - a) / (b - a); };
function nearest(t) { let bi = 0, bd = Infinity; T.frames.forEach((f, i) => { const d = Math.abs(f.date - t); if (d < bd) { bd = d; bi = i; } }); return bi; }
function drawTrack() {
  const tk = $('ticks'), yr = $('years');
  if (!T.frames.length) { tk.innerHTML = ''; yr.innerHTML = ''; thumb.hidden = true; return; }
  thumb.hidden = false;
  tk.innerHTML = T.frames.map(f => `<i class="tk" style="left:${(posOf(+f.date) * 100).toFixed(2)}%"></i>`).join('');
  const [a, b] = span(), y0 = new Date(a).getFullYear(), y1 = new Date(b).getFullYear(), wide = rail.clientWidth > 520;
  let h = ''; for (let y = y0; y <= y1; y++) { if (!wide && (y - y0) % 2 && y !== y1) continue; const p = posOf(+new Date(y, 0, 1)); if (p < 0 || p > 1) continue; h += `<span class="yr" style="left:${(p * 100).toFixed(2)}%">${y}</span>`; }
  yr.innerHTML = h; placeThumb();
}
function placeThumb() { const f = T.frames[T.idx]; if (f) thumb.style.left = (posOf(+f.date) * 100).toFixed(2) + '%'; trackEl.setAttribute('aria-valuetext', f ? f.label : ''); }
function show(i, same) {
  if (!T.frames.length || !T.A) return;
  i = Math.max(0, Math.min(T.frames.length - 1, i)); T.idx = i; const f = T.frames[i];
  placeThumb(); info(f); hashOut(); $('chipL').textContent = f.label;
  if (same && T.cur && T.cur._tpl === f.tpl) return;
  const nxt = T.cur === T.A ? T.B : T.A, gen = ++T.gen;
  nxt.setOpacity(0); nxt.bringToFront(); nxt._tpl = f.tpl; nxt.redraw();
  let done = false;
  const go = () => { if (done || gen !== T.gen) return; done = true; nxt.setOpacity(1); const old = T.cur; T.cur = nxt;
    setTimeout(() => { if (old && old !== T.cur && gen === T.gen) old.setOpacity(0); }, 320); };
  nxt.once('load', go); setTimeout(go, 700);
  clearTimeout(show.pf); show.pf = setTimeout(() => { prefetch(T.frames[i + 1]); prefetch(T.frames[i - 1]); }, 250);
}
/* warm the cache with the tiles in view, so dragging the slider swaps images instantly */
function prefetch(f) {
  if (!f) return; const z = Math.min(Math.round(map.getZoom()), f.max), s = Math.pow(2, z - map.getZoom()), b = map.getPixelBounds();
  const x0 = Math.floor(b.min.x * s / 256), x1 = Math.floor(b.max.x * s / 256), y0 = Math.floor(b.min.y * s / 256), y1 = Math.floor(b.max.y * s / 256);
  let n = 0; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { if (n++ > 40) return; const im = new Image(); im.crossOrigin = 'anonymous'; im.src = L.Util.template(f.tpl, { z, x, y }); }
}
let pfAll = null;
function prefetchAll() { clearTimeout(pfAll); pfAll = setTimeout(() => { let k = 0; T.frames.forEach((f, i) => { if (Math.abs(i - T.idx) > 1) setTimeout(() => prefetch(f), 250 * k++); }); }, 1200); }

/* capture date and sensor for an Esri frame, from its metadata service (cached offline) */
const metaCache = new Map();
function info(f) {
  $('tdate').textContent = f.label;
  if (T.src !== 'wb') { $('tmeta').textContent = f.meta; return; }
  $('tmeta').textContent = 'Esri release ' + fmtD(f.date) + ' · looking up capture date…';
  clearTimeout(info.h); info.h = setTimeout(async () => {
    const c = map.getCenter(), z = Math.min(map.getZoom(), 17), key = f.rel + '|' + c.lat.toFixed(2) + ',' + c.lng.toFixed(2) + '|' + z;
    let a = metaCache.get(key);
    if (a === undefined) { try {
      // a fixed-size window around the rounded centre keeps the URL stable, so the offline cache can reuse the answer
      // window sized so 512 px matches the map's scale at this zoom (the service answers per zoom level)
      const la = +c.lat.toFixed(2), lo = +c.lng.toFixed(2), d = 360 / Math.pow(2, z);
      const u = f.metaUrl + '/identify?geometry=' + lo + ',' + la + '&geometryType=esriGeometryPoint&sr=4326&layers=all&tolerance=0&mapExtent=' + [lo - d, la - d, lo + d, la + d].join(',') + '&imageDisplay=512,512,96&returnGeometry=false&f=json';
      const j = await (await fetch(u)).json(); a = ((j.results || []).find(r => r.attributes && r.attributes.SRC_DATE) || {}).attributes || null; metaCache.set(key, a);
    } catch (e) { a = null; } }
    if (T.frames[T.idx] !== f) return;
    if (a && /^\d{8}$/.test(a.SRC_DATE)) { const d = new Date(+a.SRC_DATE.slice(0, 4), +a.SRC_DATE.slice(4, 6) - 1, +a.SRC_DATE.slice(6, 8));
      $('tdate').textContent = fmtD(d); $('chipL').textContent = fmtD(d);
      $('tmeta').textContent = ['Capture date', a.SRC_RES && (+a.SRC_RES).toFixed(2) + ' m per pixel', [a.NICE_DESC, a.SRC_DESC].filter(Boolean).join(' '), 'Esri release ' + fmtD(f.date)].filter(Boolean).join(' · ');
    } else $('tmeta').textContent = 'Esri release ' + fmtD(f.date) + ' · capture date not published for this spot';
  }, 300);
}

/* which Esri releases changed the picture here: from the local index (instant) or a live scan outside it */
let wbIndexP = null;
const wbIndex = () => wbIndexP || (wbIndexP = fetch('data/wayback.json').then(r => r.ok ? r.json() : null).catch(() => null));
let relsP = null;
async function wbHere(first) {
  const c = map.getCenter(), idx = await wbIndex(), want = first && H && H.src === 'wb' ? H.fid : null;
  if (T.src !== 'wb') return;
  const list = WB.lookup(idx, c.lat, c.lng);
  if (list && list.length) {
    const t = WB.tileXY(c.lat, c.lng, idx.z), cell = t.x + ',' + t.y;
    if (cell === T.cell && !first) { const f = T.frames[T.idx]; if (f) info(f); return; }
    T.cell = cell; T.scan = null;
    setFrames(list.map(r => wbFrame(r.n, r.d, r.m)), want); prefetchAll(); return;
  }
  T.cell = null;
  if (!first && T.scanAt) { const z = Math.max(12, Math.min(16, Math.round(map.getZoom())));
    if (map.getCenter().distanceTo(T.scanAt.at) < 2500 && Math.abs(z - T.scanAt.z) < 2) { const f = T.frames[T.idx]; if (f) info(f); return; } }
  liveScan(want);
}
async function liveScan(want) {
  const my = {}, at = map.getCenter(), z = Math.max(12, Math.min(16, Math.round(map.getZoom()))); T.scan = my; T.scanAt = { at, z };
  $('tmeta').textContent = 'Outside the saved area: finding image dates here…';
  let R; try { R = await (relsP || (relsP = WB.loadReleases(fetch))); } catch (e) { relsP = null; $('tmeta').textContent = 'Couldn’t reach the Esri archive. Check your internet.'; return; }
  const t = WB.tileXY(at.lat, at.lng, z);
  await WB.distinctReleases(R, z, t.x, t.y, fetch, found => {
    if (T.scan !== my || T.src !== 'wb') return;
    setFrames(found.map(n => { const r = R.find(q => q.n === n); return wbFrame(r.n, r.date, r.meta); }), T.frames.length ? null : want);
    $('tmeta').textContent = 'Finding image dates here… ' + found.length + ' so far';
  }, () => T.scan !== my || T.src !== 'wb');
  if (T.scan === my && T.frames[T.idx]) { info(T.frames[T.idx]); prefetchAll(); }
}
map.on('moveend', () => { hashOut(); if (T.src === 'wb') wbHere(false); if (T.src !== 'off') prefetchAll(); });

/* slider: drag, click, keys */
function idxAt(clientX) { const r = rail.getBoundingClientRect(), p = Math.max(0, Math.min(1, (clientX - r.left) / r.width)), [a, b] = span(); return nearest(a + p * (b - a)); }
let dragT = 0;
trackEl.addEventListener('pointerdown', e => { if (!T.frames.length) return; stopPlay(); trackEl.setPointerCapture(e.pointerId); trackEl.classList.add('drag'); const i = idxAt(e.clientX); if (i !== T.idx) show(i); });
trackEl.addEventListener('pointermove', e => { if (!trackEl.hasPointerCapture(e.pointerId)) return; const now = performance.now(); if (now - dragT < 60) return; dragT = now; const i = idxAt(e.clientX); if (i !== T.idx) show(i); });
trackEl.addEventListener('pointerup', e => { trackEl.classList.remove('drag'); const i = idxAt(e.clientX); if (i !== T.idx) show(i); });
trackEl.addEventListener('keydown', e => { const k = { ArrowLeft: T.idx - 1, ArrowRight: T.idx + 1, Home: 0, End: T.frames.length - 1 }[e.key]; if (k != null) { show(k); e.preventDefault(); } });
$('tprev').onclick = () => { stopPlay(); show(T.idx - 1); }; $('tnext').onclick = () => { stopPlay(); show(T.idx + 1); };
function stopPlay() { if (T.play) { clearInterval(T.play); T.play = null; } $('tplay').textContent = 'Play'; }
$('tplay').onclick = () => { if (T.play) { stopPlay(); return; } if (!T.frames.length) return; if (T.idx >= T.frames.length - 1) show(0);
  $('tplay').textContent = 'Pause'; T.play = setInterval(() => { if (T.idx >= T.frames.length - 1) { stopPlay(); return; } show(T.idx + 1); }, 1500); };
window.addEventListener('resize', () => { drawTrack(); clip(); });

/* compare: old image on the left of the divider, latest on the right */
const sw = $('swipe'), knob = $('knob');
function clip() { const pane = map.getPane('time');
  if (!T.cmp) { pane.style.clip = ''; return; }
  const W = map.getSize().x, x = Math.round(W * T.swX), nw = map.containerPointToLayerPoint([0, 0]), se = map.containerPointToLayerPoint(map.getSize());
  pane.style.clip = `rect(${nw.y}px,${nw.x + x}px,${se.y}px,${nw.x}px)`; sw.style.left = x + 'px'; }
function setCmp(on) { T.cmp = on; sw.hidden = !on; $('chipL').hidden = !on; $('chipR').hidden = !on; $('tcmp').classList.toggle('on', on); $('tcmp').textContent = on ? 'Stop comparing' : 'Compare'; clip(); }
$('tcmp').onclick = () => setCmp(!T.cmp);
map.on('move zoom zoomend viewreset resize', clip);
knob.addEventListener('pointerdown', e => { knob.setPointerCapture(e.pointerId); e.stopPropagation(); });
knob.addEventListener('pointermove', e => { if (!knob.hasPointerCapture(e.pointerId)) return; const r = $('map').getBoundingClientRect(); T.swX = Math.max(.03, Math.min(.97, (e.clientX - r.left) / r.width)); clip(); });
knob.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') T.swX = Math.max(.03, T.swX - .03); if (e.key === 'ArrowRight') T.swX = Math.min(.97, T.swX + .03); clip(); });
L.DomEvent.disableClickPropagation($('dock')); L.DomEvent.disableScrollPropagation($('dock'));

/* keep the view and chosen image in the address, so reloads and shared links land in the same place */
function hashOut() { const c = map.getCenter(), f = T.frames[T.idx];
  try { history.replaceState(null, '', '#' + map.getZoom() + '/' + c.lat.toFixed(5) + '/' + c.lng.toFixed(5) + '/' + T.src + (f ? '/' + f.id : '')); } catch (e) {} }

/* ================= search ================= */
const hits = $('hits'); let searchMk = null;
$('find').addEventListener('submit', async e => { e.preventDefault(); const q = $('q').value.trim(); if (q.length < 2) return;
  hits.innerHTML = ''; hits.append(el('p', 'sub', 'Searching…'));
  try { const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=6&countrycodes=in&viewbox=78.6,21.45,79.6,20.6&q=' + encodeURIComponent(q));
    const j = await r.json(); hits.innerHTML = '';
    if (!j.length) { hits.append(el('p', 'sub', 'Nothing found. Try a nearby landmark or village name.')); return; }
    j.forEach(x => { const b = el('button', null, x.display_name.split(',').slice(0, 3).join(',')); b.type = 'button';
      b.onclick = () => { const bb = x.boundingbox.map(Number); map.fitBounds([[bb[0], bb[2]], [bb[1], bb[3]]], { maxZoom: 16 });
        if (searchMk) map.removeLayer(searchMk);
        searchMk = L.circleMarker([+x.lat, +x.lon], { radius: 9, color: '#fff', weight: 3, fillColor: '#ff4fd8', fillOpacity: .9 }).addTo(map)
          .bindTooltip(x.display_name.split(',')[0], { permanent: true, direction: 'right', offset: [10, 0], className: 'lbl', pri: 5, minZ: 0 }); declutter(); };
      hits.append(b); });
  } catch (err) { hits.innerHTML = ''; hits.append(el('p', 'sub', 'Search needs internet, and it is unreachable right now.')); } });

/* ================= coords, editing, plan image, import/export ================= */
const co = $('coords'); map.on('mousemove', e => co.textContent = e.latlng.lat.toFixed(5) + ', ' + e.latlng.lng.toFixed(5));
map.pm.setGlobalOptions({ pathOptions: { color: '#ff4fd8', weight: 4, fillOpacity: .15 }, snappable: false });
const editBtn = $('edit');
editBtn.onclick = () => { editing = !editing; editBtn.classList.toggle('on', editing); editBtn.textContent = editing ? 'Done moving' : 'Move shapes';
  EDIT_CATS.forEach(c => editing ? map.removeLayer(casings[c.id]) : $('ly-' + c.id).checked && casings[c.id].addTo(map));
  if (editing) map.pm.enableGlobalEditMode({ allowSelfIntersection: true }); else { map.pm.disableGlobalEditMode(); save(); render(); } };
document.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
  if (map.pm.globalDrawModeEnabled()) { map.pm.disableDraw(); document.querySelectorAll('[data-d]').forEach(x => x.classList.remove('on')); return; }
  b.classList.add('on'); map.pm.enableDraw(b.dataset.d, { continueDrawing: false }); });
map.on('pm:drawend', () => document.querySelectorAll('[data-d]').forEach(x => x.classList.remove('on')));
map.on('pm:create', e => {
  const cat = INTO.value, gj = e.layer.toGeoJSON(); map.removeLayer(e.layer);
  const kind = gj.geometry.type === 'Point' ? 'pin' : gj.geometry.type === 'LineString' ? 'line' : 'area';
  gj.properties = { id: uid(), c: cat, n: 'New ' + kind, s: 'note', src: '', note: '' };
  fc.features.push(gj); persist(); render();
  const l = byId[gj.properties.id]; if (l) { l.unbindPopup(); l.bindPopup(popup(l, true), { maxWidth: 300 }); openFor(gj.properties.id);
    l.once('popupclose', () => { l.unbindPopup(); l.bindPopup(() => popup(l, false), { maxWidth: 300 }); }); }
});
$('exp').onclick = () => { save(); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(fc, null, 1)], { type: 'application/geo+json' }));
  a.download = 'nagpur-plan-layers.geojson'; document.body.append(a); a.click(); a.remove(); };
const imp = $('imp'); $('impb').onclick = () => imp.click();
imp.onchange = () => { const f = imp.files[0]; if (!f) return; f.text().then(t => { try { const d = JSON.parse(t);
  const feats = d.type === 'FeatureCollection' ? d.features : d.type === 'Feature' ? [d] : [];
  feats.forEach(x => { x.properties = x.properties || {}; x.properties.id = uid(); if (!C[x.properties.c] || C[x.properties.c].live) x.properties.c = 'mine'; if (!x.properties.n) x.properties.n = x.properties.name || 'Imported'; });
  fc.features.push(...feats); persist(); render();
  const b = L.featureGroup(feats.map(x => byId[x.properties.id]).filter(Boolean)); if (b.getLayers().length) map.fitBounds(b.getBounds().pad(.2));
} catch (err) {} }); imp.value = ''; };
const rs = $('reset'); let arm = null;
rs.onclick = () => { if (!arm) { rs.textContent = 'Sure? Tap again'; rs.classList.add('on'); arm = setTimeout(() => { arm = null; rs.textContent = 'Reset'; rs.classList.remove('on'); }, 3000); return; }
  clearTimeout(arm); arm = null; rs.textContent = 'Reset'; rs.classList.remove('on'); fc = toFC(); persist(); render(); };

let ov = null, hs = [], locked = false;
const icon = c => L.divIcon({ className: 'hdl' + (c ? ' ' + c : ''), iconSize: [16, 16] });
function placeOverlay(url, b) {
  removeOverlay();
  ov = L.imageOverlay(url, b, { opacity: +$('op').value, pmIgnore: true, interactive: false }).addTo(map);
  const mk = (ll, c) => L.marker(ll, { draggable: true, icon: icon(c), pmIgnore: true, zIndexOffset: 1000 }).addTo(map);
  hs = [mk(b.getNorthWest()), mk(b.getSouthEast()), mk(b.getCenter(), 'mv')];
  const corner = () => { ov.setBounds(L.latLngBounds(hs[0].getLatLng(), hs[1].getLatLng())); hs[2].setLatLng(ov.getBounds().getCenter()); };
  hs[0].on('drag', corner); hs[1].on('drag', corner);
  let start; hs[2].on('dragstart', () => start = { c: hs[2].getLatLng(), b: ov.getBounds() });
  hs[2].on('drag', () => { const d = hs[2].getLatLng(), dy = d.lat - start.c.lat, dx = d.lng - start.c.lng, nw = start.b.getNorthWest(), se = start.b.getSouthEast();
    ov.setBounds(L.latLngBounds([nw.lat + dy, nw.lng + dx], [se.lat + dy, se.lng + dx])); const b2 = ov.getBounds(); hs[0].setLatLng(b2.getNorthWest()); hs[1].setLatLng(b2.getSouthEast()); });
  setLock(false);
}
function removeOverlay() { if (ov) map.removeLayer(ov); hs.forEach(h => map.removeLayer(h)); ov = null; hs = []; }
function setLock(v) { locked = v; const lb = $('lock'); lb.classList.toggle('on', v); lb.textContent = v ? 'Unlock corners' : 'Lock corners'; hs.forEach(h => v ? map.removeLayer(h) : h.addTo(map)); }
$('img').onchange = e => { const f = e.target.files[0]; if (!f) return; const url = URL.createObjectURL(f), im = new Image();
  im.onload = () => { const s = map.getSize(), side = Math.min(s.x, s.y) * .7, r = im.naturalWidth / im.naturalHeight, w = r >= 1 ? side : side * r, h = r >= 1 ? side / r : side, cx = s.x / 2, cy = s.y / 2;
    placeOverlay(url, L.latLngBounds(map.containerPointToLatLng([cx - w / 2, cy - h / 2]), map.containerPointToLatLng([cx + w / 2, cy + h / 2]))); }; im.src = url; };
$('op').oninput = e => { if (ov) ov.setOpacity(+e.target.value); };
$('lock').onclick = () => { if (ov) setLock(!locked); };
$('unimg').onclick = () => { removeOverlay(); $('img').value = ''; };

/* phone: collapse panel */
const pn = $('panel'), tg = $('toggle');
tg.onclick = () => { const m = pn.classList.toggle('min'); tg.textContent = m ? 'Show' : 'Hide'; tg.setAttribute('aria-expanded', String(!m)); setTimeout(() => map.invalidateSize(), 60); };
window.addEventListener('resize', () => map.invalidateSize());

/* ================= offline cache ================= */
async function cacheStatus() {
  try { const e = await navigator.storage.estimate(); if (e && e.usage) $('cachest').textContent = 'Saved on this device for offline use: ' + Math.round(e.usage / 1048576) + ' MB.'; } catch (e) {}
}
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('sw.js').then(() => setTimeout(cacheStatus, 4000)).catch(() => {});
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
}

/* start */
loadOSM();
if (H && (H.src === 'wb' || H.src === 's2')) setSrc(H.src);
// fetch the archive index in the background so the timeline opens instantly
(window.requestIdleCallback || setTimeout)(() => wbIndex());
