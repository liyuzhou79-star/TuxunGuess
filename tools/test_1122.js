// 1.10.22 regression: preview main counts (duplicate
// games inside the file dedupe at parse, preview games
// distinct, games counter not inflated), quota shed
// dropped accounting (daily result rows shed after
// history rows, shed games/days and failed field/index
// writes count into importDone dropped, one failed
// field no longer aborts the rest), sliced writes
// across midnight (parse re-cleans whole under the new
// day, preview recounts, index preview/merge future
// partition uses a snapshot year, export ships one
// snapshot), old files missing ledgers (preview names
// missing ledgers and absent fields, overwrite heal
// persists wrong/growth/period ledgers at landing).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.22<'), "footer version static 1.10.22");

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
    Math, JSON, Map, Set, Promise, URL, AbortController,
    fetch: () => Promise.reject(new Error("no net in stub")),
    performance: { now: () => Date.now() }, devicePixelRatio: 2,
    localStorage: {
      getItem: k => store[k] ?? null,
      setItem: (k, v) => { v = String(v);
        const q = store.__quota130;
        if (q && k in q && v.length > q[k])
          throw new Error("QuotaExceededError");
        store[k] = v; },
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
    globalThis.__T128 = { VERSION, todayStr, parseImport,
      applyImport, dropPreview128, indexMergePreviewNew,
      stats, favorites, collections, rulePresets,
      favCountries, favPlaces, qFlags, encounterLedger,
      encounteredStreets, filterCountries, officialTotal154,
      previewLines126: importPreviewLines126,
      sendPreview129: imp => tgImportPreviewSend171(imp,
        _importPreviewGen169),
      indexLen129: () => indexEntries().length,
      practice129: () => lastCountryCode,
      tile129: () => ({ id: tileConfig.id,
        customTpl: tileConfig.customTpl, src: tileSrc }),
      filter129: () => qFilter,
      overflow128: () => _indexPreviewOverflow128,
      setPending128: v => { _pendingImport = v; },
      exportTextSliced169, parseImportSliced130:
        parseImportSliced171,
      indexEntries130: () => indexEntries(),
      indexFuture130: indexFuture120 };`, sandbox);
  return { T: sandbox.__T128, sandbox, store, events, els };
}

const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };
const today = dsOf(new Date());
const YEAR = new Date().getFullYear();
const impFile = extra => JSON.stringify(Object.assign({
  app: "TuxunGuess", kind: "tuxunguess-export", schema: 1,
  version: "1.10.22",
  stats: { games: 1, streakBest: 0, daily: {}, history: [] },
  favorites: [], collections: [], rulePresets: [] }, extra || {}));
const wait = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (b, pred) => {
  for (let i = 0; i < 200; i++) {
    if (evOf(b).some(pred)) return;
    await wait(100);
  }
};
const evOf = b => b.events.map(e => {
  try { return JSON.parse(e); } catch (_) { return {}; } });

(async () => {
assert.strictEqual(boot({ tg_rewash160: "1" }, "").T.VERSION,
  "1.10.22");
const row = (qid, score, extra) => Object.assign(
  { qid, score, country: "日本", countryCode: "JP",
    dist: 10, countryOk: score > 0 }, extra || {});
const game = (date, qid, score) => ({ date, mode: "classic",
  n: 1, total: score, results: [row(qid, score)] });
const done130 = b => evOf(b).filter(e => e.type === "importDone").pop();
const apply130 = (b, imp, mode) => {
  b.T.setPending128(imp); b.T.applyImport(mode, false);
  return done130(b); };

// --- preview main count: duplicate games in file ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const g1 = game(shift(today, -1), "mly130a", 4000);
  const g2 = game(shift(today, -2), "mly130b", 4975);
  const shed = { date: g2.date, mode: "classic", n: 1,
    total: 4975 }; // shed copy of g2, fuller row wins
  const imp = b.T.parseImport(impFile({
    stats: { games: 1, streakBest: 0, daily: {},
      history: [g1, JSON.parse(JSON.stringify(g1)), shed, g2],
      collectionPlays: {}, wrongAtlas: {}, growthLedger: {},
      periodLedger: {}, makeupUsed: [] } }));
  assert(!imp.error, imp.error);
  assert.strictEqual(imp.stats.history.length, 2,
    "duplicates deduped at parse");
  assert.strictEqual(imp.stats.history[1].results.length, 1,
    "full row upgraded the shed copy");
  assert.strictEqual(imp.parseDropped115, 2,
    "removed copies counted dropped");
  assert(imp.stats.games >= 2 && imp.stats.games <= 2,
    "games evidence not inflated: " + imp.stats.games);
  b.T.sendPreview129(imp);
  const pv = evOf(b).find(e => e.type === "importPreview");
  assert.strictEqual(pv.games, 2, "preview main count distinct");
  const done = apply130(b, imp, "overwrite");
  assert.strictEqual(done.dropped, 2,
    "overwrite dropped matches preview parse excess");
  assert.strictEqual(b.T.stats().history.length, 2);
}

// --- old file missing ledgers: preview + heal persist ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const imp = b.T.parseImport(impFile({
    stats: { games: 1, streakBest: 0,
      daily: { [shift(today, -1)]: { total: 100,
        results: [row("mly130d", 100)] } },
      history: [{ date: shift(today, -1), mode: "classic",
        n: 1, total: 55, results: [row("mly130w", 55,
          { dist: 9000, countryOk: false })] }] } }));
  assert(!imp.error);
  assert.strictEqual(imp.missingLedgers130.join("/"),
    "题单账本/错题图鉴账本/成长账本/周期账本/补签记录");
  const lines = b.T.previewLines126(imp, 0);
  assert(lines.extra.includes("旧文件未带题单账本/错题图鉴账本"
    + "/成长账本/周期账本/补签记录"), lines.extra);
  assert(lines.extra.includes("未包含遇到过的街/收藏国家"
    + "/收藏市区/题库索引/遇到记录/纠错标记（保留本机）"),
    lines.extra);
  apply130(b, imp, "overwrite");
  const stored = JSON.parse(b.store.tg_stats02);
  assert(stored.wrongAtlas && Object.keys(
    stored.wrongAtlas.wrong || stored.wrongAtlas).length,
    "wrong ledger healed and persisted at landing: "
    + JSON.stringify(stored.wrongAtlas));
  assert(stored.growthLedger
    && Object.keys(stored.growthLedger).length,
    "growth ledger healed and persisted");
  assert(stored.periodLedger
    && Object.keys(stored.periodLedger).length,
    "period ledger healed and persisted");
  // a whole new file stays silent on both lines
  const whole = b.T.parseImport(impFile({
    stats: { games: 0, streakBest: 0, daily: {}, history: [],
      collectionPlays: {}, wrongAtlas: {}, growthLedger: {},
      periodLedger: {}, makeupUsed: [] },
    encounterStreets: [], favCountries: [], favPlaces: [],
    index: [], encounters: {}, qflags: {} }));
  const wl = b.T.previewLines126(whole, 0);
  assert(!wl.extra.includes("旧文件未带"), wl.extra);
  assert(!wl.extra.includes("未包含"), wl.extra);
}

// --- quota shed: daily rows shed, counted in dropped ---
{
  const daily = {};
  for (let i = 1; i <= 30; i++)
    daily[shift(today, -i)] = { total: 4975,
      results: [row("mly130q" + i, 4975,
        { country: "日本".repeat(40) })] };
  const file = impFile({
    stats: { games: 30, streakBest: 0, daily, history: [],
      collectionPlays: {}, wrongAtlas: {}, growthLedger: {},
      periodLedger: {}, makeupUsed: [] } });
  // measure the landed size, then cap just below it
  const probe = boot({ tg_rewash160: "1" }, "");
  apply130(probe, probe.T.parseImport(file), "overwrite");
  const full = probe.store.tg_stats02.length;
  const store = { tg_rewash160: "1",
    __quota130: { tg_stats02: full - 400 } };
  const b = boot(store, "");
  const done = apply130(b, b.T.parseImport(file), "overwrite");
  assert(done.dropped > 0,
    "quota-shed daily rows counted: " + done.dropped);
  const stored = JSON.parse(store.tg_stats02);
  assert.strictEqual(Object.keys(stored.daily).length, 30,
    "daily days survive row shedding");
  const shedDays = Object.values(stored.daily)
    .filter(d => !d.results).length;
  assert(shedDays > 0, "some daily rows shed");
  assert(Object.values(stored.daily)
    .every(d => d.total === 4975), "totals preserved");
  assert.strictEqual(done.dropped, shedDays,
    "dropped equals shed days");
}

// --- quota field failure counts, block not aborted ---
{
  const store = { tg_rewash160: "1",
    __quota130: { tg_favorites: 0 } };
  const b = boot(store, "");
  const imp = b.T.parseImport(impFile({
    favorites: ["mly130f1", "mly130f2"],
    encounters: { mly130e1: [2, Date.now() - 1000] },
    qflags: { mly130e1: "country" } }));
  const done = apply130(b, imp, "overwrite");
  assert.strictEqual(done.dropped, 2,
    "failed favorites write counted: " + done.dropped);
  assert(store.tg_encounters
    && store.tg_encounters.includes("mly130e1"),
    "encounters still landed after favorites failure");
  assert(store.tg_qflags
    && store.tg_qflags.includes("mly130e1"),
    "qflags still landed");
}

// --- index quota failure: added rows counted dropped ---
{
  const store = { tg_rewash160: "1",
    __quota130: { tg_index_v1: 0 } };
  const b = boot(store, "");
  const idx = [1, 2, 3].map(i => ["130idx" + i,
    35 + i, 139 + i, "JP", "seq" + i, 0, YEAR, 0.9]);
  const imp = b.T.parseImport(impFile({ index: idx }));
  assert.strictEqual(b.T.indexMergePreviewNew(imp.index), 3);
  const done = apply130(b, imp, "merge");
  assert.strictEqual(done.dropped, 3,
    "memory-only index rows counted: " + done.dropped);
}

// --- sliced export snapshot + future-year snapshot ---
{
  const idx = Array.from({ length: 5000 }, (_, i) =>
    ["130snap" + i, 35 + (i % 50) * 0.1, 139 + (i % 50) * 0.1,
     "JP", "seq" + i, 0, YEAR, 0.9]);
  const b = boot({ tg_rewash160: "1",
    tg_index_v1: JSON.stringify(idx) }, "");
  assert.strictEqual(b.T.indexLen129(), 5000);
  const p = b.T.exportTextSliced169(() => true,
    "tuxunguess-export-130.json");
  // mutate the live table mid-slice (midnight harvest)
  b.T.indexEntries130().push(["130late", 36, 140, "JP",
    "seqlate", 0, YEAR, 0.9]);
  const text = await p;
  assert(text && !text.includes("130late"),
    "late row did not half-enter the export");
  assert.strictEqual(JSON.parse(text).index.length, 5000);
  // snapshot-year gate: next-year row is future under
  // this year, due under next year, snapshot decides
  const fut = ["130fut", -40, -70, "JP", "seqf", 0, YEAR + 1, 0.9];
  assert.strictEqual(b.T.indexFuture130(fut, YEAR), true);
  assert.strictEqual(b.T.indexFuture130(fut, YEAR + 1), false);
  const imp = b.T.parseImport(impFile({ index: [fut] }));
  assert.strictEqual(b.T.indexMergePreviewNew(imp.index), 1,
    "future row fills leftover room in preview");
}

// --- sliced parse equals sync parse ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const file = impFile({
    index: Array.from({ length: 4500 }, (_, i) =>
      ["130sp" + i, 35 + (i % 40) * 0.1, 139 + (i % 40) * 0.1,
       "JP", "seq" + i, 0, YEAR, 0.9]) });
  const sync = b.T.parseImport(file);
  const sliced = await b.T.parseImportSliced130(file, () => true);
  assert.strictEqual(sliced.index.length, sync.index.length);
  assert.strictEqual(sliced.parseDropped115,
    sync.parseDropped115);
}

console.log("test_1122 OK");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
