// 1.10.7 regression: encounters/encounterStreets parse
// retain 2x + drop counting (merge duplicates do not
// waste slots, overwrite caps reported, preview final
// cap); collectionPlays future dates park in a fut lane
// (cap eviction, merge ownership, repeat gate, heal,
// display, fold when due); growth future run anchor
// parks apart (sanitize, merge, book, display, promote).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.7<'), "footer version static 1.10.7");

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
      encounterLedger, encounteredStreets,
      sanitizeCollectionPlays199, mergeCollectionPlays199,
      healCollectionPlays199, collectionRepeat193,
      collectionsMeta, sanitizeGrowth111, mergeGrowth111,
      bookDailyRun112, growthStats,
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

// --- encounters: retain 2x beats local duplicates ---
{
  const enc = (n, off, at) => { const o = {};
    for (let i = 0; i < n; i++) o["q" + ((off || 0) + i)] = [1, (at || 1000) + i];
    return o; };
  // local 1000 (q0..999 newest), file = 1000 dup + 2000 new older
  const local = enc(1000, 0, 500000);
  const file = Object.assign(enc(2000, 1000, 1000), enc(1000, 0, 500000));
  const b = boot({ tg_rewash160: "1",
    tg_encounters: JSON.stringify({ v: 1, counts: local }) }, "");
  assert.strictEqual(b.T.VERSION, "1.10.7");
  const imp = b.T.parseImport(exportFile({ encounters: file }));
  assert.strictEqual(Object.keys(imp.encounters).length, 3000,
    "parse retains past 2000 cap");
  assert.strictEqual(imp.parseDropped115, 0);
  const dropped = droppedOf(b);
  b.T.setPending115(imp); b.T.applyImport("merge", false);
  const counts = b.T.encounterLedger().counts;
  assert.strictEqual(Object.keys(counts).length, 2000);
  assert(counts.q2999, "new images behind duplicates landed");
  assert.strictEqual(dropped(), 1000, "merge excess counted");
  // parse-stage excess counted (5000 valid, retain 4000)
  const imp2 = b.T.parseImport(exportFile({ encounters: enc(5000, 0, 1000) }));
  assert.strictEqual(Object.keys(imp2.encounters).length, 4000);
  assert.strictEqual(imp2.parseDropped115, 1000, "parse drops counted");
  assert(imp2.encounters.q4999, "newest retained");
  // overwrite caps retained excess and reports
  const b2 = boot({ tg_rewash160: "1" }, "");
  const dropped2 = droppedOf(b2);
  b2.T.setPending115(b2.T.parseImport(exportFile(
    { encounters: enc(3000, 0, 1000) })));
  b2.T.applyImport("overwrite", false);
  assert.strictEqual(Object.keys(
    JSON.parse(b2.store.tg_encounters).counts).length, 2000,
    "stored form = read caliber");
  assert.strictEqual(dropped2(), 1000, "overwrite excess reported");
}
// --- encounterStreets: retain 2x, merge/overwrite counts ---
{
  const street = (i, at) => ({ id: "s" + i, seq: "", lat: 1, lon: 2, at });
  const local = []; for (let i = 0; i < 2000; i++) local.push(street(i, 500000 + i));
  const file = [];
  for (let i = 2000; i < 6000; i++) file.push(street(i, 1000 + i)); // new older
  for (let i = 0; i < 2000; i++) file.push(street(i, 500000 + i));  // dup
  const b = boot({ tg_rewash160: "1",
    tg_encounter_streets: JSON.stringify(local) }, "");
  const imp = b.T.parseImport(exportFile({ encounterStreets: file }));
  assert.strictEqual(imp.encounterStreets.length, 6000,
    "parse retains past 4000 cap");
  assert.strictEqual(imp.parseDropped115, 0);
  const dropped = droppedOf(b);
  b.T.setPending115(imp); b.T.applyImport("merge", false);
  const streets = b.T.encounteredStreets();
  assert.strictEqual(streets.length, 4000);
  assert(streets.some(x => x.id === "s5999"),
    "new streets behind duplicates landed");
  assert.strictEqual(dropped(), 2000, "merge excess counted");
  const many = []; for (let i = 0; i < 9000; i++) many.push(street(i, i));
  const imp2 = b.T.parseImport(exportFile({ encounterStreets: many }));
  assert.strictEqual(imp2.encounterStreets.length, 8000, "retain 8000");
  assert.strictEqual(imp2.parseDropped115, 1000, "parse drops counted");
  const b2 = boot({ tg_rewash160: "1" }, "");
  const dropped2 = droppedOf(b2);
  b2.T.setPending115(b2.T.parseImport(exportFile(
    { encounterStreets: many.slice(0, 6000) })));
  b2.T.applyImport("overwrite", false);
  assert.strictEqual(JSON.parse(b2.store.tg_encounter_streets).length,
    4000, "stored form = read caliber");
  assert.strictEqual(dropped2(), 2000, "overwrite excess reported");
}
// --- collectionPlays future dates ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const fut = shift(today, 30), past = shift(today, -10);
  // future-only entry parks in fut lane, due plays 0
  const led = b.T.sanitizeCollectionPlays199({ listA: {
    plays: 3, firstTotal: 1000, bestTotal: 3000, lastTotal: 2000,
    firstDate: fut, lastDate: shift(today, 32) } });
  assert.strictEqual(led.listA.plays, 0, "future plays not due");
  assert.strictEqual(led.listA.fut.plays, 3, "fut lane retained");
  assert.strictEqual(led.listA.fut.firstTotal, 1000);
  // re-sanitize keeps fut-only entry (own stored form)
  const led2 = b.T.sanitizeCollectionPlays199(led);
  assert.strictEqual(led2.listA.fut.plays, 3, "fut survives re-sanitize");
  // mixed legacy: last play moves to fut, due keeps rest
  const mixed = b.T.sanitizeCollectionPlays199({ listA: {
    plays: 4, firstTotal: 1000, bestTotal: 3000, lastTotal: 2500,
    firstDate: past, lastDate: fut } });
  assert.strictEqual(mixed.listA.plays, 3);
  assert.strictEqual(mixed.listA.lastTotal, 1000,
    "future last total hidden, falls back to first");
  assert.strictEqual(mixed.listA.fut.plays, 1);
  assert.strictEqual(mixed.listA.fut.lastTotal, 2500);
  // fut lane due whole folds in
  const due = b.T.sanitizeCollectionPlays199({ listA: {
    plays: 2, firstTotal: 1000, bestTotal: 2000, lastTotal: 2000,
    firstDate: past, lastDate: shift(today, -5),
    fut: { plays: 1, firstTotal: 2500, bestTotal: 2500,
      lastTotal: 2500, firstDate: shift(today, -1),
      lastDate: shift(today, -1) } } });
  assert.strictEqual(due.listA.plays, 3, "due fut folds");
  assert.strictEqual(due.listA.lastTotal, 2500);
  assert(!due.listA.fut, "fut lane cleared after fold");
  // cap: 500 future-only never evict real lists
  const many = {};
  for (let i = 0; i < 500; i++) many["fut" + i] = { plays: 9,
    firstTotal: 1, bestTotal: 1, lastTotal: 1,
    firstDate: fut, lastDate: fut };
  for (let i = 0; i < 500; i++) many["real" + i] = { plays: 1,
    firstTotal: 1, bestTotal: 1, lastTotal: 1,
    firstDate: shift(today, -i), lastDate: shift(today, -i) };
  const capped = b.T.sanitizeCollectionPlays199(many);
  assert.strictEqual(Object.keys(capped).length, 500);
  assert(capped.real499 && capped.real0, "all real lists kept");
  assert(!capped.fut0, "future-only fill only leftover (none)");
  // merge: future src never owns due first/last or inflates plays
  const merged = b.T.mergeCollectionPlays199(
    b.T.sanitizeCollectionPlays199({ listA: { plays: 2,
      firstTotal: 1000, bestTotal: 2000, lastTotal: 2000,
      firstDate: past, lastDate: shift(today, -5) } }),
    b.T.sanitizeCollectionPlays199({ listA: { plays: 9,
      firstTotal: 4000, bestTotal: 4500, lastTotal: 4500,
      firstDate: fut, lastDate: fut } }));
  assert.strictEqual(merged.listA.plays, 2, "due plays not inflated");
  assert.strictEqual(merged.listA.lastTotal, 2000);
  assert.strictEqual(merged.listA.fut.plays, 9, "fut lane merged apart");
  // repeat gate: future-only history row set proves no repeat;
  // ledger fut-only does not make today's row a repeat
  const hist = [{ mode: "collection", collectionId: "listA",
    date: today, total: 1000 }];
  assert.strictEqual(b.T.collectionRepeat193(hist, today, led).size, 0,
    "future-only ledger: today is first play");
  const ledDueFirst = b.T.sanitizeCollectionPlays199({ listA: {
    plays: 0, firstTotal: 0, bestTotal: 0, lastTotal: 0,
    firstDate: "", lastDate: "",
    fut: { plays: 2, firstTotal: 1000, bestTotal: 2000,
      lastTotal: 2000, firstDate: shift(today, -1),
      lastDate: fut } } });
  assert.strictEqual(
    b.T.collectionRepeat193(hist, today, ledDueFirst).size, 1,
    "fut first already due proves repeat");
  // heal from history fills due lane beside fut lane
  const healed = b.T.healCollectionPlays199(
    b.T.sanitizeCollectionPlays199({ listA: { plays: 3,
      firstTotal: 1000, bestTotal: 3000, lastTotal: 2000,
      firstDate: fut, lastDate: fut } }),
    [{ mode: "collection", collectionId: "listA",
       date: past, total: 1500 }], today);
  assert.strictEqual(healed.listA.plays, 1, "heal books due play");
  assert.strictEqual(healed.listA.firstTotal, 1500);
  assert.strictEqual(healed.listA.fut.plays, 3, "fut lane kept");
  // display: future-only list reads never-played
  const store = { tg_rewash160: "1",
    tg_collections: JSON.stringify([{ id: "listA", name: "甲",
      qids: ["q1"] }]),
    tg_stats02: JSON.stringify({ games: 0, streakBest: 0,
      daily: {}, history: [], collectionPlays: { listA: {
        plays: 3, firstTotal: 1000, bestTotal: 3000,
        lastTotal: 2000, firstDate: fut, lastDate: fut } } }) };
  const b2 = boot(store, "");
  const meta = b2.T.collectionsMeta()[0];
  assert.strictEqual(meta.plays, 0, "future plays not displayed");
  assert.strictEqual(meta.firstTotal, -1);
  assert.strictEqual(meta.bestTotal, -1);
  assert.strictEqual(meta.lastTotal, -1);
}
// --- growth run anchor future ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const fut = shift(today, 30);
  // future anchor parks apart, counts for nothing yet
  const led = b.T.sanitizeGrowth111({
    dailyRunEnd: fut, dailyRunLen: 99, dailyBestRun: 5 });
  assert.strictEqual(led.dailyRunEnd, "", "future anchor not main");
  assert.strictEqual(led.dailyRunEndFut, fut, "parked apart");
  assert.strictEqual(led.dailyRunLenFut, 99);
  assert.strictEqual(led.dailyBestRun, 5,
    "future length does not raise best yet");
  // real anchor beside future anchor both kept
  const both = b.T.sanitizeGrowth111({
    dailyRunEnd: today, dailyRunLen: 7,
    dailyRunEndFut: fut, dailyRunLenFut: 99 });
  assert.strictEqual(both.dailyRunEnd, today);
  assert.strictEqual(both.dailyRunLen, 7);
  assert.strictEqual(both.dailyRunEndFut, fut);
  // fut anchor due promotes whole; superseded raises best
  const promoted = b.T.sanitizeGrowth111({
    dailyRunEnd: shift(today, -10), dailyRunLen: 40,
    dailyRunEndFut: shift(today, -1), dailyRunLenFut: 12,
    dailyBestRun: 5 });
  assert.strictEqual(promoted.dailyRunEnd, shift(today, -1));
  assert.strictEqual(promoted.dailyRunLen, 12);
  assert.strictEqual(promoted.dailyBestRun, 40,
    "superseded anchor raises best");
  assert.strictEqual(promoted.dailyRunEndFut, "");
  // merge: future src anchor never replaces real dst anchor
  const merged = b.T.mergeGrowth111(
    { dailyRunEnd: today, dailyRunLen: 7 },
    { dailyRunEnd: fut, dailyRunLen: 99 });
  assert.strictEqual(merged.dailyRunEnd, today, "real anchor kept");
  assert.strictEqual(merged.dailyRunLen, 7);
  assert.strictEqual(merged.dailyRunEndFut, fut, "future parked");
  // booking today proceeds under a future anchor
  const s = { daily: { [today]: { total: 100 } }, history: [],
    makeupUsed: [],
    growthLedger: { dailyRunEnd: fut, dailyRunLen: 99,
      dailyDates: [today] } };
  b.T.bookDailyRun112(s, today);
  assert.strictEqual(s.growthLedger.dailyRunEnd, today,
    "today anchors despite future anchor");
  assert.strictEqual(s.growthLedger.dailyRunEndFut, fut);
  assert(s.growthLedger.dailyBestRun >= 1);
  // display: future anchor length is not current/best streak
  const store = { tg_rewash160: "1", tg_stats02: JSON.stringify({
    games: 0, streakBest: 0, daily: {}, history: [],
    growthLedger: { dailyRunEnd: fut, dailyRunLen: 99,
      dailyBestRun: 3 } }) };
  const b2 = boot(store, "");
  const g = b2.T.growthStats();
  assert.strictEqual(g.dailyStreak, 0, "future run not current");
  assert.strictEqual(g.dailyStreakBest, 3, "future run not best");
}
console.log("test_1107 ok");
process.exit(0);
