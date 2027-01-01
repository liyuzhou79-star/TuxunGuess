// 1.9.5 regression: session recovery self-heal (streak count/
// over from rows, finalPending consistency, mode caliber
// queue/results, place identity length), monotonic question
// clock, topic/place collection identity, stats caliber,
// map hint anomaly guard.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.9.6<'), "footer version static 1.9.5");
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
    globalThis.__T195 = { VERSION, stats, growthStats,
      collectionsMeta, collections, sanitizeImportedStats,
      sanitizeSession, sanitizePending, modeCap195, placeId195,
      clockNow195, elapsedSec, startClock, suspendClock,
      resumeClock, sanitizeResults,
      setClock195: v => { timerStart = v; elapsedBase = 0;
        suspendedAt = null; },
      getTimer195: () => timerStart };`, sandbox);
  return { T: sandbox.__T195, sandbox };
}
const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const row = (qid, score, dist, ok) =>
  ({ qid, score, dist, countryOk: ok, country: "法国", countryCode: "FR" });

// --- session recovery: streak self-heal + caliber + finalPending ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  assert.strictEqual(T.VERSION, "1.9.6");
  const ok = n => Array.from({ length: n }, (_, i) =>
    row("s" + i, 1000, 100, true));
  // drifted streak=999 / lost streakOver: rows say 3 ok + wrong
  let s = T.sanitizeSession({ mode: "streak", queueIds: ["a", "b"],
    idx: 0, streak: 999, streakOver: false,
    results: [...ok(3), row("w", 0, 9000, false)] });
  assert.strictEqual(s.streak, 3, "streak from rows, got " + s.streak);
  assert.strictEqual(s.streakOver, true, "dead streak stays dead");
  assert.strictEqual(s.finalPending, false,
    "no finalPending flag invented");
  // ghost streakOver on a live streak clears
  s = T.sanitizeSession({ mode: "streak", queueIds: ["a"],
    idx: 0, streak: 2, streakOver: true,
    streakEndReason: "猜错国家", results: ok(2) });
  assert.strictEqual(s.streakOver, false);
  assert.strictEqual(s.streakEndReason, "");
  // stray finalPending on unfinished classic does not book early
  s = T.sanitizeSession({ mode: "classic",
    queueIds: ["a", "b", "c", "d", "e"], idx: 2,
    finalPending: true, results: ok(2) });
  assert.strictEqual(s.finalPending, false);
  // real finished classic keeps finalPending
  s = T.sanitizeSession({ mode: "classic",
    queueIds: ["a", "b", "c", "d", "e"], idx: 5,
    finalPending: true, results: ok(5) });
  assert.strictEqual(s.finalPending, true);
  // over-caliber classic is drift, not truncated into a
  // comparable perfect game
  assert.strictEqual(T.sanitizeSession({ mode: "classic",
    queueIds: Array.from({ length: 100 }, (_, i) => "q" + i),
    idx: 100, finalPending: true, results: ok(100) }), null);
  // sprint clock only on sprint; qElapsed capped by its limit
  s = T.sanitizeSession({ mode: "classic", queueIds: ["a"],
    idx: 0, sprintUsed: 88, qElapsed: 9999,
    qRules: { timeLimit: 60, noMove: false,
      countryOnly: false, blinkStart: false }, results: [] });
  assert.strictEqual(s.sprintUsed, 0);
  assert.strictEqual(s.qElapsed, 60);
  // junk country code / pin clamp / place id length survives
  const placeId = T.placeId195("FR", "x".repeat(60));
  assert.strictEqual(placeId.length, 69);
  s = T.sanitizeSession({ mode: "collection",
    queueIds: ["a"], idx: 0, collectionId: placeId,
    countryCode: "FRANCE!!", pin: [89, 10], results: [] });
  assert.strictEqual(s.collectionId, placeId,
    "place identity not truncated at 40");
  assert.strictEqual(s.countryCode, "");
  assert.deepStrictEqual([...s.pin], [85, 10]);
  // pending verdict: pole guess clamps, junk qid rejected
  const pend = T.sanitizePending({ qid: "q1", guess: [89, 0],
    dist: 100, q: { id: "q1", country: "法国",
      country_code: "FR", lat: 48, lon: 2 } });
  assert.deepStrictEqual([...pend.guess], [85, 0]);
  assert.strictEqual(T.sanitizePending(
    { qid: "x".repeat(81), guess: [0, 0], dist: 1 }), null);
  assert.strictEqual(T.modeCap195("collection"), 10);
  assert.strictEqual(T.modeCap195("random"), 1);
}

// --- monotonic clock: wall-clock jumps do not move elapsed ---
{
  const { T, sandbox } = boot({ tg_rewash160: "1" }, "");
  let mono = 100000;
  sandbox.performance.now = () => mono;
  T.setClock195(null);
  T.startClock();
  mono += 5000;
  assert.strictEqual(Math.round(T.elapsedSec()), 5);
  T.suspendClock();
  mono += 60000; // background span never counts
  assert.strictEqual(Math.round(T.elapsedSec()), 5);
  T.resumeClock();
  mono += 2000;
  assert.strictEqual(Math.round(T.elapsedSec()), 7);
}

// --- topic/place identity + stats caliber ---
{
  const today = dsOf(new Date());
  const rows = n => Array.from({ length: n }, (_, i) =>
    row("q" + i, 5000, 0, true));
  const store = { tg_rewash160: "1",
    tg_collections: JSON.stringify([
      { id: "topic:urban", name: "冒充专题", qids: ["a"] },
      { id: "place:FR:巴黎", name: "冒充地点", qids: ["b"] }]),
    tg_stats02: JSON.stringify({ games: 0, streakBest: 0,
      daily: { [today]: { total: 25000, results: rows(100) } },
      history: [
        { date: today, mode: "collection",
          collectionId: "place:FR:" + "x".repeat(60),
          total: 500000, n: 100, results: rows(100) },
        { date: today, mode: "classic", total: 500000, n: 100,
          results: rows(100) } ] }) };
  const { T } = boot(store, "");
  const cols = T.collections();
  assert(!cols[0].id.startsWith("topic:"),
    "custom list cannot impersonate a topic: " + cols[0].id);
  assert(!cols[1].id.startsWith("place:"),
    "custom list cannot impersonate a place: " + cols[1].id);
  const s = T.stats();
  assert.strictEqual(s.daily[today].total, 0,
    "over-caliber daily keeps day, no record");
  assert.strictEqual(s.history[0].results, undefined,
    "over-caliber history drops rows, keeps n evidence");
  assert.strictEqual(s.history[0].n, 100);
  assert.strictEqual(s.history[0].collectionId.length, 69,
    "place:CC:name survives history (was 64)");
  assert.strictEqual(s.history[1].n, 100);
  const imp = T.sanitizeImportedStats({ history: [
    { date: today, mode: "sprint", total: 500000, n: 100,
      results: rows(100) } ],
    daily: { [today]: { total: 25000, results: rows(50) } } });
  assert.strictEqual(imp.history[0].results, undefined);
  assert.strictEqual(imp.history[0].n, 100);
  assert.strictEqual(imp.daily[today].total, 0);
  // same-named places in two countries are distinct lists
  assert.notStrictEqual(T.placeId195("FR", "圣路易"),
    T.placeId195("US", "圣路易"));
}

// --- map hint anomaly: rKm<=0 cannot NaN the map zoom ---
{
  assert(html.includes("rKm=clamp(rKm,1,20000)"),
    "hint radius guard in source");
  assert(html.includes("clockNow195()"),
    "monotonic clock in source");
}
console.log("PASS 195: session self-heal/caliber, monotonic " +
  "clock, topic/place identity, stats caliber, map guard");
process.exit(0);
