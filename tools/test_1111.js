// 1.10.11 regression: future daily session parks
// until its date (no resume card/bar, resume refuses,
// save stashed aside on overwrite, promotes when due,
// reserved/referenced keep its questions, frozen
// prune union window); official-pool future year/date
// rows park at both draw gates.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.11<'), "footer version static 1.10.11");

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
    globalThis.__T114 = { VERSION, todayStr, readSession,
      parkedSession121, futureDaily121, parkFutureSession121,
      resumeSession, renderHome, emitMeta, dailyQueue,
      frozen145, standbyReservedIds, referencedQuestionIds,
      qFuture121, qGeneratable, genGate155, qGen155,
      poolScan156, count164,
      getQ: () => Q, pushQ: q => { Q.push(q); qMutated(); },
      setGame121: (m, d, g) => { mode = m; sessionDate = d;
        gameInstanceId = g; } };`, sandbox);
  return { T: sandbox.__T114, sandbox, store, events, els };
}

const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };
const today = dsOf(new Date());
const tomorrow = shift(today, 1), far = shift(today, 30);
const YEAR = new Date().getFullYear();
const dailySess = (date, ids, extra) => JSON.stringify(Object.assign(
  { mode: "daily", queueIds: ids, queue: ids.map(() => -1),
    idx: 1, total: 100, results: [], sessionDate: date,
    gid: "g121" }, extra || {}));

// --- future daily: parked, no card/bar, resume refuses ---
{
  const ids = ["a121", "b121", "c121", "d121", "e121"];
  const store = { tg_rewash160: "1",
    tg_session02: dailySess(tomorrow, ids) };
  const b = boot(store, "");
  assert.strictEqual(b.T.VERSION, "1.10.11");
  const s = b.T.readSession();
  assert(s && s.sessionDate === tomorrow, "future save kept");
  assert.strictEqual(b.T.futureDaily121(s), true);
  assert.strictEqual(b.T.futureDaily121(
    { mode: "daily", sessionDate: today }), false);
  assert.strictEqual(b.T.futureDaily121(
    { mode: "classic", sessionDate: tomorrow }), false);
  b.events.length = 0;
  b.T.emitMeta(true);
  const meta = b.events.map(e => JSON.parse(e))
    .find(e => e.type === "meta");
  assert(meta, "meta emitted");
  assert.strictEqual(meta.session, null,
    "no resume card for parked future daily");
  assert(store.tg_session02, "emitMeta kept the save");
  b.T.renderHome();
  assert.strictEqual(b.els.resumeBar.style.display, "none",
    "no web resume bar for parked future daily");
  b.T.resumeSession(s);
  assert(store.tg_session02, "resume refusal kept the save");
  assert.strictEqual(JSON.parse(store.tg_session02).sessionDate,
    tomorrow);
}

// --- overwrite stashes aside; due promotion; reserved ---
{
  const ids = ["p121a", "p121b", "p121c", "p121d", "p121e"];
  const store = { tg_rewash160: "1",
    tg_session02: dailySess(tomorrow, ids) };
  const b = boot(store, "");
  b.T.setGame121("classic", null, "other121");
  b.T.parkFutureSession121();
  assert(store.tg_session_future121, "stashed aside");
  assert.strictEqual(
    JSON.parse(store.tg_session_future121).sessionDate, tomorrow);
  // reserved + referenced keep parked questions
  delete store.tg_session02;
  assert(b.T.standbyReservedIds().has("p121a"),
    "standby reserved includes parked queue");
  assert(b.T.referencedQuestionIds().has("p121b"),
    "referenced includes parked queue");
  // not due yet: readSession does not promote
  assert.strictEqual(b.T.readSession(), null,
    "future parked not promoted early");
  assert(store.tg_session_future121, "still parked");
  // date arrives (simulate by rewriting parked date to today)
  const parked = JSON.parse(store.tg_session_future121);
  parked.sessionDate = today;
  store.tg_session_future121 = JSON.stringify(parked);
  const s = b.T.readSession();
  assert(s && s.sessionDate === today, "due parked promotes");
  assert(store.tg_session02, "promoted into main slot");
  assert(!store.tg_session_future121, "side slot emptied");
  // earliest due wins: later future does not replace earlier
  const store2 = { tg_rewash160: "1",
    tg_session02: dailySess(far, ids),
    tg_session_future121: dailySess(tomorrow, ids) };
  const b2 = boot(store2, "");
  b2.T.setGame121("classic", null, "other121");
  b2.T.parkFutureSession121();
  assert.strictEqual(
    JSON.parse(store2.tg_session_future121).sessionDate, tomorrow,
    "earliest parked daily wins");
  // current game itself is not stashed
  const store3 = { tg_rewash160: "1",
    tg_session02: dailySess(tomorrow, ids) };
  const b3 = boot(store3, "");
  b3.T.setGame121("daily", tomorrow, "g121");
  b3.T.parkFutureSession121();
  assert(!store3.tg_session_future121,
    "in-progress future daily stays main");
}

// --- frozen prune union window ---
{
  const frozen = {};
  frozen[today + "|mirror"] = ["t121"];
  frozen[far + "|mirror"] = ["f121"];
  frozen[shift(today, -30) + "|mirror"] = ["old121"];
  const store = { tg_rewash160: "1",
    tg_session_future121: dailySess(far,
      ["f121", "f122", "f123", "f124", "f125"]),
    tg_daily_frozen: JSON.stringify(frozen) };
  const b = boot(store, "");
  b.T.dailyQueue(far, 5);
  let fz = b.T.frozen145();
  assert(fz[today + "|mirror"], "future refill keeps today frozen");
  assert(fz[far + "|mirror"], "future frozen kept");
  assert(!fz[shift(today, -30) + "|mirror"],
    "far past frozen pruned");
  b.T.dailyQueue(today, 5);
  fz = b.T.frozen145();
  assert(fz[far + "|mirror"],
    "asking today keeps parked future frozen");
}

// --- official-pool future rows park at both gates ---
{
  const b = boot({ tg_rewash160: "1" }, "tok121");
  const base = b.T.getQ().find(q => q && q.country_code);
  assert(base, "bundled question exists");
  const mk = extra => Object.assign({}, base,
    { id: "mly121" + Math.random().toString(36).slice(2),
      country_code: "JP", country: "Japan", country_cn: "日本",
      quality: 0.9, quality_score: 90,
      review_status: "verified", year: YEAR, date: today }, extra);
  const due = mk({}), futYear = mk({ year: YEAR + 1 }),
    futDate = mk({ date: tomorrow }), old = mk({ year: YEAR - 3,
      date: shift(today, -30) });
  assert.strictEqual(b.T.qFuture121(due), false);
  assert.strictEqual(b.T.qFuture121(futYear), true);
  assert.strictEqual(b.T.qFuture121(futDate), true);
  assert.strictEqual(b.T.qFuture121(old), false);
  assert.strictEqual(b.T.qFuture121({ year: 0, date: "" }), false);
  assert.strictEqual(b.T.qFuture121({ date: "9999-99-99" }), false,
    "invalid future date shape not parked by string alone");
  const gate = b.T.genGate155();
  assert.strictEqual(gate.today121, today, "gate date snapshot");
  for (const [q, want] of [[due, true], [futYear, false],
      [futDate, false], [old, true]]) {
    assert.strictEqual(b.T.qGen155(q, gate), want,
      "scan gate future caliber");
    assert.strictEqual(b.T.qGeneratable(q), want,
      "single gate matches scan gate");
  }
  // pool scan / count exclude future rows
  const before = b.T.poolScan156().gen;
  b.T.pushQ(futYear); b.T.pushQ(futDate); b.T.pushQ(due);
  const scan = b.T.poolScan156();
  assert.strictEqual(scan.gen, before + 1,
    "pool scan counts only due row");
  assert(!scan.genIds.has(futYear.id) && scan.genIds.has(due.id));
  assert(!scan.totalIds.has(futYear.id),
    "bank total excludes future row");
  const c = b.T.count164("all121", null, false);
  assert.strictEqual(c.today121, today, "count cache date key");
}

console.log("test_1111 ok");
process.exit(0);
