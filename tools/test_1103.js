// 1.10.3 regression: total-only daily rows and shed
// history entries backfill task/monthly/growth lanes
// (delta only, over-caliber never launders); games
// counter heals from daily+history evidence; streak
// variant table eviction/merge keeps global + highest;
// shed/full same-game import merge dedupes.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.3<'), "footer version static 1.10.3");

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
    globalThis.__T113 = { VERSION, stats, histScan157,
      monthlyReport, sanitizeImportedStats, parseImport,
      applyImport, streakBests113, gamesEvidence113,
      shedEvidence113, todayStr };`, sandbox);
  return { T: sandbox.__T113, sandbox, store };
}
const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };
const today = dsOf(new Date());
const goodRow = (qid, cc) => ({ qid, score: 4756, dist: 100,
  countryOk: true, country: cc === "DE" ? "德国" : "法国",
  countryCode: cc || "FR" });
const fiveGood = p => [goodRow(p+"1"), goodRow(p+"2","DE"),
  goodRow(p+"3"), goodRow(p+"4"), goodRow(p+"5")];
const game = (date, mode, rows) => ({ date, mode,
  total: rows.reduce((a, r) => a + r.score, 0),
  n: rows.length, results: rows });
const statsStore = extra => ({ tg_rewash160: "1",
  tg_stats02: JSON.stringify(Object.assign(
    { games: 0, streakBest: 0, daily: {}, history: [] }, extra)) });

// --- total-only daily backfills task/monthly/growth ---
{
  const { T } = boot(statsStore({
    daily: { [today]: { total: 20000 } } }), "");
  assert.strictEqual(T.VERSION, "1.10.3");
  const scan = T.histScan157();
  assert.strictEqual(scan.taskDay.games, 1, "total-only daily game");
  assert.strictEqual(scan.taskDay.qs, 5);
  assert.strictEqual(scan.taskDay.score, 20000);
  assert.strictEqual(scan.taskWeek.qs, 5);
  const mon = T.monthlyReport();
  assert.strictEqual(mon.games, 1);
  assert.strictEqual(mon.questions, 5);
  assert.strictEqual(mon.avg, 4000, "monthly avg from total-only");
  assert.strictEqual(scan.totalQ, 5);
  assert.strictEqual(scan.fiveN, 1);
  assert.strictEqual(scan.fiveSum, 20000);
  assert.strictEqual(scan.bestGame, 20000);
  assert.strictEqual(scan.xpTotal, 70, "50 base + 20 daily");
  assert.strictEqual(T.stats().games, 1,
    "games heals from daily day");
  const scan2 = T.histScan157();
  assert.strictEqual(scan2.taskDay.qs, 5, "rescan no double");
  assert.strictEqual(scan2.monthly.questions, 5);
}
// total 0 daily: over-caliber marker must not launder
{
  const { T } = boot(statsStore({
    daily: { [today]: { total: 0 } } }), "");
  const scan = T.histScan157();
  assert.strictEqual(scan.taskDay.qs, 0);
  assert.strictEqual(scan.taskDay.games, 0);
  assert.strictEqual(T.monthlyReport().questions, 0);
  assert.strictEqual(scan.fiveN, 0);
}
// total-only daily + shed history daily: counted once
{
  const { T } = boot(statsStore({
    daily: { [today]: { total: 20000 } },
    history: [{ date: today, mode: "daily",
      total: 20000, n: 5 }] }), "");
  const scan = T.histScan157();
  assert.strictEqual(scan.taskDay.games, 1);
  assert.strictEqual(scan.taskDay.qs, 5, "shed+total-only once");
  assert.strictEqual(scan.taskDay.score, 20000);
  assert.strictEqual(T.monthlyReport().questions, 5);
  assert.strictEqual(scan.fiveN, 1, "five once");
  assert.strictEqual(scan.totalQ, 5);
}
// total-only daily + partial history rows: delta only
{
  const rows = fiveGood("p").slice(0, 2);
  const { T } = boot(statsStore({
    daily: { [today]: { total: 20000 } },
    history: [game(today, "daily", rows)] }), "");
  const scan = T.histScan157();
  assert.strictEqual(scan.taskDay.qs, 5, "partial topped to 5");
  assert.strictEqual(scan.taskDay.score, 20000,
    "score delta to total");
  assert.strictEqual(scan.taskDay.games, 1);
  assert.strictEqual(T.monthlyReport().avg, 4000);
  assert.strictEqual(scan.totalQ, 5);
  assert.strictEqual(scan.fiveN, 1);
}
// full daily rows + shed history: budgets stop double qs/score
{
  const rows = fiveGood("f");
  const { T } = boot(statsStore({
    daily: { [today]: { total: 4756 * 5, results: rows } },
    history: [{ date: today, mode: "daily",
      total: 4756 * 5, n: 5 }] }), "");
  const scan = T.histScan157();
  assert.strictEqual(scan.taskDay.qs, 5, "rows+shed qs once");
  assert.strictEqual(scan.taskDay.score, 4756 * 5);
  assert.strictEqual(T.monthlyReport().questions, 5);
  assert.strictEqual(scan.fiveN, 1);
}
// period ledger already fuller: heal stays raise-only
{
  const month = today.slice(0, 7);
  const { T } = boot(statsStore({
    daily: { [today]: { total: 20000 } },
    periodLedger: { days: { [today]: { games: 10,
        score: 150000, qs: 50 } },
      months: { [month]: { games: 10, questions: 50,
        score: 200000, scoreQs: 50 } } } }), "");
  const scan = T.histScan157();
  assert.strictEqual(scan.taskDay.qs, 50, "ledger fuller wins");
  assert.strictEqual(T.monthlyReport().questions, 50);
}

// --- shed history entries feed period/five lanes ---
{
  const { T } = boot(statsStore({
    history: [{ date: today, mode: "classic",
      total: 18000, n: 5 }] }), "");
  const scan = T.histScan157();
  assert.strictEqual(scan.taskDay.games, 1, "shed classic game");
  assert.strictEqual(scan.taskDay.qs, 5);
  assert.strictEqual(scan.taskDay.score, 18000);
  assert.strictEqual(T.monthlyReport().avg, 3600);
  assert.strictEqual(scan.fiveN, 1);
  assert.strictEqual(scan.bestGame, 18000);
  assert.strictEqual(scan.classicBest, 18000);
}
{
  // over-caliber n proves nothing comparable
  const { T } = boot(statsStore({
    history: [{ date: today, mode: "classic",
      total: 500000, n: 100 }] }), "");
  const scan = T.histScan157();
  assert.strictEqual(scan.taskDay.qs, 0, "over-caliber no qs");
  assert.strictEqual(scan.taskDay.games, 0);
  assert.strictEqual(T.monthlyReport().questions, 0);
  assert.strictEqual(scan.fiveN, 0);
}
{
  const { T } = boot(statsStore({
    history: [{ date: today, mode: "sprint",
      total: 20000, n: 7 }] }), "");
  const scan = T.histScan157();
  assert.strictEqual(scan.taskDay.games, 1);
  assert.strictEqual(scan.taskDay.qs, 7, "shed sprint qs");
  assert.strictEqual(T.monthlyReport().questions, 7);
  assert.strictEqual(T.monthlyReport().avg, 2857);
}
{
  // practice / future / junk shed entries never feed period
  const { T } = boot(statsStore({
    history: [
      { date: today, mode: "practice", total: 5000, n: 1 },
      { date: shift(today, 2), mode: "classic",
        total: 18000, n: 5 },
      { date: today, mode: "瞎写", total: 18000, n: 5 }] }), "");
  const scan = T.histScan157();
  assert.strictEqual(scan.taskDay.qs, 0, "gated shed entries");
  assert.strictEqual(T.monthlyReport().questions, 0);
}

// --- games evidence bound ---
{
  const d1 = shift(today, -1), d2 = shift(today, -2),
    d3 = shift(today, -3);
  const { T } = boot(statsStore({
    daily: { [d1]: { total: 10000 }, [d2]: { total: 10000 },
      [d3]: { total: 10000 } },
    history: [
      game(today, "classic", fiveGood("a")),
      game(today, "blink", fiveGood("b")),
      { date: d1, mode: "daily", total: 10000, n: 5 },
      game(today, "practice", [goodRow("x1")]),
      { date: shift(today, 3), mode: "classic",
        total: 10000, n: 5 },
      { date: today, mode: "瞎写", total: 10000, n: 5 }] }), "");
  assert.strictEqual(T.stats().games, 5,
    "3 daily days + 2 history games, dup/practice/future/junk out");
  // legit counter above bound never lowers
  const b2 = boot(statsStore({ games: 999,
    daily: { [d1]: { total: 10000 } } }), "");
  assert.strictEqual(b2.T.stats().games, 999);
  // future daily day does not count yet
  const b3 = boot(statsStore({
    daily: { [shift(today, 1)]: { total: 10000 } } }), "");
  assert.strictEqual(b3.T.stats().games, 0);
}

// --- streak variant table caliber ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const map = { "global|standard": 3, "global|easy": 0 };
  const codes = [];
  for (let i = 0; i < 26; i++)
    for (let j = 0; j < 26; j++)
      codes.push("custom:" + String.fromCharCode(65 + i)
        + String.fromCharCode(65 + j) + "|standard");
  codes.slice(0, 250).forEach((k, i) => { map[k] = i + 1; });
  const [bests, best] = T.streakBests113(map, 40);
  assert.strictEqual(best, 40, "legacy raises global");
  assert.strictEqual(bests["global|standard"], 40,
    "global kept and raised");
  assert.strictEqual(Object.keys(bests).length, 200, "cap 200");
  assert.strictEqual(bests[codes[249]], 250, "highest kept");
  assert(!bests[codes[0]], "lowest evicted");
  assert(!("global|easy" in bests), "zero dropped");
  const [bests2] = T.streakBests113(map, 40, codes[0]);
  assert.strictEqual(bests2[codes[0]], 1,
    "just-booked variant kept");
  assert.strictEqual(Object.keys(bests2).length, 200);
  // variant raises legacy
  const [b3, best3] = T.streakBests113(
    { "global|standard": 50 }, 10);
  assert.strictEqual(best3, 50);
  assert.strictEqual(b3["global|standard"], 50);
}

// --- import sanitize heals games + streak ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const imp = T.sanitizeImportedStats({ games: 0,
    streakBest: 30, daily: {
      [shift(today, -1)]: { total: 10000 },
      [shift(today, -2)]: { total: 10000 } },
    history: [game(today, "classic", fiveGood("i"))] });
  assert.strictEqual(imp.games, 3,
    "imported games heals to evidence");
  assert.strictEqual(imp.streakBests["global|standard"], 30,
    "legacy best lands in variant table");
  const imp2 = T.sanitizeImportedStats({ games: 0,
    streakBest: 10,
    streakBests: { "global|standard": 50 },
    daily: {}, history: [] });
  assert.strictEqual(imp2.streakBest, 50,
    "variant best raises legacy on import");
}

// --- merge: shed/full same game dedupes, gates hold ---
function mergeBoot(localExtra, impStats) {
  const b = boot(statsStore(localExtra), "");
  const file = JSON.stringify({ kind: "tuxunguess-export",
    schema: 1, stats: impStats });
  const parsed = b.T.parseImport(file);
  assert(!parsed.error, "import parses");
  vm.runInContext("_pendingImport = " +
    JSON.stringify(parsed) + ";", b.sandbox);
  assert.strictEqual(b.T.applyImport("merge"), true);
  return b.T;
}
{
  // local shed, import full same game: upgrade, no recount
  const rows = fiveGood("m");
  const T = mergeBoot(
    { games: 1, history: [{ date: today, mode: "classic",
        total: 4756 * 5, n: 5 }] },
    { games: 1, daily: {},
      history: [game(today, "classic", rows)] });
  assert.strictEqual(T.stats().history.length, 1,
    "full import upgrades shed local, not a second game");
  assert.strictEqual(
    T.stats().history[0].results.length, 5, "rows landed");
  assert.strictEqual(T.stats().games, 1, "games not inflated");
}
{
  // local full, import shed same game: skipped
  const rows = fiveGood("n");
  const T = mergeBoot(
    { games: 1, history: [game(today, "classic", rows)] },
    { games: 1, daily: {},
      history: [{ date: today, mode: "classic",
        total: 4756 * 5, n: 5 }] });
  assert.strictEqual(T.stats().history.length, 1);
  assert.strictEqual(T.stats().games, 1);
}
{
  // junk-mode + future imports do not inflate games
  const T = mergeBoot(
    { games: 1, history: [game(today, "classic",
        fiveGood("o"))] },
    { games: 0, daily: {}, history: [
      { date: today, mode: "瞎写", total: 10000, n: 5 },
      { date: shift(today, 3), mode: "classic",
        total: 10000, n: 5 }] });
  assert.strictEqual(T.stats().games, 1,
    "junk/future merge does not count games");
}
{
  // imported daily days raise merged games bound
  const T = mergeBoot(
    { games: 1, history: [game(today, "classic",
        fiveGood("q"))] },
    { games: 0, history: [], daily: {
      [shift(today, -1)]: { total: 10000 },
      [shift(today, -2)]: { total: 10000 },
      [shift(today, -3)]: { total: 10000 } } });
  assert.strictEqual(T.stats().games, 4,
    "1 local game + 3 imported daily days");
}
{
  // merged variant tables prune by value, global kept
  const codes = [];
  for (let i = 0; i < 26; i++)
    for (let j = 0; j < 26; j++)
      codes.push("custom:" + String.fromCharCode(65 + i)
        + String.fromCharCode(65 + j) + "|standard");
  const local = {}, imp = { "global|standard": 5 };
  codes.slice(0, 150).forEach(k => { local[k] = 10; });
  codes.slice(150, 300).forEach(k => { imp[k] = 20; });
  const T = mergeBoot(
    { games: 0, streakBests: local },
    { games: 0, streakBest: 5, streakBests: imp,
      daily: {}, history: [] });
  const bests = T.stats().streakBests;
  assert.strictEqual(Object.keys(bests).length, 200,
    "merged table capped at 200");
  assert.strictEqual(bests["global|standard"], 5,
    "global survives merge prune");
  assert.strictEqual(bests[codes[299]], 20,
    "imported higher variants kept");
  assert.strictEqual(T.stats().streakBest, 5);
}

console.log("PASS 1103: total-only daily + shed history " +
  "backfill, games evidence, streak variant merge caliber");
process.exit(0);
