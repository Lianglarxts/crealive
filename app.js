(() => {
"use strict";
/* ---------- desktop: show the app inside an iPhone 18 Pro Max mockup (iframe keeps map input exact when scaled) ---------- */
if (window.__mock) {
  const q = new URLSearchParams(location.search); q.set("app", "1"); q.set("b", (document.currentScript && document.currentScript.src.split("v=")[1]) || Date.now()); // fresh app copy each build
  const stage = document.createElement("div"); stage.className = "mock-stage";
  stage.innerHTML = `<div class="device-box"><div class="device"><i class="btn l1"></i><i class="btn l2"></i><i class="btn l3"></i><i class="btn r1"></i><i class="btn r2"></i>
    <iframe title="Crealive prototype" src="${location.pathname}?${q}" allow="camera; microphone; geolocation; accelerometer; gyroscope; magnetometer"></iframe></div></div>
    <aside class="mock-side"><div class="mk">Crealive</div><p>a map of things people left behind. walk within 50 m to open them.</p>
    <p>hold the map to teleport · tap a pin twice to open · + to leave something</p><div class="qr" id="mockQr"></div><p>scan to open on your phone — ar uses the camera there.</p></aside>`;
  document.body.appendChild(stage);
  const box = stage.querySelector(".device-box"), dev = stage.querySelector(".device");
  const fit = () => { const s = Math.min(1, (innerHeight - 48) / 986, (innerWidth - 48) / 470); dev.style.transform = `scale(${s})`; box.style.width = 470 * s + "px"; box.style.height = 986 * s + "px"; };
  fit(); addEventListener("resize", fit);
  addEventListener("storage", e => { if (e.key === "bubble.theme" && e.newValue) document.documentElement.dataset.theme = e.newValue; });
  const sc = document.createElement("script"); sc.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js";
  sc.onload = () => { try { new QRCode(document.getElementById("mockQr"), { text: location.origin + location.pathname, width: 224, height: 224, colorDark: "#111111", colorLight: "#ffffff", correctLevel: QRCode.CorrectLevel.M }); } catch (e) {} };
  document.head.appendChild(sc);
  return;
}
const SEED = window.BUBBLE_SEED;
const REACH = 50; // metres
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
let introDone = false; const introQ = [];
const afterIntro = fn => introDone ? fn() : introQ.push(fn);
function introFinished() { if (introDone) return; introDone = true; introQ.splice(0).forEach(f => { try { f(); } catch (e) {} }); }
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const pad = n => String(n).padStart(2, "0");
const appEl = $("#app");

/* ---------------- storage (per-device, demo only) ---------------- */
const KEY = "bubble.v2";
let S;
try { S = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { S = {}; }
S = Object.assign({ me: { lat: SEED.start.lat, lng: SEED.start.lng }, mode: "test", walk: true, name: "haneul",
  since: Date.now(), saved: null, savedAt: {}, posts: [], pins: [], comments: {} }, S);
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast("phone storage full — fewer photos please"); } }

const MONTHS = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
const MONTHS_L = ["january","february","march","april","may","june","july","august","september","october","november","december"];
function dateOf(m) {
  if (m.ts) return new Date(m.ts);
  const r = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\s+(\d+)/.exec(m.time || "");
  if (r) return new Date(2026, MONTHS.indexOf(r[1]), +r[2], 12);
  const a = /(\d+) days ago/.exec(m.time || ""); if (a) return new Date(Date.now() - a[1] * 864e5);
  return new Date();
}
if (!S.saved) { // first run: a few saves so My Page isn't empty
  S.saved = ["m16", "m01", "m07", "m12", "m14", "m20"];
  for (const id of S.saved) { const m = SEED.materials.find(x => x.id === id); if (m) S.savedAt[id] = dateOf(m).getTime(); }
  save();
}

const places = () => SEED.places.concat(S.pins);
const placeById = id => places().find(p => p.id === id);
const placeIndex = p => places().indexOf(p) + 1;
const materials = () => SEED.materials.concat(S.posts);
const matById = id => materials().find(m => m.id === id);
const matsOf = p => materials().filter(m => m.place === p.id).sort((a, b) => (b.ts || 0) - (a.ts || 0));
const commentsOf = id => (SEED.comments[id] || []).concat(S.comments[id] || []);
const myMats = () => SEED.materials.filter(m => m.author === "haneul").concat(S.posts.filter(m => m.author === S.name || m.mine));

/* ---------------- geo ---------------- */
const rad = d => d * Math.PI / 180;
function dist(a, b) {
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
function bearing(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
function moveToward(a, b, metres) {
  const d = dist(a, b); if (d <= metres) return { lat: b.lat, lng: b.lng };
  const t = metres / d; return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}
const fmtD = m => m < 1000 ? Math.round(m) + " m" : (m / 1000).toFixed(1) + " km";
const angDiff = (a, b) => ((a - b + 540) % 360) - 180;
const isNear = p => dist(S.me, p) <= REACH;

/* ---------------- ui helpers ---------------- */
let toastT;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = true; void t.offsetWidth; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 2200); }
function waveHTML(seed, n = 26) { let s = ""; let x = seed * 9301 + 49297; for (let i = 0; i < n; i++) { x = (x * 9301 + 49297) % 233280; const h = 6 + (x / 233280) * 34 * (0.5 + 0.5 * Math.sin(i / 3)); s += `<span style="height:${h.toFixed(0)}px"></span>`; } return s; }
function barsHTML(seed, n = 9) { let s = ""; let x = seed * 9301 + 49297; for (let i = 0; i < n; i++) { x = (x * 9301 + 49297) % 233280; s += `<span style="height:${(20 + (x / 233280) * 80).toFixed(0)}%"></span>`; } return s; }
const hashNum = id => [...String(id)].reduce((a, c) => a * 31 + c.charCodeAt(0) >>> 0, 7);
const timeNow = () => new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).toLowerCase();
const firstImage = p => (matsOf(p).find(m => m.type === "photo") || {}).src;
const vib = p => { if (navigator.vibrate) navigator.vibrate(p); };
const durTxt = s => `${Math.floor((s || 0) / 60)}:${pad(Math.round(s || 0) % 60)}`;

/* stamp: the one visual unit for every material */
const FS = { xs: 0, sm: 9, md: 12, lg: 24 };
const shapeOf = m => m.type === "text" ? "sq" : m.type === "voice" ? "wide" : (hashNum(m.id) % 3 === 0 ? "sq" : "");
/* every thing is a bubble by default; "original" shows its real proportions (photo's own ratio, text = card, voice = strip) */
const AR = {};
function arOf(m) { return m.type === "photo" ? (AR[m.src] || .8) : m.type === "voice" ? 16 / 9 : .8; }
function loadAR(m) { if (m.type !== "photo" || !m.src || AR[m.src]) return; AR[m.src] = .8;
  const i = new Image(); i.onload = () => { if (i.naturalWidth) { AR[m.src] = i.naturalWidth / i.naturalHeight;
    $$(`.stamp[data-mid="${CSS.escape(m.id)}"]`).forEach(el => el.style.setProperty("--ar", AR[m.src])); } }; i.src = m.src; }
const ratioOf = m => S.orig ? 1 / arOf(m) : 1;
function stampHTML(m, o = {}) {
  loadAR(m);
  const size = o.size || "sm", sealed = !!o.sealed;
  const cls = ["stamp", m.type, size, "b" + (hashNum(m.id) % 3), sealed ? "sealed" : "", m.mine ? "mine" : "", o.cls || ""].join(" ");
  let inner = "", st = `--fs:${FS[size]}px;`;
  if (m.type === "photo") st += sealed ? `--img:url('${esc(m.src)}')` : `background-image:url('${esc(m.src)}')`;
  else if (m.type === "text" && size !== "xs") { const t = m.text || ""; const max = size === "lg" ? 140 : size === "md" ? 56 : 30; inner = esc(t.length > max ? t.slice(0, max - 1) + "…" : t); }
  else if (m.type === "voice" && size !== "xs") inner = `<div class="w">${barsHTML(hashNum(m.id), size === "lg" ? 15 : 9)}</div><div class="d">${durTxt(m.dur)}</div>`;
  return `<div class="${cls}" data-mid="${esc(m.id)}" style="--ar:${arOf(m)};${o.style || ""}"><div class="st-in" style="${st}">${inner}</div></div>`;
}
const blankStamp = (label, cls = "") => `<div class="stamp blank xs ${cls}"><div class="st-in" data-i="${esc(label)}"></div></div>`;

/* ---------------- map ---------------- */
const TOUCH = matchMedia("(pointer: coarse)").matches;
const MAP_PR = Math.min(devicePixelRatio || 1, TOUCH ? 2 : 2);
const map = new maplibregl.Map({ container: "map", style: "https://tiles.openfreemap.org/styles/positron", pixelRatio: MAP_PR, maxTileCacheSize: TOUCH ? 80 : null,
  center: [S.me.lng, S.me.lat], zoom: 15.4, attributionControl: false, dragRotate: false, pitchWithRotate: false, maxZoom: 19, renderWorldCopies: false });
map.touchZoomRotate.disableRotation();
map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-left");
const mapEl = $("#map");
/* Two palettes per theme: OUT = thin linework everywhere, IN = flat colour blocks shown only inside your walking bubble */
const PAL = {
  dark:  { out: { land: "#0A0A0B", landuse: "#0A0A0B", green: "#0C0E0D", wood: "#0C0E0D", water: "#1B3350", road: "#34343A", minor: "#202024", building: "#0A0A0B" },
           in:  { land: "#16231F", landuse: "#192C27", green: "#24392B", wood: "#2A4231", water: "#1F3D60", road: "#0A0A0B", minor: "#0A0A0B", building: "#203830" },
           bld: ["#2C5E54", "#34507A", "#6E5340", "#66475A", "#5C5838", "#4B4670"], steps: ["#244842", "#2C5E54", "#3A796C"], reach: "#ECE7DC", tuft: "#55555C", arc: "#A9C4E6", arcMine: "#EE8A5E", dot: "#ECE7DC", dotRing: "#0A0A0B" },
  light: { out: { land: "#F3EEDF", landuse: "#F3EEDF", green: "#ECE7D3", wood: "#ECE7D3", water: "#D3E0DC", road: "#D3C9B0", minor: "#E3DBC6", building: "#F3EEDF" },
           in:  { land: "#EAE6CD", landuse: "#E3DFC0", green: "#C6D59A", wood: "#A6C184", water: "#93BCC3", road: "#FBF7EA", minor: "#F5F0E0", building: "#D8C6A2" },
           steps: ["#DCDDB2", "#CDD6A0", "#BACB8C"], reach: "#2F3A26", tuft: "#9A968E", arc: "#4F6E3A", arcMine: "#C9774E", dot: "#2F3A26", dotRing: "#FBF8EF" } };
let theme = document.documentElement.dataset.theme === "light" ? "light" : "dark";
/* design preview only (?pal=field|golden|night): natural palettes for the Figma "Nature" study */
const PAL_X = {
  field: { out: { land: "#F3EEDF", landuse: "#F3EEDF", green: "#ECE7D3", wood: "#ECE7D3", water: "#D6E2DE", road: "#D6CCB4", minor: "#E4DCC8", building: "#F3EEDF" },
           in: { land: "#EAE6CD", landuse: "#E3DFC0", green: "#C6D59A", wood: "#A6C184", water: "#93BCC3", road: "#FBF7EA", minor: "#F5F0E0", building: "#D8C6A2" },
           steps: ["#DCDDB2", "#CDD6A0", "#BACB8C"], rim: "#7E8C5C" },
  golden: { out: { land: "#EBDFE2", landuse: "#EBDFE2", green: "#E5D9DE", wood: "#E5D9DE", water: "#D2CCE2", road: "#C9B6C8", minor: "#DCCDD9", building: "#EBDFE2" },
            in: { land: "#F7E0B6", landuse: "#F3D6A8", green: "#E3CF84", wood: "#CFBA6C", water: "#93AECD", road: "#FEF3DF", minor: "#FBEDD5", building: "#E9B184" },
            steps: ["#F1C994", "#EDB87F", "#E6A46B"], rim: "#C47A52" },
  night: { out: { land: "#171E19", landuse: "#171E19", green: "#1A221C", wood: "#1A221C", water: "#1B2B31", road: "#33403A", minor: "#262F29", building: "#171E19" },
           in: { land: "#26362A", landuse: "#2C4032", green: "#37533A", wood: "#304D37", water: "#22475A", road: "#162019", minor: "#1A241D", building: "#465C45" },
           steps: ["#2F4A36", "#3A5A40", "#466A4A"], rim: "#9DB57E" },
};
{ const px = new URLSearchParams(location.search).get("pal");
  if (PAL_X[px]) { const base = PAL[px === "night" ? "dark" : "light"]; PAL[px === "night" ? "dark" : "light"] = Object.assign({}, base, PAL_X[px], { wob: !new URLSearchParams(location.search).has("round") }); } }
let C = PAL[theme];
const WALK = 450; // metres: the coloured bubble around you
function restyleMap(m, P, inside) {
  for (const l of m.getStyle().layers) {
    const id = l.id, sl = l["source-layer"] || "";
    if (id.startsWith("bb-") || id.startsWith("reach")) continue;
    try {
      if (l.type === "symbol" || l.type === "fill-extrusion" || sl === "boundary" || sl === "aeroway") { m.setLayoutProperty(id, "visibility", "none"); continue; }
      if (l.type === "background") m.setPaintProperty(id, "background-color", P.land);
      if (l.type === "fill") {
        let c = P.landuse;
        if (sl === "water") c = P.water;
        else if (sl === "park" || /park|grass|meadow|garden|scrub|cemetery|pitch|golf/.test(id)) c = P.green;
        else if (/wood|forest/.test(id) || sl === "landcover") c = P.wood;
        else if (sl === "building") c = P.building;
        m.setPaintProperty(id, "fill-color", c); m.setPaintProperty(id, "fill-outline-color", c); m.setPaintProperty(id, "fill-opacity", 1);
      }
      if (l.type === "line") {
        if (sl === "waterway") m.setPaintProperty(id, "line-color", P.water);
        else if (sl === "transportation") {
          if (/casing|outline/.test(id)) { m.setLayoutProperty(id, "visibility", "none"); continue; }
          const minor = /minor|service|path|track|pedestrian/.test(id);
          m.setPaintProperty(id, "line-color", minor ? P.minor : P.road);
          m.setPaintProperty(id, "line-width", inside
            ? ["interpolate", ["exponential", 1.5], ["zoom"], 12, minor ? .5 : 1.2, 15, minor ? 1.6 : 3.6, 18, minor ? 5 : 11]
            : ["interpolate", ["exponential", 1.5], ["zoom"], 12, minor ? .3 : .6, 15, minor ? .6 : 1.3, 18, minor ? 1.4 : 3]);
        }
        else m.setLayoutProperty(id, "visibility", "none");
      }
    } catch (e) {}
  }
}
let tintReady = false;
function restyle() { restyleMap(map, C.out, false); if (tintReady) { restyleMap(tint, C.in, true); paintSteps(); paintGlobe(); paintBld(); remakeGrass(); } }
/* our own building outlines for the demo area (OpenStreetMap), so every building can have its own soft colour; elsewhere the tile buildings show by height */
function paintBld() { try { tint.setPaintProperty("bb-bld", "fill-color", C.in.building); } catch (e) {} }
function paintGlobe() { try {
  tint.setPaintProperty("bb-world", "circle-color", C.dot); tint.setPaintProperty("bb-world", "circle-stroke-color", C.dotRing); } catch (e) {} }
const circleGeo = (c, r) => { const pts = []; for (let i = 0; i <= 64; i++) { const a = i / 64 * 2 * Math.PI; pts.push([c.lng + r / (111320 * Math.cos(rad(c.lat))) * Math.cos(a), c.lat + r / 110540 * Math.sin(a)]); } return { type: "Feature", geometry: { type: "Polygon", coordinates: [pts] } }; };
let mapReady = false;
map.on("load", () => {
  try { map.setProjection({ type: "globe" }); map.setSky({ "atmosphere-blend": 0 }); } catch (e) {}
  setCirclePadding(map);
  restyle(); setTimeout(() => refreshPins(true), 50);
  map.addSource("reach", { type: "geojson", data: circleGeo(S.me, REACH) });
  map.addLayer({ id: "reach-fill", type: "fill", source: "reach", paint: { "fill-color": C.reach, "fill-opacity": .05 } });
  map.addLayer({ id: "reach-line", type: "line", source: "reach", paint: { "line-color": C.reach, "line-opacity": .45, "line-width": 1, "line-dasharray": [1, 3] } });
  mapReady = true;
});
/* ---- walking bubble: a second, non-interactive map in flat colour, clipped to a circle around you ---- */
const tintEl = document.createElement("div"); tintEl.id = "mapTint";
map.getCanvasContainer().insertBefore(tintEl, map.getCanvas().nextSibling);
const tint = new maplibregl.Map({ container: tintEl, style: "https://tiles.openfreemap.org/styles/positron", center: map.getCenter(), zoom: map.getZoom(),
  interactive: false, attributionControl: false, fadeDuration: 0, renderWorldCopies: false, pixelRatio: MAP_PR, maxTileCacheSize: TOUCH ? 80 : null });
/* if the phone's graphics memory gets reclaimed, bring the maps back instead of leaving them blank */
for (const m of [map, tint]) {
  m.on("webglcontextlost", () => { console.warn("map context lost"); });
  m.on("webglcontextrestored", () => { try { m.resize(); m.triggerRepaint(); } catch (e) {} });
  m.on("error", e => { if (e && e.error && /tile|fetch|load/i.test(String(e.error.message || ""))) setTimeout(() => { try { m.triggerRepaint(); } catch (er) {} }, 1500); });
}
const stepGeo = () => ({ type: "FeatureCollection", features: places().flatMap(p => { const n = matsOf(p).length; if (!n) return [];
  const R = 45 + n * 14; return [0, 1, 2].filter(k => k < Math.min(3, Math.ceil(n / 2))).map(k => ({ ...circleGeo(p, R * (1 - k * .3)), properties: { k } })); }) });
function paintSteps() { try { tint.setPaintProperty("bb-steps", "fill-color", ["match", ["get", "k"], 0, C.steps[0], 1, C.steps[1], C.steps[2]]); } catch (e) {} }
function refreshSteps() { const src = tintReady && tint.getSource("bb-steps"); if (src) src.setData(stepGeo()); }
tint.on("load", () => {
  try { tint.setProjection({ type: "globe" }); tint.setSky({ "atmosphere-blend": 0 }); } catch (e) {}
  setCirclePadding(tint);
  restyleMap(tint, C.in, true);
  addGrass();
  { const L = tint.getStyle().layers, bi = L.findIndex(l => l["source-layer"] === "building" && l.type === "fill");
    tint.addSource("bb-bld", { type: "geojson", data: "assets/buildings.json?v=21", tolerance: .25 });
    tint.addLayer({ id: "bb-bld", type: "fill", source: "bb-bld", minzoom: 13, paint: { "fill-color": C.in.building } }, bi >= 0 && L[bi + 1] ? L[bi + 1].id : undefined);
    paintBld(); }
  tint.addSource("bb-world", { type: "geojson", data: worldGeo() });
  tint.addLayer({ id: "bb-world", type: "circle", source: "bb-world",
    paint: { "circle-radius": ["interpolate", ["linear"], ["get", "n"], 1, 2.2, 40, 5.5], "circle-color": C.dot, "circle-stroke-color": C.dotRing, "circle-stroke-width": 1,
      "circle-opacity": ["interpolate", ["linear"], ["zoom"], 4, 1, 7, 0], "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 4, 1, 7, 0] } });
  const firstRoad = tint.getStyle().layers.find(l => l["source-layer"] === "water" || l["source-layer"] === "waterway" || l["source-layer"] === "transportation");
  tint.addSource("bb-steps", { type: "geojson", data: stepGeo() });
  tint.addLayer({ id: "bb-steps", type: "fill", source: "bb-steps", paint: { "fill-color": C.steps[0] } }, firstRoad && firstRoad.id);
  tint.addSource("reach", { type: "geojson", data: circleGeo(S.me, REACH) });
  tint.addLayer({ id: "reach-fill", type: "fill", source: "reach", paint: { "fill-color": C.reach, "fill-opacity": .08 } });
  tint.addLayer({ id: "reach-line", type: "line", source: "reach", paint: { "line-color": C.reach, "line-opacity": .7, "line-width": 1.2, "line-dasharray": [1, 2.5] } });
  tintReady = true; paintSteps(); syncTint();
});
const walkTag = document.createElement("div"); walkTag.id = "walkTag"; walkTag.className = "mono";
map.getCanvasContainer().insertBefore(walkTag, tintEl.nextSibling);
/* the colour circle is fixed on screen: the map slides underneath it */
function circleBox() { const c = map.getCanvas(), w = c.clientWidth, h = c.clientHeight; return { w, h, cx: w / 2, cy: h * .45, R: Math.min(w * .46, h * .3) }; }
function setCirclePadding(m) { const { h } = circleBox(); m.setPadding({ top: 0, bottom: h * .1, left: 0, right: 0 }); }
function syncTint() {
  if (!tintReady) return;
  tint.jumpTo({ center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch(), padding: map.getPadding() });
  const { w, h, cx, cy, R } = circleBox();
  if (C.wob) {                                                     // hand-cut edge instead of a perfect circle (design preview)
    const pts = []; for (let i = 0; i < 180; i++) { const a = i / 180 * 2 * Math.PI, r = R * (1 + .034 * Math.sin(3 * a + 1.1) + .022 * Math.sin(5 * a + 2.3) + .012 * Math.sin(11 * a + .4) + .006 * Math.sin(23 * a));
      pts.push(`${(cx + r * Math.cos(a)).toFixed(1)}px ${(cy + r * Math.sin(a)).toFixed(1)}px`); }
    tintEl.style.clipPath = `polygon(${pts.join(",")})`;
  } else blobClip(cx, cy, R);
  const lat = map.getCenter().lat, mpp = 40075016.686 * Math.cos(rad(lat)) / (512 * Math.pow(2, map.getZoom()));
  const m = Math.round(R * mpp / 10) * 10;
  walkTag.textContent = map.getZoom() < GLOBE_Z ? `the world · ${fmtN(worldTotal())} bubbles floating` : `${m >= 1000 ? (m / 1000).toFixed(1) + " km" : m + " m"} around · ${Math.max(1, Math.round(m / 80))} min walk`;
  walkTag.style.transform = `translate(${cx.toFixed(0)}px, ${(cy - R - 10).toFixed(0)}px) translate(-50%, -100%)`;
  placeFx(); updLocate();
}
/* ---- the walk circle has a body: a perfect circle at rest that stretches a little while you drag the map, then settles ----
   versions to compare: off · jelly (whole-shape squash) · soft (edge lags like a soft body) · droplet (leans into the drag) · ripple (still while dragging, wobbles when you let go) */
const BLOB_MODES = ["bubble", "jelly", "soft", "droplet", "ripple", "off"];
const BL = { mode: "bubble", n: 64, off: new Float32Array(64), vel: new Float32Array(64), sx: 0, sy: 0, svx: 0, svy: 0, vx: 0, vy: 0, prev: null, t: 0, lastMove: 0, raf: 0, rip: 0, ripT: 0, live: false };
{ const q = new URLSearchParams(location.search); let m = q.get("blob"); if (!m) try { m = localStorage.getItem("bubble.blob"); } catch (e) {} if (BLOB_MODES.includes(m)) BL.mode = m; }
function blobClip(cx, cy, R) {
  if (!BL.live) { tintEl.style.clipPath = `circle(${R.toFixed(1)}px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px)`; return; }
  const pts = [], n = BL.n;
  for (let i = 0; i < n; i++) {
    const a = i / n * 2 * Math.PI; let k = 1 + BL.off[i];
    if (BL.mode === "jelly") { const s = Math.hypot(BL.sx, BL.sy), ph = Math.atan2(BL.sy, BL.sx); k = 1 + s * Math.cos(2 * (a - ph)) - s * s * .5; }
    if (BL.mode === "ripple") k = 1 + BL.rip * (Math.sin(3 * a + BL.ripT * 1.3) * .6 + Math.sin(5 * a - BL.ripT * 1.7) * .4) * Math.cos(BL.ripT * 7);
    pts.push(`${(cx + R * k * Math.cos(a)).toFixed(1)}px ${(cy + R * k * Math.sin(a)).toFixed(1)}px`);
  }
  tintEl.style.clipPath = `polygon(${pts.join(",")})`;
}
function blobFeed() {
  if (BL.mode === "off" || map.getZoom() < GLOBE_Z + 3) return;
  const c = map.getCenter(), now = performance.now();
  if (BL.prev && now - BL.t < 120) { const a = map.project(BL.prev), b = map.project(c), dt = Math.max(8, now - BL.t);
    const dx = (a.x - b.x) / dt * 16, dy = (a.y - b.y) / dt * 16;            // how fast the ground slides under the circle, px per frame
    if (Math.abs(dx) < 400 && Math.abs(dy) < 400) { BL.vx = BL.vx * .5 + dx * .5; BL.vy = BL.vy * .5 + dy * .5; } }
  BL.prev = c; BL.t = now; BL.lastMove = now; blobKick();
}
function blobPoke(e) { if (BL.mode === "off") return; BL.rip = Math.min(.045, BL.rip + .03); BL.ripT = 0;
  if (BL.mode === "bubble") { BL.M = BL.M || { a: [0, 0, 0, 0], b: [0, 0, 0, 0], va: [0, 0, 0, 0], vb: [0, 0, 0, 0] }; const ph = Math.random() * 6.3; BL.M.va[2] += .0016 * Math.cos(2 * ph); BL.M.vb[2] += .0016 * Math.sin(2 * ph); }
  else if (BL.mode !== "ripple") { const ph = Math.random() * 6.3; for (let i = 0; i < BL.n; i++) BL.vel[i] += Math.sin(i / BL.n * Math.PI * 2 * 3 + ph) * .006 + Math.sin(i / BL.n * Math.PI * 4) * .003; BL.svx += .014; } blobKick(); }
function blobKick() { BL.live = true; if (!BL.raf) BL.raf = requestAnimationFrame(blobStep); }
function blobStep(now) {
  BL.raf = 0; const n = BL.n, dragging = now - BL.lastMove < 60;
  if (!dragging) { const kd = BL.mode === "bubble" ? .9 : .82; BL.vx *= kd; BL.vy *= kd; }
  const sp = Math.hypot(BL.vx, BL.vy), MAX = .07;
  if (BL.mode === "jelly") {
    let tx = BL.vx * .0035, ty = BL.vy * .0035; const m = Math.hypot(tx, ty); if (m > MAX) { tx *= MAX / m; ty *= MAX / m; }
    BL.svx += ((tx - BL.sx) * .075 - BL.svx * .1); BL.svy += ((ty - BL.sy) * .075 - BL.svy * .1); BL.sx += BL.svx; BL.sy += BL.svy;
  } else if (BL.mode === "bubble") {
    // follow the drag lazily (low-pass), so quick finger flicks don't make it twitch
    BL.fx = (BL.fx || 0) + (BL.vx - (BL.fx || 0)) * .08; BL.fy = (BL.fy || 0) + (BL.vy - (BL.fy || 0)) * .08;
    const fs = Math.hypot(BL.fx, BL.fy), amt = Math.min(1, fs / 16), ph = Math.atan2(BL.fy, BL.fx);
    BL.M = BL.M || { a: [0, 0, 0, 0], b: [0, 0, 0, 0], va: [0, 0, 0, 0], vb: [0, 0, 0, 0] };
    const M = BL.M, tgt = [0, .045 * amt, .085 * amt, .012 * amt];   // mode 1 leans into the drag, mode 2 stretches along it, a whisper of mode 3
    for (let m = 1; m <= 3; m++) {
      const ta = tgt[m] * Math.cos(m * ph), tb = tgt[m] * Math.sin(m * ph), k = .012 / m, dmp = .15;   // slow spring, damped to one gentle sway
      M.va[m] += (ta - M.a[m]) * k - M.va[m] * dmp; M.vb[m] += (tb - M.b[m]) * k - M.vb[m] * dmp; M.a[m] += M.va[m]; M.b[m] += M.vb[m];
    }
    for (let i = 0; i < n; i++) { const a = i / n * 2 * Math.PI; let r = 0; for (let m = 1; m <= 3; m++) r += M.a[m] * Math.cos(m * a) + M.b[m] * Math.sin(m * a); BL.off[i] = r; BL.vel[i] = M.va[1] + M.va[2] + M.vb[1] + M.vb[2]; }
  } else if (BL.mode === "soft" || BL.mode === "droplet") {
    const ux = sp ? BL.vx / sp : 0, uy = sp ? BL.vy / sp : 0, amt = Math.min(1, sp / 18);
    const tmp = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = i / n * 2 * Math.PI, d = Math.cos(a) * ux + Math.sin(a) * uy;      // +1 = edge facing the way the ground moves
      // bubble: the side the ground slides toward bulges, the sides pinch in a little (like a soap bubble being carried)
      let target = BL.mode === "bubble" ? (d * .75 + (d * d - .5) * .5) * MAX * amt
        : BL.mode === "soft" ? d * MAX * .8 * amt : (d > 0 ? Math.pow(d, 3) * MAX * 1.1 : d * MAX * .35) * amt;
      const lap = BL.off[(i + 1) % n] + BL.off[(i - 1 + n) % n] - 2 * BL.off[i];
      const kS = BL.mode === "bubble" ? .028 : BL.mode === "soft" ? .035 : .07, damp = BL.mode === "bubble" ? .038 : BL.mode === "soft" ? .06 : .1;
      tmp[i] = BL.vel[i] + (target - BL.off[i]) * kS + lap * (BL.mode === "bubble" ? .26 : BL.mode === "soft" ? .22 : .1) - BL.vel[i] * damp;
    }
    for (let i = 0; i < n; i++) { BL.vel[i] = tmp[i]; BL.off[i] = Math.max(-MAX, Math.min(MAX, BL.off[i] + BL.vel[i])); }
  } else if (BL.mode === "ripple") {
    if (dragging) { BL.ripT = 0; BL.rip = Math.max(BL.rip, Math.min(.042, sp * .002)); }
    else { BL.ripT += 1 / 60; BL.rip *= .975; }
  }
  const { cx, cy, R } = circleBox();
  let energy = Math.abs(BL.sx) + Math.abs(BL.sy) + Math.abs(BL.svx) + Math.abs(BL.svy) + sp * .001 + (BL.mode === "ripple" ? (dragging ? 1 : BL.rip) : 0);
  for (let i = 0; i < n; i++) energy += Math.abs(BL.off[i]) + Math.abs(BL.vel[i]);
  if (BL.M) for (let m = 1; m <= 3; m++) energy += (Math.abs(BL.M.a[m]) + Math.abs(BL.M.b[m]) + Math.abs(BL.M.va[m]) + Math.abs(BL.M.vb[m])) * 20;
  if (energy < .0015 && !dragging) { BL.live = false; if (BL.M) { BL.M = null; BL.fx = BL.fy = 0; } BL.off.fill(0); BL.vel.fill(0); BL.sx = BL.sy = BL.svx = BL.svy = BL.rip = 0; blobClip(cx, cy, R); try { placeFx(); } catch (e) {} return; }
  blobClip(cx, cy, R); try { fxEl.style.clipPath = tintEl.style.clipPath; } catch (e) {}
  BL.raf = requestAnimationFrame(blobStep);
}
map.on("move", blobFeed);
map.on("click", blobPoke);
/* little lab to compare versions on the phone: add ?lab=1 to the link */
if (new URLSearchParams(location.search).has("lab")) {
  const lab = document.createElement("div"); lab.id = "blobLab"; lab.className = "mono";
  const draw = () => { lab.innerHTML = `<span>circle</span>` + BLOB_MODES.map(m => `<button data-m="${m}" class="${BL.mode === m ? "on" : ""}">${m}</button>`).join("") +
    `<span>grass</span><button data-g="1" class="${GR.on ? "on" : ""}">${GR.on ? "on" : "off"}</button>`;
    lab.querySelectorAll("[data-m]").forEach(b => b.onclick = e => { e.stopPropagation(); BL.mode = b.dataset.m; try { localStorage.setItem("bubble.blob", BL.mode); } catch (er) {} BL.off.fill(0); BL.vel.fill(0); draw(); blobPoke(); });
    lab.querySelector("[data-g]").onclick = e => { e.stopPropagation(); GR.on = !GR.on; try { localStorage.setItem("bubble.grass", GR.on ? "1" : "0"); } catch (er) {} draw(); }; };
  for (const ev of ["pointerdown", "mousedown", "touchstart", "dblclick"]) lab.addEventListener(ev, e => e.stopPropagation(), { passive: true });
  mapEl.appendChild(lab); setTimeout(draw, 0);
}
/* buttons give a tiny squish when tapped (only while a circle version is on) */
document.addEventListener("pointerdown", e => { if (BL.mode === "off") return; const b = e.target.closest(".round, .ls-chip, #wxTag, .shape-seg button, #lsViews button"); if (!b) return;
  b.classList.remove("squish"); void b.offsetWidth; b.classList.add("squish"); setTimeout(() => b.classList.remove("squish"), 520); }, { passive: true });
map.on("move", syncTint); map.on("resize", () => { tint.resize(); setCirclePadding(map); setCirclePadding(tint); fitGlobe(); syncTint(); });

/* ---------------- living map: today's real weather inside the bubble, birds overhead, grass in the wind ---------------- */
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fxEl = document.createElement("canvas"); fxEl.id = "mapFx";
map.getCanvasContainer().insertBefore(fxEl, walkTag);
const fx = fxEl.getContext("2d");
const wxEl = document.createElement("button"); wxEl.id = "wxTag"; wxEl.className = "mono"; wxEl.setAttribute("aria-label", "weather; tap to preview other weather");
mapEl.appendChild(wxEl);
const WX = { kind: "clear", amt: 0, clouds: 0, wind: 8, vx: 1, vy: 0, temp: null, live: null, force: null };
{ const f = new URLSearchParams(location.search).get("wx"); if (f) WX.force = f; }
const WX_CYCLE = ["rain", "storm", "snow", "fog", "cloudy", "clear"];
const WX_NAME = { clear: "clear", cloudy: "cloudy", fog: "fog", drizzle: "drizzle", rain: "rain", storm: "thunderstorm", snow: "snow" };
function wxFromCode(c) {
  if (c <= 1) return ["clear", 0, c];            if (c <= 3) return ["cloudy", 0, c === 2 ? 2 : 4];
  if (c <= 48) return ["fog", 0, 1];             if (c <= 57) return ["drizzle", c >= 55 ? .5 : .32, 3];
  if (c <= 67) return ["rain", c === 65 || c === 67 ? 1 : c === 63 ? .75 : .5, 4];
  if (c <= 77) return ["snow", c === 75 ? 1 : c === 73 ? .7 : .4, 3];
  if (c <= 82) return ["rain", c === 82 ? 1 : c === 81 ? .75 : .5, 4];
  if (c <= 86) return ["snow", c === 86 ? 1 : .6, 3];
  return ["storm", 1, 4];
}
const WX_PREVIEW = { rain: ["rain", .75, 4, 14], storm: ["storm", 1, 4, 32], snow: ["snow", .7, 3, 6], fog: ["fog", 0, 1, 4], cloudy: ["cloudy", 0, 4, 12], clear: ["clear", 0, 1, 8], drizzle: ["drizzle", .35, 3, 8] };
function applyWx() {
  const L = WX.live;
  let [kind, amt, clouds] = L ? wxFromCode(L.code) : ["clear", 0, 1], wind = L ? L.wind : 8, dir = L ? L.dir : 250;
  if (WX.force && WX_PREVIEW[WX.force]) { [kind, amt, clouds, wind] = WX_PREVIEW[WX.force]; }
  const to = rad(dir + 180);                        // wind blows FROM dir; things drift toward dir+180
  Object.assign(WX, { kind, amt, clouds, wind, vx: Math.sin(to), vy: -Math.cos(to) });
  const name = WX_NAME[kind], t = L && L.temp != null ? ` · ${L.temp}°` : "";
  wxEl.innerHTML = WX.force ? `<i class="pv"></i>${name} · preview` : L && !L.off ? `<i></i>${name}${t}` : `<i></i>weather offline`;
  resetFx(); remakeGrass();
}
async function fetchWx() {
  const lat = S.me.lat.toFixed(2), lng = S.me.lng.toFixed(2);   // rounded: the forecast only needs the neighbourhood
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,is_day`);
    const c = (await r.json()).current;
    WX.live = { code: c.weather_code, temp: Math.round(c.temperature_2m), wind: c.wind_speed_10m, dir: c.wind_direction_10m, day: !!c.is_day };
  } catch (e) { if (!WX.live) WX.live = { code: 0, temp: null, wind: 8, dir: 250, day: true, off: true }; }
  applyWx();
}
for (const ev of ["pointerdown", "mousedown", "touchstart", "dblclick"]) wxEl.addEventListener(ev, e => e.stopPropagation(), { passive: true });
wxEl.onclick = e => {
  e.stopPropagation(); vib(6);
  const i = WX.force ? WX_CYCLE.indexOf(WX.force) : -1;
  WX.force = i + 1 < WX_CYCLE.length ? WX_CYCLE[i + 1] : null;
  applyWx(); toast(WX.force ? `preview · ${WX_NAME[WX.force]}` : "back to today's weather");
};

/* Two kinds of things live in the bubble:
   - falling weather (rain, snow, fog) is in the air in front of you: it stays in screen space, in 0..1 units of the circle's box
   - things on or above the ground (grass, flowers, cloud shadows, birds) are pinned to real metres, so they pan and scale with the map */
const KX = 111320 * Math.cos(rad(S.me.lat)), KY = 110540;              // metres per degree around here
function viewAffine() {                                                // metres → screen pixels for this frame (the map never rotates)
  const c = map.getCenter(), p0 = map.project(c), p1 = map.project([c.lng + 100 / KX, c.lat]), p2 = map.project([c.lng, c.lat + 100 / KY]);
  return { ox: p0.x, oy: p0.y, mx0: c.lng * KX, my0: c.lat * KY, sx: (p1.x - p0.x) / 100, sy: (p2.y - p0.y) / 100 };
}
const toScr = (A, mx, my) => [A.ox + (mx - A.mx0) * A.sx, A.oy + (my - A.my0) * A.sy];
const toM = pt => { const ll = map.unproject(pt); return [ll.lng * KX, ll.lat * KY]; };
const hash2 = (i, j, s) => { let h = (i * 374761393 + j * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

let FXP = { drops: [], rings: [], flakes: [], clouds: [], fog: [], flock: null, nextFlock: 0, flash: 0, nextFlash: 0 };
const rr = (a, b) => a + Math.random() * (b - a);
function newCloud(A, upwind) {
  const { cx, cy, R } = circleBox();
  let sx, sy;
  if (upwind) { const a = Math.atan2(WX.vy, WX.vx) + Math.PI + rr(-.8, .8); sx = cx + Math.cos(a) * R * 1.7; sy = cy + Math.sin(a) * R * 1.7; }
  else { const a = rr(0, 6.3), r = Math.sqrt(Math.random()) * R * 1.2; sx = cx + Math.cos(a) * r; sy = cy + Math.sin(a) * r; }
  const [mx, my] = toM([sx, sy]), size = rr(.8, 1.3);
  return { mx, my, parts: Array.from({ length: 6 }, () => [rr(-110, 110) * size, rr(-45, 45) * size, rr(45, 85) * size]) };
}
function resetFx() {
  const rain = WX.kind === "rain" || WX.kind === "drizzle" || WX.kind === "storm";
  FXP.drops = rain ? Array.from({ length: Math.round(150 * WX.amt) }, () => ({ u: Math.random(), v: Math.random(), s: rr(.75, 1.25), l: rr(7, 15) })) : [];
  FXP.flakes = WX.kind === "snow" ? Array.from({ length: Math.round(110 * WX.amt) }, () => ({ u: Math.random(), v: Math.random(), r: rr(.8, 2.3), ph: rr(0, 6.3) })) : [];
  FXP.fog = WX.kind === "fog" ? Array.from({ length: 6 }, (_, k) => ({ u: rr(-.4, 1), v: (k + .5) / 6 + rr(-.04, .04), w: rr(.5, .9), h: rr(.05, .09), s: rr(.6, 1.4) * (k % 2 ? 1 : -1) })) : [];
  FXP.clouds = mapReady ? Array.from({ length: WX.clouds }, () => newCloud(null, false)) : [];
  FXP.rings = []; FXP.flock = null; FXP.nextFlock = performance.now() + rr(2000, 5000); FXP.nextFlash = performance.now() + rr(3000, 7000);
}
function fxCol() { return theme === "dark"
  ? { rain: "rgba(200,216,236,.40)", ring: "rgba(200,216,236,.50)", snow: "rgba(255,255,255,.88)", snowEdge: null, cloud: "rgba(0,0,0,.22)", fog: "rgba(236,231,220,.075)",
      bird: "#F4F1EA", shadow: "rgba(0,0,0,.40)", flash: "255,255,255", blade: ["#33573B", "#4C7A50", "#6B9A62"], flowerC: "#F2C14E" }
  : { rain: "rgba(48,80,124,.36)", ring: "rgba(48,80,124,.42)", snow: "#FFFFFF", snowEdge: "rgba(0,0,0,.14)", cloud: "rgba(28,46,58,.065)", fog: "rgba(255,255,255,.42)",
      bird: "#FFFFFF", birdEdge: "rgba(40,60,50,.45)", shadow: "rgba(30,50,40,.24)", flash: "255,255,255", blade: ["#7C9443", "#98AE52", "#B5C36A"], flowerC: "#F2B83C" }; }
const FLOWERS = ["#F6E58D", "#E8553F", "#6E9BE8", "#F4A3C4", "#FFFFFF"];   // light yellow, red, blue, pink, white
function placeFx() {
  const { w, h, cx, cy, R } = circleBox(), dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(w * dpr), H = Math.round(h * dpr);
  if (fxEl.width !== W || fxEl.height !== H) { fxEl.width = W; fxEl.height = H; }
  fxEl.style.clipPath = tintEl.style.clipPath;
  wxEl.style.transform = `translate(${cx.toFixed(0)}px, ${(cy + R + 10).toFixed(0)}px) translate(-50%, 0)`;
}

/* ---- grass + flowers: a fixed grid in real metres over every green patch, so zooming out makes tufts smaller (never fewer) ---- */
const GR = { layers: [], tufts: [], ok: false, t: 0, on: (() => { try { return localStorage.getItem("bubble.grass") !== "0"; } catch (e) { return true; } })() };
const CELL = 9, TUFT_H = 9, GRASS_Z = 14.4;                           // metres
function isGreen(l) { const id = l.id, sl = l["source-layer"] || "";
  return l.type === "fill" && sl !== "water" && sl !== "building" && !/ice|glacier|sand|beach|rock/.test(id) &&
    (sl === "park" || sl === "landcover" || /park|grass|meadow|garden|scrub|cemetery|pitch|golf|wood|forest/.test(id)); }
function addGrass() { GR.layers = tint.getStyle().layers.filter(isGreen).map(l => l.id); GR.ok = true; tint.on("idle", queueGrass); }
function remakeGrass() {}
let grassT = 0; function queueGrass() { clearTimeout(grassT); grassT = setTimeout(buildGrass, 60); }
map.on("moveend", queueGrass);
function inRing(x, y, ring) { let ins = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
  const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
  if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins; } return ins; }
function buildGrass() {
  if (!GR.ok || map.getZoom() < GRASS_Z - .3) { GR.tufts = []; return; }
  const { cx, cy, R } = circleBox(), pad = R * 1.5;
  let feats; try { feats = tint.queryRenderedFeatures([[cx - pad, cy - pad], [cx + pad, cy + pad]], { layers: GR.layers }); } catch (e) { return; }
  const [ax, ay] = toM([cx - pad, cy + pad]), [bx, by] = toM([cx + pad, cy - pad]);
  const seen = new Set(), out = [];
  for (const f of feats) {
    const g = f.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
    for (const poly of polys) {
      const rings = poly.map(r => r.map(([lng, lat]) => [lng * KX, lat * KY]));
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of rings[0]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      x0 = Math.max(x0, ax); x1 = Math.min(x1, bx); y0 = Math.max(y0, ay); y1 = Math.min(y1, by);
      if (x0 > x1 || y0 > y1 || (x1 - x0) * (y1 - y0) / (CELL * CELL) > 60000) continue;
      for (let i = Math.floor(x0 / CELL); i <= x1 / CELL; i++) for (let j = Math.floor(y0 / CELL); j <= y1 / CELL; j++) {
        const key = i + "," + j; if (seen.has(key)) continue;
        const h = hash2(i, j, 1);
        const flower = hash2(Math.floor(i / 7), Math.floor(j / 7), 9) < .3 && hash2(i, j, 5) < .24;   // flowers gather in a few loose patches
        if (h > .46 && !flower) continue;
        const x = (i + .15 + hash2(i, j, 2) * .7) * CELL, y = (j + .15 + hash2(i, j, 3) * .7) * CELL;
        if (!inRing(x, y, rings[0]) || rings.slice(1).some(r => inRing(x, y, r))) continue;
        seen.add(key);
        const v = hash2(i, j, 4);
        out.push({ x, y, n: 3 + (v * 3 | 0), s: .75 + hash2(i, j, 6) * .5, v, fl: flower ? FLOWERS[hash2(i, j, 7) * FLOWERS.length | 0] : null, fn: 1 + (hash2(i, j, 8) * 2.4 | 0) });
      }
    }
  }
  GR.tufts = out;
}
function drawGrass(A, now, z, K, cx, cy, R) {
  const fade = Math.max(0, Math.min(1, (z - GRASS_Z) / .6)); if (!fade || !GR.tufts.length) return;
  const s = Math.abs(A.sx), H = TUFT_H * s, wind = Math.min(1, WX.wind / 30), t = now / 1000, lean = WX.vx >= 0 ? 1 : -1;
  const spd = 1.1 + wind * 2.4, amp = .1 + wind * .22;
  const paths = [new Path2D(), new Path2D(), new Path2D()], blooms = [];
  const lim = (R + H) * (R + H);
  const busy = map.isMoving() || map.isZooming(), step = busy ? 3 : GR.tufts.length > 1600 ? 2 : 1;
  for (let gi = 0; gi < GR.tufts.length; gi += step) { const g = GR.tufts[gi];
    const [x, y] = toScr(A, g.x, g.y); const dx = x - cx, dy = y - cy; if (dx * dx + dy * dy > lim) continue;
    const L0 = H * g.s, sway = Math.sin(spd * t - (g.x * WX.vx - g.y * WX.vy) / 38) * amp * L0 * lean;
    if (GR.on && L0 > 1.6) for (let k = 0; k < g.n; k++) {
      const o = (k - (g.n - 1) / 2) / g.n, L = L0 * (1 - Math.abs(o) * .5), bw = Math.max(.7, L0 * .13), bx = x + o * L0 * .35;
      const tx = bx + o * L * .9 + sway * (1 - Math.abs(o) * .4), ty = y - L;
      const p = paths[(k + (g.v * 3 | 0)) % 3];
      p.moveTo(bx - bw / 2, y); p.quadraticCurveTo(bx + (tx - bx) * .35 - bw * .2, y - L * .55, tx, ty); p.quadraticCurveTo(bx + (tx - bx) * .35 + bw * .6, y - L * .5, bx + bw / 2, y); p.closePath();
    }
    if (g.fl) blooms.push([x + sway * .6, y - L0 * .8, g]);
  }
  fx.globalAlpha = fade;
  paths.forEach((p, k) => { fx.fillStyle = K.blade[k]; fx.fill(p); });
  const fr = Math.max(1.1, 2.5 * s);                                    // ~2 m blossoms: dots far away, little five-petal flowers up close
  for (const [x, y, g] of blooms) for (let q = 0; q < g.fn; q++) {
    const qx = x + (q ? (hash2(q, g.x | 0, 11) - .5) * 5 * s : 0), qy = y + (q ? (hash2(q, g.y | 0, 12) - .5) * 4 * s : 0);
    fx.fillStyle = g.fl;
    if (fr < 2.2) { fx.beginPath(); fx.arc(qx, qy, fr, 0, 6.283); fx.fill(); continue; }
    fx.beginPath(); for (let k = 0; k < 5; k++) { const a = k * 1.2566 + g.v * 6; fx.moveTo(qx + Math.cos(a) * fr * .62 + fr * .5, qy + Math.sin(a) * fr * .62); fx.arc(qx + Math.cos(a) * fr * .62, qy + Math.sin(a) * fr * .62, fr * .5, 0, 6.283); }
    fx.fill(); fx.fillStyle = g.fl === "#F6E58D" ? "#FFFFFF" : K.flowerC; fx.beginPath(); fx.arc(qx, qy, fr * .3, 0, 6.283); fx.fill();
  }
  fx.globalAlpha = 1;
}

/* ---- birds: a few swallows, seen from above, flying over the real ground ---- */
function drawBird(x, y, a, f, k, col, edge) {
  const sp = 5 + 4.5 * f, sw = 3.4 - 2.4 * f;
  fx.save(); fx.translate(x, y); fx.rotate(a); fx.scale(k, k); fx.fillStyle = col;
  fx.beginPath(); fx.moveTo(4.2, 0);
  fx.quadraticCurveTo(1.6, -1.2, .4, -1.1); fx.quadraticCurveTo(-.6, -sp * .55, -sw - 1.2, -sp); fx.quadraticCurveTo(-1.4, -sp * .45, -1.8, -1);
  fx.lineTo(-5.6, -2.4); fx.lineTo(-3.6, 0); fx.lineTo(-5.6, 2.4); fx.lineTo(-1.8, 1);
  fx.quadraticCurveTo(-1.4, sp * .45, -sw - 1.2, sp); fx.quadraticCurveTo(-.6, sp * .55, .4, 1.1); fx.quadraticCurveTo(1.6, 1.2, 4.2, 0);
  fx.fill(); if (edge) { fx.strokeStyle = edge; fx.lineWidth = .6 / k; fx.stroke(); } fx.restore();
}
function spawnFlock() {
  const { cx, cy, R } = circleBox(), hd = Math.atan2(WX.vy, WX.vx) + rr(-.7, .7), side = rr(-.4, .4);
  const sx = cx - Math.cos(hd) * R * 1.15 - Math.sin(hd) * side * R, sy = cy - Math.sin(hd) * R * 1.15 + Math.cos(hd) * side * R;
  const [mx, my] = toM([sx, sy]), n = 2 + (Math.random() * 2 | 0);       // just a few
  FXP.flock = { mx, my, hd, sp: rr(26, 34), born: performance.now(), seen: false,
    birds: Array.from({ length: n }, (_, k) => ({ bx: -k * rr(9, 13), by: (k % 2 ? -1 : 1) * Math.ceil(k / 2) * rr(8, 12), ph: rr(0, 6.3), fs: rr(9, 12), glide: 0 })) };
}

let fxLast = performance.now(), fxWasOn = false;
let fxSkip = false;
function fxLoop(now) {
  requestAnimationFrame(fxLoop);
  if (TOUCH) { fxSkip = !fxSkip; if (fxSkip) return; }
  const dt = Math.min(50, now - fxLast) / 16.67, sec = dt / 60; fxLast = now;
  const z = mapReady ? map.getZoom() : 0;
  const on = !RM && !document.hidden && tintReady && z >= GLOBE_Z + 3 && !current();
  if (!on) { if (fxWasOn) fx.clearRect(0, 0, fxEl.width, fxEl.height); fxWasOn = false; return; }
  fxWasOn = true;
  const { cx, cy, R } = circleBox(), dpr = fxEl.width / Math.max(1, fxEl.clientWidth || 1), D = 2 * R, x0 = cx - R, y0 = cy - R, K = fxCol(), A = viewAffine();
  fx.setTransform(dpr, 0, 0, dpr, 0, 0); fx.clearRect(0, 0, fxEl.width, fxEl.height);
  const wind = Math.min(1, WX.wind / 30), s = Math.abs(A.sx);
  drawGrass(A, now, z, K, cx, cy, R);
  // cloud shadows on the ground: real size (~200 m), drifting with the wind
  if (FXP.clouds.length) {
    fx.fillStyle = WX.kind === "rain" || WX.kind === "storm" ? K.cloud.replace(/[\d.]+\)$/, m => (parseFloat(m) * 1.35).toFixed(3) + ")") : K.cloud;
    const v = (2 + wind * 9) * sec;
    FXP.clouds = FXP.clouds.map(c => {
      c.mx += WX.vx * v; c.my -= WX.vy * v;
      const [X, Y] = toScr(A, c.mx, c.my), far = Math.hypot(X - cx, Y - cy) - 160 * s;
      if (far > R * 6 || (far > R * 1.9 && ((X - cx) * WX.vx + (Y - cy) * WX.vy) > 0)) return newCloud(A, true);
      fx.beginPath(); for (const [dx, dy, r] of c.parts) { const px = X + dx * s, py = Y - dy * s; fx.moveTo(px + r * s, py); fx.arc(px, py, r * s, 0, 6.283); } fx.fill();
      return c;
    });
  }
  if (FXP.fog.length) {
    fx.fillStyle = K.fog;
    for (const b of FXP.fog) { b.u += b.s * .00035 * dt; if (b.u > 1.1) b.u = -b.w; if (b.u < -b.w) b.u = 1.1;
      fx.beginPath(); const X = x0 + b.u * D, Y = y0 + b.v * D, bw = b.w * D, bh = b.h * D;
      if (fx.roundRect) fx.roundRect(X, Y - bh / 2, bw, bh, bh / 2); else fx.rect(X, Y - bh / 2, bw, bh); fx.fill(); }
  }
  // rain: slanted by the real wind, little rings where it lands
  if (FXP.drops.length) {
    const sl = WX.vx * (.12 + wind * .55);
    fx.strokeStyle = K.rain; fx.lineWidth = 1; fx.lineCap = "round"; fx.beginPath();
    for (const d of FXP.drops) {
      const sp = d.s * .021 * dt * (WX.kind === "drizzle" ? .6 : 1); d.v += sp; d.u += sp * sl;
      if (d.v > 1.05) { d.v -= 1.1; d.u = Math.random(); } d.u = (d.u + 1) % 1;
      const X = x0 + d.u * D, Y = y0 + d.v * D; fx.moveTo(X, Y); fx.lineTo(X - sl * d.l, Y - d.l);
    }
    fx.stroke();
    if (Math.random() < WX.amt * .55 * dt) { const a = rr(0, 6.3), r = Math.sqrt(Math.random()) * R * .95; FXP.rings.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, t: 0 }); }
  }
  if (FXP.rings.length) {
    fx.strokeStyle = K.ring; fx.lineWidth = .9;
    FXP.rings = FXP.rings.filter(g => (g.t += dt / 50) < 1);
    for (const g of FXP.rings) { fx.globalAlpha = 1 - g.t; fx.beginPath(); fx.ellipse(g.x, g.y, 1.5 + g.t * 8, (1.5 + g.t * 8) * .6, 0, 0, Math.PI * 2); fx.stroke(); }
    fx.globalAlpha = 1;
  }
  // birds: positioned in metres, so they glide with the map when you pan
  const birdsOk = WX.kind === "clear" || WX.kind === "cloudy" || WX.kind === "fog" || WX.kind === "drizzle";
  if (!FXP.flock && birdsOk && now > FXP.nextFlock) spawnFlock();
  if (FXP.flock) {
    const f = FXP.flock, ca = Math.cos(f.hd), sa = Math.sin(f.hd);
    f.mx += ca * f.sp * sec; f.my -= sa * f.sp * sec;
    const [hx, hy] = toScr(A, f.mx, f.my), k = Math.max(.6, Math.min(1.5, Math.pow(2, z - 16) * 1.1));
    for (const b of f.birds) { if (b.glide > 0) b.glide -= sec; else { b.ph += b.fs * sec; if (Math.random() < .004 * dt) b.glide = rr(.6, 1.6); } }
    for (const pass of [0, 1]) for (const b of f.birds) {
      const bx = hx + (ca * b.bx - sa * b.by) * k, by = hy + (sa * b.bx + ca * b.by) * k, flap = b.glide > 0 ? .6 : .5 + .5 * Math.sin(b.ph);
      if (pass === 0) drawBird(bx + 9 * k, by + 12 * k, f.hd, flap, k, K.shadow); else drawBird(bx, by, f.hd, flap, k, K.bird, K.birdEdge);
    }
    const dist = Math.hypot(hx - cx, hy - cy);
    if (dist < R) f.seen = true;
    if ((f.seen && dist > R * 1.4) || now - f.born > 60000) { FXP.flock = null; FXP.nextFlock = now + rr(8000, 16000); }
  }
  if (FXP.flakes.length) {
    fx.fillStyle = K.snow; if (K.snowEdge) { fx.strokeStyle = K.snowEdge; fx.lineWidth = .7; }
    for (const f of FXP.flakes) {
      f.v += (.0011 + f.r * .0005) * dt; f.u += (Math.sin(now / 1100 + f.ph) * .0007 + WX.vx * wind * .0012) * dt;
      if (f.v > 1.03) { f.v = -.03; f.u = Math.random(); } f.u = (f.u + 1) % 1;
      fx.beginPath(); fx.arc(x0 + f.u * D, y0 + f.v * D, f.r, 0, Math.PI * 2); fx.fill(); if (K.snowEdge) fx.stroke();
    }
  }
  if (WX.kind === "storm") {
    if (now > FXP.nextFlash) { FXP.flash = .22; FXP.nextFlash = now + (Math.random() < .3 ? 160 : rr(5000, 12000)); }
    if (FXP.flash > .005) { fx.fillStyle = `rgba(${K.flash},${FXP.flash.toFixed(3)})`; fx.fillRect(x0, y0, D, D); FXP.flash *= Math.pow(.86, dt); }
  }
}
map.once("load", () => { if (!FXP.clouds.length && WX.clouds) FXP.clouds = Array.from({ length: WX.clouds }, () => newCloud(null, false)); });
requestAnimationFrame(fxLoop);
fetchWx(); setInterval(fetchWx, 15 * 60 * 1000);

/* ---------------- globe: open on the whole world, tap to dive in, pinch out to come back ---------------- */
const GLOBE_Z = 5.5;
// demo bubbles elsewhere so the world isn't empty (sample data)
const WORLD = [["seoul", 126.98, 37.57, 31], ["tokyo", 139.69, 35.69, 40], ["taipei", 121.56, 25.03, 18], ["shanghai", 121.47, 31.23, 22], ["bangkok", 100.5, 13.75, 14],
  ["singapore", 103.82, 1.35, 12], ["sydney", 151.21, -33.87, 19], ["berlin", 13.4, 52.52, 33], ["paris", 2.35, 48.86, 36], ["london", -.13, 51.51, 38],
  ["reykjavik", -21.94, 64.15, 6], ["new york", -74, 40.71, 40], ["vancouver", -123.12, 49.28, 15], ["mexico city", -99.13, 19.43, 17], ["são paulo", -46.63, -23.55, 21],
  ["lagos", 3.38, 6.52, 9], ["nairobi", 36.82, -1.29, 8], ["cairo", 31.24, 30.04, 11], ["mumbai", 72.88, 19.08, 20], ["istanbul", 28.98, 41.01, 16]];
const LINKS = [["london", "new york"], ["paris", "lagos"], ["tokyo", "vancouver"], ["berlin", "istanbul"], ["mumbai", "nairobi"], ["são paulo", "mexico city"],
  ["seoul", "tokyo"], ["bangkok", "singapore"], ["sydney", "singapore"], ["cairo", "istanbul"], ["reykjavik", "london"], ["new york", "mexico city"]];
const fmtN = n => n.toLocaleString("en-US");
const worldTotal = () => WORLD.reduce((a, c) => a + c[3] * 37, 0) + places().reduce((a, p) => a + matsOf(p).length, 0);
function gcLine(a, b, n = 72) { // great-circle points between [lng,lat] pairs
  const r = Math.PI / 180, toV = ([lo, la]) => [Math.cos(la * r) * Math.cos(lo * r), Math.cos(la * r) * Math.sin(lo * r), Math.sin(la * r)];
  const A = toV(a), B = toV(b), d = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2]))); if (d < 1e-6) return [a, b];
  const out = []; let prev = null;
  for (let i = 0; i <= n; i++) { const t = i / n, s1 = Math.sin((1 - t) * d) / Math.sin(d), s2 = Math.sin(t * d) / Math.sin(d);
    const x = s1 * A[0] + s2 * B[0], y = s1 * A[1] + s2 * B[1], z = s1 * A[2] + s2 * B[2];
    let lo = Math.atan2(y, x) / r; const la = Math.atan2(z, Math.hypot(x, y)) / r;
    if (prev != null) { while (lo - prev > 180) lo -= 360; while (lo - prev < -180) lo += 360; } prev = lo; out.push([lo, la]); }
  return out;
}
function arcGeo() { const me = [S.me.lng, S.me.lat], by = Object.fromEntries(WORLD.map(c => [c[0], [c[1], c[2]]]));
  return { type: "FeatureCollection", features: [
    ...WORLD.map(c => ({ type: "Feature", properties: { mine: true }, geometry: { type: "LineString", coordinates: gcLine(me, [c[1], c[2]]) } })),
    ...LINKS.map(([a, b]) => ({ type: "Feature", properties: { mine: false }, geometry: { type: "LineString", coordinates: gcLine(by[a], by[b]) } })) ] }; }
function worldGeo() { return { type: "FeatureCollection", features: WORLD.map(c => ({ type: "Feature", properties: { n: c[3] }, geometry: { type: "Point", coordinates: [c[1], c[2]] } })) }; }
const cityMarkers = WORLD.filter(c => dist(S.me, { lat: c[2], lng: c[1] }) > 400000).map(c => { const el = document.createElement("div"); el.className = "city-lab mono"; el.textContent = `${c[0]} · ${c[3]}`;
  return new maplibregl.Marker({ element: el, anchor: "left", offset: [7, 0], opacityWhenCovered: "0" }).setLngLat([c[1], c[2]]).addTo(map); });
let globeZ = 1.3;
function fitGlobe() { // zoom at which the globe is exactly the colour circle's size; also the furthest you can pinch out
  if (!mapReady) return;
  const c = map.getCenter(), dLat = c.lat > 60 ? -1 : 1, p0 = map.project(c), p1 = map.project([c.lng, c.lat + dLat]);
  const rNow = Math.hypot(p1.x - p0.x, p1.y - p0.y) / (Math.PI / 180) / Math.abs(dLat);
  const want = circleBox().R; if (!(rNow > 0)) return;
  const z = map.getZoom() + Math.log2(want / rNow);
  const wasAtMin = map.getZoom() <= globeZ + .05;
  globeZ = z; map.setMinZoom(Math.max(0, z));
  if (wasAtMin && map.getZoom() < GLOBE_Z) map.jumpTo({ zoom: z });
}
let spinning = false, spinIdle = null, lastSpin = 0;
function spin(now) {
  if (!spinning) return;
  const dt = lastSpin ? Math.min(.05, (now - lastSpin) / 1000) : 0; lastSpin = now;
  if (!document.hidden && map.getZoom() < GLOBE_Z && !current()) { const c = map.getCenter(); map.jumpTo({ center: [c.lng + 4 * dt, c.lat] }); }
  requestAnimationFrame(spin);
}
function startSpin() { if (spinning) return; spinning = true; lastSpin = 0; requestAnimationFrame(spin); }
function stopSpin(resume) { spinning = false; clearTimeout(spinIdle); if (resume) spinIdle = setTimeout(() => { if (map.getZoom() < GLOBE_Z && !current()) startSpin(); }, 9000); }
["mousedown", "touchstart", "wheel", "dragstart"].forEach(t => map.on(t, () => stopSpin(true)));
function setGlobeMode() {
  const g = map.getZoom() < GLOBE_Z; appEl.classList.toggle("globe", g);
  $("#globeCount").textContent = `${fmtN(worldTotal())} bubbles · ${WORLD.length + 1} cities · you're in daejeon`;
}
map.on("zoom", setGlobeMode);
function diveIn() {
  stopSpin(false);
  map.flyTo({ center: [S.me.lng, S.me.lat], zoom: 15.2, duration: 4200, curve: 1.5, essential: true, easing: t => 1 - Math.pow(1 - t, 3) });
  vib(10);
}
$("#globeDive").onclick = e => { e.stopPropagation(); diveIn(); };
map.once("idle", () => {
  avEl.addEventListener("click", e => { if (map.getZoom() < GLOBE_Z) { e.stopPropagation(); diveIn(); } });
  fitGlobe(); setGlobeMode();
  // intro: the world turns until it faces you, then keeps drifting slowly
  // the app opens on the street map; pinch out to reach the globe
});
/* ---- light / dark ---- */
const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>';
const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';
function themeIcon() { $("#themeBtn").innerHTML = theme === "dark" ? SUN : MOON; $("#themeBtn").setAttribute("aria-label", theme === "dark" ? "switch to light" : "switch to dark"); }
try { matchMedia("(prefers-color-scheme: light)").addEventListener("change", e => { let saved = null; try { saved = localStorage.getItem("bubble.theme"); } catch (er) {} if (!saved) applyTheme(e.matches ? "light" : "dark", false); }); } catch (e) {}
function applyTheme(t, persist = true) {
  theme = t; C = PAL[t]; document.documentElement.dataset.theme = t;
  if (persist) try { localStorage.setItem("bubble.theme", t); } catch (e) {}
  const mc = document.querySelector('meta[name="theme-color"]'); if (mc) mc.content = t === "dark" ? "#0A0A0B" : "#F1EEE7";
  if (mapReady) { restyle(); syncTint(); for (const m of [map, tint]) try { m.setPaintProperty("reach-fill", "fill-color", C.reach); m.setPaintProperty("reach-line", "line-color", C.reach); } catch (e) {} }
  themeIcon();
}
$("#themeBtn").onclick = e => {
  const next = theme === "dark" ? "light" : "dark";
  const b = $("#themeBtn"); b.classList.add("spin"); setTimeout(() => b.classList.remove("spin"), 600); vib(8);
  const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const vt = document.startViewTransition(() => applyTheme(next));
    vt.ready.then(() => { const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${R}px at ${x}px ${y}px)`] }, { duration: 650, easing: "cubic-bezier(.2,.8,.2,1)", pseudoElement: "::view-transition-new(root)" }); }).catch(() => {});
  } else applyTheme(next);
};
themeIcon();
const reach = { setLatLng: ll => { for (const m of [map, tint]) { const s = m.getSource && m.getSource("reach"); if (s) s.setData(circleGeo(ll, REACH)); } } };

const avEl = document.createElement("div"); avEl.className = "me"; avEl.style.zIndex = "10";
avEl.innerHTML = '<span class="me-lab mono">you · daejeon<br><b>tap to dive in</b></span>';
const meMarker = new maplibregl.Marker({ element: avEl, draggable: true, anchor: "center" }).setLngLat([S.me.lng, S.me.lat]).addTo(map);
meMarker.on("drag", () => { const l = meMarker.getLngLat(); setMe({ lat: l.lat, lng: l.lng }, false); });
meMarker.on("dragend", () => { const l = meMarker.getLngLat(); setMe({ lat: l.lat, lng: l.lng }, true); });

let selPid = null;
const markers = {};
function pinHTML(p, near, sel) {
  const ms = matsOf(p), m = ms.find(x => x.type === "photo") || ms[0];
  const pw = Math.round(Math.max(16, Math.min(46, 12 + Math.sqrt(ms.length) * 7.5)));   // 1 thing ≈ 20 px … 16 things ≈ 42 px
  const st = near && m ? stampHTML(m, { size: "xs" }) : blankStamp("");
  return `<div class="pin ${sel ? "sel" : ""}" style="--pw:${pw}px">${st}<span class="lab">${esc(p.name)}</span></div>`;
}
function refreshPins(pop) {
  places().forEach((p, i) => {
    const near = isNear(p), sel = p.id === selPid;
    let m = markers[p.id];
    if (!m) { const el = document.createElement("div"); el.className = "pin-host"; el.addEventListener("click", e => { e.stopPropagation(); onPinTap(p); });
      m = markers[p.id] = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([p.lng, p.lat]).addTo(map); }
    const key = near + "|" + sel + "|" + matsOf(p).length;
    if (m._key !== key) { m.getElement().innerHTML = pinHTML(p, near, sel); m._key = key; m.getElement().style.zIndex = sel ? 5 : near ? 2 : 1;
      if (pop) { const pe = m.getElement().firstChild; pe.classList.add("pop"); pe.style.animationDelay = (i * 40) + "ms"; } }
  });
}
function nearestPlace() { return places().map(p => [p, dist(S.me, p)]).sort((a, b) => a[1] - b[1])[0][0]; }
function onPinTap(p) {
  if (selPid === p.id) { openPlace(p); return; }
  select(p.id, true);
}
function select(pid, fly) {
  const changed = selPid !== pid; selPid = pid; refreshPins(); updateDock(changed);
  const p = placeById(pid);
  if (fly) map.easeTo({ center: [p.lng, p.lat], duration: 600, offset: [0, -40] });
  vib(8);
}
function updateDock(animate) {
  const th = $("#dockThumb");
  if (!selPid || !placeById(selPid)) {
    selPid = null;
    const n = places().filter(p => dist(S.me, p) <= 1000).length;
    th.style.backgroundImage = ""; th.classList.remove("sealed"); th.classList.add("empty"); th.textContent = n;
    $("#dockTitle").textContent = "pick a bubble";
    $("#dockSub").textContent = n ? `${n} within 1 km · tap a pin or ⌃ to choose` : "tap a pin or ⌃ to choose";
    $("#dockPill").classList.add("empty");
    if (animate) { const t = $("#dockMain .pill-txt"); t.classList.remove("swap"); void t.offsetWidth; t.classList.add("swap"); }
    return;
  }
  th.classList.remove("empty"); th.textContent = ""; $("#dockPill").classList.remove("empty");
  const p = placeById(selPid), ms = matsOf(p), near = isNear(p), d = dist(S.me, p);
  const img = firstImage(p);
  th.style.backgroundImage = img ? `url('${img}')` : ""; th.classList.toggle("sealed", !near);
  $("#dockTitle").textContent = p.name;
  $("#dockSub").textContent = near ? `${ms.length} thing${ms.length === 1 ? "" : "s"} · open` : `${ms.length} sealed · ${fmtD(d)}`;
  if (animate) { const t = $("#dockMain .pill-txt"); t.classList.remove("swap"); void t.offsetWidth; t.classList.add("swap"); }
}
function refresh() {
  refreshPins(); updateDock(false);
  const ps = places(); const near = ps.filter(isNear).length;
  $("#pinCount").textContent = `${ps.length} pins · ${near} open`;
  $("#coordLabel").textContent = `${S.me.lat.toFixed(4)}°n ${S.me.lng.toFixed(4)}°e`;
  $("#modeLabel").textContent = S.mode === "gps" ? `gps ● ± ${Math.round(gpsAcc || 0)} m` : "hold map to teleport";
  meMarker.setDraggable(S.mode === "test" && S.walk);
}
const onMove = () => refreshPins();
map.on("moveend", onMove);

/* dock */
$("#dockMain").onclick = () => { if (!selPid) { toggleList(); return; } openPlace(placeById(selPid)); };
$("#dockChev").onclick = e => { e.stopPropagation(); toggleList(); };
/* the bottom sheet: search (typing only for now), sort with direction, filters */
/* the bottom sheet: search (typing only for now), sort with direction, free range filters */
const SORTS = [["dist", "distance"], ["files", "files"], ["upd", "last updated"]];
const LS = { sort: "dist", dir: 1, filt: false, f: [0, Infinity], d: [0, Infinity], view: "list" };
const lastUpd = p => Math.max(0, ...matsOf(p).map(m => +dateOf(m) || 0));
const RG = { fMax: 10, dMax: 3000 };
function dualHTML(id, label) {
  return `<div class="ls-fl"><div class="ls-fl-h"><span class="mono">${label}</span><span class="mono ls-val" id="${id}Val"></span></div>
    <div class="dual" id="${id}"><i class="dual-track"></i><i class="dual-fill"></i><input type="range" class="lo" aria-label="${label} from"><input type="range" class="hi" aria-label="${label} to"></div></div>`;
}
function setupDual(id, max, step, key, fmt) {
  const box = $("#" + id), lo = box.querySelector(".lo"), hi = box.querySelector(".hi");
  for (const r of [lo, hi]) { r.min = 0; r.max = max; r.step = step; }
  const sync = () => {
    let a = +lo.value, b = +hi.value; if (a > b) { if (document.activeElement === lo) lo.value = a = b; else hi.value = b = a; }
    LS[key] = [a, b >= max ? Infinity : b];
    box.style.setProperty("--a", (a / max * 100) + "%"); box.style.setProperty("--b", (b / max * 100) + "%");
    $("#" + id + "Val").textContent = a === 0 && b >= max ? "any" : b >= max ? `${fmt(a)} or more` : a === 0 ? `up to ${fmt(b)}` : `${fmt(a)} – ${fmt(b)}`;
  };
  const put = () => { lo.value = LS[key][0]; hi.value = Math.min(max, LS[key][1]); sync(); };
  lo.oninput = hi.oninput = () => { sync(); renderResults(); };
  lo.onchange = hi.onchange = () => vib(4);
  return put;
}
let putF, putD;
function buildSheet() {
  const L = $("#dockList");
  RG.fMax = Math.max(10, ...places().map(p => matsOf(p).length));
  L.innerHTML = `<label class="search ls-search"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.6" cy="8.6" r="5.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12.8 12.8 17 17" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><input type="search" id="lsQ" placeholder="search places, notes, people" autocomplete="off" enterkeyhint="search"></label>
    <div class="ls-row"><div class="ls-sorts" id="lsSorts"></div><button class="ls-chip ls-filt" id="lsFilt"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M6 10h8M8.5 15h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>filter</button></div>
    <div class="ls-filters" id="lsFilters">${dualHTML("lsF", "files")}${dualHTML("lsD", "distance from you")}</div>
    <div class="ls-head mono"><span id="lsCount"></span><button class="mono" id="lsReset">reset</button><span class="ls-views" id="lsViews"><button data-v="list" aria-label="list"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button><button data-v="grid" aria-label="grid"><svg viewBox="0 0 20 20" aria-hidden="true"><g fill="currentColor"><circle cx="5" cy="5" r="2.4"/><circle cx="10" cy="5" r="2.4"/><circle cx="15" cy="5" r="2.4"/><circle cx="5" cy="10" r="2.4"/><circle cx="10" cy="10" r="2.4"/><circle cx="15" cy="10" r="2.4"/><circle cx="5" cy="15" r="2.4"/><circle cx="10" cy="15" r="2.4"/><circle cx="15" cy="15" r="2.4"/></g></svg></button></span></div>
    <div class="ls-res" id="lsRes"></div>`;
  for (const ev of ["pointerdown", "mousedown", "touchstart", "click", "keydown"]) L.addEventListener(ev, e => e.stopPropagation());
  putF = setupDual("lsF", RG.fMax, 1, "f", v => `${v} file${v === 1 ? "" : "s"}`);
  putD = setupDual("lsD", RG.dMax, 50, "d", v => v >= 1000 ? (v / 1000).toFixed(1).replace(/\.0$/, "") + " km" : v + " m");
  $("#lsFilt").onclick = () => { LS.filt = !LS.filt; vib(6); renderSheet(); };
  $$("#lsViews button").forEach(b => b.onclick = () => { if (LS.view === b.dataset.v) return; LS.view = b.dataset.v; vib(6); renderResults(); });
  // a small round scroll indicator instead of the system bar
  const dot = document.createElement("i"); dot.className = "ls-dot"; $("#dockPill").appendChild(dot);
  const moveDot = () => { const h = L.scrollHeight - L.clientHeight, r = L.getBoundingClientRect(), pr = $("#dockPill").getBoundingClientRect();
    dot.classList.toggle("on", h > 4 && $("#dockPill").classList.contains("open"));
    dot.style.transform = `translateY(${(r.top - pr.top + 10 + (h > 0 ? L.scrollTop / h : 0) * (L.clientHeight - 28)).toFixed(1)}px)`; };
  L.addEventListener("scroll", moveDot, { passive: true }); RG.moveDot = moveDot;
  $("#lsReset").onclick = () => { Object.assign(LS, { sort: "dist", dir: 1, f: [0, Infinity], d: [0, Infinity] }); vib(6); putF(); putD(); renderSheet(); };
}
function renderSheet() {
  $("#lsSorts").innerHTML = SORTS.map(([k, t]) => `<button class="ls-chip${LS.sort === k ? " on" : ""}" data-k="${k}">${t}${LS.sort === k ? `<i class="ls-ar">${LS.dir < 0 ? "↓" : "↑"}</i>` : ""}</button>`).join("");
  $$("#lsSorts button").forEach(b => b.onclick = () => { if (LS.sort === b.dataset.k) LS.dir = -LS.dir; else { LS.sort = b.dataset.k; LS.dir = b.dataset.k === "dist" ? 1 : -1; } vib(6); renderSheet(); });
  $("#lsFilters").classList.toggle("open", LS.filt);
  putF(); putD(); renderResults();
}
function renderResults() {
  const filtered = LS.f[0] > 0 || LS.f[1] < Infinity || LS.d[0] > 0 || LS.d[1] < Infinity;
  $("#lsFilt").classList.toggle("on", LS.filt || filtered);
  let rows = places().map(p => { const d = dist(S.me, p), n = matsOf(p).length; return { p, d, n, u: lastUpd(p), r: n / (1 + d / 400) + (d <= REACH ? 5 : 0) }; })
    .filter(x => x.n >= LS.f[0] && x.n <= LS.f[1] && x.d >= LS.d[0] && x.d <= LS.d[1]);
  const key = { upd: "u", dist: "d", files: "n" }[LS.sort];
  rows.sort((a, b) => (a[key] - b[key]) * LS.dir || a.d - b.d);
  $("#lsCount").textContent = `${rows.length} ${rows.length === 1 ? "pin" : "pins"} · ${SORTS.find(x => x[0] === LS.sort)[1]} ${LS.sort === "dist" ? (LS.dir > 0 ? "↑ nearest first" : "↓ farthest first") : LS.sort === "upd" ? (LS.dir < 0 ? "↓ newest first" : "↑ oldest first") : (LS.dir < 0 ? "↓ most first" : "↑ least first")}`;
  $("#lsReset").hidden = LS.sort === "dist" && LS.dir === 1 && !filtered;
  $$("#lsViews button").forEach(b => b.classList.toggle("on", b.dataset.v === LS.view));
  const R = $("#lsRes"); R.className = "ls-res " + LS.view; R.innerHTML = rows.length ? "" : `<p class="mono soft ls-empty">nothing matches · try a wider range</p>`;
  rows.forEach(({ p, d, n, u }, i) => {
    const ms = matsOf(p), m = ms.find(x => x.type === "photo") || ms[0], near = d <= REACH;
    const b = document.createElement("button"); if (p.id === selPid) b.className = "cur";
    const when = u ? (() => { const t = new Date(u); return `${MONTHS_L[t.getMonth()].slice(0, 3)} ${t.getDate()}`; })() : "—";
    b.innerHTML = LS.view === "grid"
      ? `${m ? stampHTML(m, { size: "md", sealed: !near }) : blankStamp("+")}<span class="g-n">${esc(p.name)}</span><span class="mono soft g-m">${near ? "open ●" : fmtD(d)} · ${n}</span>`
      : `${m ? stampHTML(m, { size: "xs", sealed: !near }) : blankStamp("+")}<span class="n">${esc(p.name)}<span class="mono soft ls-meta">${n} ${n === 1 ? "file" : "files"} · ${when}</span></span><span class="mono soft">${near ? "open ●" : fmtD(d)}</span>`;
    b.onclick = () => { toggleList(false); select(p.id, true); };
    R.appendChild(b);
  });
  if (RG.moveDot) requestAnimationFrame(RG.moveDot);
}
function toggleList(force) {
  const pill = $("#dockPill"), open = force ?? !pill.classList.contains("open");
  if (open) { if (!$("#lsRes")) buildSheet(); renderSheet(); }
  pill.classList.toggle("open", open);
  if (RG.moveDot) setTimeout(RG.moveDot, 460);
  try { updLocate(); } catch (e) {}
  setTimeout(() => { try { updLocate(); } catch (e) {} }, 500);   // again once the sheet has finished moving
}

function setMe(ll, persist = true, pan = false) {
  S.me = { lat: ll.lat, lng: ll.lng };
  meMarker.setLngLat([ll.lng, ll.lat]); reach.setLatLng(ll); syncTint();
  if (pan) map.panTo([ll.lng, ll.lat]);
  refresh();
  if (persist) save();
  if (current() && current().id === "ar") arOnMove();
  if (NAV) updNav();
}

/* ---- teleport: long-press anywhere on the map (test mode) ---- */
let lp = null; const pointers = new Set();
mapEl.addEventListener("pointerdown", e => {
  pointers.add(e.pointerId);
  if (S.mode !== "test" || pointers.size > 1 || e.target.closest(".maplibregl-marker") || map.getZoom() < 12) { cancelLP(); return; }
  const ev = { clientX: e.clientX, clientY: e.clientY };
  lp = { x: e.clientX, y: e.clientY, t: setTimeout(() => { const r = mapEl.getBoundingClientRect(); const ll = map.unproject([ev.clientX - r.left, ev.clientY - r.top]); teleportTo({ lat: ll.lat, lng: ll.lng }, ev.clientX, ev.clientY); lp = null; }, 550) };
});
mapEl.addEventListener("pointermove", e => { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) cancelLP(); });
["pointerup", "pointercancel", "pointerleave"].forEach(t => mapEl.addEventListener(t, e => { pointers.delete(e.pointerId); cancelLP(); }));
function cancelLP() { if (lp) { clearTimeout(lp.t); lp = null; } }
mapEl.addEventListener("contextmenu", e => e.preventDefault());
map.on("click", e => {
  toggleList(false);
  if (map.getZoom() < GLOBE_Z && !current()) { diveIn(); return; }
  if (!current() && selPid) { selPid = null; refreshPins(); updateDock(true); }
  if (current() && current().id === "teleport" && S.mode === "test") teleportTo({ lat: e.lngLat.lat, lng: e.lngLat.lng }, e.originalEvent.clientX, e.originalEvent.clientY);
});

function teleportTo(ll, cx, cy) {
  if (S.mode !== "test") return;
  if (cx != null) { const r = appEl.getBoundingClientRect(); const rp = $("#ripple"); rp.style.left = (cx - r.left) + "px"; rp.style.top = (cy - r.top) + "px"; rp.classList.remove("go"); void rp.offsetWidth; rp.classList.add("go"); }
  vib(12);
  setMe(ll, true);
  const n = places().filter(isNear);
  if (n.length) { select(n[0].id, false); toast(`moved · ${n[0].name} is open ●`); } else toast("moved · test mode");
  if (current() && current().id === "teleport") views.teleport();
}

let walking = null;
function walkTo(p, done) {
  if (walking) cancelAnimationFrame(walking);
  const from = { ...S.me }, target = moveToward(p, from, 12);
  const d = dist(from, target), dur = Math.min(4200, Math.max(1200, d * 6)); const t0 = performance.now();
  avEl.classList.add("walking");
  const step = now => {
    const k = Math.min(1, (now - t0) / dur), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    setMe({ lat: from.lat + (target.lat - from.lat) * e, lng: from.lng + (target.lng - from.lng) * e }, k === 1);
    map.jumpTo({ center: [S.me.lng, S.me.lat] });
    if (k < 1) walking = requestAnimationFrame(step); else { walking = null; avEl.classList.remove("walking"); done && done(); }
  };
  walking = requestAnimationFrame(step);
}

/* ---------------- gps ---------------- */
let watchId = null, gpsAcc = 0;
function startGPS() {
  if (!navigator.geolocation) { toast("no gps on this device"); return; }
  S.mode = "gps"; save(); refresh();
  watchId = navigator.geolocation.watchPosition(pos => {
    gpsAcc = pos.coords.accuracy; setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude }, true, true);
  }, err => { toast(err.code === 1 ? "location permission denied" : "gps unavailable"); stopGPS(); },
  { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
}
function stopGPS() { if (watchId != null) navigator.geolocation.clearWatch(watchId); watchId = null; S.mode = "test"; save(); refresh(); }

/* ---------------- router ---------------- */
const SCREENS = ["teleport", "pick", "place", "viewer", "ar", "post1", "post2", "post3", "posted", "me"];
const OVERLAYS = ["viewer", "teleport", "pick"];
let stack = [], shownBase = null;
const current = () => stack[stack.length - 1];
const views = {};
function go(id, params = {}, replace = false) { if (replace) stack.pop(); stack.push({ id, params }); render(1); }
function back() { stack.pop(); render(-1); }
function home() { stack = []; render(-1); }
function render(dir = 0) {
  const top = current();
  const base = [...stack].reverse().find(s => !OVERLAYS.includes(s.id));
  for (const s of SCREENS) $("#" + s).hidden = !((top && top.id === s) || (base && base.id === s));
  if (!top || top.id !== "ar") stopAR();
  if (top && top.id !== "viewer") stopPlaying();
  // base screen: only re-render when it changed (so overlays don't replay its entrance)
  if (base && (shownBase !== base || base.id === "me" && dir < 0)) {
    const changed = shownBase !== base; shownBase = base;
    views[base.id](base.params);
    const el = $("#" + base.id);
    if (changed) { el.scrollTo && el.scrollTo(0, 0); el.classList.remove("enter", "enter-back"); void el.offsetWidth; el.classList.add(dir < 0 ? "enter-back" : "enter"); }
  }
  if (!base) { shownBase = null; refresh(); }
  $("#mapUI").hidden = !!(top && top.id === "pick");
  document.documentElement.classList.toggle("ar-on", !!(top && top.id === "ar"));
  if (top && top.id === "pick" && dir < 0) updatePick();
  if (top && OVERLAYS.includes(top.id) && dir > 0) views[top.id](top.params);
}
for (const s of SCREENS) $("#" + s).addEventListener("animationend", e => { if (e.target.id === s) e.target.classList.remove("enter", "enter-back"); });
document.addEventListener("click", e => {
  const b = e.target.closest("[data-back],[data-close],[data-go]"); if (!b) return;
  if (b.hasAttribute("data-back") || b.hasAttribute("data-close")) back();
  else { const g = b.dataset.go; if (g === "post") startPost(null); else go(g, {}); }
});

function openPlace(p) { toggleList(false); go("place", { pid: p.id }); }

/* ---------------- views ---------------- */
views.teleport = () => {
  const ul = $("#placeList"); ul.innerHTML = "";
  const ps = places().map(p => [p, dist(S.me, p)]).sort((a, b) => a[1] - b[1]).slice(0, 5);
  for (const [p, d] of ps) {
    const li = document.createElement("li"); if (d <= REACH) li.className = "sel";
    li.innerHTML = `<button>${blankStamp(pad(placeIndex(p)))}<span class="n" style="flex:1">${esc(p.name)}</span><span class="mono soft">${d <= REACH ? "you are here ●" : fmtD(d)}</span></button>`;
    li.firstChild.onclick = () => { const ll = moveToward(p, S.me, 10); map.flyTo({ center: [p.lng, p.lat], zoom: 17, duration: 800, offset: [0, -Math.round(mapEl.clientHeight * .25)] }); teleportTo(ll); };
    ul.appendChild(li);
  }
  $("#walkToggle").classList.toggle("on", !!S.walk);
  $("#gpsToggle").classList.toggle("on", S.mode === "gps");
  $("#tpMode").textContent = S.mode === "gps" ? "real gps ● following your phone" : "test mode ● location simulated";
};
$("#walkToggle").onclick = () => { S.walk = !S.walk; save(); refresh(); views.teleport(); };
$("#gpsToggle").onclick = () => { if (S.mode === "gps") stopGPS(); else startGPS(); views.teleport(); };

/* cascade of stamps (hero) */
function buildCascade(el, list, sealed) {
  el.innerHTML = "";
  const items = list.slice(0, 7), n = items.length; if (!n) return;
  const W = el.clientWidth || appEl.clientWidth;
  // bubbles rise along a loose diagonal from bottom-left to top-right; sizes vary, bigger ones nearer the front
  const SZ = [120, 78, 104, 64, 92, 56, 84];
  items.forEach((m, k) => {
    const w = SZ[k % SZ.length] * (n <= 3 ? 1.15 : 1), t = n > 1 ? k / (n - 1) : .5;
    const jit = ((hashNum(m.id) % 7) - 3) * 6;
    const x = 10 + t * (W - w - 30) + jit, y = 170 - t * 150 - w * .35 + ((k % 2) ? 18 : -6);
    const d = 120 + k * 85, bob = 3.6 + (k % 3) * .9;
    el.insertAdjacentHTML("beforeend", stampHTML(m, { size: "md", sealed, style:
      `width:${w}px;left:${x}px;top:${Math.max(4, y)}px;z-index:${10 - k};animation:drop .9s var(--spring) ${d}ms both, sway ${bob}s ease-in-out ${d + 900}ms infinite alternate` }));
  });
}
function popRing(el) {
  if (!el) return; const A = appEl.getBoundingClientRect(), r = el.getBoundingClientRect();
  const ring = document.createElement("div"); ring.className = "pop-ring";
  Object.assign(ring.style, { left: (r.left - A.left) + "px", top: (r.top - A.top) + "px", width: r.width + "px", height: r.height + "px" });
  appEl.appendChild(ring); setTimeout(() => ring.remove(), 650);
}

views.place = ({ pid }) => {
  const p = placeById(pid), ms = matsOf(p), near = isNear(p), d = dist(S.me, p);
  $("#plTag").textContent = near ? `pin ${pad(placeIndex(p))} · open ●` : `pin ${pad(placeIndex(p))} · sealed ○`;
  $("#plNo").textContent = `pin ${pad(placeIndex(p))} — daejeon`;
  $("#plName").textContent = p.name;
  const people = new Set(ms.map(m => m.author)).size;
  $("#plMeta").textContent = near ? `${ms.length} thing${ms.length === 1 ? "" : "s"} · ${people} ${people === 1 ? "person" : "people"}` : `${ms.length} thing${ms.length === 1 ? "" : "s"} wait${ms.length === 1 ? "s" : ""} inside`;
  $("#plDist").textContent = near ? "you're here ●" : `${fmtD(d)} away`;
  $("#plMood").textContent = p.mood || "";
  const cov = ms.find(m => m.type === "photo");
  const H = $("#plCascade");
  H.innerHTML = cov ? `<div class="cover${near ? "" : " sealed"}" style="background-image:url('${esc(cov.src)}')"></div>`
    : `<div class="cover empty"><span class="mono">${pad(placeIndex(p))}</span></div>`;
  H.insertAdjacentHTML("beforeend", `<span class="cover-cap mono">${cov ? (near ? `cover · left by ${esc(cov.author)}` : "cover · in colour when you arrive") : "no photo yet"}</span>`);
  H.onclick = () => { if (near && ms.length) { const k = cov ? ms.indexOf(cov) : 0; openViewer(ms.map(m => m.id), k, $$("#plCells .stamp")[k]); } else shakeLocked(); };
  setShapeBtn();
  // grid
  const G = $("#plCells"); G.innerHTML = "";
  const total = Math.max(6, Math.ceil((ms.length + (near ? 1 : 0)) / 3) * 3);
  for (let i = 0; i < total; i++) {
    const c = document.createElement("div"); const m = ms[i];
    if (m) {
      c.className = "cell"; c.innerHTML = `<span class="ci">${pad(i + 1)}</span>` + stampHTML(m, { size: "sm", sealed: !near, style: `animation-delay:${280 + i * 55}ms` });
      c.onclick = () => near ? openViewer(ms.map(x => x.id), i, c.querySelector(".stamp")) : shakeLocked(c);
    } else if (i === ms.length && near) {
      c.className = "cell"; c.innerHTML = `<span class="mono soft" style="font-size:22px">+</span>`; c.onclick = () => startPost(p.id);
    } else c.className = "cell empty";
    G.appendChild(c);
  }
  // dock
  const a = $("#plAction");
  a.classList.remove("swap"); void a.offsetWidth;
  if (near) { $("#plActT").textContent = "leave something here"; $("#plActS").textContent = "photo · voice · text"; $("#plActI").textContent = "+"; a.onclick = () => startPost(p.id); }
  else {
    $("#plActT").textContent = S.mode === "gps" ? "directions" : "walk there";
    $("#plActS").textContent = `${fmtD(d)} · ${Math.max(1, Math.round(d / 75))} min on foot`; $("#plActI").textContent = "→";
    a.onclick = () => {
      startNav(p);
    };
  }
  $("#plArTop").hidden = !near; $("#plArTop").onclick = () => openAR(p);
};
function setShapeBtn() { const b = $("#plShape"); if (b) b.innerHTML = S.orig ? "<i class=\"sq\"></i>original" : "<i></i>bubbles"; appEl.classList.toggle("orig", !!S.orig); }
function toggleShape(fromViewer) {
  S.orig = !S.orig; save(); setShapeBtn(); vib(8);
  if (fromViewer && VW) { const c = $("#vwStage .card"); if (c) { c.style.setProperty("--cw", cardW(matById(VW.ids[VW.i])) + "px"); $$("#vwStage .ghost").forEach((g, k) => { const nm = matById(VW.ids[VW.i + 2 - k]); if (nm) g.style.setProperty("--cw", cardW(nm) + "px"); }); } }
  toast(S.orig ? "original shapes" : "back to bubbles");
}
$("#plShape").onclick = e => { e.stopPropagation(); toggleShape(false); };
function shakeLocked(cell) {
  const p = placeById(current().params.pid);
  toast(`sealed · walk ${fmtD(Math.max(0, dist(S.me, p) - REACH))} closer`); vib(30);
  const els = cell ? [cell] : $$("#plCells .cell");
  els.forEach(c => { c.classList.remove("shake"); void c.offsetWidth; c.classList.add("shake"); });
}

/* ---------------- viewer: fly-in card stack with swipe ---------------- */
let VW = null;
function openViewer(ids, i, srcEl) {
  go("viewer", { ids, i, src: srcEl });
}
views.viewer = ({ ids, i, src }) => {
  VW = { ids, i };
  $("#viewer").classList.remove("closing"); $("#vwDrawer").hidden = true;
  drawCard(0);
  const card = $("#vwStage .card");
  if (src && src.isConnected) {
    const off = new DOMMatrix(getComputedStyle($("#vwSheet")).transform).m42 || 0; // sheet is still sliding up
    flyStamp(src, card.querySelector(".stamp"), matById(ids[i]), 560, null, false, -off);
  }
  showCount(0);
};
function cardW(m) {
  const st = $("#vwStage"), W = st.clientWidth || 400, H = st.clientHeight || 500;
  return Math.max(120, Math.min(W * .74, 330, (H - 40) / ratioOf(m)));
}
function drawCard(dir) {
  const st = $("#vwStage"), m = matById(VW.ids[VW.i]);
  st.innerHTML = "";
  for (let g = 2; g >= 1; g--) { const nm = matById(VW.ids[VW.i + g]); if (nm) st.insertAdjacentHTML("beforeend", `<div class="ghost g${g}" style="--cw:${cardW(nm)}px">${stampHTML(nm, { size: "lg" })}</div>`); }
  const c = document.createElement("div"); c.className = "card"; c.style.setProperty("--cw", cardW(m) + "px");
  c.innerHTML = stampHTML(m, { size: "lg" });
  if (m.type === "voice") { const b = document.createElement("button"); b.className = "vw-play"; b.textContent = "▷"; b.onclick = e => { e.stopPropagation(); if (playing) { stopPlaying(); b.textContent = "▷"; } else playVoice(m, b); }; c.appendChild(b); }
  st.appendChild(c);
  if (dir) c.animate([{ transform: `translateY(-16px) scale(.92)`, opacity: .3 }, { transform: "none", opacity: 1 }], { duration: 380, easing: "cubic-bezier(.2,.9,.25,1.1)" });
  fillInfo(m, !!dir);
}
function fillInfo(m, anim) {
  const p = placeById(m.place), ms = VW.ids;
  $("#vwTag").textContent = p ? p.name : "";
  $("#vwAuthor").textContent = `${m.author} · ${m.time}`;
  $("#vwIdx").textContent = `${pad(VW.i + 1)} / ${pad(ms.length)} · ${m.type}`;
  const note = m.type === "text" ? "" : m.note;
  $("#vwNote").textContent = note ? `“${note}”` : ""; $("#vwNote").hidden = !note;
  const cr = $("#vwCredit"), c = m.credit;   // free-licence media: always show who made it
  if (c && /^https:\/\//.test(c.url || "")) { cr.hidden = false; cr.innerHTML = ""; const a = document.createElement("a"); a.href = c.url; a.target = "_blank"; a.rel = "noopener";
    a.textContent = `${m.type === "voice" ? "sound" : "photo"}: ${c.by} · ${c.lic} · wikimedia commons`; cr.appendChild(a); } else cr.hidden = true;
  const n = commentsOf(m.id).length;
  $("#vwComBtn").textContent = m.comments === false ? "comments off" : n ? `${n} comment${n > 1 ? "s" : ""} →` : "no comments yet";
  $("#vwForm").hidden = m.comments === false;
  setSaveBtn(m.id);
  if (anim) { const inf = $(".vw-info"); inf.classList.remove("swap"); void inf.offsetWidth; inf.classList.add("swap"); }
  if (!$("#vwDrawer").hidden) fillComments(m.id);
}
function setSaveBtn(mid) { const b = $("#vwSave"), on = S.saved.includes(mid); b.classList.toggle("saved", on); b.textContent = on ? "♥" : "♡"; }
$("#vwSave").onclick = () => { const mid = VW.ids[VW.i]; if (toggleSave(mid)) popRing($("#vwStage .card .stamp")); setSaveBtn(mid); const b = $("#vwSave"); b.classList.remove("pulse"); void b.offsetWidth; b.classList.add("pulse"); vib(10); };
let countT;
function showCount(dir) {
  const c = $("#vwCount"), sp = $("#vwNum");
  sp.textContent = pad(VW.i + 1); sp.className = dir > 0 ? "roll-up" : dir < 0 ? "roll-down" : "";
  void sp.offsetWidth; c.classList.add("show"); clearTimeout(countT); countT = setTimeout(() => c.classList.remove("show"), 750);
}
function step(dir, fromDx = 0) {
  const ni = VW.i + dir;
  const card = $("#vwStage .card");
  if (ni < 0 || ni >= VW.ids.length) { card && card.animate([{ transform: `translateX(${fromDx}px) rotate(${fromDx / 18}deg)` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.2,.9,.25,1.2)" }); if (card) card.style.transform = ""; return; }
  stopPlaying();
  const W = $("#vwStage").clientWidth, out = dir > 0 ? -1 : 1;
  const a = card.animate([{ transform: `translateX(${fromDx}px) rotate(${fromDx / 18}deg)` }, { transform: `translateX(${out * W * .9}px) translateY(-60px) scale(.7)`, opacity: 0 }], { duration: 340, easing: "cubic-bezier(.4,0,.6,1)", fill: "forwards" });
  vib(6);
  a.onfinish = () => { VW.i = ni; drawCard(dir); showCount(dir); };
}
(() => { // swipe
  const st = $("#vwStage"); let s = null;
  st.addEventListener("pointerdown", e => { const c = e.target.closest(".card"); if (!c || e.target.closest(".vw-play")) return; s = { x: e.clientX, y: e.clientY, c, dx: 0 }; c.setPointerCapture(e.pointerId); });
  st.addEventListener("pointermove", e => { if (!s) return; s.dx = e.clientX - s.x; s.c.style.transform = `translateX(${s.dx}px) rotate(${s.dx / 18}deg)`; if (Math.abs(s.dx) > 8) $("#vwCount").classList.add("show"); });
  const end = () => { if (!s) return; const { dx, c } = s; s = null;
    if (Math.abs(dx) < 6) { toggleShape(true); return; }
    if (Math.abs(dx) > 70) step(dx < 0 ? 1 : -1, dx);
    else { c.animate([{ transform: `translateX(${dx}px) rotate(${dx / 18}deg)` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.9,.25,1.2)" }); c.style.transform = ""; clearTimeout(countT); countT = setTimeout(() => $("#vwCount").classList.remove("show"), 400); } };
  st.addEventListener("pointerup", end); st.addEventListener("pointercancel", end);
})();
document.addEventListener("keydown", e => {
  if (!current() || current().id !== "viewer" || e.target.tagName === "INPUT") return;
  if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); if (e.key === "Escape") closeViewer();
});
function closeViewer() {
  if (!VW) return back();
  const m = matById(VW.ids[VW.i]); stopPlaying();
  const base = $("#" + (shownBase ? shownBase.id : "place"));
  const target = base && [...base.querySelectorAll(`.cells .stamp[data-mid="${CSS.escape(m.id)}"], .cal .stamp[data-mid="${CSS.escape(m.id)}"]`)].find(el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
  const card = $("#vwStage .card .stamp");
  if (target && card) flyStamp(card, target, m, 460, null, true);
  $("#viewer").classList.add("closing");
  setTimeout(() => { VW = null; back(); }, 360);
}
$("#vwClose").onclick = closeViewer;
$("#viewer").addEventListener("click", e => { if (e.target.id === "viewer") closeViewer(); });
/* flying stamp between two rects (FLIP) */
function flyStamp(fromEl, toEl, m, dur, done, toSmall, dy = 0) {
  const A = appEl.getBoundingClientRect(), f = fromEl.getBoundingClientRect(), t0 = toEl.getBoundingClientRect();
  const t = { left: t0.left, top: t0.top + dy, width: t0.width, height: t0.height };
  if (!f.width || !t.width) { done && done(); return; }
  const big = toSmall ? f : t;           // render clone at the big size so perforations stay crisp
  const fly = $("#fly");
  fly.insertAdjacentHTML("beforeend", stampHTML(m, { size: "lg", style: `width:${big.width}px` }));
  const clone = fly.lastElementChild;
  const tf = r => `translate(${r.left - A.left}px, ${r.top - A.top}px) scale(${r.width / big.width})`;
  const hideA = toSmall ? fromEl : toEl, hideB = toSmall ? toEl : fromEl;
  hideA.style.visibility = "hidden"; hideB.style.visibility = "hidden";
  const anim = clone.animate([{ transform: tf(f), rotate: toSmall ? "0deg" : "-4deg" }, { transform: tf(t), rotate: "0deg" }], { duration: dur, easing: "cubic-bezier(.2,.85,.25,1.04)", fill: "forwards" });
  anim.onfinish = () => { hideA.style.visibility = ""; hideB.style.visibility = ""; if (toSmall) hideA.style.visibility = "hidden"; clone.remove(); done && done(); };
}

/* comments */
$("#vwComBtn").onclick = () => { const m = matById(VW.ids[VW.i]); if (m.comments === false) return; fillComments(m.id); $("#vwDrawer").hidden = false; };
$("#vwDrawerClose").onclick = () => $("#vwDrawer").hidden = true;
function fillComments(mid, fresh) {
  const ul = $("#vwComments"); ul.innerHTML = "";
  const cs = commentsOf(mid);
  if (!cs.length) ul.innerHTML = `<li><span class="mono soft">be the first to leave a line.</span></li>`;
  cs.forEach((c, k) => { const li = document.createElement("li"); if (fresh && k === cs.length - 1) li.className = "new"; li.innerHTML = `<span class="mono soft"></span><span class="txt"></span>`; li.children[0].textContent = c.who; li.children[1].textContent = c.text; ul.appendChild(li); });
}
$("#vwForm").onsubmit = e => {
  e.preventDefault(); const v = $("#vwInput").value.trim(); if (!v || !VW) return;
  const mid = VW.ids[VW.i];
  (S.comments[mid] = S.comments[mid] || []).push({ who: S.name, text: v }); save(); $("#vwInput").value = "";
  fillComments(mid, true); $("#vwDrawer").hidden = false; fillInfo(matById(mid), false);
  const d = $("#vwDrawer"); d.scrollTo(0, d.scrollHeight); vib(8);
};

/* ---------------- audio ---------------- */
let playing = null, actx = null;
function stopPlaying() { try { playing && playing.stop && playing.stop(); playing && playing.pause && playing.pause(); } catch (e) {} if (playing && playing._btn) playing._btn.textContent = "▷"; playing = null; }
function playVoice(m, btn) {
  stopPlaying();
  if (m.audio) { const a = new Audio(m.audio); a.play().catch(() => toast("can't play audio")); playing = a; a.onended = () => { btn && (btn.textContent = "▷"); playing = null; }; }
  else {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const sec = Math.min(m.dur || 10, 12), len = Math.floor(actx.sampleRate * sec), buf = actx.createBuffer(1, len, actx.sampleRate), ch = buf.getChannelData(0);
    let last = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + .02 * w) / 1.02; ch[i] = last * 3.5 * (0.6 + 0.4 * Math.sin(i / actx.sampleRate * 1.3)); }
    const src = actx.createBufferSource(); src.buffer = buf; const f = actx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 700;
    const g = actx.createGain(); g.gain.setValueAtTime(0, actx.currentTime); g.gain.linearRampToValueAtTime(.7, actx.currentTime + 1.2); g.gain.linearRampToValueAtTime(0, actx.currentTime + sec);
    src.connect(f).connect(g).connect(actx.destination); src.start(); playing = src; src.onended = () => { btn && (btn.textContent = "▷"); if (playing === src) playing = null; };
  }
  if (btn) { btn.textContent = "■"; playing._btn = btn; }
}

function toggleSave(mid) {
  const i = S.saved.indexOf(mid);
  if (i >= 0) { S.saved.splice(i, 1); delete S.savedAt[mid]; } else { S.saved.unshift(mid); S.savedAt[mid] = Date.now(); }
  save(); toast(i >= 0 ? "removed from my page" : "saved to my page ●");
  return i < 0;
}

/* ---------------- AR ---------------- */
let arStream = null, arRaf = null, heading = null, pitch = 90, gotOrient = false, arState = null, virtualHeading = 0, virtualPitch = 0, arGrab = null;
function onOrient(e) {
  let h = null;
  if (typeof e.webkitCompassHeading === "number") h = e.webkitCompassHeading;
  else if (e.alpha != null) h = (360 - e.alpha) % 360;
  if (h == null) return;
  gotOrient = true;
  heading = heading == null ? h : (heading + angDiff(h, heading) * 0.25 + 360) % 360;
  if (e.beta != null) pitch = pitch + (e.beta - pitch) * 0.25;
}
const likesOf = m => { const h = hashNum(m.id + "♥"); return h % 6 === 0 ? 900 + h % 2300 : h % 3 === 0 ? 180 + h % 520 : 4 + h % 140; };
const fmtLikes = n => n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "k" : String(n);
function openAR(p, focus) {
  let perm = Promise.resolve("granted");
  if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === "function") perm = DeviceOrientationEvent.requestPermission().catch(() => "denied");
  go("ar", { pid: p.id, focus });
  perm.then(st => { if (st === "granted") { window.addEventListener("deviceorientationabsolute", onOrient); window.addEventListener("deviceorientation", onOrient); } });
  startCamera(p);
}
function startCamera(p) {
  const v = $("#arVideo"), fb = $("#arFallback");
  fb.style.backgroundImage = isNear(p) && firstImage(p) ? `url('${firstImage(p)}')` : "linear-gradient(#1a1d22,#0d0e10)"; fb.hidden = false;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $("#arHint").textContent = "camera needs https — showing a memory instead"; return; }
  navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
    .then(st => { if (!current() || current().id !== "ar") { st.getTracks().forEach(t => t.stop()); return; } arStream = st; v.srcObject = st; v.play().catch(() => {}); fb.hidden = true; })
    .catch(() => { $("#arHint").textContent = "no camera — showing a memory instead"; setTimeout(() => $("#arHint").textContent = "", 2500); });
}
function stopAR() {
  if (arStream) { arStream.getTracks().forEach(t => t.stop()); arStream = null; $("#arVideo").srcObject = null; }
  if (arRaf) cancelAnimationFrame(arRaf); arRaf = null;
  window.removeEventListener("deviceorientationabsolute", onOrient); window.removeEventListener("deviceorientation", onOrient);
  heading = null; gotOrient = false; arState = null;
}
views.ar = ({ pid, focus }) => {
  const p = placeById(pid);
  arState = { p, focus, startD: Math.max(dist(S.me, p), REACH + 1), bubbles: [], open: null };
  $("#arHint").textContent = ""; $("#arCard").hidden = true;
  buildBubbles();
  if (!arRaf) arLoop();
  setTimeout(() => { if (arState && !gotOrient) { $("#arHint").textContent = "drag to look around"; setTimeout(() => $("#arHint").textContent = "", 2500); } }, 1500);
};
const k3 = i => (i % 3 === 1 ? (i % 2 ? .35 : -.35) : 0);   // a third of the bubbles slowly drift around you
function buildBubbles() {
  const { p } = arState, ms = matsOf(p), open = isNear(p), field = $("#arField");
  arState.open = open; field.innerHTML = ""; arState.bubbles = [];
  const d = dist(S.me, p), toPin = bearing(S.me, p), h0 = heading ?? virtualHeading;
  const fIdx = ms.findIndex(m => m.id === arState.focus);
  ms.forEach((m, i) => {
    const el = document.createElement("div");
    const n = ms.length, off = open && fIdx >= 0 ? i - fIdx : i - (n - 1) / 2;
    let size, b, yk = .3 + ((i * 37) % 5) * .07, el3 = 0, z = 0, r = 0, likes = likesOf(m);
    if (open) {
      const k = fIdx >= 0 ? (i - fIdx + n) % n : i, hs = hashNum(m.id);
      // first few sit in front of you, the rest wrap around further out
      b = h0 + (k === 0 ? 0 : (k % 2 ? 1 : -1) * (7 + Math.ceil(k / 2) * 13 + hash2(hs, 3, 23) * 9));
      const hv = hash2(hs, 1, 21);                                    // degrees above / below eye level: a few low, many around you, some way up
      el3 = k === 0 ? 2 : hv < .2 ? -32 + hv * 100 : hv < .62 ? -10 + (hv - .2) * 70 : 20 + (hv - .62) * 140;
      z = k === 0 ? 2.6 : 2.4 + Math.pow(hash2(hs, 2, 22), 1.4) * 13;  // metres away: 2.4 … 15.4, more of them near
      b += (el3 > 30 ? hash2(hs, 4, 24) * 40 - 20 : 0);               // the high ones spread out across the sky
      r = .2 + .62 * Math.sqrt(Math.min(1, likes / 3000));           // loved things are physically bigger
      size = 0;
    }
    else { b = toPin + off * 5; size = Math.max(22, Math.min(80, 90 - d / 8)) * (.7 + ((i * 29) % 5) * .12); }
    el.className = "arb " + (open ? m.type + " d3" : "sealed") + (m.id === arState.focus && open ? " focus" : "");
    if (size) el.style.width = el.style.height = size + "px";
    if (open && m.type === "photo") el.style.backgroundImage = `url('${m.src}')`;
    if (open && m.type === "text") el.textContent = m.text.length > 60 ? m.text.slice(0, 58) + "…" : m.text;
    if (open && m.type === "voice") el.textContent = "▷ voice";
    if (open) el.addEventListener("pointerdown", ev => arGrabStart(ev, m, el));
    el.animate([{ transform: "translate(-50%,-50%) scale(.3)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1)", opacity: 1 }], { duration: 600, delay: i * 70, easing: "cubic-bezier(.2,.9,.25,1.2)", fill: "backwards" });
    field.appendChild(el);
    let lk = null;
    if (open && likes >= 150) { lk = document.createElement("span"); lk.className = "arb-likes mono"; lk.textContent = "♥ " + fmtLikes(likes); field.appendChild(lk); }
    const ind = open ? Object.assign(document.createElement("i"), { className: "arb-edge" }) : null; if (ind) field.appendChild(ind);
    arState.bubbles.push({ el, lk, ind, b, yk, ph: i * 1.7, m, el3, z, r, vb: 0, ve: 0, drift: open && k3(i) });
  });
  // far-off specks drifting up behind everything, for depth
  if (open) for (let j = 0; j < 30; j++) {
    const sp = document.createElement("i"); sp.className = "arb-speck"; field.appendChild(sp);
    const hs = hashNum(arState.p.id);
    arState.bubbles.push({ el: sp, speck: true, b: h0 + hash2(j, hs, 31) * 300 - 150, el3: -25 + hash2(j, hs, 32) * 105, z: 14 + hash2(j, hs, 33) * 16, r: .14 + hash2(j, hs, 34) * .2, ph: j * 2.3 });
  }
  $("#arStatus").textContent = open ? `ar · ${ms.length} open ●` : "ar · sealed ○";
  $("#arSealed").hidden = open;
  $("#arStep").hidden = S.mode !== "test";
  if (!open) updateSealed();
  if (open && arState.focus) { const bb = arState.bubbles.find(x => x.m.id === arState.focus); if (bb) focusBubble(bb.m, bb.el); }
}
function updateSealed() {
  const { p, startD } = arState, d = dist(S.me, p);
  $("#arDist").textContent = fmtD(d);
  $("#arFrom").textContent = fmtD(startD);
  $("#arProg").style.width = Math.max(0, Math.min(1, (startD - d) / (startD - REACH))) * 100 + "%";
}
function arOnMove() {
  if (!arState) return;
  const nowOpen = isNear(arState.p);
  if (nowOpen !== arState.open) { buildBubbles(); if (nowOpen) { toast("they opened ●"); vib([20, 40, 20]); } }
  else if (!nowOpen) { updateSealed(); const toPin = bearing(S.me, arState.p); arState.bubbles.forEach((bb, i) => bb.b = toPin + (i - (arState.bubbles.length - 1) / 2) * 5); }
}
$("#arStep").onclick = () => { if (arState) setMe(moveToward(S.me, arState.p, 20), true); };
function focusBubble(m, el) {
  arState.bubbles.forEach(b => b.el.classList.toggle("focus", b.el === el));
  $("#acMeta").textContent = `${pad(matsOf(arState.p).indexOf(m) + 1)} — ${m.type} · ${m.author} · ${m.time} · ♥ ${fmtLikes(likesOf(m))}`;
  $("#acNote").textContent = m.type === "text" ? `“${m.text}”` : (m.note ? `“${m.note}”` : "");
  const setS = () => { const on = S.saved.includes(m.id); $("#acSave").textContent = on ? "saved ♥" : "save ♡"; $("#acSave").classList.toggle("on", !on); };
  setS(); $("#acSave").onclick = () => { toggleSave(m.id); setS(); };
  const n = commentsOf(m.id).length; $("#acComment").textContent = `comments · ${n}`;
  $("#acComment").onclick = () => { const ms = matsOf(arState.p); openViewer(ms.map(x => x.id), ms.indexOf(m), null); };
  const c = $("#arCard"); c.hidden = true; void c.offsetWidth; c.hidden = false;
  if (m.type === "voice") playVoice(m);
}
(() => { let sx = null, sy = null; const f = $("#arField");
  f.addEventListener("pointerdown", e => { if (arGrab) return; if (!gotOrient) { sx = e.clientX; sy = e.clientY; } });
  window.addEventListener("pointermove", e => {
    if (arGrab) { arGrabMove(e); return; }
    if (sx != null) { virtualHeading = (virtualHeading - (e.clientX - sx) * .15 + 360) % 360; virtualPitch = Math.max(-35, Math.min(80, virtualPitch + (e.clientY - sy) * .15)); sx = e.clientX; sy = e.clientY; } });
  ["pointerup", "pointercancel"].forEach(t => window.addEventListener(t, e => { if (arGrab) arGrabEnd(e); sx = sy = null; })); })();
/* grab a bubble and move it through the air; let go and it drifts on a little */
function arFl() { const f = $("#arField"); return (f.clientWidth / 2) / Math.tan(rad(31)); }
function arGrabStart(e, m, el) {
  if (!arState) return; const bb = arState.bubbles.find(x => x.el === el); if (!bb) return;
  e.stopPropagation(); try { el.setPointerCapture(e.pointerId); } catch (er) {}
  arGrab = { bb, m, el, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), moved: false, vb: 0, ve: 0 };
  bb.vb = bb.ve = 0; el.classList.add("grabbed");
}
function arGrabMove(e) {
  const g = arGrab, fl = arFl(), now = performance.now(), dt = Math.max(8, now - g.t);
  if (!g.moved && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 7) return;
  if (!g.moved) { g.moved = true; vib(6); }
  const db = (e.clientX - g.x) / fl * 57.3, de = -(e.clientY - g.y) / fl * 57.3;   // screen pixels → degrees around you at this distance
  g.bb.b += db; g.bb.el3 = Math.max(-40, Math.min(85, g.bb.el3 + de));
  g.vb = g.vb * .5 + db / dt * 16 * .5; g.ve = g.ve * .5 + de / dt * 16 * .5;
  g.x = e.clientX; g.y = e.clientY; g.t = now;
}
function arGrabEnd() {
  const g = arGrab; arGrab = null; g.el.classList.remove("grabbed");
  if (!g.moved) { focusBubble(g.m, g.el); return; }
  g.bb.vb = Math.max(-4, Math.min(4, g.vb)); g.bb.ve = Math.max(-4, Math.min(4, g.ve));   // fling: it keeps floating, slowing down
}
function arLoop() {
  const f = $("#arField"), W = f.clientWidth, H = f.clientHeight, FOV = 62, t = performance.now() / 1000;
  if (arState) {
    const h = gotOrient ? heading : virtualHeading;
    const tilt = gotOrient ? Math.max(-45, Math.min(85, pitch - 90)) : virtualPitch;
    let anyVisible = false;
    const fl = (W / 2) / Math.tan(rad(FOV / 2));
    for (const bb of arState.bubbles) {
      if (bb.z) {                                                       // 3D: angle → screen through a pinhole camera
        const rise = bb.speck ? ((t * .05 + bb.ph) % 1) * 18 : 0;      // specks slowly float upward
        if (!bb.speck && (!arGrab || arGrab.bb !== bb)) {               // flung bubbles glide to a stop; a few drift slowly round you
          bb.b += bb.vb + (bb.drift || 0) * .016; bb.el3 = Math.max(-40, Math.min(85, bb.el3 + bb.ve)); bb.vb *= .94; bb.ve *= .94; }
        const dx = angDiff(bb.b + Math.sin(t * .23 + bb.ph) * 1.2, h), dy = bb.el3 + rise - tilt;
        const vis = Math.abs(dx) < FOV * .7 && Math.abs(dy) < 52;
        if (bb.ind && bb.z > 8) bb.ind.style.opacity = 0;
        else if (bb.ind) {                                               // a nearby bubble off screen? a small dot at the edge points to it
          const off = !(Math.abs(dx) < FOV / 2 && Math.abs(dy) < 38), is = bb.ind.style;
          if (off) { const a = Math.atan2(-dy, dx), ex = Math.cos(a), ey = Math.sin(a), k = Math.min((W / 2 - 18) / Math.abs(ex || 1e-6), (H / 2 - 70) / Math.abs(ey || 1e-6));
            is.left = (W / 2 + ex * k) + "px"; is.top = (H * .5 + ey * k) + "px"; is.opacity = Math.max(.25, .8 - bb.z / 30).toFixed(2); } else is.opacity = 0; }
        if (!vis) { bb.el.style.opacity = 0; if (bb.lk) bb.lk.style.opacity = 0; continue; }
        const bob = Math.sin(t * .8 + bb.ph) * .07 / bb.z * fl;          // a gentle float: near ones move more (parallax)
        const x = W / 2 + Math.tan(rad(dx)) * fl, y = H * .46 - Math.tan(rad(dy)) * fl + bob;
        const px = Math.max(6, bb.r / bb.z * fl * 2), fade = Math.max(.18, Math.min(1, (16 - bb.z) / 12));
        const st = bb.el.style; st.left = x + "px"; st.top = y + "px"; st.width = st.height = px.toFixed(1) + "px";
        st.opacity = bb.speck ? (.35 * (1 - ((t * .05 + bb.ph) % 1))).toFixed(2) : fade.toFixed(2); st.zIndex = Math.round(1000 - bb.z * 40);
        if (!bb.speck) { st.fontSize = Math.max(8, px * .095).toFixed(1) + "px"; anyVisible = anyVisible || Math.abs(dx) < FOV / 2; }
        if (bb.lk) { const ls = bb.lk.style; ls.left = x + "px"; ls.top = (y + px / 2 + 8) + "px"; ls.opacity = (fade * (px > 46 ? 1 : 0)).toFixed(2); ls.zIndex = st.zIndex; }
        continue;
      }
      const dx = angDiff(bb.b, h);
      const x = W / 2 + dx / FOV * W, y = H * bb.yk + tilt * (H / 70) + Math.sin(t * .9 + bb.ph) * 7;
      const vis = Math.abs(dx) < FOV * .75;
      bb.el.style.left = x + "px"; bb.el.style.top = y + "px"; bb.el.style.opacity = vis ? 1 : 0;
      anyVisible = anyVisible || Math.abs(dx) < FOV / 2;
    }
    if (!arState.open) {
      const dx = angDiff(bearing(S.me, arState.p), h);
      $("#arDir").textContent = Math.abs(dx) < FOV / 2 ? `${arState.p.name} — ahead` : (dx < 0 ? `← turn left · ${arState.p.name}` : `${arState.p.name} · turn right →`);
    } else $("#arDir").textContent = anyVisible ? "" : "look around ○";
  }
  arRaf = requestAnimationFrame(arLoop);
}

/* ---------------- post flow: 01 pick a spot → 02 name (new only) → 03 material → 04 note ---------------- */
let P = null;
function freshP(pid) { return { pid: pid || null, newPin: false, type: "photo", anon: false, comments: true, photo: null, audio: null, text: "" }; }
function startPost(pid) {
  toggleList(false);
  P = freshP(pid);
  if (pid && placeById(pid) && isNear(placeById(pid))) go("post2", {});
  else go("pick", {});
}
let pk = { snap: null, ok: false, moving: false };
views.pick = () => {
  const z = Math.max(map.getZoom(), 17.6);
  map.easeTo({ center: [S.me.lng, S.me.lat + 22 / 110540], zoom: z, duration: 700 });
  const cs = $("#pkCross .cs"); cs.style.animation = "none"; void cs.offsetWidth; cs.style.animation = "";
  setTimeout(updatePick, 720);
};
function updatePick() {
  if (!current() || current().id !== "pick" || !P) return;
  const c = map.getCenter(), cpx = map.project(c);
  const inReach = places().filter(isNear).map(p => [p, map.project([p.lng, p.lat])]).map(([p, q]) => [p, Math.hypot(q.x - cpx.x, q.y - cpx.y)]).filter(x => x[1] < 26).sort((a, b) => a[1] - b[1]);
  const snap = inReach.length ? inReach[0][0] : null;
  const d = dist(S.me, { lat: c.lat, lng: c.lng });
  pk.snap = snap; pk.ok = !!snap || d <= REACH;
  const X = $("#pkCross"); X.classList.toggle("snap", !!snap); X.classList.toggle("far", !pk.ok);
  const th = $("#pkThumb"), go_ = $("#pkGo"); go_.classList.toggle("disabled", !pk.ok);
  if (snap) { const img = firstImage(snap); th.hidden = !img; if (img) th.style.backgroundImage = `url('${img}')`;
    $("#pkT").textContent = `add to ${snap.name}`; $("#pkS").textContent = `existing pin · ${matsOf(snap).length} thing${matsOf(snap).length === 1 ? "" : "s"}`; }
  else { th.hidden = true; $("#pkT").textContent = pk.ok ? "pin a new spot here" : "too far from you";
    $("#pkS").textContent = pk.ok ? `${Math.round(d)} m from you · ${c.lat.toFixed(4)}°n` : `pins must be within ${REACH} m · you're ${fmtD(d)} away`; }
  if (selPid !== (snap && snap.id)) { selPid = snap ? snap.id : selPid; refreshPins(); }
}
map.on("movestart", () => { if (current() && current().id === "pick") $("#pkCross").classList.add("lift"); });
map.on("move", () => { if (current() && current().id === "pick") updatePick(); });
map.on("moveend", () => { if (current() && current().id === "pick") { $("#pkCross").classList.remove("lift"); updatePick(); vib(6); } });
$("#pkMe").onclick = () => map.easeTo({ center: [S.me.lng, S.me.lat], duration: 500 });
$("#pkGo").onclick = () => {
  if (!pk.ok) { const g = $("#pkGo"); g.classList.remove("shake"); void g.offsetWidth; g.classList.add("shake"); toast(`move closer — pins live within ${REACH} m of you`); vib(30); return; }
  if (pk.snap) { P.pid = pk.snap.id; P.newPin = false; go("post2", {}); }
  else { const c = map.getCenter(); P.pid = null; P.newPin = true; P.lat = c.lat; P.lng = c.lng; go("post1", {}); }
};
views.post1 = () => {
  $("#p1Meta").innerHTML = `${P.lat.toFixed(5)}°n ${P.lng.toFixed(5)}°e<br>${Math.round(dist(S.me, P))} m from you · new pin ${pad(places().length + 1)}`;
  setTimeout(() => $("#p1Name").focus(), 350);
};
$("#p1Name").addEventListener("keydown", e => { if (e.key === "Enter") $("#p1Next").click(); });
$("#p1Next").onclick = () => {
  const n = $("#p1Name").value.trim().toLowerCase(); if (!n) { toast("name this spot first"); return; }
  P.newName = n; go("post2", {});
};
views.post2 = () => { if (!P) P = freshP(selPid); setTab(P.type); };
function setTab(t) {
  P.type = t;
  $$("#p2Tabs button").forEach(b => b.classList.toggle("on", b.dataset.t === t));
  $("#p2Photo").hidden = t !== "photo"; $("#p2Voice").hidden = t !== "voice"; $("#p2Text").hidden = t !== "text";
  $("#p2Hint").textContent = "add any — a photo, a sound or a few words";
  markTabs();
}
function markTabs() { if (!P) return; const has = { photo: !!P.photo, voice: !!P.audio, text: !!($("#p2TextArea").value.trim()) };
  $$("#p2Tabs button").forEach(b => b.classList.toggle("has", has[b.dataset.t])); }
$("#p2TextArea").addEventListener("input", markTabs);
$$("#p2Tabs button").forEach(b => b.onclick = () => setTab(b.dataset.t));
$("#p2File").onchange = async e => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  try { P.photo = await resizeImage(f, 1000); const g = $("#p2Guide"); g.style.backgroundImage = `url('${P.photo}')`; g.classList.add("has"); markTabs(); g.animate([{ transform: "scale(.94)" }, { transform: "none" }], { duration: 400, easing: "cubic-bezier(.2,.9,.25,1.2)" }); }
  catch (err) { toast("couldn't read that photo"); }
};
function resizeImage(file, max) {
  return new Promise((res, rej) => { const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL("image/jpeg", .8)); };
    img.onerror = rej; img.src = url; });
}
let rec = null, recT = null, recStart = 0;
$("#p2Wave").innerHTML = waveHTML(7, 40);
$("#p2Rec").onclick = async () => {
  if (rec && rec.state === "recording") { rec.stop(); return; }
  if (!navigator.mediaDevices || !window.MediaRecorder) { toast("recording needs https"); return; }
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = []; rec = new MediaRecorder(st); rec.ondataavailable = e => chunks.push(e.data);
    rec.onstop = () => { st.getTracks().forEach(t => t.stop()); clearInterval(recT); $("#p2Rec").classList.remove("on"); $("#p2Wave").classList.remove("rec");
      const blob = new Blob(chunks, { type: rec.mimeType || "audio/mp4" }); P.dur = (Date.now() - recStart) / 1000;
      const fr = new FileReader(); fr.onload = () => { P.audio = fr.result; const a = $("#p2Audio"); a.src = P.audio; a.hidden = false; markTabs(); }; fr.readAsDataURL(blob); };
    rec.start(); recStart = Date.now(); $("#p2Rec").classList.add("on"); $("#p2Wave").classList.add("rec");
    recT = setInterval(() => { const s = Math.floor((Date.now() - recStart) / 1000); $("#p2Timer").textContent = `0:${pad(s)}`; if (s >= 30) rec.stop(); }, 250);
  } catch (e) { toast("microphone not allowed"); }
};
$("#p2Next").onclick = () => {
  P.text = $("#p2TextArea").value.trim();
  if (!P.photo && !P.audio && !P.text) { toast("add a photo, a sound or a few words"); return; }
  P.type = P.photo ? "photo" : P.audio ? "voice" : "text";   // what leads the preview
  go("post3", {});
};
const postKinds = () => [P.photo && "photo", P.audio && "voice", P.text && "text"].filter(Boolean);
const targetPlaceName = () => P.newPin ? P.newName : placeById(P.pid).name;
const draftMat = () => ({ id: "draft", type: P.type, src: P.photo, text: P.text, dur: Math.round(P.dur || 0), mine: true });
views.post3 = () => {
  $("#p3Stamp").innerHTML = stampHTML(draftMat(), { size: "md" });
  $("#p3Title").textContent = P.type === "text" ? "a few words" : P.type === "voice" ? "a sound" : "a small thing";
  $("#p3Meta").textContent = `${postKinds().join(" + ")} · ${targetPlaceName()}`;
  $("#p3Where").textContent = `to ${targetPlaceName()}`;
  const setWho = () => { $("#p3Name").textContent = S.name; $$("#p3Who button").forEach(b => b.classList.toggle("on", (b.dataset.who === "anon") === P.anon)); };
  setWho();
  $$("#p3Who button").forEach(b => b.onclick = () => { P.anon = b.dataset.who === "anon"; setWho(); });
  $("#p3Comments").classList.toggle("on", P.comments);
  $("#p3Comments").onclick = () => { P.comments = !P.comments; $("#p3Comments").classList.toggle("on", P.comments); };
};
$("#p3Post").onclick = () => {
  let pid = P.pid;
  if (P.newPin) { pid = "u" + Date.now(); S.pins.push({ id: pid, name: P.newName, lat: P.lat ?? S.me.lat, lng: P.lng ?? S.me.lng, mood: "a new pin, found on foot", mine: true }); }
  const made = postKinds().map((k, i) => { const m = { id: "x" + Date.now() + i, place: pid, type: k, author: P.anon ? "anonymous" : S.name, time: "just now · " + timeNow(),
      note: i === 0 ? $("#p3Note").value.trim() : "", mine: true, ts: Date.now() + i, comments: P.comments };
    if (k === "photo") m.src = P.photo; if (k === "text") m.text = P.text; if (k === "voice") { m.audio = P.audio; m.dur = Math.round(P.dur || 5); } return m; });
  S.posts.push(...made); save(); selPid = pid; const m = made[0];
  P = null; $("#p1Name").value = ""; $("#p2TextArea").value = ""; $("#p3Note").value = ""; $("#p2Guide").style.backgroundImage = ""; $("#p2Guide").classList.remove("has"); $("#p2Audio").hidden = true; $("#p2Timer").textContent = "0:00";
  stack = [{ id: "posted", params: { mid: m.id } }]; render(1); vib([10, 30, 10]);
};
views.posted = ({ mid }) => {
  const m = matById(mid), p = placeById(m.place);
  const others = matsOf(p).filter(x => x.id !== mid).slice(0, 8);
  const G = $("#poGrid"); G.innerHTML = "";
  for (let i = 0; i < 9; i++) {
    const c = document.createElement("div"); c.className = "cell" + (i === 4 ? " new" : "");
    const o = i === 4 ? m : others[i < 4 ? i : i - 1];
    c.innerHTML = o ? stampHTML(o, { size: "sm" }) : ""; G.appendChild(c);
  }
  $("#poWhere").textContent = p.name;
  setTimeout(() => popRing($("#poGrid .cell.new .stamp")), 950);
  $("#poMeta").textContent = `${m.type} · ${m.author} · ${timeNow()} · ${p.name}`;
  $("#poAr").onclick = () => openAR(p, m.id);
  $("#poMap").onclick = () => { home(); const pp = placeById(m.place); map.easeTo({ center: [pp.lng, pp.lat], zoom: 16.5, duration: 700 }); };
};

/* ---------------- me: calendar ---------------- */
let meTab = "saved", meMonth = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();
function meItems() {
  if (meTab === "saved") return S.saved.map(matById).filter(Boolean).map(m => ({ m, d: new Date(S.savedAt[m.id] || dateOf(m)) }));
  return myMats().map(m => ({ m, d: dateOf(m) }));
}
let meView = "gallery";
const GRID_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><g fill="currentColor"><rect x="2" y="2" width="4.5" height="4.5" rx="1"/><rect x="7.75" y="2" width="4.5" height="4.5" rx="1"/><rect x="13.5" y="2" width="4.5" height="4.5" rx="1"/><rect x="2" y="7.75" width="4.5" height="4.5" rx="1"/><rect x="7.75" y="7.75" width="4.5" height="4.5" rx="1"/><rect x="13.5" y="7.75" width="4.5" height="4.5" rx="1"/><rect x="2" y="13.5" width="4.5" height="4.5" rx="1"/><rect x="7.75" y="13.5" width="4.5" height="4.5" rx="1"/><rect x="13.5" y="13.5" width="4.5" height="4.5" rx="1"/></g></svg>', CAL_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2.5" y="3.5" width="15" height="14" rx="2"/><path d="M2.5 8h15M6.5 1.8v3.4M13.5 1.8v3.4"/></svg>';
function renderMe(slide) {
  $("#meName").textContent = `${S.name} · edit`;
  const all = meItems().sort((a, b) => b.d - a.d);
  const visited = new Set(S.saved.map(id => (matById(id) || {}).place).concat(myMats().map(m => m.place)));
  $("#meStats").textContent = `${S.saved.length} saved · ${myMats().length} left · ${visited.size} places`;
  $$("#meTabs button").forEach(b => b.classList.toggle("on", b.dataset.t === meTab));
  $$("#meShape button").forEach(b => b.classList.toggle("on", +b.dataset.s === (S.orig ? 1 : 0)));
  const gal = meView === "gallery";
  $("#meGal").hidden = !gal; $("#meCalWrap").hidden = gal;
  $("#meView").innerHTML = gal ? CAL_ICON : GRID_ICON; $("#meView").setAttribute("aria-label", gal ? "show calendar" : "show gallery");
  if (gal) renderGallery(all, slide); else renderCal(all, slide);
}
/* gallery: everything, newest first, grouped by month so you can still see when */
function renderGallery(all, slide) {
  const g = $("#meGal"); g.innerHTML = "";
  if (!all.length) { g.innerHTML = `<p class="gal-empty mono soft">${meTab === "saved" ? "nothing saved yet · tap ♡ on something you find" : "nothing left yet · tap + on the map to leave something"}</p>`; return; }
  const ids = all.map(x => x.m.id); let k = 0, cur = "";
  let grid = null;
  for (const x of all) {
    const key = x.d.getFullYear() + "-" + x.d.getMonth();
    if (key !== cur) {
      cur = key; const n = all.filter(y => y.d.getFullYear() === x.d.getFullYear() && y.d.getMonth() === x.d.getMonth()).length;
      g.insertAdjacentHTML("beforeend", `<div class="gal-month mono"><span>${MONTHS_L[x.d.getMonth()]} ${x.d.getFullYear()}</span><span class="soft">${n}</span></div>`);
      grid = document.createElement("div"); grid.className = "gal-grid"; g.appendChild(grid);
    }
    const c = document.createElement("button"); c.className = "gal-cell";
    c.innerHTML = stampHTML(x.m, { size: "md", style: `animation-delay:${Math.min(k++, 18) * 35}ms` }) + `<span class="gal-d mono">${x.d.getDate()}</span>`;
    const i = ids.indexOf(x.m.id); c.onclick = () => openViewer(ids, i, c.querySelector(".stamp"));
    grid.appendChild(c);
  }
  if (slide) { g.classList.remove("slide-l", "slide-r"); void g.offsetWidth; g.classList.add(slide > 0 ? "slide-l" : "slide-r"); }
}
/* calendar: the same things, by day */
function renderCal(all, slide) {
  const y = meMonth.getFullYear(), mo = meMonth.getMonth();
  $("#meMonthLbl").textContent = `${MONTHS_L[mo]} ${y}`;
  const inMonth = all.filter(x => x.d.getFullYear() === y && x.d.getMonth() === mo).sort((a, b) => a.d - b.d);
  const ids = inMonth.map(x => x.m.id);
  $("#calHead").innerHTML = ["s","m","t","w","t","f","s"].map(d => `<span>${d}</span>`).join("");
  const cal = $("#cal"); cal.innerHTML = "";
  const first = new Date(y, mo, 1).getDay(), days = new Date(y, mo + 1, 0).getDate(), today = new Date();
  const cells = Math.ceil((first + days) / 7) * 7;
  let k = 0;
  for (let i = 0; i < cells; i++) {
    const c = document.createElement("div"), dn = i - first + 1;
    if (dn < 1 || dn > days) { c.className = "day blank"; cal.appendChild(c); continue; }
    const items = inMonth.filter(x => x.d.getDate() === dn);
    c.className = "day" + (items.length ? " has" : "") + (today.getFullYear() === y && today.getMonth() === mo && today.getDate() === dn ? " today" : "");
    if (items.length) {
      c.innerHTML = stampHTML(items[0].m, { size: "xs", style: `animation-delay:${200 + k++ * 60}ms` }) + (items.length > 1 ? `<span class="ct">${items.length}</span>` : "");
      c.onclick = () => openViewer(ids, ids.indexOf(items[0].m.id), c.querySelector(".stamp"));
    } else c.innerHTML = `<span class="num">${dn}</span>`;
    cal.appendChild(c);
  }
  if (slide) { cal.classList.remove("slide-l", "slide-r"); void cal.offsetWidth; cal.classList.add(slide > 0 ? "slide-l" : "slide-r"); }
}
$$("#meShape button").forEach(b => b.onclick = () => { if (+b.dataset.s !== (S.orig ? 1 : 0)) { toggleShape(false); renderMe(0); } });
$("#meView").onclick = () => { meView = meView === "gallery" ? "calendar" : "gallery"; vib(6); renderMe(0); };
views.me = () => { $("#meName").hidden = false; $("#meNameInput").hidden = true; renderMe(0); };
$$("#meTabs button").forEach(b => b.onclick = () => { if (meTab === b.dataset.t) return; meTab = b.dataset.t; renderMe(meTab === "mine" ? 1 : -1); });
$("#meNext").onclick = () => { meMonth = new Date(meMonth.getFullYear(), meMonth.getMonth() + 1, 1); renderMe(1); };
$("#mePrev").onclick = () => { meMonth = new Date(meMonth.getFullYear(), meMonth.getMonth() - 1, 1); renderMe(-1); };
$("#meName").onclick = () => { const inp = $("#meNameInput"); inp.value = S.name; inp.hidden = false; $("#meName").hidden = true; inp.focus(); };
const saveName = () => { const inp = $("#meNameInput"); if (inp.hidden) return; const v = inp.value.trim().toLowerCase(); if (v) S.name = v; save(); inp.hidden = true; $("#meName").hidden = false; renderMe(0); };
$("#meNameInput").addEventListener("blur", saveName);
$("#meNameInput").addEventListener("keydown", e => { if (e.key === "Enter") saveName(); });

/* ---------------- walking navigation: a real footpath route, turn by turn ---------------- */
let NAV = null;
const M_ROT = { straight: 0, "slight right": 40, right: 90, "sharp right": 135, uturn: 180, "sharp left": -135, left: -90, "slight left": -40 };
const llM = (a, b) => dist({ lat: a[1], lng: a[0] }, { lat: b[1], lng: b[0] });
function stepText(st, p) {
  if (!st || st.type === "arrive") return `arrive at ${p.name}`;
  const on = st.name ? ` onto ${st.name}` : "", m = st.mod || "straight";
  if (st.type === "depart") return `head out${st.name ? " on " + st.name : ""}`;
  if (m === "straight") return `continue straight${st.name ? " on " + st.name : ""}`;
  if (m === "uturn") return "turn around";
  return `${m.startsWith("slight") ? "bear" : "turn"} ${m.replace("slight ", "").replace("sharp ", "sharp ")}${on}`;
}
async function startNav(p) {
  selPid = p.id; home(); toggleList(false);
  const from = { ...S.me };
  let coords = null, steps = [];
  try {
    const r = await fetch(`https://routing.openstreetmap.de/routed-foot/route/v1/driving/${from.lng.toFixed(6)},${from.lat.toFixed(6)};${p.lng.toFixed(6)},${p.lat.toFixed(6)}?overview=full&geometries=geojson&steps=true`);
    const rt = (await r.json()).routes[0]; coords = rt.geometry.coordinates;
    steps = rt.legs[0].steps.map(x => ({ loc: x.maneuver.location, type: x.maneuver.type, mod: x.maneuver.modifier, name: x.name }));
  } catch (e) { coords = [[from.lng, from.lat], [p.lng, p.lat]]; steps = [{ loc: coords[0], type: "depart" }, { loc: coords[1], type: "arrive" }]; }
  coords = [[from.lng, from.lat], ...coords, [p.lng, p.lat]];
  const cum = [0]; for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + llM(coords[i - 1], coords[i]));
  for (const st of steps) { let bi = 0, bd = Infinity; coords.forEach((c, i) => { const d = llM(c, st.loc); if (d < bd) { bd = d; bi = i; } }); st.at = cum[bi]; }
  NAV = { p, coords, cum, total: cum[cum.length - 1], steps, along: 0, idx: 0 };
  for (const m of [map, tint]) {
    try {
      if (!m.getSource("nav-route")) {
        m.addSource("nav-route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addSource("nav-done", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({ id: "nav-done", type: "line", source: "nav-done", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": C.arc, "line-opacity": .3, "line-width": 5 } });
        m.addLayer({ id: "nav-casing", type: "line", source: "nav-route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": theme === "dark" ? "#0A0A0B" : "#FFFFFF", "line-width": 9 } });
        m.addLayer({ id: "nav-line", type: "line", source: "nav-route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": C.arc, "line-width": 5 } });
      } else { m.setPaintProperty("nav-line", "line-color", C.arc); m.setPaintProperty("nav-done", "line-color", C.arc); m.setPaintProperty("nav-casing", "line-color", theme === "dark" ? "#0A0A0B" : "#FFFFFF"); }
    } catch (e) {}
  }
  appEl.classList.add("nav"); $("#navTop").hidden = $("#navBottom").hidden = false;
  const img = firstImage(p); $("#navThumb").style.backgroundImage = img ? `url('${img}')` : "";
  $("#navSim").hidden = S.mode === "gps";
  const b = coords.reduce((bb, c) => bb.extend(c), new maplibregl.LngLatBounds(coords[0], coords[0]));
  map.fitBounds(b, { padding: { top: 190, bottom: 170, left: 50, right: 50 }, maxZoom: 17.2, duration: 900 });
  updNav(); vib(10);
}
function updNav() {
  if (!NAV) return;
  const { coords, cum, steps, p } = NAV, me = [S.me.lng, S.me.lat];
  let bi = NAV.idx, bd = Infinity;                       // nearest point on the route, never going backwards much
  for (let i = Math.max(0, NAV.idx - 3); i < coords.length; i++) { const d = llM(coords[i], me); if (d < bd) { bd = d; bi = i; } if (d > bd + 120) break; }
  NAV.idx = bi; const along = cum[bi], left = Math.max(0, NAV.total - along);
  const fc = arr => ({ type: "FeatureCollection", features: arr.length > 1 ? [{ type: "Feature", geometry: { type: "LineString", coordinates: arr } }] : [] });
  for (const m of [map, tint]) { try { m.getSource("nav-route").setData(fc([me, ...coords.slice(bi + 1)])); m.getSource("nav-done").setData(fc([...coords.slice(0, bi + 1), me])); } catch (e) {} }
  const next = steps.find(st => st.at > along + 4 && st.type !== "depart") || steps[steps.length - 1];
  const after = steps[steps.indexOf(next) + 1];
  const toNext = Math.max(0, next.at - along);
  $("#navDist").textContent = fmtD(Math.round(toNext / 5) * 5);
  $("#navInstr").textContent = stepText(next, p);
  const rot = next.type === "arrive" ? null : (M_ROT[next.mod || "straight"] ?? 0);
  $("#navArrow").classList.toggle("arrive", rot == null);
  $("#navArrow").style.setProperty("--rot", (rot || 0) + "deg");
  $("#navNext").textContent = after ? `then ${stepText(after, p)}` : "";
  $("#navNext").hidden = !after;
  const mins = Math.max(1, Math.round(left / 78)), at = new Date(Date.now() + left / 1.3 * 1000);
  $("#navEta").textContent = `${mins} min`;
  $("#navSub").textContent = `${fmtD(left)} · arrive ${at.getHours() % 12 || 12}:${String(at.getMinutes()).padStart(2, "0")} ${at.getHours() < 12 ? "am" : "pm"} · ${p.name}`;
  if (left < REACH * .6 && !NAV.arrived) { NAV.arrived = true; const pp = p; setTimeout(() => { endNav(); toast(`${pp.name} opened ●`); vib([20, 40, 20]); go("place", { pid: pp.id }); }, 600); }
}
function endNav() {
  if (NAV && NAV.sim) cancelAnimationFrame(NAV.sim);
  NAV = null; appEl.classList.remove("nav"); $("#navTop").hidden = $("#navBottom").hidden = true;
  for (const m of [map, tint]) { try { m.getSource("nav-route").setData({ type: "FeatureCollection", features: [] }); m.getSource("nav-done").setData({ type: "FeatureCollection", features: [] }); } catch (e) {} }
  save();
}
$("#navEnd").onclick = e => { e.stopPropagation(); vib(8); endNav(); };
$("#navSim").onclick = e => {                             // test mode: walk the route for you
  e.stopPropagation(); if (!NAV || NAV.sim) return; vib(8);
  const { coords, cum, total } = NAV, t0 = performance.now(), dur = Math.min(16000, Math.max(5000, total * 9)), a0 = cum[NAV.idx];
  map.easeTo({ zoom: 17.4, center: [S.me.lng, S.me.lat], duration: 600 });
  $("#navSim").textContent = "walking…";
  const stepF = now => {
    if (!NAV) return;
    const k = Math.min(1, (now - t0) / dur), want = a0 + (total - a0) * k;
    let i = 1; while (i < cum.length - 1 && cum[i] < want) i++;
    const seg = cum[i] - cum[i - 1] || 1, f = Math.max(0, Math.min(1, (want - cum[i - 1]) / seg));
    const ll = { lng: coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * f, lat: coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * f };
    setMe(ll, false); map.jumpTo({ center: [ll.lng, ll.lat] });
    if (k < 1 && NAV) NAV.sim = requestAnimationFrame(stepF);
  };
  avEl.classList.add("walking"); NAV.sim = requestAnimationFrame(stepF);
};

/* ---------------- back to me: when you've panned away, a tab pops out of the screen edge pointing at you ---------------- */
const locEl = document.createElement("button"); locEl.id = "meLocate"; locEl.setAttribute("aria-label", "back to my location");
locEl.innerHTML = `<span class="loc-in"><i class="loc-me"></i><span class="mono loc-d"></span><svg class="loc-ar" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.5 4.2 12.4 8l-3.9 3.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
mapEl.appendChild(locEl);
for (const ev of ["pointerdown", "mousedown", "touchstart", "dblclick"]) locEl.addEventListener(ev, e => e.stopPropagation(), { passive: true });
function updLocate() {
  const c = map.getCanvas(), w = c.clientWidth, h = c.clientHeight, base = mapEl.getBoundingClientRect();
  const mr = $("#mapUI .microrow"), dk = $("#dock");
  const T = Math.max(mr ? mr.getBoundingClientRect().bottom - base.top + 10 : 110, walkTag.getBoundingClientRect().bottom - base.top + 8), B = dk ? dk.getBoundingClientRect().top - base.top - 12 : h - 130;
  const p = map.project([S.me.lng, S.me.lat]);
  const off = map.getZoom() >= GLOBE_Z && !$("#dockPill").classList.contains("open") && (p.x < 0 || p.x > w || p.y < T || p.y > B);
  if (off !== locEl.classList.contains("show")) locEl.classList.toggle("show", off);
  if (!off) return;
  const { cx, cy } = circleBox(), dx = p.x - cx, dy = p.y - cy;
  let t = Infinity, side = "r";
  if (dx > 0 && (w - cx) / dx < t) { t = (w - cx) / dx; side = "r"; }
  if (dx < 0 && -cx / dx < t) { t = -cx / dx; side = "l"; }
  if (dy > 0 && (B - cy) / dy < t) { t = (B - cy) / dy; side = "b"; }
  if (dy < 0 && (T - cy) / dy < t) { t = (T - cy) / dy; side = "t"; }
  const ex = cx + dx * t, ey = cy + dy * t, pw = locEl.offsetWidth || 110, ph = locEl.offsetHeight || 36;
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  let x, y;
  if (side === "r") { x = w - pw; y = cl(ey - ph / 2, T, B - ph); }
  else if (side === "l") { x = 0; y = cl(ey - ph / 2, T, B - ph); }
  else { x = cl(ex - pw / 2, 12, w - pw - 12); y = side === "t" ? T : B - ph; }
  if (locEl.dataset.side !== side) locEl.dataset.side = side;
  locEl.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  locEl.querySelector(".loc-ar").style.transform = `rotate(${Math.atan2(dy, dx).toFixed(3)}rad)`;
  const m = dist(S.me, map.getCenter());
  locEl.querySelector(".loc-d").textContent = m >= 1000 ? (m / 1000).toFixed(1) + " km" : Math.round(m / 10) * 10 + " m";
}
locEl.onclick = e => { e.stopPropagation(); vib(8); map.flyTo({ center: [S.me.lng, S.me.lat], zoom: Math.max(map.getZoom(), 15.2), duration: 900, essential: true }); };
/* ---------------- intro: logo animation → sign in → map ---------------- */
function runIntro() {
  const el = $("#intro"), vid = $("#splashVid"), end = $("#splashEnd"), q = new URLSearchParams(location.search);
  if (q.get("skip") === "1" || !el) { el && el.remove(); introFinished(); return; }
  const t = theme === "light" ? "light" : "dark", si = $("#signin"), skip = $("#skipSplash");
  el.dataset.t = t; vid.src = `assets/intro-${t}.mp4?v=27`; end.src = `assets/intro-${t}-end.jpg?v=27`;
  el.appendChild(skip);                                                 // skip stays tappable through the hold
  let held = false, risen = false, timer = 0;
  function placeBrand() {                                               // the lockup sits exactly on the video's logo, still invisible
    const r = el.getBoundingClientRect(), W = r.width, H = r.height, k = Math.max(W / 540, H / 940);
    const ox = (W - 540 * k) / 2, oy = (H - 940 * k) / 2, b = $("#siBrand").style;
    b.setProperty("--cx", `${ox + 270.75 * k}px`); b.setProperty("--top", `${oy + 371.5 * k}px`); b.setProperty("--sz", `${162 * k}px`);
    si.hidden = false;
    const body = $(".si-body"), bt = body.getBoundingClientRect().top - r.top - 18;
    const sz = Math.max(64, Math.min(128, (bt - 120) / 1.25 * .62)), bh = sz * 1.25;
    b.setProperty("--upsz", `${sz}px`); b.setProperty("--uptop", `${Math.max(64, 56 + (bt - 56 - bh) * .46)}px`);
  }
  // hold on the video's own last frame (no swap), then the logo lifts off and the video fades under it while it moves
  const hold = () => { if (held) return; held = true; clearTimeout(timer); placeBrand(); timer = setTimeout(rise, 2000); };   // ~2 s on the logo
  function rise() { if (risen) return; risen = true; clearTimeout(timer); held = true;
    if (si.hidden) placeBrand(); void si.offsetWidth;
    el.classList.add("risen"); si.classList.add("up"); $("#splash").classList.add("gone"); }
  vid.addEventListener("ended", hold);
  vid.play().catch(() => { end.hidden = false; hold(); });             // autoplay refused (low-power mode): show the last frame instead
  setTimeout(() => { if (!held && vid.currentTime === 0) { end.hidden = false; hold(); } }, 4500);
  skip.onclick = e => { e.stopPropagation(); vib(6); rise(); };
  $$("#signin .si-btn").forEach(b => b.onclick = () => {
    if (el.classList.contains("busy")) return; el.classList.add("busy"); b.classList.add("loading"); vib(8);
    setTimeout(() => { toast(`signed in with ${b.dataset.p} · demo`); finish(); }, 900);
  });
  $("#skipSign").onclick = () => { vib(6); finish(); };
  function finish() { el.classList.add("out"); setTimeout(() => el.remove(), 650); introFinished(); }
}
/* ---------------- boot ---------------- */
{ const before = S.saved.length; S.saved = S.saved.filter(id => matById(id));
  if (S.saved.length < 5) { for (const m of SEED.materials) { if (S.saved.length >= 6) break; if (m.type === "photo" && /assets\/m\//.test(m.src) && !S.saved.includes(m.id) && hashNum(m.id) % 4 === 0) { S.saved.push(m.id); S.savedAt[m.id] = dateOf(m).getTime(); } } }
  if (S.saved.length !== before) save(); }
selPid = null; appEl.classList.toggle("orig", !!S.orig);
refresh();
if (S.mode === "gps") startGPS();
window.addEventListener("resize", () => map.resize());
runIntro();
/* screenshot mode: open straight into one screen so it can be captured for device renders */
(() => {
  const q = new URLSearchParams(location.search), shot = q.get("shot"); if (!shot) return;
  if (shot === "signin") return;                             // the intro handles itself
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const near = pid => { const p = placeById(pid); S.me = { lat: p.lat - 12 / 110540, lng: p.lng }; meMarker.setLngLat([S.me.lng, S.me.lat]); reach.setLatLng(S.me); refresh(); return p; };
  let ran = false;
  const run = async () => { if (ran) return; ran = true;
    map.stop(); stopSpin(false);
    const street = (ll, z = 15.6) => map.jumpTo({ center: [ll.lng, ll.lat], zoom: z });
    if (shot === "bare") { S.me = { lat: 36.3672, lng: 127.3866 }; refresh(); street(S.me, 16.1); }
    if (shot === "home") { S.me = { lat: 36.3652, lng: 127.3858 }; meMarker.setLngLat([S.me.lng, S.me.lat]); reach.setLatLng(S.me); refresh(); street(S.me, 15.5); }
    if (shot === "pin") { S.me = { lat: 36.3652, lng: 127.3858 }; meMarker.setLngLat([S.me.lng, S.me.lat]); reach.setLatLng(S.me); refresh(); street(S.me, 15.5); await wait(400); select("p05", true); }
    if (shot === "sheet") { S.me = { lat: 36.3652, lng: 127.3858 }; meMarker.setLngLat([S.me.lng, S.me.lat]); reach.setLatLng(S.me); refresh(); street(S.me, 15.3); await wait(400); toggleList(true); }
    if (shot === "nav") { S.me = { lat: 36.37262, lng: 127.38912 }; meMarker.setLngLat([S.me.lng, S.me.lat]); reach.setLatLng(S.me); refresh(); street(S.me, 15.8); await wait(300); startNav(placeById("p05")); }
    if (shot === "place") { const p = near("p12"); street(p, 16); go("place", { pid: "p12" }); }
    if (shot === "place-far") { S.me = { lat: 36.3652, lng: 127.3858 }; refresh(); go("place", { pid: "p09" }); }
    if (shot === "viewer") { near("p12"); const ms = matsOf(placeById("p12")); go("place", { pid: "p12" }); await wait(500); openViewer(ms.map(m => m.id), Math.max(0, ms.findIndex(m => m.src && /busk/.test(m.src))), null); }
    if (shot === "me") go("me");
    if (shot === "me-cal") { go("me"); await wait(900); meView = "calendar"; renderMe(0); await wait(200); const has = meItems().map(x => x.d).sort((a, b) => b - a)[0]; if (has) { meMonth = new Date(has.getFullYear(), has.getMonth(), 1); renderMe(0); } }
    if (shot === "ar") { const p = near("p03"); street(p, 16); go("ar", { pid: "p03" }); const fb = $("#arFallback"); fb.hidden = false; fb.style.backgroundImage = "url('assets/m/puddle2.jpg')"; }
    document.documentElement.dataset.ready = "1";
  };
  map.once("idle", run); setTimeout(run, 6000);
})();
window.__bubble = { go, S, openViewer, select, map, tint, syncTint, fxState: () => ({ FXP, WX }) };
})();
