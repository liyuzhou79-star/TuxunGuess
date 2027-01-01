// 1.10.20 regression: import size-caliber errors (native
// byte cap vs JS char cap named apart, BOM tolerated,
// non-UTF8 hint), export shed marker riding in the file
// into the import preview (budgeted, absent when whole),
// and preview-simulation audit fixes (overwrite
// collection id-rewrite collision renamed like merge,
// future daily counted in merge-new, float-widened
// a11yFont tier parsing).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.20<'), "footer version static 1.10.20");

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
    globalThis.__T128 = { VERSION, todayStr, parseImport,
      applyImport, exportData, exportTextSliced169, exportCsv,
      escLen128, utf8Len128, exportBridgeLen128,
      dropPreview128, indexMergePreviewNew,
      stats, favorites, collections, rulePresets,
      favCountries, favPlaces, qFlags, encounterLedger,
      encounteredStreets, filterCountries,
      previewLines126: importPreviewLines126, sanitizeNative127,
      shed128: () => _exportShed128,
      tooBig128: () => _exportTooBig128,
      overflow128: () => _indexPreviewOverflow128,
      setPending128: v => { _pendingImport = v; } };`, sandbox);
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
  version: "1.10.20",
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
assert.strictEqual(boot({ tg_rewash160: "1" }, "").T.VERSION, "1.10.20");

// --- import size caliber errors ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const big = b.T.parseImport("x".repeat(8000001));
  assert(big.error.includes("8000001") &&
    big.error.includes("800 万字符"),
    "char cap names count+unit: " + big.error);
  const nonText = b.T.parseImport(12345);
  assert(nonText.error.includes("不是文本") &&
    !nonText.error.includes("太大"),
    "non-text is its own error: " + nonText.error);
  const bom = b.T.parseImport("\uFEFF" + impFile({}));
  assert(!bom.error, "BOM backup imports: " + JSON.stringify(bom.error));
  const badEnc = b.T.parseImport("{\uFFFD\uFFFD not json");
  assert(badEnc.error.includes("UTF-8"),
    "replacement chars hint encoding: " + badEnc.error);
  const badJson = b.T.parseImport("{nope");
  assert.strictEqual(badJson.error, "不是有效的 JSON 文件。");
  // exactly at the char cap: not a size error
  const atCap = b.T.parseImport(" ".repeat(8000000));
  assert(!atCap.error.includes("太大"),
    "at-cap is not too big: " + atCap.error);
}

// --- shed marker: whole export has none, shed export carries it ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const text = await b.T.exportTextSliced169(() => true,
    "tuxunguess-export-x.json");
  assert(!text.includes("indexShed"), "whole export: no marker");
  assert.strictEqual(b.T.parseImport(text).indexShed, 0);
  assert(!b.T.previewLines126(b.T.parseImport(text), 0)
    .extra.includes("少带索引"), "whole backup preview silent");
}
{
  const rows = [];
  for (let i = 0; i < 30000; i++)
    rows.push(["mly129row" + i, 35 + (i % 100) * 0.01,
      139 + (i % 100) * 0.01, "JP", "国".repeat(80),
      0, YEAR, 0.9, "", "", "", 0, 0]);
  const b = boot({ tg_rewash160: "1",
    tg_index_v1: JSON.stringify(rows) }, "");
  const name = "tuxunguess-export-20270101.json";
  const text = await b.T.exportTextSliced169(() => true, name);
  const shed = b.T.shed128();
  assert(shed > 0, "rows shed");
  assert.strictEqual(JSON.parse(text).indexShed, shed,
    "marker in file = shed count");
  assert(b.T.exportBridgeLen128("json", name, text) <= 8000000,
    "marker budgeted in bridge cap");
  assert(Buffer.byteLength(text, "utf8") + 256 <= 8000000,
    "marker budgeted in byte cap + native reserve");
  // native injection shape still parses with marker present
  const injected = text.slice(0, -1) +
    ',"nativeSettings":{"themeMode":"dark"}}';
  const imp = b.T.parseImport(injected);
  assert(!imp.error, "injected shed backup imports");
  assert.strictEqual(imp.indexShed, shed);
  const lines = b.T.previewLines126(imp, 0);
  assert(lines.extra.includes("导出时少带索引 " + shed + " 条"),
    "preview names shed: " + lines.extra);
  // marker is preview truth, never a drop count
  const pred = b.T.dropPreview128(imp, 0);
  assert.strictEqual(pred.merge, 0);
  assert.strictEqual(pred.overwrite, 0);
  // junk marker values stay silent
  for (const junk of ["12", -5, null, {}, [3]]) {
    const j = b.T.parseImport(impFile({ indexShed: junk }));
    assert.strictEqual(j.indexShed, 0,
      "junk marker " + JSON.stringify(junk));
  }
  const frac = b.T.parseImport(impFile({ indexShed: 12.9 }));
  assert.strictEqual(frac.indexShed, 12, "marker truncates");
}

// --- overwrite collection id-rewrite collision: both land ---
for (const mode of ["merge", "overwrite"]) {
  const b = boot({ tg_rewash160: "1" }, "");
  const imp = b.T.parseImport(impFile({ collections: [
    { id: "topic:urban", name: "甲", qids: ["mly129a"] },
    { id: "c:urban", name: "乙", qids: ["mly129b"] },
    { id: "place:JP/东京", name: "丙", qids: ["mly129c"] },
    { id: "c:JP/东京", name: "丁", qids: ["mly129d"] }] }));
  assert(!imp.error && imp.collections.length === 4);
  const pred = b.T.dropPreview128(imp, 0);
  b.T.setPending128(imp);
  b.T.applyImport(mode, false);
  const done = evOf(b).filter(e => e.type === "importDone").at(-1);
  assert.strictEqual(done.dropped, pred[mode],
    mode + " dropped matches preview");
  const cols = b.T.collections();
  assert.strictEqual(cols.length, 4,
    mode + " all four collections land: " +
    JSON.stringify(cols.map(c => c.id + "/" + c.name)));
  assert.deepEqual(cols.map(c => c.name).sort(),
    ["丙", "乙", "丁", "甲"].sort());
  const ids = new Set(cols.map(c => c.id));
  assert.strictEqual(ids.size, 4, mode + " ids distinct");
  assert(![...ids].some(id => id.startsWith("topic:") ||
    id.startsWith("place:")), mode + " no preset-masquerade ids");
}

// --- merge-new counts a future daily day ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const daily = {};
  daily[shift(today, 3)] = { total: 4500 };
  daily[shift(today, -1)] = { total: 4000 };
  const imp = b.T.parseImport(impFile({
    stats: { games: 2, streakBest: 0, daily, history: [] } }));
  assert(!imp.error);
  const lines = b.T.previewLines126(imp, 0);
  assert(lines.extra.includes("每日 2 天"),
    "future daily counted in merge-new: " + lines.extra);
  b.T.setPending128(imp);
  b.T.applyImport("merge", false);
  assert.strictEqual(
    Object.keys(b.T.stats().daily).length, 2,
    "both daily days actually land");
}

// --- float-widened a11yFont tiers parse (old files heal) ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  assert.strictEqual(
    b.T.sanitizeNative127({ a11yFont: 1.149999976158142 }).a11yFont,
    1.15, "1.15f widened snaps to tier");
  assert.strictEqual(
    b.T.sanitizeNative127({ a11yFont: 1.2999999523162842 }).a11yFont,
    1.3, "1.3f widened snaps to tier");
  assert.strictEqual(
    b.T.sanitizeNative127({ a11yFont: 1 }).a11yFont, 1);
  assert.strictEqual(
    b.T.sanitizeNative127({ a11yFont: 1.2 }), null,
    "off-tier font still absent");
  const imp = b.T.parseImport(impFile({ nativeSettings:
    { themeMode: "dark", a11yFont: 1.149999976158142 } }));
  assert.strictEqual(imp.nativeSettings.a11yFont, 1.15);
  assert(b.T.previewLines126(imp, 0).settings.includes("字号 1.15"),
    "preview shows healed font tier");
}

console.log("TEST1120_OK");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
