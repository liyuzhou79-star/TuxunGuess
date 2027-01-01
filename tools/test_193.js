// 1.9.4 regression: collection first-play scoring (collectionId in
// history, repeat isolation, per-list plays/first/best), ledger
// anomaly recovery (history/daily caps, whitelist rebuild, junk
// mode), earth-cap distance, funnel clock cap, import/CSV identity.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.9.6<'), "footer version static 1.9.4");
assert(html.includes("collectionId:mode===\"collection\""),
  "showFinal records collectionId");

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
    globalThis.__T193 = { VERSION, stats, histScan157, metaExtra150,
      collectionsMeta, collectionRepeat193, sanitizeImportedStats,
      exportCsv, sanitizeFunnel, growthStats };`, sandbox);
  return { T: sandbox.__T193, sandbox };
}
const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const row = (qid, score, dist, ok) =>
  ({ qid, score, dist, countryOk: ok, country: "法国", countryCode: "FR" });

// --- collection first-play scoring + repeat isolation ---
{
  const today = dsOf(new Date());
  const future = dsOf(new Date(Date.now() + 86400000 * 30));
  const store = { tg_rewash160: "1",
    tg_collections: JSON.stringify([
      { id: "c1", name: "我的题单", qids: ["a", "b"] },
      { id: "c2", name: "没打过", qids: ["a"] }]),
    tg_stats02: JSON.stringify({
      games: 0, streakBest: 0, daily: {}, history: [
        // future play must not claim the first-play slot
        { date: future, mode: "collection", collectionId: "c1",
          total: 10000, n: 2, results: [row("a", 5000, 0, true),
            row("b", 5000, 0, true)] },
        // first real play: scores into growth/funnel/rate
        { date: today, mode: "collection", collectionId: "c1",
          total: 3000, n: 2, results: [row("a", 1000, 100, true),
            row("b", 2000, 300, false)] },
        // repeat play (answers known): history/games only
        { date: today, mode: "collection", collectionId: "c1",
          total: 10000, n: 2, results: [row("a", 5000, 0, true),
            row("b", 5000, 0, true)] },
        // topic lists draw fresh streets: repeat still counts
        { date: today, mode: "collection", collectionId: "topic:urban",
          total: 5000, n: 1, results: [row("t1", 5000, 0, true)] },
        { date: today, mode: "collection", collectionId: "topic:urban",
          total: 5000, n: 1, results: [row("t2", 5000, 0, true)] },
        // legacy row without collectionId counts as before
        { date: today, mode: "collection",
          total: 5000, n: 1, results: [row("l1", 5000, 0, true)] },
        // junk mode is not a game and not growth
        { date: today, mode: "hacked", total: 5000, n: 1,
          junk: "x".repeat(5000),
          results: [row("j1", 5000, 0, true)] },
      ] }) };
  const { T } = boot(store, "");
  assert.strictEqual(T.VERSION, "1.9.6");
  const s = T.stats();
  assert.strictEqual(s.history[6].mode, "", "junk mode whitelisted out");
  assert(!("junk" in s.history[6]), "unknown history fields dropped");
  assert.strictEqual(s.games, 5,
    "games raise counts real modes only (future/junk out), got " + s.games);
  const scan = T.histScan157();
  // funnel: first c1 (2) + topic x2 (2) + legacy (1) = 5; repeat,
  // future and junk excluded
  assert.strictEqual(scan.funnel.answered, 5,
    "funnel first-play only, got " + scan.funnel.answered);
  assert.strictEqual(scan.funnel.ok, 4, "funnel ok first-play only");
  assert.strictEqual(scan.totalQ, 5, "growth questions first-play only");
  const ex = T.metaExtra150();
  assert.strictEqual(ex.judged, 5, "rate judged first-play only");
  assert.strictEqual(ex.ok, 4, "rate ok first-play only");
  // avg dist: 100,300,0,0,0 -> 80 (repeat 0,0 must not drag it)
  assert.strictEqual(ex.avgKm, 80, "avgKm first-play only, got " + ex.avgKm);
  const meta = T.collectionsMeta();
  const c1 = meta.find(c => c.id === "c1");
  assert.strictEqual(c1.plays, 2, "c1 plays exclude future");
  assert.strictEqual(c1.firstTotal, 9060, "c1 first-play total (row self-heal: scoreOf(100)+scoreOf(300))");
  assert.strictEqual(c1.bestTotal, 10000, "c1 best across plays");
  assert.strictEqual(c1.lastTotal, 10000, "c1 last total");
  const c2 = meta.find(c => c.id === "c2");
  assert.strictEqual(c2.plays, 0, "unplayed list plays 0");
  assert.strictEqual(c2.firstTotal, -1, "unplayed firstTotal -1, no fake 0");
  // CSV carries collection identity
  const csv = T.exportCsv();
  assert(csv.split("\n")[0].includes("collection_id"), "csv header: " + csv.split("\n")[0]);
  assert(csv.includes("c1"), "csv rows carry collection_id");
  // import preserves collectionId, drops it on non-collection rows
  const imp = T.sanitizeImportedStats({ games: 2, history: [
    { date: today, mode: "collection", collectionId: "c9",
      total: 5000, n: 1, results: [row("a", 5000, 0, true)] },
    { date: today, mode: "classic", collectionId: "c9",
      total: 5000, n: 1, results: [row("a", 5000, 0, true)] }] });
  assert.strictEqual(imp.history[0].collectionId, "c9",
    "import keeps collectionId");
  assert(!("collectionId" in imp.history[1]),
    "import drops collectionId off collection rows");
}

// --- ledger anomaly recovery: caps + earth-cap distance ---
{
  const today = dsOf(new Date());
  const hist = [];
  for (let i = 0; i < 150; i++)
    hist.push({ date: today, mode: "classic", total: 100, n: 1,
      results: [row("q" + i, 100, 1e308, false)] });
  const daily = {};
  for (let i = 0; i < 500; i++) {
    const d = new Date(Date.now() - i * 86400000);
    daily[dsOf(d)] = { total: 100, junk: "y".repeat(100) };
  }
  const store = { tg_rewash160: "1",
    tg_stats02: JSON.stringify({ games: 0, daily, history: hist }) };
  const { T } = boot(store, "");
  const s = T.stats();
  assert.strictEqual(s.history.length, 100, "history capped at 100 tail");
  assert.strictEqual(s.history[99].results[0].qid, "q149",
    "history keeps the newest tail");
  assert.strictEqual(s.history[0].results[0].dist, 21000,
    "dist earth-capped, no Infinity average");
  assert.strictEqual(Object.keys(s.daily).length, 400,
    "daily capped at latest 400");
  assert(s.daily[today], "today survives daily cap");
  assert(!("junk" in s.daily[today]), "daily unknown fields dropped");
  const ex = T.metaExtra150();
  assert(Number.isFinite(ex.avgKm) && ex.avgKm <= 21000,
    "avgKm finite under drifted dist, got " + ex.avgKm);
  // funnel clock cap
  assert.strictEqual(T.sanitizeFunnel({ at: 1e15 }).at, 4102444800000);
  assert.strictEqual(T.sanitizeFunnel({ at: -5 }).at, 0);
}
console.log("PASS 193: collection first-play scoring, repeat " +
  "isolation, ledger caps/whitelist, earth-cap dist, funnel clock");
process.exit(0);
