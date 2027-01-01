// 1.10.21 regression: random-file preview reconciliation
// (seeded fuzz: preview drop counts / merge-new counts /
// index-new vs actual landing, both modes, drifted local
// stores included) and the drift it found -- settings
// preview line naming every present field in both states
// (off/default values land on overwrite too), refused
// filter and tile fallback/keep-local-template named,
// explicit-empty country practice clearing on overwrite,
// daily preview count in landing caliber (future parked
// days included), duplicate-name local collections
// healing so merge-by-name fill is unambiguous.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
assert(html.includes('id="homeFootVer">1.10.21<'), "footer version static 1.10.21");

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
    Math, JSON, Map, Set, Promise, URL, AbortController,
    fetch: () => Promise.reject(new Error("no net in stub")),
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
      setPending128: v => { _pendingImport = v; } };`, sandbox);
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
  version: "1.10.21",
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
assert.strictEqual(boot({ tg_rewash160: "1" }, "").T.VERSION, "1.10.21");

// --- settings line: every present field, both states ---
{
  const b = boot({ tg_rewash160: "1" }, "");
  const imp = b.T.parseImport(impFile({
    settings: { filter: { disabled: [], googleOnly: false,
        balancer: true },
      rules: { timeLimit: 0, noMove: false,
        countryOnly: false, blinkStart: false },
      tile: { id: "esri-street", customTpl: "" },
      cacheGames: 5, logOn: false, countryPractice: "" },
    nativeSettings: { themeMode: "system", dynamic: true,
      a11yFont: 1, reduceMotion: false, contrast: false,
      mapLeft: false, haptics: true, strength: "medium",
      reminderOn: false } }));
  assert(!imp.error);
  const s = b.T.previewLines126(imp, 0).settings;
  for (const want of ["仅 Google 关", "国家均衡 开", "标准规则",
      "地图源 esri-street", "缓存 5 局", "专练无", "保存日志关",
      "外观 跟随系统", "动态色开", "字号 1", "减弱动效关",
      "高对比关", "地图左手关", "震动开（中）", "提醒关"])
    assert(s.includes(want), "settings line has " + want + ": " + s);
  const imp2 = b.T.parseImport(impFile({
    settings: { filter: { disabled: ["JP"], googleOnly: true,
        balancer: false },
      rules: { timeLimit: 60, noMove: true,
        countryOnly: false, blinkStart: true },
      tile: { id: "osm", customTpl: "" },
      cacheGames: 10, logOn: true, countryPractice: "JP" },
    nativeSettings: { themeMode: "dark", dynamic: false,
      a11yFont: 1.3, reduceMotion: true, contrast: true,
      mapLeft: true, haptics: false, strength: "strong",
      reminderOn: true, reminderHour: 7, reminderMinute: 5 } }));
  const s2 = b.T.previewLines126(imp2, 0).settings;
  for (const want of ["禁用 1 国", "仅 Google 开", "国家均衡 关",
      "限时 60 秒", "禁移动", "眨眼开局", "地图源 osm",
      "专练 JP", "保存日志开", "外观 深色", "动态色关",
      "字号 1.3", "减弱动效开", "高对比开", "地图左手开",
      "震动关", "提醒 07:05"])
    assert(s2.includes(want), "settings line2 has " + want + ": " + s2);
  // absent fields stay silent
  const imp3 = b.T.parseImport(impFile({}));
  assert.strictEqual(b.T.previewLines126(imp3, 0).settings, "");
}

// --- refused filter named in preview, kept local on overwrite ---
{
  const b0 = boot({ tg_rewash160: "1" }, "");
  const codes = b0.T.filterCountries()
    .map(e => e.code).filter(c => /^[A-Z]{2}$/.test(c));
  const settings = { filter: { disabled: codes,
      googleOnly: false, balancer: true },
    rules: {}, tile: { id: "esri-street", customTpl: "" },
    cacheGames: 5, logOn: true, countryPractice: "JP" };
  for (const mode of ["merge", "overwrite"]) {
    const b = boot({ tg_rewash160: "1" }, "");
    const imp = b.T.parseImport(impFile({ settings }));
    const lines = b.T.previewLines126(imp, 0);
    assert(lines.settings.includes("无题可抽，覆盖保留本机筛选"),
      mode + " refused filter named: " + lines.settings);
    const pred = b.T.dropPreview128(imp, 0);
    b.T.setPending128(imp);
    b.T.applyImport(mode, false);
    const done = evOf(b).filter(e => e.type === "importDone").at(-1);
    assert.strictEqual(done.dropped, pred[mode],
      mode + " dropped matches");
    assert.deepEqual(b.T.filter129().disabled, [],
      mode + " local filter kept");
  }
  // playable filter: no refusal note
  const b = boot({ tg_rewash160: "1" }, "");
  const imp = b.T.parseImport(impFile({ settings: {
    filter: { disabled: ["JP"], googleOnly: false,
      balancer: true } } }));
  assert(!b.T.previewLines126(imp, 0).settings.includes("无题可抽"));
}

// --- tile landing truth: no-key fallback, keep-local template ---
{
  const tpl = "https://tiles.example.com/{z}/{x}/{y}.png";
  const local = { tg_rewash160: "1",
    tg_tile_config: JSON.stringify(
      { id: "custom", customTpl: tpl }) };
  // key source without a local key: config lands, esri serves
  let b = boot({ ...local }, "");
  let imp = b.T.parseImport(impFile({ settings: {
    tile: { id: "tomtom", customTpl: "" } } }));
  let s = b.T.previewLines126(imp, 0).settings;
  assert(s.includes("地图源 tomtom") &&
    s.includes("保留本机自定义模板") &&
    s.includes("本机无密钥，暂用 esri-street"),
    "tomtom no-key note: " + s);
  b.T.setPending128(imp);
  b.T.applyImport("overwrite", false);
  assert.strictEqual(b.T.tile129().id, "tomtom");
  assert.strictEqual(b.T.tile129().src, "esri-street",
    "fallback serves as previewed");
  assert.strictEqual(b.T.tile129().customTpl, tpl,
    "local template kept as previewed");
  // custom source, empty file template: local template serves
  b = boot({ ...local }, "");
  imp = b.T.parseImport(impFile({ settings: {
    tile: { id: "custom", customTpl: "" } } }));
  s = b.T.previewLines126(imp, 0).settings;
  assert(s.includes("地图源 custom") &&
    s.includes("保留本机自定义模板") &&
    !s.includes("暂用"), "custom keep-local note: " + s);
  b.T.setPending128(imp);
  b.T.applyImport("overwrite", false);
  assert.strictEqual(b.T.tile129().src, "custom");
  assert.strictEqual(b.T.tile129().customTpl, tpl);
  // custom source, no template anywhere: fallback named
  b = boot({ tg_rewash160: "1" }, "");
  imp = b.T.parseImport(impFile({ settings: {
    tile: { id: "custom", customTpl: "" } } }));
  s = b.T.previewLines126(imp, 0).settings;
  assert(s.includes("模板不可用，暂用 esri-street"),
    "custom empty note: " + s);
  b.T.setPending128(imp);
  b.T.applyImport("overwrite", false);
  assert.strictEqual(b.T.tile129().src, "esri-street");
  // file template travels and is named
  b = boot({ tg_rewash160: "1" }, "");
  imp = b.T.parseImport(impFile({ settings: {
    tile: { id: "custom", customTpl: tpl } } }));
  s = b.T.previewLines126(imp, 0).settings;
  assert(s.includes("（自定义模板）") && !s.includes("暂用"),
    "file template note: " + s);
  b.T.setPending128(imp);
  b.T.applyImport("overwrite", false);
  assert.strictEqual(b.T.tile129().customTpl, tpl);
  assert.strictEqual(b.T.tile129().src, "custom");
}

// --- country practice: explicit empty clears, absent/junk keep ---
for (const [fileVal, want] of [["", ""], ["JP", "JP"],
    [undefined, "US"], ["junk!", "US"], [" jp ", "JP"]]) {
  const settings = { logOn: true };
  if (fileVal !== undefined) settings.countryPractice = fileVal;
  const b = boot({ tg_rewash160: "1",
    tg_country_practice: "US" }, "");
  const imp = b.T.parseImport(impFile({ settings }));
  assert(!imp.error);
  b.T.setPending128(imp);
  b.T.applyImport("overwrite", false);
  assert.strictEqual(b.T.practice129(), want,
    "practice " + JSON.stringify(fileVal) + " -> " + want);
  const b2 = boot({ tg_rewash160: "1",
    tg_country_practice: "US" }, "");
  const imp2 = b2.T.parseImport(impFile({ settings }));
  b2.T.setPending128(imp2);
  b2.T.applyImport("merge", false);
  assert.strictEqual(b2.T.practice129(), "US",
    "merge keeps local practice");
}

// --- daily preview count in landing caliber ---
{
  const daily = {};
  for (let i = 0; i < 100; i++) daily[shift(today, -i)] = { total: 1000 };
  for (let i = 1; i <= 700; i++) daily[shift(today, i)] = { total: 1000 };
  const b = boot({ tg_rewash160: "1" }, "");
  const imp = b.T.parseImport(impFile({
    stats: { games: 1, streakBest: 0, daily, history: [] } }));
  assert(!imp.error);
  b.T.sendPreview129(imp);
  const pv = evOf(b).filter(e => e.type === "importPreview").at(-1);
  assert.strictEqual(pv.dailyDays, 400,
    "daily preview = final cap incl. future parked days");
  b.T.setPending128(imp);
  b.T.applyImport("overwrite", false);
  assert.strictEqual(Object.keys(b.T.stats().daily).length, 400,
    "overwrite lands the previewed daily count");
  // small future-only file: future days counted
  const b2 = boot({ tg_rewash160: "1" }, "");
  const d2 = {};
  d2[shift(today, 3)] = { total: 4500 };
  d2[shift(today, -1)] = { total: 4000 };
  const imp2 = b2.T.parseImport(impFile({
    stats: { games: 2, streakBest: 0, daily: d2, history: [] } }));
  b2.T.sendPreview129(imp2);
  const pv2 = evOf(b2).filter(e => e.type === "importPreview").at(-1);
  assert.strictEqual(pv2.dailyDays, 2, "future daily counted");
}

// --- duplicate-name local collections heal, merge fill unambiguous ---
{
  const store = { tg_rewash160: "1",
    tg_collections: JSON.stringify([
      { id: "c:1", name: "甲", qids: ["mly129a"] },
      { id: "c:2", name: "甲", qids: ["mly129b"] },
      { id: "c:3", name: "甲 2", qids: ["mly129c"] }]) };
  const b = boot({ ...store }, "");
  const names = b.T.collections().map(c => c.name);
  assert.strictEqual(new Set(names).size, 3,
    "duplicate names healed distinct: " + names.join("/"));
  assert.strictEqual(names[0], "甲");
  // merge fill for the healed second list lands there, count true
  const imp = b.T.parseImport(impFile({ collections: [
    { id: "c:x", name: names[1],
      qids: ["mly129b", "mly129d", "mly129e"] }] }));
  const lines = b.T.previewLines126(imp, 0);
  assert(lines.extra.includes("题单 0 份（补题 2）"),
    "preview fill: " + lines.extra);
  b.T.setPending128(imp);
  b.T.applyImport("merge", false);
  const cols = b.T.collections();
  assert.strictEqual(cols[1].qids.length, 3,
    "fill landed in the named list");
  assert.strictEqual(cols[0].qids.length, 1);
  assert.strictEqual(cols[2].qids.length, 1);
  assert.strictEqual(new Set(cols.map(c => c.name)).size, 3,
    "names stay distinct after save");
}

// --- seeded random-file fuzz: preview vs landing reconciliation ---
{
  const mulberry = seed => { let a = seed >>> 0; return () => {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const CODES = ["JP", "US", "FR", "DE", "CN", "BR", "AU", "IN",
    "GB", "IT", "ES", "KR", "MX", "CA", "RU", "ZA", "EG", "TR"];
  const gen = (rng, big) => {
    const R = (a, b2) => a + Math.floor(rng() * (b2 - a + 1));
    const pick = arr => arr[Math.floor(rng() * arr.length)];
    const chance = p => rng() < p;
    const qid = () => chance(0.55) ? "mly129q" + R(0, 60)
      : "mly129u" + R(0, 100000);
    const qids = n => Array.from({ length: n }, qid);
    const dateOff = () => chance(0.7) ? R(-120, 10)
      : chance(0.5) ? R(-900, -121) : R(11, 900);
    const results = n => Array.from({ length: n },
      () => ({ qid: qid(), score: R(0, 5000) }));
    const hist = () => {
      const mode = pick(["classic", "daily", "streak", "blink",
        "random", "country", "sprint", "collection", "practice"]);
      const n = mode === "streak" ? R(0, 20)
        : mode === "sprint" || mode === "collection" ? R(0, 12)
        : mode === "random" || mode === "practice" ? R(0, 3)
        : R(0, 7);
      const h = { date: shift(today, dateOff()), mode, n,
        total: R(0, 25000) };
      if (chance(0.75)) h.results = results(n);
      if (mode === "collection")
        h.collectionId = pick(["c:a", "topic:urban", "c:b"]);
      if (mode === "streak")
        h.variant = pick(["global|standard", "global|hard"]);
      return h; };
    const daily = {};
    for (let i = 0, n = big ? R(350, 900) : R(0, 60); i < n; i++)
      daily[shift(today, dateOff())] = chance(0.5)
        ? { total: R(0, 25000) }
        : { total: R(0, 25000), results: results(R(0, 7)) };
    const streakBests = {};
    for (let i = 0, n = big ? R(150, 450) : R(0, 12); i < n; i++)
      streakBests[chance(0.3)
        ? pick(["global|standard", "global|easy", "global|hard"])
        : "custom:" + [...new Set([pick(CODES), pick(CODES)])]
            .sort().join(",") + "|" + pick(["easy", "standard"])]
        = R(0, 200);
    const file = { app: "TuxunGuess", kind: "tuxunguess-export",
      schema: 1, version: "1.10.21",
      stats: { games: R(0, 500), streakBest: R(0, 100),
        streakBests, daily,
        history: Array.from(
          { length: big ? R(80, 260) : R(0, 60) }, hist),
        makeupUsed: Array.from(
          { length: big ? R(300, 900) : R(0, 40) },
          () => shift(today, dateOff())),
        makeupFolded: R(0, 100),
        makeupFoldedThrough: chance(0.5)
          ? shift(today, R(-900, 100)) : "" } };
    if (chance(0.9))
      file.favorites = qids(big ? R(400, 1200) : R(0, 120));
    if (chance(0.9)) file.collections = Array.from(
      { length: big ? R(8, 30) : R(0, 14) }, (_, i) => ({
        id: pick(["c:a", "topic:urban", "c:urban", "imp" + i,
          "c:x" + R(0, 20)]),
        name: pick(["甲", "乙", "丙", "丁", "戊", "己", "甲", "乙"]),
        qids: qids(chance(0.15) ? R(150, 450) : R(0, 30)) }));
    if (chance(0.9)) file.rulePresets = Array.from(
      { length: R(0, big ? 14 : 8) }, () => ({
        name: pick(["预设甲", "预设乙", "预设丙", "预设甲"]),
        rules: { timeLimit: pick([0, 30, 60]),
          noMove: chance(0.5), countryOnly: false,
          blinkStart: chance(0.3) } }));
    if (chance(0.85)) file.favCountries = Array.from(
      { length: big ? R(100, 300) : R(0, 40) },
      () => pick(CODES));
    if (chance(0.85)) file.favPlaces = Array.from(
      { length: big ? R(40, 140) : R(0, 20) }, () => ({
        code: pick(CODES),
        name: pick(["东京", "大阪", "纽约", "东京"]),
        country: pick(CODES),
        qids: qids(chance(0.15) ? R(30, 90) : R(0, 15)) }));
    if (chance(0.85)) { file.encounters = {};
      for (let i = 0, n = big ? R(1500, 4500) : R(0, 80);
          i < n; i++) {
        const past = Date.now() - R(0, 86400000 * 300);
        const fut = Date.now() + R(0, 86400000 * 300);
        file.encounters[qid() + (big ? "e" + i : "")] =
          chance(0.25) ? [0, 0, R(1, 5), fut]
          : chance(0.25) ? [R(1, 9), past, R(1, 5), fut]
          : [R(1, 9), past]; } }
    if (chance(0.85)) file.encounterStreets = Array.from(
      { length: big ? R(3000, 9000) : R(0, 80) }, (_, i) => ({
        id: chance(0.5) ? "mly129s" + R(0, 60)
          : "mly129su" + (big ? i : R(0, 100000)),
        lat: 35 + rng() * 10 - 5, lon: 139 + rng() * 10 - 5,
        at: Date.now() + (chance(0.3)
          ? R(1, 86400000 * 300) : -R(0, 86400000 * 300)) }));
    if (chance(0.85)) { file.qflags = {};
      for (let i = 0, n = big ? R(150, 500) : R(0, 60); i < n; i++)
        file.qflags[qid() + (big ? "f" + i : "")] =
          pick(["country", "load", "dup", "unsuitable"]); }
    if (chance(0.7)) file.officialTotal = R(0, 100000);
    if (chance(0.6)) file.index = Array.from(
      { length: R(0, 200) }, () => {
        const cluster = chance(0.5);
        return [chance(0.4) ? "129idx" + R(0, 80)
            : "129idxu" + R(0, 100000),
          cluster ? 35.68 + rng() * 0.004 : -60 + rng() * 130,
          cluster ? 139.69 + rng() * 0.004 : -180 + rng() * 360,
          pick(CODES), "seq" + R(0, 50), R(0, 359),
          pick([YEAR - 1, YEAR, YEAR + 1]), 0.9]; });
    if (chance(0.6)) file.settings = {
      filter: { disabled: Array.from({ length: R(0, 30) },
          () => pick(CODES)),
        googleOnly: chance(0.3), balancer: chance(0.8) },
      rules: { timeLimit: pick([0, 30, 60]), noMove: chance(0.5),
        countryOnly: false, blinkStart: false },
      tile: { id: pick(["esri-street", "osm", "tomtom", "custom"]),
        customTpl: "" },
      cacheGames: pick([5, 10, 20]), logOn: chance(0.5),
      countryPractice: chance(0.3) ? "" : pick(CODES) };
    if (chance(0.4)) file.nativeSettings = {
      themeMode: pick(["dark", "light", "system"]),
      dynamic: chance(0.5), a11yFont: pick([1, 1.15, 1.3]),
      reduceMotion: chance(0.5), contrast: chance(0.5),
      mapLeft: chance(0.5), haptics: chance(0.5),
      strength: pick(["light", "medium", "strong"]),
      reminderOn: chance(0.5), reminderHour: R(0, 23),
      reminderMinute: R(0, 59) };
    return file; };
  const parseMergeNew = s => {
    const out = {};
    const m = s.match(/合并新增：([^\n]*)/);
    if (!m || m[1].startsWith("无")) return out;
    for (const part of m[1].split(" · ")) {
      let mm;
      if (mm = part.match(/^历史 (\d+) 局$/)) out.history = +mm[1];
      else if (mm = part.match(/^每日 (\d+) 天$/)) out.daily = +mm[1];
      else if (mm = part.match(/^收藏 (\d+)$/)) out.favorites = +mm[1];
      else if (mm = part.match(/^题单 (\d+) 份(?:（补题 (\d+)）)?$/)) {
        out.collections = +mm[1]; out.colFill = +(mm[2] || 0); }
      else if (mm = part.match(/^收藏国家 (\d+)$/))
        out.favCountries = +mm[1];
      else if (mm = part.match(/^收藏市区 (\d+) 处(?:（补题 (\d+)）)?$/)) {
        out.favPlaces = +mm[1]; out.placeFill = +(mm[2] || 0); }
      else if (mm = part.match(/^预设 (\d+) 套$/)) out.presets = +mm[1];
      else if (mm = part.match(/^纠错标记 (\d+)$/)) out.qflags = +mm[1];
      else if (mm = part.match(/^遇到记录 (\d+) 条$/))
        out.encounters = +mm[1];
      else if (mm = part.match(/^遇到过的街 (\d+) 条$/))
        out.streets = +mm[1];
      else if (mm = part.match(/^累计抽题 \+(\d+)$/))
        out.official = +mm[1];
      else assert.fail("unparsed merge-new part: " + part);
    }
    return out; };
  const histKey = h => h.date + "|" + h.mode + "|" + h.total +
    "|" + h.n + "|" + (h.collectionId || "") + "|" +
    (h.variant || "") + "|" +
    (h.results || []).map(r => (r.qid || "") + ":" + r.score)
      .join(",");
  const histBase = h => h.date + "|" + h.mode + "|" + h.total +
    "|" + h.n + "|" + (h.collectionId || "") + "|" +
    (h.variant || "");
  const snap = b => { const T = b.T, st = T.stats(); return {
    histKeys: new Set((st.history || []).map(histKey)),
    histBases: new Set((st.history || []).map(histBase)),
    dailyKeys: new Set(Object.keys(st.daily || {})),
    fav: T.favorites().length,
    colsById: new Map(T.collections()
      .map(c => [c.id, c.qids.length])),
    colNames: T.collections().map(c => c.name),
    favC: T.favCountries().length,
    favP: new Map(T.favPlaces()
      .map(x => [x.code + "|" + x.name, x.qids.length])),
    presets: new Set(T.rulePresets().map(p => p.name)),
    qflags: new Set(Object.keys(T.qFlags())),
    enc: new Set(Object.keys(T.encounterLedger().counts)),
    streets: new Set(T.encounteredStreets().map(x => x.id)),
    official: T.officialTotal154(),
    indexLen: T.indexLen129() }; };
  let cases = 0;
  for (let iter = 0; iter < 36; iter++) {
    const seed = 129000 + iter;
    const rng = mulberry(seed * 2654435761);
    const localFile = gen(rng, iter % 7 === 6);
    const impObj = gen(rng, iter % 5 === 4);
    let baseStore;
    if (iter % 3 === 2) { // drifted local store, seeded raw
      const lf = localFile;
      baseStore = { tg_rewash160: "1",
        tg_stats02: JSON.stringify(lf.stats),
        tg_favorites: JSON.stringify(
          [...(lf.favorites || []), ...(lf.favorites || [])]),
        tg_collections: JSON.stringify(
          [...(lf.collections || []), ...(lf.collections || [])]),
        tg_rule_presets: JSON.stringify(lf.rulePresets || []),
        tg_fav_countries: JSON.stringify(lf.favCountries || []),
        tg_fav_places: JSON.stringify(lf.favPlaces || []),
        tg_qflags: JSON.stringify(lf.qflags || {}),
        tg_encounters: JSON.stringify(
          { v: 1, counts: lf.encounters || {} }),
        tg_encounter_streets: JSON.stringify(
          lf.encounterStreets || []),
        tg_official_total: String(lf.officialTotal || 0),
        tg_index_v1: JSON.stringify((lf.index || [])
          .map(r => [...r, "", "", "", 0, 0])) };
    } else {
      const b0 = boot({ tg_rewash160: "1" }, "");
      const imp0 = b0.T.parseImport(JSON.stringify(localFile));
      assert(!imp0.error, "local parse seed " + seed);
      b0.T.setPending128(imp0);
      b0.T.applyImport("merge", false);
      baseStore = JSON.parse(JSON.stringify(b0.store));
    }
    for (const mode of ["merge", "overwrite"]) {
      cases++;
      const store = JSON.parse(JSON.stringify(baseStore));
      const b = boot(store, seed % 4 === 0 ? "tok129" : "");
      const before = snap(b);
      const imp = b.T.parseImport(JSON.stringify(impObj));
      assert(!imp.error, "imp parse seed " + seed);
      const impSnap = JSON.stringify(imp);
      const indexNew = imp.index
        ? b.T.indexMergePreviewNew(imp.index) : -1;
      const lines = b.T.previewLines126(imp,
        imp.index ? b.T.overflow128() : 0);
      assert.strictEqual(JSON.stringify(imp), impSnap,
        "preview does not mutate pending import seed " + seed);
      const dm = lines.extra.match(
        /预计丢弃：合并 (\d+) 项 · 覆盖 (\d+) 项/);
      const predDrop = dm ? +dm[mode === "merge" ? 1 : 2] : 0;
      const mergeNew = parseMergeNew(lines.extra);
      b.T.setPending128(imp);
      b.T.applyImport(mode, false);
      const done = evOf(b).filter(e => e.type === "importDone").at(-1);
      assert(done, "importDone seed " + seed + " " + mode);
      assert.strictEqual(done.dropped, predDrop,
        "dropped seed " + seed + " " + mode +
        " pred " + predDrop + " actual " + done.dropped);
      const after = snap(b);
      if (imp.index)
        assert.strictEqual(after.indexLen - before.indexLen,
          indexNew, "indexNew seed " + seed + " " + mode);
      if (mode === "merge") {
        const st = b.T.stats();
        const actual = {
          history: (st.history || []).filter(h =>
            !before.histKeys.has(histKey(h)) &&
            !before.histBases.has(histBase(h))).length,
          daily: [...after.dailyKeys]
            .filter(d => !before.dailyKeys.has(d)).length,
          favorites: after.fav - before.fav,
          collections: (() => { const bc = [...before.colNames];
            let n = 0;
            for (const nm of after.colNames) {
              const i = bc.indexOf(nm);
              if (i >= 0) bc.splice(i, 1); else n++; }
            return n; })(),
          colFill: [...before.colsById].reduce((sum, [id, len]) =>
            sum + Math.max(0, (after.colsById.get(id) || 0) - len),
            0),
          favCountries: after.favC - before.favC,
          favPlaces: [...after.favP.keys()]
            .filter(n => !before.favP.has(n)).length,
          placeFill: [...before.favP].reduce((sum, [k, len]) =>
            sum + Math.max(0, (after.favP.get(k) || 0) - len), 0),
          presets: [...after.presets]
            .filter(n => !before.presets.has(n)).length,
          qflags: [...after.qflags]
            .filter(n => !before.qflags.has(n)).length,
          encounters: [...after.enc]
            .filter(n => !before.enc.has(n)).length,
          streets: [...after.streets]
            .filter(n => !before.streets.has(n)).length,
          official: Math.max(0, after.official - before.official),
        };
        for (const k in actual)
          if (mergeNew[k] != null)
            assert.strictEqual(mergeNew[k], actual[k],
              "mergeNew." + k + " seed " + seed +
              " pred " + mergeNew[k] + " actual " + actual[k]);
      }
    }
  }
  assert.strictEqual(cases, 72, "fuzz cases ran");
}

console.log("TEST1121_OK");
process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
