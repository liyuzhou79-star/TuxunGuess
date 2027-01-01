// 1.10.19 regression: export size boundary (bridge
// escaped-char cap vs import UTF-8 byte cap vs native
// injection reserve -- index rows shed newest-due-first
// with a notice, non-index overflow refuses out loud,
// CSV shares the bridge cap) and import preview
// expected-drop counts for merge and overwrite
// (simulated on copies, cross-checked against the
// actual importDone dropped for both modes).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.19<'), "footer version static 1.10.19");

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
      previewLines126: importPreviewLines126,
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
  version: "1.10.19",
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
assert.strictEqual(boot({ tg_rewash160: "1" }, "").T.VERSION, "1.10.19");

// --- exact boundary arithmetic ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const samples = ["plain", 'quo"te\\back', "中文国家名",
    "emoji😀pair", "ctrl\u0001\u001f\n\t", "mixed\"中\\😀\n", "\ud800x", "y\udc00"];
  for (const t of samples) {
    assert.strictEqual(b.T.escLen128(t),
      JSON.stringify(t).length - 2, "escLen " + JSON.stringify(t));
    assert.strictEqual(b.T.utf8Len128(t),
      Buffer.byteLength(t, "utf8"), "utf8Len " + JSON.stringify(t));
    assert.strictEqual(
      b.T.exportBridgeLen128("json", "f.json", t),
      JSON.stringify({ type: "export", kind: "json",
        filename: "f.json", text: t }).length,
      "bridgeLen exact");
  }
  // small export: no shed, not too big, round-trips
  const text = await b.T.exportTextSliced169(() => true,
    "tuxunguess-export-x.json");
  assert.strictEqual(b.T.shed128(), 0);
  assert.strictEqual(b.T.tooBig128(), false);
  assert(!b.T.parseImport(text).error, "small export imports");
}

// --- full index with long CJK country names sheds ---
{
  const rows = [];
  for (let i = 0; i < 30000; i++)
    rows.push(["mly128row" + i, 35 + (i % 100) * 0.01,
      139 + (i % 100) * 0.01, "JP", "国".repeat(80),
      0, YEAR, 0.9, "", "", "", 0, 0]);
  const store = { tg_rewash160: "1",
    tg_index_v1: JSON.stringify(rows),
    tg_favorites: JSON.stringify(["mly128keep"]) };
  const b = boot(store, "");
  const name = "tuxunguess-export-20270101.json";
  const text = await b.T.exportTextSliced169(() => true, name);
  assert(text, "export produced");
  assert(b.T.shed128() > 0, "rows shed: " + b.T.shed128());
  assert.strictEqual(b.T.tooBig128(), false);
  assert(b.T.exportBridgeLen128("json", name, text) <= 8000000,
    "bridge payload within cap: " +
    b.T.exportBridgeLen128("json", name, text));
  assert(Buffer.byteLength(text, "utf8") + 256 <= 8000000,
    "file bytes + native reserve within cap: " +
    Buffer.byteLength(text, "utf8"));
  const parsed = JSON.parse(text);
  assert.strictEqual(parsed.index.length + b.T.shed128(), 30000,
    "kept + shed = whole index");
  assert.deepEqual(parsed.favorites, ["mly128keep"],
    "favorites never shed");
  const ids = new Set(parsed.index.map(r => r[0]));
  assert(ids.has("mly128row29999"), "newest due row kept");
  assert(!ids.has("mly128row0"), "oldest due row shed first");
  assert(!b.T.parseImport(text).error,
    "own shed backup imports cleanly");
  // tgExport surfaces the shed as a notice, then exports
  b.events.length = 0;
  b.sandbox.tgExport("json");
  await waitFor(b, e => e.type === "export");
  const evs = evOf(b);
  const notice = evs.find(e => e.type === "notice");
  const exp = evs.find(e => e.type === "export");
  assert(notice && notice.text.includes("少带了 " + b.T.shed128()),
    "shed notice: " + JSON.stringify(notice));
  assert(exp && exp.kind === "json", "export still bridges");
  assert(b.events[evs.indexOf(exp)].length <= 8000000,
    "bridged payload within native cap");
}

// --- non-index bulk alone over budget: refuse out loud ---
{
  const hist = [];
  for (let g = 0; g < 100; g++) {
    const rs = [];
    for (let i = 0; i < 2000; i++)
      rs.push({ qid: "mly128h" + g + "_" + i,
        country: "国".repeat(80), countryCode: "JP",
        score: 4000, dist: 10, countryOk: true,
        judgeName: "判".repeat(80) });
    hist.push({ date: shift(today, -g - 1), mode: "streak",
      total: 8000000, n: 2000, results: rs });
  }
  const store = { tg_rewash160: "1",
    tg_stats02: JSON.stringify({ games: 100, streakBest: 0,
      daily: {}, history: hist }) };
  const b = boot(store, "");
  const text = await b.T.exportTextSliced169(() => true,
    "tuxunguess-export-x.json");
  assert.strictEqual(text, null, "oversize export refused");
  assert.strictEqual(b.T.tooBig128(), true);
  b.events.length = 0;
  b.sandbox.tgExport("json");
  await waitFor(b, e => e.type === "notice");
  let evs = evOf(b);
  assert(evs.some(e => e.type === "notice" &&
    e.text.includes("已取消导出")), "json refuse notice");
  assert(!evs.some(e => e.type === "export"),
    "no silent export bridge");
  b.events.length = 0;
  b.sandbox.tgExport("csv");
  evs = evOf(b);
  assert(evs.some(e => e.type === "notice" &&
    e.text.includes("CSV") && e.text.includes("已取消导出")),
    "csv refuse notice");
  assert(!evs.some(e => e.type === "export"),
    "csv not bridged over cap");
}

// --- drop preview cross-checked against actual landings ---
{
  const dailyLocal = {}, dailyImp = {};
  for (let i = 1; i <= 399; i++)
    dailyLocal[shift(today, -i)] = { total: 4000 };
  for (let i = 400; i <= 409; i++)
    dailyImp[shift(today, -i)] = { total: 4500 };
  const histRow = (date, qid) => ({ date, mode: "classic",
    total: 4975, n: 1, results: [{ qid, country: "JP",
      countryCode: "JP", score: 4975, dist: 10,
      countryOk: true }] });
  const histLocal = [], histImp = [];
  for (let i = 1; i <= 99; i++)
    histLocal.push(histRow(shift(today, -i), "mly128hl" + i));
  for (let i = 100; i <= 109; i++)
    histImp.push(histRow(shift(today, -i), "mly128hi" + i));
  const cc = i => "A" + String.fromCharCode(65 + (i % 26)) + i;
  const localStore = () => ({ tg_rewash160: "1",
    tg_stats02: JSON.stringify({ games: 99, streakBest: 0,
      daily: dailyLocal, history: histLocal }),
    tg_favorites: JSON.stringify(
      Array.from({ length: 499 }, (_, i) => "mly128fl" + i)),
    tg_collections: JSON.stringify(
      [{ id: "c0", name: "甲", qids:
          Array.from({ length: 199 }, (_, i) => "mly128cl" + i) }]
      .concat(Array.from({ length: 8 }, (_, i) =>
        ({ id: "c" + (i + 1), name: "单" + i, qids: [] })))),
    tg_rule_presets: JSON.stringify(
      [{ name: "p0", rules: {} },
       { name: "p1", rules: {} },
       { name: "p2", rules: {} },
       { name: "p3", rules: {} }]),
    tg_fav_countries: JSON.stringify(
      Array.from({ length: 119 }, (_, i) => cc(i))),
    tg_fav_places: JSON.stringify(
      [{ code: "JP", name: "东京", country: "JP", qids:
          Array.from({ length: 39 }, (_, i) => "mly128pl" + i) }]
      .concat(Array.from({ length: 58 }, (_, i) =>
        ({ code: "JP", name: "市" + i, country: "JP",
           qids: [] })))),
    tg_qflags: JSON.stringify(Object.fromEntries(
      Array.from({ length: 199 }, (_, i) =>
        ["mly128gl" + i, "load"]))),
    tg_encounters: JSON.stringify({ v: 1, counts:
      Object.fromEntries(Array.from({ length: 1999 },
        (_, i) => ["mly128el" + i, [1, 1000 + i]])) }),
    tg_encounter_streets: JSON.stringify(
      Array.from({ length: 3999 }, (_, i) =>
        ({ id: "mly128sl" + i, seq: "s" + i,
           lat: 35, lon: 139, at: 1000 + i }))) });
  const importObj = () => ({
    stats: { games: 109, streakBest: 0,
      daily: dailyImp, history: histImp },
    // 1500 in file: parse retains 1000, 500 parse drops
    favorites: Array.from({ length: 1500 },
      (_, i) => "mly128fi" + i),
    collections: [{ id: "x0", name: "甲", qids:
        ["mly128cl0", "mly128cx1", "mly128cx2", "mly128cx3"] },
      { id: "x1", name: "乙", qids:
        Array.from({ length: 205 }, (_, i) => "mly128cy" + i) },
      { id: "x2", name: "丙", qids: [] },
      { id: "x3", name: "丁", qids: [] }],
    rulePresets: [{ name: "p0", rules: { noMove: true } },
      { name: "q1", rules: {} }, { name: "q2", rules: {} },
      { name: "q3", rules: {} }],
    favCountries: Array.from({ length: 130 },
      (_, i) => "B" + String.fromCharCode(65 + (i % 26)) + i),
    favPlaces: [{ code: "JP", name: "东京", country: "JP",
        qids: ["mly128pl0", "mly128px1", "mly128px2"] },
      { code: "FR", name: "巴黎", country: "FR", qids:
        Array.from({ length: 45 }, (_, i) => "mly128py" + i) },
      { code: "FR", name: "里昂", country: "FR", qids: [] },
      { code: "FR", name: "尼斯", country: "FR", qids: [] }],
    qflags: Object.fromEntries(Array.from({ length: 210 },
      (_, i) => ["mly128gi" + i, "country"])),
    encounters: Object.fromEntries(Array.from(
      { length: 2010 }, (_, i) =>
        ["mly128ei" + i, [1, 5000 + i]])),
    encounterStreets: Array.from({ length: 4010 },
      (_, i) => ({ id: "mly128si" + i, seq: "t" + i,
        lat: 48, lon: 2, at: 5000 + i })) });
  for (const mode of ["merge", "overwrite"]) {
    const b = boot(localStore(), "");
    const imp = b.T.parseImport(impFile(importObj()));
    assert(!imp.error, JSON.stringify(imp.error));
    const impSnap = JSON.stringify(imp);
    const storeSnap = JSON.stringify(b.store);
    const pred = b.T.dropPreview128(imp, 0);
    assert.strictEqual(JSON.stringify(imp), impSnap,
      "preview does not mutate pending import");
    assert.strictEqual(JSON.stringify(b.store), storeSnap,
      "preview does not mutate local store");
    assert(pred.merge > 500 && pred.overwrite > 500,
      "both modes predict real drops " + JSON.stringify(pred));
    const lines = b.T.previewLines126(imp, 0);
    assert(lines.extra.includes("预计丢弃：合并 " + pred.merge +
      " 项 · 覆盖 " + pred.overwrite + " 项"),
      "preview line: " + lines.extra);
    b.T.setPending128(imp);
    b.T.applyImport(mode, false);
    const done = evOf(b).filter(e => e.type === "importDone").at(-1);
    assert(done, "importDone " + mode);
    assert.strictEqual(done.dropped, pred[mode],
      mode + " actual dropped matches preview: actual " +
      done.dropped + " pred " + JSON.stringify(pred));
  }
  // zero-drop file: no drop line (minimal narration)
  const b = boot({ tg_rewash160: "1" }, "");
  const imp = b.T.parseImport(impFile({}));
  assert.deepEqual(
    JSON.parse(JSON.stringify(b.T.dropPreview128(imp, 0))),
    { merge: 0, overwrite: 0 });
  assert(!b.T.previewLines126(imp, 0).extra.includes("预计丢弃"),
    "no drop line when nothing drops");
}

// --- index overflow counted in preview and landing ---
{
  const rows = [];
  for (let i = 0; i < 29999; i++)
    rows.push(["mly128il" + i, -80 + (i % 200) * 0.8,
      -179 + Math.floor(i / 200) * 2.3, "JP", "日本",
      0, YEAR, 0.9, "", "", "", 0, 0]);
  const store = () => ({ tg_rewash160: "1",
    tg_index_v1: JSON.stringify(rows) });
  const idxImp = [];
  for (let i = 0; i < 5; i++)
    idxImp.push(["mly128in" + i, 10 + i * 10, 20 + i * 10,
      "JP", "日本", 0, YEAR, 0.9]);
  // twin of an overflow row overflows too (never joins seen)
  idxImp.push(["mly128in4", 50, 60, "JP", "日本", 0, YEAR, 0.9]);
  for (const mode of ["merge", "overwrite"]) {
    const b = boot(store(), "");
    const imp = b.T.parseImport(impFile({ index: idxImp }));
    assert(!imp.error);
    const fresh = b.T.indexMergePreviewNew(imp.index);
    assert.strictEqual(fresh, 1, "one index row lands");
    assert.strictEqual(b.T.overflow128(), 4,
      "four gate-passing rows overflow (twin deduped at parse)");
    const pred = b.T.dropPreview128(imp, b.T.overflow128());
    assert.strictEqual(pred.merge, 4);
    assert.strictEqual(pred.overwrite, 4);
    b.T.setPending128(imp);
    b.T.applyImport(mode, false);
    const done = evOf(b).filter(e => e.type === "importDone").at(-1);
    assert.strictEqual(done.dropped, 4,
      mode + " index overflow landing matches preview");
  }
}

// --- unplayable imported filter: overwrite drop +1 ---
{
  const b0 = boot({ tg_rewash160: "1" }, "");
  const codes = b0.T.filterCountries()
    .map(e => e.code).filter(c => /^[A-Z]{2}$/.test(c));
  assert(codes.length > 50 && codes.length <= 300,
    "filter country list " + codes.length);
  const settings = { filter: { disabled: codes,
      googleOnly: false, balancer: true },
    rules: {}, tile: { id: "esri-street", customTpl: "" },
    cacheGames: 5, logOn: true, countryPractice: "" };
  for (const mode of ["merge", "overwrite"]) {
    const b = boot({ tg_rewash160: "1" }, "");
    const imp = b.T.parseImport(impFile({ settings }));
    assert(!imp.error && imp.settings.filter,
      "filter parses");
    const pred = b.T.dropPreview128(imp, 0);
    b.T.setPending128(imp);
    b.T.applyImport(mode, false);
    const done = evOf(b).filter(e => e.type === "importDone").at(-1);
    assert.strictEqual(done.dropped, pred[mode],
      mode + " filter-refusal drop matches preview: actual " +
      done.dropped + " pred " + JSON.stringify(pred));
    if (mode === "overwrite")
      assert.strictEqual(pred.overwrite, pred.merge + 1,
        "overwrite counts the refused filter, merge does not");
  }
}

// --- shed priority: due rows whole, future fills leftover ---
{
  const rows = [];
  for (let i = 0; i < 10000; i++)
    rows.push(["mly128fut" + i, 35, 139, "JP",
      "国".repeat(80), 0, YEAR + 1, 0.9, "", "", "", 0, 0]);
  for (let i = 0; i < 20000; i++)
    rows.push(["mly128due" + i, 35, 139, "JP",
      "国".repeat(80), 0, YEAR, 0.9, "", "", "", 0, 0]);
  const b = boot({ tg_rewash160: "1",
    tg_index_v1: JSON.stringify(rows) }, "");
  const text = await b.T.exportTextSliced169(() => true,
    "tuxunguess-export-x.json");
  assert(text && b.T.shed128() > 0, "future rows shed");
  const ids = new Set(JSON.parse(text).index.map(r => r[0]));
  assert(ids.has("mly128due0") && ids.has("mly128due19999"),
    "all due rows kept before future filler");
  assert(ids.has("mly128fut0"), "earliest future fills room");
  assert(!ids.has("mly128fut9999"), "latest future shed");
}

// --- preview send path carries the drop line (sliced index) ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const idx = [];
  for (let i = 0; i < 3000; i++)
    idx.push(["mly128pv" + i, -80 + (i % 200) * 0.8,
      -179 + Math.floor(i / 200) * 2.3, "JP", "日本",
      0, YEAR, 0.9]);
  b.sandbox.tgImportPreview(impFile({
    favorites: Array.from({ length: 1500 },
      (_, i) => "mly128pf" + i),
    index: idx }));
  await waitFor(b, e => e.type === "importPreview");
  const pv = evOf(b).find(e => e.type === "importPreview");
  assert.strictEqual(pv.indexNew, 3000, "sliced index preview");
  assert(pv.previewExtra126.includes(
    "预计丢弃：合并 1000 项 · 覆盖 1000 项"),
    "send-path drop line: " + pv.previewExtra126);
}
console.log("PASS test_1119");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
