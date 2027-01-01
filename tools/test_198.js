// 1.9.8 regression: daily-row补读 extends to growth/tasks/
// funnel/monthly with anti-duplicate top-up only, and a
// recovered session drops queued unseen rounds invalidated
// by a moved filter/token and refills by mode.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.9.8<'), "footer version static 1.9.8");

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
      todayStr, dateShift, growthStats, histScan157,
      monthlyReport, resumeSession,
      setGame197: (m, d, r) => { mode = m; sessionDate = d;
        results = r || []; },
      setStream197: (q, exp) => { queue = q.slice(); idx = 0;
        inGame = true; mode = "classic"; submitted = false;
        streamPending = true; streamWaiting = false;
        streamExpected = exp; },
      getQueue197: () => queue.slice(),
      getState198: () => ({ mode, idx, queue: queue.slice(),
        streamPending, streamExpected }) };`, sandbox);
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

// --- daily补读 growth/tasks/funnel/monthly, anti-duplicate ---
{
  const today = dsOf(new Date());
  const dOld = shift(today, -10), fut = shift(today, 3);
  const rows5 = () => [
    row("g1", 5000, null, true, "法国", "FR"),
    row("g2", 4000, null, true, "德国", "DE"),
    row("g3", 3000, null, true, "西班牙", "ES"),
    row("g4", 2000, null, true, "意大利", "IT"),
    row("g5", 1000, null, true, "荷兰", "NL")];
  // full daily XP: +20 day, 50 base, bonuses 10+10+5, all-ok 15
  const mk = (date, history, dailyRows) => boot({
    tg_rewash160: "1",
    tg_stats02: JSON.stringify({ games: 1, streakBest: 0,
      daily: { [date]: { total: 15000,
        results: dailyRows || rows5() } },
      history }) }, "").T;
  const checkFull = (T, label) => {
    assert.strictEqual(T.VERSION, "1.9.8");
    assert.strictEqual(T.growthStats().xp, 110, label + " xp");
    const scan = T.histScan157();
    assert.deepStrictEqual(
      [scan.funnel.answered, scan.funnel.ok, scan.funnel.unknown],
      [5, 5, 0], label + " funnel");
    assert.strictEqual(scan.totalQ, 5, label + " totalQ");
    assert.strictEqual(scan.seenQN, 5, label + " seenQ");
    assert.strictEqual(scan.okCountriesN, 5, label + " okC");
    assert.strictEqual(scan.singleBest, 5000, label + " single");
    assert.strictEqual(scan.fiveK, 1, label + " fiveK");
    assert.strictEqual(scan.bestGame, 15000, label + " bestGame");
    assert.strictEqual(T.growthStats().records.dailyBest, 15000,
      label + " dailyBest"); };
  // history shed the daily whole:补 everything
  checkFull(mk(dOld, []), "shed-whole");
  // history holds it whole:补 nothing, identical totals
  checkFull(mk(dOld, [{ date: dOld, mode: "daily",
    total: 15000, n: 5, results: rows5() }]), "held-whole");
  // rows shed, n=5 entry remains: base/totalQ already credited
  checkFull(mk(dOld, [{ date: dOld, mode: "daily",
    total: 15000, n: 5 }]), "shed-rows");
  // partial history (2 rows): only missing rows + base delta
  checkFull(mk(dOld, [{ date: dOld, mode: "daily",
    total: 9000, n: 2, results: rows5().slice(0, 2) }]),
    "partial");
  // fragmented history (3+2): no rows missing, game-level
  // top-up only (base delta + all-ok bonus)
  checkFull(mk(today, [
    { date: today, mode: "daily", total: 12000, n: 3,
      results: rows5().slice(0, 3) },
    { date: today, mode: "daily", total: 3000, n: 2,
      results: rows5().slice(3) }]), "fragmented");
  // today shed whole: tasks + monthly补 too
  const Tt = mk(today, []);
  const scanT = Tt.histScan157();
  assert.deepStrictEqual(
    [scanT.taskDay.games, scanT.taskDay.qs, scanT.taskDay.score,
     scanT.taskDay.okCountries, scanT.taskDay.seenQ],
    [1, 5, 15000, 5, 5], "taskDay补");
  assert.deepStrictEqual(
    [scanT.taskWeek.games, scanT.taskWeek.qs], [1, 5],
    "taskWeek补");
  const mon = Tt.monthlyReport();
  assert.deepStrictEqual([mon.games, mon.questions, mon.avg],
    [1, 5, 3000], "monthly补");
  // fragmented today: task/monthly game count tops up once
  const Tf = mk(today, [
    { date: today, mode: "daily", total: 12000, n: 3,
      results: rows5().slice(0, 3) },
    { date: today, mode: "daily", total: 3000, n: 2,
      results: rows5().slice(3) }]);
  assert.strictEqual(Tf.histScan157().taskDay.games, 1,
    "fragmented task games once");
  assert.strictEqual(Tf.monthlyReport().games, 1,
    "fragmented monthly games once");
  // full but different-qid history daily: growth补 nothing
  // (funnel/xp stay single-game), dailyBest still from table
  const Td = mk(dOld, [{ date: dOld, mode: "daily",
    total: 0, n: 5, results: [1, 2, 3, 4, 5].map(i =>
      row("x" + i, 0, 9000, false, "巴西", "BR")) }]);
  assert.strictEqual(Td.histScan157().funnel.answered, 5,
    "different-qid funnel not doubled");
  assert.strictEqual(Td.growthStats().xp, 70,
    "different-qid xp single game");
  // future daily never feeds growth either
  const Tfut = mk(fut, []);
  assert.strictEqual(Tfut.growthStats().xp, 0, "future xp 0");
  assert.strictEqual(Tfut.histScan157().funnel.answered, 0,
    "future funnel 0");
}

// --- recovered queue filter/token invalidation ---
(async () => {
  const today = dsOf(new Date());
  const pick = (T, cc) => T.Q.find(q => T.qCode(q) === cc
    && T.qGeneratable(q));
  const codes = (T, st) => st.queue.map(i => T.qCode(T.Q[i]));
  // classic: answered + seen current stay, disabled unseen
  // drop, stream refill tops back to 5 under the new filter
  {
    const { T, sandbox } = boot({ tg_rewash160: "1" }, "");
    const fr = T.Q.filter(q => T.qCode(q) === "FR"
      && T.qGeneratable(q));
    const ids = [fr[0].id, fr[1].id, pick(T, "DE").id,
      pick(T, "ES").id, pick(T, "IT").id];
    sandbox.tgSetFilter(JSON.stringify(
      { disabled: ["DE", "ES"], googleOnly: false,
        balancer: true }));
    T.resumeSession({ mode: "classic", queueIds: ids, idx: 1,
      qElapsed: 5, results: [row(ids[0], 1000, 100, true)] });
    await new Promise(r => setTimeout(r, 200));
    const st = T.getState198();
    assert.strictEqual(st.queue.length, 5,
      "classic refilled to 5 " + codes(T, st));
    assert.strictEqual(T.Q[st.queue[0]].id, ids[0],
      "answered round stays");
    assert.strictEqual(T.Q[st.queue[1]].id, ids[1],
      "seen current stays even though queue moved");
    assert(!codes(T, st).slice(2).includes("DE")
      && !codes(T, st).slice(2).includes("ES"),
      "disabled unseen dropped " + codes(T, st));
    assert.strictEqual(st.idx, 1, "idx unmoved");
  }
  // unseen current (saved after submit) invalid: dropped too
  {
    const { T, sandbox } = boot({ tg_rewash160: "1" }, "");
    const ids = [pick(T, "FR").id, pick(T, "DE").id,
      pick(T, "ES").id, pick(T, "IT").id, pick(T, "NL").id];
    sandbox.tgSetFilter(JSON.stringify(
      { disabled: ["DE"], googleOnly: false, balancer: true }));
    T.resumeSession({ mode: "classic", queueIds: ids, idx: 1,
      qElapsed: 0, results: [row(ids[0], 1000, 100, true)] });
    await new Promise(r => setTimeout(r, 200));
    const st = T.getState198();
    assert.strictEqual(st.queue.length, 5, "refilled");
    assert(!st.queue.some(i => T.Q[i].id === ids[1]),
      "unseen invalid current dropped");
    assert.strictEqual(st.idx, 1, "idx points at next kept");
  }
  // token saved since save: mirror unseen are wrong-source
  {
    const b0 = boot({ tg_rewash160: "1" }, "");
    const ids = ["FR", "DE", "ES", "IT", "NL"]
      .map(cc => pick(b0.T, cc).id);
    const { T } = boot({ tg_rewash160: "1" }, "test-token-198");
    T.resumeSession({ mode: "classic", queueIds: ids, idx: 1,
      qElapsed: 5, results: [row(ids[0], 1000, 100, true)] });
    await new Promise(r => setTimeout(r, 200));
    const st = T.getState198();
    assert.strictEqual(T.Q[st.queue[1]].id, ids[1],
      "seen mirror current stays");
    assert(!st.queue.slice(2).some(i => ids.includes(T.Q[i].id)),
      "mirror unseen dropped with token in hand");
  }
  // daily: refill from frozen/cache, no disabled unseen
  {
    const { T, sandbox } = boot({ tg_rewash160: "1" }, "");
    const ids = ["FR", "DE", "ES", "IT", "NL"]
      .map(cc => pick(T, cc).id);
    sandbox.tgSetFilter(JSON.stringify(
      { disabled: ["ES", "IT"], googleOnly: false,
        balancer: true }));
    T.resumeSession({ mode: "daily", sessionDate: today,
      queueIds: ids, idx: 1, qElapsed: 5,
      results: [row(ids[0], 1000, 100, true)] });
    const st = T.getState198();
    assert.strictEqual(st.queue.length, 5,
      "daily refilled to 5 " + codes(T, st));
    assert(!codes(T, st).slice(2).includes("ES")
      && !codes(T, st).slice(2).includes("IT"),
      "daily disabled unseen dropped " + codes(T, st));
  }
  // collection is the user's own list: exempt
  {
    const { T, sandbox } = boot({ tg_rewash160: "1" }, "");
    const ids = ["FR", "DE", "ES", "IT", "NL"]
      .map(cc => pick(T, cc).id);
    sandbox.tgSetFilter(JSON.stringify(
      { disabled: ["ES", "IT"], googleOnly: false,
        balancer: true }));
    T.resumeSession({ mode: "collection",
      collectionId: "list198", queueIds: ids, idx: 1,
      qElapsed: 5, results: [row(ids[0], 1000, 100, true)] });
    const st = T.getState198();
    assert.strictEqual(st.queue.map(i => T.Q[i].id).join(","),
      ids.join(","), "collection queue untouched");
  }
  // sprint: cache refill to 10 at once, no disabled unseen
  {
    const { T, sandbox } = boot({ tg_rewash160: "1" }, "");
    const ccs = ["FR", "DE", "ES", "IT", "NL", "BE", "CH",
      "AT", "PL", "CZ"];
    const ids = ccs.map(cc => pick(T, cc).id);
    sandbox.tgSetFilter(JSON.stringify(
      { disabled: ["ES", "IT", "NL"], googleOnly: false,
        balancer: true }));
    T.resumeSession({ mode: "sprint", queueIds: ids, idx: 1,
      qElapsed: 5, sprintUsed: 20,
      results: [row(ids[0], 1000, 100, true)] });
    const st = T.getState198();
    assert.strictEqual(st.queue.length, 10,
      "sprint refilled to 10 " + codes(T, st));
    for (const cc of ["ES", "IT", "NL"])
      assert(!codes(T, st).slice(2).includes(cc),
        "sprint disabled " + cc + " dropped");
  }
  assert(html.includes("resume drop198"));
  console.log("PASS 198: daily补读 growth/tasks/funnel/" +
    "monthly anti-duplicate, recovered queue filter/token " +
    "invalidation");
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
