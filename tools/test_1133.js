// 1.10.33 regression: contextual pool-only landings
// counted apart from caller-purpose added + index seed
// newest-first, promote/raceFill author caliber aligned
// with standbyValidQs author dedupe (author-excess never
// counts toward deficit), pool load over-cap caliber
// aligned with the 1.10.32 save reserve-10.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.33<'), "footer version static 1.10.33");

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
      promoteDuePool123, standbyValidQs, poolItems168,
      standbyIds, saveStandbyIds, raceFill241,
      loadOfficialPool, indexSeedFromPool,
      indexEntries: () => indexEntries(),
      setMat: f => { materializeFromIndex = f; },
      setDraw: f => { drawLiveQuestions = f; },
      getQ: () => Q, pushQ: q => { Q.push(q); qMutated(); } };`, sandbox);
  return { T: sandbox.__T122, sandbox, store, events, els };
}


const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };
const today = dsOf(new Date());
const YEAR = new Date().getFullYear();
const eq = (a,b,msg) => assert.strictEqual(JSON.stringify(a),JSON.stringify(b),msg);
const mkQ = (id, date, i, code, author) => ({ id,
  country: code || "JP", country_cn: code || "JP",
  country_code: code || "JP",
  lat: 30 + i * 0.05, lon: 139.69, author: author || "a141",
  year: YEAR, date, quality: 0.9, quality_score: 90,
  seq: "seq" + id, imgId: id.slice(3),
  remote: "https://x/" + id + ".jpg", remoteLow: "" });

(async () => {
assert.strictEqual(boot({ tg_rewash160: "1" }, "").T.VERSION,
  "1.10.33");
assert(html.includes('id="verPill">1.10.33<'),
  "verPill static version synced");

// --- 1. contextual pooled counted apart; seed newest ---
for (const key of ["out.pooled140=(out.pooled140||0)+1",
    "batchPooled141+=r.pooled140||0",
    "funnel.pooled140=(funnel.pooled140||0)+rPooled141",
    '"pooled140"]',
    "official.slice(-600).reverse()",
    "indexAddQs(official.slice().reverse())",
    "indexAddQs(out184.reverse())"])
  assert(html.includes(key), "counting/seed wiring " + key);
assert(!html.includes("pooled140++;Q.push(nq);qMutated();out.added++;"),
  "pool-only landing no longer credits caller-purpose added");
// seed order behavior: newest pooled street enters first,
// harvest direct join never double-enters
{
  const b = boot({ tg_rewash160: "1" }, "tok141");
  const old1 = mkQ("mlyold141", shift(today, -30), 1, "JP", "authO141");
  const new1 = mkQ("mlynew141", shift(today, -1), 2, "KR", "authN141");
  b.T.pushQ(old1); b.T.pushQ(new1);
  const added = b.T.indexSeedFromPool();
  assert.strictEqual(added, 2, "both pooled rows seed index");
  const rows = b.T.indexEntries();
  assert.strictEqual(rows[rows.length - 2][0], "new141",
    "newest pooled row seeds before backlog");
  assert.strictEqual(b.T.indexSeedFromPool(), 0,
    "re-seed dedupes by imgId, no double count");
}

// --- 2a. promote author-excess never counts deficit ---
{
  const b = boot({ tg_rewash160: "1" }, "tok141");
  const a1 = mkQ("mlya141a", shift(today, -30), 1, "JP", "authA141");
  const candA = mkQ("mlyc141a", shift(today, -28), 3, "TW", "authA141");
  for (const q of [a1, candA]) b.T.pushQ(q);
  b.T.saveStandbyIds([a1.id]);
  assert.strictEqual(b.T.promoteDuePool123(1), 0,
    "same-author-only candidate does not fill deficit");
  eq(b.T.standbyIds(), [a1.id],
    "author-excess row stays pooled, not promoted");
  const candB = mkQ("mlyc141b", shift(today, -27), 4, "TH", "authB141");
  b.T.pushQ(candB);
  assert.strictEqual(b.T.promoteDuePool123(1), 1);
  assert(b.T.standbyIds().includes(candB.id)
    && !b.T.standbyIds().includes(candA.id),
    "other-author candidate promotes over author excess");
  eq(b.T.standbyValidQs().map(q => q.id), [a1.id, candB.id],
    "promoted count equals valid runway rise");
}

// --- 2b. raceFill author spare (standby refill) ---
{
  const b = boot({ tg_rewash160: "1" }, "tok141");
  const seed = mkQ("mlyseed141", shift(today, -30), 0, "JP", "authA141");
  const same1 = mkQ("mlysame141a", shift(today, -29), 1, "KR", "authA141");
  const same2 = mkQ("mlysame141b", shift(today, -28), 2, "TW", "authA141");
  const diff1 = mkQ("mlydiff141a", shift(today, -27), 3, "TH", "authB141");
  const diff2 = mkQ("mlydiff141b", shift(today, -26), 4, "VN", "authC141");
  const diff3 = mkQ("mlydiff141c", shift(today, -25), 5, "SG", "authD141");
  for (const q of [seed, same1, same2, diff1, diff2, diff3])
    b.T.pushQ(q);
  const arrivals = [same1, same2, diff1, diff2, diff3];
  const streamed = [];
  b.T.setDraw(async (need, opts) => {
    for (const q of arrivals) opts.onQuestion(q);
    return { ids: arrivals.map(q => q.id),
      auth: false, rate: false }; });
  b.T.setMat(async () => []);
  const r = await b.T.raceFill241(3, { background: true,
    distinctSeed125: [seed], countryCap126: 6,
    onQuestion: (q, spare) => {
      if (!spare) streamed.push(q.id); } }, new Set());
  eq(r.ids, [diff1.id, diff2.id, diff3.id],
    "same-author arrivals spare, deficit fills with " +
    "distinct authors: " + r.ids);
  eq(streamed, [diff1.id, diff2.id, diff3.id],
    "author spares never stream into standby");
}

// --- 3. load over-cap aligns save reserve-10 ---
{
  const items = [];
  const mkItem = (id, date, year, i) => ({ id,
    country: "Japan", country_cn: "JP", country_code: "JP",
    lat: 30 + (i % 100) * 0.01, lon: 139 + Math.floor(i / 100),
    author: "x141", heading: 0, year, date, w: 0, h: 0,
    remote: "https://example.invalid/" + id + ".jpg",
    remoteLow: "", seq: "", imgId: id.slice(3), quality: 0.9 });
  for (let i = 0; i < 650; i++)
    items.push(mkItem("mlydue141_" + i, shift(today, -1), YEAR, i));
  for (let i = 0; i < 20; i++)
    items.push(mkItem("mlyny141_" + i, "", YEAR + 1, 700 + i));
  for (let i = 0; i < 5; i++)
    items.push(mkItem("mlytm141_" + i, shift(today, 1), YEAR, 800 + i));
  items.push(null); items.push({ garbage: true });
  const store = { tg_rewash160: "1",
    tg_official_pool: JSON.stringify(
      { savedAt: Date.now(), items }) };
  const b = boot(store, "tok141");
  const before = b.T.getQ().length;
  b.T.loadOfficialPool();
  const loaded = b.T.getQ().map(q => q.id)
    .filter(id => id.includes("141_"));
  assert(loaded.length <= 600, "load cap holds: " + loaded.length);
  for (let i = 0; i < 5; i++)
    assert(loaded.includes("mlytm141_" + i),
      "tomorrow rows reserve-load under due flood");
  assert.strictEqual(loaded.filter(
    id => id.startsWith("mlyny141_")).length, 5,
    "future reserve bounded at 10 total, far-future " +
    "does not crowd due out on load");
  assert(loaded.includes("mlydue141_649"),
    "due newest loads");
  assert(loaded.filter(
    id => id.startsWith("mlydue141_")).length >= 585,
    "due fills the room save would keep: " +
    loaded.filter(id => id.startsWith("mlydue141_")).length);
}

// --- version labels static ---
{
  const bootKt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/Boot.kt",
    "utf8");
  const kt = fs.readFileSync(__dirname
    + "/../app/src/main/java/com/tuxunguess/android/"
    + "MainActivity.kt", "utf8");
  assert(bootKt.includes('VERSION_LABEL = "1.10.33"'));
  assert(kt.includes('appendLine("版本: 1.10.33 (502)")'));
  assert(kt.includes('Text("版本 1.10.33"'));
  assert(!kt.includes("TuxunGuess/1.10.32")
    && !bootKt.includes('VERSION_LABEL = "1.10.32"'),
    "no stale 1.10.32 label left in Kotlin");
  assert.strictEqual(fs.readFileSync(__dirname
    + "/version.txt", "utf8").trim(), "1.10.33 502");
}

console.log("test_1133 OK");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
