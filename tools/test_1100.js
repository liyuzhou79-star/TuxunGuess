// 1.10.0 regression: wrong-book/atlas evidence ledger survives
// history/daily eviction, recovered streak/collection/standby
// caliber (terminal row, session identity gates, reserved
// answered rows, standby write=read gate).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.0<'), "footer version static 1.10.0");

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
    globalThis.__T110 = { VERSION, stats, histScan157, wrongBook,
      atlasStats, sanitizeSession, sanitizeImportedStats,
      parseImport, applyImport, slimStats, bookWrongAtlas110,
      sanitizeWrongAtlas110, mergeWrongAtlas110, standbyIds,
      saveStandbyIds, standbyReservedIds, todayStr };`, sandbox);
  return { T: sandbox.__T110, sandbox, store };
}
const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };
const eqJ=(a,b,m)=>assert.strictEqual(JSON.stringify(a),JSON.stringify(b),m);
const today = dsOf(new Date()), old = shift(today, -60);
const wrongRow = (qid, cc) => ({ qid, score: 0, dist: 9000,
  countryOk: false, country: cc === "DE" ? "德国" : "法国",
  countryCode: cc || "FR" });
const goodRow = (qid, cc) => ({ qid, score: 4756, dist: 100,
  countryOk: true, country: cc === "DE" ? "德国" : "法国",
  countryCode: cc || "FR" });
const game = (date, mode, rows) => ({ date, mode,
  total: rows.reduce((a, r) => a + r.score, 0),
  n: rows.length, results: rows });
const statsStore = extra => ({ tg_rewash160: "1",
  tg_stats02: JSON.stringify(Object.assign(
    { games: 1, streakBest: 0, daily: {}, history: [] }, extra)) });

// --- evicted evidence survives via ledger ---
{
  const { T } = boot(statsStore({
    history: [game(today, "classic", [goodRow("new1", "DE")])],
    wrongAtlas: {
      wrong: [{ qid: "oldWrong", country: "法国", type: "国家错误",
        score: 0, dist: 9000, date: old, mode: "classic" }],
      cleared: [],
      atlas: { FR: { country: "法国", seen: 50, ok: 40 } } } }), "");
  assert.strictEqual(T.VERSION, "1.10.0");
  const wb = T.wrongBook();
  assert(wb.some(e => e.qid === "oldWrong"),
    "evicted wrong entry still in book");
  const at = T.atlasStats();
  const fr = at.top.find(e => e.country === "法国");
  assert(fr && fr.seen === 50 && fr.ok === 40,
    "atlas counts survive eviction, got " + JSON.stringify(fr));
  assert.strictEqual(T.slimStats().wrongAtlas, undefined,
    "ledger not shipped in meta stats");
  assert(T.stats().wrongAtlas, "ledger still local");
}

// --- legacy heal from window, then eviction ---
{
  const { T } = boot(statsStore({
    history: [game(old, "classic",
      [wrongRow("w1"), goodRow("g1")])] }), "");
  T.histScan157();
  const led = T.stats().wrongAtlas;
  assert(led.wrong.some(e => e.qid === "w1"), "heal wrong");
  assert.strictEqual(led.atlas.FR.seen, 2, "heal atlas seen");
  assert.strictEqual(led.atlas.FR.ok, 1, "heal atlas ok");
  // next boot: history evicted, healed ledger carries it
  const b2 = boot(statsStore({ history: [], wrongAtlas: led }), "");
  assert(b2.T.wrongBook().some(e => e.qid === "w1"),
    "healed wrong survives eviction");
  assert.strictEqual(b2.T.atlasStats().top[0].seen, 2,
    "healed atlas survives eviction");
}

// --- tombstone prevents resurrection; re-wrong beats it ---
{
  const { T } = boot(statsStore({
    history: [game(today, "classic", [wrongRow("w2")])],
    wrongAtlas: { wrong: [],
      cleared: [{ qid: "w2", date: today }], atlas: {} } }), "");
  assert(!T.wrongBook().some(e => e.qid === "w2"),
    "booked clear does not resurrect from window wrong row");
  const led = T.sanitizeWrongAtlas110({
    wrong: [{ qid: "w3", country: "法国", type: "低分",
      score: 10, dist: 100, date: today, mode: "classic" }],
    cleared: [{ qid: "w3", date: old }], atlas: {} });
  assert.strictEqual(led.wrong.length, 1, "re-wrong beats tomb");
  assert.strictEqual(led.cleared.length, 0, "stale tomb dropped");
  // junk shapes gated
  const junk = T.sanitizeWrongAtlas110({
    wrong: [{ qid: "", type: "低分" }, { qid: "x", type: "瞎写" },
      "junk", { qid: "y", type: "跳过", score: 99999,
        dist: 1e9, date: "2026-02-31", mode: "瞎写" }],
    cleared: [{ qid: "z", date: "nope" }],
    atlas: { FR: { seen: 5, ok: 99 }, "": { seen: 3 },
      DE: { seen: 0, ok: 0 } } });
  assert.strictEqual(junk.wrong.length, 1, "junk wrong gated");
  assert.strictEqual(junk.wrong[0].score, 5000, "score capped");
  assert.strictEqual(junk.wrong[0].dist, 21000, "dist capped");
  assert.strictEqual(junk.wrong[0].date, "", "fake date dropped");
  assert.strictEqual(junk.atlas.FR.ok, 5, "ok capped at seen");
  assert(!junk.atlas.DE, "zero-seen atlas dropped");
}

// --- window clear removes older ledger wrong ---
{
  const { T } = boot(statsStore({
    history: [game(today, "practice", [goodRow("w4")])],
    wrongAtlas: {
      wrong: [{ qid: "w4", country: "法国", type: "国家错误",
        score: 0, dist: 9000, date: old, mode: "classic" }],
      cleared: [], atlas: {} } }), "");
  assert(!T.wrongBook().some(e => e.qid === "w4"),
    "practice clear in window removes ledger wrong");
  assert(T.stats().wrongAtlas.cleared
    .some(e => e.qid === "w4"), "clear tombstoned");
}

// --- booking gates ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const s = { wrongAtlas: undefined };
  T.bookWrongAtlas110(s, "classic", today,
    [wrongRow("b1"), wrongRow("b1"), goodRow("b2")], false);
  assert.strictEqual(s.wrongAtlas.atlas.FR.seen, 2,
    "duplicate qid booked once");
  assert.strictEqual(s.wrongAtlas.atlas.FR.ok, 1);
  assert(s.wrongAtlas.wrong.some(e => e.qid === "b1"));
  // practice: clear-only, no atlas
  T.bookWrongAtlas110(s, "practice", today, [goodRow("b1")], false);
  assert(!s.wrongAtlas.wrong.some(e => e.qid === "b1"),
    "practice clears");
  assert.strictEqual(s.wrongAtlas.atlas.FR.seen, 2,
    "practice feeds no atlas");
  // repeat collection: clear-only, wrong does not re-add
  T.bookWrongAtlas110(s, "collection", today,
    [wrongRow("b1")], true);
  assert(!s.wrongAtlas.wrong.some(e => e.qid === "b1"),
    "repeat does not re-add wrong");
  assert.strictEqual(s.wrongAtlas.atlas.FR.seen, 2,
    "repeat feeds no atlas");
  // future never books
  T.bookWrongAtlas110(s, "classic", shift(today, 3),
    [wrongRow("b9")], false);
  assert(!s.wrongAtlas.wrong.some(e => e.qid === "b9"),
    "future game books nothing");
}

// --- import / merge ---
{
  const { T, sandbox } = boot(statsStore({
    wrongAtlas: {
      wrong: [{ qid: "m1", country: "法国", type: "低分",
        score: 10, dist: 100, date: old, mode: "classic" }],
      cleared: [],
      atlas: { FR: { country: "法国", seen: 10, ok: 5 } } } }), "");
  const imp = T.sanitizeImportedStats({ games: 1, daily: {},
    history: [], wrongAtlas: {
      wrong: [], cleared: [{ qid: "m1", date: today }],
      atlas: { FR: { country: "法国", seen: 50, ok: 40 },
        DE: { country: "德国", seen: 3, ok: 3 } } } });
  assert.strictEqual(imp.wrongAtlas.atlas.FR.seen, 50,
    "imported ledger kept");
  const file = JSON.stringify({ kind: "tuxunguess-export",
    schema: 1, stats: { games: 1, daily: {}, history: [],
      wrongAtlas: imp.wrongAtlas } });
  const parsed = T.parseImport(file);
  assert(!parsed.error, "import parses");
  vm.runInContext("_pendingImport = " +
    JSON.stringify(parsed) + ";", sandbox);
  assert.strictEqual(T.applyImport("merge"), true, "merge ok");
  const led = T.stats().wrongAtlas;
  assert.strictEqual(led.atlas.FR.seen, 50, "merge atlas raises");
  assert.strictEqual(led.atlas.DE.seen, 3, "merge new country");
  assert(!led.wrong.some(e => e.qid === "m1"),
    "merge newer clear wins");
}

// --- recovered streak terminal caliber ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const base = { mode: "streak", queueIds: ["s1", "s2", "s3"],
    idx: 0 };
  let s = T.sanitizeSession({ ...base, streak: 99, results: [
    goodRow("s1"), wrongRow("s2"), goodRow("s3"), goodRow("s4")] });
  assert.strictEqual(s.streak, 1, "run stops at terminal row");
  assert.strictEqual(s.streakOver, true, "dead streak stays dead");
  assert.strictEqual(s.results.length, 2,
    "post-terminal rows truncated");
  s = T.sanitizeSession({ ...base, results: [
    goodRow("s1"), goodRow("s2"),
    { qid: "s3", score: 100, dist: 100, countryOk: null,
      country: "法国", countryCode: "FR" }] });
  eqJ([s.streak, s.streakOver], [2, false],
    "unbooked verdict stops run, does not end it");
  s = T.sanitizeSession({ ...base, results: [
    goodRow("s1"), wrongRow("s2")],
    pendingJudge: { guess: [48, 2], qid: "s2", dist: 9000,
      countryOnly: false } });
  eqJ([s.streak, s.streakOver], [1, false],
    "pending verdict on terminal row stays open");
}

// --- session identity caliber ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const ghost = { collectionId: "listA", placeQids: ["p1"],
    streakVariant: { difficulty: "hard", countries: ["FR"] },
    countryCode: "FR", sessionDate: today };
  let s = T.sanitizeSession({ mode: "classic",
    queueIds: ["x1"], idx: 0, results: [], ...ghost });
  assert.strictEqual(s.collectionId, "", "ghost collectionId");
  eqJ(s.placeQids, [], "ghost placeQids");
  eqJ(s.streakVariant,
    { difficulty: "standard", countries: [] }, "ghost variant");
  assert.strictEqual(s.countryCode, "", "ghost countryCode");
  assert.strictEqual(s.sessionDate, null, "ghost sessionDate");
  s = T.sanitizeSession({ mode: "collection",
    queueIds: ["x1"], idx: 0, results: [],
    collectionId: "place:FR:巴黎", placeQids: ["p1", "p2"] });
  assert.strictEqual(s.collectionId, "place:FR:巴黎");
  eqJ(s.placeQids, ["p1", "p2"],
    "place list keeps its qids");
  s = T.sanitizeSession({ mode: "collection",
    queueIds: ["x1"], idx: 0, results: [],
    collectionId: "listA", placeQids: ["p1"] });
  eqJ(s.placeQids, [],
    "fixed list carries no place qids");
  s = T.sanitizeSession({ mode: "country",
    queueIds: ["x1"], idx: 0, results: [], countryCode: "FR" });
  assert.strictEqual(s.countryCode, "FR", "country keeps code");
  s = T.sanitizeSession({ mode: "streak",
    queueIds: ["x1"], idx: 0, results: [],
    streakVariant: { difficulty: "hard", countries: ["FR"] } });
  assert.strictEqual(s.streakVariant.difficulty, "hard",
    "streak keeps variant");
}

// --- standby caliber ---
{
  const store = { tg_rewash160: "1",
    tg_session02: JSON.stringify({ mode: "classic",
      queueIds: ["q1", "q2", "q3"], idx: 1,
      results: [goodRow("q1")],
      pendingJudge: { guess: [48, 2], qid: "q2", dist: 100,
        countryOnly: false } }) };
  const { T } = boot(store, "");
  T.saveStandbyIds(["", 123, "a", "a", "x".repeat(81), "b"]);
  eqJ(T.standbyIds(), ["a", "b"],
    "standby write gate = read gate");
  const reserved = T.standbyReservedIds();
  assert(reserved.has("q1"), "answered row reserved");
  assert(reserved.has("q2"), "pending row reserved");
  assert(reserved.has("q3"), "queued row reserved");
}

console.log("PASS 1100: wrong/atlas ledger survives eviction, " +
  "recovered streak/collection/standby caliber");
process.exit(0);
