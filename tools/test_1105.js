// 1.10.5 regression: favorites/qflags/collections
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
assert(html.includes('id="homeFootVer">1.10.5<'), "footer version static 1.10.5");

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
      sanitizeImportedStats, parseImport, applyImport,
      sanitizeGrowth111, foldGrowth111, dailyKeep115,
      pruneDaily115, cleanQidsCount115, sanitizeQFlags,
      favorites, qFlags, collections, saveCollections,
      sanitizeCollections115, todayStr,
      setPending115: v => { _pendingImport = v; } };`, sandbox);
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

// --- daily: future rows never crowd past days ---
{
  const daily = dailyDays(400, today); // today..-399
  for (let i = 0; i < 100; i++) daily[shift(today, 1000 + i)] = { total: 1 };
  const { T } = boot(statsStore({ daily }), "");
  assert.strictEqual(T.VERSION, "1.10.5");
  const d = T.stats().daily;
  assert.strictEqual(Object.keys(d).length, 400, "cap 400");
  assert(d[today] && d[shift(today, -399)], "all 400 past days kept");
  assert(!d[shift(today, 1000)], "no room: future dropped, not past");
}
{
  // room left: earliest future fills it
  const daily = dailyDays(390, today);
  for (let i = 0; i < 100; i++) daily[shift(today, 10 + i)] = { total: 1 };
  const { T } = boot(statsStore({ daily }), "");
  const d = T.stats().daily;
  assert.strictEqual(Object.keys(d).length, 400);
  assert(d[shift(today, 19)], "earliest 10 future kept");
  assert(!d[shift(today, 20)], "farther future dropped");
  // import selection same caliber; junk rows take no slot
  const raw = dailyDays(400, today);
  raw[shift(today, 500)] = { total: 1 };
  raw[shift(today, -500)] = "junk";
  const imp = T.sanitizeImportedStats({ games: 0, daily: raw, history: [] });
  assert.strictEqual(Object.keys(imp.daily).length, 400);
  assert(imp.daily[shift(today, -399)], "import keeps past over future");
  assert(!imp.daily[shift(today, 500)]);
}
// --- growth fold: future xp/daily never folds ---
{
  const { T } = boot({ tg_rewash160: "1" }, "");
  const xpByDay = {}, dailyDates = [];
  for (let i = 0; i < 401; i++) xpByDay[shift(today, 10 + i)] = 100;
  for (let i = 0; i < 801; i++) dailyDates.push(shift(today, 10 + i));
  const led = T.sanitizeGrowth111({ xpByDay, dailyDates,
    xpFoldedThrough: shift(today, 999), dailyFolded: 3,
    dailyFoldedThrough: shift(today, 999) });
  assert.strictEqual(led.xpBase, 0, "future xp never folds into base");
  assert.strictEqual(Object.keys(led.xpByDay).length, 400);
  assert(led.xpByDay[shift(today, 10)], "earliest future xp kept");
  assert.strictEqual(led.dailyFolded, 3, "future dates never fold");
  assert.strictEqual(led.dailyDates.length, 800);
  assert.strictEqual(led.xpFoldedThrough, "", "future fold line cleared");
  assert.strictEqual(led.dailyFoldedThrough, "");
  // past excess still folds, future fills leftover room
  const xp2 = {}; for (let i = 0; i < 450; i++) xp2[shift(today, -i)] = 10;
  xp2[shift(today, 5)] = 10;
  const led2 = T.sanitizeGrowth111({ xpByDay: xp2 });
  assert.strictEqual(led2.xpBase, 500, "50 past days fold");
  assert.strictEqual(Object.keys(led2.xpByDay).length, 400);
  assert(!led2.xpByDay[shift(today, 5)], "no room for future");
}
// --- favorites: parse retain beats local duplicates ---
const exportFile = extra => JSON.stringify(Object.assign(
  { kind: "tuxunguess-export", schema: 1,
    stats: { games: 0, streakBest: 0, daily: {}, history: [] } }, extra));
{
  const local = []; for (let i = 0; i < 500; i++) local.push("q" + i);
  const file = local.concat(["new1", "new2"]);
  // local full: new favorites dropped but counted;
  // parse retained them (old parse lost them silently)
  const b = boot({ tg_rewash160: "1",
    tg_favorites: JSON.stringify(local) }, "");
  const imp = b.T.parseImport(exportFile({ favorites: file }));
  assert.strictEqual(imp.favorites.length, 502, "parse retains past cap");
  assert.strictEqual(imp.parseDropped115, 0);
  b.T.setPending115(imp);
  const events = [];
  b.sandbox.TGNative.onEvent = s => events.push(JSON.parse(s));
  b.T.applyImport("merge", false);
  const done = events.find(e => e.type === "importDone");
  assert.strictEqual(done.dropped, 2, "merge drops counted");
  assert.strictEqual(b.T.favorites().length, 500);
}
{
  // local has 400 of the file's first 500: the 100 new
  // behind them now land (old parse truncated at 500)
  const local = []; for (let i = 0; i < 400; i++) local.push("q" + i);
  const file = []; for (let i = 0; i < 500; i++) file.push("q" + i);
  const b = boot({ tg_rewash160: "1",
    tg_favorites: JSON.stringify(local) }, "");
  b.T.setPending115(b.T.parseImport(exportFile({ favorites: file })));
  b.T.applyImport("merge", false);
  assert.strictEqual(b.T.favorites().length, 500, "new 100 landed");
  assert(b.T.favorites().includes("q499"));
  // parse-stage excess counted (1500 unique, retain 1000)
  const big = []; for (let i = 0; i < 1500; i++) big.push("b" + i);
  const imp2 = b.T.parseImport(exportFile({ favorites: big }));
  assert.strictEqual(imp2.favorites.length, 1000);
  assert.strictEqual(imp2.parseDropped115, 500, "parse drops counted");
  // overwrite caps retained and reports
  const b2 = boot({ tg_rewash160: "1" }, "");
  const ev2 = []; b2.sandbox.TGNative.onEvent = s => ev2.push(JSON.parse(s));
  b2.T.setPending115(b2.T.parseImport(exportFile({ favorites: big })));
  b2.T.applyImport("overwrite", false);
  assert.strictEqual(b2.T.favorites().length, 500);
  assert.strictEqual(ev2.find(e => e.type === "importDone").dropped, 1000,
    "overwrite: 500 parse + 500 cap");
}
// --- qflags: merge keeps newest, drops counted ---
{
  const local = {}; for (let i = 0; i < 190; i++) local["L" + i] = "dup";
  const file = {}; for (let i = 0; i < 50; i++) file["F" + i] = "load";
  const b = boot({ tg_rewash160: "1",
    tg_qflags: JSON.stringify(local) }, "");
  const ev = []; b.sandbox.TGNative.onEvent = s => ev.push(JSON.parse(s));
  b.T.setPending115(b.T.parseImport(exportFile({ qflags: file })));
  b.T.applyImport("merge", false);
  const qf = b.T.qFlags();
  assert.strictEqual(Object.keys(qf).length, 200);
  assert(qf.F49 && qf.F40, "newest marks kept");
  assert(!qf.F0 && !qf.F39, "oldest fresh dropped");
  assert.strictEqual(ev.find(e => e.type === "importDone").dropped, 40);
  // parse excess counted; overwrite keeps newest 200
  const big = {}; for (let i = 0; i < 500; i++) big["B" + i] = "dup";
  const imp = b.T.parseImport(exportFile({ qflags: big }));
  assert.strictEqual(Object.keys(imp.qflags).length, 400, "retain 400");
  assert.strictEqual(imp.parseDropped115, 100);
  const b2 = boot({ tg_rewash160: "1" }, "");
  const ev2 = []; b2.sandbox.TGNative.onEvent = s => ev2.push(JSON.parse(s));
  b2.T.setPending115(b2.T.parseImport(exportFile({ qflags: big })));
  b2.T.applyImport("overwrite", false);
  const qf2 = b2.T.qFlags();
  assert.strictEqual(Object.keys(qf2).length, 200);
  assert(qf2.B499 && !qf2.B299, "overwrite newest 200");
  assert.strictEqual(ev2.find(e => e.type === "importDone").dropped, 300);
}
// --- collections: retain, same-name past 10, id collision ---
{
  const local = [];
  for (let i = 0; i < 10; i++)
    local.push({ id: "c" + i, name: "单" + i, qids: ["a" + i] });
  const file = [];
  for (let i = 0; i < 10; i++)
    file.push({ id: "x" + i, name: "新" + i, qids: ["n" + i] });
  file.push({ id: "y", name: "单0", qids: ["extra"] }); // 11th, same name
  const b = boot({ tg_rewash160: "1",
    tg_collections: JSON.stringify(local) }, "");
  const ev = []; b.sandbox.TGNative.onEvent = s => ev.push(JSON.parse(s));
  b.T.setPending115(b.T.parseImport(exportFile({ collections: file })));
  b.T.applyImport("merge", false);
  const cols = b.T.collections();
  assert.strictEqual(cols.length, 10);
  assert(cols[0].qids.includes("extra"),
    "11th same-name collection merged, not parse-dropped");
  assert.strictEqual(ev.find(e => e.type === "importDone").dropped, 10,
    "10 new lists over cap counted");
}
{
  // 40-char id collision, different name: rename must
  // stay inside 40 or read truncates it back and the
  // imported list vanishes
  const id40 = "c" + "x".repeat(39);
  const local = [{ id: id40, name: "本地单", qids: ["a"] }];
  const file = [{ id: id40, name: "导入单", qids: ["b"] },
    { id: "topic:urban", name: "主题单", qids: ["c"] }];
  const b = boot({ tg_rewash160: "1",
    tg_collections: JSON.stringify(local) }, "");
  b.T.setPending115(b.T.parseImport(exportFile({ collections: file })));
  b.T.applyImport("merge", false);
  const cols = b.T.collections();
  assert.strictEqual(cols.length, 3, "no list swallowed on read");
  assert(cols.every(c => c.id.length <= 40));
  assert(cols.find(c => c.name === "导入单"));
  assert(cols.find(c => c.name === "主题单").id.startsWith("c:topic:"),
    "topic id rewritten in final form");
  // save = read caliber
  b.T.saveCollections([{ id: "topic:rural", name: " 乡村 ",
    qids: ["q1", "q1", ""] }]);
  const saved = JSON.parse(b.store.tg_collections);
  assert.strictEqual(saved[0].id, "c:topic:rural");
  assert.strictEqual(saved[0].name, "乡村");
  assert.strictEqual(JSON.stringify(saved[0].qids), '["q1"]');
  // overwrite excess counted: 15 lists, first has 300 qids
  const many = [];
  for (let i = 0; i < 15; i++)
    many.push({ id: "m" + i, name: "单" + i,
      qids: i === 0 ? Array.from({length: 300}, (_, k) => "q" + k) : [] });
  const b2 = boot({ tg_rewash160: "1" }, "");
  const ev2 = []; b2.sandbox.TGNative.onEvent = s => ev2.push(JSON.parse(s));
  b2.T.setPending115(b2.T.parseImport(exportFile({ collections: many })));
  b2.T.applyImport("overwrite", false);
  assert.strictEqual(b2.T.collections().length, 10);
  assert.strictEqual(b2.T.collections()[0].qids.length, 200);
  assert.strictEqual(ev2.find(e => e.type === "importDone").dropped, 105,
    "5 lists + 100 qids reported");
}
{
  // merge new list qid excess counted, not save-trimmed silent
  const b = boot({ tg_rewash160: "1" }, "");
  const ev = []; b.sandbox.TGNative.onEvent = s => ev.push(JSON.parse(s));
  b.T.setPending115(b.T.parseImport(exportFile({ collections: [
    { id: "n1", name: "新单",
      qids: Array.from({length: 300}, (_, k) => "q" + k) }] })));
  b.T.applyImport("merge", false);
  assert.strictEqual(b.T.collections()[0].qids.length, 200);
  assert.strictEqual(ev.find(e => e.type === "importDone").dropped, 100);
}
// --- merge daily prune in same save ---
{
  const localDaily = dailyDays(400, today);
  const fileDaily = {};
  for (let i = 0; i < 400; i++) fileDaily[shift(today, -400 - i)] = { total: 5 };
  for (let i = 0; i < 50; i++) fileDaily[shift(today, 100 + i)] = { total: 5 };
  const b = boot(statsStore({ daily: localDaily }), "");
  b.T.setPending115(b.T.parseImport(exportFile({
    stats: { games: 0, streakBest: 0, daily: fileDaily, history: [] } })));
  b.T.applyImport("merge", false);
  const d = b.T.stats().daily;
  assert.strictEqual(Object.keys(d).length, 400,
    "merged table capped at once, not 800 until reload");
  assert(d[today] && d[shift(today, -399)], "recent past kept");
  assert(!d[shift(today, 100)], "future no room");
}
console.log("test_1105 ok");
process.exit(0);
