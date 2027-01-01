// Regression for the official-pool repeat bug:
// 1) a sampling request must use a Mapillary-valid bbox (<0.01 deg^2);
// 2) five classic draws (25 questions) must have no repeated street.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");

function makeEl(id) {
  const el = { id, style: {}, children: [], className: "", textContent: "", innerHTML: "",
    disabled: false, dataset: {}, clientWidth: 400, clientHeight: 500, width: 0, height: 0,
    listeners: {}, value: "", _cls: new Set(),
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
const els = {}, store = {};
class FakeImage {
  constructor() { this.complete = false; this.naturalWidth = 0; this.dataset = {}; }
  set src(v) { this.complete = true; this.naturalWidth = 3840; if (this.onload) setTimeout(() => this.onload(), 0); }
  get src() { return this._src; }
}
const sandbox = {
  console, setTimeout, clearTimeout, setInterval, clearInterval, Math, JSON, Map, Set, Promise, URL,
  performance: { now: () => Date.now() }, devicePixelRatio: 2,
  localStorage: { getItem: k => store[k] ?? null,
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; } },
  document: { getElementById: id => els[id] || (els[id] = makeEl(id)),
    querySelectorAll: () => [], addEventListener: () => {}, hidden: false },
  Image: FakeImage, requestAnimationFrame: () => {}, confirm: () => true,
  navigator: {}, atob: s => Buffer.from(s, "base64").toString("binary"),
  escape, unescape, decodeURIComponent,
};
sandbox.window = sandbox;
sandbox.TGNative = { onEvent: () => {}, cachePath: () => "", mapillaryToken: () => "" };
sandbox.addEventListener = () => {};
vm.createContext(sandbox);
vm.runInContext(questionsJs, sandbox);
vm.runInContext(script + `
  globalThis.__repeatTest = {
    get Q(){return Q}, pickBalanced, markRecent, mlyTokenRefresh, qGeneratable,
    sanitizeQuestion, qMutated, sampleRandomSlot, sameStreet,
    resetRecent(){ _recentCache=null; _recentSnapCache=null; },
    resetQById(){ _qById=null; _qByIdGen=-1; _qByIdSize=-1; },
  };`, sandbox);
const T = sandbox.__repeatTest;
const tick = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  // --- sampling chain: reject the historical 0.25-degree half-width bbox ---
  const token = "tok-bbox-regression";
  sandbox.TGNative.mapillaryToken = () => token;
  T.mlyTokenRefresh();
  let requests = 0, n = 0;
  const bboxAreas = [];
  sandbox.fetch = async (url) => {
    const u = String(url);
    if (u.includes("nominatim.openstreetmap.org")) {
      return { ok: true, status: 200,
        json: async () => ({ address: { country_code: "fr", country: "France" } }) };
    }
    assert(u.includes("graph.mapillary.com/images"), "unexpected fetch " + u);
    requests++;
    const bbox = new URL(u).searchParams.get("bbox").split(",").map(Number);
    const area = Math.abs((bbox[2] - bbox[0]) * (bbox[3] - bbox[1]));
    bboxAreas.push(area);
    if (area >= 0.01) return { ok: false, status: 400,
      json: async () => ({ error: { message: "bbox too large" } }) };
    const lat = (bbox[1] + bbox[3]) / 2, lon = (bbox[0] + bbox[2]) / 2;
    const data = [];
    for (let i = 0; i < 3; i++) {
      const id = "bboxRegression" + (++n);
      data.push({
        id, is_pano: true, width: 3000, height: 1500, quality_score: 0.9,
        thumb_2048_url: "https://example.com/" + id + ".jpg",
        creator: { username: "u" + id }, captured_at: "2024-05-01T00:00:00Z",
        sequence: "seq" + id,
        computed_geometry: { coordinates: [lon + i * 0.008, lat + i * 0.008] },
        compass_angle: 90,
      });
    }
    return { ok: true, status: 200, json: async () => ({ data }) };
  };
  const funnel = { at: Date.now(), anchors: 0, ok: 0, fail: 0, returned: 0,
    small: 0, aspect: 0, quality: 0, seq: 0, date: 0, author: 0, geo: 0,
    far: 0, near: 0, dup: 0, added: 0 };
  const before = T.Q.filter(q => String(q.id).startsWith("mly")).length;
  let sampled = 0;
  for (let slot = 0; slot < 9; slot++) {
    const r = await T.sampleRandomSlot(token, funnel, null);
    sampled += r.added;
  }
  const after = T.Q.filter(q => String(q.id).startsWith("mly")).length;
  assert(requests > 0, "sampling made no Graph API request");
  assert(bboxAreas.every(a => a < 0.01),
    "Mapillary bbox area must be <0.01 square degrees: " + bboxAreas.join(","));
  assert(sampled >= 25 && after - before === sampled,
    "valid bbox must refill the pool (sampled=" + sampled + ")");

  // token stays on for draws; these are the only drawable questions
  sandbox.fetch = undefined;
  delete store["tg_recent"]; delete store["tg_recent_snap"];
  delete store["tg_upcoming"]; delete store["tg_daily_frozen"];
  T.resetRecent(); T.resetQById();
  for (let i = 0; i < 5; i++) {
    const q = T.sanitizeQuestion({
      id: "mlyOld" + i, country: "France", country_cn: "法国",
      country_code: "FR", lat: 45 + i * 0.02, lon: 5 + i * 0.02,
      author: "old", remote: "https://example.com/old" + i + ".jpg",
      seq: "seqOld" + i, imgId: "old" + i, quality: 0.9,
      w: 3000, h: 1500, year: 2024, review_status: "unreviewed",
    });
    assert(q, "seed old question valid");
    T.Q.push(q);
  }
  T.qMutated();

  const all = [], allSeq = [];
  for (let round = 0; round < 5; round++) {
    const draw = T.pickBalanced(5);
    assert.strictEqual(draw.length, 5, "round " + round + " draw must have 5 questions");
    const ids = draw.map(i => T.Q[i].id);
    const seqs = draw.map(i => T.Q[i].seq);
    assert.strictEqual(new Set(ids).size, 5, "round " + round + " duplicate id");
    assert.strictEqual(new Set(seqs).size, 5, "round " + round + " duplicate street sequence");
    for (let a = 0; a < draw.length; a++)
      for (let b = a + 1; b < draw.length; b++)
        assert(!T.sameStreet(T.Q[draw[a]], T.Q[draw[b]]),
          "round " + round + " repeated street " + ids[a] + "/" + ids[b]);
    ids.forEach((id, k) => T.markRecent(id, T.Q[draw[k]]));
    all.push(...ids); allSeq.push(...seqs);
  }
  assert.strictEqual(new Set(all).size, 25, "five rounds must expose 25 distinct questions");
  assert.strictEqual(new Set(allSeq).size, 25, "five rounds must expose 25 distinct streets");
  console.log("PASS repeat-fix: bbox area max=" + Math.max(...bboxAreas) +
    " sampled=" + sampled + " / 25 distinct streets across 5 draws");
  process.exit(0);
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
