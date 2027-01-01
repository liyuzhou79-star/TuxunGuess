// 1.9.7 regression: wrongBook/atlas补读 daily rows history
// no longer holds, stream refill filter/token invalidation,
// daily refill避已答 (answered ids/streets, mirror tiers).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.9.7<'), "footer version static 1.9.7");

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
    globalThis.__T197 = { VERSION, Q, stats, dailyQueue,
      frozen145, wrongBook, atlasStats, dailyAnswered197,
      streamStamp197, streamAppend140, qCode, qGeneratable,
      todayStr, dateShift,
      setGame197: (m, d, r) => { mode = m; sessionDate = d;
        results = r || []; },
      setStream197: (q, exp) => { queue = q.slice(); idx = 0;
        inGame = true; mode = "classic"; submitted = false;
        streamPending = true; streamWaiting = false;
        streamExpected = exp; },
      getQueue197: () => queue.slice() };`, sandbox);
  return { T: sandbox.__T197, sandbox };
}
const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };
const row = (qid, score, dist, ok, country, cc) =>
  ({ qid, score, dist, countryOk: ok,
     country: country || "法国", countryCode: cc || "FR" });

// --- wrongBook/atlas补读 daily rows ---
{
  const today = dsOf(new Date());
  const d1 = shift(today, -1), d2 = shift(today, -2),
    d3 = shift(today, -3), fut = shift(today, 3);
  const store = { tg_rewash160: "1",
    tg_stats02: JSON.stringify({ games: 4, streakBest: 0,
      daily: {
        // history shed this daily whole:补 both rows
        [d2]: { total: 5000, results: [
          row("dq1", 0, 9000, false),
          row("dq2", 5000, 0, true, "德国", "DE")] },
        // history holds only p1:补 p2 only, no double p1
        [d3]: { total: 5000, results: [
          row("p1", 0, 9000, false, "意大利", "IT"),
          row("p2", 5000, 0, true, "西班牙", "ES")] },
        // history holds today's daily whole:补 nothing
        [today]: { total: 0, results: [row("tq1", 0, 9000, false)] },
        // future daily never feeds
        [fut]: { total: 0, results: [
          row("fq1", 0, 9000, false, "日本", "JP")] },
        // over-caliber daily never feeds
        [d1]: { total: 0, results: [1, 2, 3, 4, 5, 6].map(i =>
          row("oq" + i, 0, 9000, false, "巴西", "BR")) },
      },
      history: [
        { date: d3, mode: "daily", total: 0, n: 2,
          results: [row("p1", 0, 9000, false, "意大利", "IT")] },
        // practice clear after d2 clears the补读 dq1 wrong
        { date: d1, mode: "practice", total: 5000, n: 1,
          results: [row("dq1", 5000, 0, true)] },
        { date: today, mode: "daily", total: 0, n: 1,
          results: [row("tq1", 0, 9000, false)] },
      ] }) };
  const { T } = boot(store, "");
  assert.strictEqual(T.VERSION, "1.9.7");
  const wb = T.wrongBook().map(e => e.qid);
  assert(wb.includes("tq1"), "today wrong kept " + wb);
  assert(wb.includes("p1"), "partial-history wrong kept " + wb);
  assert(!wb.includes("dq1"),
    "补读 wrong cleared by later practice " + wb);
  assert(!wb.includes("fq1"), "future daily not fed " + wb);
  assert(!wb.some(q => q.startsWith("oq")),
    "over-caliber daily not fed " + wb);
  const atlas = T.atlasStats();
  const by = c => atlas.top.find(e => e.country === c);
  assert(by("法国") && by("法国").seen === 2,
    "FR seen =补 dq1 + today tq1 once, got " +
    JSON.stringify(atlas.top));
  assert(by("德国") && by("德国").seen === 1 && by("德国").ok === 1,
    "补 DE seen/ok");
  assert(by("意大利") && by("意大利").seen === 1,
    "partial daily p1 not double-counted");
  assert(by("西班牙") && by("西班牙").seen === 1
    && by("西班牙").ok === 1, "补 ES seen/ok");
  assert(!by("日本") && !by("巴西"), "future/over-caliber not in atlas");
}

// --- daily refill避已答 ---
{
  const today = dsOf(new Date());
  // first boot: today's seeded five, freeze four of them
  const b1 = boot({ tg_rewash160: "1" }, "");
  const five = b1.T.dailyQueue(today, 5)
    .map(i => b1.T.Q[i].id);
  assert.strictEqual(five.length, 5, "seeded five " + five);
  const frozen4 = five.slice(0, 4), pick5 = five[4];
  const mkStore = extra => Object.assign({ tg_rewash160: "1",
    tg_daily_frozen: JSON.stringify(
      { [today + "|mirror"]: frozen4 }) }, extra || {});
  // refill slot deterministically lands on pick5 again
  const b2 = boot(mkStore(), "");
  const q2 = b2.T.dailyQueue(today, 5).map(i => b2.T.Q[i].id);
  assert.strictEqual(q2.length, 5);
  assert(q2.includes(pick5), "refill pick stable " + q2);
  // answered pick5 in today's daily session: refill避开 it
  const pickQ = b2.T.Q.find(q => q.id === pick5);
  const sess = JSON.stringify({ mode: "daily",
    sessionDate: today, queueIds: frozen4, idx: 4,
    results: [{ qid: pick5, score: 0, dist: 9000,
      countryOk: false, country: "法国", countryCode: "FR",
      actual: [pickQ.lat, pickQ.lon] }] });
  const b3 = boot(mkStore({ tg_session02: sess }), "");
  const ans = b3.T.dailyAnswered197(today);
  assert(ans.ids.has(pick5), "session answer collected");
  const q3 = b3.T.dailyQueue(today, 5).map(i => b3.T.Q[i].id);
  assert.strictEqual(q3.length, 5, "refill still fills " + q3);
  assert(!q3.includes(pick5),
    "answered question not refilled " + q3);
  // same street under a different qid is避开 too
  const sess2 = JSON.stringify({ mode: "daily",
    sessionDate: today, queueIds: frozen4, idx: 4,
    results: [{ qid: "someone-else", score: 0, dist: 9000,
      countryOk: false, country: "法国", countryCode: "FR",
      actual: [pickQ.lat, pickQ.lon] }] });
  const b4 = boot(mkStore({ tg_session02: sess2 }), "");
  const q4 = b4.T.dailyQueue(today, 5).map(i => b4.T.Q[i].id);
  assert.strictEqual(q4.length, 5);
  assert(!q4.includes(pick5),
    "answered street not refilled " + q4);
  assert(html.includes("answered never refill"));
}

// --- stream refill filter/token invalidation ---
{
  const { T, sandbox } = boot({ tg_rewash160: "1" }, "");
  const fr = T.Q.filter(q => T.qCode(q) === "FR"
    && T.qGeneratable(q));
  const de = T.Q.filter(q => T.qCode(q) === "DE"
    && T.qGeneratable(q));
  assert(fr.length >= 2 && de.length >= 1,
    "pool FR/DE mirror questions exist");
  const stamp0 = T.streamStamp197();
  T.setStream197([], 5);
  assert.strictEqual(T.streamAppend140([fr[0].id], false), 1,
    "allowed arrival joins");
  // filter tightens mid-refill: stamp moves, FR arrival refused
  sandbox.tgSetFilter(JSON.stringify(
    { disabled: ["FR"], googleOnly: false, balancer: true }));
  assert.notStrictEqual(T.streamStamp197(), stamp0,
    "filter move changes stamp");
  assert.strictEqual(T.streamAppend140([fr[1].id], false), 0,
    "now-disabled arrival refused");
  assert.strictEqual(T.streamAppend140([de[0].id], false), 1,
    "still-allowed arrival joins");
  assert.strictEqual(T.getQueue197().length, 2);
  // googleOnly move changes stamp too
  const stamp1 = T.streamStamp197();
  sandbox.tgSetFilter(JSON.stringify(
    { disabled: ["FR"], googleOnly: true, balancer: true }));
  assert.notStrictEqual(T.streamStamp197(), stamp1,
    "googleOnly move changes stamp");
  assert(html.includes("stream refill restart197"),
    "mid-wave move restarts refill");
  assert(html.includes("country refill for a since-disabled"),
    "disabled country refill settles fast");
  // token in hand: mirror arrival is wrong-source, refused
  const bt = boot({ tg_rewash160: "1" }, "test-token-197");
  const frT = bt.T.Q.find(q => bt.T.qCode(q) === "FR");
  bt.T.setStream197([], 5);
  assert.strictEqual(bt.T.streamAppend140([frT.id], false), 0,
    "mirror arrival refused with token in hand");
  assert.notStrictEqual(bt.T.streamStamp197(), stamp0,
    "token identity in stamp");
}
console.log("PASS 197: daily-row补读 wrongBook/atlas, " +
  "daily refill避已答, stream filter/token invalidation");
process.exit(0);
