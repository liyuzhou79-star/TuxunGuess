// 1.10.9 regression: core stats import retain 2x +
// drop counting (daily 400/history 100/makeup 400/
// streak variants 200, merge + overwrite final caps
// reported, preview final cap); history future rows
// fill only leftover room (local/import/merge/book
// one caliber); remaining future timestamps (judge
// cache gate, funnel/bank-attempt clocks).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.9<'), "footer version static 1.10.9");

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
      streakBests113, normalizeMakeup114, mergeMakeup114,
      histCap119, sanitizeJudge119, sanitizeFunnel,
      sanitizeBankAttempt144, judgeCache,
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
const statsFile = st => exportFile({ stats: Object.assign(
  { games: 0, streakBest: 0, daily: {}, history: [] }, st) });

// --- daily: parse retain 800, merge/overwrite cap counted ---
{
  const daily = {};
  for (let i = 900; i >= 1; i--) daily[shift(today, -i)] = { total: 100 };
  const b = boot({ tg_rewash160: "1" }, "");
  assert.strictEqual(b.T.VERSION, "1.10.9");
  const imp = b.T.parseImport(statsFile({ daily }));
  assert.strictEqual(Object.keys(imp.stats.daily).length, 800,
    "daily retain 800");
  assert.strictEqual(imp.parseDropped115, 100,
    "daily parse excess counted");
  assert(imp.stats.daily[shift(today, -800)], "retain window edge kept");
  assert(!imp.stats.daily[shift(today, -801)]);
  const dropped = droppedOf(b);
  b.T.setPending115(imp); b.T.applyImport("merge", false);
  assert.strictEqual(Object.keys(b.T.stats().daily).length, 400,
    "daily final cap");
  assert.strictEqual(dropped(), 100 + 400,
    "daily merge excess reported");
  const b2 = boot({ tg_rewash160: "1" }, "");
  const dropped2 = droppedOf(b2);
  b2.T.setPending115(b2.T.parseImport(statsFile({ daily })));
  b2.T.applyImport("overwrite", false);
  assert.strictEqual(Object.keys(b2.T.stats().daily).length, 400);
  assert.strictEqual(dropped2(), 100 + 400,
    "daily overwrite excess reported");
  // duplicates already local no longer waste the parse cap:
  // 400 local days + 401 older distinct days in file
  const daily2 = {};
  for (let i = 801; i >= 1; i--) daily2[shift(today, -i)] = { total: 1 };
  const imp2 = b.T.parseImport(statsFile({ daily: daily2 }));
  assert.strictEqual(Object.keys(imp2.stats.daily).length, 800);
  assert(imp2.stats.daily[shift(today, -401)],
    "older distinct day survives parse behind duplicates");
}

// --- history: retain 200, future fills leftover only ---
{
  const hist = [];
  for (let i = 150; i >= 1; i--)
    hist.push({ date: shift(today, -i), mode: "classic",
      total: i, n: 5 });
  for (let i = 1; i <= 150; i++)
    hist.push({ date: shift(today, i), mode: "classic",
      total: 1000 + i, n: 5 });
  const b = boot({ tg_rewash160: "1" }, "");
  const imp = b.T.parseImport(statsFile({ history: hist }));
  assert.strictEqual(imp.stats.history.length, 200, "history retain 200");
  assert.strictEqual(imp.parseDropped115, 100,
    "history parse excess counted");
  assert.strictEqual(imp.stats.history.filter(h => h.date > today).length,
    50, "future fills only leftover retain room");
  assert.strictEqual(imp.stats.history[0].date, shift(today, -150),
    "all due retained");
  const dropped = droppedOf(b);
  b.T.setPending115(imp); b.T.applyImport("merge", false);
  const merged = b.T.stats().history;
  assert.strictEqual(merged.length, 100, "history final cap");
  assert(merged.every(h => h.date <= today),
    "future rows never crowd due games out");
  assert.strictEqual(merged[0].date, shift(today, -100));
  assert.strictEqual(dropped(), 100 + 100,
    "history merge excess reported");
  // local read: 100 due + 100 future stored -> due kept whole
  const stored = { games: 0, streakBest: 0, daily: {}, history: [] };
  for (let i = 100; i >= 1; i--)
    stored.history.push({ date: shift(today, -i), mode: "classic",
      total: i, n: 5 });
  for (let i = 1; i <= 100; i++)
    stored.history.push({ date: shift(today, i), mode: "classic",
      total: i, n: 5 });
  const b2 = boot({ tg_rewash160: "1",
    tg_stats02: JSON.stringify(stored) }, "");
  const local = b2.T.stats().history;
  assert.strictEqual(local.length, 100);
  assert(local.every(h => h.date <= today), "local future leftover only");
  // booking caliber: full due window + future rows + today
  const rows = stored.history.slice(0, 100)
    .concat([{ date: shift(today, 3), mode: "classic", total: 1, n: 5 },
      { date: today, mode: "classic", total: 9, n: 5 }]);
  const capped = b.T.histCap119(rows, 100, today);
  assert.strictEqual(capped.length, 100);
  assert.strictEqual(capped[capped.length - 1].date, today,
    "just-booked game kept, future evicted first");
  assert(!capped.some(h => h.date > today));
  // overwrite cap counted
  const b3 = boot({ tg_rewash160: "1" }, "");
  const dropped3 = droppedOf(b3);
  b3.T.setPending115(b3.T.parseImport(statsFile({ history: hist })));
  b3.T.applyImport("overwrite", false);
  assert.strictEqual(b3.T.stats().history.length, 100);
  assert.strictEqual(dropped3(), 100 + 100,
    "history overwrite excess reported");
}

// --- makeup: retain 800, past folds, future overflow counted ---
{
  const used = [];
  for (let i = 500; i >= 1; i--) used.push(shift(today, -i));
  for (let i = 1; i <= 500; i++) used.push(shift(today, i));
  const b = boot({ tg_rewash160: "1" }, "");
  const imp = b.T.parseImport(statsFile({ makeupUsed: used }));
  assert.strictEqual(imp.stats.makeupUsed.length, 800,
    "makeup retain 800");
  assert.strictEqual(imp.parseDropped115, 200,
    "makeup far-future parse overflow counted");
  assert.strictEqual(imp.stats.makeupFolded, 0,
    "past retained unfolded at parse");
  const dropped = droppedOf(b);
  b.T.setPending115(imp); b.T.applyImport("merge", false);
  const s = b.T.stats();
  assert.strictEqual(s.makeupUsed.length, 400, "makeup final cap");
  assert(s.makeupUsed.every(d => d <= today),
    "future spends fill only leftover room");
  assert.strictEqual(s.makeupFolded, 100,
    "evicted past spends fold, never vanish");
  assert.strictEqual(s.makeupFolded + s.makeupUsed.length, 500,
    "used count preserved");
  assert.strictEqual(dropped(), 200 + 300,
    "makeup merge future overflow reported");
  const b2 = boot({ tg_rewash160: "1" }, "");
  const dropped2 = droppedOf(b2);
  b2.T.setPending115(b2.T.parseImport(statsFile({ makeupUsed: used })));
  b2.T.applyImport("overwrite", false);
  assert.strictEqual(b2.T.stats().makeupUsed.length, 400);
  assert.strictEqual(b2.T.stats().makeupFolded, 100);
  assert.strictEqual(dropped2(), 200 + 300,
    "makeup overwrite overflow reported");
}

// --- streak variants: retain 400, highest kept, counted ---
{
  const bests = {};
  for (let i = 0; i < 500; i++) {
    const code = String.fromCharCode(65 + Math.floor(i / 26),
      65 + (i % 26));
    bests["custom:" + code + "|standard"] = i + 1;
  }
  bests["global|standard"] = 7;
  const b = boot({ tg_rewash160: "1" }, "");
  const imp = b.T.parseImport(statsFile(
    { streakBest: 7, streakBests: bests }));
  assert.strictEqual(Object.keys(imp.stats.streakBests).length, 400,
    "variant retain 400");
  assert.strictEqual(imp.parseDropped115, 101,
    "variant parse excess counted");
  assert.strictEqual(imp.stats.streakBests["global|standard"], 7,
    "global kept at retain");
  const dropped = droppedOf(b);
  b.T.setPending115(imp); b.T.applyImport("merge", false);
  assert.strictEqual(Object.keys(b.T.stats().streakBests).length, 200,
    "variant final cap");
  assert.strictEqual(b.T.stats().streakBests["global|standard"], 7);
  assert.strictEqual(dropped(), 101 + 200,
    "variant merge excess reported");
  const b2 = boot({ tg_rewash160: "1" }, "");
  const dropped2 = droppedOf(b2);
  b2.T.setPending115(b2.T.parseImport(statsFile(
    { streakBest: 7, streakBests: bests })));
  b2.T.applyImport("overwrite", false);
  assert.strictEqual(Object.keys(b2.T.stats().streakBests).length, 200);
  assert.strictEqual(dropped2(), 101 + 200,
    "variant overwrite excess reported");
}

// --- preview shows final caps, not retain sizes ---
{
  const daily = {}, hist = [];
  for (let i = 500; i >= 1; i--) daily[shift(today, -i)] = { total: 1 };
  for (let i = 150; i >= 1; i--)
    hist.push({ date: shift(today, -i), mode: "classic", total: i, n: 5 });
  const b = boot({ tg_rewash160: "1" }, "");
  const ev = [];
  b.sandbox.TGNative.onEvent = s => ev.push(JSON.parse(s));
  b.sandbox.tgImportPreview(statsFile({ daily, history: hist }));
  const pv = ev.find(e => e.type === "importPreview");
  assert.strictEqual(pv.games, 100, "preview games final cap");
  assert.strictEqual(pv.dailyDays, 400, "preview daily final cap");
}

// --- remaining future timestamps: judge/funnel/bank ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const now = Date.now(), FUT = now + 30 * 86400000;
  const jc = b.T.sanitizeJudge119({
    a: { cc: "jp", name: "Japan", at: FUT, usedAt: FUT },
    b: { cc: "jp", name: "Japan", at: now - 31 * 86400000,
      usedAt: now },
    c: { cc: "kr", name: "Korea", at: now - 1000, usedAt: FUT },
    d: { cc: "jpn", name: "junk", at: now, usedAt: now },
    e: { cc: "", name: "", at: now - 2000, usedAt: now - 2000 },
    f: "junk" });
  assert(!jc.a, "future judge entry dropped");
  assert(!jc.b, "expired judge entry dropped");
  assert(jc.c && jc.c.usedAt <= now, "future usedAt clamped");
  assert(!jc.d && jc.e && !jc.f, "junk shapes dropped, sea kept");
  const many = {};
  for (let i = 0; i < 250; i++)
    many["k" + i] = { cc: "jp", name: "J", at: now - 100000 + i,
      usedAt: now - 100000 + i };
  many.fut = { cc: "jp", name: "J", at: FUT, usedAt: FUT };
  const capped = b.T.sanitizeJudge119(many);
  assert.strictEqual(Object.keys(capped).length, 200, "judge cap 200");
  assert(!capped.fut && capped.k249 && !capped.k0,
    "future entry cannot crowd real verdicts out");
  assert.strictEqual(b.T.sanitizeFunnel({ at: FUT, anchors: 3 }).at, 0,
    "future funnel clock zeroed");
  assert.strictEqual(b.T.sanitizeFunnel({ at: now, anchors: 3 }).at, now);
  const bank = b.T.sanitizeBankAttempt144({
    JP: { at: FUT, added: 1, after: 2, next: FUT },
    KR: { at: now - 1000, added: 1, after: 2, next: now + 600000 } });
  assert.strictEqual(bank.JP.at, 0, "future bank at zeroed");
  assert.strictEqual(bank.JP.next, 0, "far-future cooldown zeroed");
  assert.strictEqual(bank.KR.at, now - 1000);
  assert.strictEqual(bank.KR.next, now + 600000,
    "real cooldown kept");
  // stored judge cache reads through the gate
  const b2 = boot({ tg_rewash160: "1", tg_judge_cache: JSON.stringify({
    x: { cc: "jp", name: "J", at: FUT, usedAt: FUT },
    y: { cc: "kr", name: "K", at: now - 1000, usedAt: now - 1000 } }) },
    "");
  const read = b2.T.judgeCache();
  assert(!read.x && read.y, "stored future verdict gated on read");
}

console.log("test_1109 ok");
