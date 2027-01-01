// 1.10.6 regression: favCountries/favPlaces/rulePresets
// parse retain 2x + drop counting (merge duplicates do
// not waste slots, overwrite caps reported, preview
// final cap); period ledger future day/week/month keys
// never crowd real periods (sanitize priority, prune,
// heal, merge); wrong ledger future wrong/cleared
// entries fill only leftover room, act only when due
// (sanitize, heal, merge, book, display).
// 1.10.6 regression: favorites/qflags/collections
// merge caps (parse retains 2x so local duplicates do
// not waste slots, parse-stage drops counted, qflags
// merge keeps newest, collection id rename stays
// inside 40 and collision-checks final form, save=read
// caliber); daily future rows never crowd past days
// (local cap, import selection, merge prune, growth
// xp/daily fold).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.6<'), "footer version static 1.10.6");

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
      parseImport, applyImport, todayStr, weekStart112,
      favCountries, favPlaces, rulePresets, wrongBook,
      sanitizePeriod112, healPeriod112, mergePeriod112,
      sanitizeWrongAtlas110, healWrongAtlas110,
      mergeWrongAtlas110, bookWrongAtlas110,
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
const codes = (n, off) => { const out = [];
  for (let i = 0; i < n; i++) { const k = (off || 0) + i;
    out.push(String.fromCharCode(65 + Math.floor(k / 26) % 26,
      65 + k % 26)); }
  return out; };
const droppedOf = b => { const ev = [];
  b.sandbox.TGNative.onEvent = s => ev.push(JSON.parse(s));
  return () => ev.find(e => e.type === "importDone").dropped; };

// --- favCountries: retain beats local duplicates ---
{
  const local = codes(60, 0);
  const file = local.concat(codes(120, 60)); // 60 dup + 120 new
  const b = boot({ tg_rewash160: "1",
    tg_fav_countries: JSON.stringify(local) }, "");
  assert.strictEqual(b.T.VERSION, "1.10.6");
  const imp = b.T.parseImport(exportFile({ favCountries: file }));
  assert.strictEqual(imp.favCountries.length, 180, "parse retains past cap");
  assert.strictEqual(imp.parseDropped115, 0);
  const dropped = droppedOf(b);
  b.T.setPending115(imp); b.T.applyImport("merge", false);
  assert.strictEqual(b.T.favCountries().length, 120, "room filled with new");
  assert(b.T.favCountries().includes(codes(1, 119)[0]),
    "new codes behind duplicates landed");
  assert.strictEqual(dropped(), 60, "fresh excess counted");
  // parse-stage excess counted (300 unique, retain 240)
  const imp2 = b.T.parseImport(exportFile({ favCountries: codes(300, 0) }));
  assert.strictEqual(imp2.favCountries.length, 240);
  assert.strictEqual(imp2.parseDropped115, 60, "parse drops counted");
}
// --- favPlaces: retain places + qids, merge/overwrite counts ---
{
  const place = (i, qids) => ({ code: "CN", name: "市" + i,
    country: "中国", qids: qids || ["p" + i] });
  const local = []; for (let i = 0; i < 30; i++) local.push(place(i));
  const file = [];
  for (let i = 0; i < 30; i++) file.push(place(i));       // duplicates
  for (let i = 30; i < 90; i++) file.push(place(i));     // 60 new
  const b = boot({ tg_rewash160: "1",
    tg_fav_places: JSON.stringify(local) }, "");
  const imp = b.T.parseImport(exportFile({ favPlaces: file }));
  assert.strictEqual(imp.favPlaces.length, 90, "parse retains past 60");
  const dropped = droppedOf(b);
  b.T.setPending115(imp); b.T.applyImport("merge", false);
  assert.strictEqual(b.T.favPlaces().length, 60);
  assert(b.T.favPlaces().some(p => p.name === "市59"),
    "new places behind duplicates landed");
  assert.strictEqual(dropped(), 30, "places over cap counted");
  // existing place: qids past the old 40 parse cap are
  // counted at merge instead of vanishing
  const localQ = []; for (let i = 0; i < 20; i++) localQ.push("q" + i);
  const fileQ = localQ.slice();
  for (let i = 20; i < 60; i++) fileQ.push("q" + i); // 20 dup + 40 new
  const b2 = boot({ tg_rewash160: "1", tg_fav_places: JSON.stringify(
    [{ code: "CN", name: "市0", country: "中国", qids: localQ }]) }, "");
  const dropped2 = droppedOf(b2);
  b2.T.setPending115(b2.T.parseImport(exportFile(
    { favPlaces: [place(0, fileQ)] })));
  b2.T.applyImport("merge", false);
  assert.strictEqual(b2.T.favPlaces()[0].qids.length, 40);
  assert.strictEqual(dropped2(), 20, "qid excess counted, not silent");
  // new place qid excess counted at merge
  const b3 = boot({ tg_rewash160: "1" }, "");
  const dropped3 = droppedOf(b3);
  b3.T.setPending115(b3.T.parseImport(exportFile({ favPlaces: [
    place(1, Array.from({ length: 50 }, (_, k) => "n" + k))] })));
  b3.T.applyImport("merge", false);
  assert.strictEqual(b3.T.favPlaces()[0].qids.length, 40);
  assert.strictEqual(dropped3(), 10);
  // parse excess: 150 places, first with 100 qids
  const many = [];
  for (let i = 0; i < 150; i++)
    many.push(place(i, i === 0
      ? Array.from({ length: 100 }, (_, k) => "m" + k) : []));
  const imp4 = b3.T.parseImport(exportFile({ favPlaces: many }));
  assert.strictEqual(imp4.favPlaces.length, 120, "retain 120 places");
  assert.strictEqual(imp4.favPlaces[0].qids.length, 80, "retain 80 qids");
  assert.strictEqual(imp4.parseDropped115, 50, "30 places + 20 qids");
}
// --- rulePresets: retain beats local duplicates ---
{
  const preset = i => ({ name: "预设" + i, rules: {} });
  const local = [preset(0), preset(1), preset(2)];
  const file = []; for (let i = 0; i < 8; i++) file.push(preset(i));
  const b = boot({ tg_rewash160: "1",
    tg_rule_presets: JSON.stringify(local) }, "");
  const imp = b.T.parseImport(exportFile({ rulePresets: file }));
  assert.strictEqual(imp.rulePresets.length, 8, "parse retains past 5");
  const dropped = droppedOf(b);
  b.T.setPending115(imp); b.T.applyImport("merge", false);
  assert.strictEqual(b.T.rulePresets().length, 5);
  assert(b.T.rulePresets().some(p => p.name === "预设4"),
    "new presets behind duplicates landed");
  assert.strictEqual(dropped(), 3, "presets over cap counted");
  const many = []; for (let i = 0; i < 15; i++) many.push(preset(i));
  const imp2 = b.T.parseImport(exportFile({ rulePresets: many }));
  assert.strictEqual(imp2.rulePresets.length, 10, "retain 10");
  assert.strictEqual(imp2.parseDropped115, 5, "parse drops counted");
}
// --- overwrite caps retained excess and reports ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const places = [];
  for (let i = 0; i < 90; i++)
    places.push({ code: "CN", name: "市" + i, country: "中国",
      qids: i === 0 ? Array.from({ length: 50 }, (_, k) => "q" + k) : [] });
  const presets = [];
  for (let i = 0; i < 8; i++) presets.push({ name: "预设" + i, rules: {} });
  const dropped = droppedOf(b);
  b.T.setPending115(b.T.parseImport(exportFile({
    favCountries: codes(180, 0), favPlaces: places,
    rulePresets: presets })));
  b.T.applyImport("overwrite", false);
  assert.strictEqual(b.T.favCountries().length, 120);
  assert.strictEqual(b.T.favPlaces().length, 60);
  assert.strictEqual(b.T.favPlaces()[0].qids.length, 40);
  assert.strictEqual(b.T.rulePresets().length, 5);
  assert.strictEqual(dropped(), 60 + 30 + 10 + 3,
    "overwrite excess all reported");
  const stored = JSON.parse(b.store.tg_fav_places);
  assert.strictEqual(stored.length, 60, "stored form = read caliber");
  assert.strictEqual(JSON.parse(b.store.tg_fav_countries).length, 120);
}
// --- period ledger: future keys never crowd real periods ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const task = { games: 1, score: 100, qs: 5,
    okCountries: [], seenQids: [], seenOverflow: 0 };
  const days = {};
  for (let i = 0; i < 300; i++) days[shift(today, 100 + i)] = task;
  for (let i = 0; i < 14; i++) days[shift(today, -i)] = task;
  const led = b.T.sanitizePeriod112({ days });
  assert.strictEqual(Object.keys(led.days).length, 14);
  assert(led.days[today] && led.days[shift(today, -13)],
    "all real days kept despite 300 future keys first");
  assert(!led.days[shift(today, 100)], "no room: future dropped");
  // room left: earliest future fills it
  const days2 = {};
  for (let i = 0; i < 10; i++) days2[shift(today, -i)] = task;
  for (let i = 0; i < 50; i++) days2[shift(today, 10 + i)] = task;
  const led2 = b.T.sanitizePeriod112({ days: days2 });
  assert.strictEqual(Object.keys(led2.days).length, 14);
  assert(led2.days[shift(today, 13)], "earliest 4 future kept");
  assert(!led2.days[shift(today, 14)]);
  // weeks (Mondays) and months, future first
  const monday = b.T.weekStart112(today);
  const weeks = {};
  for (let i = 1; i <= 60; i++) weeks[shift(monday, 7 * i)] = task;
  for (let i = 0; i < 8; i++) weeks[shift(monday, -7 * i)] = task;
  const led3 = b.T.sanitizePeriod112({ weeks });
  assert.strictEqual(Object.keys(led3.weeks).length, 8);
  assert(led3.weeks[monday], "current week kept");
  const month = today.slice(0, 7);
  const mShift = n => { const d = new Date(
      +month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1);
    return d.getFullYear() + "-" +
      String(d.getMonth() + 1).padStart(2, "0"); };
  const months = { games: 1, questions: 5, score: 100,
    scoreQs: 5, countries: {} };
  const monthMap = {};
  for (let i = 1; i <= 60; i++) monthMap[mShift(i)] = months;
  for (let i = 0; i < 13; i++) monthMap[mShift(-i)] = months;
  const led4 = b.T.sanitizePeriod112({ months: monthMap });
  assert.strictEqual(Object.keys(led4.months).length, 13);
  assert(led4.months[month], "current month kept");
  // heal: booking today survives a ledger full of future days
  const futureDays = {};
  for (let i = 0; i < 14; i++) futureDays[shift(today, 30 + i)] = task;
  const s = { periodLedger: { days: futureDays, weeks: {}, months: {} } };
  const out = b.T.healPeriod112(s, today, monday, month,
    { games: 1, score: 100, qs: 5, okC: new Set(), seenQ: new Set() },
    { games: 1, score: 100, qs: 5, okC: new Set(), seenQ: new Set() },
    { games: 1, questions: 5, score: 100, scoreQs: 5,
      countries: new Map() });
  assert.strictEqual(out.taskDay.games, 1);
  assert(s.periodLedger.days[today], "today survives heal prune");
  assert.strictEqual(Object.keys(s.periodLedger.days).length, 14);
  // merge: future src never evicts past dst
  const dst = { days: {}, weeks: {}, months: {} };
  for (let i = 0; i < 14; i++) dst.days[shift(today, -i)] = task;
  const merged = b.T.mergePeriod112(dst,
    { days: futureDays, weeks: {}, months: {} });
  assert(merged.days[today] && merged.days[shift(today, -13)]);
  assert(!merged.days[shift(today, 30)]);
}
// --- wrong ledger: future entries fill only leftover ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const wrong = (qid, date) => ({ qid, country: "中国",
    type: "低分", score: 100, dist: 10, date, mode: "classic" });
  const list = [];
  for (let i = 0; i < 300; i++) list.push(wrong("f" + i, shift(today, 100 + i)));
  for (let i = 0; i < 200; i++) list.push(wrong("p" + i, shift(today, -i)));
  const led = b.T.sanitizeWrongAtlas110({ wrong: list, cleared: [], atlas: {} });
  assert.strictEqual(led.wrong.length, 200);
  assert(led.wrong.every(e => e.date <= today),
    "200 real entries kept despite 300 future first");
  const list2 = [];
  for (let i = 0; i < 150; i++) list2.push(wrong("p" + i, shift(today, -i)));
  for (let i = 0; i < 100; i++) list2.push(wrong("f" + i, shift(today, 10 + i)));
  const led2 = b.T.sanitizeWrongAtlas110({ wrong: list2, cleared: [], atlas: {} });
  assert.strictEqual(led2.wrong.length, 200);
  assert(led2.wrong.some(e => e.qid === "f49"), "earliest 50 future kept");
  assert(!led2.wrong.some(e => e.qid === "f50"));
  // per qid past beats future, either order
  for (const arr of [
      [wrong("x", shift(today, 30)), wrong("x", today)],
      [wrong("x", today), wrong("x", shift(today, 30))]]) {
    const l = b.T.sanitizeWrongAtlas110({ wrong: arr, cleared: [], atlas: {} });
    assert.strictEqual(l.wrong.length, 1);
    assert.strictEqual(l.wrong[0].date, today, "past entry wins");
  }
  // future tombstone clears nothing yet; past tombstone
  // does not retire a future wrong entry yet
  const led3 = b.T.sanitizeWrongAtlas110({
    wrong: [wrong("a", today), wrong("b", shift(today, 30))],
    cleared: [{ qid: "a", date: shift(today, 30) },
              { qid: "b", date: today }], atlas: {} });
  assert.strictEqual(led3.wrong.length, 2, "both wrong kept until due");
  assert.strictEqual(led3.cleared.length, 2, "both tombstones kept");
  // cleared cap same caliber
  const cleared = [];
  for (let i = 0; i < 300; i++)
    cleared.push({ qid: "f" + i, date: shift(today, 100 + i) });
  for (let i = 0; i < 200; i++)
    cleared.push({ qid: "p" + i, date: shift(today, -i) });
  const led4 = b.T.sanitizeWrongAtlas110({ wrong: [], cleared, atlas: {} });
  assert.strictEqual(led4.cleared.length, 200);
  assert(led4.cleared.every(e => e.date <= today));
  // heal: future tombstone does not block window wrong;
  // window clear drops future wrong; window wrong
  // supersedes future wrong for the same qid
  const s1 = { wrongAtlas: { wrong: [],
    cleared: [{ qid: "a", date: shift(today, 30) }], atlas: {} } };
  const h1 = b.T.healWrongAtlas110(s1, [wrong("a", today)],
    new Map(), new Map());
  assert(h1.wrong.some(e => e.qid === "a"),
    "future tombstone blocks nothing yet");
  assert(h1.cleared.some(e => e.qid === "a"),
    "future tombstone kept until due");
  const s2 = { wrongAtlas: { wrong: [wrong("a", shift(today, 30))],
    cleared: [], atlas: {} } };
  const h2 = b.T.healWrongAtlas110(s2, [],
    new Map([["a", today]]), new Map());
  assert(!h2.wrong.some(e => e.qid === "a"),
    "real clear drops future wrong, no resurrection");
  assert(h2.cleared.some(e => e.qid === "a" && e.date === today));
  const s3 = { wrongAtlas: { wrong: [wrong("a", shift(today, 30))],
    cleared: [], atlas: {} } };
  const h3 = b.T.healWrongAtlas110(s3, [wrong("a", today)],
    new Map(), new Map());
  assert.strictEqual(h3.wrong.length, 1);
  assert.strictEqual(h3.wrong[0].date, today,
    "window evidence supersedes future entry");
  // merge: past beats future from either side
  const m1 = b.T.mergeWrongAtlas110(
    { wrong: [wrong("a", today)], cleared: [], atlas: {} },
    { wrong: [wrong("a", shift(today, 30))],
      cleared: [{ qid: "a", date: shift(today, 30) }], atlas: {} });
  assert.strictEqual(m1.wrong[0].date, today, "merge keeps past wrong");
  const m2 = b.T.mergeWrongAtlas110(
    { wrong: [wrong("a", shift(today, 30))], cleared: [], atlas: {} },
    { wrong: [wrong("a", today)], cleared: [], atlas: {} });
  assert.strictEqual(m2.wrong[0].date, today);
  // book: today's entry evicts future, not oldest real
  const past199 = [];
  for (let i = 0; i < 199; i++) past199.push(wrong("p" + i, shift(today, -i)));
  const s4 = { wrongAtlas: { wrong: past199
      .concat([wrong("fz", shift(today, 30))]),
    cleared: [], atlas: {} } };
  b.T.bookWrongAtlas110(s4, "classic", today,
    [{ qid: "new1", country: "中国", countryOk: false,
       score: 100, dist: 10 }], false);
  assert.strictEqual(s4.wrongAtlas.wrong.length, 200);
  assert(s4.wrongAtlas.wrong.some(e => e.qid === "new1"));
  assert(s4.wrongAtlas.wrong.some(e => e.qid === "p198"),
    "oldest real entry kept");
  assert(!s4.wrongAtlas.wrong.some(e => e.qid === "fz"),
    "future entry evicted first");
  // display: future wrong never in the book
  const store = { tg_rewash160: "1", tg_stats02: JSON.stringify({
    games: 0, streakBest: 0, daily: {}, history: [],
    wrongAtlas: { wrong: [wrong("past1", today),
      wrong("future1", shift(today, 30))], cleared: [], atlas: {} } }) };
  const b2 = boot(store, "");
  const book = b2.T.wrongBook();
  assert(book.some(e => e.qid === "past1"));
  assert(!book.some(e => e.qid === "future1"),
    "future wrong not displayed");
}
console.log("test_1106 ok");
process.exit(0);
