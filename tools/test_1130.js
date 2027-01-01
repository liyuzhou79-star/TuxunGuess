// 1.10.30 regression: materialize landing pools instead
// of dropping (window-expired / need-filled / closed due
// rows pool like parked-future rows and promoteDuePool123
// returns them next refill; token/dedupe caliber kept),
// clear-cache export caliber (crash logs only, backups
// awaiting share stay; both twins), version labels
// re-synced (CrashLog/diag/UA/About/verPill).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.30<'), "footer version static 1.10.30");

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
    globalThis.__T122 = { VERSION, todayStr,
      matPoolDue138, promoteDuePool123, standbyIds,
      getQ: () => Q, pushQ: q => { Q.push(q); qMutated(); } };`, sandbox);
  return { T: sandbox.__T122, sandbox, store, events, els };
}

const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };

const today = dsOf(new Date());
const tomorrow = shift(today, 1);
const YEAR = new Date().getFullYear();
const eq = (a,b,msg) => assert.strictEqual(JSON.stringify(a),JSON.stringify(b),msg);
const mkQ = (id, date, i) => ({ id, country: "Japan",
  country_cn: "日本", country_code: "JP",
  lat: 30 + i * 0.05, lon: 139.69, author: "a123",
  year: YEAR, date, quality_score: 90, seq: "seq" + id,
  remote: "https://x/" + id + ".jpg" });


assert.strictEqual(boot({ tg_rewash160: "1" }, "").T.VERSION,
  "1.10.30");
assert(html.includes('id="verPill">1.10.30<'),
  "verPill static version synced");
assert(!html.includes('id="verPill">1.9.0<'),
  "verPill no longer stuck at 1.9.0");

// --- landing pool caliber: pool, dedupe, token gate ---
{
  const b = boot({ tg_rewash160: "1" }, "tok138");
  const due = mkQ("mlydue138", shift(today, -30), 1);
  assert.strictEqual(b.T.matPoolDue138(due, "tok138"), true,
    "validated due landing pools");
  assert(b.T.getQ().some(q => q.id === "mlydue138"),
    "pooled row is in Q");
  assert.strictEqual(b.T.matPoolDue138(due, "tok138"), false,
    "duplicate landing does not pool twice");
  assert.strictEqual(
    b.T.getQ().filter(q => q.id === "mlydue138").length, 1);
  const other = mkQ("mlyother138", shift(today, -20), 2);
  assert.strictEqual(b.T.matPoolDue138(other, "stale-token"),
    false, "token changed: landing never resurrects pool");
  assert(!b.T.getQ().some(q => q.id === "mlyother138"));
  assert.strictEqual(b.T.matPoolDue138(null, "tok138"), false);
  // the pooled due row returns via promoteDuePool123
  assert.strictEqual(b.T.promoteDuePool123(1), 1,
    "promoteDuePool123 picks the pooled due row up");
  eq(b.T.standbyIds(), ["mlydue138"],
    "pooled due row lands in standby next refill");
}

// --- landing sites wired to the pool (source caliber) ---
assert(html.includes("matPoolDue138(nq,token)"),
  "materialize landings pool via matPoolDue138");
assert(!html.includes("if(_matClosed241)return;"),
  "closed landing no longer drops the row whole");
assert(!html.includes("if(!im||outLen390>=need)return;"),
  "full landing still validates (meta already paid)");
assert(html.includes("_matClosed241&&_indexCache"),
  "closed dead landing deletes the index row now");
assert(!html.includes("outLen390>=need)return; /* 0.10.139") &&
  html.includes("if(_matClosed241||outLen390>=need){"),
  "full/closed verdict pools after same-street/gate checks");

// --- clear-cache + version labels: static ---
{
  const bootKt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/Boot.kt",
    "utf8");
  const kt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/"
    + "MainActivity.kt", "utf8");
  for (const [name, src] of [["Boot", bootKt], ["Main", kt]]) {
    assert(src.includes('startsWith("tuxunguess-crash-")')
      || src.includes('startsWith(\n                                    "tuxunguess-crash-")'),
      name + " clear-cache filters crash logs");
    assert(src.includes("清缓存（不清成绩、令牌、备份）"),
      name + " clear wording names backups");
    assert(!src.includes("清缓存（不清成绩和令牌）"),
      name + " old clear wording gone");
  }
  assert(bootKt.includes('VERSION_LABEL = "1.10.30"'),
    "CrashLog version synced");
  assert(!bootKt.includes('"0.10.106"'),
    "CrashLog no longer stuck at 0.10.106");
  assert(kt.includes('appendLine("版本: 1.10.30 (499)")'),
    "diagnostic version synced");
  assert(!kt.includes("0.10.244 (258)\")"),
    "diagnostic no longer stuck at 0.10.244");
  assert(kt.includes('Text("版本 1.10.30"'),
    "About version synced in source");
  assert(kt.includes('"街景猜地点 · 1.10.30"'),
    "subtitle version synced in source");
  assert(!kt.includes('"版本 1.4.0"')
    && !kt.includes("TuxunGuess/1.4.0")
    && !kt.includes('TuxunGuess/0.10"'),
    "no stale hardcoded version left in MainActivity");
  const patch = fs.readFileSync(__dirname
    + "/patch_native_1130.py", "utf8");
  for (const key of ["clear138", "tuxunguess-crash-",
      "version.txt", "VERSION_LABEL", "scan_package",
      "PATCH1130_OK"])
    assert(patch.includes(key), "smali patch carries " + key);
}

console.log("test_1130 OK");
process.exit(0);
