// 1.8.0 regression: cold-start index deferral, lazy indexAux,
// clean flush without loading, corrupt-ledger quarantine.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");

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

function boot(store, events) {
  const els = {}, reads = {};
  class FakeImage {
    constructor() { this.complete = false; this.naturalWidth = 0; this.dataset = {}; }
    set src(v) { this.complete = true; this.naturalWidth = 3840;
      if (this.onload) setTimeout(() => this.onload(), 0); }
    get src() { return this._src; }
  }
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    Math, JSON, Map, Set, Promise, URL,
    performance: { now: () => Date.now() }, devicePixelRatio: 2,
    localStorage: {
      getItem: k => { reads[k] = (reads[k] || 0) + 1; return store[k] ?? null; },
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
    cachePath: () => "", mapillaryToken: () => "" };
  sandbox.addEventListener = () => {};
  vm.createContext(sandbox);
  vm.runInContext(questionsJs, sandbox);
  vm.runInContext(script + `
    globalThis.__T180 = { indexEntries, indexAux, indexCounts, indexAddQs,
      flushIndexSave141, stats, readSession, emitMeta,
      get indexCache180(){ return _indexCache; } };`, sandbox);
  return { T: sandbox.__T180, reads };
}
const tick = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  // --- cold start with a 30k-row index: boot must not parse it ---
  const rows = [], codes = ["FR","DE","JP","US","BR","AU","GB","ES","IT","NL"];
  for (let i = 0; i < 30000; i++)
    rows.push(["id" + i, -50 + (i % 1000) * 0.1, -170 + (i % 3400) * 0.1,
      codes[i % 10], "seq" + (i >> 2), 90, 2023, 0.9, "auth",
      "France", "法国", 3000, 1500]);
  const store = { tg_index_v1: JSON.stringify(rows), tg_rewash160: "1",
    tg_counts180: JSON.stringify({ total: 29990, fresh: 29980, countries: 10 }) };
  const events = [];
  const t0 = Date.now();
  const { T, reads } = boot(store, events);
  const bootMs = Date.now() - t0;
  assert.strictEqual(T.indexCache180, null,
    "boot must not load the index table synchronously");
  assert(!reads.tg_index_v1, "boot must not read tg_index_v1, reads=" + reads.tg_index_v1);
  // clean flush: no load, returns 0 while unloaded
  assert.strictEqual(T.flushIndexSave141(), 0);
  assert(!reads.tg_index_v1, "clean flush must not read the index");
  // placeholder counts served while deferred
  const ph = T.indexCounts(true);
  assert.strictEqual(ph.pending180, true);
  assert.strictEqual(ph.total, 29990, "placeholder = persisted counts");
  const metaPh = events.map(e => { try { return JSON.parse(e); } catch (_) { return null; } })
    .filter(e => e && e.type === "meta");
  assert(metaPh.length && metaPh[0].indexCountsPending180 === true,
    "boot meta must flag pending counts");
  assert.strictEqual(metaPh[0].indexN, 29990);
  // deferred slices land exact counts and re-emit
  await tick(300);
  const exact = T.indexCounts();
  assert.strictEqual(exact.total, 30000);
  assert.strictEqual(exact.fresh, 30000);
  assert.strictEqual(exact.countries, 10);
  assert(!exact.pending180);
  assert.strictEqual(JSON.parse(store.tg_counts180).total, 30000,
    "exact counts persisted for next cold start");
  const metaExact = events.map(e => { try { return JSON.parse(e); } catch (_) { return null; } })
    .filter(e => e && e.type === "meta" && e.indexN === 30000);
  assert(metaExact.length, "exact counts re-emitted to native");
  assert.strictEqual(metaExact[metaExact.length - 1].indexCountsPending180, false);

  // --- lazy aux parts: built on read, contents exact ---
  const aux = T.indexAux();
  for (const part of ["seen","cellsNum158","idMap171","seqMap171"])
    await tick(0); // warm slices may have built them; contents checked below
  assert.strictEqual(aux.seen.size, 30000);
  assert(aux.seen.has("id12345"));
  assert.strictEqual(aux.ids157.length, 30000);
  assert.strictEqual(aux.ids157[7], "mlyid7");
  assert.strictEqual(aux.idMap171.get("id7")[3], codes[7]);
  assert.strictEqual(aux.seqMap171.get("seq3").length, 4);
  let cellRows = 0;
  for (const cell of aux.cellsNum158.values()) cellRows += cell.length;
  assert.strictEqual(cellRows, 30000, "cell buckets cover every row once");
  // append maintenance with a fresh (unbuilt) aux
  const store2 = { tg_index_v1: JSON.stringify(rows.slice(0, 100)), tg_rewash160: "1" };
  const b2 = boot(store2, []);
  await tick(200); // deferred load+count+warm
  const T2 = b2.T;
  assert.strictEqual(T2.indexCounts().total, 100);
  const added = T2.indexAddQs([{ id: "mlynew1", imgId: "new1", lat: 48.85, lon: 2.35,
    country_code: "FR", country: "France", country_cn: "法国", seq: "seqNew",
    heading: 10, year: 2024, quality: 0.9, author: "a", w: 3000, h: 1500 }]);
  assert.strictEqual(added, 1, "append lands");
  assert.strictEqual(T2.indexCounts().total, 101, "counts follow append");
  assert(T2.indexAux().seen.has("new1"), "seen maintained/built with append");
  assert.strictEqual(T2.indexAux().ids157.length, 101, "ids maintained");
  assert(T2.indexAux().idMap171.has("new1"), "idMap sees append");

  // --- corrupt ledger quarantine ---
  const store3 = { tg_stats02: "{corrupt stats!!", tg_session02: "[[[bad" };
  const b3 = boot(store3, []);
  await tick(50);
  assert.strictEqual(store3["tg_quarantine180_tg_stats02"], "{corrupt stats!!");
  assert.strictEqual(store3["tg_quarantine180_tg_session02"], "[[[bad");
  assert.strictEqual(b3.T.stats().games, 0, "stats fall back to empty");
  assert.strictEqual(b3.T.readSession(), null, "session falls back to null");
  // a later, different corruption never overwrites the first copy
  store3.tg_stats02 = "{second corrupt";
  b3.T.stats();
  assert.strictEqual(store3["tg_quarantine180_tg_stats02"], "{corrupt stats!!");

  console.log("PASS coldstart180: boot " + bootMs + "ms with 30k index unloaded, " +
    "placeholder->exact counts, lazy aux, clean flush, quarantine");
  process.exit(0);
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
