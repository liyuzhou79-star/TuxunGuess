// 1.9.6 regression: live-draw kill recovery (drawing
// placeholder, stream expected caliber, idx/results,
// country refill identity), daily freeze clock/tz window
// + frozen table gate, wrongBook/atlas duplicate caliber.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.9.6<'), "footer version static 1.9.6");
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
    globalThis.__T196 = { VERSION, stats, sanitizeSession,
      sanitizeResults, sanitizeImportedStats, dailyQueue,
      frozen145, cleanFrozen196, wrongBook, atlasStats,
      standbyReservedIds, dateShift, todayStr };`, sandbox);
  return { T: sandbox.__T196, sandbox };
}
const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const row = (qid, score, dist, ok) =>
  ({ qid, score, dist, countryOk: ok, country: "法国", countryCode: "FR" });


// --- live-draw kill recovery ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  assert.strictEqual(T.VERSION, "1.9.6");
  // killed before first round landed: empty queue, 5 owed
  let s = T.sanitizeSession({ mode: "classic", queue: [],
    queueIds: [], idx: 0, streamExpected: 5, results: [] });
  assert(s, "drawing placeholder survives");
  assert.strictEqual(s.streamExpected, 5);
  // drifted expected=2 with 3 arrived: still owes the full 5
  s = T.sanitizeSession({ mode: "classic",
    queueIds: ["a", "b", "c"], idx: 1, streamExpected: 2,
    results: [row("a", 1000, 100, true)] });
  assert.strictEqual(s.streamExpected, 5);
  // idx behind booked rows: no replay of answered questions
  s = T.sanitizeSession({ mode: "classic",
    queueIds: ["a", "b", "c", "d", "e"], idx: 0,
    results: [row("a", 1000, 100, true),
      row("b", 1000, 100, true)] });
  assert.strictEqual(s.idx, 2, "idx rebased past rows, got " + s.idx);
  // streak ahead-queue keeps idx 0 with many rows behind
  s = T.sanitizeSession({ mode: "streak", queueIds: ["x"],
    idx: 0, streak: 3,
    results: [row("a", 1000, 100, true),
      row("b", 1000, 100, true), row("c", 1000, 100, true)] });
  assert.strictEqual(s.idx, 0);
  // country identity derived from rows when session code junk
  s = T.sanitizeSession({ mode: "country", queueIds: ["a"],
    idx: 1, streamExpected: 5, countryCode: "FRANCE!!",
    results: [row("a", 1000, 100, true)] });
  assert.strictEqual(s.countryCode, "FR");
  // placeholder save + resume-card source markers in code
  assert(html.includes("kill-during-draw placeholder"));
  assert(html.includes("drawing placeholder: 5 owed"));
}

// --- daily freeze clock/tz window + table gate ---
{
  const today = dsOf(new Date());
  const yday = (() => { const d = new Date();
    d.setDate(d.getDate() - 1); return dsOf(d); })();
  const far = (() => { const d = new Date();
    d.setDate(d.getDate() + 30); return dsOf(d); })();
  const old = (() => { const d = new Date();
    d.setDate(d.getDate() - 30); return dsOf(d); })();
  // table gate: junk keys/values/dup ids dropped, cap 5
  const clean = boot({ tg_rewash160: "1" }, "").T.cleanFrozen196({
    [today + "|mirror"]: ["a", "a", "b", "c", "d", "e", "f"],
    [today + "|bogus"]: ["x"], "junk": ["y"],
    "2026-02-31|mirror": ["z"],
    [today + "|official"]: "notarray" });
  assert.deepStrictEqual([...clean[today + "|mirror"]],
    ["a", "b", "c", "d", "e"]);
  assert.strictEqual(Object.keys(clean).length, 1);
  // clock pushed a day forward then corrected back: today's
  // frozen set must survive the tomorrow dailyQueue prune,
  // far-future peeked set and ancient set are dropped
  const store = { tg_rewash160: "1",
    tg_daily_frozen: JSON.stringify({
      [today + "|mirror"]: ["keep1"],
      [far + "|mirror"]: ["peek1"],
      [old + "|mirror"]: ["old1"] }) };
  const { T } = boot(store, "");
  const tomorrow = T.dateShift(today, 1);
  T.dailyQueue(tomorrow, 5);
  const fz = T.frozen145();
  assert.deepStrictEqual([...(fz[today + "|mirror"] || [])],
    ["keep1"], "today frozen survives forward clock");
  assert(!fz[far + "|mirror"], "far-future peek dropped");
  assert(!fz[old + "|mirror"], "ancient frozen dropped");
  // standby reserves tomorrow's frozen too (tz flip repeat)
  const store2 = { tg_rewash160: "1",
    tg_daily_frozen: JSON.stringify({
      [tomorrow + "|official"]: ["tmr1"],
      [far + "|official"]: ["far1"] }) };
  const T2 = boot(store2, "").T;
  const reserved = T2.standbyReservedIds();
  assert(reserved.has("tmr1"), "tomorrow frozen reserved");
  assert(!reserved.has("far1"), "far frozen not reserved");
  assert(yday < today);
}

// --- wrongBook / atlas duplicate caliber ---
{
  const today = dsOf(new Date());
  const future = (() => { const d = new Date();
    d.setDate(d.getDate() + 3); return dsOf(d); })();
  // duplicate qid rows in one game: first wins everywhere
  const rs = boot({ tg_rewash160: "1" }, "").T.sanitizeResults([
    row("q1", 0, 9000, false), row("q1", 5000, 0, true),
    { qid: "q2", score: 5000, dist: 0, countryOk: true,
      country: "法国", countryCode: "FRA" },
    { qid: "q3", score: 5000, dist: 0, countryOk: true,
      country: "法国", countryCode: "" }], 5);
  assert.strictEqual(rs.length, 3, "dup qid row dropped");
  assert.strictEqual(rs[0].countryOk, false, "first row wins");
  assert.strictEqual(rs[1].countryCode, "FR",
    "FRA canonicalised to FR, got " + rs[1].countryCode);
  assert.strictEqual(rs[2].countryCode, "FR",
    "missing code derived from name");
  const store = { tg_rewash160: "1",
    tg_stats02: JSON.stringify({ games: 3, streakBest: 0,
      daily: {}, history: [
        { date: today, mode: "classic", total: 0, n: 2,
          results: [row("w1", 0, 9000, false),
            row("w1", 0, 9000, false)] },
        // future practice clear must not delete today's wrong
        { date: future, mode: "practice", total: 5000, n: 1,
          results: [row("w1", 5000, 0, true)] },
        // junk-mode row must not feed wrong book / atlas
        { date: today, mode: "bogus", total: 0, n: 1,
          results: [{ qid: "w2", score: 0, dist: 9000,
            countryOk: false, country: "德国",
            countryCode: "DE" }] } ] }) };
  const { T } = boot(store, "");
  const wb = T.wrongBook();
  assert.strictEqual(wb.length, 1,
    "wrong book one entry, got " + JSON.stringify(wb));
  assert.strictEqual(wb[0].qid, "w1");
  const atlas = T.atlasStats();
  const fr = atlas.top.find(e => e.country === "法国");
  assert(fr && fr.seen === 1,
    "atlas seen deduped, got " + JSON.stringify(atlas.top));
  assert(!atlas.top.find(e => e.country === "德国"),
    "junk-mode country not in atlas");
}
console.log("PASS 196: live-draw kill recovery, daily freeze " +
  "window/gate, wrongBook/atlas duplicate caliber");
process.exit(0);
