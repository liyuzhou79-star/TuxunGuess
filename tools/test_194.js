// 1.9.4 regression: native collections row data (plays/first/best
// already in meta, smali append checked by patch script), streak
// evidence self-heal + canonical variant keys (80-country key is
// 255 chars, old 200 cap truncated it dead), classic/sprint
// record caliber, sprint-summary/variant mode gates, draw /
// street / map anomaly caps (bank attempt, cache stats, funnel
// total, encounter clocks, tile config boot sanitize).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.9.6<'), "footer version static 1.9.4");
assert(html.includes('const-string') === false, "no smali in html");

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
    globalThis.__T194 = { VERSION, stats, growthStats,
      collectionsMeta, sanitizeImportedStats, variantKeyOk194,
      sanitizeBankAttempt144, sanitizeCacheStats145,
      sanitizeEncounters, sanitizeEncounterStreets,
      sanitizeTileConfig, recordFunnel, sampleFunnel };`, sandbox);
  return { T: sandbox.__T194, sandbox };
}
const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const row = (qid, score, dist, ok) =>
  ({ qid, score, dist, countryOk: ok, country: "法国", countryCode: "FR" });
const codes80 = [];
for (let i = 0; i < 80; i++)
  codes80.push(String.fromCharCode(65 + Math.floor(i / 26)) +
    String.fromCharCode(65 + (i % 26)));
const key80 = "custom:" + codes80.join(",") + "|standard";
assert.strictEqual(key80.length, 255, "80-country key length");

// --- streak evidence self-heal + canonical variant keys ---
{
  const today = dsOf(new Date());
  const future = dsOf(new Date(Date.now() + 86400000 * 30));
  const okRows = n => Array.from({ length: n }, (_, i) =>
    row("s" + i, 1000, 100, true));
  const store = { tg_rewash160: "1",
    tg_stats02: JSON.stringify({
      games: 0, streakBest: 2,
      streakBests: { "global|standard": 2, "junk|standard": 99,
        "custom:FR,FR|easy": 50, [key80]: 7 },
      daily: {}, history: [
        // global run 5 then wrong: leading run only
        { date: today, mode: "streak", variant: "global|standard",
          total: 6000, n: 6,
          results: [...okRows(5), row("w", 0, 9000, false),
            row("after", 1000, 100, true)] },
        // legacy no-variant row: global-standard evidence 3
        { date: today, mode: "streak", total: 3000, n: 3,
          results: okRows(3) },
        // custom variant evidence raises only its own best
        { date: today, mode: "streak", variant: "custom:FR,JP|hard",
          total: 4000, n: 4, results: okRows(4) },
        // future streak must not count yet
        { date: future, mode: "streak", variant: "global|standard",
          total: 9000, n: 9, results: okRows(9) },
        // junk variant never feeds legacy best
        { date: today, mode: "streak", variant: "hacked",
          total: 8000, n: 8, results: okRows(8) },
        // variant/sprint fields on wrong modes are dropped
        { date: today, mode: "classic", variant: "global|standard",
          sprint: { answered: 99, usedSec: 10, avgSec: 1,
            bestCountryRun: 99 },
          total: 5000, n: 1, results: [row("c", 5000, 0, true)] },
        // sprint summary capped to its 3 rows / 10 max
        { date: today, mode: "sprint",
          sprint: { answered: 99, usedSec: 999, avgSec: 999,
            bestCountryRun: 99 },
          total: 3000, n: 3, results: okRows(3) },
      ] }) };
  const { T } = boot(store, "");
  assert.strictEqual(T.VERSION, "1.9.6");
  const s = T.stats();
  assert.strictEqual(s.streakBest, 5,
    "streakBest self-heals from leading run, got " + s.streakBest);
  assert.strictEqual(s.streakBests["global|standard"], 5);
  assert.strictEqual(s.streakBests["custom:FR,JP|hard"], 4,
    "per-variant evidence");
  assert.strictEqual(s.streakBests[key80], 7,
    "255-char variant key survives (was truncated at 200)");
  assert(!("junk|standard" in s.streakBests), "junk key dropped");
  assert(!("custom:FR,FR|easy" in s.streakBests),
    "non-canonical duplicate-code key dropped");
  const classic = s.history.find(h => h.mode === "classic");
  assert(!("variant" in classic) && !("sprint" in classic),
    "variant/sprint dropped off their modes");
  const sprint = s.history.find(h => h.mode === "sprint");
  assert.deepStrictEqual({ ...sprint.sprint },
    { answered: 3, usedSec: 90, avgSec: 90, bestCountryRun: 3 },
    "sprint summary capped: " + JSON.stringify(sprint.sprint));
  assert.strictEqual(T.variantKeyOk194("global|easy"), true);
  assert.strictEqual(T.variantKeyOk194("custom:JP,FR|easy"), false,
    "unsorted custom key is not canonical");
  assert.strictEqual(T.variantKeyOk194(key80), true);
}

// --- classic/sprint record caliber ---
{
  const today = dsOf(new Date());
  const rows = n => Array.from({ length: n }, (_, i) =>
    row("q" + i, 5000, 0, true));
  const store = { tg_rewash160: "1",
    tg_stats02: JSON.stringify({ games: 0, streakBest: 0,
      daily: {}, history: [
        // drifted 100-row classic/sprint must not set records
        { date: today, mode: "classic", total: 500000, n: 100,
          results: rows(100) },
        { date: today, mode: "sprint", total: 500000, n: 100,
          results: rows(100) },
        // comparable games set the records
        { date: today, mode: "classic", total: 20000, n: 5,
          results: rows(4).concat([row("x", 0, 20000, false)]) },
        { date: today, mode: "sprint", total: 30000, n: 10,
          results: rows(6).concat(rows(4).map(r =>
            ({ ...r, score: 0, dist: 20000, countryOk: false }))) },
        // short classic is not comparable
        { date: today, mode: "classic", total: 15000, n: 3,
          results: rows(3) },
      ] }) };
  const { T } = boot(store, "");
  const rec = T.growthStats().records;
  assert.strictEqual(rec.classicBest, 20000,
    "classicBest 5q only, got " + rec.classicBest);
  assert.strictEqual(rec.sprintBest, 30000,
    "sprintBest <=10q only, got " + rec.sprintBest);
}

// --- import gates + draw/street/map anomaly caps ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const today = dsOf(new Date());
  const imp = T.sanitizeImportedStats({
    streakBests: { [key80]: 9, "junk": 99 },
    history: [
      { date: today, mode: "classic", variant: "global|standard",
        sprint: { answered: 5 }, total: 100, n: 1,
        results: [row("a", 100, 100, true)] },
      { date: today, mode: "sprint",
        sprint: { answered: 0, usedSec: 5, avgSec: 50,
          bestCountryRun: 3 },
        total: 0, n: 1,
        results: [{ ...row("b", 0, null, false), skipped: true }] },
    ] });
  assert.strictEqual(imp.streakBests[key80], 9, "import keeps long key");
  assert(!("junk" in imp.streakBests), "import drops junk key");
  assert(!("variant" in imp.history[0]) &&
    !("sprint" in imp.history[0]), "import mode gates");
  assert.strictEqual(imp.history[1].sprint.avgSec, 0,
    "no answers, no fake average");
  assert.strictEqual(imp.history[1].sprint.bestCountryRun, 0);

  const bank = T.sanitizeBankAttempt144({ FR: {
    at: 1e15, added: 1e9, after: -5, next: -9 } });
  assert.strictEqual(bank.FR.at, 4102444800000);
  assert.strictEqual(bank.FR.added, 100000);
  assert.strictEqual(bank.FR.after, 0);
  assert.strictEqual(bank.FR.next, 0);
  assert.deepStrictEqual({ ...T.sanitizeCacheStats145(
    { hit: 1e9, miss: -1 }) }, { hit: 1000000, miss: 0 });
  const enc = T.sanitizeEncounters({ q1: [5, 1e15] });
  assert.strictEqual(enc.q1[1], 4102444800000);
  const streets = T.sanitizeEncounterStreets(
    [{ id: "q1", lat: 1, lon: 2, at: -50 }]);
  assert.strictEqual(streets[0].at, 0);

  const tile = T.sanitizeTileConfig({ id: "hacked-source",
    customTpl: "x".repeat(5000), tomtomKey: "k".repeat(5000) });
  assert.strictEqual(tile.id, "esri-street",
    "unknown tile id falls back, not shown as selected");
  assert.strictEqual(tile.customTpl.length, 500);
  assert.strictEqual(tile.tomtomKey.length, 500);
  assert.strictEqual(T.sanitizeTileConfig({ id: "osm" }).id, "osm");
  assert.strictEqual(
    T.sanitizeTileConfig({ id: "carto-voyager" }).id,
    "carto-voyager", "legacy dead preset still migrates after");

  T.recordFunnel({ at: Date.now(), anchors: 900000, tries: 1 });
  T.recordFunnel({ at: Date.now(), anchors: 900000, tries: 1 });
  assert.strictEqual(T.sampleFunnel().total.anchors, 1000000,
    "funnel total capped in memory, not only on reload");
}
console.log("PASS 194: collections row data, streak evidence " +
  "self-heal, canonical variant keys, classic/sprint record " +
  "caliber, mode gates, draw/street/map anomaly caps");
process.exit(0);
