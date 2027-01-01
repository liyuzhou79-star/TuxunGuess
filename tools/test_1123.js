// 1.10.23 regression: settings landing quota failure
// (each JS settings field counts one dropped and
// reverts memory to disk, one failed field does not
// abort the rest, officialTotal cache only on landed
// write), sliced ledger/pool across midnight (one
// snapshot, day flip re-judges future lanes / pool
// keep tiers whole instead of landing torn caliber),
// local duplicate history games self-heal (same
// dedupe caliber as file parse, before cap/evidence).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.23<'), "footer version static 1.10.23");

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

function boot(store, token, clock) {
  const els = {}, events = [];
  class FakeImage {
    constructor() { this.complete = false; this.naturalWidth = 0; this.dataset = {}; }
    set src(v) { this._src = v; this.complete = true; this.naturalWidth = 256;
      if (this.onload) setTimeout(() => this.onload(), 0); }
    get src() { return this._src; }
    removeAttribute() { this._src = ""; }
  }
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...a) {
      super(...(a.length ? a
        : [RealDate.now() + (clock ? clock.offset : 0)])); }
    static now() {
      return RealDate.now() + (clock ? clock.offset : 0); } }
  const sandbox = {
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    Date: FakeDate,
    Math, JSON, Map, Set, Promise, URL, AbortController,
    fetch: () => Promise.reject(new Error("no net in stub")),
    performance: { now: () => Date.now() }, devicePixelRatio: 2,
    localStorage: {
      getItem: k => store[k] ?? null,
      setItem: (k, v) => { v = String(v);
        const q = store.__quota130;
        if (q && k in q && v.length > q[k])
          throw new Error("QuotaExceededError");
        store[k] = v; },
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
    globalThis.__T128 = { VERSION, todayStr, parseImport,
      applyImport, dropPreview128, indexMergePreviewNew,
      stats, favorites, collections, rulePresets,
      favCountries, favPlaces, qFlags, encounterLedger,
      encounteredStreets, filterCountries, officialTotal154,
      previewLines126: importPreviewLines126,
      sendPreview129: imp => tgImportPreviewSend171(imp,
        _importPreviewGen169),
      indexLen129: () => indexEntries().length,
      practice129: () => lastCountryCode,
      tile129: () => ({ id: tileConfig.id,
        customTpl: tileConfig.customTpl, src: tileSrc }),
      filter129: () => qFilter,
      overflow128: () => _indexPreviewOverflow128,
      setPending128: v => { _pendingImport = v; },
      exportTextSliced169, parseImportSliced130:
        parseImportSliced171,
      indexEntries130: () => indexEntries(),
      indexFuture130: indexFuture120,
      settings131: () => ({ filter: qFilter, rules,
        tile: tileConfig.id, src: tileSrc, logOn,
        practice: lastCountryCode,
        cacheGames: cacheGamesLimit() }),
      Q131: () => Q,
      flushLedgerSliced131: flushLedgerSliced168,
      savePoolSliced131: savePoolSliced168,
      setLedgerDirty131: () => { _ledgerDirty = true; },
      setPoolDirty131: () => { _poolDirty142 = true; },
      histDedupe131 };`, sandbox);
  return { T: sandbox.__T128, sandbox, store, events, els };
}

const dsOf = d => d.getFullYear() + "-" +
  String(d.getMonth() + 1).padStart(2, "0") + "-" +
  String(d.getDate()).padStart(2, "0");
const shift = (base, n) => { const d = new Date(base + "T00:00:00");
  d.setDate(d.getDate() + n); return dsOf(d); };
const today = dsOf(new Date());
const YEAR = new Date().getFullYear();
const impFile = extra => JSON.stringify(Object.assign({
  app: "TuxunGuess", kind: "tuxunguess-export", schema: 1,
  version: "1.10.23",
  stats: { games: 1, streakBest: 0, daily: {}, history: [] },
  favorites: [], collections: [], rulePresets: [] }, extra || {}));
const wait = ms => new Promise(r => setTimeout(r, ms));
const waitFor = async (b, pred) => {
  for (let i = 0; i < 200; i++) {
    if (evOf(b).some(pred)) return;
    await wait(100);
  }
};
const evOf = b => b.events.map(e => {
  try { return JSON.parse(e); } catch (_) { return {}; } });


(async () => {
assert.strictEqual(boot({ tg_rewash160: "1" }, "").T.VERSION,
  "1.10.23");
const row = (qid, score, extra) => Object.assign(
  { qid, score, country: "日本", countryCode: "JP",
    dist: 10, countryOk: score > 0 }, extra || {});
const game = (date, qid, score) => ({ date, mode: "classic",
  n: 1, total: score, results: [row(qid, score)] });
const done131 = b => evOf(b).filter(e => e.type === "importDone").pop();
const apply131 = (b, imp, mode) => {
  b.T.setPending128(imp); b.T.applyImport(mode, false);
  return done131(b); };

// --- settings landing quota: count + revert, no abort ---
{
  const settings = {
    filter: { disabled: ["US"], googleOnly: false,
      balancer: true },
    rules: { timeLimit: 60, noMove: true,
      countryOnly: false, blinkStart: false },
    tile: { id: "esri-street", customTpl: "" },
    cacheGames: 5, logOn: false, countryPractice: "FR" };
  const local = { tg_rewash160: "1",
    tg_filter: JSON.stringify({ disabled: [],
      googleOnly: false, balancer: true }),
    tg_rules: JSON.stringify({ timeLimit: 0,
      noMove: false, countryOnly: false, blinkStart: false }),
    tg_tile_config: JSON.stringify({ id: "osm",
      customTpl: "" }),
    tg_cache_games: "20", tg_log_on: "1",
    tg_country_practice: "JP" };
  // all six writes fail quota
  const store = Object.assign({}, local, { __quota130: {
    tg_filter: 0, tg_rules: 0, tg_tile_config: 0,
    tg_cache_games: 0, tg_log_on: 0,
    tg_country_practice: 0 } });
  const b = boot(store, "");
  const done = apply131(b,
    b.T.parseImport(impFile({ settings })), "overwrite");
  assert.strictEqual(done.dropped, 6,
    "six failed settings fields counted: " + done.dropped);
  const st = b.T.settings131();
  assert.strictEqual(st.filter.disabled.join(","), "",
    "filter reverted to disk value");
  assert.strictEqual(st.rules.timeLimit, 0, "rules reverted");
  assert.strictEqual(st.tile, "osm", "tile reverted");
  assert.strictEqual(st.logOn, true, "logOn reverted");
  assert.strictEqual(st.practice, "JP", "practice reverted");
  assert.strictEqual(st.cacheGames, 20, "cacheGames on disk");
  // only rules fails: the rest still land
  const store2 = Object.assign({}, local,
    { __quota130: { tg_rules: 0 } });
  const b2 = boot(store2, "");
  const done2 = apply131(b2,
    b2.T.parseImport(impFile({ settings })), "overwrite");
  assert.strictEqual(done2.dropped, 1,
    "only the failed field counted: " + done2.dropped);
  const st2 = b2.T.settings131();
  assert.strictEqual(st2.filter.disabled.join(","), "US",
    "filter landed past rules failure");
  assert.strictEqual(st2.rules.timeLimit, 0,
    "rules kept local");
  assert.strictEqual(st2.tile, "esri-street", "tile landed");
  assert.strictEqual(st2.logOn, false, "logOn landed");
  assert.strictEqual(st2.practice, "FR", "practice landed");
  assert.strictEqual(st2.cacheGames, 5, "cacheGames landed");
  assert.strictEqual(store2.tg_log_on, "0");
  // officialTotal quota: cache must not claim the value
  const store3 = { tg_rewash160: "1",
    tg_official_total: "7",
    __quota130: { tg_official_total: 0 } };
  const b3 = boot(store3, "");
  const done3 = apply131(b3, b3.T.parseImport(
    impFile({ officialTotal: 99 })), "merge");
  assert.strictEqual(done3.dropped, 1);
  assert.strictEqual(b3.T.officialTotal154(), 7,
    "officialTotal memory matches disk after quota fail");
}

// --- local duplicate history games self-heal ---
{
  const g1 = game(shift(today, -1), "mly131a", 4000);
  const g2 = game(shift(today, -2), "mly131b", 4975);
  const shed2 = { date: g2.date, mode: "classic", n: 1,
    total: 4975 };
  const g3 = game(shift(today, -3), "mly131c", 3000);
  const hist = [shed2, g3, JSON.parse(JSON.stringify(g1)),
    g2, JSON.parse(JSON.stringify(g1)),
    JSON.parse(JSON.stringify(shed2))];
  const store = { tg_rewash160: "1",
    tg_stats02: JSON.stringify({ games: 0, streakBest: 0,
      daily: {}, history: hist }) };
  const b = boot(store, "");
  const s = b.T.stats();
  assert.strictEqual(s.history.length, 3,
    "local duplicates deduped: " + s.history.length);
  const upgraded = s.history.find(h => h.date === g2.date);
  assert(upgraded.results && upgraded.results.length === 1,
    "full row upgraded the local shed copy");
  assert.strictEqual(s.games, 3,
    "games evidence counts distinct games: " + s.games);
  // duplicates do not crowd distinct games out of cap:
  // 100 distinct + 50 copies of the newest
  const many = [];
  for (let i = 0; i < 100; i++)
    many.push(game(shift(today, -1 - (i % 90)),
      "mly131m" + i, 1000 + i));
  for (let i = 0; i < 50; i++)
    many.push(JSON.parse(JSON.stringify(many[99])));
  const b2 = boot({ tg_rewash160: "1",
    tg_stats02: JSON.stringify({ games: 0, streakBest: 0,
      daily: {}, history: many }) }, "");
  assert.strictEqual(b2.T.stats().history.length, 100,
    "all 100 distinct games survive the cap");
}

// --- sliced ledger: snapshot + midnight re-judge ---
{
  const clock = { offset: 0 };
  const counts = {};
  for (let i = 0; i < 2500; i++)
    counts["mly131c" + i] = [1, Date.now() - 100000 - i];
  const futAt = Date.now() + 36 * 3600 * 1000;
  counts.mly131fut = [1, Date.now() - 1000, 3, futAt];
  const streets = [];
  for (let i = 0; i < 3995; i++)
    streets.push({ id: "mly131s" + i, seq: "",
      lat: 35, lon: 139, at: Date.now() - 10000000 + i });
  for (let i = 0; i < 10; i++)
    streets.push({ id: "mly131sf" + i, seq: "",
      lat: 36, lon: 140, at: Date.now() + 3600000 + i });
  const store = { tg_rewash160: "1",
    tg_encounters: JSON.stringify({ v: 1, counts }),
    tg_encounter_streets: JSON.stringify(streets) };
  const b = boot(store, "", clock);
  b.T.encounterLedger(); b.T.encounteredStreets();
  b.T.setLedgerDirty131();
  const p = b.T.flushLedgerSliced131();
  // mutate live tables mid-slice + cross midnight (+2d)
  b.T.encounterLedger().counts.mly131late = [9, Date.now()];
  clock.offset = 2 * 24 * 3600 * 1000;
  await p;
  const landedCounts = JSON.parse(store.tg_encounters).counts;
  assert.strictEqual(JSON.stringify(landedCounts.mly131fut), JSON.stringify([3, futAt]),
    "future lane folded under the new day: "
    + JSON.stringify(landedCounts.mly131fut));
  const landedStreets = JSON.parse(store.tg_encounter_streets);
  assert.strictEqual(landedStreets.length, 4000);
  assert(landedStreets.some(x => x.id === "mly131sf0"),
    "future streets due after midnight kept");
  assert(landedStreets.every((x, i) => i === 0
    || landedStreets[i - 1].at <= x.at),
    "streets re-capped in due order under the new day");
  // no flip: mid-slice mutation stays out of the snapshot
  const clock2 = { offset: 0 };
  const counts2 = {};
  for (let i = 0; i < 2500; i++)
    counts2["mly131d" + i] = [1, Date.now() - 1000 - i];
  const store2 = { tg_rewash160: "1",
    tg_encounters: JSON.stringify({ v: 1, counts: counts2 }),
    tg_encounter_streets: "[]" };
  const b2 = boot(store2, "", clock2);
  b2.T.encounterLedger();
  b2.T.setLedgerDirty131();
  const p2 = b2.T.flushLedgerSliced131();
  b2.T.encounterLedger().counts.mly131late2 = [9, Date.now()];
  await p2;
  assert(!JSON.parse(store2.tg_encounters)
    .counts.mly131late2,
    "late count did not tear into the sliced snapshot");
}

// --- sliced pool: tiers re-judged across midnight ---
{
  const clock = { offset: 0 };
  const b = boot({ tg_rewash160: "1" }, "", clock);
  const Q = b.T.Q131();
  const mk = (id, date) => ({ id, country: "Japan",
    country_cn: "日本", country_code: "JP", lat: 35,
    lon: 139, author: "", heading: 0,
    year: +today.slice(0, 4), date, w: 0, h: 0,
    remote: "https://example.invalid/" + id + ".jpg",
    remoteLow: "", seq: "", imgId: id, quality: 0.9 });
  for (let i = 0; i < 650; i++)
    Q.push(mk("mly131due" + i, shift(today, -1)));
  for (let i = 0; i < 10; i++)
    Q.push(mk("mly131fut" + i, shift(today, 1)));
  b.T.setPoolDirty131();
  const p = b.T.savePoolSliced131();
  clock.offset = 24 * 3600 * 1000; // tomorrow arrives
  await p;
  const pool = JSON.parse(b.store.tg_official_pool);
  assert.strictEqual(pool.items.length, 600);
  assert(pool.items.some(q => q.id === "mly131fut0"),
    "newly-due question kept under new-day tiers, "
    + "not crowded out as yesterday filler");
  assert(!pool.items.some(q => q.id === "mly131due0"),
    "oldest due shed by cap under new caliber");
}

console.log("test_1123 OK");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
