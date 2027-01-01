// 1.10.29 regression: Boot crash-export background
// (safe-page twin off the main thread, chunked write
// under deadline, keep-3 cleanup loops to convergence
// with a failed-delete stop, legacy fixed name counts
// oldest in both twins; source + smali patch checked
// statically, locals scan runs in the patch at pack
// time), materialize priority window in raceFill
// (live arrivals past need-reserve held unstreamed
// until a due index row lands, materialize settles,
// or the window expires; promotion rechecks
// cap/distinct and streams, no shortfall).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.29<'), "footer version static 1.10.29");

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
    globalThis.__T129 = { VERSION, matReserve137,
      matWindow137, matHold137, raceFill241,
      pushQ129: q => { Q.push(q); qMutated(); },
      setMat129: f => { materializeFromIndex = f; },
      setDraw129: f => { drawLiveQuestions = f; } };`, sandbox);
  return { T: sandbox.__T129, sandbox, store, events, els };
}

const wait = ms => new Promise(r => setTimeout(r, ms));
const mkQ = (id, code, i) => ({ id, country: code,
  country_cn: code, country_code: code,
  lat: 30 + (i || 0), lon: 139.69, author: "a129" + id,
  heading: 0, year: 2020, date: "2020-01-01", w: 0, h: 0,
  quality: 0.9, quality_score: 90, seq: "seq" + id,
  remote: "https://example.invalid/" + id + ".jpg",
  remoteLow: "", imgId: id });


(async () => {
assert.strictEqual(boot({ tg_rewash160: "1" }, "").T.VERSION,
  "1.10.29");

// --- priority window caliber ---
{
  const T = boot({ tg_rewash160: "1" }, "").T;
  assert.strictEqual(T.matReserve137(1), 0);
  assert.strictEqual(T.matReserve137(2), 0);
  assert.strictEqual(T.matReserve137(5), 1);
  assert.strictEqual(T.matReserve137(10), 2);
  assert.strictEqual(T.matReserve137(30), 3);
  assert.strictEqual(T.matWindow137(false), 1200);
  assert.strictEqual(T.matWindow137(true), 4000);
  // live past need-reserve held only while mat pending
  // and inside the window; mat arrivals never held
  assert.strictEqual(T.matHold137(false, 4, 5, 1, true, 0, false), true);
  assert.strictEqual(T.matHold137(false, 3, 5, 1, true, 0, false), false);
  assert.strictEqual(T.matHold137(true, 4, 5, 1, true, 0, false), false);
  assert.strictEqual(T.matHold137(false, 4, 5, 1, false, 0, false), false);
  assert.strictEqual(T.matHold137(false, 4, 5, 1, true, 1200, false), false);
  assert.strictEqual(T.matHold137(false, 4, 5, 1, true, 3999, true), true);
}

// --- race: due row takes the held slot ---
{
  const b = boot({ tg_rewash160: "1" }, "tok129");
  const codes = ["JP", "KR", "TW", "HK", "SG"];
  const live = codes.map((c, i) => mkQ("live" + i, c, i));
  const mat = mkQ("matdue", "TH", 9);
  for (const q of [...live, mat]) b.T.pushQ129(q);
  const streamed = [];
  b.T.setDraw129(async (need, opts) => {
    for (const q of live) opts.onQuestion(q);
    return { ids: live.map(q => q.id), auth: false, rate: false };
  });
  b.T.setMat129(async (need, opts) => {
    await wait(80);
    opts.onQuestion(mat);
    return [mat.id];
  });
  const r = await b.T.raceFill241(5, {
    onQuestion: (q, spare, reserve) => {
      if (!reserve) streamed.push(q.id); } }, new Set());
  assert(r.ids.includes("matdue"),
    "due index row takes held slot: " + r.ids);
  assert(!r.ids.includes("live4"),
    "held live spare squeezed out by due row: " + r.ids);
  assert.strictEqual(r.ids.length, 5);
  assert(!streamed.includes("live4"),
    "held live arrival never streamed: " + streamed);
  assert(streamed.includes("matdue"),
    "due row streamed: " + streamed);
}

// --- race: materialize settles empty, held promotes ---
{
  const b = boot({ tg_rewash160: "1" }, "tok129");
  const codes = ["JP", "KR", "TW", "HK", "SG"];
  const live = codes.map((c, i) => mkQ("live" + i, c, i));
  for (const q of live) b.T.pushQ129(q);
  const streamed = [];
  b.T.setDraw129(async (need, opts) => {
    for (const q of live) opts.onQuestion(q);
    return { ids: live.map(q => q.id), auth: false, rate: false };
  });
  b.T.setMat129(async () => { await wait(50); return []; });
  const r = await b.T.raceFill241(5, {
    onQuestion: (q, spare, reserve) => {
      if (!reserve) streamed.push(q.id); } }, new Set());
  assert.strictEqual(JSON.stringify(r.ids),
    JSON.stringify(live.map(q => q.id)),
    "no shortfall when materialize is empty: " + r.ids);
  assert(streamed.includes("live4"),
    "held spare promoted and streamed on settle");
}

// --- race: window expiry promotes, no long hold ---
{
  const b = boot({ tg_rewash160: "1" }, "tok129");
  const codes = ["JP", "KR", "TW", "HK", "SG"];
  const live = codes.map((c, i) => mkQ("live" + i, c, i));
  for (const q of live) b.T.pushQ129(q);
  b.T.setDraw129(async (need, opts) => {
    for (const q of live) opts.onQuestion(q);
    return { ids: live.map(q => q.id), auth: false, rate: false };
  });
  b.T.setMat129(async () => { await wait(3000); return []; });
  const t0 = Date.now();
  const r = await b.T.raceFill241(5, {}, new Set());
  const elapsed = Date.now() - t0;
  assert.strictEqual(r.ids.length, 5,
    "window expiry fills from held spares: " + r.ids);
  assert(elapsed >= 1100 && elapsed < 2000,
    "held only for the bounded window: " + elapsed);
}

// --- Boot background export + keep-3: static ---
{
  const kt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/"
    + "MainActivity.kt", "utf8");
  const bootKt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/"
    + "Boot.kt", "utf8");
  const exportLog = bootKt.slice(
    bootKt.indexOf("fun exportLog"),
    bootKt.indexOf("fun exportLog137"));
  assert(exportLog.includes("Thread { exportLog137(text) }"),
    "Boot export spawns a background thread");
  assert(!exportLog.includes("f.writeText"),
    "Boot export entry writes nothing on the main thread");
  const bg = bootKt.slice(bootKt.indexOf("fun exportLog137"));
  for (const key of ["deadline137", "bytes137",
      "64 * 1024", "while (true)",
      "if (!oldest136.delete()) break",
      "tuxunguess-crash-log.txt", "oldestKey137"])
    assert(bg.includes(key), "Boot bg export carries " + key);
  for (const key of ["oldestKey137",
      "if (!oldest136.delete()) break",
      "tuxunguess-crash-log.txt"])
    assert(kt.includes(key), "Main twin carries " + key);
  const patch = fs.readFileSync(__dirname
    + "/patch_native_1129.py", "utf8");
  for (const key of ["exportLog137", "BootActivity$10",
      "crash137_again", "crash137_write",
      "cond_clear137", "scan_package", "PATCH1129_OK"])
    assert(patch.includes(key), "smali patch carries " + key);
  assert(html.includes("matHold137(fromMat137"),
    "raceFill filled caliber holds for materialize");
  assert(html.includes("promoteReserve137"),
    "held spares promote");
}

console.log("test_1129 OK");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
