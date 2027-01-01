// 1.10.26 regression: CSV export receipt (oversize
// sheds oldest rows under the bridge cap instead of
// refusing whole, future-dated rows shed first, shed
// count rides shed133 with no pre-share notice, empty
// history shares nothing; native receipt branches on
// .csv, source + smali patch checked statically,
// locals scan runs in the patch at pack time), preview
// copy length (maximal file stays under the bound,
// every named field/verdict still present, duplicate
// bad-setting names deduped), pool quota shed order
// across new year (future room soonest-due first in
// cap/load, quota/prune shed latest-due first, one
// snapshot day per build).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.26<'), "footer version static 1.10.26");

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

function boot(store, token, clock) {
  const els = {}, events = [];
  class FakeImage {
    constructor() { this.complete = false; this.naturalWidth = 0; this.dataset = {}; }
    set src(v) { this._src = v; this.complete = true; this.naturalWidth = 256;
      if (this.onload) setTimeout(() => this.onload(), 0); }
    get src() { return this._src; }
    removeAttribute() { this._src = ""; }
  }
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...a) {
      super(...(a.length ? a
        : [RealDate.now() + (clock ? clock.offset : 0)])); }
    static now() {
      return RealDate.now() + (clock ? clock.offset : 0); } }
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    Date: FakeDate,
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
      indexFuture130: indexFuture120,
      settings131: () => ({ filter: qFilter, rules,
        tile: tileConfig.id, src: tileSrc, logOn,
        practice: lastCountryCode,
        cacheGames: cacheGamesLimit() }),
      Q131: () => Q,
      flushLedgerSliced131: flushLedgerSliced168,
      savePoolSliced131: savePoolSliced168,
      setLedgerDirty131: () => { _ledgerDirty = true; },
      setPoolDirty131: () => { _poolDirty142 = true; },
      histDedupe131,
      previewSliced132: indexMergePreviewNewSliced169,
      mergeSliced132: indexMergeRowsSliced171,
      saveIndexSliced132: saveIndexSliced167,
      indexSaveSliced132: indexSaveSliced171,
      setIndex132: rows => { _indexCache = rows;
        _indexAux = null; _indexDirty141 = true; },
      indexCache132: () => _indexCache,
      shed133: () => _exportShed128,
      quotaShed133: indexQuotaShed133,
      dropParts133, exportCsv, exportCsvShed134,
      bridgeLen134: exportBridgeLen128,
      poolItems134: poolItems168,
      poolQuotaShed134, poolDueKey134,
      loadPool134: loadOfficialPool,
      prunePool134: pruneOfficialCache,
      savePoolNow134: saveOfficialPoolNow142 };`, sandbox);
  return { T: sandbox.__T128, sandbox, store, events, els };
}

const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const today = dsOf(new Date());
const YEAR = new Date().getFullYear();
const impFile = extra => JSON.stringify(Object.assign({
  app: "TuxunGuess", kind: "tuxunguess-export", schema: 1,
  version: "1.10.26",
  stats: { games: 1, streakBest: 0, daily: {}, history: [] },
  favorites: [], collections: [], rulePresets: [] }, extra || {}));
const wait = ms => new Promise(r => setTimeout(r, ms));
const evOf = b => b.events.map(e => {
  try { return JSON.parse(e); } catch (_) { return {}; } });

(async () => {
assert.strictEqual(boot({ tg_rewash160: "1" }, "").T.VERSION,
  "1.10.26");
const shift134 = (ds, days) => {
  const d = new Date(ds + "T12:00:00");
  d.setDate(d.getDate() + days); return dsOf(d); };

// --- CSV: empty history shares nothing, says so ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  b.events.length = 0;
  b.sandbox.tgExport("csv");
  const evs = evOf(b);
  assert(!evs.some(e => e.type === "export"),
    "header-only CSV not bridged");
  assert(evs.some(e => e.type === "notice" &&
    e.text.includes("还没有成绩记录")),
    "empty CSV notice: " + JSON.stringify(evs));
  const built = b.T.exportCsvShed134("x.csv");
  assert.strictEqual(built.rows134, 0);
  assert.strictEqual(built.shed134, 0);
}

// --- CSV: small history unchanged, shed 0 ---
{
  const hist = [{ date: shift134(today, -1), mode: "classic",
    total: 4000, n: 1, results: [{ qid: "mly134a",
      country: "日本", countryCode: "JP", score: 4000,
      dist: 10, countryOk: true }] }];
  const b = boot({ tg_rewash160: "1",
    tg_stats02: JSON.stringify({ games: 1, streakBest: 0,
      daily: {}, history: hist }) }, "");
  b.events.length = 0;
  b.sandbox.tgExport("csv");
  const exp = evOf(b).find(e => e.type === "export");
  assert(exp && exp.kind === "csv", "csv bridged");
  assert.strictEqual(exp.shed133, 0);
  assert.strictEqual(exp.text, b.T.exportCsv(),
    "under-cap CSV byte-identical to exportCsv");
  assert(!evOf(b).some(e => e.type === "notice"),
    "no notice before the share");
}

// --- CSV: streak-heavy history sheds, never refuses ---
{
  const hist = [];
  // future-dated game first in history order: filler,
  // sheds before every real game
  hist.push({ date: shift134(today, 30), mode: "streak",
    total: 8000000, n: 2000, results: Array.from(
      { length: 2000 }, (_, i) => ({ qid: "mly134fut" + i,
        country: "国".repeat(80), countryCode: "JP",
        score: 4000, dist: 10, countryOk: true,
        judgeName: "判".repeat(80) })) });
  // history order is chronological, tail newest
  // (the histCap119 caliber)
  for (let g = 98; g >= 0; g--) {
    hist.push({ date: shift134(today, -g - 1),
      mode: "streak", total: 8000000, n: 2000,
      results: Array.from({ length: 2000 }, (_, i) => ({
        qid: "mly134g" + g + "_" + i,
        country: "国".repeat(80), countryCode: "JP",
        score: 4000, dist: 10, countryOk: true,
        judgeName: "判".repeat(80) })) }); }
  const b = boot({ tg_rewash160: "1",
    tg_stats02: JSON.stringify({ games: 100,
      streakBest: 0, daily: {}, history: hist }) }, "");
  const name = "tuxunguess-scores-20270101.csv";
  const built = b.T.exportCsvShed134(name);
  assert(built.shed134 > 0, "oversize CSV sheds rows");
  assert.strictEqual(built.shed134 + built.rows134,
    200000, "kept + shed = whole history");
  assert(b.T.bridgeLen134("csv", name, built.text134)
    <= 8000000, "shed CSV within bridge cap: " +
    b.T.bridgeLen134("csv", name, built.text134));
  assert(!built.text134.includes("mly134fut"),
    "future-dated rows shed first");
  assert(built.text134.includes("mly134g0_0"),
    "newest due game kept whole");
  assert(!built.text134.includes("mly134g98_"),
    "oldest due game shed");
  // kept rows stay in history order
  const lines = built.text134.split("\n");
  assert.strictEqual(lines.length, built.rows134 + 1);
  assert(lines[lines.length - 1].includes("mly134g0_1999"),
    "last kept row is the newest game tail");
  assert(!lines[1].includes("mly134g98_"),
    "first kept row is past the oldest games");
  b.events.length = 0;
  b.sandbox.tgExport("csv");
  const evs = evOf(b);
  const exp = evs.find(e => e.type === "export");
  assert(exp, "oversize CSV still bridges");
  assert.strictEqual(exp.shed133, built.shed134,
    "shed count rides the export event");
  assert(!evs.some(e => e.type === "notice"),
    "no pre-share notice, receipt is native after-chooser");
  assert(b.events[evs.indexOf(exp)].length <= 8000000,
    "bridged payload within native cap");
}

// --- preview copy length: maximal file under bound ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const imp = { error: "",
    rulePresets: [1, 2, 3, 4, 5],
    qflags: Object.fromEntries(Array.from(
      { length: 200 }, (_, i) => ["mly" + i, 1])),
    encounters: Object.fromEntries(Array.from(
      { length: 2000 }, (_, i) => ["mly" + i, [1, 0]])),
    officialTotal: 999999999, indexShed: 1000000,
    missingLedgers130: ["题单账本", "错题图鉴账本",
      "成长账本", "周期账本", "补签记录"],
    encounterStreets: null, favCountries: null,
    favPlaces: null, index: null,
    favorites: Array.from({ length: 500 },
      (_, i) => "mly134fav" + i),
    collections: Array.from({ length: 10 }, (_, i) => ({
      id: "c" + i, name: "题单" + i,
      qids: ["mly134q" + i] })),
    settings: { filter: { disabled: Array(300).fill("JP"),
        googleOnly: true, balancer: true },
      rules: { timeLimit: 300, noMove: true,
        countryOnly: true, blinkStart: true },
      tile: { id: "maptiler-street",
        customTpl: "https://x/{z}/{x}/{y}" },
      cacheGames: 20, countryPractice: "JP",
      logOn: true },
    nativeSettings: { themeMode: "system",
      dynamic: true, a11yFont: 1.15,
      reduceMotion: true, contrast: true,
      mapLeft: true, haptics: true,
      strength: "medium", reminderOn: true,
      reminderHour: 20, reminderMinute: 30 },
    settingsBad132: ["筛选", "筛选", "规则部分项",
      "地图源", "自定义模板", "缓存局数", "保存日志",
      "专练国家", "外观主题", "动态色", "字号",
      "减弱动效", "高对比", "地图左手", "震动",
      "震动强度", "提醒开关", "提醒时间"],
    stats: { history: Array.from({ length: 100 },
        (_, i) => ({ date: shift134(today, -i - 1),
          mode: "classic", total: 1000, n: 1,
          results: [{ qid: "mly134h" + i, score: 1000,
            country: "日本", countryCode: "JP",
            dist: 10, countryOk: true }] })),
      daily: Object.fromEntries(Array.from(
        { length: 400 }, (_, i) =>
          [shift134(today, -i - 1), { total: 4000 }])) } };
  const lines = b.T.previewLines126(imp, 30000);
  const total = lines.extra.length + lines.settings.length;
  console.log("preview maximal total", total,
    "extra", lines.extra.length,
    "settings", lines.settings.length);
  assert(total <= 620,
    "maximal preview copy under bound: " + total +
    "\n" + lines.extra + lines.settings);
  // every named field/verdict still present
  for (const key of ["预设 5 套", "纠错标记 200 个",
      "遇到记录 2000 条", "累计抽题 999999999",
      "导出少带索引 1000000 条", "旧文件未带题单账本",
      "未包含遇到过的街", "预计丢弃",
      "禁用300国", "仅Google开", "均衡开",
      "限时 300 秒", "禁移动", "只猜国家", "眨眼开局",
      "地图源 maptiler-street", "缓存 20 局",
      "专练 JP", "保存日志开", "外观 跟随系统",
      "动态色开", "字号 1.15", "减弱动效开",
      "高对比开", "地图左手开", "震动开（中）",
      "提醒 20:30", "无效（覆盖保留本机）",
      "（仅覆盖生效）"])
    assert((lines.extra + lines.settings).includes(key),
      "preview still names " + key);
  assert.strictEqual(
    (lines.settings.match(/筛选/g) || []).length, 1,
    "duplicate bad-setting name deduped");
}

// --- pool: cap future room soonest-due first ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const Q = b.T.Q131();
  const mk = (id, date, year) => ({ id, country: "Japan",
    country_cn: "日本", country_code: "JP", lat: 35,
    lon: 139, author: "", heading: 0,
    year: year || YEAR, date, w: 0, h: 0,
    remote: "https://example.invalid/" + id + ".jpg",
    remoteLow: "", seq: "", imgId: id, quality: 0.9 });
  for (let i = 0; i < 590; i++)
    Q.push(mk("mly134due" + i, shift134(today, -1)));
  // next-year batch sampled BEFORE tomorrow rows
  for (let i = 0; i < 20; i++)
    Q.push(mk("mly134ny" + i, "", YEAR + 1));
  for (let i = 0; i < 20; i++)
    Q.push(mk("mly134tm" + i, shift134(today, 1)));
  const built = b.T.poolItems134();
  assert.strictEqual(built.items.length, 600);
  const ids = built.items.map(q => q.id);
  assert(ids.includes("mly134tm0") &&
    ids.includes("mly134tm9"),
    "tomorrow rows take the future room");
  assert(!ids.some(id => id.startsWith("mly134ny")),
    "next-year batch crowded out, not tomorrow rows");
  assert.strictEqual(b.T.poolDueKey134(
    { date: shift134(today, 1), year: YEAR }, today),
    shift134(today, 1));
  assert.strictEqual(b.T.poolDueKey134(
    { date: "", year: YEAR + 1 }, today),
    (YEAR + 1) + "-01-01");
  // quota shed: due oldest, then future latest-due
  const items = [], keep = [], due = [];
  for (let i = 0; i < 100; i++) {
    items.push({ id: "due" + i }); keep.push(0);
    due.push(""); }
  const futDates = [shift134(today, 1),
    shift134(today, 30), (YEAR + 1) + "-01-01",
    shift134(today, 2)];
  futDates.forEach((d, i) => {
    items.push({ id: "fut" + i }); keep.push(1);
    due.push(d); });
  items.push({ id: "ref0" }); keep.push(2); due.push("");
  const shed = b.T.poolQuotaShed134(items, keep, due, 102);
  const keptIds = shed.items.map(q => q.id);
  assert(!keptIds.some(id => id.startsWith("due")),
    "due rest shed first");
  assert(keptIds.includes("fut0") &&
    keptIds.includes("fut3") && keptIds.includes("ref0"),
    "soonest-due future + referenced survive: " + keptIds);
  assert(!keptIds.includes("fut1") &&
    !keptIds.includes("fut2"),
    "latest-due future shed before soonest-due");
  // sync save under quota uses the same caliber
  const store = { tg_rewash160: "1",
    __quota130: { tg_official_pool: 60000 } };
  const b2 = boot(store, "");
  const Q2 = b2.T.Q131();
  for (let i = 0; i < 590; i++)
    Q2.push(mk("mly134sdue" + i, shift134(today, -1)));
  for (let i = 0; i < 10; i++)
    Q2.push(mk("mly134stm" + i, shift134(today, 1)));
  b2.T.savePoolNow134();
  const pool = JSON.parse(store.tg_official_pool);
  assert(pool.items.some(q => q.id === "mly134stm0"),
    "sync quota save keeps tomorrow rows");
  assert(!pool.items.some(q => q.id === "mly134sdue0"),
    "sync quota save sheds oldest due first");
}

// --- pool: prune sheds latest-due future first ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const Q = b.T.Q131();
  const mk = (id, date, year) => ({ id, country: "Japan",
    country_cn: "日本", country_code: "JP", lat: 35,
    lon: 139, author: "", heading: 0,
    year: year || YEAR, date, w: 0, h: 0,
    remote: "https://example.invalid/" + id + ".jpg",
    remoteLow: "", seq: "", imgId: id, quality: 0.9 });
  for (let i = 0; i < 600; i++)
    Q.push(mk("mly134pdue" + i, shift134(today, -1)));
  Q.push(mk("mly134pny", "", YEAR + 1));
  Q.push(mk("mly134ptm", shift134(today, 1)));
  const before = Q.length;
  b.T.prunePool134(2);
  const ids = new Set(Q.map(q => q.id));
  assert(!ids.has("mly134pdue0") &&
    !ids.has("mly134pdue1"),
    "prune spends due rest first");
  assert(ids.has("mly134ptm") && ids.has("mly134pny"),
    "future rows survive while due rest remains");
  // budget = remaining due rest + exactly one future
  b.T.prunePool134(599);
  const ids2 = new Set(Q.map(q => q.id));
  assert(!ids2.has("mly134pny"),
    "prune sheds latest-due future before tomorrow");
  assert(ids2.has("mly134ptm"),
    "tomorrow row is the last future row standing");
  assert(Q.length < before);
}

// --- pool: load over-cap pick soonest-due first ---
{
  const items = [];
  const mkItem = (id, date, year) => ({ id,
    country: "Japan", country_cn: "日本",
    country_code: "JP", lat: 35 + items.length * 0.01,
    lon: 139, author: "", heading: 0,
    year: year || YEAR, date, w: 0, h: 0,
    remote: "https://example.invalid/" + id + ".jpg",
    remoteLow: "", seq: "", imgId: id, quality: 0.9 });
  // future alone overflows the cap: soonest-due
  // future rows win the room (1.10.13 future-before-
  // due load caliber), next-year batch sheds first
  for (let i = 0; i < 10; i++)
    items.push(mkItem("mly134ldue" + i,
      shift134(today, -1)));
  for (let i = 0; i < 620; i++)
    items.push(mkItem("mly134lny" + i, "", YEAR + 1));
  for (let i = 0; i < 20; i++)
    items.push(mkItem("mly134ltm" + i,
      shift134(today, 1)));
  const store = { tg_rewash160: "1",
    tg_official_pool: JSON.stringify(
      { savedAt: Date.now(), items }) };
  const b = boot(store, "");
  const Q = b.T.Q131();
  const base = Q.length;
  b.T.loadPool134();
  const ids = new Set(Q.slice(base).map(q => q.id));
  assert(ids.has("mly134ltm0") && ids.has("mly134ltm19"),
    "load pick keeps every tomorrow row");
  assert.strictEqual([...ids].filter(
    id => id.startsWith("mly134lny")).length, 580,
    "next-year batch fills only leftover room");
  assert(![...ids].some(
    id => id.startsWith("mly134ldue")),
    "due tail sheds after future in load caliber");
}

// --- native CSV receipt: static ---
{
  const kt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/"
    + "MainActivity.kt", "utf8");
  for (const key of ["exportReceipt133", "name134",
      "CSV 里少带了", "条最旧记录",
      "题库索引太多，备份里少带了"])
    assert(kt.includes(key), "Kotlin carries " + key);
  const patch = fs.readFileSync(__dirname
    + "/patch_native_1126.py", "utf8");
  for (const key of ["exportReceipt133",
      "receipt134_shed_done", ".csv", "scan_package",
      "PATCH1126_OK"])
    assert(patch.includes(key),
      "smali patch carries " + key);
  assert(html.includes("exportCsvShed134"),
    "CSV shed in source");
  assert(html.includes("poolQuotaShed134"),
    "pool quota shed caliber in source");
  assert(!html.includes("CSV 超过上限，已取消导出"),
    "whole-CSV refusal gone");
}

console.log("test_1126 OK");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
