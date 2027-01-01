// 1.10.16 regression: draw/mode/map settings travel with
// the backup (filter/rules/tile id+safe template/cache
// games, no keys; overwrite applies with the playable
// guard, merge keeps local, old file keeps local) and
// standby refill materialize priority (promote due-pool
// today+distinct-country first, distinct seed from valid
// standby only, same-country spares merge at the tail
// instead of streaming into the 30 cap).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.16<'), "footer version static 1.10.16");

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
    globalThis.__T124 = { VERSION, todayStr, parseImport,
      applyImport, exportData, exportTextSliced169,
      refillStandby, standbyIds, standbyValidCount,
      promoteDuePool123, cacheGamesLimit,
      getFilter125: () => qFilter, getRules125: () => rules,
      getTile125: () => tileConfig,
      pushQ125: q => { Q.push(q); qMutated(); },
      setPending124: v => { _pendingImport = v; } };`, sandbox);
  return { T: sandbox.__T124, sandbox, store, events, els };
}

const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };
const today = dsOf(new Date());
const YEAR = new Date().getFullYear();
const resp = body => Promise.resolve({ ok: true, status: 200,
  headers: { get: () => null }, json: () => Promise.resolve(body) });
const impFile = extra => JSON.stringify(Object.assign({
  app: "TuxunGuess", kind: "tuxunguess-export", schema: 1,
  version: "1.10.16",
  stats: { games: 1, streakBest: 0, daily: {}, history: [] },
  favorites: [], collections: [], rulePresets: [] }, extra || {}));
const progStore = () => ({ tg_rewash160: "1",
  tg_official_total: "777", tuxunguess01: "{}",
  tg_cache_stats: "{}", tg_sample_funnel: "{}",
  tg_bank_attempt: "{}" });

(async () => {
assert(/distinctSeed125:standbyValidQs\(\)/.test(html),
  "refill seeds distinct from valid standby");
assert(/if\(!spare125\)\s*\n?\s*streamStandby239/.test(html),
  "spares do not stream into standby");

// --- export carries settings, no keys ---
{
  const store = { tg_rewash160: "1",
    tg_filter: JSON.stringify({ disabled: ["JP", "FR"],
      googleOnly: true, balancer: false }),
    tg_rules: JSON.stringify({ timeLimit: 60, noMove: true,
      countryOnly: false, blinkStart: true }),
    tg_tile_config: JSON.stringify({ id: "osm", customTpl: "" }),
    tg_cache_games: "10" };
  const b = boot(store, "");
  assert.strictEqual(b.T.VERSION, "1.10.16");
  const ex = b.T.exportData();
  assert.deepEqual(ex.settings.filter,
    { disabled: ["JP", "FR"], googleOnly: true, balancer: false });
  assert.deepEqual(ex.settings.rules,
    { timeLimit: 60, noMove: true, countryOnly: false,
      blinkStart: true });
  assert.strictEqual(ex.settings.tile.id, "osm");
  assert.strictEqual(ex.settings.cacheGames, 10);
  const sliced = JSON.parse(await b.T.exportTextSliced169(() => true));
  assert.deepEqual(sliced.settings, ex.settings,
    "sliced export settings identical");
  const raw = JSON.stringify(ex);
  assert(!/customKey|tomtomKey|maptilerKey|mapboxKey/.test(raw),
    "no tile keys in export");
}
// --- credential custom template never travels ---
{
  const store = { tg_rewash160: "1",
    tg_tile_config: JSON.stringify({ id: "custom",
      customTpl: "https://x.example/{z}/{x}/{y}.png?key=SECRET125" }) };
  const b = boot(store, "");
  const ex = b.T.exportData();
  assert.strictEqual(ex.settings.tile.customTpl, "",
    "credential template dropped at export");
  assert(!JSON.stringify(ex).includes("SECRET125"));
}
// --- parse caliber ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const ok = b.T.parseImport(impFile({ settings: {
    filter: { disabled: ["jp", "JP", "bad!", "FR"],
      googleOnly: true, balancer: false },
    rules: { timeLimit: 999, noMove: "yes", countryOnly: true },
    tile: { id: "carto-light", customTpl: "" },
    cacheGames: 7 } }));
  assert.deepEqual(ok.settings.filter,
    { disabled: ["JP", "FR"], googleOnly: true, balancer: false });
  assert.deepEqual(ok.settings.rules,
    { timeLimit: 0, noMove: false, countryOnly: true,
      blinkStart: false }, "rules sanitized");
  assert.strictEqual(ok.settings.tile.id, "esri-street",
    "dead carto migrates like boot");
  assert.strictEqual(ok.settings.cacheGames, null,
    "unoffered cache cap absent");
  const junk = b.T.parseImport(impFile({ settings: {
    tile: { id: "no-such-source" }, cacheGames: "10" } }));
  assert.strictEqual(junk.settings.tile, null,
    "unknown tile id absent, not defaulted");
  assert.strictEqual(junk.settings.cacheGames, null);
  assert.strictEqual(b.T.parseImport(impFile({})).settings, null,
    "old file settings absent");
}
// --- overwrite applies, merge + old file keep local ---
{
  const store = { tg_rewash160: "1",
    tg_filter: JSON.stringify({ disabled: ["DE"],
      googleOnly: false, balancer: true }),
    tg_tile_config: JSON.stringify({ id: "osm", customTpl: "" }),
    tg_cache_games: "20" };
  const b = boot(store, "");
  const file = impFile({ settings: {
    filter: { disabled: ["JP"], googleOnly: false,
      balancer: false },
    rules: { timeLimit: 180, noMove: true },
    tile: { id: "esri-satellite", customTpl: "" },
    cacheGames: 5 } });
  b.T.setPending124(b.T.parseImport(file));
  b.T.applyImport("merge", false);
  assert.deepEqual(b.T.getFilter125().disabled, ["DE"],
    "merge keeps local filter");
  assert.strictEqual(b.T.getTile125().id, "osm",
    "merge keeps local map source");
  b.T.setPending124(b.T.parseImport(file));
  b.T.applyImport("overwrite", false);
  assert.deepEqual(b.T.getFilter125(),
    { disabled: ["JP"], googleOnly: false, balancer: false },
    "overwrite takes file filter");
  assert.strictEqual(JSON.parse(store.tg_filter).disabled[0], "JP");
  assert.strictEqual(b.T.getRules125().timeLimit, 180);
  assert.strictEqual(b.T.getRules125().noMove, true);
  assert.strictEqual(b.T.getTile125().id, "esri-satellite");
  assert.strictEqual(JSON.parse(store.tg_tile_config).id,
    "esri-satellite");
  assert.strictEqual(b.T.cacheGamesLimit(), 5);
  b.T.setPending124(b.T.parseImport(impFile({})));
  b.T.applyImport("overwrite", false);
  assert.deepEqual(b.T.getFilter125().disabled, ["JP"],
    "old-file overwrite keeps local settings");
  assert.strictEqual(b.T.getTile125().id, "esri-satellite");
}
// --- unplayable imported filter keeps local, counts dropped ---
{
  const store = { tg_rewash160: "1",
    tg_filter: JSON.stringify({ disabled: [],
      googleOnly: false, balancer: true }) };
  const b = boot(store, "");
  // disable every country the mirror pool can draw, no token
  const codes = [...new Set(
    JSON.parse(JSON.stringify(b.T.exportData().index || [])))];
  const all = [];
  for (let a = 65; a <= 90; a++) for (let c = 65; c <= 90; c++)
    all.push(String.fromCharCode(a, c));
  const poolCodes = [...new Set((b.sandbox.TG_QUESTIONS || [])
    .map(q => q.country_code).filter(Boolean))];
  const imp = b.T.parseImport(impFile({ settings: {
    filter: { disabled: poolCodes.concat(all), googleOnly: true,
      balancer: true } } }));
  assert.strictEqual(imp.settings.filter.disabled.length, 300,
    "disabled cap 300");
  assert(imp.parseDropped115 >= all.length - 300,
    "disabled excess counted");
  b.T.setPending124(imp);
  b.T.applyImport("overwrite", false);
  assert.deepEqual(b.T.getFilter125().disabled, [],
    "unplayable filter refused, local kept");
  const done = b.events.map(e => { try { return JSON.parse(e); }
    catch (_) { return {}; } })
    .find(e => e.type === "importDone");
  assert(done && done.dropped >= 1, "refused filter counted dropped");
}
// --- promote priority: today+distinct first ---
{
  const store = { tg_rewash160: "1" };
  const b = boot(store, "tok125");
  const mk = (id, code, lat, lon, date) => ({ id, country: code,
    country_code: code, lat, lon, seq: "s" + id, year: YEAR,
    date: date || "", quality: 0.9, review_status: "unreviewed" });
  // pool order: JP today, JP today, FR today, DE undated
  b.T.pushQ125(mk("mly125a", "JP", 35.68, 139.69, today));
  b.T.pushQ125(mk("mly125b", "JP", 34.68, 135.50, today));
  b.T.pushQ125(mk("mly125c", "FR", 48.85, 2.35, today));
  b.T.pushQ125(mk("mly125d", "DE", 52.52, 13.40, ""));
  const n = b.T.promoteDuePool123(2);
  assert.strictEqual(n, 2);
  assert.deepEqual(b.T.standbyIds(),
    ["mly125a", "mly125c"],
    "today distinct-country promotes before same-country run");
}
// --- refill: spares merge at tail, distinct stream first ---
{
  const rows = [];
  const spec = [["880201", "JP", 35.68, 139.69, "Japan"],
    ["880202", "JP", 34.68, 135.50, "Japan"],
    ["880203", "JP", 43.06, 141.35, "Japan"],
    ["880204", "FR", 48.85, 2.35, "France"],
    ["880205", "DE", 52.52, 13.40, "Germany"]];
  for (const [id, code, lat, lon, name] of spec)
    rows.push([id, lat, lon, code, "seq" + id, 0, YEAR, 0.9,
      "a125", name, name, 4096, 2048]);
  const store = { tg_rewash160: "1",
    tg_index_v1: JSON.stringify(rows) };
  const fetchImpl = url => {
    const m = String(url).match(/graph\.mapillary\.com\/(\d+)\?/);
    if (!m) return Promise.reject(new Error("no sampling in stub"));
    const row = rows.find(r => r[0] === m[1]);
    return resp({ id: m[1], is_pano: true,
      thumb_2048_url: "https://x/" + m[1] + ".jpg",
      thumb_1024_url: "", width: 4096, height: 2048,
      quality_score: 0.9,
      captured_at: shift(today, -1) + "T00:00:00.000Z",
      creator: { username: "a125" }, sequence: row[4],
      computed_compass_angle: 10,
      computed_geometry: { coordinates: [row[2], row[1]] } });
  };
  const b = boot(store, "tok125", fetchImpl);
  b.T.refillStandby();
  for (let i = 0; i < 120 && b.T.standbyIds().length < 5; i++)
    await new Promise(r => setTimeout(r, 50));
  const ids = b.T.standbyIds();
  assert.strictEqual(ids.length, 5, "all five land, got " + ids);
  const codes = ids.map(id =>
    spec.find(s => "mly" + s[0] === id)[1]);
  assert.strictEqual(new Set(codes.slice(0, 3)).size, 3,
    "distinct countries occupy standby head: " + codes);
}
console.log("PASS test_1116");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
