// 1.10.12 regression: standby/live-draw future candidates
// park instead of serving/joining standby, index/pool keep
// the date proof, daily-frozen future keys are capped.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.12<'), "footer version static 1.10.12");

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
    globalThis.__T122 = { VERSION, todayStr, frozen145, saveFrozen145,
      dailyQueue, seededQueue, streamStandby239, returnStandby,
      standbyIds, indexAddQs, indexEntries, poolItems168,
      frameQuestion, emitPrefetch, drawLiveQuestions,
      qFuture121, qGeneratable,
      getQ: () => Q, pushQ: q => { Q.push(q); qMutated(); },
      getSeed: () => _seedOrder162,
      getFrozenIds: () => _frozenIds141 };`, sandbox);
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
const resp = body => Promise.resolve({ ok: true, status: 200,
  headers: { get: () => null }, json: () => Promise.resolve(body) });

(async () => {
// --- frozen key cap: window first, future nearest, past last ---
{
  const table = {};
  for (let i = 8; i <= 207; i++)
    table[shift(today, i) + "|official"] = ["f" + i];
  for (let i = 8; i <= 107; i++)
    table[shift(today, -i) + "|mirror"] = ["p" + i];
  table[today + "|official"] = ["due1"];
  table[shift(today, 7) + "|mirror"] = ["win7"];
  table[shift(today, -7) + "|official"] = ["winm7"];
  table[tomorrow + "|junk"] = ["junk"];
  table[shift(today, 3) + "|official"] = [];
  const store = { tg_rewash160: "1",
    tg_daily_frozen: JSON.stringify(table) };
  const b = boot(store, "");
  assert.strictEqual(b.T.VERSION, "1.10.12");
  const fz = b.T.frozen145();
  const keys = Object.keys(fz);
  assert(keys.length <= 96, "frozen keys capped, got " + keys.length);
  eq(fz[today + "|official"], ["due1"]);
  eq(fz[shift(today, 7) + "|mirror"], ["win7"]);
  eq(fz[shift(today, -7) + "|official"], ["winm7"]);
  assert(fz[shift(today, 8) + "|official"], "nearest future kept");
  assert(!fz[shift(today, 207) + "|official"], "far future dropped");
  assert(!fz[shift(today, -8) + "|mirror"],
    "past fills only leftover after future");
  assert(!fz[tomorrow + "|junk"], "junk source dropped");
  assert(!fz[shift(today, 3) + "|official"], "empty list dropped");
  // save path gated the same way
  b.T.saveFrozen145(table);
  assert(Object.keys(JSON.parse(store.tg_daily_frozen)).length <= 96,
    "saveFrozen caps too");
}

// --- emitPrefetch frozen raw parse gate ---
{
  const table = {};
  table[today + "|official"] = ["a122", "a122", "x".repeat(200),
    "b122", "c122", "d122", "e122", "f122"];
  table[today + "|mirror"] = ["g122", "h122", "i122", "j122", "k122"];
  table[today + "|junk"] = ["junk1", "junk2"];
  const store = { tg_rewash160: "1",
    tg_daily_frozen: JSON.stringify(table) };
  const b = boot(store, "");
  b.T.emitPrefetch();
  const ids = b.T.getFrozenIds();
  assert(ids.length <= 10, "prefetch frozen ids capped " + ids);
  assert(!ids.includes("junk1"), "junk source not prefetched");
  assert.strictEqual(new Set(ids).size, ids.length, "deduped");
  assert(ids.every(id => id.length <= 80), "over-long id dropped");
}

// --- standby refuses future, return refuses future ---
{
  const store = { tg_rewash160: "1" };
  const b = boot(store, "tok122");
  const fut = { id: "mlyfut122", year: YEAR, date: tomorrow };
  const due = { id: "mlydue122", year: YEAR, date: today };
  b.T.pushQ(Object.assign({country:"Japan",country_cn:"日本",country_code:"JP",lat:35.68,lon:139.69,author:"a122",quality_score:90,remote:"https://x/y.jpg"},due));
  b.T.pushQ({id:"mlyback122",country:"Japan",country_cn:"日本",country_code:"JP",lat:34.68,lon:135.69,author:"a122",year:YEAR,date:today,quality_score:90,remote:"https://x/y.jpg"});
  b.T.streamStandby239(fut, "tok122", null);
  eq(b.T.standbyIds(), [],
    "future capture does not join standby");
  b.T.streamStandby239(due, "tok122", null);
  eq(b.T.standbyIds(), ["mlydue122"]);
  b.T.returnStandby([fut, { id: "mlyback122", year: YEAR, date: today }]);
  eq(b.T.standbyIds(),
    ["mlyback122", "mlydue122"], "return skips future only");
}

// --- index refuses date-future, parks year-future; pool keeps date ---
{
  const store = { tg_rewash160: "1" };
  const b = boot(store, "tok122");
  const base = { country: "Japan", country_cn: "日本",
    country_code: "JP", lat: 35.68, lon: 139.69, author: "a122",
    heading: 0, w: 4096, h: 2048, remote: "https://x/y.jpg",
    remoteLow: "", seq: "seq122", quality: 0.9 };
  const futDate = Object.assign({}, base,
    { id: "mlyfd122", imgId: "fd122", year: YEAR, date: tomorrow });
  const futYear = Object.assign({}, base,
    { id: "mlyfy122", imgId: "fy122", lat: 34.68, lon: 135.69,
      seq: "seq123", year: YEAR + 1, date: (YEAR + 1) + "-01-01" });
  assert.strictEqual(b.T.indexAddQs([futDate]), 0,
    "tomorrow-dated current-year row kept out of index");
  assert.strictEqual(b.T.indexAddQs([futYear]), 1,
    "next-year row parks in index");
  assert.strictEqual(b.T.indexEntries().length, 1);
  b.T.pushQ(futDate);
  const items = b.T.poolItems168().items;
  const item = items.find(q => q.id === "mlyfd122");
  assert(item, "future question persists in pool");
  assert.strictEqual(item.date, tomorrow,
    "pool persist keeps the date proof");
}

// --- frameQuestion future capture falls back ---
{
  const store = { tg_rewash160: "1" };
  const b = boot(store, "");
  const base = { lat: 35.68, lon: 139.69, country: "Japan",
    country_cn: "日本", country_code: "JP", author: "a122",
    year: 2020, seq: "seq122" };
  const im = { id: "fr122", computed_geometry:
      { coordinates: [139.69, 35.68] },
    computed_compass_angle: 10, captured_at:
      new Date(Date.now() + 23.9 * 3600000).toISOString(),
    creator: { username: "a122" }, sequence: "seq122",
    thumb_2048_url: "https://x/y.jpg", thumb_1024_url: "",
    width: 4096, height: 2048 };
  const q = b.T.frameQuestion(im, base);
  if (b.T.qFuture121({ year: new Date(im.captured_at).getFullYear(),
      date: im.captured_at.slice(0, 10) })) {
    assert.strictEqual(q.year, 2020, "future frame year falls back");
    assert.strictEqual(q.date, "", "future frame date dropped");
  }
  const past = Object.assign({}, im,
    { captured_at: "2021-06-01T00:00:00.000Z" });
  const q2 = b.T.frameQuestion(past, base);
  assert.strictEqual(q2.year, 2021);
  assert.strictEqual(q2.date, "2021-06-01");
}

// --- daily frozen due-by-asked-date + seeded cache date key ---
{
  const store = { tg_rewash160: "1" };
  const b = boot(store, "");
  const mk = (id, date, lat) => ({ id, country: "Japan",
    country_cn: "日本", country_code: "JP", lat, lon: 139.69,
    author: "a122", year: YEAR, date, quality_score: 90,
    remote: "https://x/y.jpg" });
  const fut = mk("fut122", tomorrow, 35.68);
  const dues = [0, 1, 2, 3].map(i =>
    mk("due" + i + "122", today, 34.68 + i));
  b.T.pushQ(fut); dues.forEach(q => b.T.pushQ(q));
  assert.strictEqual(b.T.qGeneratable(fut), false,
    "future question not generatable today");
  assert.strictEqual(b.T.qGeneratable(fut, tomorrow), true,
    "generatable by its daily's date");
  store.tg_daily_frozen = JSON.stringify({
    [tomorrow + "|mirror"]:
      ["fut122", ...dues.map(q => q.id)] });
  const queue = b.T.dailyQueue(tomorrow, 5);
  const qids = queue.map(i => b.T.getQ()[i].id);
  assert(qids.includes("fut122"),
    "future daily keeps its due-by-date frozen question " + qids);
  assert.strictEqual(qids.length, 5);
  b.T.seededQueue("daily-" + today, 5);
  assert.strictEqual(b.T.getSeed().today122, today,
    "seed order cache keyed on date");
}

// --- live draw: future candidate parks, never collected ---
{
  const store = { tg_rewash160: "1" };
  let n = 0;
  const fetchImpl = url => {
    if (String(url).includes("nominatim"))
      return resp({ address: { country_code: "jp", country: "Japan" } });
    n++;
    const m = String(url).match(/bbox=([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+)/);
    const lon = (parseFloat(m[1]) + parseFloat(m[3])) / 2;
    const lat = (parseFloat(m[2]) + parseFloat(m[4])) / 2;
    return resp({ data: [{ id: "livefut" + n, is_pano: true,
      thumb_2048_url: "https://x/y.jpg", thumb_1024_url: "",
      width: 4096, height: 2048, quality_score: 0.9,
      captured_at: new Date(Date.now() + 23.9 * 3600000).toISOString(),
      creator: { username: "a122" }, sequence: "seq-live-" + n,
      computed_compass_angle: 10,
      computed_geometry: { coordinates: [lon, lat] } }] });
  };
  const capIso = new Date(Date.now() + 23.9 * 3600000).toISOString();
  if (!(capIso.slice(0, 10) > today)) {
    console.log("SKIP live future (tz window)"); }
  else {
  const b = boot(store, "tok122", fetchImpl);
  const seen = [];
  const r = await b.T.drawLiveQuestions(1,
    { forceCode: "JP", deadlineMs: 2500,
      onQuestion: q => seen.push(q.id) });
  eq(r.ids, [],
    "future live candidate not collected for the game");
  eq(seen, [], "future candidate not streamed");
  eq(b.T.standbyIds(), [],
    "future candidate not in standby");
  const parked = b.T.getQ().filter(q => b.T.qFuture121(q));
  assert(parked.length >= 1,
    "future candidate parked in pool, pool=" +
      b.T.getQ().map(q => q.id + "@" + q.date).join(","));
  }
}

console.log("PASS test_1112"); process.exit(0); /* draw timers would linger */
})().catch(e => { console.error(e); process.exit(1); });
