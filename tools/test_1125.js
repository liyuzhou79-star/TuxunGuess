// 1.10.25 regression: import drops named by class
// (parse/preview/landing tally the same five classes,
// parts sum to the total, preview parts == landing
// parts), export receipt/share order (shed count rides
// the export event, no pre-share notice; native reports
// after the chooser opens, source + smali patch checked
// statically, locals scan runs in the patch at pack
// time), sliced index quota shed order across new year
// (future filler sheds before due rows under the cap
// caliber; a quota shed judged under the old year
// restores/re-judges after the flip like the cap).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.25<'), "footer version static 1.10.24");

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
      dropParts133 };`, sandbox);
  return { T: sandbox.__T128, sandbox, store, events, els };
}

const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const today = dsOf(new Date());
const YEAR = new Date().getFullYear();
const impFile = extra => JSON.stringify(Object.assign({
  app: "TuxunGuess", kind: "tuxunguess-export", schema: 1,
  version: "1.10.25",
  stats: { games: 1, streakBest: 0, daily: {}, history: [] },
  favorites: [], collections: [], rulePresets: [] }, extra || {}));
const wait = ms => new Promise(r => setTimeout(r, ms));
const evOf = b => b.events.map(e => {
  try { return JSON.parse(e); } catch (_) { return {}; } });

(async () => {
assert.strictEqual(boot({ tg_rewash160: "1" }, "").T.VERSION,
  "1.10.25");
const done133 = b => evOf(b).filter(e => e.type === "importDone").pop();
const partsSum133 = parts => !parts ? 0
  : parts.split("/").reduce((a, p) =>
      a + Number(p.replace(/^\D+/, "")), 0);
const row133 = (id, i, year) => [id, 20 + (i % 1000) * 0.01,
  130 + (i % 50) * 0.01, "JP", "", 0, year, null,
  "", "", "", 0, 0];

// --- import drops named by class: preview == landing ---
{
  const probe = boot({ tg_rewash160: "1" }, "");
  const allCodes = [...new Set(probe.T.Q131()
    .map(q => q.country_code).filter(Boolean))];
  const hist = [];
  for (let i = 0; i < 101; i++) {
    const d = new Date(2020, 0, 1 + i);
    hist.push({ date: dsOf(d), mode: "classic", n: 1,
      total: 1000 + i, results: [{ qid: "mly133h" + i,
        score: 1000 + i, country: "日本",
        countryCode: "JP", dist: 10, countryOk: true }] }); }
  const file133 = () => impFile({
    stats: { games: 101, streakBest: 0, daily: {},
      history: hist },
    favorites: Array.from({ length: 501 },
      (_, i) => "mly133fav" + i),
    qflags: Object.fromEntries(Array.from(
      { length: 201 }, (_, i) => ["mly133qf" + i, "country"])),
    settings: { filter: { disabled: allCodes,
      googleOnly: false, balancer: true } },
    index: Array.from({ length: 5 }, (_, i) =>
      ["mly133new" + i, -30 - i, -60 - i, "JP", "", 0,
       YEAR, null, "", "", "", 0, 0]) });
  const localIndex = () => Array.from({ length: 30000 },
    (_, i) => row133("mly133loc" + i, i, YEAR));
  for (const mode of ["merge", "overwrite"]) {
    const b = boot({ tg_rewash160: "1" }, "");
    b.T.setIndex132(localIndex());
    const imp = b.T.parseImport(file133());
    assert(!imp.error, JSON.stringify(imp.error));
    const pred = b.T.dropPreview128(imp, 5);
    const parts = mode === "merge"
      ? pred.mergeParts133 : pred.overParts133;
    assert.strictEqual(partsSum133(parts), pred[mode],
      mode + " preview parts sum to total: " + parts);
    for (const label of ["成绩1", "收藏题单1", "遇到标记1",
        "索引5"])
      assert(parts.includes(label),
        mode + " preview names " + label + ": " + parts);
    if (mode === "overwrite")
      assert(parts.includes("设置1"),
        "overwrite preview names refused filter: " + parts);
    else
      assert(!parts.includes("设置"),
        "merge preview has no settings drop: " + parts);
    const lines = b.T.previewLines126(imp, null);
    assert(lines.extra.includes("预计丢弃：合并 "
      + pred.merge + " 项 · 覆盖 " + pred.overwrite + " 项"),
      "preview line totals: " + lines.extra);
    assert(lines.extra.includes(parts),
      "preview line names classes: " + lines.extra);
    b.T.setPending128(imp);
    b.T.applyImport(mode, false);
    const done = done133(b);
    assert.strictEqual(done.dropped, pred[mode],
      mode + " landing dropped == preview");
    assert.strictEqual(done.droppedParts133, parts,
      mode + " landing parts == preview parts: "
      + done.droppedParts133 + " vs " + parts);
    assert.strictEqual(partsSum133(done.droppedParts133),
      done.dropped, mode + " landing parts sum");
  }
  // parse-stage excess lands in its class, not a blob
  const b = boot({ tg_rewash160: "1" }, "");
  const imp = b.T.parseImport(impFile({
    favorites: Array.from({ length: 1001 },
      (_, i) => "mly133pf" + i) }));
  assert.strictEqual(imp.parseDropped115, 1);
  assert.strictEqual(imp.parseCat133.lists, 1,
    "parse excess tallied as lists");
  const pred = b.T.dropPreview128(imp, 0);
  assert.strictEqual(pred.overParts133, "收藏题单501",
    "parse + landing lists one class: " + pred.overParts133);
  // zero drops: no parts, no line
  const imp0 = b.T.parseImport(impFile({}));
  const pred0 = b.T.dropPreview128(imp0, 0);
  assert.strictEqual(pred0.mergeParts133, "");
  assert.strictEqual(pred0.overParts133, "");
}

// --- export receipt rides the event, no pre-share notice ---
{
  const rows = [];
  for (let i = 0; i < 30000; i++)
    rows.push(["mly133row" + i, 35 + (i % 100) * 0.01,
      139 + (i % 100) * 0.01, "JP", "国".repeat(80),
      0, YEAR, 0.9, "", "", "", 0, 0]);
  const b = boot({ tg_rewash160: "1",
    tg_index_v1: JSON.stringify(rows) }, "");
  b.events.length = 0;
  b.sandbox.tgExport("json");
  let exp = null;
  for (let i = 0; i < 200 && !exp; i++) {
    await wait(50);
    exp = evOf(b).find(e => e.type === "export"); }
  assert(exp, "export bridged");
  assert(exp.shed133 > 0, "shed count rides event: "
    + exp.shed133);
  assert.strictEqual(exp.shed133, b.T.shed133());
  assert.strictEqual(JSON.parse(exp.text).indexShed,
    exp.shed133, "file marker matches event receipt");
  assert(!evOf(b).some(e => e.type === "notice"),
    "no notice before the share: "
    + JSON.stringify(evOf(b).map(e => e.type)));
  assert(!html.includes('notice("题库索引太多'),
    "pre-share shed notice gone from source");
  assert(html.includes("shed133:_exportShed128"),
    "shed count in export event source");
}

// --- index quota shed order: future filler first ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const list = [];
  for (let i = 0; i < 2000; i++)
    list.push(row133("mly133d" + i, i, YEAR));
  for (let i = 0; i < 1000; i++)
    list.push(row133("mly133f" + i, i, YEAR + 1));
  const kept = b.T.quotaShed133(list, YEAR);
  assert.strictEqual(kept.length, 1500, "same kept count");
  assert(kept.every(r => r[6] === YEAR),
    "future filler shed before due rows");
  assert.strictEqual(kept[0][0], "mly133d500",
    "oldest due shed, newest due kept");
  assert.strictEqual(kept[kept.length - 1][0],
    "mly133d1999");
  // under the new year the same rows are due newest
  const kept2 = b.T.quotaShed133(list, YEAR + 1);
  assert.strictEqual(kept2.length, 1500);
  assert(kept2.some(r => r[0] === "mly133f999"),
    "newly-due rows kept as newest due");
  assert(!kept2.some(r => r[0] === "mly133d0"));
}

// --- sliced quota shed across new year restores ---
{
  const dec31 = new Date(YEAR, 11, 31, 23, 0, 0).getTime();
  const clock = { offset: dec31 - Date.now() };
  const mk = () => {
    const rows = [];
    for (let i = 0; i < 9000; i++)
      rows.push(row133("mly133d" + i, i, YEAR));
    for (let i = 0; i < 10; i++)
      rows.push(row133("mly133f" + i, i, YEAR + 1));
    return rows; };
  // coalesced sliced save: old-year quota shed must not
  // land after the flip; rescheduled save re-judges
  const store = { tg_rewash160: "1",
    __quota130: { tg_index_v1: 300000 } };
  const b = boot(store, "", clock);
  b.T.setIndex132(mk());
  const p = b.T.saveIndexSliced132();
  clock.offset += 2 * 24 * 3600 * 1000; // Jan 2, YEAR+1
  await p;
  assert.strictEqual(store.tg_index_v1, undefined,
    "old-year quota shed did not land after the flip");
  assert.strictEqual(b.T.indexCache132().length, 9010,
    "pre-shed table restored whole");
  await wait(1800); // rescheduled save under new year
  const landed = JSON.parse(store.tg_index_v1);
  assert.strictEqual(landed.length, 4505);
  assert(landed.some(r => r[0] === "mly133f9"),
    "newly-due rows kept by new-year quota shed");
  assert(!landed.some(r => r[0] === "mly133d0"),
    "oldest due shed under new year");
  assert(!landed.some(r => r[0] === "mly133d4504"));
  assert(landed.some(r => r[0] === "mly133d4505"));
  // import sliced save: re-judges inline, kept truth
  clock.offset -= 2 * 24 * 3600 * 1000;
  const store2 = { tg_rewash160: "1",
    __quota130: { tg_index_v1: 300000 } };
  const b2 = boot(store2, "", clock);
  b2.T.setIndex132(mk());
  const p2 = b2.T.indexSaveSliced132();
  clock.offset += 2 * 24 * 3600 * 1000;
  assert.strictEqual(await p2, 4505,
    "import sliced quota shed kept count, new year");
  const landed2 = JSON.parse(store2.tg_index_v1);
  assert(landed2.some(r => r[0] === "mly133f9"),
    "import save kept newly-due rows");
  assert(!landed2.some(r => r[0] === "mly133d4504"),
    "import save shed oldest due under new year");
}

// --- native receipt order + drop classes: static ---
{
  const kt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/"
    + "MainActivity.kt", "utf8");
  for (const key of ["exportReceipt133", "shed133",
      "droppedParts133", "项没导入", "receipt133",
      "备份里没带上外观/提醒设置"])
    assert(kt.includes(key), "Kotlin carries " + key);
  assert(!kt.includes("因已满上限没导入"),
    "cap-blame wording gone");
  const patch = fs.readFileSync(__dirname
    + "/patch_native_1125.py", "utf8");
  for (const key of ["exportReceipt133",
      "droppedParts133", "shed133", "scan_package",
      "PATCH1125_OK", "MainActivity$21",
      "MainActivity$570"])
    assert(patch.includes(key), "smali patch carries " + key);
}

console.log("test_1125 OK");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
