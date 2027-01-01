// 1.10.4 regression: makeup cross-cycle caliber
// (future spends reserve held/month quota, quota month
// is yesterday's month, evicted past spends fold so
// cards never resurrect, history-only daily counts);
// collectionPlays recency eviction + date-owned
// first/last merge/heal; encounters one cap caliber
// (local read, sanitize, merge, shed, streets).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.4<'), "footer version static 1.10.4");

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
    globalThis.__T114 = { VERSION, stats, makeupInfo,
      sanitizeMakeupUsed, normalizeMakeup114,
      mergeMakeup114, sanitizeCollectionPlays199,
      healCollectionPlays199, mergeCollectionPlays199,
      collectionPrune114, collectionsMeta,
      sanitizeEncounters, sanitizeEncounterStreets,
      encountersPrune114, encounterLedger,
      sanitizeImportedStats, parseImport, applyImport,
      todayStr };`, sandbox);
  return { T: sandbox.__T114, sandbox, store };
}

const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };
const today = dsOf(new Date());
const yday = shift(today, -1), dBefore = shift(today, -2);
const statsStore = extra => ({ tg_rewash160: "1",
  tg_stats02: JSON.stringify(Object.assign(
    { games: 0, streakBest: 0, daily: {}, history: [] }, extra)) });
const dailyDays = (n, from) => { const o = {};
  for (let i = 0; i < n; i++) o[shift(from, -i)] = { total: 10000 };
  return o; };

// --- makeup: future spend reserves held + month quota ---
{
  // 14 real days = 2 cards; one future spend this month
  // (same month as yesterday unless today is the 1st:
  // then use a future date in yesterday's month is
  // impossible, so quota check uses held only there)
  const fut = shift(today, 5);
  const { T } = boot(statsStore({
    daily: dailyDays(14, dBefore),
    makeupUsed: [fut] }), "");
  assert.strictEqual(T.VERSION, "1.10.4");
  const info = T.makeupInfo(T.stats());
  assert.strictEqual(info.earned, 2);
  assert.strictEqual(info.used, 1, "future spend counts as used");
  assert.strictEqual(info.held, 1, "future spend reserves a card");
  assert(!info.usedDates.includes(fut),
    "future spend not in streak usedDates yet");
  if (fut.slice(0, 7) === yday.slice(0, 7))
    assert.strictEqual(info.monthUsed, 1,
      "future spend counts toward its month quota");
}
{
  // two future spends in yesterday's month block a third
  // (only constructible when yesterday is in this month
  // and at least 2 future days remain in it)
  const fut1 = shift(today, 1), fut2 = shift(today, 2);
  if (fut2.slice(0, 7) === yday.slice(0, 7)) {
    const { T } = boot(statsStore({
      daily: dailyDays(28, dBefore),
      makeupUsed: [fut1, fut2] }), "");
    const info = T.makeupInfo(T.stats());
    assert.strictEqual(info.monthUsed, 2);
    assert.strictEqual(info.canUse, false,
      "future spends fill the month quota, no third");
    assert(info.reason.includes("昨天所在的月份"),
      "reason names yesterday's month");
  }
}
// --- makeup: quota month is yesterday's month ---
{
  // spends in today's month do not block yesterday when
  // yesterday is last month; spends last month do.
  // Construct via direct object (makeupInfo on a plain
  // stats-shaped object reads today from the clock, so
  // this only bites on the 1st; otherwise assert the
  // same-month caliber directly).
  const { T } = boot(statsStore({
    daily: dailyDays(28, dBefore),
    makeupUsed: [shift(yday, -10), shift(yday, -20)] }), "");
  const info = T.makeupInfo(T.stats());
  const sameMonth = [shift(yday, -10), shift(yday, -20)]
    .filter(d => d.slice(0, 7) === yday.slice(0, 7)).length;
  assert.strictEqual(info.monthUsed, sameMonth,
    "quota counts yesterday's month only");
  if (sameMonth >= 2) assert.strictEqual(info.canUse, false);
}

// --- makeup: cross-month boundary, clock pinned to Mar 1 ---
{
  const fakeNow = new Date("2027-03-01T12:00:00").getTime();
  const mk = spends => {
    const daily = {};
    for (let i = 0; i < 28; i++)
      daily[shift("2027-02-27", -i)] = { total: 10000 };
    const b = boot(statsStore({ daily, makeupUsed: spends }), "");
    vm.runInContext("Date.now = () => " + fakeNow + ";",
      b.sandbox);
    return b.T.makeupInfo(b.T.stats());
  };
  // yesterday = Feb 28: two February spends fill February
  const feb = mk(["2027-02-10", "2027-02-20"]);
  assert.strictEqual(feb.date, "2027-02-28");
  assert.strictEqual(feb.monthUsed, 2,
    "quota month is yesterday's (February), not March");
  assert.strictEqual(feb.canUse, false);
  // March future spends reserve held but do not eat
  // February's quota: February makeup still allowed
  const mar = mk(["2027-03-05", "2027-03-06"]);
  assert.strictEqual(mar.monthUsed, 0,
    "March spends do not count against February quota");
  assert.strictEqual(mar.used, 2, "future spends reserve held");
  assert.strictEqual(mar.held, 2);
  assert.strictEqual(mar.canUse, true,
    "cross-month makeup allowed with February quota free");
}
// --- makeup: evicted past spends fold, card never resurrects ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const spends = [];
  for (let i = 0; i < 450; i++) spends.push(shift(today, -i - 1));
  const s = { makeupUsed: spends.slice() };
  T.normalizeMakeup114(s);
  assert.strictEqual(s.makeupUsed.length, 400, "retained cap");
  assert.strictEqual(s.makeupFolded, 50, "evicted past folds");
  assert.strictEqual(s.makeupFoldedThrough, shift(today, -401));
  assert.strictEqual(s.makeupUsed[0], shift(today, -400));
  // re-normalize is idempotent, no double fold
  T.normalizeMakeup114(s);
  assert.strictEqual(s.makeupFolded, 50);
  // a retained date at/before the fold line is not recounted
  const s2 = { makeupUsed: [shift(today, -450), yday],
    makeupFolded: 50, makeupFoldedThrough: shift(today, -401) };
  T.normalizeMakeup114(s2);
  assert.strictEqual(JSON.stringify(s2.makeupUsed), JSON.stringify([yday]));
  assert.strictEqual(s2.makeupFolded, 50);
  // far-future junk cannot crowd past spends out
  const junk = [];
  for (let i = 0; i < 500; i++) junk.push(shift(today, 1000 + i));
  const s3 = { makeupUsed: [shift(today, -30), yday].concat(junk) };
  T.normalizeMakeup114(s3);
  assert(s3.makeupUsed.includes(yday), "past spend survives junk");
  assert(s3.makeupUsed.includes(shift(today, -30)));
  assert.strictEqual(s3.makeupUsed.length, 400);
  assert.strictEqual(s3.makeupFolded, 0,
    "dropped future never folds");
  assert.strictEqual(s3.makeupUsed[2], shift(today, 1000),
    "earliest future retained first");
  // sanitize cap shares the retention caliber
  const capped = T.sanitizeMakeupUsed(
    [yday].concat(junk), 400);
  assert(capped.includes(yday), "sanitize keeps past over future");
}
// --- makeup: fold travels import + merge ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const imp = T.sanitizeImportedStats({ games: 0, daily: {},
    history: [], makeupUsed: [yday],
    makeupFolded: 50, makeupFoldedThrough: shift(today, -401) });
  assert.strictEqual(imp.makeupFolded, 50);
  assert.strictEqual(JSON.stringify(imp.makeupUsed), JSON.stringify([yday]));
  const s = { makeupUsed: [shift(today, -5)],
    makeupFolded: 10, makeupFoldedThrough: shift(today, -100) };
  T.mergeMakeup114(s, imp);
  assert.strictEqual(s.makeupFolded, 50, "fuller fold wins");
  assert(s.makeupUsed.includes(yday));
  assert(s.makeupUsed.includes(shift(today, -5)));
  assert.strictEqual(s.makeupUsed.length, 2,
    "union retained, fold not double-counted");
}

{
  // inconsistent import: fold line on yesterday must not
  // let yesterday be made up again for free
  const daily = dailyDays(28, dBefore);
  const { T } = boot(statsStore({ daily,
    makeupUsed: [], makeupFolded: 3,
    makeupFoldedThrough: yday }), "");
  const info = T.makeupInfo(T.stats());
  assert.strictEqual(info.canUse, false,
    "fold line on yesterday blocks double makeup");
  assert.strictEqual(info.used, 3, "folded spends count used");
  // future fold line is distrusted and cleared
  const s = { makeupUsed: [yday], makeupFolded: 2,
    makeupFoldedThrough: shift(today, 365) };
  T.normalizeMakeup114(s);
  assert.strictEqual(s.makeupFoldedThrough, "",
    "future fold line cleared");
  assert.strictEqual(s.makeupFolded, 2,
    "folded count still deducts held");
}
// --- makeup: history-only daily is a real day ---
{
  const hist = [];
  for (let i = 0; i < 7; i++)
    hist.push({ date: shift(dBefore, -i), mode: "daily",
      total: 10000, n: 5 });
  const { T } = boot(statsStore({ history: hist }), "");
  const info = T.makeupInfo(T.stats());
  assert.strictEqual(info.realDays, 7,
    "history-only daily days earn");
  assert.strictEqual(info.earned, 1);
  assert.strictEqual(info.canUse, true,
    "day-before proven by history keeps chain eligible");
  // yesterday played (history only): no card burned
  const b2 = boot(statsStore({ history: hist.concat([
    { date: yday, mode: "daily", total: 10000, n: 5 }]) }), "");
  const info2 = b2.T.makeupInfo(b2.T.stats());
  assert.strictEqual(info2.canUse, false);
  assert(info2.reason.includes("昨天已经打过"),
    "history-only yesterday blocks spend");
}

// --- collectionPlays: recency eviction caliber ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const led = {};
  for (let i = 0; i < 500; i++)
    led["old" + i] = { plays: 1, firstTotal: 100,
      bestTotal: 100, lastTotal: 100,
      firstDate: "2020-01-01", lastDate: "2020-01-01" };
  led.recent = { plays: 1, firstTotal: 200, bestTotal: 200,
    lastTotal: 200, firstDate: today, lastDate: today };
  const pruned = T.sanitizeCollectionPlays199(led);
  assert.strictEqual(Object.keys(pruned).length, 500);
  assert(pruned.recent, "most recently played survives cap");
  // undated legacy is oldest; dated survives over it
  const led2 = {};
  for (let i = 0; i < 500; i++)
    led2["u" + i] = { plays: 99, firstTotal: 1,
      bestTotal: 1, lastTotal: 1 };
  led2.dated = { plays: 1, firstTotal: 5, bestTotal: 5,
    lastTotal: 5, firstDate: "2021-01-01",
    lastDate: "2021-01-01" };
  const pruned2 = T.sanitizeCollectionPlays199(led2);
  assert(pruned2.dated, "dated entry beats undated legacy");
  assert.strictEqual(Object.keys(pruned2).length, 500);
  // heal into a full ledger: recent history list joins,
  // oldest legacy evicted (was dropped outright)
  const full = {};
  for (let i = 0; i < 500; i++)
    full["f" + i] = { plays: 1, firstTotal: 1,
      bestTotal: 1, lastTotal: 1, firstDate: "",
      lastDate: "" };
  const healed = T.healCollectionPlays199(full, [
    { date: today, mode: "collection",
      collectionId: "newList", total: 12345, n: 10 }], today);
  assert.strictEqual(Object.keys(healed).length, 500);
  assert(healed.newList, "healed recent list joins full ledger");
  assert.strictEqual(healed.newList.lastDate, today);
  // merge into full: imported recent joins too
  const dst = {};
  for (let i = 0; i < 500; i++)
    dst["d" + i] = { plays: 1, firstTotal: 1,
      bestTotal: 1, lastTotal: 1, firstDate: "",
      lastDate: "" };
  const merged = T.mergeCollectionPlays199(dst, {
    impList: { plays: 3, firstTotal: 7, bestTotal: 9,
      lastTotal: 9, firstDate: shift(today, -3),
      lastDate: today } });
  assert(merged.impList, "merged recent list joins full ledger");
  assert.strictEqual(Object.keys(merged).length, 500);
}
// --- collectionPlays: date-owned first/last ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  // unsorted history: first/last by date, not row order
  const healed = T.healCollectionPlays199({}, [
    { date: shift(today, -1), mode: "collection",
      collectionId: "a", total: 30000, n: 10 },
    { date: shift(today, -10), mode: "collection",
      collectionId: "a", total: 10000, n: 10 },
    { date: shift(today, -5), mode: "collection",
      collectionId: "a", total: 20000, n: 10 }], today);
  assert.strictEqual(healed.a.plays, 3);
  assert.strictEqual(healed.a.firstTotal, 10000,
    "earliest date owns first");
  assert.strictEqual(healed.a.firstDate, shift(today, -10));
  assert.strictEqual(healed.a.lastTotal, 30000,
    "latest date owns last");
  assert.strictEqual(healed.a.lastDate, shift(today, -1));
  // merge: earlier first / later last win over more plays
  const dst = { a: { plays: 9, firstTotal: 11111,
    bestTotal: 40000, lastTotal: 22222,
    firstDate: shift(today, -20),
    lastDate: shift(today, -2) } };
  const merged = T.mergeCollectionPlays199(dst, {
    a: { plays: 2, firstTotal: 9999, bestTotal: 15000,
      lastTotal: 33333, firstDate: shift(today, -30),
      lastDate: shift(today, -1) } });
  assert.strictEqual(merged.a.plays, 9, "plays raise-only");
  assert.strictEqual(merged.a.firstTotal, 9999,
    "earlier firstDate owns first despite fewer plays");
  assert.strictEqual(merged.a.lastTotal, 33333,
    "later lastDate owns last despite fewer plays");
  assert.strictEqual(merged.a.bestTotal, 40000);
  // equal undated merge keeps local last (heal would not)
  const dst2 = { a: { plays: 2, firstTotal: 1,
    bestTotal: 5, lastTotal: 5, firstDate: "",
    lastDate: "" } };
  const merged2 = T.mergeCollectionPlays199(dst2, {
    a: { plays: 2, firstTotal: 2, bestTotal: 6,
      lastTotal: 6, firstDate: "", lastDate: "" } });
  assert.strictEqual(merged2.a.lastTotal, 5,
    "equal undated import does not overwrite last");
  assert.strictEqual(merged2.a.bestTotal, 6);
}

// --- encounters: one cap caliber ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const counts = {};
  for (let i = 0; i < 2000; i++) counts["e" + i] = [1, 1000 + i];
  counts.hot = [50, 500];       // oldest, most met
  counts.cold = [1, 500];       // same clock, met once
  const dropped = T.encountersPrune114(counts, 2000);
  assert.strictEqual(dropped, 2);
  assert.strictEqual(Object.keys(counts).length, 2000);
  assert(!counts.cold, "same-clock lowest count evicted first");
  assert(!counts.hot || !counts.e0,
    "then next oldest evicted");
  // keepId never shed
  const c2 = { keep: [1, 1], a: [1, 2], b: [1, 3] };
  T.encountersPrune114(c2, 2, "keep");
  assert(c2.keep && c2.b && !c2.a, "just-met id kept");
  // sanitize: entries past the old 4000 scan still seen,
  // cap keeps newest
  const big = {};
  for (let i = 0; i < 5000; i++) big["s" + i] = [1, i];
  const san = T.sanitizeEncounters(big);
  assert.strictEqual(Object.keys(san).length, 2000);
  assert(san.s4999, "newest past old scan bound survives");
  assert(!san.s0, "oldest evicted");
  // streets sanitize evicts oldest at, not first inserted
  const streets = [];
  for (let i = 0; i < 4001; i++)
    streets.push({ id: "st" + i, seq: "", lat: 1, lon: 2,
      at: 4001 - i }); // newest first in array
  const sanSt = T.sanitizeEncounterStreets(streets);
  assert.strictEqual(sanSt.length, 4000);
  assert(sanSt.some(x => x.id === "st0"),
    "newest street survives unsorted sanitize");
  assert(!sanSt.some(x => x.id === "st4000"),
    "oldest street evicted");
  assert.strictEqual(sanSt[sanSt.length - 1].id, "st0",
    "streets returned oldest-first");
}
// --- encounters: local drift capped on read ---
{
  const counts = {};
  for (let i = 0; i < 3000; i++) counts["l" + i] = [1, i];
  const { T } = boot({ tg_rewash160: "1",
    tg_encounters: JSON.stringify({ v: 1, counts }) }, "");
  const led = T.encounterLedger().counts;
  assert.strictEqual(Object.keys(led).length, 2000,
    "local ledger capped at 2000 on read");
  assert(led.l2999 && !led.l0, "newest kept, oldest evicted");
}
// --- encounters merge: cap + dropped caliber ---
{
  const local = {};
  for (let i = 0; i < 2000; i++) local["m" + i] = [1, 10000 + i];
  const b = boot({ tg_rewash160: "1",
    tg_stats02: JSON.stringify({ games: 0, streakBest: 0,
      daily: {}, history: [] }),
    tg_encounters: JSON.stringify({ v: 1, counts: local }) }, "");
  const impEnc = { fresh1: [3, 99999], m5: [7, 5] };
  const file = JSON.stringify({ kind: "tuxunguess-export",
    schema: 1, stats: { games: 0, daily: {}, history: [] },
    encounters: impEnc });
  const parsed = b.T.parseImport(file);
  assert(!parsed.error, "import parses");
  vm.runInContext("_pendingImport = " +
    JSON.stringify(parsed) + ";", b.sandbox);
  assert.strictEqual(b.T.applyImport("merge"), true);
  const led = b.T.encounterLedger().counts;
  assert.strictEqual(Object.keys(led).length, 2000,
    "merged ledger capped at 2000");
  assert(led.fresh1, "imported newest survives merge cap");
  assert.strictEqual(led.m5[0], 7,
    "per-image count max on merge");
  assert.strictEqual(led.m5[1], 10005,
    "per-image last-met max on merge");
  assert(!led.m0, "oldest local evicted by merge cap");
}

console.log("PASS 1104: makeup cross-cycle fold/reserve, " +
  "collectionPlays recency merge, encounters cap caliber");
process.exit(0);
