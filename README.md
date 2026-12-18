# Nagpur plan map

A fast satellite map of Nagpur: metro lines and stations, Inner and Outer Ring Roads, Samruddhi Mahamarg and Wardha Road traced from OpenStreetMap, plus rough outlines of MIHAN, New Nagpur, Metro Phase 2 and the planned 148 km ring. A timeline at the bottom steps through dated satellite images back to 2014 (Esri archive) and yearly Sentinel-2 mosaics from 2016.

## How it stays fast

- **Local data.** Roads, metro and the list of archive dates for each ~2 km square around Nagpur live in `data/`. The app reads them from the same site, so nothing waits on outside servers.
- **Weekly refresh.** A GitHub Action rebuilds `data/` every Monday and redeploys. If a source is down, last week's file stays.
- **Offline cache.** After the first visit, the app, the data and every map tile you have looked at are kept on your device (up to about 12,000 tiles), so revisiting an area is instant and works without internet.

High-resolution satellite tiles are streamed and cached as you view them, not bulk-downloaded: the full Esri archive for Nagpur would be tens of gigabytes, and Esri's terms don't allow mirroring it.

## Run locally

```sh
npm run dev          # serves on http://localhost:8080
npm run data         # rebuild data/ (needs internet; Node 20+)
npm run data:full    # rebuild the archive index from scratch (about 10,000 lookups, 10-20 minutes)
```

## Files

| Path | What it is |
|---|---|
| `index.html`, `css/`, `js/app.js` | The app |
| `js/osm.js`, `js/wayback.js` | Shared by the app and the build script |
| `scripts/build-data.mjs` | Builds `data/osm.json` and `data/wayback.json` |
| `sw.js` | Offline cache |
| `.github/workflows/deploy.yml` | Weekly data build and GitHub Pages deploy |

Your own pins, plots and notes are stored in your browser only. Use Export in the app to back them up.

## Credits

Map data © OpenStreetMap contributors, ODbL. Imagery © Esri and its providers (World Imagery and World Imagery Wayback). Sentinel-2 cloudless by EOX IT Services GmbH, contains modified Copernicus Sentinel data. Map library: Leaflet (BSD-2); editing: Leaflet-Geoman (MIT).
