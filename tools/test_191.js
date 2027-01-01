// 1.9.1 regression: standby temporary-invalid keep + ready-games
// runway, corrupt favorites/collections/frozen quarantine,
// overwrite-import standby clear, merge games practice exclusion,
// stats practice isolation, blink-refresh armed clock guard.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.9.6<'), "footer version static 1.9.4");
assert(html.includes('Math.floor(standbyValidCount(_hasTok154,_today154)/5)'),
  "readyGames150 derives from standby runway, not the dead upcoming store");
assert(html.includes('if(panoPhase!=="armed")startClock();'),
  "blink refresh must not start the clock before the flash");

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

function boot(store, token) {
  const els = {}, events = [];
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
      getItem: k => store[k] ?? null,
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
    cachePath: () => "", mapillaryToken: () => token || "" };
  sandbox.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(questionsJs, sandbox);
  vm.runInContext(script + `
    globalThis.__T191 = { VERSION, Q, standbyValidQs, standbyIds,
      saveStandbyIds, favorites, collections, frozen145,
      metaExtra150, stats, qMutated };`, sandbox);
  return { T: sandbox.__T191, sandbox };
}
const tick = ms => new Promise(r => setTimeout(r, ms));
const mkQ = (id, lat, lon, code, quality) => ({ id, imgId: id.slice(3),
  lat, lon, country: code, country_cn: code, country_code: code,
  author: "a", heading: 10, year: 2024, w: 3000, h: 1500,
  remote: "https://images.mapillary.com/hd.jpg",
  remoteLow: "https://images.mapillary.com/low.jpg",
  seq: "seq-" + id, quality });

(async () => {
  // --- standby: temporary invalid kept, permanent dropped ---
  const store = { tg_rewash160: "1",
    tg_recent: JSON.stringify(["recent191"]),
    tg_recent_snap: JSON.stringify([{ id: "recent191", seq: "seq-recent",
      lat: 48.86, lon: 2.36 }]),
    tg_encounters: JSON.stringify({ v: 1,
      counts: { mlyenc191: [1, 1000] } }),
    tg_standby: JSON.stringify(
      ["mlyok191", "mlynear191", "mlylow191", "mlyenc191", "mlygone191"]) };
  const { T } = boot(store, "tok191");
  assert.strictEqual(T.VERSION, "1.9.6");
  T.Q.push(mkQ("mlyok191", 48.85, 2.35, "FR", 0.9));
  T.Q.push(mkQ("mlynear191", 48.86, 2.36, "FR", 0.9)); // same street as recent
  T.Q.push(mkQ("mlylow191", 52.52, 13.40, "DE", 0.5)); // quality<60 intrinsic
  T.Q.push(mkQ("mlyenc191", 40.42, -3.70, "ES", 0.9)); // encountered
  T.qMutated();
  // boot emitMeta already pruned standby against the pre-push pool;
  // restore the ids now that the questions exist
  T.saveStandbyIds(["mlyok191", "mlynear191", "mlylow191", "mlyenc191", "mlygone191"]);
  const out = T.standbyValidQs();
  assert.strictEqual(out.map(q => q.id).join(","), "mlyok191",
    "only the currently-valid standby question is served");
  assert.strictEqual(JSON.parse(store.tg_standby).join(","),
    "mlyok191",
    "same-street-as-recent is an encountered street: dropped with low-quality/encountered/gone");

  // disabled-country standby is kept too (filter toggle must not drain)
  const store1b = { tg_rewash160: "1",
    tg_filter: JSON.stringify({ disabled: ["FR"], googleOnly: false, balancer: true }),
    tg_standby: JSON.stringify(["mlyok191"]) };
  const b1b = boot(store1b, "tok191");
  b1b.T.Q.push(mkQ("mlyok191", 48.85, 2.35, "FR", 0.9));
  b1b.T.qMutated();
  b1b.T.saveStandbyIds(["mlyok191"]);
  assert.strictEqual(b1b.T.standbyValidQs().length, 0,
    "disabled country not served");
  assert.strictEqual(JSON.parse(store1b.tg_standby).join(","), "mlyok191",
    "disabled-country standby id kept, not deleted");

  // token transiently absent must not drain official standby
  const store1c = { tg_rewash160: "1",
    tg_standby: JSON.stringify(["mlyok191"]) };
  const b1c = boot(store1c, "");
  b1c.T.Q.push(mkQ("mlyok191", 48.85, 2.35, "FR", 0.9));
  b1c.T.qMutated();
  b1c.T.saveStandbyIds(["mlyok191"]);
  assert.strictEqual(b1c.T.standbyValidQs().length, 0,
    "no token: official standby not served");
  assert.strictEqual(JSON.parse(store1c.tg_standby).join(","), "mlyok191",
    "no token: standby id kept for when the token returns");

  // --- corrupt small stores quarantined before fallback overwrite ---
  const store2 = { tg_rewash160: "1",
    tg_favorites: "[corrupt fav", tg_collections: "{corrupt col",
    tg_daily_frozen: "{corrupt frozen", tg_standby: "[corrupt sb" };
  const b2 = boot(store2, "");
  b2.T.favorites(); b2.T.collections(); b2.T.frozen145(); b2.T.standbyIds();
  assert.strictEqual(store2["tg_quarantine180_tg_favorites"], "[corrupt fav");
  assert.strictEqual(store2["tg_quarantine180_tg_collections"], "{corrupt col");
  assert.strictEqual(store2["tg_quarantine180_tg_daily_frozen"], "{corrupt frozen");
  assert.strictEqual(store2["tg_quarantine180_tg_standby"], "[corrupt sb");

  // --- stats practice isolation (metaExtra150) ---
  const today = new Date();
  const ds = today.getFullYear() + "-" +
    String(today.getMonth() + 1).padStart(2, "0") + "-" +
    String(today.getDate()).padStart(2, "0");
  const store3 = { tg_rewash160: "1", tg_stats02: JSON.stringify({
    games: 1, streakBest: 0, daily: {}, history: [
      { date: ds, mode: "classic", total: 10000, n: 2, results: [
        { qid: "a", score: 5000, dist: 10, countryOk: true },
        { qid: "b", score: 5000, dist: 30, countryOk: true }] },
      { date: ds, mode: "practice", total: 0, n: 1, results: [
        { qid: "c", score: 0, dist: 9000, countryOk: false }] },
    ] }) };
  const b3 = boot(store3, "");
  const ex = b3.T.metaExtra150();
  assert.strictEqual(ex.judged, 2, "practice rows excluded from judged");
  assert.strictEqual(ex.rate, 100, "practice miss must not drag country rate");
  assert.strictEqual(ex.avgKm, 20, "practice distance excluded from average");

  // --- import: merge games excludes practice; overwrite clears standby ---
  const imp = { app: "TuxunGuess", kind: "tuxunguess-export", schema: 1,
    stats: { games: 0, streakBest: 0, daily: {}, history: [
      { date: ds, mode: "classic", total: 5000, n: 1, results: [
        { qid: "x1", score: 5000, dist: 5, countryOk: true }] },
      { date: ds, mode: "practice", total: 5000, n: 1, results: [
        { qid: "x2", score: 5000, dist: 5, countryOk: true }] },
    ] }, favorites: [], collections: [] };
  const store4 = { tg_rewash160: "1", tg_standby: JSON.stringify(["mlyok191"]) };
  const b4 = boot(store4, "");
  b4.sandbox.tgImportPreview(JSON.stringify(imp));
  b4.sandbox.tgImportApply("merge");
  await tick(30);
  assert.strictEqual(b4.T.stats().games, 1,
    "merged practice history must not inflate games counter");
  b4.sandbox.tgImportPreview(JSON.stringify(imp));
  b4.sandbox.tgImportApply("overwrite");
  await tick(30);
  assert.strictEqual(store4.tg_standby, undefined,
    "overwrite import clears the old profile standby");

  console.log("PASS 191: standby keep/evict-ready, quarantine spread, " +
    "stats+import practice isolation, overwrite standby clear, blink clock guard");
  process.exit(0);
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
