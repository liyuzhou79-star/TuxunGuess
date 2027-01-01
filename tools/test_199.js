// 1.9.9 regression: collection first-play evidence survives
// the 100-game history window (play ledger), recovered
// session rules obey mode/evidence caliber, rule presets
// share one write/read caliber.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.9.9<'), "footer version static 1.9.9");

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
    globalThis.__T199 = { VERSION, Q, stats, histScan157,
      growthStats, collectionsMeta, collectionRepeat193,
      sanitizeImportedStats, sanitizeSession, rulePresets,
      saveRulePresets, parseImport, applyImport, resumeSession,
      qCode, qGeneratable, scoreOf, todayStr, slimStats,
      getState199: () => ({ mode, idx, total,
        results: results.slice(), qRules: Object.assign({}, qRules),
        blink, blinkAuto }) };`, sandbox);
  return { T: sandbox.__T199, sandbox, store };
}
const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };
const eqJ = (a, b, m) => assert.strictEqual(
  JSON.stringify(a), JSON.stringify(b), m);
const row = (qid, score, dist, ok, cc) =>
  ({ qid, score, dist, countryOk: ok, country: "法国",
     countryCode: cc || "FR" });
const colGame = (date, cid, total, rows) =>
  ({ date, mode: "collection", collectionId: cid, total,
     n: rows.length, results: rows });
const rows10 = p => Array.from({ length: 10 }, (_, i) =>
  row(p + i, 4756, 100, true) /* scoreOf(100) */);

// --- ledger: evicted first play still proves repeat ---
{
  const today = dsOf(new Date()), old = shift(today, -30);
  // first play evicted: history holds only the replay, ledger
  // remembers 2 plays. Replay must score nothing into growth.
  const mk = (history, ledger) => boot({
    tg_rewash160: "1",
    tg_collections: JSON.stringify([{ id: "listA", name: "甲单",
      qids: ["a0", "a1"] }]),
    tg_stats02: JSON.stringify({ games: 101, streakBest: 0,
      daily: {}, history, collectionPlays: ledger }) }, "").T;
  const replay = colGame(today, "listA", 47560, rows10("a"));
  const T = mk([replay], { listA: { plays: 2, firstTotal: 31000,
    bestTotal: 47560, lastTotal: 47560 } });
  assert.strictEqual(T.VERSION, "1.9.9");
  const scan = T.histScan157();
  assert.strictEqual(scan.funnel.answered, 0,
    "evicted-first replay feeds no funnel");
  assert.strictEqual(T.growthStats().xp, 0,
    "evicted-first replay earns no XP");
  assert.strictEqual(scan.totalQ, 0, "no totalQ from replay");
  const meta = T.collectionsMeta().find(c => c.id === "listA");
  assert.deepStrictEqual(
    [meta.plays, meta.firstTotal, meta.bestTotal, meta.lastTotal],
    [2, 31000, 47560, 47560], "meta from ledger, not reset");
  // same history without ledger: first in window counts (legacy)
  const T2 = mk([replay], undefined);
  assert.strictEqual(T2.histScan157().funnel.answered, 10,
    "no ledger evidence: window first counts as before");
  const meta2 = T2.collectionsMeta().find(c => c.id === "listA");
  assert.deepStrictEqual(
    [meta2.plays, meta2.firstTotal, meta2.bestTotal],
    [1, 47560, 47560], "heal builds ledger from history");
  eqJ(T2.stats().collectionPlays.listA,
    { plays: 1, firstTotal: 47560, bestTotal: 47560,
      lastTotal: 47560 }, "healed ledger in stats");
  // first + replay both in window, ledger agrees: first counts
  const first = colGame(old, "listA", 47560, rows10("a"));
  const T3 = mk([first, replay], { listA: { plays: 2,
    firstTotal: 31000, bestTotal: 47560, lastTotal: 47560 } });
  assert.strictEqual(T3.histScan157().funnel.answered, 10,
    "true first still counts, replay does not");
  // topic lists never ledgered / never repeat
  const topic = colGame(today, "topic:urban", 47560, rows10("t"));
  const T4 = mk([topic, colGame(today, "topic:urban", 47560,
    rows10("u"))], { "topic:urban": { plays: 9, firstTotal: 1,
    bestTotal: 1, lastTotal: 1 } });
  assert.strictEqual(T4.histScan157().funnel.answered, 20,
    "topic plays always fresh");
  assert(!("topic:urban" in T4.stats().collectionPlays),
    "topic junk ledger entry dropped");
  // future play does not steal first, ledger heal ignores it
  const fut = colGame(shift(today, 3), "listA", 47560, rows10("a"));
  const T5 = mk([fut], undefined);
  assert.strictEqual(T5.histScan157().funnel.answered, 0,
    "future collection feeds nothing yet");
  assert(!T5.stats().collectionPlays.listA,
    "future play not healed into ledger");
  // junk ledger shapes gated, totals capped, best raised
  const T6 = mk([], { listA: { plays: 3, firstTotal: 999999,
      bestTotal: 5, lastTotal: -7 },
    "": { plays: 1 }, bad: { plays: 0 }, worse: "x" });
  eqJ(T6.stats().collectionPlays, {
    listA: { plays: 3, firstTotal: 50000, bestTotal: 50000,
      lastTotal: 0 } }, "ledger shape gate");
  // slimStats keeps ledger out of the meta payload
  assert.strictEqual(T.slimStats().collectionPlays, undefined,
    "ledger not shipped in meta stats");
  assert(T.stats().collectionPlays.listA, "ledger still local");
}

// --- ledger import / merge ---
{
  const today = dsOf(new Date());
  const { T } = boot({ tg_rewash160: "1" }, "");
  const imp = T.sanitizeImportedStats({ games: 5, daily: {},
    history: [colGame(today, "listB", 20000, rows10("b"))],
    collectionPlays: { listA: { plays: 4, firstTotal: 11111,
      bestTotal: 22222, lastTotal: 22222 } } });
  eqJ(imp.collectionPlays.listA,
    { plays: 4, firstTotal: 11111, bestTotal: 22222,
      lastTotal: 22222 }, "imported ledger kept");
  assert.strictEqual(imp.collectionPlays.listB.plays, 1,
    "imported history heals ledger");
  // merge import: local ledger raise-only union
  const store = { tg_rewash160: "1",
    tg_stats02: JSON.stringify({ games: 2, streakBest: 0,
      daily: {}, history: [],
      collectionPlays: { listA: { plays: 1, firstTotal: 10000,
        bestTotal: 10000, lastTotal: 10000 } } }) };
  const b = boot(store, "");
  const file = JSON.stringify({ kind: "tuxunguess-export",
    schema: 1, stats: { games: 9, streakBest: 0, daily: {},
      history: [], collectionPlays: {
        listA: { plays: 4, firstTotal: 11111, bestTotal: 22222,
          lastTotal: 22222 },
        listC: { plays: 2, firstTotal: 5000, bestTotal: 9000,
          lastTotal: 9000 } } } });
  const parsed = b.T.parseImport(file);
  assert(!parsed.error, "import parses " + parsed.error);
  // parseImport alone does not stage; applyImport uses the
  // pending slot set by the sliced path -- stage via eval
  b.sandbox.eval ? null : null;
  vm.runInContext("_pendingImport = " +
    JSON.stringify(parsed) + ";", b.sandbox);
  assert.strictEqual(b.T.applyImport("merge"), true, "merge ok");
  const led = b.T.stats().collectionPlays;
  eqJ(led.listA, { plays: 4,
    firstTotal: 11111, bestTotal: 22222, lastTotal: 22222 },
    "merge: fuller ledger owns first/last, plays rise");
  assert.strictEqual(led.listC.plays, 2, "merge: new list joins");
}

// --- recovered session rules caliber ---
{
  const { T, sandbox } = boot({ tg_rewash160: "1",
    tg_rules: JSON.stringify({ timeLimit: 60, noMove: true,
      countryOnly: false, blinkStart: false }) }, "");
  const base = { mode: "classic", queueIds: ["x1", "x2"],
    idx: 0, results: [] };
  // sprint: per-question limit dropped, qElapsed not a 2nd clock
  let s = T.sanitizeSession({ ...base, mode: "sprint",
    sprintUsed: 30, qElapsed: 45,
    qRules: { timeLimit: 60, noMove: false, countryOnly: false,
      blinkStart: false } });
  assert.strictEqual(s.qRules.timeLimit, 0, "sprint limit 0");
  assert.strictEqual(s.qElapsed, 0, "sprint qElapsed 0");
  // pending verdict countryOnly is scoring truth
  s = T.sanitizeSession({ ...base, idx: 1,
    results: [row("x1", 0, 10, null)],
    pendingJudge: { guess: [48, 2], qid: "x1", dist: 10,
      countryOnly: true },
    qRules: { timeLimit: 0, noMove: false, countryOnly: false,
      blinkStart: false } });
  assert.strictEqual(s.qRules.countryOnly, true,
    "pending countryOnly aligns snapshot");
  // moved evidence beats noMove snapshot
  s = T.sanitizeSession({ ...base, moved: true,
    qRules: { timeLimit: 0, noMove: true, countryOnly: false,
      blinkStart: false } });
  assert.strictEqual(s.qRules.noMove, false, "moved => movable");
  // recorded snapshot limit is fact: drifted elapsed caps
  s = T.sanitizeSession({ ...base, qElapsed: 9999,
    qRules: { timeLimit: 60, noMove: false, countryOnly: false,
      blinkStart: false } });
  assert.strictEqual(s.qRules.timeLimit, 60, "snapshot stands");
  assert.strictEqual(s.qElapsed, 60, "elapsed capped");
  // within limit: snapshot untouched, elapsed capped at limit
  s = T.sanitizeSession({ ...base, qElapsed: 61,
    qRules: { timeLimit: 60, noMove: false, countryOnly: false,
      blinkStart: false } });
  assert.strictEqual(s.qRules.timeLimit, 60, "limit stands");
  assert.strictEqual(s.qElapsed, 60, "elapsed capped at limit");
  // old save without snapshot: live rules + evidence gates
  s = T.sanitizeSession({ ...base, qElapsed: 95, moved: true,
    blinkFlashed: true, blink: false, blinkAuto: false });
  assert.strictEqual(s.qRules.timeLimit, 0,
    "old save: preset limit does not rewrite current question");
  assert.strictEqual(s.qRules.noMove, false, "old save moved");
  assert.strictEqual(s.qRules.blinkStart, true,
    "old save flashed evidence");
  assert.strictEqual(s.blink, true, "flashed resumes blinked");
  assert.strictEqual(s.blinkAuto, true, "auto follows snapshot");
  // blink mode caliber regardless of stored flags
  s = T.sanitizeSession({ ...base, mode: "blink",
    blink: false, blinkAuto: false });
  assert.deepStrictEqual([s.blink, s.blinkAuto], [true, true],
    "blink mode forces blink");
  // flashed + auto + blinkStart false: snapshot aligned so
  // startQuestion does not un-blink the flashed question
  s = T.sanitizeSession({ ...base, blink: true, blinkAuto: true,
    blinkFlashed: true,
    qRules: { timeLimit: 0, noMove: false, countryOnly: false,
      blinkStart: false } });
  assert.strictEqual(s.qRules.blinkStart, true,
    "flashed auto snapshot aligned");
  void sandbox;
}

// --- pending row recreation caliber (resume) ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const pick = cc => T.Q.find(q => T.qCode(q) === cc
    && T.qGeneratable(q));
  const ids = ["FR", "DE", "ES", "IT", "NL"].map(cc => pick(cc).id);
  const q1 = T.Q.find(q => q.id === ids[1]);
  T.resumeSession({ mode: "classic", queueIds: ids, idx: 1,
    qElapsed: 5, results: [row(ids[0], 1000, 100, true)],
    pendingJudge: { guess: [q1.lat, q1.lon], qid: ids[1],
      dist: 100, countryOnly: false } });
  const st = T.getState199();
  const rec = st.results.find(r => r.qid === ids[1]);
  assert(rec, "pending row recreated");
  assert.strictEqual(rec.score, T.scoreOf(100),
    "recreated row scores scoreOf(dist), not hard 0");
  assert.strictEqual(st.total, 2 * T.scoreOf(100), /* first row self-heals to scoreOf(100) too */
    "total includes recreated row");
  assert.strictEqual(rec.countryCode, "DE", "row carries code");
}

// --- rule preset caliber ---
{
  const store = { tg_rewash160: "1" };
  const { T, sandbox } = boot(store, "");
  // write gate = read gate
  T.saveRulePresets([
    { name: "  甲  ", rules: { timeLimit: 999, noMove: "yes",
      countryOnly: true, blinkStart: false, junk: 1 } },
    { name: "甲", rules: { timeLimit: 60 } },
    { name: "", rules: {} }, "junk", null,
    { name: "乙".repeat(30), rules: { timeLimit: 180,
      noMove: true, countryOnly: false, blinkStart: true } }]);
  const stored = JSON.parse(store.tg_rule_presets);
  assert.strictEqual(stored.length, 2, "dedupe+junk dropped");
  assert.strictEqual(stored[0].name, "甲", "name trimmed on write");
  eqJ(stored[0].rules, { timeLimit: 0,
    noMove: false, countryOnly: true, blinkStart: false },
    "rules sanitized on write");
  assert.strictEqual(stored[1].name.length, 24, "name capped");
  eqJ(T.rulePresets(), stored,
    "read form == stored form");
  // delete with untrimmed name still hits
  sandbox.tgDeleteRulePreset("  甲 ");
  assert.strictEqual(T.rulePresets().length, 1,
    "delete name caliber matches save/read");
  // import: junk objects no longer block valid presets
  const file = JSON.stringify({ kind: "tuxunguess-export",
    schema: 1, stats: { games: 0, daily: {}, history: [] },
    rulePresets: [{}, {}, {}, {}, {}, {},
      { name: "好预设", rules: { timeLimit: 60, noMove: true,
        countryOnly: false, blinkStart: false } }] });
  const parsed = T.parseImport(file);
  assert.strictEqual(parsed.rulePresets.length, 1,
    "valid preset behind junk imports");
  assert.strictEqual(parsed.rulePresets[0].name, "好预设");
}

assert(html.includes("collectionPlays"), "ledger in page");
console.log("PASS 199: collection ledger survives history " +
  "eviction, recovered-session rules caliber, preset caliber");
process.exit(0);
