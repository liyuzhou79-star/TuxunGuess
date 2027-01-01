// 1.10.17 regression: import preview shows the settings
// block and the travelling fields it omitted (presets/
// flags/encounters/cumulative), the remaining JS-side
// user settings travel with the backup (save-log switch,
// last country-practice code; overwrite applies, merge
// and old files keep local), and standby country share
// is capped at a fifth while under-cap questions exist
// (promote passes + race cap, spares tail-fill with no
// shortfall when nothing under-cap exists).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.17<'), "footer version static 1.10.17");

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
      refillStandby, standbyIds, standbyValidCount,
      promoteDuePool123, cacheGamesLimit,
      getFilter125: () => qFilter, getRules125: () => rules,
      getTile125: () => tileConfig,
      getLogOn126: () => logOn,
      getPractice126: () => lastCountryCode,
      previewLines126: importPreviewLines126,
      pushQ125: q => { Q.push(q); qMutated(); },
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
  version: "1.10.17",
  stats: { games: 1, streakBest: 0, daily: {}, history: [] },
  favorites: [], collections: [], rulePresets: [] }, extra || {}));
const progStore = () => ({ tg_rewash160: "1",
  tg_official_total: "777", tuxunguess01: "{}",
  tg_cache_stats: "{}", tg_sample_funnel: "{}",
  tg_bank_attempt: "{}" });

(async () => {
assert(/countryCap126:Math\.ceil\(STANDBY_TARGET\/5\)/.test(html),
  "refill passes the fifth-share cap");
assert(/_cap126&&need241-filled241>2/.test(html),
  "capped refill does not early-settle on a spare flood");
const kotlin = fs.readFileSync(__dirname +
  "/../app/src/main/java/com/tuxunguess/android/MainActivity.kt", "utf8");
assert(kotlin.includes('pv.optString("previewExtra126")') &&
  kotlin.includes('pv.optString("previewSettings126")'),
  "native preview appends both lines");
const patch = fs.readFileSync(__dirname + "/patch_native_1117.py", "utf8");
assert(patch.includes("previewExtra126") &&
  patch.includes("scan_package"), "smali patch + locals scan present");

// --- export carries log switch + practice country ---
{
  const store = { tg_rewash160: "1", tg_log_on: "0",
    tg_country_practice: "jp" };
  const b = boot(store, "");
  assert.strictEqual(b.T.VERSION, "1.10.17");
  const ex = b.T.exportData();
  assert.strictEqual(ex.settings.logOn, false);
  assert.strictEqual(ex.settings.countryPractice, "JP",
    "practice code normalized at export");
  const sliced = JSON.parse(await b.T.exportTextSliced169(() => true));
  assert.deepEqual(sliced.settings, ex.settings,
    "sliced export settings identical");
  const junk = boot({ tg_rewash160: "1",
    tg_country_practice: "not-a-code!" }, "");
  assert.strictEqual(junk.T.exportData().settings.countryPractice, "",
    "junk local practice code exports absent");
  assert.strictEqual(junk.T.exportData().settings.logOn, true,
    "log default on travels as true");
}
// --- parse caliber ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const ok = b.T.parseImport(impFile({ settings: {
    logOn: false, countryPractice: " fr " } }));
  assert.strictEqual(ok.settings.logOn, false);
  assert.strictEqual(ok.settings.countryPractice, "FR");
  const junk = b.T.parseImport(impFile({ settings: {
    logOn: "0", countryPractice: "FRA!" } }));
  assert.strictEqual(junk.settings.logOn, null,
    "non-boolean log switch absent");
  assert.strictEqual(junk.settings.countryPractice, null,
    "junk practice code absent");
  const empty = b.T.parseImport(impFile({ settings: {
    countryPractice: "" } }));
  assert.strictEqual(empty.settings.countryPractice, null,
    "empty practice code absent, local kept");
}
// --- overwrite applies, merge + old file keep local ---
{
  const store = { tg_rewash160: "1", tg_log_on: "1",
    tg_country_practice: "DE" };
  const b = boot(store, "");
  const file = impFile({ settings: { logOn: false,
    countryPractice: "JP" } });
  b.T.setPending124(b.T.parseImport(file));
  b.T.applyImport("merge", false);
  assert.strictEqual(b.T.getLogOn126(), true, "merge keeps local log");
  assert.strictEqual(b.T.getPractice126(), "DE",
    "merge keeps local practice country");
  b.T.setPending124(b.T.parseImport(file));
  b.T.applyImport("overwrite", false);
  assert.strictEqual(b.T.getLogOn126(), false);
  assert.strictEqual(store.tg_log_on, "0");
  assert.strictEqual(b.T.getPractice126(), "JP");
  assert.strictEqual(store.tg_country_practice, "JP");
  b.T.setPending124(b.T.parseImport(impFile({})));
  b.T.applyImport("overwrite", false);
  assert.strictEqual(b.T.getLogOn126(), false,
    "old-file overwrite keeps local log switch");
  assert.strictEqual(b.T.getPractice126(), "JP",
    "old-file overwrite keeps local practice country");
}
// --- preview lines: settings + omitted travelling fields ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const file = impFile({
    rulePresets: [{ name: "a", rules: {} }, { name: "b", rules: {} }],
    qflags: { q1: "country", q2: "load" },
    encounters: { mly1: [1, 1000], mly2: [2, 2000] },
    officialTotal: 777,
    settings: {
      filter: { disabled: ["JP", "FR"], googleOnly: true,
        balancer: false },
      rules: { timeLimit: 60, noMove: true },
      tile: { id: "osm", customTpl: "" },
      cacheGames: 10, logOn: false, countryPractice: "DE" } });
  b.sandbox.tgImportPreview(file);
  const pv = b.events.map(e => { try { return JSON.parse(e); }
    catch (_) { return {}; } })
    .find(e => e.type === "importPreview");
  assert(pv, "preview event bridged");
  assert.strictEqual(pv.previewExtra126,
    "\n规则预设 2 套 · 纠错标记 2 个 · 遇到记录 2 条 · 累计抽题 777",
    "extra line: " + pv.previewExtra126);
  assert.strictEqual(pv.previewSettings126,
    "\n设置：禁用 2 国 · 仅 Google · 国家均衡关 · 限时 60 秒 · 禁移动" +
    " · 地图源 osm · 缓存 10 局 · 专练 DE · 保存日志关" +
    "（覆盖生效，合并保留本机）",
    "settings line: " + pv.previewSettings126);
  // absent fields stay silent; standard rules named once
  const bare = b.T.previewLines126(b.T.parseImport(impFile({
    settings: { rules: {} } })));
  assert.strictEqual(bare.extra, "\n规则预设 0 套",
    "present-but-empty presets shown as 0, absent stays silent");
  assert.strictEqual(bare.settings,
    "\n设置：标准规则（覆盖生效，合并保留本机）");
  const oldObj = JSON.parse(impFile({})); delete oldObj.rulePresets;
  const old = b.T.previewLines126(
    b.T.parseImport(JSON.stringify(oldObj)));
  assert.strictEqual(old.extra + old.settings, "",
    "old file preview adds no lines");
  const err = b.T.previewLines126({ error: "x" });
  assert.strictEqual(err.extra + err.settings, "");
}
// --- promote share cap: over-cap country fills last ---
{
  const store = { tg_rewash160: "1" };
  const b = boot(store, "tok126");
  const mk = (id, code, lat, lon, date) => ({ id, country: code,
    country_code: code, lat, lon, seq: "s" + id, year: YEAR,
    date: date || "", quality: 0.9, review_status: "unreviewed" });
  // valid standby already holds 6 JP (the 6/30 share cap)
  for (let i = 0; i < 6; i++)
    b.T.pushQ125(mk("mly126v" + (i + 1), "JP",
      30 + i * 3, 130 + i * 3, ""));
  // due pool: JP flood today first in pool order, then FR x2
  // today and DE undated; room 4, cap ceil((6+4)/5)=2
  b.T.pushQ125(mk("mly126j1", "JP", 35.68, 139.69, today));
  b.T.pushQ125(mk("mly126j2", "JP", 34.68, 135.50, today));
  b.T.pushQ125(mk("mly126j3", "JP", 43.06, 141.35, today));
  b.T.pushQ125(mk("mly126f1", "FR", 48.85, 2.35, today));
  b.T.pushQ125(mk("mly126f2", "FR", 45.76, 4.83, today));
  b.T.pushQ125(mk("mly126d1", "DE", 52.52, 13.40, ""));
  store.tg_standby = JSON.stringify(
    ["mly126v1", "mly126v2", "mly126v3",
     "mly126v4", "mly126v5", "mly126v6"]);
  const n = b.T.promoteDuePool123(4);
  assert.strictEqual(n, 4);
  assert.deepEqual(b.T.standbyIds().slice(6),
    ["mly126f1", "mly126f2", "mly126d1", "mly126j1"],
    "under-cap due first, over-cap JP fills only the tail");
}
// --- refill: over-cap spares tail-fill, no shortfall ---
{
  const others = ["FR", "DE", "IT", "ES", "PT", "NL", "BE", "SE",
    "NO", "DK", "FI", "AT", "CH", "PL", "CZ", "HU", "GR", "TR"];
  const validIds = [];
  for (let i = 0; i < 6; i++) validIds.push("mly126w" + i);
  others.forEach((c, i) => validIds.push("mly126x" + i));
  const rows = [];
  for (let i = 0; i < 6; i++)
    rows.push(["99010" + i, 10 + i * 2, 100 + i * 2, "JP",
      "seqj" + i, 0, YEAR, 0.9, "a126", "Japan", "Japan", 4096, 2048]);
  const deadCodes = ["BR", "AR", "CL", "PE", "CO", "MX"];
  deadCodes.forEach((c, i) =>
    rows.push(["99020" + i, -20 + i * 4, -60 + i * 4, c,
      "seqd" + i, 0, YEAR, 0.9, "a126", c, c, 4096, 2048]));
  const store = { tg_rewash160: "1",
    tg_index_v1: JSON.stringify(rows) };
  const fetchImpl = url => {
    const m = String(url).match(/graph\.mapillary\.com\/(\d+)\?/);
    if (!m) return Promise.reject(new Error("no sampling in stub"));
    const row = rows.find(r => r[0] === m[1]);
    if (!row || row[3] !== "JP")
      return resp({ id: m[1], is_pano: false }); // confirmed dead row
    return resp({ id: m[1], is_pano: true,
      thumb_2048_url: "https://x/" + m[1] + ".jpg",
      thumb_1024_url: "", width: 4096, height: 2048,
      quality_score: 0.9,
      captured_at: shift(today, -1) + "T00:00:00.000Z",
      creator: { username: "a126" }, sequence: row[4],
      computed_compass_angle: 10,
      computed_geometry: { coordinates: [row[2], row[1]] } });
  };
  const b = boot(store, "tok126", fetchImpl);
  const mk = (id, code, lat, lon) => ({ id, country: code,
    country_code: code, lat, lon, seq: "s" + id, year: YEAR,
    date: "", quality: 0.9, review_status: "unreviewed" });
  for (let i = 0; i < 6; i++)
    b.T.pushQ125(mk("mly126w" + i, "JP", 30 + i * 3, 130 + i * 3));
  others.forEach((c, i) =>
    b.T.pushQ125(mk("mly126x" + i, c, -40 + i * 4, -160 + i * 17)));
  store.tg_standby = JSON.stringify(validIds);
  b.T.refillStandby();
  for (let i = 0; i < 160 && b.T.standbyIds().length < 30; i++)
    await new Promise(r => setTimeout(r, 50));
  const ids = b.T.standbyIds();
  assert.strictEqual(ids.length, 30,
    "over-cap spares tail-fill to full standby, got " + ids.length);
  const jpNew = ids.filter(id => id.startsWith("mly99010"));
  assert.strictEqual(jpNew.length, 6,
    "all six over-cap JP land at the tail when nothing else exists");
}
console.log("PASS test_1117");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
