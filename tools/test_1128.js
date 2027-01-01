// 1.10.28 regression: crash-log filename (date+time
// name in both native twins, keep-newest-3 .txt with
// just-written pinned, subject names the file, Boot
// safe-page twin no longer deletes every export, the
// 1.10.27 smali delete loop that clobbered its length
// register is gone; source + smali patch checked
// statically, locals scan runs in the patch at pack
// time), preview overall length (native main+footer
// and JS extra/settings bounded together, every named
// field/verdict kept), materialize race due order
// (guaranteed-due oldest year launches first inside
// the distinct and spare segments, current-year and
// unknown-year rows after).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.28<'), "footer version static 1.10.28");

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
      savePoolNow134: saveOfficialPoolNow142,
      standbyReservedIds, standbyValidQs, standbyIds,
      promoteDuePool123, standbyEvictKeep135, dailyQueue,
      matDueOrder136,
      frozen145, refillStandby, standbyValidCount,
      pushQ135: q => { Q.push(q); qMutated(); },
      getQ135: () => Q };`, sandbox);
  return { T: sandbox.__T128, sandbox, store, events, els };
}

const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const today = dsOf(new Date());
const YEAR = new Date().getFullYear();

const shift135 = (ds, days) => {
  const d = new Date(ds + "T12:00:00");
  d.setDate(d.getDate() + days); return dsOf(d); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const evOf = b => b.events.map(e => {
  try { return JSON.parse(e); } catch (_) { return {}; } });
const mkQ = (id, date, i, year) => ({ id, country: "Japan",
  country_cn: "日本", country_code: "JP",
  lat: 30 + (i || 0) * 0.05, lon: 139.69, author: "a135" + id,
  heading: 0, year: year || YEAR, date, w: 0, h: 0,
  quality: 0.9, quality_score: 90, seq: "seq" + id,
  remote: "https://example.invalid/" + id + ".jpg",
  remoteLow: "", imgId: id });


(async () => {
assert.strictEqual(boot({ tg_rewash160: "1" }, "").T.VERSION,
  "1.10.28");

// --- preview overall: maximal file, main + JS together ---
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
      (_, i) => "mly136fav" + i),
    collections: Array.from({ length: 10 }, (_, i) => ({
      id: "c" + i, name: "题单" + i,
      qids: ["mly136q" + i] })),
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
        (_, i) => ({ date: shift135(today, -i - 1),
          mode: "classic", total: 1000, n: 1,
          results: [{ qid: "mly136h" + i, score: 1000,
            country: "日本", countryCode: "JP",
            dist: 10, countryOk: true }] })),
      daily: Object.fromEntries(Array.from(
        { length: 400 }, (_, i) =>
          [shift135(today, -i - 1), { total: 4000 }])) } };
  const lines = b.T.previewLines126(imp, 30000);
  const jsTotal = lines.extra.length + lines.settings.length;
  // native main+footer replica, maximal counts (the
  // absent-field variant rides the JS absent list in
  // this same maximal file)
  const main136 = "导出2027-01-01（" + "1".repeat(20) + "）\n"
    + "历史100局·每日400天·收藏500个·题单10份。"
    + "\n遇到街4000条·收藏国120·收藏市60。"
    + "\n索引30000条·新街30000条（与本机并集）"
    + "\n\n合并保留本机，只补缺（推荐）；"
    + "覆盖整体替换，不能恢复。";
  const overall = main136.length + jsTotal;
  console.log("preview overall maximal", overall,
    "main", main136.length, "js", jsTotal,
    "extra", lines.extra.length,
    "settings", lines.settings.length);
  assert(overall <= 620,
    "maximal overall preview under bound: " + overall
    + "\n" + main136 + lines.extra + lines.settings);
  for (const key of ["预设5套", "纠错200个",
      "遇到2000条", "累计999999999",
      "少带索引1000000条", "旧文件缺题单账本",
      "未含遇到街/收藏国/收藏市/索引",
      "预计丢：合并", "禁用300国", "仅Google开",
      "均衡开", "限时300秒", "禁移动", "只猜国家",
      "眨眼开局", "地图源maptiler-street", "缓存20局",
      "专练JP", "日志开", "外观跟随系统",
      "动态色开", "字号1.15", "减弱动效开",
      "高对比开", "地图左手开", "震动开（中）",
      "提醒20:30", "无效（覆盖留本机）",
      "（仅覆盖生效）", "合并新增："])
    assert((lines.extra + lines.settings).includes(key),
      "preview still names " + key);
  const kt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/"
    + "MainActivity.kt", "utf8");
  for (const key of ["历史${pv.optInt(\"games\")}局·",
      "每日${pv.optInt(\"dailyDays\")}天·",
      "收藏未含（留本机）·", "题单未含（留本机）。",
      "遇到街${pv.optInt(\"encounterStreets\")}条",
      "收藏国${pv.optInt(\"favCountries\")}",
      "收藏市${pv.optInt(\"favPlaces\")}",
      "索引${pv.optInt(\"index\")}条·新街",
      "合并保留本机，只补缺（推荐）；",
      "覆盖整体替换，不能恢复"])
    assert(kt.includes(key), "preview main names " + key);
  assert(!kt.includes("合并：保留本机"),
    "old two-line footer gone");
}

// --- materialize race due order ---
{
  const b = boot({ tg_rewash160: "1" }, "tok136");
  const row = (id, year) => [id, 35, 139, "JP", "",
    0, year, 0.9, "", "Japan", "日本", 0, 0];
  const picked = [row("cur1", YEAR), row("old19", 2019),
    row("mid25", 2025), row("cur2", YEAR),
    row("spareCur", YEAR), row("spareOld", 2020),
    row("spareUnknown", null), row("spareFuture", YEAR + 1)];
  const ordered = b.T.matDueOrder136(picked, 4, YEAR)
    .map(e => e[0]);
  assert.strictEqual(JSON.stringify(ordered),
    JSON.stringify(["old19", "mid25", "cur1", "cur2",
      "spareOld", "spareCur", "spareFuture",
      "spareUnknown"]),
    "due-first inside distinct and spare segments: "
    + ordered);
  // force-country shape: one segment, stable in a year
  const one = b.T.matDueOrder136(
    [row("a", YEAR), row("b", 2021), row("c", 2021)],
    3, YEAR).map(e => e[0]);
  assert.strictEqual(JSON.stringify(one),
    JSON.stringify(["b", "c", "a"]),
    "single segment oldest first, stable: " + one);
  assert(html.includes("matDueOrder136(picked,_distinct136"),
    "materialize launch order uses due order");
  assert(html.includes("_distinct136=pickedLen390"),
    "distinct segment recorded before spares");
}

// --- crash filename: native twins, static ---
{
  const kt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/"
    + "MainActivity.kt", "utf8");
  const bootKt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/"
    + "Boot.kt", "utf8");
  for (const [name, src] of [["MainActivity", kt],
      ["Boot", bootKt]]) {
    for (const key of ["stamp136",
        "tuxunguess-crash-$stamp136.txt",
        "count136", "oldest136",
        "EXTRA_SUBJECT, f.name"])
      assert(src.includes(key),
        name + " crash export carries " + key);
    assert(!src.includes("tuxunguess-crash-log.txt"),
      name + " fixed crash filename gone");
  }
  assert(!bootKt.slice(bootKt.indexOf("fun exportLog"))
    .includes("forEach { it.delete() }"),
    "Boot export no longer deletes every export file");
  const patch = fs.readFileSync(__dirname
    + "/patch_native_1128.py", "utf8");
  for (const key of ["crash136", "BootActivity",
      "yyyyMMdd-HHmmss", "scan_package",
      "PATCH1128_OK", "preview136"])
    assert(patch.includes(key),
      "smali patch carries " + key);
}

console.log("test_1128 OK");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
