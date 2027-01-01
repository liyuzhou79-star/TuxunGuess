// 1.10.31 regression: materialize landing rejects by
// class (permanent deletes the index row, contextual
// pools for promoteDuePool123 recheck), promote author
// soft gate, clear-cache keeps newest 3 crash logs
// (both twins), version labels re-synced.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.31<'), "footer version static 1.10.31");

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
      matPoolDue138, matLandClass139, promoteDuePool123,
      standbyIds, saveStandbyIds,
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
  "1.10.31");
assert(html.includes('id="verPill">1.10.31<'),
  "verPill static version synced");

// --- landing reject classes ---
{
  const T = boot({ tg_rewash160: "1" }, "tok139").T;
  assert.strictEqual(T.matLandClass139("sanitize", 90), "dead",
    "sanitize-null is permanent");
  assert.strictEqual(T.matLandClass139("generatable", 59), "dead",
    "known quality under 60 is permanent");
  assert.strictEqual(T.matLandClass139("generatable", 60), "pool",
    "generatable reject at quality 60 is contextual");
  assert.strictEqual(T.matLandClass139("generatable", null), "pool",
    "unknown quality never deletes the row");
  for (const r of ["band", "same", "gate"])
    assert.strictEqual(T.matLandClass139(r, 90), "pool",
      r + " reject pools for promote recheck");
}

// --- landing sites wired by class (source caliber) ---
assert(html.includes('matLandClass139("generatable",'),
  "generatable landing classified");
assert(html.includes("if(!nq){matDead139(eId390);return;}"),
  "sanitize-null landing deletes the index row");
assert(html.includes("if(same184){matPoolDue138(nq,token);return;}"),
  "same-street landing pools");
assert(html.includes("_gateTier170,true)){matPoolDue138(nq,token);return;}"),
  "author-gate landing pools");
assert(!html.includes("if(same184)return;"),
  "same-street no longer drops whole");
assert(!html.includes("variant band by interface truth, row kept"),
  "band no longer drops whole");
assert(html.includes("matDead139(eId390); /* 1.10.31 shared"),
  "dead-shape gate shares the permanent delete");

// --- promote author soft gate ---
{
  const b = boot({ tg_rewash160: "1" }, "tok139");
  const valid = mkQ("mlyvalid139", shift(today, -30), 1);
  valid.author = "authA139";
  const sameAuth = mkQ("mlysame139", shift(today, -29), 2);
  sameAuth.author = "authA139"; sameAuth.country_code = "KR";
  sameAuth.country = "Korea"; sameAuth.country_cn = "韩国";
  const diffAuth = mkQ("mlydiff139", shift(today, -28), 3);
  diffAuth.author = "authB139"; diffAuth.country_code = "TW";
  diffAuth.country = "Taiwan"; diffAuth.country_cn = "台湾";
  b.T.pushQ(valid); b.T.pushQ(sameAuth); b.T.pushQ(diffAuth);
  b.T.saveStandbyIds(["mlyvalid139"]);
  assert.strictEqual(b.T.promoteDuePool123(1), 1,
    "promote fills one slot");
  eq(b.T.standbyIds(), ["mlyvalid139", "mlydiff139"],
    "same-author candidate waits behind a different author");
}
{
  // soft gate: nothing else can fill, same author promotes
  const b = boot({ tg_rewash160: "1" }, "tok139");
  const valid = mkQ("mlyvalid139", shift(today, -30), 1);
  valid.author = "authA139";
  const sameAuth = mkQ("mlysame139", shift(today, -29), 2);
  sameAuth.author = "authA139"; sameAuth.country_code = "KR";
  sameAuth.country = "Korea"; sameAuth.country_cn = "韩国";
  b.T.pushQ(valid); b.T.pushQ(sameAuth);
  b.T.saveStandbyIds(["mlyvalid139"]);
  assert.strictEqual(b.T.promoteDuePool123(1), 1,
    "promote still fills from same author alone");
  eq(b.T.standbyIds(), ["mlyvalid139", "mlysame139"],
    "author gate is soft, no shortfall");
}

// --- clear-cache keep-3 + version labels: static ---
{
  const bootKt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/Boot.kt",
    "utf8");
  const kt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/"
    + "MainActivity.kt", "utf8");
  for (const [name, src] of [["Boot", bootKt], ["Main", kt]]) {
    assert(src.includes("count139 <= 3"),
      name + " clear-cache keeps newest 3 crash logs");
    assert(src.includes('"tuxunguess-crash-log.txt"'),
      name + " legacy fixed name counts as oldest");
    assert(src.includes("清缓存（不清成绩、令牌、备份、最新日志）"),
      name + " clear wording names kept logs");
    assert(!src.includes("清缓存（不清成绩、令牌、备份）\""),
      name + " old clear wording gone");
  }
  assert(bootKt.includes('VERSION_LABEL = "1.10.31"'),
    "CrashLog version synced");
  assert(kt.includes('appendLine("版本: 1.10.31 (500)")'),
    "diagnostic version synced");
  assert(kt.includes('Text("版本 1.10.31"'),
    "About version synced in source");
  assert(!kt.includes('版本: 1.10.30') && !kt.includes('版本 1.10.30')
    && !kt.includes("TuxunGuess/1.10.30")
    && !bootKt.includes('VERSION_LABEL = "1.10.30"'),
    "no stale 1.10.30 label left in Kotlin");
  const patch = fs.readFileSync(__dirname
    + "/patch_native_1131.py", "utf8");
  for (const key of ["clear139_loop", "tuxunguess-crash-log.txt",
      "scan_package", "PATCH1131_OK", ".locals 15"])
    assert(patch.includes(key), "smali patch carries " + key);
  const patch30 = fs.readFileSync(__dirname
    + "/patch_native_1130.py", "utf8");
  assert(patch30.includes("MARKER139"),
    "1130 marker accepts the 1131 wording on re-decode");
}

console.log("test_1131 OK");
process.exit(0);
