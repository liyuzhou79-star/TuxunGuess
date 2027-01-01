// 1.10.10 regression: index import retain 60000 +
// in-file dedupe + drop counting, preview final cap;
// future-year index rows park (cap leftover room in
// parse/load/merge/add/save, not fresh, not
// materialized); remaining future timestamps
// (frameQuestion captured_at gate, sanitizeQuestion
// future year/date discarded).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.10<'), "footer version static 1.10.10");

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
    Math, JSON, Map, Set, Promise, URL,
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
    globalThis.__T114 = { VERSION, stats,
      parseImport, applyImport, todayStr,
      indexEntries, indexCounts, indexCap120,
      indexFuture120, indexAddQs, indexMergeRows,
      indexMergePreviewNew, frameQuestion,
      sanitizeQuestion,
      setPending115: v => { _pendingImport = v; } };`, sandbox);
  return { T: sandbox.__T114, sandbox, store };
}


const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };
const today = dsOf(new Date());
const exportFile = extra => JSON.stringify(Object.assign(
  { kind: "tuxunguess-export", schema: 1,
    stats: { games: 0, streakBest: 0, daily: {}, history: [] } }, extra));
const droppedOf = b => { const ev = [];
  b.sandbox.TGNative.onEvent = s => ev.push(JSON.parse(s));
  return () => ev.find(e => e.type === "importDone").dropped; };
const statsFile = st => exportFile({ stats: Object.assign(
  { games: 0, streakBest: 0, daily: {}, history: [] }, st) });
const YEAR = new Date().getFullYear();
// slim index row: [id,lat,lon,cc,seq,heading,year,quality]
// spread lat/lon so the 250m near gate never fires
const row = (id, i, year) => [String(id),
  -80 + (i % 1600) * 0.1, -179 + Math.floor(i / 1600) * 0.5,
  "JP", "seq" + id, 0, year == null ? YEAR : year, 0.9];

// --- index parse: retain 60000, dedupe, excess counted ---
{
  const rows = [];
  for (let i = 0; i < 65000; i++) rows.push(row("r" + i, i));
  const b = boot({ tg_rewash160: "1" }, "");
  assert.strictEqual(b.T.VERSION, "1.10.10");
  const imp = b.T.parseImport(exportFile({ index: rows }));
  assert.strictEqual(imp.index.length, 60000, "index retain 60000");
  assert.strictEqual(imp.parseDropped115, 5000,
    "index parse excess counted");
  assert.strictEqual(imp.index[imp.index.length - 1][0], "r64999",
    "newest retained");
  assert.strictEqual(imp.index[0][0], "r5000");
  // in-file duplicates no longer waste retain slots
  const dup = [];
  for (let i = 0; i < 40000; i++) dup.push(row("d" + i, i));
  for (let i = 0; i < 40000; i++) dup.push(row("d" + i, i));
  const imp2 = b.T.parseImport(exportFile({ index: dup }));
  assert.strictEqual(imp2.index.length, 40000,
    "in-file duplicate ids deduped at parse");
  assert.strictEqual(imp2.parseDropped115, 0,
    "duplicates are not drops");
  // preview shows final cap, indexNew room-capped
  const ev = [];
  b.sandbox.TGNative.onEvent = s => ev.push(JSON.parse(s));
  b.sandbox.tgImportPreview(exportFile({ index: rows.slice(0, 40000) }));
  globalThis.__pv120 = () => ev.find(e => e.type === "importPreview");
}

// --- future-year rows: leftover room everywhere ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const fut = row("fut", 1, YEAR + 1), due = row("due", 2, YEAR);
  assert.strictEqual(b.T.indexFuture120(fut), true);
  assert.strictEqual(b.T.indexFuture120(due), false);
  assert.strictEqual(b.T.indexFuture120(row("old", 3, YEAR - 5)), false);
  // cap: due latest kept, future fills leftover
  const many = [];
  for (let i = 0; i < 100; i++) many.push(row("f" + i, i, YEAR + 1));
  for (let i = 0; i < 100; i++) many.push(row("d" + i, 1000 + i, YEAR));
  const drop = { n: 0 };
  const capped = b.T.indexCap120(many, 100, drop);
  assert.strictEqual(capped.length, 100);
  assert(capped.every(e => e[6] <= YEAR), "due kept whole");
  assert.strictEqual(drop.n, 100, "future excess counted");
  const capped2 = b.T.indexCap120(many.slice(0, 150), 100);
  assert.strictEqual(capped2.filter(e => e[6] > YEAR).length, 50,
    "future fills leftover room");
  // merge: future lands only in leftover room, overflow counted
  const local = [];
  for (let i = 0; i < 29990; i++) local.push(row("L" + i, i));
  const b2 = boot({ tg_rewash160: "1",
    tg_index_v1: JSON.stringify(local) }, "");
  const incoming = [];
  for (let i = 0; i < 100; i++)
    incoming.push(row("F" + i, 50000 + i, YEAR + 1));
  for (let i = 0; i < 100; i++)
    incoming.push(row("N" + i, 60000 + i, YEAR));
  assert.strictEqual(b2.T.indexMergePreviewNew(incoming), 10,
    "preview: due fills the 10 room first");
  const dropped = b2.T.indexMergeRows(incoming);
  const list = b2.T.indexEntries();
  assert.strictEqual(list.length, 30000, "merge cap");
  assert.strictEqual(list.filter(e => e[6] > YEAR).length, 0,
    "future rows never crowd due rows out of the cap");
  assert.strictEqual(list.filter(e => String(e[0]).startsWith("N")).length,
    10, "due rows landed");
  assert.strictEqual(dropped, 190, "merge overflow counted");
  // counts: future row stored but not fresh
  const b3 = boot({ tg_rewash160: "1", tg_index_v1: JSON.stringify(
    [row("a", 10, YEAR), row("b", 2000, YEAR + 1),
     row("c", 4000, YEAR - 1)]) }, "");
  const counts = b3.T.indexCounts();
  assert.strictEqual(counts.total, 3, "future row stored");
  assert.strictEqual(counts.fresh, 2, "future row not fresh yet");
  // load cap: over-cap stored table due-first
  const over = [];
  for (let i = 0; i < 20000; i++) over.push(row("F" + i, i, YEAR + 1));
  for (let i = 0; i < 20000; i++) over.push(row("D" + i, 30000 + i, YEAR));
  const b4 = boot({ tg_rewash160: "1",
    tg_index_v1: JSON.stringify(over) }, "");
  const loaded = b4.T.indexEntries();
  assert.strictEqual(loaded.length, 30000, "load cap 30000");
  assert.strictEqual(loaded.filter(e => e[6] > YEAR).length, 10000,
    "load: future fills leftover only");
  // add: never past cap, due first
  const b5 = boot({ tg_rewash160: "1",
    tg_index_v1: JSON.stringify(local) }, "");
  const qs = [];
  for (let i = 0; i < 50; i++)
    qs.push({ id: "mlyQf" + i, imgId: "Qf" + i,
      lat: -70 + i * 0.1, lon: 100, country_code: "JP",
      country: "Japan", seq: "sqf" + i, year: YEAR + 1,
      quality: 0.9, author: "a" });
  for (let i = 0; i < 50; i++)
    qs.push({ id: "mlyQd" + i, imgId: "Qd" + i,
      lat: 70 - i * 0.1, lon: 100, country_code: "JP",
      country: "Japan", seq: "sqd" + i, year: YEAR,
      quality: 0.9, author: "a" });
  const added = b5.T.indexAddQs(qs);
  assert.strictEqual(added, 10, "add stops at cap");
  assert.strictEqual(b5.T.indexEntries().length, 30000);
  assert.strictEqual(b5.T.indexEntries()
    .filter(e => String(e[0]).startsWith("Qd")).length, 10,
    "due questions land before future-year ones");
}

// --- remaining future timestamps ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const base = { lat: 35, lon: 139, country: "Japan",
    country_cn: "日本", country_code: "JP", author: "base",
    year: YEAR - 1 };
  const futIm = { id: "x1", thumb_2048_url: "https://x/y.jpg",
    width: 4000, height: 2000, creator: { username: "u" },
    captured_at: Date.now() + 30 * 86400000, sequence: "s1",
    computed_geometry: { coordinates: [139, 35] } };
  const fq = b.T.frameQuestion(futIm, base, "");
  assert.strictEqual(fq.year, YEAR - 1,
    "future captured_at year discarded, base year kept");
  assert.strictEqual(fq.date, "", "future captured_at date discarded");
  const oldIm = Object.assign({}, futIm,
    { captured_at: Date.UTC(2010, 0, 1) });
  assert.strictEqual(b.T.frameQuestion(oldIm, base, "").date, "",
    "pre-2016 captured_at discarded");
  const okIm = Object.assign({}, futIm,
    { captured_at: Date.now() - 86400000 });
  const okQ = b.T.frameQuestion(okIm, base, "");
  assert.strictEqual(okQ.year, new Date(Date.now() - 86400000)
    .getFullYear(), "real captured_at kept");
  assert(okQ.date, "real captured date kept");
  const sq = b.T.sanitizeQuestion({ id: "mlyz", country: "Japan",
    country_code: "JP", lat: 35, lon: 139, year: 2100,
    date: (YEAR + 5) + "-01-01", remote: "https://x/y.jpg" });
  assert.strictEqual(sq.year, 0, "future year discarded");
  assert.strictEqual(sq.date, "", "future date discarded");
  const sq2 = b.T.sanitizeQuestion({ id: "mlyz2", country: "Japan",
    country_code: "JP", lat: 35, lon: 139, year: YEAR,
    date: YEAR + "-01-01", remote: "https://x/y.jpg" });
  assert.strictEqual(sq2.year, YEAR, "current year kept");
  assert.strictEqual(sq2.date, YEAR + "-01-01", "past date kept");
}

const _pvTimer120 = setInterval(() => {
  const pv = globalThis.__pv120();
  if (!pv) return;
  clearInterval(_pvTimer120);
  assert.strictEqual(pv.index, 30000, "preview index final cap");
  assert.strictEqual(pv.indexNew, 30000, "preview new room-capped");
  console.log("test_1110 ok");
}, 50);
