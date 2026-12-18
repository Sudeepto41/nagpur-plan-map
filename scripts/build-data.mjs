#!/usr/bin/env node
// Builds the local data the app reads instead of calling servers live:
//   data/osm.json      roads, ring roads, Samruddhi, metro lines and stations (OpenStreetMap)
//   data/wayback.json  which Esri archive dates exist in each ~2 km cell around Nagpur
// Run: node scripts/build-data.mjs            (both)
//      node scripts/build-data.mjs osm        (one)
//      node scripts/build-data.mjs wayback --full   (rebuild the index from scratch)
// Keeps the previous file whenever a fresh build looks broken, so a bad week never empties the map.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as OSM from '../js/osm.js';
import * as WB from '../js/wayback.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const args = process.argv.slice(2);
const only = args.find(a => !a.startsWith('--'));
const FULL = args.includes('--full');
const UA = 'nagpur-plan-map/1.0 (personal map of Nagpur; ' + (process.env.GITHUB_REPOSITORY ? 'github.com/' + process.env.GITHUB_REPOSITORY : 'local build') + ')';
const http = (u, o = {}) => fetch(u, { ...o, headers: { 'User-Agent': UA, ...(o.headers || {}) } });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const readJSON = async f => { try { return JSON.parse(await readFile(f, 'utf8')); } catch { return null; } };

async function buildOSM() {
  const file = path.join(DATA, 'osm.json'), prev = await readJSON(file);
  log('OpenStreetMap: querying…');
  const { data, host } = await OSM.fetchOverpass(http, { timeoutMs: 180000, log: m => log('  ' + m) });
  const pieces = OSM.parse(data);
  const count = c => pieces.filter(p => p.c === c).length;
  const counts = Object.fromEntries(['metroosm', 'stnosm', 'irr', 'orr1', 'samosm', 'wardhaosm', 'metro2osm'].map(c => [c, count(c)]));
  log('  pieces', JSON.stringify(counts));
  // sanity: the core layers must be there, and none may shrink to under half of last week's
  const core = ['metroosm', 'stnosm', 'irr', 'orr1', 'samosm'];
  const missing = core.filter(c => !counts[c]);
  if (missing.length) throw new Error('OpenStreetMap reply is missing ' + missing.join(', ') + '; keeping the old file');
  if (prev && prev.counts) for (const c of core) if (prev.counts[c] && counts[c] < prev.counts[c] * 0.5)
    throw new Error(`${c} dropped from ${prev.counts[c]} to ${counts[c]} pieces; keeping the old file`);
  const asof = data.osm3s && data.osm3s.timestamp_osm_base;
  const snap = OSM.pack(pieces, { built: new Date().toISOString(), asof, source: host, counts });
  await writeFile(file, JSON.stringify(snap));
  log(`OpenStreetMap: wrote data/osm.json (${(JSON.stringify(snap).length / 1024).toFixed(0)} KB, data as of ${asof})`);
}

async function pool(items, n, fn) {
  let i = 0, done = 0;
  const workers = Array.from({ length: n }, async () => {
    while (i < items.length) { const k = i++; await fn(items[k], k); if (++done % 25 === 0) log(`  ${done}/${items.length} cells`); }
  });
  await Promise.all(workers);
}

async function buildWayback() {
  const file = path.join(DATA, 'wayback.json'), prev = FULL ? null : await readJSON(file);
  log('Esri archive: loading release list…');
  const rels = await WB.loadReleases(http); // newest first
  const newest = rels[0];
  const b = WB.indexBounds();
  if (prev && prev.newest === newest.n && prev.cols === b.cols && prev.rows === b.rows) { log('Esri archive: no new release since last build, index unchanged'); return; }

  const prevRel = prev ? prev.rels.map(r => r.n) : [];
  const cells = [];
  for (let y = 0; y < b.rows; y++) for (let x = 0; x < b.cols; x++) cells.push({ x: b.x0 + x, y: b.y0 + y, i: y * b.cols + x });
  const result = new Array(cells.length);
  let calls = 0;
  log(`Esri archive: ${prev ? 'updating' : 'building'} ${cells.length} cells (${b.cols} x ${b.rows}) against ${rels.length} releases…`);
  await pool(cells, 6, async c => {
    const old = prev && prev.cells[c.i] != null ? prev.cells[c.i].split(',').filter(Boolean).map(k => prevRel[+k]) : null;
    const known = old && old.length ? new Set(old) : null;
    const r = await WB.distinctReleases(rels, WB.INDEX_Z, c.x, c.y, http, undefined, undefined, known);
    calls += r ? r.calls : 0;
    result[c.i] = [...new Set([...(r ? r.found : []), ...(old || [])])];
  });
  const filled = result.filter(r => r && r.length).length;
  log(`  ${calls} lookups, ${filled}/${cells.length} cells have imagery`);
  if (filled < cells.length * 0.8) throw new Error('Too many empty cells; keeping the old index');

  const used = [...new Set(result.flat())].map(n => rels.find(r => r.n === n)).filter(Boolean).sort((a, b2) => a.date.localeCompare(b2.date));
  const pos = new Map(used.map((r, k) => [r.n, k]));
  const index = {
    v: 1, built: new Date().toISOString(), newest: newest.n, z: WB.INDEX_Z, x0: b.x0, y0: b.y0, cols: b.cols, rows: b.rows,
    rels: used.map(r => ({ n: r.n, d: r.date, m: r.meta })),
    cells: result.map(list => (list || []).map(n => pos.get(n)).filter(k => k != null).sort((p, q) => p - q).join(','))
  };
  await writeFile(file, JSON.stringify(index));
  log(`Esri archive: wrote data/wayback.json (${(JSON.stringify(index).length / 1024).toFixed(0)} KB, ${used.length} distinct dates)`);
}

await mkdir(DATA, { recursive: true });
let failed = 0;
for (const [name, fn] of [['osm', buildOSM], ['wayback', buildWayback]]) {
  if (only && only !== name) continue;
  try { await fn(); } catch (e) { failed++; console.error(`${name} FAILED: ${e.message}`); }
}
// a failed part keeps its old file, so the site still deploys; the exit code just flags it in the Actions log
process.exitCode = failed ? 1 : 0;
