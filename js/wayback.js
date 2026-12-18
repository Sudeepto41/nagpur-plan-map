// Esri World Imagery Wayback: the archive of every past release of Esri's satellite basemap.
// Shared by the app and scripts/build-data.mjs.

export const CONFIG_URL = 'https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json';
export const TILE_URL = 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/';
export const TILEMAP_URL = 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tilemap/';

// The index covers this box in cells of one zoom-14 tile (about 2.3 km across at Nagpur).
// Esri updates each zoom level on its own schedule, so every cell stores dates for three zoom bands,
// sampled at the cell's centre: far (map zoom up to 14), mid (15-16) and close (17+).
export const INDEX_Z = 14;
export const LEVELS = [14, 16, 18];
export const levelFor = zoom => zoom <= 14 ? 14 : zoom <= 16 ? 16 : 18;
export const INDEX_BOX = { s: 20.85, w: 78.85, n: 21.30, e: 79.30 };

export function tileXY(lat, lng, z) {
  const n = 2 ** z, r = lat * Math.PI / 180;
  return { x: Math.floor((lng + 180) / 360 * n), y: Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n) };
}

/* releases newest first: [{n, date:'YYYY-MM-DD', meta}] */
export async function loadReleases(fetchFn = fetch) {
  const j = await (await fetchFn(CONFIG_URL)).json();
  return Object.entries(j)
    .map(([k, v]) => ({ n: +k, date: ((v.itemTitle || '').match(/\d{4}-\d{2}-\d{2}/) || [''])[0], meta: v.metadataLayerUrl }))
    .filter(r => r.date).sort((a, b) => b.date.localeCompare(a.date));
}

/* Which releases actually changed the picture at one tile. Most releases just repeat an older image;
   the tilemap answer names the release a tile really comes from, so we can jump straight past repeats. */
export async function distinctReleases(rels, z, x, y, fetchFn = fetch, onFound = () => {}, isCancelled = () => false, known = null) {
  const found = []; let i = 0, calls = 0;
  while (i < rels.length) {
    if (isCancelled()) return null;
    // known: releases already in a saved index for this spot; once the walk reaches one, the rest is unchanged
    if (known && known.has(rels[i].n)) break;
    let res = null;
    for (let attempt = 0; attempt < 3 && !res; attempt++) {
      try { calls++; const r = await fetchFn(TILEMAP_URL + rels[i].n + '/' + z + '/' + y + '/' + x); if (r.ok) res = await r.json(); }
      catch (e) { /* retry */ }
      if (!res && attempt < 2) await new Promise(ok => setTimeout(ok, 500 * (attempt + 1)));
    }
    if (!res || !res.data || res.data[0] !== 1) { i++; continue; }
    const src = (res.select && res.select[0]) || rels[i].n;
    if (known && known.has(src)) break;
    const k = rels.findIndex(q => q.n === src), r = k >= 0 ? rels[k] : rels[i];
    if (!found.includes(r.n)) { found.push(r.n); onFound(found.slice()); }
    i = (k >= 0 ? k : i) + 1;
  }
  return { found, calls };
}

export function indexBounds() {
  const a = tileXY(INDEX_BOX.n, INDEX_BOX.w, INDEX_Z), b = tileXY(INDEX_BOX.s, INDEX_BOX.e, INDEX_Z);
  return { x0: a.x, y0: a.y, cols: b.x - a.x + 1, rows: b.y - a.y + 1 };
}

/* the tile at zoom z under the centre of index cell (cx, cy) */
export function sampleTile(cx, cy, z) {
  const n = 2 ** INDEX_Z, lng = (cx + 0.5) / n * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (cy + 0.5) / n))) * 180 / Math.PI;
  return tileXY(lat, lng, z);
}

/* index lookup in the app: {key, rels} for the cell and zoom band under a point, or null if outside the index */
export function lookup(index, lat, lng, zoom) {
  if (!index || index.v !== 2) return null;
  const lv = levelFor(zoom), t = tileXY(lat, lng, index.z), cx = t.x - index.x0, cy = t.y - index.y0;
  if (cx < 0 || cy < 0 || cx >= index.cols || cy >= index.rows) return null;
  const cell = (index.cells[lv] || [])[cy * index.cols + cx];
  if (!cell) return null;
  return { key: lv + ':' + t.x + ',' + t.y, rels: cell.split(',').filter(Boolean).map(i => index.rels[+i]) };
}
