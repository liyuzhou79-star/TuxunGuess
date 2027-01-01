// 1.10.15 regression: import/clear-progress list
// reconciliation (officialTotal travels, overwrite resets
// non-travelling progress stores, merge max, judge-retry
// + ledger write cancelled) and due next-year index rows
// materialize back into standby (date-keyed row year,
// refill races materialize vs live draw).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.15<'), "footer version static 1.10.15");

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
    globalThis.__T124 = { VERSION, todayStr, parseImport,
      applyImport, exportData, exportTextSliced169,
      officialTotal154, rowYear172, indexFuture120,
      refillStandby, standbyIds, standbyValidCount,
      setPending124: v => { _pendingImport = v; } };`, sandbox);
  return { T: sandbox.__T124, sandbox, store, events, els };
}

const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };
const today = dsOf(new Date());
const YEAR = new Date().getFullYear();
const resp = body => Promise.resolve({ ok: true, status: 200,
  headers: { get: () => null }, json: () => Promise.resolve(body) });
const impFile = extra => JSON.stringify(Object.assign({
  app: "TuxunGuess", kind: "tuxunguess-export", schema: 1,
  version: "1.10.15",
  stats: { games: 1, streakBest: 0, daily: {}, history: [] },
  favorites: [], collections: [], rulePresets: [] }, extra || {}));
const progStore = () => ({ tg_rewash160: "1",
  tg_official_total: "777", tuxunguess01: "{}",
  tg_cache_stats: "{}", tg_sample_funnel: "{}",
  tg_bank_attempt: "{}" });

(async () => {
// --- source caliber: import cancels pre-import books ---
assert(/judgePending=null;[\s\S]{0,900}clearJudgeRetry230\(\);cancelLedgerWrite\(\);/.test(html),
  "applyImport cancels judge-retry + ledger write");
assert(html.includes("raceFill241(deficitNow123,"),
  "standby refill races index materialize");

// --- export carries officialTotal, parse caliber ---
{
  const store = progStore();
  const b = boot(store, "");
  assert.strictEqual(b.T.VERSION, "1.10.15");
  assert.strictEqual(b.T.exportData().officialTotal, 777,
    "export carries cumulative sampled count");
  const sliced = await b.T.exportTextSliced169(() => true);
  assert.strictEqual(JSON.parse(sliced).officialTotal, 777,
    "sliced export carries it too");
  assert.strictEqual(b.T.parseImport(impFile({ officialTotal: 12345 })).officialTotal, 12345);
  assert.strictEqual(b.T.parseImport(impFile({ officialTotal: "42" })).officialTotal, 42);
  assert.strictEqual(b.T.parseImport(impFile({ officialTotal: "12abc" })).officialTotal, null,
    "junk officialTotal is absent caliber");
  assert.strictEqual(b.T.parseImport(impFile({})).officialTotal, null,
    "old file absent officialTotal");
  assert.strictEqual(
    b.T.parseImport(impFile({ officialTotal: 1e12 })).officialTotal,
    999999999, "officialTotal capped");
}

// --- overwrite: file value lands, non-travelling stores reset ---
{
  const store = progStore();
  const b = boot(store, "");
  b.T.setPending124(b.T.parseImport(impFile({ officialTotal: 5000 })));
  assert.strictEqual(b.T.applyImport("overwrite", false), true);
  assert.strictEqual(b.T.officialTotal154(), 5000,
    "overwrite takes the file cumulative count");
  for (const k of ["tuxunguess01", "tg_cache_stats",
      "tg_sample_funnel", "tg_bank_attempt"])
    assert(!(k in store), k + " reset on overwrite");
}
// --- overwrite old file: cumulative count resets too ---
{
  const store = progStore();
  const b = boot(store, "");
  b.T.setPending124(b.T.parseImport(impFile({})));
  b.T.applyImport("overwrite", false);
  assert.strictEqual(b.T.officialTotal154(), 0,
    "old-file overwrite does not keep replaced profile count");
  assert(!("tg_official_total" in store));
}
// --- merge: max, no regress, local stores continue ---
{
  const store = progStore();
  const b = boot(store, "");
  b.T.setPending124(b.T.parseImport(impFile({ officialTotal: 5000 })));
  b.T.applyImport("merge", false);
  assert.strictEqual(b.T.officialTotal154(), 5000, "merge raises");
  b.T.setPending124(b.T.parseImport(impFile({ officialTotal: 5000 })));
  b.T.applyImport("merge", false);
  assert.strictEqual(b.T.officialTotal154(), 5000,
    "re-import does not double");
  b.T.setPending124(b.T.parseImport(impFile({ officialTotal: 10 })));
  b.T.applyImport("merge", false);
  assert.strictEqual(b.T.officialTotal154(), 5000, "merge never regresses");
  for (const k of ["tg_cache_stats", "tg_sample_funnel",
      "tg_bank_attempt"])
    assert(k in store, k + " kept on merge");
}

// --- row year is date-keyed, due rows not future ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  assert.strictEqual(b.T.rowYear172(), YEAR);
  const row = y => ["880001", 35.68, 139.69, "JP", "s", 0, y, 0.9];
  assert.strictEqual(b.T.indexFuture120(row(YEAR)), false,
    "current-year row due at once");
  assert.strictEqual(b.T.indexFuture120(row(YEAR + 1)), true,
    "next-year row still parks");
}

// --- refill materializes due index rows into standby ---
{
  const rows = [];
  for (let i = 0; i < 5; i++)
    rows.push(["88010" + i, 35.68 + i * 0.05, 139.69, "JP",
      "seq88010" + i, 0, YEAR, 0.9, "a124", "Japan", "日本",
      4096, 2048]);
  rows.push(["880199", 36.68, 139.69, "JP", "seq880199", 0,
    YEAR + 1, 0.9, "a124", "Japan", "日本", 4096, 2048]);
  rows.push(["880188", 37.68, 139.69, "JP", "seq880188", 0,
    YEAR, 0.9, "a124", "Japan", "日本", 4096, 2048]);
  const store = { tg_rewash160: "1",
    tg_index_v1: JSON.stringify(rows),
    tg_favorites: '["mly880188"]' };
  let meta = 0;
  const fetchImpl = url => {
    const m = String(url).match(/graph\.mapillary\.com\/(\d+)\?/);
    if (!m) return Promise.reject(new Error("no sampling in stub"));
    meta++;
    const row = rows.find(r => r[0] === m[1]);
    return resp({ id: m[1], is_pano: true,
      thumb_2048_url: "https://x/" + m[1] + ".jpg",
      thumb_1024_url: "", width: 4096, height: 2048,
      quality_score: 0.9,
      captured_at: shift(today, -1) + "T00:00:00.000Z",
      creator: { username: "a124" },
      sequence: row ? row[4] : "s",
      computed_compass_angle: 10,
      computed_geometry: { coordinates:
        row ? [row[2], row[1]] : [139.69, 35.68] } });
  };
  const b = boot(store, "tok124", fetchImpl);
  b.T.refillStandby();
  for (let i = 0; i < 100 && b.T.standbyIds().length < 5; i++)
    await new Promise(r => setTimeout(r, 50));
  const ids = b.T.standbyIds();
  assert.strictEqual(ids.length, 5,
    "due index rows materialized into standby, got " + ids);
  assert(ids.every(id => id.startsWith("mly88010")),
    "only due unreferenced rows return: " + ids);
  assert(!ids.includes("mly880199"), "next-year row stays parked");
  assert(!ids.includes("mly880188"), "favorite row excluded");
  assert(meta >= 5, "materialize meta fetched");
  assert.strictEqual(b.T.standbyValidCount(), 5);
}
console.log("PASS test_1115");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
