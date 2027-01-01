// 1.10.1 regression: growth evidence ledger (XP/level,
// achievements, records, funnel, country rate/avg distance,
// best country, daily days/makeup) survives history/daily
// eviction; booking/heal/merge raise-only, never double.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.1<'), "footer version static 1.10.1");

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
    globalThis.__T111 = { VERSION, stats, histScan157,
      growthStats, metaExtra150, makeupInfo,
      sanitizeImportedStats, parseImport, applyImport,
      slimStats, bookGrowth111, sanitizeGrowth111,
      mergeGrowth111, todayStr };`, sandbox);
  return { T: sandbox.__T111, sandbox, store };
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

// --- evicted growth evidence survives via ledger ---
{
  const { T } = boot(statsStore({
    history: [game(today, "classic", [goodRow("new1", "DE")])],
    growthLedger: {
      xpBase: 1000, xpByDay: { [old]: 200 },
      singleBest: 5000, classicBest: 24000, sprintBest: 45000,
      bestGame: 25000, blinkBest: 21000, dailyBest: 23000,
      magellan: 19000, fiveK: 30, totalQ: 900, near4999: 1,
      movedPerfect: 1, zeroGame: 1, whiteJade: 1,
      funnel: { answered: 900, ok: 700, unknown: 10 },
      rate: { ok: 700, judged: 890, distSum: 445000, distN: 890 },
      fiveN: 100, fiveSum: 1500000,
      seenQids: Array.from({length: 120}, (_, i) => "q" + i),
      okCountries: ["FR", "DE", "ES"],
      countryRows: { FR: { n: 50, sum: 200000, name: "法国" } },
      dailyDates: [old], dailyFolded: 500,
      dailyFoldedThrough: shift(old, -1), dailyBestRun: 400 } }), "");
  assert.strictEqual(T.VERSION, "1.10.1");
  const g = T.growthStats();
  assert(g.xp >= 1200, "xp survives eviction, got " + g.xp);
  assert(g.level > 1, "level survives");
  assert.strictEqual(g.records.classicBest, 24000);
  assert.strictEqual(g.records.sprintBest, 45000);
  assert.strictEqual(g.records.dailyBest, 23000);
  assert.strictEqual(g.records.singleBest, 5000);
  assert.strictEqual(g.records.countryBest.country, "法国");
  assert.strictEqual(g.dailyDays, 501, "daily days folded+kept");
  assert.strictEqual(g.dailyStreakBest, 400, "best run survives");
  const ach = id => g.achievements.find(a => a.id === id);
  assert(ach("questions100").done, "seenQ achievement stays");
  assert(ach("five_k_3").progress === 30, "fiveK stays");
  assert(ach("perfect_25k").done && ach("magellan").done
    && ach("white_jade").done && ach("near_miss").done
    && ach("route_zero").done && ach("moved_25k").done,
    "flag achievements stay");
  assert(ach("persistent").done, "persistent from folded days");
  const scan = T.histScan157();
  assert.strictEqual(scan.funnel.answered, 900, "funnel survives");
  assert.strictEqual(scan.totalQ, 900);
  const ex = T.metaExtra150();
  assert.strictEqual(ex.judged, 890, "rate judged survives");
  assert.strictEqual(ex.rate, Math.round(100 * 700 / 890));
  assert.strictEqual(ex.avgKm, 500, "avg dist survives");
  assert.strictEqual(T.slimStats().growthLedger, undefined,
    "ledger not shipped in meta stats");
  assert(T.stats().growthLedger, "ledger still local");
  // makeup earned from folded daily days, not just table
  assert(T.makeupInfo().earned >= 71, "makeup earned survives");
}

// --- legacy heal from window, then eviction; no double ---
{
  const rows = [goodRow("g1"), goodRow("g2", "DE"),
    wrongRow("w1"), goodRow("g3"), goodRow("g4")];
  const { T } = boot(statsStore({
    history: [game(old, "classic", rows)] }), "");
  const g1 = T.growthStats(), scan1 = T.histScan157();
  const led = JSON.parse(JSON.stringify(T.stats().growthLedger));
  assert(led.xpByDay[old] > 0, "heal xp day");
  assert.strictEqual(led.funnel.answered, 5, "heal funnel");
  assert.strictEqual(led.totalQ, 5);
  // rescan same window: heal is max, never sums again
  const g2 = T.growthStats();
  assert.strictEqual(g2.xp, g1.xp, "heal does not double xp");
  assert.strictEqual(T.histScan157().funnel.answered, 5,
    "heal does not double funnel");
  // next boot: history evicted, healed ledger carries it
  const b2 = boot(statsStore({ history: [], growthLedger: led }), "");
  assert.strictEqual(b2.T.growthStats().xp, g1.xp,
    "healed xp survives eviction");
  assert.strictEqual(b2.T.histScan157().funnel.answered, 5);
  assert.strictEqual(b2.T.growthStats().records.classicBest,
    g1.records.classicBest, "healed record survives");
}

// --- booking gates ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const s = { growthLedger: undefined };
  const rows = [goodRow("b1"), goodRow("b2", "DE"),
    goodRow("b3"), goodRow("b4"), goodRow("b5")];
  T.bookGrowth111(s, "classic", today, rows,
    rows.reduce((a, r) => a + r.score, 0), false, false);
  const led = s.growthLedger;
  assert.strictEqual(led.funnel.answered, 5, "book funnel");
  assert.strictEqual(led.totalQ, 5);
  assert.strictEqual(led.fiveN, 1, "book five game");
  assert(led.xpByDay[today] > 50, "book xp base+bonuses");
  const xpAfter = led.xpByDay[today];
  // practice / repeat / future / junk book nothing
  T.bookGrowth111(s, "practice", today, rows, 20000, false, false);
  T.bookGrowth111(s, "collection", today, rows, 20000, true, false);
  T.bookGrowth111(s, "classic", shift(today, 3), rows, 20000,
    false, false);
  T.bookGrowth111(s, "瞎写", today, rows, 20000, false, false);
  assert.strictEqual(s.growthLedger.funnel.answered, 5,
    "gated bookings add nothing");
  assert.strictEqual(s.growthLedger.xpByDay[today], xpAfter);
  // daily booking adds the +20 day XP and the daily date once
  const s2 = { growthLedger: undefined };
  T.bookGrowth111(s2, "daily", today, rows, 20000, false, true);
  T.bookGrowth111(s2, "classic", today, rows, 20000, false, false);
  assert(s2.growthLedger.xpByDay[today] <= 250, "day xp capped");
  eqJ(s2.growthLedger.dailyDates, [today]);
  // per-day cap: many games one day never exceed 250 stored
  const s3 = { growthLedger: undefined };
  for (let i = 0; i < 10; i++)
    T.bookGrowth111(s3, "classic", today, rows, 20000, false, false);
  assert.strictEqual(s3.growthLedger.xpByDay[today], 250);
}

// --- shape gate + folding ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const junk = T.sanitizeGrowth111({
    xpBase: 1e12, xpByDay: { [today]: 9999, "2026-02-31": 100,
      "": 300 },
    singleBest: 99999, classicBest: -5, fiveK: "x",
    funnel: { answered: 10, ok: 99, unknown: 99 },
    rate: { ok: 99, judged: 10, distSum: 1e12, distN: 2 },
    fiveN: 2, fiveSum: 1e12,
    seenQids: ["a", "a", "", 123],
    okCountries: ["FR", "FR", ""],
    countryRows: { FR: { n: 2, sum: 1e9, name: "法国" },
      DE: { n: 0, sum: 5 } },
    dailyDates: [today, today, "nope"], dailyBestRun: 1e9 });
  assert.strictEqual(junk.xpByDay[today], 250, "day xp capped");
  assert.strictEqual(junk.xpByDay[""], 250, "dateless capped");
  assert(!junk.xpByDay["2026-02-31"], "fake date dropped");
  assert.strictEqual(junk.singleBest, 5000);
  assert.strictEqual(junk.classicBest, 0);
  assert.strictEqual(junk.funnel.ok, 10, "funnel ok capped");
  assert.strictEqual(junk.funnel.unknown, 0);
  assert.strictEqual(junk.rate.ok, 10, "rate ok capped");
  assert.strictEqual(junk.rate.distSum, 42000, "dist sum capped");
  assert.strictEqual(junk.fiveSum, 50000, "five sum capped");
  eqJ(junk.seenQids, ["a"]);
  eqJ(junk.okCountries, ["FR"]);
  assert.strictEqual(junk.countryRows.FR.sum, 10000);
  assert(!junk.countryRows.DE, "zero-n country dropped");
  eqJ(junk.dailyDates, [today]);
  // folding: 401 xp days fold the oldest into xpBase
  const many = { xpByDay: {}, dailyDates: [] };
  for (let i = 0; i < 401; i++) {
    many.xpByDay[shift(today, -i)] = 10;
    many.dailyDates.push(shift(today, -i));
  }
  const folded = T.sanitizeGrowth111(many);
  assert.strictEqual(Object.keys(folded.xpByDay).length, 400,
    "xp days folded to 400");
  assert.strictEqual(folded.xpBase, 10, "oldest day folded");
  assert.strictEqual(folded.xpFoldedThrough, shift(today, -400));
  // folded day cannot re-enter from a surviving window row
  const s = { growthLedger: folded };
  const { T: T2 } = boot(statsStore({
    history: [game(shift(today, -400), "classic",
      [goodRow("old1")])], growthLedger: folded }), "");
  const xp = T2.growthStats().xp;
  assert(xp <= 4010, "folded xp not double counted, got " + xp);
}

// --- import / merge raise-only ---
{
  const { T, sandbox } = boot(statsStore({
    growthLedger: { xpBase: 500, singleBest: 4000,
      funnel: { answered: 100, ok: 50, unknown: 0 },
      seenQids: ["a", "b"], okCountries: ["FR"],
      dailyDates: [old], dailyFolded: 10,
      dailyFoldedThrough: shift(old, -1) } }), "");
  const imp = T.sanitizeImportedStats({ games: 1, daily: {},
    history: [], growthLedger: { xpBase: 300, singleBest: 5000,
      funnel: { answered: 80, ok: 70, unknown: 5 },
      seenQids: ["b", "c"], okCountries: ["DE"],
      dailyDates: [today], dailyFolded: 5,
      dailyFoldedThrough: shift(old, -10) } });
  assert.strictEqual(imp.growthLedger.singleBest, 5000,
    "imported ledger kept");
  const file = JSON.stringify({ kind: "tuxunguess-export",
    schema: 1, stats: { games: 1, daily: {}, history: [],
      growthLedger: imp.growthLedger } });
  const parsed = T.parseImport(file);
  assert(!parsed.error, "import parses");
  vm.runInContext("_pendingImport = " +
    JSON.stringify(parsed) + ";", sandbox);
  assert.strictEqual(T.applyImport("merge"), true, "merge ok");
  const led = T.stats().growthLedger;
  assert.strictEqual(led.xpBase, 500, "merge xp raise-only");
  assert.strictEqual(led.singleBest, 5000, "merge record raises");
  assert.strictEqual(led.funnel.answered, 100,
    "merge funnel fuller side wins, never sums");
  assert.strictEqual(led.funnel.ok, 70, "merge funnel ok raises");
  eqJ([...led.seenQids].sort(),
    ["a", "b", "c"], "merge seen union");
  assert(led.dailyDates.includes(today)
    && led.dailyDates.includes(old), "merge daily dates union");
  assert.strictEqual(led.dailyFolded, 10);
}

console.log("PASS 1101: growth ledger survives eviction, " +
  "booking/heal/merge raise-only");
process.exit(0);
