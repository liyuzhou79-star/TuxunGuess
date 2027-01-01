// Regression: offline country boxes must label known interior
// cities correctly and never label a foreign capital as a
// neighbouring box country (ambiguous -> null -> online gate).
const fs = require("fs"), vm = require("vm"), assert = require("assert");
const html = fs.readFileSync(__dirname + "/../app/src/main/assets/index.html", "utf8");
const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
const questionsJs = fs.readFileSync(__dirname + "/../app/src/main/assets/questions.js", "utf8");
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
const els = {}, store = {};
class FakeImage {
  constructor() { this.complete = false; this.naturalWidth = 0; this.dataset = {}; }
  set src(v) { this.complete = true; this.naturalWidth = 3840; if (this.onload) setTimeout(() => this.onload(), 0); }
  get src() { return this._src; }
}
const sandbox = {
  console, setTimeout, clearTimeout, setInterval, clearInterval,
  Math, JSON, Map, Set, Promise, URL,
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
store.tg_index_v1 = JSON.stringify([
  ["x1",50.85,4.35,"BE","",null,0,null,"","Belgium","比利时",0,0],
  ["x2",48.85,2.35,"FR","",null,0,null,"","France","法国",0,0]]);
vm.runInContext(questionsJs, sandbox);
vm.runInContext(script + `\nglobalThis.__geoTest = { offlineGeo, rewashPool150, rewashIndexRow160, Q, OFFLINE_GEO, OFFLINE_GEO_GUARDS, indexEntries };`, sandbox);
const offlineGeo = sandbox.__geoTest.offlineGeo;

// [lat, lon, expected code or null for ambiguous/online]
const cases = [
  [55.75, 37.62, null],      // Moscow: RU box starts at lon 60
  [61.0, 100.0, "RU"],       // Siberia interior
  [34.0, 108.9, "CN"],       // Xi'an interior
  [30.0, 31.2, "EG"],        // Cairo
  [26.0, 32.0, "EG"],        // Egypt interior
  [28.0, 2.0, "DZ"],         // Algeria interior
  [9.0, 38.7, "ET"],         // Addis Ababa
  [-6.8, 39.3, null],        // Dar es Salaam coast: TZ box lon<=39
  [-8.0, 35.0, "TZ"],        // Tanzania interior
  [-18.9, 47.5, "MG"],       // Antananarivo
  [30.0, 69.0, "PK"],        // Pakistan interior
  [32.0, 53.0, "IR"],        // Iran interior
  [21.9, 96.1, "MM"],        // Mandalay
  [48.85, 2.35, "FR"],       // Paris
  [51.5, -0.12, "GB"],       // London
  [35.7, 139.7, "JP"],       // Tokyo
  [-33.9, 151.2, "AU"],      // Sydney
  [40.7, -74.0, null],       // New York: US interior box lon>=-110..-85 excludes coast
  [39.0, -98.0, "US"],       // Kansas interior
  [0.0, 0.0, null],          // Gulf of Guinea: no box
  // 1.4.0 new interior boxes (capitals / interior cities)
  [50.85, 4.35, "BE"], [45.81, 15.98, "HR"], [46.05, 14.51, "SI"],
  [43.86, 18.41, "BA"], [44.82, 20.46, "RS"], [41.33, 19.82, "AL"],
  [42.44, 19.26, "ME"], [41.99, 21.43, "MK"], [42.27, 42.70, "GE"],
  [40.19, 44.51, "AM"], [40.41, 49.87, "AZ"], [53.90, 27.56, "BY"],
  [47.01, 28.86, "MD"], [32.08, 34.78, "IL"], [31.95, 35.93, "JO"],
  [25.20, 55.27, "AE"], [25.29, 51.53, "QA"], [23.59, 58.41, "OM"],
  [36.80, 10.18, "TN"], [14.72, -17.44, "SN"], [0.35, 32.58, "UG"],
  [-1.94, 30.06, "RW"], [-15.39, 28.32, "ZM"], [-17.83, 31.05, "ZW"],
  [3.85, 11.50, "CM"], [-25.26, -57.58, "PY"], [10.48, -66.90, "VE"],
  [9.93, -84.09, "CR"], [14.63, -90.51, "GT"], [8.98, -79.52, "PA"],
  [17.97, 102.60, "LA"], [42.40, 77.50, "KG"], [27.47, 89.64, "BT"],
  [39.65, 66.96, "UZ"], [39.00, 59.50, "TM"], [38.56, 68.79, "TJ"],
  [-29.31, 27.48, "LS"], [-26.31, 31.13, "SZ"], [-18.14, 178.44, "FJ"],
  [-6.72, 147.00, "PG"],
  // 1.4.0 wrong-label fixes: neighbours must go online (null),
  // never take the box country
  [2.04, 45.34, null],       // Mogadishu: was ET
  [7.50, 34.80, null],       // South Sudan east: was ET
  [-13.96, 33.77, null],     // Lilongwe: was MZ
  [31.50, 66.50, null],      // Kandahar side: was PK
  [33.30, 44.40, "IQ"],      // Baghdad: 1.5.0 IQ box (was online)
  [32.00, 48.70, null],      // Iraq east strip inside IR box: guard
  [25.00, 0.00, null],       // Mali north inside DZ box: guard
  [42.87, 74.59, null],      // Bishkek: was KZ, now online (guard strip)
  [43.24, 76.89, "KZ"],      // Almaty still KZ
  [13.75, 100.50, "TH"],     // Bangkok still TH
  [44.43, 26.10, "RO"],      // Bucharest still RO
  // 1.5.0 Central America / Caribbean / West+Central Africa + gaps
  [14.08, -87.21, "HN"], [13.69, -89.22, "SV"], [12.11, -86.24, "NI"],
  [17.25, -88.77, "BZ"], [18.54, -72.34, "HT"], [18.47, -69.93, "DO"],
  [25.04, -77.35, "BS"], [10.65, -61.52, "TT"], [18.47, -66.11, "PR"],
  [6.80, -58.16, "GY"], [5.85, -55.17, "SR"],
  [13.51, 2.11, "NE"], [12.37, -1.52, "BF"], [5.36, -4.01, "CI"],
  [12.13, 15.04, "TD"], [4.39, 18.56, "CF"], [-4.26, 15.27, "CG"],
  [0.39, 9.45, "GA"], [29.38, 47.99, "KW"], [26.23, 50.59, "BH"],
  [33.89, 35.50, "LB"], [36.20, 37.15, "SY"], [33.31, 44.36, "IQ"],
  [34.53, 69.17, "AF"], [15.37, 44.19, "YE"], [49.61, 6.13, "LU"],
  [-9.43, 159.95, "SB"], [-17.74, 168.31, "VU"], [-13.85, -171.75, "WS"],
  [15.50, -4.00, "ML"], [20.00, -10.00, "MR"], [9.50, -10.00, "GN"],
  [8.50, -11.50, null],      // SL/GN overlap: ambiguous -> online
  [7.80, -8.00, null],       // LR/GN/CI corner: no interior box -> online
  [20.00, 0.00, null],       // ML/NE/DZ desert corner: no box
  [18.54, -71.90, null],     // HT/DO border strip -> online
  [6.32, -10.80, null],      // Monrovia coast: outside LR interior
  [9.64, -13.58, null],      // Conakry coast: outside GN interior
  // 1.6.0 MV/BN/TL + Pacific capitals
  [4.18, 73.51, "MV"], [4.94, 114.95, "BN"], [-8.56, 125.57, "TL"],
  [-21.14, -175.20, "TO"], [1.43, 173.00, "KI"], [6.96, 158.21, "FM"],
  [7.12, 171.27, "MH"], [7.50, 134.58, "PW"], [-0.52, 166.92, "NR"],
  [-8.52, 179.20, "TV"], [-22.27, 166.46, "NC"], [-17.55, -149.56, "PF"],
  [-21.24, -159.78, "CK"],
  [4.75, 115.00, null],      // Limbang (MY) south of BN box -> online
  [-10.16, 123.60, null],    // Kupang (ID) west of TL box -> online
  [3.50, 73.50, null],       // Maldives south atolls outside MV box
];
let pass = 0;
for (const [lat, lon, want] of cases) {
  const got = offlineGeo(lat, lon);
  const code = got ? got.code : null;
  assert.strictEqual(code, want, `offlineGeo(${lat},${lon}) = ${code}, want ${want}`);
  pass++;
}
// 1.5.0 pool rewash: positive contradiction relabels, ambiguous untouched
const Q150 = sandbox.__geoTest.Q, rewash150 = sandbox.__geoTest.rewashPool150;
const before150 = Q150.length;
Q150.push({id:"t1",lat:18.54,lon:-72.34,country:"Dominican Republic",country_cn:"x",country_code:"DO"});
Q150.push({id:"t2",lat:0,lon:0,country:"Nowhere",country_cn:"x",country_code:"XX"});
Q150.push({id:"t3",lat:48.85,lon:2.35,country:"France",country_cn:"x",country_code:"FR"});
const changed150 = rewash150();
assert.strictEqual(Q150[before150].country_code, "HT", "Haiti row relabelled");
assert.strictEqual(Q150[before150+1].country_code, "XX", "ambiguous row untouched");
assert.strictEqual(Q150[before150+2].country_code, "FR", "correct row untouched");
assert.ok(changed150 >= 1, "rewash reports changes");
// 1.6.0 index-row rewash: proven GOOGLE_NORMAL label fixed, proven
// non-normal label left alone (row must survive indexRowOk), blank
// names filled from the verdict
const rwIdx160 = sandbox.__geoTest.rewashIndexRow160;
const rowA160 = ["a1", 50.85, 4.35, "FR", "", null, 0, null, "", "France", "x", 0, 0];
assert.strictEqual(rwIdx160(rowA160), 2, "Brussels row code fixed");
assert.strictEqual(rowA160[3], "BE"); assert.strictEqual(rowA160[9], "Belgium");
const rowB160 = ["b1", 4.18, 73.51, "US", "", null, 0, null, "", "United States", "x", 0, 0];
assert.strictEqual(rwIdx160(rowB160), 0, "MV verdict not GOOGLE_NORMAL: untouched");
assert.strictEqual(rowB160[3], "US");
const rowC160 = ["c1", 50.85, 4.35, "BE", "", null, 0, null, "", "", "", 0, 0];
assert.strictEqual(rwIdx160(rowC160), 1, "blank names filled");
assert.strictEqual(rowC160[9], "Belgium"); assert.ok(rowC160[10]);
const rowD160 = ["d1", 0, 0, "XX", "", null, 0, null, "", "", "", 0, 0];
assert.strictEqual(rwIdx160(rowD160), 0, "ambiguous row untouched");
// 1.7.0 lat-band index must be verdict-identical to the full scan:
// grid + every box/guard corner and edge midpoint + seeded random
const GEO170 = sandbox.__geoTest.OFFLINE_GEO, GRD170 = sandbox.__geoTest.OFFLINE_GEO_GUARDS;
function refGeo170(lat, lon) {
  for (const b of GRD170) if (lat>=b[0]&&lat<=b[1]&&lon>=b[2]&&lon<=b[3]) return null;
  let hit = null;
  for (const b of GEO170) if (lat>=b[1]&&lat<=b[2]&&lon>=b[3]&&lon<=b[4]) {
    if (hit) return null; hit = b; }
  return hit ? hit[0] : null; }
let eq170 = 0;
function check170(lat, lon) {
  const a = offlineGeo(lat, lon), b = refGeo170(lat, lon);
  assert.strictEqual(a ? a.code : null, b, `band verdict ${lat},${lon}`);
  eq170++; }
for (let la = -85; la <= 85; la += 0.37)
  for (let lo = -180; lo < 180; lo += 0.53) check170(la, lo);
for (const b of GEO170) {
  check170(b[1], b[3]); check170(b[1], b[4]);
  check170(b[2], b[3]); check170(b[2], b[4]);
  check170((b[1]+b[2])/2, (b[3]+b[4])/2);
  check170(b[1]-1e-9, (b[3]+b[4])/2); check170(b[2]+1e-9, (b[3]+b[4])/2); }
for (const g of GRD170) {
  check170(g[0], g[2]); check170(g[1], g[3]);
  check170((g[0]+g[1])/2, (g[2]+g[3])/2); }
let seed170 = 170;
const rnd170 = () => { seed170 = (seed170*1103515245+12345) % 2147483648;
  return seed170/2147483648; };
for (let i = 0; i < 60000; i++) check170(rnd170()*180-90, rnd170()*360-180);
check170(90, 0); check170(-90, 0); check170(85, 180); check170(-85, -180);
// 1.7.0 rewash marker: a clean load stamps it. 1.8.0 defers the
// boot index load to idle slices, so load explicitly first (the
// deferred path itself is covered by test_coldstart180.js).
assert.strictEqual(sandbox.__geoTest.indexEntries().length, 2, "seeded rows kept");
assert.strictEqual(store.tg_rewash160, "1", "clean load stamps marker");
console.log(`PASS offline-geo: ${pass}/${cases.length} cases + rewash ${changed150} + index-rewash + band-eq ${eq170} + marker`);
process.exit(0);
