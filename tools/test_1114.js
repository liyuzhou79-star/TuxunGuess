// 1.10.14 regression: clear-progress two paths reconciled
// (one shared path), parked-future questions return to
// standby when due (midnight flip + due-pool promotion).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.14<'), "footer version static 1.10.14");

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
    globalThis.__T122 = { VERSION, todayStr, clearProgress123,
      promoteDuePool123, refillStandby, standbyIds,
      standbyValidCount, officialTotal154, emitPrefetch,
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

// --- both clear entries share one path (source caliber) ---
assert(html.includes("clearProgress123(); /* 1.10.14 same path as tgClearAll */"),
  "web settings clear uses shared path");
assert(html.includes("window.tgClearAll=function(){clearProgress123();}"),
  "native clear uses shared path");
assert(/dayFlipCheck\(\)\)\{emitMeta\(\);[\s\S]{0,900}emitPrefetch\(true\);kickStandby\(\);/.test(html),
  "foreground midnight flip re-emits prefetch and kicks refill");

// --- clear progress: union of both old paths + official_total ---
{
  const gone = ["tg_session02","tg_session_future121","tg_stats02",
    "tuxunguess01","tg_daily_frozen","tg_encounters",
    "tg_encounter_streets","tg_recent","tg_recent_snap","tg_upcoming",
    "tg_cache_stats","tg_sample_funnel","tg_bank_attempt","tg_qflags",
    "tg_standby","tg_official_total"];
  const keep = { tg_favorites: '["mlyfav123"]',
    tg_collections: "[]", tg_rule_presets: "[]",
    tg_filter: "{}", tg_rules: "{}", tg_official_pool: "{}",
    tg_index_v1: "[]", tg_judge_cache: "{}" };
  const store = { tg_rewash160: "1", ...keep };
  for (const k of gone) store[k] = k === "tg_official_total" ? "12345"
    : k === "tg_standby" ? '["mlysb123"]' : "{}";
  const b = boot(store, "");
  assert.strictEqual(b.T.VERSION, "1.10.14");
  assert.strictEqual(b.T.officialTotal154(), 12345);
  b.sandbox.tgClearAll();
  for (const k of gone) {
    if (k === "tg_encounters") {
      // encounterLedger reseeds an empty ledger on read
      // (stats history is gone too): empty, never the old counts
      assert(!store[k] ||
        Object.keys(JSON.parse(store[k]).counts || {}).length === 0,
        "encounters cleared to empty");
    } else assert(!(k in store), k + " cleared");
  }
  for (const k of Object.keys(keep))
    assert.strictEqual(store[k], keep[k], k + " kept");
  assert.strictEqual(b.T.officialTotal154(), 0,
    "cumulative sampled count resets with progress");
  const pref = b.events.map(e => { try { return JSON.parse(e); }
    catch (_) { return null; } }).filter(e => e && e.type === "prefetch");
  assert(pref.length, "clear replaces native prefetch list");
  assert(!JSON.stringify(pref[pref.length - 1]).includes("mlysb123"),
    "cleared standby image not in new prefetch list");
}

// --- due-pool promotion: today first, future/referenced stay out ---
{
  const store = { tg_rewash160: "1",
    tg_favorites: '["mlyfav123"]' };
  const b = boot(store, "tok123");
  b.T.pushQ(mkQ("mlyold123", shift(today, -30), 1));
  b.T.pushQ(mkQ("mlyfav123", today, 2));
  b.T.pushQ(mkQ("mlyfut123", tomorrow, 3));
  b.T.pushQ(mkQ("mlydue123", today, 4));
  assert.strictEqual(b.T.promoteDuePool123(2), 2);
  eq(b.T.standbyIds(), ["mlydue123", "mlyold123"],
    "today-dated parked row returns first, then due pool");
  assert.strictEqual(b.T.promoteDuePool123(5), 0,
    "future and favorite-referenced never promote");
}

// --- refill fills standby from due pool with zero network ---
{
  let fetches = 0;
  const store = { tg_rewash160: "1" };
  const b = boot(store, "tok123",
    () => { fetches++; return Promise.reject(new Error("net")); });
  for (let i = 0; i < 30; i++)
    b.T.pushQ(mkQ("mlypool" + i, today, i));
  b.T.refillStandby();
  assert.strictEqual(b.T.standbyIds().length, 30);
  assert.strictEqual(b.T.standbyValidCount(), 30);
  assert.strictEqual(fetches, 0, "due pool fills before live draw");
}

// --- stored future ids no longer block the refill room ---
{
  let fetches = 0;
  const store = { tg_rewash160: "1" };
  const ids = [];
  const b = boot(store, "tok123",
    () => { fetches++; return Promise.reject(new Error("net")); });
  for (let i = 0; i < 20; i++) {
    b.T.pushQ(mkQ("mlyvalid" + i, today, i)); ids.push("mlyvalid" + i); }
  for (let i = 0; i < 5; i++) {
    b.T.pushQ(mkQ("mlypark" + i, tomorrow, 40 + i));
    ids.push("mlypark" + i); }
  for (let i = 0; i < 10; i++)
    b.T.pushQ(mkQ("mlyback" + i, today, 60 + i));
  store.tg_standby = JSON.stringify(ids);
  assert.strictEqual(b.T.standbyValidCount(), 20);
  b.T.refillStandby();
  assert.strictEqual(b.T.standbyValidCount(), 30,
    "evicted future room refills from due pool");
  assert(!b.T.standbyIds().some(id => id.startsWith("mlypark")),
    "future ids leave standby, stay parked in pool");
  assert(b.T.getQ().some(q => q.id === "mlypark0"),
    "parked copy survives in pool for its due date");
  assert.strictEqual(fetches, 0);
}
console.log("PASS test_1114"); process.exit(0);
