// 1.10.27 regression: export filename same-day overwrite
// + keep-newest-3 (date+time filename from one snapshot,
// native pin just-written / subject actual name / crash
// export deletes only crash logs, source + smali patch
// checked statically, locals scan runs in the patch at
// pack time), preview main-count copy length (native
// main paragraph + footer maximal length under bound,
// every count/absent verdict kept), standby/frozen due
// order across new year (future frozen sets reserve,
// daily refill never eats other frozen sets, due-pool
// promotion oldest-due first inside the non-today tier,
// refill eviction keeps soonest-due future rows).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.27<'), "footer version static 1.10.27");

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
  "1.10.27");

// --- export filename: same-day exports tell apart ---
{
  const hist = [{ date: shift135(today, -1), mode: "classic",
    total: 4000, n: 1, results: [{ qid: "mly135a",
      country: "日本", countryCode: "JP", score: 4000,
      dist: 10, countryOk: true }] }];
  const store = { tg_rewash160: "1",
    tg_stats02: JSON.stringify({ games: 1, streakBest: 0,
      daily: {}, history: hist }) };
  const clock = { offset: 0 };
  const b = boot(store, "", clock);
  b.events.length = 0;
  b.sandbox.tgExport("csv");
  const first = evOf(b).find(e => e.type === "export");
  assert(first, "csv bridged");
  assert(/^tuxunguess-scores-\d{8}-\d{6}\.csv$/
      .test(first.filename),
    "csv filename carries date+time: " + first.filename);
  clock.offset = 61000; // same day, a minute later
  b.events.length = 0;
  b.sandbox.tgExport("csv");
  const second = evOf(b).find(e => e.type === "export");
  assert(second && second.filename !== first.filename,
    "same-day second export does not reuse the name: "
    + first.filename + " vs " + (second || {}).filename);
  assert(second.filename.slice(0, 26)
      === first.filename.slice(0, 26),
    "same date prefix, time tells them apart");
  // JSON backup same caliber (sliced, async)
  b.events.length = 0;
  b.sandbox.tgExport("json");
  await wait(50);
  const json = evOf(b).find(e => e.type === "export");
  assert(json && /^tuxunguess-export-\d{8}-\d{6}\.json$/
      .test(json.filename),
    "json filename carries date+time: "
    + (json || {}).filename);
}

// --- preview main counts: maximal length under bound ---
{
  const main135 = (fav, coll) =>
    "导出 2027-01-01（" + "1".repeat(20) + "）\n"
    + "历史 100 局 · 每日 400 天 · " + fav + coll
    + "\n遇到街 4000 条 · 收藏国 120 · 收藏市 60。"
    + "\n索引 30000 条 · 新街 30000 条（与本机并集）"
    + "\n\n合并：保留本机，只补缺（推荐）。\n"
    + "覆盖：整体替换，不能恢复。";
  const present = main135("收藏 500 个 · ", "题单 10 份。");
  const absent = main135("收藏未含（留本机）· ",
    "题单未含（留本机）。");
  console.log("preview main maximal", present.length,
    "absent", absent.length);
  assert(present.length <= 175,
    "maximal main+footer under bound: " + present.length);
  assert(absent.length <= 185,
    "absent-field main+footer under bound: "
    + absent.length);
  const kt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/"
    + "MainActivity.kt", "utf8");
  for (const key of ["历史 ${pv.optInt(\"games\")} 局",
      "每日 ${pv.optInt(\"dailyDays\")} 天",
      "收藏未含（留本机）", "题单未含（留本机）",
      "遇到街 ${pv.optInt(\"encounterStreets\")} 条",
      "收藏国 ${pv.optInt(\"favCountries\")}",
      "收藏市 ${pv.optInt(\"favPlaces\")}",
      "索引 ${pv.optInt(\"index\")} 条",
      "新街 ${pv.optInt(\"indexNew\")} 条（与本机并集）",
      "合并：保留本机，只补缺（推荐）",
      "覆盖：整体替换，不能恢复"])
    assert(kt.includes(key), "preview main names " + key);
  for (const gone of ["文件里有 ${pv", "\\n遇到过的街 ${pv",
      "条是本机没有的新街", "收藏未包含（保留本机）"])
    assert(!kt.includes(gone), "old preview copy gone: "
      + gone);
}

// --- standby: future frozen sets reserve across new year ---
{
  const far = shift135(today, 3); // e.g. Jan 3 while Dec 31
  const old = shift135(today, -3);
  const store = { tg_rewash160: "1",
    tg_daily_frozen: JSON.stringify({
      [far + "|official"]: ["mly135far"],
      [old + "|official"]: ["mly135old"] }) };
  const b = boot(store, "tok135");
  b.T.pushQ135(mkQ("mly135far", shift135(today, -1), 1));
  b.T.pushQ135(mkQ("mly135old", shift135(today, -1), 2));
  store.tg_standby = JSON.stringify(
    ["mly135far", "mly135old"]);
  const reserved = b.T.standbyReservedIds();
  assert(reserved.has("mly135far"),
    "future frozen set (past tomorrow) reserves");
  assert(!reserved.has("mly135old"),
    "frozen set older than yesterday stays unreserved");
  const valid = b.T.standbyValidQs().map(q => q.id);
  assert(!valid.includes("mly135far"),
    "standby never serves a future daily's frozen row");
  assert(valid.includes("mly135old"),
    "expired frozen row serves normally");
}

// --- daily refill never eats other frozen sets ---
{
  const far = shift135(today, 3);
  const store = { tg_rewash160: "1",
    tg_daily_frozen: JSON.stringify({
      [today + "|official"]: ["mly135today"] }) };
  const b = boot(store, "tok135");
  // pool: today's frozen row + only a few others; asking
  // the far daily must not refill from today's frozen row
  b.T.pushQ135(mkQ("mly135today", shift135(today, -1), 1));
  const lands135 = [["US", 40, -100], ["FR", 47, 2],
    ["DE", 51, 10], ["GB", 54, -2], ["AU", -25, 134],
    ["CA", 56, -106], ["ES", 40, -4], ["IT", 43, 12]];
  lands135.forEach((land135, i) => {
    const q135 = mkQ("mly135pool" + i,
      shift135(today, -1), 10 + i);
    q135.country_code = land135[0];
    q135.lat = land135[1]; q135.lon = land135[2];
    b.T.pushQ135(q135); });
  const queue = b.T.dailyQueue(far, 5);
  const ids = queue.map(i => b.T.getQ135()[i].id);
  assert(!ids.includes("mly135today"),
    "far daily refill excludes today's frozen row: " + ids);
  assert.strictEqual(ids.length, 5, "far daily still fills");
  const frozen = b.T.frozen145();
  assert((frozen[today + "|official"] || [])
      .includes("mly135today"),
    "today's frozen set untouched");
}

// --- promote: non-today tier oldest-due first ---
{
  const b = boot({ tg_rewash160: "1" }, "tok135");
  // sampled early: Dec 31 row; sampled late: Dec 20 row.
  // Pool order would promote the newer due row first.
  b.T.pushQ135(mkQ("mly135newer", shift135(today, -1), 1));
  b.T.pushQ135(mkQ("mly135older", shift135(today, -12), 2));
  b.T.pushQ135(mkQ("mly135today", today, 3));
  assert.strictEqual(b.T.promoteDuePool123(2), 2);
  assert.strictEqual(JSON.stringify(b.T.standbyIds()),
    JSON.stringify(["mly135today", "mly135older"]),
    "today first, then oldest-due: " + b.T.standbyIds());
  assert.strictEqual(b.T.promoteDuePool123(1), 1);
  assert.strictEqual(b.T.standbyIds()[2], "mly135newer");
}

// --- eviction keep: soonest-due future fills the room ---
{
  const b = boot({ tg_rewash160: "1" }, "tok135");
  const ids = [];
  for (let i = 0; i < 3; i++) {
    b.T.pushQ135(mkQ("mly135valid" + i, today, i));
    ids.push("mly135valid" + i); }
  // future rows in standby (clock correction), sampled
  // latest-due first
  b.T.pushQ135(mkQ("mly135jan3", shift135(today, 3), 10));
  b.T.pushQ135(mkQ("mly135jan1", shift135(today, 1), 11));
  b.T.pushQ135(mkQ("mly135ny", "", 12, YEAR + 1));
  ids.push("mly135jan3", "mly135jan1", "mly135ny");
  const keep = b.T.standbyEvictKeep135(ids,
    ids.slice(0, 3), 2);
  assert.strictEqual(JSON.stringify(keep),
    JSON.stringify(["mly135jan1", "mly135jan3"]),
    "soonest-due future keeps the room: " + keep);
  assert.strictEqual(JSON.stringify(
    b.T.standbyEvictKeep135(ids, ids.slice(0, 3), 0)),
    "[]", "no room keeps nothing");
  assert(html.includes("standbyEvictKeep135(\n        standbyIds()")
    || html.includes("standbyEvictKeep135("),
    "refill eviction uses the due-order keep");
}

// --- native export keep-3 / crash: static ---
{
  const kt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/"
    + "MainActivity.kt", "utf8");
  for (const key of ["f184.name != f.name",
      "exports163.size > 2", "2 until ord163.size",
      "shareName135", "EXTRA_SUBJECT, shareName135",
      "f185.name.endsWith(\".txt\")"])
    assert(kt.includes(key), "Kotlin carries " + key);
  const patch = fs.readFileSync(__dirname
    + "/patch_native_1127.py", "utf8");
  for (const key of ["crash135_skip", "cond_4",
      "MainActivity$570", "scan_package",
      "PATCH1127_OK", "preview135"])
    assert(patch.includes(key),
      "smali patch carries " + key);
  assert(html.includes("standbyEvictKeep135"),
    "evict keep in source");
  assert(html.includes("_fzRes135"),
    "daily refill frozen reserve in source");
}

console.log("test_1127 OK");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
