// 1.10.24 regression: sliced index across new year
// (row gate under the snapshot year in preview/merge,
// cap judged under the old year restored/re-capped
// instead of landing after the flip), settings drops
// named (invalid file fields named in preview, landing
// failures named in the importDone receipt), native
// settings receipt (export injection / import commit
// failures append a named notice, source + smali patch
// checked statically; the package locals scan runs in
// the patch script at pack time).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.24<'), "footer version static 1.10.24");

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
      indexCache132: () => _indexCache };`, sandbox);
  return { T: sandbox.__T128, sandbox, store, events, els };
}

const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const today = dsOf(new Date());
const YEAR = new Date().getFullYear();
const impFile = extra => JSON.stringify(Object.assign({
  app: "TuxunGuess", kind: "tuxunguess-export", schema: 1,
  version: "1.10.24",
  stats: { games: 1, streakBest: 0, daily: {}, history: [] },
  favorites: [], collections: [], rulePresets: [] }, extra || {}));
const wait = ms => new Promise(r => setTimeout(r, ms));
const evOf = b => b.events.map(e => {
  try { return JSON.parse(e); } catch (_) { return {}; } });

(async () => {
assert.strictEqual(boot({ tg_rewash160: "1" }, "").T.VERSION,
  "1.10.24");
const done132 = b => evOf(b).filter(e => e.type === "importDone").pop();
const apply132 = (b, imp, mode) => {
  b.T.setPending128(imp); b.T.applyImport(mode, false);
  return done132(b); };

// --- settings drops named: invalid file fields in preview ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const imp = b.T.parseImport(impFile({
    settings: {
      filter: "junk",
      rules: { timeLimit: 999, noMove: "yes" },
      tile: { id: "no-such-source", customTpl: "" },
      cacheGames: 7, logOn: "yes", countryPractice: "Z1" },
    nativeSettings: {
      themeMode: "blue", dynamic: "yes", a11yFont: 2,
      strength: "huge", reminderHour: 99,
      reminderMinute: -1, haptics: false } }));
  const lines = b.T.previewLines126(imp, 0);
  for (const name of ["筛选", "规则部分项", "地图源",
      "缓存局数", "保存日志", "专练国家", "外观主题",
      "动态色", "字号", "震动强度", "提醒时间"])
    assert(lines.settings.includes(name),
      "preview names invalid " + name + ": " + lines.settings);
  assert(lines.settings.includes("无效（覆盖保留本机）"),
    "preview says invalid fields keep local: " + lines.settings);
  assert.strictEqual(imp.nativeSettings.haptics, false,
    "valid native field still parses");
  assert.strictEqual(imp.settings.filter, null);
  // credential custom template named, tile itself lands
  const imp2 = b.T.parseImport(impFile({
    settings: { tile: { id: "custom",
      customTpl: "https://x.example/{z}/{x}/{y}.png?key=sekret" } } }));
  const lines2 = b.T.previewLines126(imp2, 0);
  assert(lines2.settings.includes("自定义模板"),
    "preview names dropped credential template: "
    + lines2.settings);
  assert.strictEqual(imp2.settings.tile.customTpl, "");
  // clean file: no invalid naming
  const imp3 = b.T.parseImport(impFile({
    settings: { filter: { disabled: [], googleOnly: false,
        balancer: true },
      rules: { timeLimit: 0, noMove: false,
        countryOnly: false, blinkStart: false },
      tile: { id: "esri-street", customTpl: "" },
      cacheGames: 10, logOn: true, countryPractice: "" },
    nativeSettings: { themeMode: "dark", dynamic: true,
      a11yFont: 1.15, haptics: true, strength: "light",
      reminderOn: true, reminderHour: 20,
      reminderMinute: 30 } }));
  const lines3 = b.T.previewLines126(imp3, 0);
  assert(!lines3.settings.includes("无效"),
    "clean settings preview has no invalid naming: "
    + lines3.settings);
  assert.strictEqual(imp3.settingsBad132.length, 0);
}

// --- settings drops named: landing failures in receipt ---
{
  const settings = {
    filter: { disabled: ["US"], googleOnly: false,
      balancer: true },
    rules: { timeLimit: 60, noMove: true,
      countryOnly: false, blinkStart: false },
    tile: { id: "esri-street", customTpl: "" },
    cacheGames: 5, logOn: false, countryPractice: "FR" };
  const local = { tg_rewash160: "1",
    tg_filter: JSON.stringify({ disabled: [],
      googleOnly: false, balancer: true }),
    tg_rules: JSON.stringify({ timeLimit: 0,
      noMove: false, countryOnly: false, blinkStart: false }),
    tg_tile_config: JSON.stringify({ id: "osm",
      customTpl: "" }),
    tg_cache_games: "20", tg_log_on: "1",
    tg_country_practice: "JP" };
  const store = Object.assign({}, local, { __quota130: {
    tg_rules: 0, tg_log_on: 0 } });
  const b = boot(store, "");
  const done = apply132(b,
    b.T.parseImport(impFile({ settings })), "overwrite");
  assert.strictEqual(done.dropped, 2);
  assert.strictEqual(done.settingsDropped132, "规则/保存日志",
    "landing receipt names failed settings: "
    + done.settingsDropped132);
  const store2 = Object.assign({}, local, { __quota130: {
    tg_filter: 0, tg_rules: 0, tg_tile_config: 0,
    tg_cache_games: 0, tg_log_on: 0,
    tg_country_practice: 0 } });
  const b2 = boot(store2, "");
  const done2 = apply132(b2,
    b2.T.parseImport(impFile({ settings })), "overwrite");
  assert.strictEqual(done2.settingsDropped132,
    "筛选/规则/地图源/缓存局数/保存日志/专练国家",
    "all six named in order: " + done2.settingsDropped132);
  // clean landing: empty receipt
  const b3 = boot(Object.assign({}, local), "");
  const done3 = apply132(b3,
    b3.T.parseImport(impFile({ settings })), "overwrite");
  assert.strictEqual(done3.settingsDropped132, "");
}

// --- sliced index across new year: row gate snapshot ---
{
  // clock pinned to Dec 31 of the current year at boot
  const dec31 = new Date(YEAR, 11, 31, 23, 0, 0).getTime();
  const clock = { offset: dec31 - Date.now() };
  const b = boot({ tg_rewash160: "1" }, "", clock);
  const row132 = (id, i, year) => [id, 20 + i * 0.01,
    130 + (i % 50) * 0.01, "JP", "", 0, year, null,
    "", "", "", 0, 0];
  // year+2 rows: gate rejects under Dec-31 year, would
  // admit after the flip if it read the live year
  const rows = [];
  for (let i = 0; i < 2500; i++)
    rows.push(row132("mly132y" + i, i, YEAR + 2));
  const prevP = b.T.previewSliced132(rows, () => true);
  clock.offset += 2 * 24 * 3600 * 1000; // Jan 2, YEAR+1
  assert.strictEqual(await prevP, 0,
    "preview sliced across new year counts no year+2 rows");
  clock.offset -= 2 * 24 * 3600 * 1000;
  const mergeP = b.T.mergeSliced132(
    rows.map(r => r.slice()));
  clock.offset += 2 * 24 * 3600 * 1000;
  assert.strictEqual(await mergeP, 0,
    "merge sliced across new year drops none, lands none");
  assert.strictEqual(b.T.indexLen129(), 0,
    "no year+2 row landed after the flip");
}

// --- sliced index save: old-year cap restored on flip ---
{
  const dec31 = new Date(YEAR, 11, 31, 23, 0, 0).getTime();
  const clock = { offset: dec31 - Date.now() };
  const store = { tg_rewash160: "1" };
  const b = boot(store, "", clock);
  const mk = () => {
    const rows = [];
    for (let i = 0; i < 30000; i++)
      rows.push(["mly132d" + i, 20 + (i % 1000) * 0.01,
        130, "JP", "", 0, YEAR, null, "", "", "", 0, 0]);
    for (let i = 0; i < 10; i++)
      rows.push(["mly132f" + i, 35, 139, "JP", "", 0,
        YEAR + 1, null, "", "", "", 0, 0]);
    return rows; };
  b.T.setIndex132(mk());
  const p = b.T.saveIndexSliced132();
  clock.offset += 2 * 24 * 3600 * 1000; // new year arrives
  await p;
  assert.strictEqual(store.tg_index_v1, undefined,
    "old-year cap did not land after the flip");
  assert.strictEqual(b.T.indexCache132().length, 30010,
    "pre-cap table restored whole");
  await wait(1400); // rescheduled save re-caps new year
  const landed = JSON.parse(store.tg_index_v1);
  assert.strictEqual(landed.length, 30000);
  assert(landed.some(r => r[0] === "mly132f0"),
    "newly-due rows kept under the new-year cap");
  assert(!landed.some(r => r[0] === "mly132d0"),
    "oldest due shed by the new-year cap");
  // import sliced save re-caps inline, kept count truth
  clock.offset -= 2 * 24 * 3600 * 1000;
  const store2 = { tg_rewash160: "1" };
  const b2 = boot(store2, "", clock);
  b2.T.setIndex132(mk());
  const p2 = b2.T.indexSaveSliced132();
  clock.offset += 2 * 24 * 3600 * 1000;
  assert.strictEqual(await p2, 30000,
    "import sliced save kept count under new year");
  const landed2 = JSON.parse(store2.tg_index_v1);
  assert(landed2.some(r => r[0] === "mly132f9"),
    "import save kept newly-due rows");
  assert(!landed2.some(r => r[0] === "mly132d0"),
    "import save shed oldest due under new year");
}

// --- native settings receipt: source + patch static ---
{
  const kt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/"
    + "MainActivity.kt", "utf8");
  for (const key of ["appendNotice132", "attempted132",
      "settingsDropped132", "applied132", "commitOk132",
      "landed132", "备份里没带上外观/提醒设置",
      "外观/提醒设置没能保存", "外观/提醒设置无效",
      "设置没落地："])
    assert(kt.includes(key), "Kotlin receipt carries " + key);
  const patch = fs.readFileSync(__dirname
    + "/patch_native_1124.py", "utf8");
  for (const key of ["receipt132", "settingsDropped132",
      "scan_package", "PATCH1124_OK"])
    assert(patch.includes(key), "smali patch carries " + key);
}

console.log("test_1124 OK");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
