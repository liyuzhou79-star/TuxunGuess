// 1.9.2 regression: reveal auto-zoom, upcoming dead-code removal,
// funnel practice/future isolation, skipped-dist average, row
// self-heal, games/streakBest counter self-heal.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.9.6<'), "footer version static 1.9.4");
assert(!html.includes("function ensureUpcoming"), "ensureUpcoming deleted");
assert(!html.includes("function upcomingGames"), "upcomingGames deleted");
assert(!html.includes("function saveUpcoming"), "saveUpcoming deleted");
assert(html.includes("Math.floor(standbyValidCount()/5)"),
  "web classic card reads standby runway");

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
    globalThis.__T192 = { VERSION, revealZoom192, stats, metaExtra150,
      histScan157, referencedQuestionIds };`, sandbox);
  return { T: sandbox.__T192, sandbox };
}
const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");

// --- reveal auto-zoom (400x500 viewport) ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  assert.strictEqual(T.VERSION, "1.9.6");
  // identical points (skip / perfect): street level cap
  assert.strictEqual(T.revealZoom192(0, 0, 400, 500, 2), 16);
  // ~10km apart at equator: spanX ~0.00025 of world -> zoom ~11
  const z10 = T.revealZoom192(0.00025, 0, 400, 500, 2);
  assert(z10 >= 10 && z10 <= 12, "close guess zooms in, got " + z10);
  // half the world apart: stays at world level
  assert.strictEqual(T.revealZoom192(0.5, 0.2, 400, 500, 2), 2);
  // player already at street level and points fit: keep level
  assert.strictEqual(T.revealZoom192(0.00001, 0, 400, 500, 16), 16);
  assert.strictEqual(T.revealZoom192(0, 0, 400, 500, 18), 18);
  // player zoomed to street but guess is a continent away: zoom out
  const zOut = T.revealZoom192(0.05, 0.02, 400, 500, 17);
  assert(zOut <= 5, "far guess zooms out to fit, got " + zOut);
  // invalid input: no zoom change
  assert.strictEqual(T.revealZoom192(NaN, 0, 400, 500, 2), null);
  assert.strictEqual(T.revealZoom192(0.1, 0, 0, 500, 2), null);
}

// --- stats anomaly recovery + isolation ---
{
  const today = dsOf(new Date());
  const future = dsOf(new Date(Date.now() + 86400000 * 30));
  const store = { tg_rewash160: "1",
    tg_upcoming: JSON.stringify([["mlylegacy192"]]),
    tg_stats02: JSON.stringify({
      games: 0, streakBest: 1,
      streakBests: { "global|standard": 7 },
      daily: {}, history: [
        { date: today, mode: "classic", total: 99999, n: 99, results: [
          { qid: "a", score: 5000, dist: 9000, countryOk: false },
          { qid: "b", score: 5000, dist: 0, countryOk: true, skipped: true },
          { qid: "c", score: 1234, dist: 10, countryOk: true, countryOnly: true },
          { qid: "d", score: 5000, dist: 10, countryOk: false, countryOnly: true },
          { qid: "e", score: 0, dist: 100, countryOk: true }] },
        { date: today, mode: "practice", total: 5000, n: 1, results: [
          { qid: "p", score: 5000, dist: 1, countryOk: true }] },
        { date: future, mode: "classic", total: 5000, n: 1, results: [
          { qid: "f", score: 5000, dist: 1, countryOk: true }] },
      ] }) };
  const { T } = boot(store, "");
  const s = T.stats();
  const rows = s.history[0].results;
  assert(rows[0].score < 100, "9000km cannot score 5000, got " + rows[0].score);
  assert.strictEqual(rows[1].score, 0, "skipped scores 0");
  assert.strictEqual(rows[1].dist, null, "skipped dist null");
  assert.strictEqual(rows[1].countryOk, false, "skipped countryOk false");
  assert.strictEqual(rows[2].score, 5000, "country-only ok = 5000");
  assert.strictEqual(rows[3].score, 0, "country-only wrong = 0");
  assert.strictEqual(s.history[0].n, 5, "n self-heals to row count");
  assert.strictEqual(s.history[0].total,
    rows.reduce((a, r) => a + r.score, 0), "total self-heals to row sum");
  assert.strictEqual(s.games, 1,
    "games raises to non-practice non-future history count");
  assert.strictEqual(s.streakBest, 7, "streakBest raises to variant best");
  // funnel: only the 5 classic rows, practice+future excluded
  const funnel = T.histScan157().funnel;
  assert.strictEqual(funnel.answered, 5, "funnel excludes practice/future");
  assert.strictEqual(funnel.ok, 2, "funnel ok counts classic only");
  // avg distance: skipped null must not count as 0km
  // dists counted: 9000, 10, 10, 100 -> avg 2280
  const ex = T.metaExtra150();
  assert.strictEqual(ex.avgKm, 2280, "avgKm ignores skipped null, got " + ex.avgKm);
  // legacy upcoming ids no longer keep pool questions alive
  assert(!T.referencedQuestionIds().has("mlylegacy192"),
    "legacy upcoming id not referenced");
}
console.log("PASS 192: reveal auto-zoom, upcoming removal, funnel/avg " +
  "isolation, row+counter self-heal");
process.exit(0);
