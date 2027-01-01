// 1.10.1 regression: growth evidence ledger (XP/level,
// achievements, records, funnel, country rate/avg distance,
// best country, daily days/makeup) survives history/daily
// eviction; booking/heal/merge raise-only, never double.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.2<'), "footer version static 1.10.2");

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
    globalThis.__T112 = { VERSION, stats, histScan157,
      growthStats, makeupInfo, useMakeupCard, periodTasks,
      monthlyReport, sanitizeImportedStats, parseImport,
      applyImport, slimStats, bookGrowth111,
      sanitizeGrowth111, bookPeriod112, sanitizePeriod112,
      mergePeriod112, weekStart112, todayStr };`, sandbox);
  return { T: sandbox.__T112, sandbox, store };
}
const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };
const eqJ=(a,b,m)=>assert.strictEqual(JSON.stringify(a),JSON.stringify(b),m);
const today = dsOf(new Date()), old = shift(today, -60);
const wrongRow = (qid, cc) => ({ qid, score: 0, dist: 9000,
  countryOk: false, country: cc === "DE" ? "德国" : "法国",
  countryCode: cc || "FR" });
const goodRow = (qid, cc) => ({ qid, score: 4756, dist: 100,
  countryOk: true, country: cc === "DE" ? "德国" : "法国",
  countryCode: cc || "FR" });
const game = (date, mode, rows) => ({ date, mode,
  total: rows.reduce((a, r) => a + r.score, 0),
  n: rows.length, results: rows });
const statsStore = extra => ({ tg_rewash160: "1",
  tg_stats02: JSON.stringify(Object.assign(
    { games: 1, streakBest: 0, daily: {}, history: [] }, extra)) });


const month = today.slice(0, 7);
const weekStartOf = ds => { const d = new Date(ds + "T00:00:00");
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dsOf(d); };
const weekStart = weekStartOf(today);
const fiveGood = p => [goodRow(p+"1"), goodRow(p+"2","DE"),
  goodRow(p+"3"), goodRow(p+"4"), goodRow(p+"5")];

// --- in-period eviction: ledger carries tasks + monthly ---
{
  const { T } = boot(statsStore({
    history: [game(today, "classic", fiveGood("n"))],
    periodLedger: {
      days: { [today]: { games: 120, score: 900000, qs: 600,
        okCountries: ["FR","DE","ES"],
        seenQids: Array.from({length:128},(_,i)=>"d"+i),
        seenOverflow: 472 } },
      weeks: { [weekStart]: { games: 300, score: 2000000,
        qs: 1500, okCountries: ["FR","DE","ES","IT"],
        seenQids: ["w1"], seenOverflow: 0 } },
      months: { [month]: { games: 150, questions: 750,
        score: 3000000, scoreQs: 750,
        countries: { FR: { name: "法国", n: 400 },
          DE: { name: "德国", n: 350 } } } } } }), "");
  assert.strictEqual(T.VERSION, "1.10.2");
  const scan = T.histScan157();
  assert.strictEqual(scan.taskDay.games, 120,
    "day task games survive eviction");
  assert.strictEqual(scan.taskDay.qs, 600);
  assert.strictEqual(scan.taskDay.score, 900000);
  assert.strictEqual(scan.taskDay.okCountries, 3);
  assert.strictEqual(scan.taskDay.seenQ, 600,
    "seen stored+overflow");
  assert.strictEqual(scan.taskWeek.games, 300);
  assert.strictEqual(scan.taskWeek.qs, 1500);
  const mon = T.monthlyReport();
  assert.strictEqual(mon.month, month);
  assert.strictEqual(mon.games, 150, "monthly games survive");
  assert.strictEqual(mon.questions, 750);
  assert.strictEqual(mon.avg, 4000, "monthly avg from pair");
  assert.strictEqual(mon.topCountry, "法国");
  assert.strictEqual(mon.topN, 400);
  assert.strictEqual(T.slimStats().periodLedger, undefined,
    "period ledger not shipped in meta stats");
  assert(T.stats().periodLedger, "period ledger still local");
  // rescan: heal is max/union, never sums the window again
  const scan2 = T.histScan157();
  assert.strictEqual(scan2.monthly.questions, 750,
    "heal does not double monthly");
  assert.strictEqual(scan2.taskDay.qs, 600,
    "heal does not double tasks");
}

// --- legacy heal from window, then eviction; no double ---
{
  const { T } = boot(statsStore({
    history: [game(today, "classic", fiveGood("g"))] }), "");
  const mon1 = T.monthlyReport(), scan1 = T.histScan157();
  assert.strictEqual(mon1.games, 1);
  assert.strictEqual(mon1.questions, 5);
  assert.strictEqual(scan1.taskDay.games, 1);
  assert.strictEqual(scan1.taskDay.qs, 5);
  const led = JSON.parse(JSON.stringify(T.stats().periodLedger));
  assert(led.months[month], "heal books current month");
  assert(led.days[today] && led.weeks[weekStart],
    "heal books day+week");
  const b2 = boot(statsStore({ history: [], periodLedger: led }), "");
  assert.strictEqual(b2.T.monthlyReport().questions, 5,
    "healed monthly survives eviction");
  assert.strictEqual(b2.T.histScan157().taskDay.qs, 5,
    "healed task survives eviction");
  assert.strictEqual(b2.T.monthlyReport().topCountry, "法国");
}

// --- booking gates + caliber ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const s = { periodLedger: undefined };
  const rows = fiveGood("b");
  rows[4] = Object.assign({}, rows[4],
    { countryOnly: true, score: 5000 });
  T.bookPeriod112(s, "classic", today, rows, false);
  const led = s.periodLedger;
  assert.strictEqual(led.days[today].games, 1);
  assert.strictEqual(led.days[today].qs, 5);
  assert.strictEqual(led.days[today].score, 4756 * 4,
    "countryOnly score excluded from task score");
  assert.strictEqual(led.months[month].questions, 5);
  assert.strictEqual(led.months[month].scoreQs, 4,
    "countryOnly excluded from monthly avg count");
  assert.strictEqual(led.months[month].countries.FR.n, 4,
    "countryOnly still counts monthly country");
  assert(led.days[today].okCountries.includes("FR"),
    "countryOnly ok still counts task country");
  // practice / repeat / future / junk / dateless book nothing
  T.bookPeriod112(s, "practice", today, rows, false);
  T.bookPeriod112(s, "collection", today, rows, true);
  T.bookPeriod112(s, "classic", shift(today, 3), rows, false);
  T.bookPeriod112(s, "瞎写", today, rows, false);
  T.bookPeriod112(s, "classic", "", rows, false);
  assert.strictEqual(s.periodLedger.days[today].qs, 5,
    "gated bookings add nothing");
  assert.strictEqual(s.periodLedger.months[month].questions, 5);
  // a game dated yesterday books into yesterday's day entry
  // (daily finished after midnight / month boundary)
  const y = shift(today, -1);
  T.bookPeriod112(s, "daily", y, fiveGood("y"), false);
  assert.strictEqual(s.periodLedger.days[y].games, 1,
    "yesterday game books to yesterday");
  assert(s.periodLedger.months[y.slice(0,7)],
    "yesterday game books to its month");
  // short game: questions count, games lane does not
  const s2 = { periodLedger: undefined };
  T.bookPeriod112(s2, "random", today, [goodRow("r1")], false);
  assert.strictEqual(s2.periodLedger.days[today].games, 0);
  assert.strictEqual(s2.periodLedger.days[today].qs, 1);
  assert.strictEqual(s2.periodLedger.months[month].games, 0);
  assert.strictEqual(s2.periodLedger.months[month].questions, 1);
}

// --- shape gate + pruning ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const junk = T.sanitizePeriod112({
    days: { [today]: { games: 1e9, score: 1e12, qs: 2,
        okCountries: ["FR","FR",""], seenQids: ["a","a",""],
        seenOverflow: -3 },
      "2026-02-31": { games: 1, qs: 5 },
      [shift(today,-1)]: { games: 0, qs: 0 } },
    weeks: { [weekStart]: { games: 2, qs: 10, score: 999999 },
      [shift(weekStart, 1)]: { games: 9, qs: 45 } },
    months: { [month]: { games: 3, questions: 10,
        score: 1e12, scoreQs: 99,
        countries: { FR: { name: "法国", n: 5 },
          DE: { name: "德国", n: 0 } } },
      "2027-13": { games: 1, questions: 5 },
      "junk": { games: 1, questions: 5 } } });
  assert.strictEqual(junk.days[today].games, 1000000);
  assert.strictEqual(junk.days[today].score, 10000,
    "task score capped by qs*5000");
  eqJ(junk.days[today].okCountries, ["FR"]);
  eqJ(junk.days[today].seenQids, ["a"]);
  assert(!junk.days["2026-02-31"], "fake day dropped");
  assert(!junk.days[shift(today,-1)], "empty day dropped");
  assert(junk.weeks[weekStart], "Monday week kept");
  assert(!junk.weeks[shift(weekStart,1)],
    "non-Monday week key dropped");
  assert.strictEqual(junk.months[month].scoreQs, 10,
    "scoreQs capped by questions");
  assert.strictEqual(junk.months[month].score, 50000,
    "monthly score capped by scoreQs*5000");
  assert(!junk.months[month].countries.DE,
    "zero-n country dropped");
  assert(!junk.months["2027-13"] && !junk.months.junk,
    "junk months dropped");
  // pruning keeps the latest periods only
  const many = { days: {}, weeks: {}, months: {} };
  for (let i = 0; i < 20; i++)
    many.days[shift(today, -i)] = { games: 1, qs: 5 };
  for (let i = 0; i < 12; i++)
    many.weeks[shift(weekStart, -7 * i)] = { games: 1, qs: 5 };
  for (let i = 0; i < 20; i++) {
    const totalMo = (+today.slice(0,4)) * 12
      + (+today.slice(5,7)) - 1 - i;
    const mk = Math.floor(totalMo / 12) + "-"
      + String(totalMo % 12 + 1).padStart(2, "0");
    many.months[mk] = { games: 1, questions: 5 };
  }
  const pruned = T.sanitizePeriod112(many);
  assert.strictEqual(Object.keys(pruned.days).length, 14);
  assert(pruned.days[today], "latest day kept");
  assert.strictEqual(Object.keys(pruned.weeks).length, 8);
  assert(pruned.weeks[weekStart], "latest week kept");
  assert.strictEqual(Object.keys(pruned.months).length, 13);
  assert(pruned.months[month], "latest month kept");
}

// --- import / merge raise-only ---
{
  const { T, sandbox } = boot(statsStore({
    periodLedger: {
      days: { [today]: { games: 10, score: 150000, qs: 50,
        okCountries: ["FR"], seenQids: ["a","b"],
        seenOverflow: 0 } },
      months: { [month]: { games: 10, questions: 50,
        score: 200000, scoreQs: 50,
        countries: { FR: { name: "法国", n: 30 } } } } } }), "");
  const imp = T.sanitizeImportedStats({ games: 1, daily: {},
    history: [], periodLedger: {
      days: { [today]: { games: 8, score: 300000, qs: 40,
        okCountries: ["DE"], seenQids: ["b","c"],
        seenOverflow: 7 } },
      months: { [month]: { games: 8, questions: 40,
        score: 190000, scoreQs: 40,
        countries: { FR: { name: "法国", n: 20 },
          DE: { name: "德国", n: 35 } } } } } });
  assert(imp.periodLedger.months[month],
    "imported period ledger kept");
  const file = JSON.stringify({ kind: "tuxunguess-export",
    schema: 1, stats: { games: 1, daily: {}, history: [],
      periodLedger: imp.periodLedger } });
  const parsed = T.parseImport(file);
  assert(!parsed.error, "import parses");
  vm.runInContext("_pendingImport = " +
    JSON.stringify(parsed) + ";", sandbox);
  assert.strictEqual(T.applyImport("merge"), true, "merge ok");
  const led = T.stats().periodLedger;
  assert.strictEqual(led.months[month].questions, 50,
    "merge monthly fuller side wins, never sums");
  assert.strictEqual(led.months[month].score, 200000,
    "merge monthly score pair stays with fuller side");
  assert.strictEqual(led.months[month].countries.FR.n, 30,
    "merge country raise-only");
  assert.strictEqual(led.months[month].countries.DE.n, 35,
    "merge country union");
  assert.strictEqual(led.days[today].qs, 50,
    "merge task qs raise-only");
  assert.strictEqual(led.days[today].score, 200000,
    "merge task score raises (imported side capped by its qs)");
  eqJ([...led.days[today].seenQids].sort(), ["a","b","c"],
    "merge seen union");
  assert.strictEqual(led.days[today].seenOverflow, 7);
  eqJ([...led.days[today].okCountries].sort(), ["DE","FR"],
    "merge ok countries union");
}

// --- current daily streak anchor ---
{
  // run longer than the 800 retained dates
  const dates = Array.from({length: 800},
    (_, i) => shift(today, -799 + i));
  const { T } = boot(statsStore({
    growthLedger: { dailyDates: dates, dailyFolded: 200,
      dailyFoldedThrough: shift(today, -800),
      dailyBestRun: 1000, dailyRunEnd: today,
      dailyRunLen: 1000 } }), "");
  const g = T.growthStats();
  assert.strictEqual(g.dailyStreak, 1000,
    "current run survives 800-date fold, got " + g.dailyStreak);
  assert.strictEqual(g.dailyStreakBest, 1000);
  assert.strictEqual(g.dailyDays, 1000,
    "daily days folded+retained, no double count");
}
{
  // every retained date lost: anchor ending yesterday lives
  const { T } = boot(statsStore({
    growthLedger: { dailyDates: [], dailyRunEnd: shift(today,-1),
      dailyRunLen: 365, dailyBestRun: 365 } }), "");
  const g = T.growthStats();
  assert.strictEqual(g.dailyStreak, 365,
    "anchor alone keeps current run");
  assert.strictEqual(g.dailyStreakBest, 365);
}
{
  // broken chain: anchor never revives a dead run
  const { T } = boot(statsStore({
    daily: { [today]: { total: 10000 } },
    growthLedger: { dailyDates: [today],
      dailyRunEnd: shift(today,-5), dailyRunLen: 900,
      dailyBestRun: 900 } }), "");
  const g = T.growthStats();
  assert.strictEqual(g.dailyStreak, 1,
    "broken chain reads the new run only");
  assert.strictEqual(g.dailyStreakBest, 900,
    "best run still survives");
}
{
  // future anchor does not count yet
  const { T } = boot(statsStore({
    growthLedger: { dailyDates: [],
      dailyRunEnd: shift(today, 3), dailyRunLen: 50 } }), "");
  assert.strictEqual(T.growthStats().dailyStreak, 0,
    "future anchor not current");
}
{
  // booking today's daily extends yesterday's anchor whole
  const { T } = boot({ tg_rewash160: "1" }, "");
  const s = { daily: {}, makeupUsed: [],
    growthLedger: { dailyDates: [shift(today,-1)],
      dailyRunEnd: shift(today,-1), dailyRunLen: 999,
      dailyBestRun: 999 } };
  T.bookGrowth111(s, "daily", today, fiveGood("d"), 20000,
    false, true);
  assert.strictEqual(s.growthLedger.dailyRunEnd, today);
  assert.strictEqual(s.growthLedger.dailyRunLen, 1000,
    "booking extends anchor past the fold");
  assert.strictEqual(s.growthLedger.dailyBestRun, 1000);
  // a gap day resets the anchored run at booking
  const s2 = { daily: {}, makeupUsed: [],
    growthLedger: { dailyDates: [shift(today,-3)],
      dailyRunEnd: shift(today,-3), dailyRunLen: 50 } };
  T.bookGrowth111(s2, "daily", today, fiveGood("e"), 20000,
    false, true);
  assert.strictEqual(s2.growthLedger.dailyRunLen, 1,
    "gap resets anchored run");
}

// --- makeup eligibility reads ledger dates; spend anchors ---
{
  const dates = Array.from({length: 7},
    (_, i) => shift(today, -8 + i)); // -8..-2, yesterday missing
  const { T } = boot(statsStore({
    growthLedger: { dailyDates: dates } }), "");
  const info = T.makeupInfo();
  assert.strictEqual(info.canUse, true,
    "day-before in ledger keeps makeup eligible: " + info.reason);
  assert.strictEqual(info.held, 1, "earned from ledger days");
  assert.strictEqual(T.useMakeupCard(), true, "spend ok");
  eqJ(T.stats().makeupUsed, [shift(today,-1)]);
  assert.strictEqual(T.stats().growthLedger.dailyRunEnd,
    shift(today,-1), "makeup anchors run end");
  assert.strictEqual(T.stats().growthLedger.dailyRunLen, 8,
    "makeup anchors bridged run length");
  assert.strictEqual(T.growthStats().dailyStreak, 8,
    "current run includes makeup day");
}
{
  // yesterday played but only in the ledger: no card burn
  const dates = Array.from({length: 7},
    (_, i) => shift(today, -7 + i)); // -7..-1 incl yesterday
  const { T } = boot(statsStore({
    growthLedger: { dailyDates: dates } }), "");
  const info = T.makeupInfo();
  assert.strictEqual(info.canUse, false,
    "ledger yesterday blocks makeup burn");
  assert(info.reason.includes("已经打过"),
    "reason says already played: " + info.reason);
}

console.log("PASS 1102: period ledger survives in-period " +
  "eviction, current-streak anchor survives fold/loss");
process.exit(0);
