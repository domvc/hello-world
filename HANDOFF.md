# Linea handoff

Prototype web app: open a map, set a start point, type a shape ("triangle"), a word ("peace") or a run spec ("15km, 600m, streetlights only, ends near a coffee shop"), get a runnable route, save it, export GPX for Garmin/Strava. "Linea" is a working title.

- Live: https://domvc.github.io/hello-world/
- Repo: `domvc/hello-world` (public). An old hello-world repo reused because the first session could not create a new one. Moving to a properly named repo is an open job.
- State as of 1 Jan 2027: run specs work well, shapes are decent, short words read well on regular streets. Desktop tested; phone untested.

## How it is built

One file, `index.html` (~800 lines), no build step, no backend, no keys. Three script blocks: the two below, plus `Basemap` (the map style) between them:

1. `<script id="engine">` (from line ~190): pure routing logic, no DOM. Exposed as `Engine`, also `module.exports` so Node can load it.
2. The page script after it: Leaflet map, network calls, rendering, save/export.

Everything runs in the browser. Leaflet 1.9.4 from cdnjs. protomaps-leaflet 5.1.0 from jsDelivr.

### Request pipeline (`build()` in the page script)

1. `Engine.parse(text, mode)` turns the prompt into a spec: `{mode: 'run'|'shape'|'word', dist, gain, lit, quiet, trails, flat, hilly, poi, shape, word}`. Regex rules, no LLM.
2. `Engine.reach(spec)` says how many metres of map are needed around the pin.
3. `streets()` fetches OSM ways and cafés/pubs/bakeries from Overpass for that box (cached while the pin stays inside it) and calls `Engine.buildGraph()`.
4. `Engine.applyProfile()` sets per-edge cost multipliers (road class, quiet, trails, lighting) and keeps only the connected network near the pin.
5. Run mode: `Engine.loopCandidates()`. Shape/word mode: `Engine.draw()`.
6. `elevations()` samples 100 points along the route from Open-Meteo for climb and the profile.
7. `render()` draws the route and fills the panel.

### Engine functions

| Function | Job |
|---|---|
| `parse` | Prompt to spec. "600m" is climb when a km/mile distance is also present, otherwise distance. |
| `template` | Shape or word to strokes in metres, centred on 0,0. 16 shapes in `SHAPES`, squared-off A-Z/0-9 in `FONT`. |
| `glyph`, `retrace`, `walkGlyph`, `penPath` | Turn a word into one unbroken line: each letter is walked as a graph, going back over its own strokes, and joins run along the baseline unless that would cross a letter. |
| `bearing` | Main street direction near the pin, so words can be turned to match it. |
| `buildGraph` | Overpass elements to a CSR graph in local metres, plus a 120 m grid index and POI list. |
| `applyProfile` | Edge cost multipliers (always >= 1 or 0 for blocked), component selection, node degree. `litMode` 1 = tagged lit only, 2 = lit or untagged streets. |
| `nearest` | Snap a point to a graph node, skipping dead ends by default. |
| `astar` | A* on distance. Supports a reuse penalty (`G.pen`, `G.used`) and a corridor (`G.cor`) that penalises straying from a line. |
| `loopCandidates` | 8 bearings, 3 waypoints on a circle through the start, circle size iterated until the loop hits the distance. Scored on distance error, repeated streets, main-road share. Ends at nearest POI if asked. |
| `anchorsOf`, `wordAnchors`, `trace`, `place`, `draw` | Drawing. Anchors every 140-320 m plus corners; cheap pre-score of 75-175 placements (offset x rotation) by how close streets are; top 8 routed with corridor cost; rescale up to twice to hit the target distance. |
| `encode`/`decode`, `gpx`, `sample`, `climb` | Share-link polyline, GPX track, elevation helpers. |

## External services (all free, no key, prototype-grade)

| Service | Used for | Risk |
|---|---|---|
| tiles.openfreemap.org | Map data (vector), drawn in our own style | No key, no stated view limits, commercial use allowed, attribution required. No SLA. The tile address changes weekly, so the page asks for the current one. |
| tile.openstreetmap.org | Fallback only, if OpenFreeMap or its library fails to load | Usage policy forbids heavy use. |
| Overpass (overpass-api.de, kumi.systems fallback) | Street graph and POIs | Rate limited, slow for big areas, no SLA. |
| Nominatim | Place search | 1 req/s policy, no autocomplete allowed. |
| Open-Meteo elevation | Climb and profile | Non-commercial free tier, 90 m DEM, daily limits. |

## What has been tested

- `node test/engine.test.js` runs the engine on a synthetic street grid (parser cases, 15 km lit loop to a café, 5 km loop, triangle, "peace", heart). Drop an Overpass JSON response at `test/real.json` to run it on real data instead.
- In a desktop browser on the live site, Regent's Park, London:
  - "5km, streetlights only, ends near a coffee shop": 5.07 km, 100% tagged lit, finished at a café. Good.
  - "triangle": 5.16 km, recognisable, one kink round the lake.
  - "heart 8km": 8.08 km, reads clearly.
  - "peace": 16.95 km, not legible.
- Not tested: any phone, geolocation, the bottom-sheet layout, the share sheet, GPX import into Garmin Connect or Strava, saved routes, share links, dark mode.

## Known problems, in priority order

1. **Words need decent streets and few letters.** The main legibility bug is fixed: letters used to be separate strokes, and the shortest route between strokes cut through them, even on a perfect grid. Words are now one continuous line, turned to match the streets. Checked by eye, words up to five letters read well in Manhattan and mostly read in Moss Side. Regent's Park is still unreadable, and "HAPPY DAYS" (about 30 km) is not readable anywhere tested. Next step is to search the surrounding few km for straighter streets and offer to draw there. The page warns when `snap + dev` is over 65, but that does not catch long words.
2. **Climb targets are picked, not sought.** The run mode measures climb on the top 5 loops and picks the closest. It does not route towards hills. Needs elevation on graph nodes (a DEM tile source) and a cost term.
3. **Lighting data is patchy.** `lit=yes` coverage on OSM varies a lot. When too few streets are tagged, the app relaxes to untagged streets and says so. "Mapped as lit" in the UI means tagged, not verified.
4. **Prompt parsing is regex.** Anything off-pattern is missed silently. An LLM call returning the same spec JSON is the obvious upgrade and needs a backend to hold the key.
5. **Pre-score ignores street direction.** Placement candidates are ranked on node proximity only, so a rotation that lines up with the street grid is not rewarded until the full routing pass on the top 8.
6. **No direct push to watches.** Strava's API has no route-create endpoint (read/export only). Garmin's Courses API can push courses but needs approval under the Garmin Connect Developer Program (business access). Today the path is GPX file, or the phone share sheet.
7. **Saved routes are localStorage only.** Per browser, per device, no accounts.
8. **Long runs fetch a lot of data.** A 20 km+ request in a dense city pulls a large Overpass response and builds a big graph on the main thread. Move graph build and routing to a Web Worker and consider a server-side graph.
9. Phone layout has only been checked at phone size in desktop Chrome, not on a real phone.

## Suggested next steps

1. Move to its own repo and a real stack (Vite + TypeScript is enough), splitting engine, data and UI. Keep the engine DOM-free and port the Node test first.
2. Small backend: LLM prompt-to-spec, tile/geocode keys, cached Overpass or a hosted routing graph.
3. Phone pass on the UI, then test GPX import end to end on a Garmin and in Strava.
4. Word placement (search nearby for straighter streets), then hill-seeking.
5. Apply for the Garmin developer programme if direct-to-watch matters.

## Deploying

GitHub Pages serves the `gh-pages` branch. There is no Action. To publish:

```
git push origin master master:gh-pages
```

Pages takes about a minute to rebuild. Add `?v=N` to the URL to dodge the cache when checking.

## Gotchas

- The app cannot run inside a Claude artifact or file preview: those block outside tiles and fetches. It needs a normal http(s) origin.
- The basemap is the `Basemap` script block: colours in `LIGHT` and `DARK`, drawn by protomaps-leaflet on plain canvas. MapLibre was tried and dropped because it needs WebGL, which was off in the Chrome it was tested in.
- OSM tiles are refused without a Referer, so opening `index.html` from `file://` may show no map. Use `npx serve` or the live URL.
- A* relies on every cost multiplier being >= 1 so the straight-line heuristic stays admissible. Keep that true when adding cost terms.
- `G.used`, `G.pen` and `G.cor` are shared mutable state on the graph. Reset them after use (existing code does).
- Shapes and words are centred on the pin; runs start at the pin.
