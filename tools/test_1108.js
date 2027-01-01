// 1.10.8 regression: encounter future timestamps park
// (counts fut lane, streets due-only gate/index, caps
// future fills leftover, merge due beats future, fold
// on arrival); remaining stats ledgers parse retain 2x
// + drop counting (collectionPlays/wrongAtlas/growth/
// period, merge duplicates land, overwrite caps
// reported); dailyBestRun raised by a future run parks
// in dailyBestRunFut until the anchor arrives.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.8<'), "footer version static 1.10.8");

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
    globalThis.__T114 = { VERSION, stats,
      parseImport, applyImport, todayStr,
      encounterLedger, encounteredStreets,
      sanitizeCollectionPlays199, mergeCollectionPlays199,
      sanitizeWrongAtlas110, mergeWrongAtlas110,
      sanitizeGrowth111, mergeGrowth111,
      sanitizePeriod112, mergePeriod112,
      encounterCount, freshStreet, nearEncounteredStreet,
      sanitizeEncounters, sanitizeEncounterStreets,
      bookDailyRun112, growthStats,
      setPending115: v => { _pendingImport = v; } };`, sandbox);
  return { T: sandbox.__T114, sandbox, store };
}


const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };
const today = dsOf(new Date());
const exportFile = extra => JSON.stringify(Object.assign(
  { kind: "tuxunguess-export", schema: 1,
    stats: { games: 0, streakBest: 0, daily: {}, history: [] } }, extra));
const droppedOf = b => { const ev = [];
  b.sandbox.TGNative.onEvent = s => ev.push(JSON.parse(s));
  return () => ev.find(e => e.type === "importDone").dropped; };
const FUT = Date.now() + 30 * 86400000, PAST = Date.now() - 86400000;

// --- encounter counts: future parks in fut lane ---
{
  const b = boot({ tg_rewash160: "1", tg_encounters: JSON.stringify(
    { v: 1, counts: { qFut: [5, FUT], qDue: [2, PAST],
      qMix: [1, PAST, 7, FUT], qArr: [0, 0, 3, PAST] } }) }, "");
  assert.strictEqual(b.T.VERSION, "1.10.8");
  assert.strictEqual(b.T.encounterCount("qFut"), 0, "future count not due");
  assert.strictEqual(b.T.encounterCount("qDue"), 2);
  assert.strictEqual(b.T.encounterCount("qMix"), 1, "due lane only");
  assert.strictEqual(b.T.encounterCount("qArr"), 3, "arrived fut folds");
  const counts = b.T.encounterLedger().counts;
  assert.strictEqual(JSON.stringify(counts.qFut), JSON.stringify([0, 0, 5, FUT]), "fut lane stored");
  assert.strictEqual(JSON.stringify(counts.qArr), JSON.stringify([3, PAST]), "folded lane trimmed");
  // cap: 2000 future never evict real encounters
  const many = {};
  for (let i = 0; i < 2000; i++) many["f" + i] = [1, FUT + i];
  for (let i = 0; i < 2000; i++) many["d" + i] = [1, PAST - i];
  const imp = b.T.parseImport(exportFile({ encounters: many }));
  assert.strictEqual(Object.keys(imp.encounters).length, 4000, "retain");
  const b2 = boot({ tg_rewash160: "1" }, "");
  const dropped2 = droppedOf(b2);
  b2.T.setPending115(imp); b2.T.applyImport("overwrite", false);
  const stored = JSON.parse(b2.store.tg_encounters).counts;
  assert.strictEqual(Object.keys(stored).length, 2000);
  assert(stored.d0 && stored.d1999, "all due kept, future evicted first");
  assert(!stored.f0, "future fills only leftover room");
  assert.strictEqual(dropped2(), 2000, "overwrite excess reported");
  // merge: due beats future, lanes apart
  const b3 = boot({ tg_rewash160: "1", tg_encounters: JSON.stringify(
    { v: 1, counts: { q1: [2, PAST], q2: [0, 0, 9, FUT] } }) }, "");
  b3.T.setPending115(b3.T.parseImport(exportFile(
    { encounters: { q1: [5, FUT], q2: [1, PAST] } })));
  b3.T.applyImport("merge", false);
  assert.strictEqual(b3.T.encounterCount("q1"), 2,
    "future count does not inflate due");
  assert.strictEqual(b3.T.encounterLedger().counts.q1[2], 5, "fut merged");
  assert.strictEqual(b3.T.encounterLedger().counts.q1[1], PAST,
    "future clock does not own due last-met");
  assert.strictEqual(b3.T.encounterCount("q2"), 1, "due evidence lands");
  assert.strictEqual(b3.T.encounterLedger().counts.q2[2], 9);
}
// --- encounter streets: future blocks nothing, caps leftover ---
{
  const street = (id, at, lat) => ({ id, seq: "seq" + id, lat: lat || 1, lon: 2, at });
  const b = boot({ tg_rewash160: "1", tg_encounter_streets: JSON.stringify(
    [street("fut", FUT), street("due", PAST, 10)]) }, "");
  assert.strictEqual(b.T.nearEncounteredStreet(
    { id: "fut", seq: "seqfut", lat: 1, lon: 2 }), false,
    "future street blocks nothing yet");
  assert.strictEqual(b.T.nearEncounteredStreet(
    { id: "due", seq: "", lat: 50, lon: 50 }), true, "due street blocks");
  assert.strictEqual(b.T.freshStreet(
    { id: "fut", seq: "seqfut", lat: 1, lon: 2 }), true, "fresh again");
  // sanitize dedupe: due beats future per id either order
  const s1 = b.T.sanitizeEncounterStreets(
    [street("x", PAST, 3), street("x", FUT, 9)]);
  assert.strictEqual(s1[0].lat, 3, "due row wins (due first)");
  const s2 = b.T.sanitizeEncounterStreets(
    [street("x", FUT, 9), street("x", PAST, 3)]);
  assert.strictEqual(s2[0].lat, 3, "due row wins (future first)");
  // cap: future fills leftover, earliest first
  const many = [];
  for (let i = 0; i < 4000; i++) many.push(street("f" + i, FUT + i));
  for (let i = 0; i < 4000; i++) many.push(street("d" + i, PAST - i, 5));
  const drop = { n: 0 };
  const capped = b.T.sanitizeEncounterStreets(many, 4000, drop);
  assert.strictEqual(capped.length, 4000);
  assert(capped.every(x => x.at <= Date.now()), "due kept whole");
  assert.strictEqual(drop.n, 4000, "future excess counted");
}
// --- remaining ledgers: parse retain 2x + counting ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  // collectionPlays retain 1000, parse excess counted
  const coll = {};
  for (let i = 0; i < 1200; i++) coll["c" + i] = { plays: 1,
    firstTotal: 1, bestTotal: 1, lastTotal: 1,
    firstDate: shift(today, -1), lastDate: shift(today, -1) };
  const drop1 = { n: 0 };
  const led = b.T.sanitizeCollectionPlays199(coll, 2, drop1);
  assert.strictEqual(Object.keys(led).length, 1000, "coll retain 1000");
  assert.strictEqual(drop1.n, 200, "coll parse excess counted");
  const drop1m = { n: 0 };
  const merged = b.T.mergeCollectionPlays199({}, led, drop1m);
  assert.strictEqual(Object.keys(merged).length, 500, "coll final cap");
  assert.strictEqual(drop1m.n, 500, "coll merge excess counted");
  // wrongAtlas retain wrong/cleared 400, atlas 600
  const wrong = [], cleared = [], atlas = {};
  for (let i = 0; i < 500; i++) wrong.push({ qid: "w" + i,
    country: "X", type: "低分", score: 1, dist: null,
    date: shift(today, -1), mode: "classic" });
  for (let i = 0; i < 500; i++) cleared.push(
    { qid: "k" + i, date: shift(today, -1) });
  for (let i = 0; i < 700; i++) atlas["A" + i] =
    { country: "A" + i, seen: i + 1, ok: 0 };
  const drop2 = { n: 0 };
  const wa = b.T.sanitizeWrongAtlas110(
    { wrong, cleared, atlas }, 2, drop2);
  assert.strictEqual(wa.wrong.length, 400, "wrong retain 400");
  assert.strictEqual(wa.cleared.length, 400, "cleared retain 400");
  assert.strictEqual(Object.keys(wa.atlas).length, 600, "atlas retain 600");
  assert.strictEqual(drop2.n, 100 + 100 + 100, "wrong parse excess counted");
  assert(wa.atlas.A699, "fullest atlas retained");
  const drop2m = { n: 0 };
  const waM = b.T.mergeWrongAtlas110(
    { wrong: [], cleared: [], atlas: {} }, wa, drop2m);
  assert.strictEqual(waM.wrong.length, 200, "wrong final cap");
  assert.strictEqual(Object.keys(waM.atlas).length, 300, "atlas final cap");
  assert.strictEqual(drop2m.n, 200 + 200 + 300, "wrong merge excess counted");
  // growth retain seen1000/ok600/country600, seen excess -> overflow
  const seen = [], okC = [], rows = {};
  for (let i = 0; i < 1500; i++) seen.push("s" + i);
  for (let i = 0; i < 700; i++) okC.push("C" + i);
  for (let i = 0; i < 700; i++) rows["R" + i] =
    { n: i + 1, sum: 0, name: "R" + i };
  const drop3 = { n: 0 };
  const g = b.T.sanitizeGrowth111(
    { seenQids: seen, okCountries: okC, countryRows: rows }, 2, drop3);
  assert.strictEqual(g.seenQids.length, 1000, "seen retain 1000");
  assert.strictEqual(g.seenOverflow, 500, "seen excess folds to overflow");
  assert.strictEqual(g.okCountries.length, 600, "ok retain 600");
  assert.strictEqual(Object.keys(g.countryRows).length, 600,
    "country retain 600");
  assert(g.countryRows.R699, "fullest country rows retained");
  assert.strictEqual(drop3.n, 100 + 100, "growth parse excess counted");
  const drop3m = { n: 0 };
  const gM = b.T.mergeGrowth111({}, g, drop3m);
  assert.strictEqual(gM.seenQids.length, 500, "seen final cap");
  assert(gM.seenOverflow >= 500, "overflow survives merge");
  assert.strictEqual(gM.okCountries.length, 300, "ok final cap");
  assert.strictEqual(Object.keys(gM.countryRows).length, 300,
    "country final cap");
  assert.strictEqual(drop3m.n, 300 + 300, "growth merge excess counted");
  // period retain days28/weeks16/months26 + inner sets
  const days = {}, months = {};
  for (let i = 0; i < 40; i++) days[shift(today, -i)] =
    { games: 1, score: 0, qs: 5, okCountries: [], seenQids: [],
      seenOverflow: 0 };
  for (let i = 0; i < 30; i++) {
    const ym = (+today.slice(0, 4)) * 12 + (+today.slice(5, 7)) - 1 - i;
    const mk = Math.floor(ym / 12) + "-" +
      String(ym % 12 + 1).padStart(2, "0");
    months[mk] = { games: 1, questions: 5,
      score: 0, scoreQs: 0, countries: {} }; }
  const drop4 = { n: 0 };
  const per = b.T.sanitizePeriod112({ days, weeks: {}, months }, 2, drop4);
  assert.strictEqual(Object.keys(per.days).length, 28, "days retain 28");
  assert.strictEqual(Object.keys(per.months).length, 26, "months retain 26");
  assert.strictEqual(drop4.n, 12 + 4, "period parse excess counted");
  assert(per.days[today], "today retained");
  const drop4m = { n: 0 };
  const perM = b.T.mergePeriod112({}, per, drop4m);
  assert.strictEqual(Object.keys(perM.days).length, 14, "days final cap");
  assert.strictEqual(Object.keys(perM.months).length, 13, "months final cap");
  assert.strictEqual(drop4m.n, 14 + 13, "period merge excess counted");
  // import wiring: parse drops + overwrite final caps reported
  const stats = { games: 0, streakBest: 0, daily: {}, history: [],
    collectionPlays: coll, wrongAtlas: { wrong, cleared, atlas },
    growthLedger: { seenQids: seen, okCountries: okC, countryRows: rows },
    periodLedger: { days, weeks: {}, months } };
  const imp = b.T.parseImport(exportFile({ stats }));
  assert.strictEqual(imp.parseDropped115,
    200 + 300 + 200 + 16, "import parse drops summed");
  const b2 = boot({ tg_rewash160: "1" }, "");
  const dropped2 = droppedOf(b2);
  b2.T.setPending115(b2.T.parseImport(exportFile({ stats })));
  b2.T.applyImport("overwrite", false);
  const stored = JSON.parse(b2.store.tg_stats02);
  assert.strictEqual(Object.keys(stored.collectionPlays).length, 500);
  assert.strictEqual(stored.wrongAtlas.wrong.length, 200);
  assert.strictEqual(stored.growthLedger.seenQids.length, 500);
  assert.strictEqual(Object.keys(stored.periodLedger.days).length, 14);
  assert(dropped2() > imp.parseDropped115,
    "overwrite final-cap excess reported on top of parse drops");
  // merge wiring: duplicates in file do not waste retain slots
  const localColl = {};
  for (let i = 0; i < 500; i++) localColl["c" + i] = coll["c" + i];
  const b3 = boot({ tg_rewash160: "1", tg_stats02: JSON.stringify(
    { games: 0, streakBest: 0, daily: {}, history: [],
      collectionPlays: localColl }) }, "");
  const fileColl = {};
  for (let i = 0; i < 700; i++) fileColl["c" + i] = coll["c" + i];
  b3.T.setPending115(b3.T.parseImport(exportFile({ stats:
    { games: 0, streakBest: 0, daily: {}, history: [],
      collectionPlays: fileColl } })));
  b3.T.applyImport("merge", false);
  const mergedColl = JSON.parse(b3.store.tg_stats02).collectionPlays;
  assert.strictEqual(Object.keys(mergedColl).length, 500);
  assert(mergedColl.c699 || mergedColl.c500,
    "new lists behind duplicates reached the union");
}
// --- dailyBestRun future raise parks ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const fut = shift(today, 30);
  // clock-ahead best 30 with future anchor 30: best parks
  const g = b.T.sanitizeGrowth111({ dailyBestRun: 30,
    dailyRunEnd: fut, dailyRunLen: 30,
    dailyDates: [shift(today, -2), shift(today, -1), today] });
  assert.strictEqual(g.dailyBestRun, 3, "due chain floor only");
  assert.strictEqual(g.dailyBestRunFut, 30, "future best parked");
  assert.strictEqual(g.dailyRunEndFut, fut, "anchor parked");
  // re-sanitize stable (own stored form)
  const g2 = b.T.sanitizeGrowth111(g);
  assert.strictEqual(g2.dailyBestRun, 3);
  assert.strictEqual(g2.dailyBestRunFut, 30, "fut best survives re-sanitize");
  // best beside fut len is not that run's raise: stays (1.10.7)
  const g5 = b.T.sanitizeGrowth111({ dailyBestRun: 5,
    dailyRunEnd: fut, dailyRunLen: 99 });
  assert.strictEqual(g5.dailyBestRun, 5, "unrelated best stays");
  assert.strictEqual(g5.dailyBestRunFut, 0);
  // best above fut len cannot be that run alone: stays
  const g3 = b.T.sanitizeGrowth111({ dailyBestRun: 50,
    dailyRunEndFut: fut, dailyRunLenFut: 30 });
  assert.strictEqual(g3.dailyBestRun, 50, "older best stays");
  assert.strictEqual(g3.dailyBestRunFut, 0);
  // anchor arrived: fut best folds in
  const g4 = b.T.sanitizeGrowth111({ dailyBestRun: 3,
    dailyBestRunFut: 30, dailyRunEnd: today, dailyRunLen: 3 });
  assert.strictEqual(g4.dailyBestRun, 30, "arrived fut best folds");
  assert.strictEqual(g4.dailyBestRunFut, 0);
  // merge: imported future best does not raise local due best
  const gM = b.T.mergeGrowth111(
    { dailyBestRun: 10, dailyRunEnd: today, dailyRunLen: 10 }, g);
  assert.strictEqual(gM.dailyBestRun, 10, "merge due best unraised");
  assert.strictEqual(gM.dailyBestRunFut, 30, "merge fut best apart");
  assert.strictEqual(gM.dailyRunEndFut, fut);
  // display: growthStats best excludes parked future best
  const b2 = boot({ tg_rewash160: "1", tg_stats02: JSON.stringify(
    { games: 3, streakBest: 0, history: [],
      daily: { [today]: { total: 100 } },
      growthLedger: { dailyBestRun: 30, dailyRunEnd: fut,
        dailyRunLen: 30, dailyDates: [today] } }) }, "");
  const gs = b2.T.growthStats();
  assert(gs.dailyStreakBest < 30,
    "display best not raised by future run, got " + gs.dailyStreakBest);
}
console.log("test_1108 ok");
process.exit(0);
