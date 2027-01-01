// 1.10.32 regression: live-draw landing rejects by
// class (contextual pools bounded, permanent/duplicate
// drops), gate-reject persistence, standby author
// dedupe aligned with promote author soft gate,
// parked-future reserve under the 600 pool cap.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.32<'), "footer version static 1.10.32");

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
      liveLandClass140, standbyValidQs, streamStandby239,
      poolItems168, standbyIds, saveStandbyIds,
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
  "1.10.32");
assert(html.includes('id="verPill">1.10.32<'),
  "verPill static version synced");

// --- live landing classes ---
{
  const T = boot({ tg_rewash160: "1" }, "tok140").T;
  for (const r of ["filter", "countries", "force", "band", "gate"])
    assert.strictEqual(T.liveLandClass140(r), "pool",
      r + " landing is contextual, pools");
  for (const r of ["nonGoogle", "balancer", "near",
      "sanitize", "geoNone"])
    assert.strictEqual(T.liveLandClass140(r), "drop",
      r + " landing is permanent/duplicate, drops");
}
// wiring: contextual geo rejects pool bounded, band spare
// cheap-label only, gate rejects persist
for (const key of ['poolOnly140="force"', 'poolOnly140="filter"',
    'poolOnly140="countries"', 'poolOnly140:"band"',
    "pooled140>=1||officialCount159()>=OFFICIAL_POOL_CAP",
    "if(myKeep.size)saveOfficialPool();",
    "band spare with no cheap label drops"])
  assert(html.includes(key), "live landing wiring " + key);
assert(!html.includes("if(collLen396)saveOfficialPool();"),
  "all-gate-rejected draw now persists pooled landings");

// --- standby author dedupe = takeStandby/promote caliber ---
{
  const b = boot({ tg_rewash160: "1" }, "tok140");
  const a1 = mkQ("mlya140a", shift(today, -30), 1);
  a1.author = "authA140";
  const a2 = mkQ("mlya140b", shift(today, -29), 2);
  a2.author = "authA140"; a2.country_code = "KR";
  const b1 = mkQ("mlyb140a", shift(today, -28), 3);
  b1.author = "authB140"; b1.country_code = "TW";
  const p1 = mkQ("mlyp140a", shift(today, -27), 4);
  p1.author = "Mapillary contributor"; p1.country_code = "TH";
  const p2 = mkQ("mlyp140b", shift(today, -26), 5);
  p2.author = "Mapillary contributor"; p2.country_code = "VN";
  for (const q of [a1, a2, b1, p1, p2]) b.T.pushQ(q);
  b.T.saveStandbyIds([a1.id, a2.id, b1.id, p1.id, p2.id]);
  eq(b.T.standbyValidQs().map(q => q.id),
    [a1.id, b1.id, p1.id, p2.id],
    "same-author excess not valid runway, placeholder never blocks");
  eq(b.T.standbyIds(), [a1.id, a2.id, b1.id, p1.id, p2.id],
    "excess id kept in standby for eviction/promote tail");
}
// promote soft gate reads excess standby authors too
{
  const b = boot({ tg_rewash160: "1" }, "tok140");
  const a1 = mkQ("mlya140a", shift(today, -30), 1);
  a1.author = "authA140";
  const a2 = mkQ("mlya140b", shift(today, -29), 2);
  a2.author = "authA140"; a2.country_code = "KR";
  const candA = mkQ("mlyc140a", shift(today, -28), 3);
  candA.author = "authA140"; candA.country_code = "TW";
  const candB = mkQ("mlyc140b", shift(today, -27), 4);
  candB.author = "authB140"; candB.country_code = "TH";
  for (const q of [a1, a2, candA, candB]) b.T.pushQ(q);
  b.T.saveStandbyIds([a1.id, a2.id]);
  assert.strictEqual(b.T.promoteDuePool123(1), 1);
  assert(b.T.standbyIds().includes(candB.id)
    && !b.T.standbyIds().includes(candA.id),
    "promote prefers other author over excess-author candidate");
}
// stream join author gate
{
  const b = boot({ tg_rewash160: "1" }, "tok140");
  const a1 = mkQ("mlya140a", shift(today, -30), 1);
  a1.author = "authA140";
  const a2 = mkQ("mlya140b", shift(today, -29), 2);
  a2.author = "authA140"; a2.country_code = "KR";
  const b1 = mkQ("mlyb140a", shift(today, -28), 3);
  b1.author = "authB140"; b1.country_code = "TW";
  for (const q of [a1, a2, b1]) b.T.pushQ(q);
  b.T.saveStandbyIds([a1.id]);
  b.T.streamStandby239(a2, "tok140", null);
  eq(b.T.standbyIds(), [a1.id],
    "same-author refill arrival does not join standby");
  b.T.streamStandby239(b1, "tok140", null);
  eq(b.T.standbyIds(), [a1.id, b1.id],
    "other-author arrival joins");
}

// --- pool cap: parked-future reserve, referenced first ---
{
  const b = boot({ tg_rewash160: "1" }, "tok140");
  const Q = b.T.getQ();
  const mk = (id, date, year, i) => ({ id, country: "Japan",
    country_cn: "日本", country_code: "JP",
    lat: 30 + (i % 100) * 0.01, lon: 139, author: "x140",
    heading: 0, year: year || YEAR, date, w: 0, h: 0,
    remote: "https://example.invalid/" + id + ".jpg",
    remoteLow: "", seq: "", imgId: id, quality: 0.9 });
  // referenced oldest due (standby) + due flood past cap
  Q.push(mk("mlyref140", shift(today, -40), YEAR, 0));
  for (let i = 0; i < 650; i++)
    Q.push(mk("mlydue140_" + i, shift(today, -1), YEAR, i));
  for (let i = 0; i < 20; i++)
    Q.push(mk("mlyny140_" + i, "", YEAR + 1, i));
  for (let i = 0; i < 5; i++)
    Q.push(mk("mlytm140_" + i, shift(today, 1), YEAR, i));
  b.T.saveStandbyIds(["mlyref140"]);
  const built = b.T.poolItems168();
  assert.strictEqual(built.items.length, 600, "cap holds");
  const ids = built.items.map(q => q.id);
  assert.strictEqual(ids[0], "mlyref140",
    "referenced persists first under due flood");
  for (let i = 0; i < 5; i++)
    assert(ids.includes("mlytm140_" + i),
      "tomorrow parked rows survive due flood");
  assert.strictEqual(ids.filter(
    id => id.startsWith("mlyny140_")).length, 5,
    "reserve is bounded at 10 future rows total");
  assert(ids.includes("mlydue140_649")
    && !ids.includes("mlydue140_0"),
    "due newest fills the rest, oldest due sheds");
}

// --- version labels static ---
{
  const bootKt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/Boot.kt",
    "utf8");
  const kt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/"
    + "MainActivity.kt", "utf8");
  assert(bootKt.includes('VERSION_LABEL = "1.10.32"'));
  assert(kt.includes('appendLine("版本: 1.10.32 (501)")'));
  assert(kt.includes('Text("版本 1.10.32"'));
  assert(!kt.includes("TuxunGuess/1.10.31")
    && !bootKt.includes('VERSION_LABEL = "1.10.31"'),
    "no stale 1.10.31 label left in Kotlin");
  assert.strictEqual(fs.readFileSync(__dirname
    + "/version.txt", "utf8").trim(), "1.10.32 501");
}

console.log("test_1132 OK");
process.exit(0);
