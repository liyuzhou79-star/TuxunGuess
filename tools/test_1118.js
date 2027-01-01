// 1.10.18 regression: import preview merge-new counts
// (simulated dedupe/caps/retention, cross-checked against
// the actual merge deltas) and native-side user settings
// travel with the backup (appearance/haptics/reminder;
// JS parse field-wise, preview summary, overwrite carries
// them to native in importDone, merge/old files keep
// local; derived/device state never travels).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.18<'), "footer version static 1.10.18");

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

function boot(store, token, fetchImpl) {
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
    fetch: fetchImpl || (() => Promise.reject(new Error("no net in stub"))),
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
    globalThis.__T124 = { VERSION, todayStr, parseImport,
      applyImport, exportData, exportTextSliced169,
      stats, favorites, collections, rulePresets,
      favCountries, favPlaces, qFlags, encounterLedger,
      encounteredStreets, officialTotal154,
      mergeNew127, sanitizeNative127,
      previewLines126: importPreviewLines126,
      setPending124: v => { _pendingImport = v; } };`, sandbox);
  return { T: sandbox.__T124, sandbox, store, events, els };
}

const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };
const today = dsOf(new Date());
const YEAR = new Date().getFullYear();
const resp = body => Promise.resolve({ ok: true, status: 200,
  headers: { get: () => null }, json: () => Promise.resolve(body) });
const impFile = extra => JSON.stringify(Object.assign({
  app: "TuxunGuess", kind: "tuxunguess-export", schema: 1,
  version: "1.10.18",
  stats: { games: 1, streakBest: 0, daily: {}, history: [] },
  favorites: [], collections: [], rulePresets: [] }, extra || {}));
const progStore = () => ({ tg_rewash160: "1",
  tg_official_total: "777", tuxunguess01: "{}",
  tg_cache_stats: "{}", tg_sample_funnel: "{}",
  tg_bank_attempt: "{}" });

(async () => {
const kotlin = fs.readFileSync(__dirname +
  "/../app/src/main/java/com/tuxunguess/android/MainActivity.kt", "utf8");
for (const key of ["exportNativeSettings127", "applyNativeSettings127",
    "restoreImportNotice127", "import_notice127"])
  assert(kotlin.includes(key), "kotlin native-settings: " + key);
const patch = fs.readFileSync(__dirname + "/patch_native_1118.py", "utf8");
for (const key of ["exportNative127", "applyNative127",
    "restoreImportNotice127", "scan_package"])
  assert(patch.includes(key), "smali patch: " + key);
assert(!/home_snap|tile_usage|reminder_last_date|onboarding_done/
  .test(patch.split("EXPORT_METHOD")[1].split("APPLY_METHOD")[0]),
  "derived/device state never injected at export");

const d1 = shift(today, -3), d2 = shift(today, -2),
  d3 = shift(today, -1), dFuture = shift(today, 5);
const histRow = (date, qid, score) => ({ date, mode: "classic",
  total: score, n: 1,
  results: [{ qid, country: "JP", countryCode: "JP", score,
    dist: 10, countryOk: true }] });
const localStore = () => ({ tg_rewash160: "1",
  tg_official_total: "100",
  tg_stats02: JSON.stringify({ games: 2, streakBest: 0,
    daily: { [d1]: { total: 4000 } },
    history: [histRow(d1, "mly127a", 4975),
      { date: d2, mode: "classic", total: 4975, n: 1 }] }),
  tg_favorites: JSON.stringify(["mly127a", "mly127b"]),
  tg_collections: JSON.stringify([{ id: "c1", name: "甲",
    qids: ["mly127a"] }]),
  tg_rule_presets: JSON.stringify([{ name: "p1", rules: {} }]),
  tg_fav_countries: JSON.stringify(["JP"]),
  tg_fav_places: JSON.stringify([{ code: "JP", name: "东京",
    country: "JP", qids: ["mly127a"] }]),
  tg_qflags: JSON.stringify({ mly127a: "country" }),
  tg_encounters: JSON.stringify({ v: 1,
    counts: { mly127a: [1, 1000] } }),
  tg_encounter_streets: JSON.stringify([{ id: "mly127a",
    seq: "s1", lat: 35, lon: 139, at: 1000 }]) });
const importObj = () => ({
  stats: { games: 4, streakBest: 0,
    daily: { [d1]: { total: 4000 }, [d3]: { total: 4500 },
      [dFuture]: { total: 100 } },
    history: [histRow(d1, "mly127a", 4975),
      histRow(d2, "mly127b", 4975),
      histRow(d3, "mly127c", 4975)] },
  favorites: ["mly127a", "mly127c", "mly127d"],
  collections: [{ id: "c9", name: "甲",
      qids: ["mly127a", "mly127x", "mly127y"] },
    { id: "c2", name: "乙", qids: ["mly127c"] }],
  rulePresets: [{ name: "p1", rules: { noMove: true } },
    { name: "p2", rules: {} }],
  favCountries: ["JP", "FR"],
  favPlaces: [{ code: "JP", name: "东京", country: "JP",
      qids: ["mly127a", "mly127z"] },
    { code: "FR", name: "巴黎", country: "FR",
      qids: ["mly127c"] }],
  qflags: { mly127a: "load", mly127c: "country" },
  encounters: { mly127a: [2, 2000], mly127c: [1, 3000] },
  encounterStreets: [{ id: "mly127a", seq: "s1", lat: 35,
      lon: 139, at: 2000 },
    { id: "mly127c", seq: "s2", lat: 48, lon: 2, at: 3000 }],
  officialTotal: 130 });

// --- merge-new preview counts, cross-checked vs actual merge ---
{
  const store = localStore();
  const b = boot(store, "");
  const imp = b.T.parseImport(impFile(importObj()));
  assert(!imp.error, JSON.stringify(imp));
  const line = b.T.mergeNew127(imp);
  assert.strictEqual(line,
    "\n合并新增：历史 1 局 · 每日 1 天 · 收藏 2 · 题单 1 份（补题 2）" +
    " · 收藏国家 1 · 收藏市区 1 处（补题 1） · 预设 1 套" +
    " · 纠错标记 1 · 遇到记录 1 条 · 遇到过的街 1 条 · 累计抽题 +30",
    "merge-new line: " + line);
  // preview simulation must not mutate local state
  assert.strictEqual(b.T.favorites().length, 2);
  assert.strictEqual(b.T.collections()[0].qids.length, 1);
  assert.strictEqual(b.T.stats().history.length, 2);
  const before = { hist: b.T.stats().history.length,
    daily: Object.keys(b.T.stats().daily)
      .filter(d => d <= today).length,
    fav: b.T.favorites().length,
    cols: b.T.collections().length,
    colQ: b.T.collections()[0].qids.length,
    favC: b.T.favCountries().length,
    favP: b.T.favPlaces().length,
    favPQ: b.T.favPlaces()[0].qids.length,
    presets: b.T.rulePresets().length,
    flags: Object.keys(b.T.qFlags()).length,
    enc: Object.keys(b.T.encounterLedger().counts).length,
    streets: b.T.encounteredStreets().length,
    official: b.T.officialTotal154() };
  b.T.setPending124(imp);
  b.T.applyImport("merge", false);
  const after = { hist: b.T.stats().history.length,
    daily: Object.keys(b.T.stats().daily)
      .filter(d => d <= today).length,
    fav: b.T.favorites().length,
    cols: b.T.collections().length,
    colQ: b.T.collections().find(c => c.name === "甲").qids.length,
    favC: b.T.favCountries().length,
    favP: b.T.favPlaces().length,
    favPQ: b.T.favPlaces().find(p => p.name === "东京").qids.length,
    presets: b.T.rulePresets().length,
    flags: Object.keys(b.T.qFlags()).length,
    enc: Object.keys(b.T.encounterLedger().counts).length,
    streets: b.T.encounteredStreets().length,
    official: b.T.officialTotal154() };
  assert.deepEqual(
    Object.fromEntries(Object.keys(before)
      .map(k => [k, after[k] - before[k]])),
    { hist: 1, daily: 1, fav: 2, cols: 1, colQ: 2, favC: 1,
      favP: 1, favPQ: 1, presets: 1, flags: 1, enc: 1,
      streets: 1, official: 30 },
    "actual merge deltas match preview");
  // re-importing the same file now adds nothing
  const imp2 = b.T.parseImport(impFile(importObj()));
  assert.strictEqual(b.T.mergeNew127(imp2),
    "\n合并新增：无（与本机重复或已满）",
    "same file again: " + b.T.mergeNew127(imp2));
}
// --- caps eat the gain: preview says 0, not the file total ---
{
  const store = localStore();
  store.tg_favorites = JSON.stringify(
    Array.from({ length: 500 }, (_, i) => "mly127f" + i));
  store.tg_qflags = JSON.stringify(Object.fromEntries(
    Array.from({ length: 200 }, (_, i) => ["mly127g" + i, "load"])));
  const b = boot(store, "");
  const imp = b.T.parseImport(impFile({
    stats: { games: 1, streakBest: 0, daily: {},
      history: [histRow(d3, "mly127new0", 4975)] },
    favorites: ["mly127new1", "mly127new2"],
    qflags: { mly127new3: "country" } }));
  const line = b.T.mergeNew127(imp);
  assert(line.includes("收藏 0"), "full favorites room: " + line);
  assert(line.includes("纠错标记 0"), "full qflags room: " + line);
}
// --- absent fields silent in merge-new line ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const obj = JSON.parse(impFile({}));
  delete obj.favorites; delete obj.collections;
  delete obj.rulePresets;
  const line = b.T.mergeNew127(
    b.T.parseImport(JSON.stringify(obj)));
  assert.strictEqual(line, "\n合并新增：无（与本机重复或已满）",
    "absent silent: " + line);
}
// --- native settings parse caliber ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  assert.strictEqual(b.T.VERSION, "1.10.18");
  const ok = b.T.parseImport(impFile({ nativeSettings: {
    themeMode: "dark", dynamic: false, a11yFont: 1.15,
    reduceMotion: true, contrast: false, mapLeft: true,
    haptics: false, strength: "strong", reminderOn: true,
    reminderHour: 7, reminderMinute: 5 } }));
  assert.deepEqual(ok.nativeSettings, {
    themeMode: "dark", dynamic: false, a11yFont: 1.15,
    reduceMotion: true, contrast: false, mapLeft: true,
    haptics: false, strength: "strong", reminderOn: true,
    reminderHour: 7, reminderMinute: 5 });
  const junk = b.T.parseImport(impFile({ nativeSettings: {
    themeMode: "neon", dynamic: "0", a11yFont: 2,
    strength: "max", reminderHour: 24, reminderMinute: -1,
    reminderOn: "yes" } }));
  assert.strictEqual(junk.nativeSettings, null,
    "all-junk native block absent whole");
  const mixed = b.T.parseImport(impFile({ nativeSettings: {
    themeMode: "light", a11yFont: 1.3, reminderHour: 7.5,
    homeSnap: { x: 1 }, token: "secret" } }));
  assert.deepEqual(mixed.nativeSettings,
    { themeMode: "light", a11yFont: 1.3 },
    "field-wise: junk/unknown fields dropped");
  const old = b.T.parseImport(impFile({}));
  assert.strictEqual(old.nativeSettings, null, "old file absent");
  // JS export never carries it (native injects at file write)
  assert(!("nativeSettings" in b.T.exportData()));
  const sliced = JSON.parse(await b.T.exportTextSliced169(() => true));
  assert(!("nativeSettings" in sliced));
}
// --- preview summary + importDone carriage ---
{
  const store = localStore();
  const b = boot(store, "");
  const file = impFile({ nativeSettings: {
    themeMode: "dark", dynamic: false, a11yFont: 1.15,
    reduceMotion: true, mapLeft: true, haptics: false,
    reminderOn: true, reminderHour: 7, reminderMinute: 5 } });
  const lines = b.T.previewLines126(b.T.parseImport(file));
  assert(lines.settings.includes(
    "外观 深色 · 动态色关 · 字号 1.15 · 减弱动效 · 地图左手" +
    " · 震动关 · 提醒 07:05"),
    "native preview summary: " + lines.settings);
  assert(lines.extra.includes("合并新增："),
    "extra carries merge-new: " + lines.extra);
  const doneEvents = () => b.events.map(e => {
      try { return JSON.parse(e); } catch (_) { return {}; } })
    .filter(e => e.type === "importDone");
  b.T.setPending124(b.T.parseImport(file));
  b.T.applyImport("merge", false);
  assert.strictEqual(doneEvents().at(-1).nativeSettings, null,
    "merge keeps local native settings");
  b.T.setPending124(b.T.parseImport(file));
  b.T.applyImport("overwrite", false);
  assert.deepEqual(doneEvents().at(-1).nativeSettings, {
    themeMode: "dark", dynamic: false, a11yFont: 1.15,
    reduceMotion: true, mapLeft: true, haptics: false,
    reminderOn: true, reminderHour: 7, reminderMinute: 5 },
    "overwrite carries native settings to native");
  b.T.setPending124(b.T.parseImport(impFile({})));
  b.T.applyImport("overwrite", false);
  assert.strictEqual(doneEvents().at(-1).nativeSettings, null,
    "old-file overwrite keeps local native settings");
}
console.log("PASS test_1118");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
