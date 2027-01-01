// 1.9.0 regression: funnel empty-box, preview rendition split,
// pool remoteLow + deferred index seed, tile probe maxZ,
// corrupt-store quarantine spread, geo-band trim.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.9.6<'), "footer version static 1.9.4");

function makeEl(id) {
  const el = { id, style: {}, children: [], className: "", textContent: "", innerHTML: "",
    disabled: false, dataset: {}, clientWidth: 400, clientHeight: 500, width: 0, height: 0,
    value: "", _cls: new Set(),
    classList: { add(c){this._o._cls.add(c)}, remove(c){this._o._cls.delete(c)},
      toggle(c){this._o._cls.has(c)?this._o._cls.delete(c):this._o._cls.add(c)},
      contains(c){return this._o._cls.has(c)} },
    addEventListener() {}, setPointerCapture() {}, select() {},
    getContext(kind) { return kind === "webgl" ? glStub : ctx2d; } };
  el.classList._o = el; return el;
}
const glStub = new Proxy({}, { get(t, k) {
  if (k === "drawArrays" || k === "clear") return () => {};
  if (k === "getUniformLocation" || k === "getAttribLocation") return () => 0;
  if (k === "createShader" || k === "createProgram" || k === "createBuffer" || k === "createTexture")
    return () => ({});
  return typeof k === "string" && /^[A-Z_]+$/.test(k) ? 1 : () => {};
} });
const ctx2d = new Proxy({}, { get(t, k) {
  if (k === "measureText") return () => ({ width: 10 });
  return () => {};
}, set() { return true; } });

function boot(store, events) {
  const els = {}, reads = {};
  class FakeImage {
    constructor() { this.complete = false; this.naturalWidth = 0; this.dataset = {}; }
    set src(v) { this._src = v; this.complete = true; this.naturalWidth = 256;
      if (this.onload) setTimeout(() => this.onload(), 0); }
    get src() { return this._src; }
    removeAttribute() { this._src = ""; }
  }
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    Math, JSON, Map, Set, Promise, URL,
    performance: { now: () => Date.now() }, devicePixelRatio: 2,
    localStorage: {
      getItem: k => { reads[k] = (reads[k] || 0) + 1; return store[k] ?? null; },
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; },
      get length() { return Object.keys(store).length; },
      key: i => Object.keys(store)[i] ?? null,
    },
    document: { getElementById: id => els[id] || (els[id] = makeEl(id)),
      querySelectorAll: () => [], addEventListener: () => {}, hidden: false },
    Image: FakeImage, requestAnimationFrame: () => {}, confirm: () => true,
    navigator: {}, atob: s => Buffer.from(s, "base64").toString("binary"),
    escape, unescape, decodeURIComponent,
  };
  sandbox.window = sandbox;
  sandbox.TGNative = { onEvent: s => events.push(s),
    cachePath: () => "", mapillaryToken: () => "" };
  sandbox.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(questionsJs, sandbox);
  vm.runInContext(script + `
    globalThis.__T190 = { VERSION, Q, recordFunnel, sampleFunnel,
      previewAlt190, poolItems168, loadOfficialPool, recentIds,
      encounterLedger, indexEntries, indexAux, bestTile, tileCache,
      offlineGeo, sanitizeCache145,
      get indexCache190(){ return _indexCache; },
      get pendingSeed190(){ return _pendingIndexSeed190; },
      get geoBands190(){ return _geoBands170; },
      setTile190(id,src,fb){ tileConfig.id=id; tileSrc=src;
        tileFallbackAt=fb; _probeAt150=0; } };`, sandbox);
  return { T: sandbox.__T190, reads, sandbox };
}
const tick = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  // --- funnel empty box + peak max + preview alt split (sync) ---
  const store = { tg_rewash160: "1" };
  const { T, sandbox } = boot(store, []);
  assert.strictEqual(T.VERSION, "1.9.6");
  T.recordFunnel({ at: 1000, anchors: 12, tries: 20, httpReq: 20,
    added: 3, concPeak166: 12, concTarget166: 12, ms: 5000 });
  T.recordFunnel({ at: 2000, anchors: 0, tries: 0, httpReq: 0, ms: 3 });
  let f = T.sampleFunnel();
  assert.strictEqual(f.last.anchors, 12, "empty round must not overwrite last funnel");
  assert.strictEqual(f.total.anchors, 12, "empty round must not pollute total");
  T.recordFunnel({ at: 3000, anchors: 4, tries: 4, httpReq: 4,
    added: 1, concPeak166: 4, concTarget166: 4, ms: 900 });
  f = T.sampleFunnel();
  assert.strictEqual(f.total.anchors, 16, "anchors sum");
  assert.strictEqual(f.total.concPeak166, 12, "peak is max, not sum");
  assert.strictEqual(f.total.ms, 5900, "ms sums");
  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(T.sanitizeCache145("tg_sample_funnel", { last: "x", total: { anchors: "9" } }))),
    { last: null, total: Object.assign({ at: 0 }, Object.fromEntries(
      ["anchors","ok","fail","returned","small","aspect","quality","seq","date","author","geo","far","near","dup","added","tries","empty","geoOff","geoOn","ms","httpReq","httpOk","httpNet","httpAuth","httpRate","httpApi","staleAbort","preSel","coordBad","dupExact","dupRecent","dupMet","dupBalancer","geoCache","geoShare","geoNone","geoNonGoogle","geoFilter","geoForce","geoCountries","geoSkipHarvest","dupIndex","concPeak166","concTarget166","concBackoff166","lockSkip166","produced166"].map(k => [k, 0]))) },
    "funnel shape gate sanitizes wrong-shape box");

  assert.strictEqual(T.previewAlt190("https://x/1024px-a.jpg", true),
    "https://x/512px-a.jpg", "timeout -> smaller rendition");
  assert.strictEqual(T.previewAlt190("https://x/1024px-a.jpg", false),
    "https://x/2048px-a.jpg", "error -> larger rendition");
  assert.strictEqual(T.previewAlt190("https://x/2048px-a.jpg", true),
    "https://x/1024px-a.jpg");
  assert.strictEqual(T.previewAlt190("https://images.mapillary.com/thumb.jpg", true), "",
    "no derivable rendition -> no guess");

  // --- pool remoteLow persist + deferred index seed (still sync:
  // deferred count slices have not run, index must stay unloaded) ---
  assert.strictEqual(T.indexCache190, null, "index deferred at boot");
  T.Q.push({ id: "mlyseed190", imgId: "seed190", lat: 48.85, lon: 2.35,
    country: "France", country_cn: "法国", country_code: "FR",
    author: "a", heading: 10, year: 2024, w: 3000, h: 1500,
    remote: "https://images.mapillary.com/hd.jpg",
    remoteLow: "https://images.mapillary.com/low.jpg",
    seq: "seq190", quality: 0.9 });
  const built = T.poolItems168();
  const item = built.items.find(i => i.id === "mlyseed190");
  assert(item, "pool item built");
  assert.strictEqual(item.remoteLow, "https://images.mapillary.com/low.jpg",
    "remoteLow persists into pool save");
  assert.strictEqual(T.indexCache190, null,
    "pool save must not force the deferred index parse");
  assert(T.pendingSeed190 && T.pendingSeed190.length >= 1,
    "index seed parked while table unloaded");
  const entries = T.indexEntries();
  assert.strictEqual(T.pendingSeed190, null, "seed flushed on index load");
  assert(T.indexAux().seen.has("seed190"), "parked seed landed in index");
  assert(entries.some(e => e[0] === "seed190"));

  // --- tile probe maxZ ---
  T.setTile190("openfreemap", "esri-street", Date.now() - 20000);
  T.bestTile(18, 100000, 100000, 10);
  assert(![...T.tileCache.keys()].some(k => k.startsWith("openfreemap|")),
    "no probe tile past preferred source maxZ");
  T.setTile190("openfreemap", "esri-street", Date.now() - 20000);
  T.bestTile(6, 32, 22, 10);
  assert([...T.tileCache.keys()].some(k => k.startsWith("openfreemap|")),
    "probe tile at legal zoom still fires");

  // --- geo-band trim ---
  assert(T.offlineGeo(48.85, 2.35), "offline geo hit");
  assert(T.geoBands190, "bands built");
  sandbox.tgTrimMemory();
  assert.strictEqual(T.geoBands190, null, "trim drops lat-band index");
  assert(T.offlineGeo(48.85, 2.35), "offline geo rebuilds after trim");

  // --- corrupt-store quarantine spread ---
  const store2 = { tg_rewash160: "1",
    tg_official_pool: "{corrupt pool", tg_recent: "[corrupt",
    tg_encounters: "{corrupt enc", tg_sample_funnel: "{corrupt funnel",
    tg_session02: JSON.stringify({ mode: "nope", queueIds: ["x"] }) };
  const b2 = boot(store2, []);
  await tick(30);
  b2.T.loadOfficialPool(); b2.T.recentIds();
  b2.T.encounterLedger(); b2.T.sampleFunnel();
  assert.strictEqual(store2["tg_quarantine180_tg_official_pool"], "{corrupt pool");
  assert.strictEqual(store2["tg_quarantine180_tg_recent"], "[corrupt");
  assert.strictEqual(store2["tg_quarantine180_tg_encounters"], "{corrupt enc");
  assert.strictEqual(store2["tg_quarantine180_tg_sample_funnel"], "{corrupt funnel");
  assert(store2["tg_quarantine180_tg_session02"].includes('"nope"'),
    "unusable-shape session quarantined before self-heal delete");
  assert.strictEqual(store2.tg_session02, undefined, "session self-healed");

  console.log("PASS 190: funnel empty-box/peak, preview alt split, " +
    "pool remoteLow + deferred seed, probe maxZ, quarantine spread, geo trim");
  process.exit(0);
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
