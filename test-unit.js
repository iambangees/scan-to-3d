/* Scan to 3D — unit tests for helpers.js */
const H = require("./site/helpers.js");
let pass = 0, fail = 0;
function ok(n, c) { if (c) { pass++; } else { fail++; console.log("FAIL —", n); } }
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

/* angles */
ok("normalize 370", H.normalizeAngle(370) === 10);
ok("normalize -90", H.normalizeAngle(-90) === 270);
ok("angleToFrame 0/24", H.angleToFrame(0, 24) === 0);
ok("angleToFrame 15/24", H.angleToFrame(15, 24) === 1);
ok("angleToFrame 359/24 wraps", H.angleToFrame(359, 24) === 0);
ok("angleToFrame 180/24", H.angleToFrame(180, 24) === 12);
ok("angleToFrame negative", H.angleToFrame(-15, 24) === 23);
ok("frameAngle 12/24", H.frameAngle(12, 24) === 180);
ok("float halfway", near(H.angleToFrameFloat(7.5, 24), 0.5));
ok("float wrap", near(H.angleToFrameFloat(352.5, 24), 23.5));

/* frame selection */
ok("select all when fewer", H.selectEvenFrames(10, 24).length === 10);
ok("select 24 of 240", H.selectEvenFrames(240, 24).length === 24);
ok("select even spacing", JSON.stringify(H.selectEvenFrames(100, 4)) === "[0,25,50,75]");
ok("select empty", H.selectEvenFrames(0, 24).length === 0);
ok("prompt start", /Frame the object/.test(H.capturePrompt(0, 24)));
ok("prompt done", /Full circle/.test(H.capturePrompt(24, 24)));

/* mesh + STL */
const gw = 10, gh = 8;
const heights = new Float32Array(gw * gh).fill(5);
const tris = H.buildTriangles(heights, gw, gh, 90, 70);
ok("triangle count formula", tris.length / 3 === H.meshTriangleCount(gw, gh));
const buf = H.trianglesToSTLBuffer(tris);
const dv = new DataView(buf);
ok("STL size", buf.byteLength === 84 + (tris.length / 3) * 50);
ok("STL header text", String.fromCharCode(...new Uint8Array(buf.slice(0, 10))) === "Scan to 3D");
ok("STL count field", dv.getUint32(80, true) === tris.length / 3);
ok("STL first normal finite", isFinite(dv.getFloat32(84, true)));
ok("STL vertex within bounds", dv.getFloat32(84 + 12, true) >= 0 && dv.getFloat32(84 + 12, true) <= 90);

/* heights */
const b = new Float32Array([0, 1]);
ok("litho bright thin", near(H.heightsFromBrightness(b, 2, 1, "litho", 3)[1], 0.8));
ok("litho dark thick", near(H.heightsFromBrightness(b, 2, 1, "litho", 3)[0], 3));
ok("relief bright raised", near(H.heightsFromBrightness(b, 2, 1, "relief", 3)[1], 4.2));

/* depth -> heights */
const depth = new Float32Array([0, 0.4, 0.7, 1, 0.02]);
const dh = H.depthToHeights(depth, 5, 1, 30, 2);
ok("depth bg flattened", dh[0] === 2 && dh[4] === 2);
ok("depth nearest tallest", near(dh[3], 32));
ok("depth mid between", dh[2] > 2 && dh[2] < 32);

/* silhouette dome: dark square on light bg */
const W = 40, Hh = 30, gray = new Float32Array(W * Hh).fill(0.9);
for (let j = 8; j < 22; j++) for (let i = 12; i < 28; i++) gray[j * W + i] = 0.2;
const sil = H.silhouetteHeights(gray, W, Hh, 20, 2);
ok("silhouette mask ratio", sil.maskRatio > 0.15 && sil.maskRatio < 0.25);
ok("silhouette centre tallest", near(sil.heights[15 * W + 20], 22, 0.5));
ok("silhouette corner is base", sil.heights[0] === 2);
ok("silhouette edge lower than centre", sil.heights[8 * W + 20] < sil.heights[15 * W + 20]);
const blank = H.silhouetteHeights(new Float32Array(100).fill(0.5), 10, 10, 20, 2);
ok("silhouette blank = base", blank.maskRatio === 0 && blank.heights[50] === 2);

/* zip */
ok("crc32 known vector", H.crc32(new TextEncoder().encode("123456789")) === 0xCBF43926);
const zip = H.zipStore([
  { name: "a/hello.txt", data: new TextEncoder().encode("hello world") },
  { name: "a/frame-001.jpg", data: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]) },
]);
const zdv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
ok("zip local sig", zdv.getUint32(0, true) === 0x04034b50);
ok("zip end sig", zdv.getUint32(zip.length - 22, true) === 0x06054b50);
ok("zip entry count", zdv.getUint16(zip.length - 22 + 10, true) === 2);
ok("zip contains payload", new TextDecoder().decode(zip).includes("hello world"));
ok("zip central offset sane", zdv.getUint32(zip.length - 22 + 16, true) < zip.length);

/* misc */
ok("slugify", H.slugify("My Water Bottle!") === "my-water-bottle");
ok("slugify empty", H.slugify("") === "scan");
ok("formatBytes MB", H.formatBytes(27258801) === "26.0 MB");
ok("formatBytes KB", H.formatBytes(2048) === "2 KB");


/* capture quality guard + coverage (24 Dec rotation) */
function qGray(fn) {
  const w = 96, h = 72, g = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) g[j * w + i] = fn(i, j);
  return H.frameQuality(g, w, h);
}
const qChecker = qGray((i, j) => ((i + j) % 2 ? 0.85 : 0.15));
ok("quality checker sharp", qChecker.verdict === "sharp" && !qChecker.bad);
const qSquare = qGray((i, j) => (i > 28 && i < 68 && j > 16 && j < 56 ? 0.2 : 0.85));
ok("quality sharp square sharp", qSquare.verdict === "sharp");
const qBlur = qGray((i, j) => {
  const d = Math.max(28 - i, i - 68, 16 - j, j - 56);
  const t = Math.min(1, Math.max(0, (d + 6) / 12));
  return 0.2 + 0.65 * t;
});
ok("quality blurred square blurry", qBlur.verdict === "blurry" && qBlur.bad);
ok("quality sharp >> blurry score", qSquare.sharpness > qBlur.sharpness * 5);
ok("quality flat frame blurry", qGray(() => 0.5).verdict === "blurry");
ok("quality dark frame", qGray((i, j) => ((i + j) % 2 ? 0.06 : 0.01)).verdict === "dark");
ok("quality washed out", qGray(() => 0.97).verdict === "bright");
ok("quality brightness mean", near(qChecker.brightness, 0.5, 0.01));
ok("guard off keeps blurry", H.qualityAction("blurry", "off") === "keep");
ok("guard warn flags blurry", H.qualityAction("blurry", "warn") === "warn");
ok("guard warn flags soft", H.qualityAction("soft", "warn") === "warn");
ok("guard reject drops blurry", H.qualityAction("blurry", "reject") === "reject");
ok("guard reject drops dark", H.qualityAction("dark", "reject") === "reject");
ok("guard reject keeps soft (warn only)", H.qualityAction("soft", "reject") === "warn");
ok("guard reject keeps sharp", H.qualityAction("sharp", "reject") === "keep");
const qSum = H.qualitySummary([qChecker, qBlur, null, qGray(() => 0.03)]);
ok("summary counts", qSum.counts.sharp === 1 && qSum.counts.blurry === 1 && qSum.counts.dark === 1);
ok("summary bad indices", JSON.stringify(qSum.badIdx) === "[1,3]");
ok("summary assessed skips null", qSum.assessed === 3);
ok("coverage empty", H.coverageInfo(0, 24).state === "empty" && H.coverageInfo(0, 24).pct === 0);
ok("coverage low", H.coverageInfo(5, 24).state === "low");
ok("coverage usable half", H.coverageInfo(12, 24).state === "usable" && H.coverageInfo(12, 24).pct === 0.5);
ok("coverage next angle", H.coverageInfo(12, 24).nextDeg === 180 && H.coverageInfo(12, 24).stepDeg === 15);
ok("coverage 36 step 10", H.coverageInfo(5, 36).stepDeg === 10 && H.coverageInfo(5, 36).nextDeg === 50);
ok("coverage full caps pct", H.coverageInfo(30, 24).state === "full" && H.coverageInfo(30, 24).pct === 1);
ok("coverage remaining", H.coverageInfo(20, 24).remaining === 4);

/* viewer depth: turntable, jumps, pins (27 Dec rotation) */
ok("turntable slow 15", H.turntableDegPerSec("slow") === 15);
ok("turntable steady 36", H.turntableDegPerSec("steady") === 36);
ok("turntable fast 72", H.turntableDegPerSec("fast") === 72);
ok("turntable unknown falls back steady", H.turntableDegPerSec("warp") === 36 && H.normalizeSpinSpeed("warp") === "steady");
ok("angleDelta wrap forward", H.angleDelta(350, 10) === 20);
ok("angleDelta wrap back", H.angleDelta(10, 350) === -20);
ok("angleDelta half turn", H.angleDelta(0, 180) === 180);
ok("angleLabel cardinal", H.angleLabel(0) === "Front" && H.angleLabel(90) === "Right" &&
   H.angleLabel(180) === "Back" && H.angleLabel(270) === "Left");
ok("angleLabel diagonal + wrap", H.angleLabel(45) === "Front-right" && H.angleLabel(359) === "Front" && H.angleLabel(-90) === "Left");
ok("angle jumps four sides", H.ANGLE_JUMPS.length === 4 && H.ANGLE_JUMPS[2].deg === 180);
ok("pin normalize trims/caps", H.normalizePin({ id: "a", angle: 370, label: "  charging   port  " }).angle === 10 &&
   H.normalizePin({ id: "a", angle: 10, label: "  charging   port  " }).label === "charging port");
ok("pin normalize rejects no angle", H.normalizePin({ label: "x" }) === null && H.normalizePin(null) === null);
ok("pin default label", H.normalizePin({ angle: 5 }).label === "Pin");
const pins1 = H.upsertPin([], { id: "a", angle: 90, label: "Port" });
const pins2 = H.upsertPin(pins1, { id: "b", angle: 10, label: "Logo" });
ok("pins sorted by angle", pins2.length === 2 && pins2[0].label === "Logo" && pins2[1].label === "Port");
const pins3 = H.upsertPin(pins2, { id: "c", angle: 90.4, label: "USB-C port" });
ok("pin upsert replaces same spot", pins3.length === 2 && pins3[1].label === "USB-C port" && pins3[1].id === "a");
ok("pin cap respected", H.upsertPin(pins2, { id: "d", angle: 200, label: "Extra" }, 2).length === 2);
ok("nearest pin within tolerance", H.nearestPin(pins2, 96, 7.5).label === "Port");
ok("nearest pin outside tolerance null", H.nearestPin(pins2, 140, 7.5) === null);
ok("nearest pin wraps circle", H.nearestPin([{ id: "e", angle: 358, label: "Seam" }], 2, 7.5).label === "Seam");
ok("sortPins drops invalid", H.sortPins([{ angle: 30, label: "ok" }, { label: "bad" }, null]).length === 1);

/* --- export depth: presets + print estimate + handoff (30 Dec) --- */
ok("detail presets 4, grids grow", H.MESH_DETAIL_PRESETS.length === 4 &&
  H.MESH_DETAIL_PRESETS.every((p, i, a) => i === 0 || p.grid > a[i - 1].grid));
ok("detail default balanced 160", H.meshDetailPreset("nope").grid === 160 && H.normalizeMeshDetail("ultra") === "ultra");
ok("size presets 4", H.PRINT_SIZE_PRESETS.length === 4 && H.PRINT_SIZE_PRESETS[1].widthMM === 80);
ok("bed normalize", H.normalizeBed(256) === 256 && H.normalizeBed(999) === 220 && H.normalizeBed("x") === 220);
const est = H.printEstimate({ widthMM: 80, depthMM: 30, aspect: 0.75, detail: "balanced", bedMM: 220 });
ok("estimate grid from detail+aspect", est.gw === 160 && est.gh === 120);
ok("estimate height from aspect", near(est.heightMM, 60, 0.01));
ok("estimate triangles = mesh formula", est.triangles === H.meshTriangleCount(160, 120));
ok("estimate stl bytes", est.stlBytes === 84 + est.triangles * 50);
ok("estimate solid volume + PLA upper bound", near(est.solidVolumeCm3, 80 * 60 * 32 / 1000, 0.01) &&
  near(est.plaGramsSolid, est.solidVolumeCm3 * 1.24, 0.01));
ok("estimate fits 220 bed", est.fitsBed && !est.tightFit);
const estBig = H.printEstimate({ widthMM: 200, depthMM: 60, aspect: 1.4, detail: "ultra", bedMM: 180 });
ok("estimate too big for 180 bed", !estBig.fitsBed);
ok("estimate tight fit flagged", H.printEstimate({ widthMM: 218, depthMM: 30, aspect: 0.5, bedMM: 220 }).tightFit === true);
ok("ultra triangles > draft", H.printEstimate({ detail: "ultra" }).triangles >
  H.printEstimate({ detail: "draft" }).triangles * 4);
ok("estimate clamps junk", H.printEstimate({ widthMM: -5, aspect: 99 }).widthMM === 10);
const rm = H.meshroomReadme(24);
ok("readme states photos not mesh", /photos, not a mesh/.test(rm));
ok("readme frame count + spacing", /24 photos/.test(rm) && /15 degrees/.test(rm));
ok("readme meshroom + colmap + blender steps", /alicevision\.org/.test(rm) && /colmap\.github\.io/.test(rm) && /Blender/.test(rm));
ok("readme failure fixes", /36 frames/.test(rm) && /Glass, mirrors/.test(rm));

/* --- icon registry (quality bar: zero emoji UI) --- */
const IC = require("./site/icons.js");
const fsx = require("fs");
ok("icon registry 30+", Object.keys(IC.ICONS).length >= 30);
ok("icon() renders svg", IC.icon("cubeScan").indexOf("<svg") === 0);
ok("icon() fallback", IC.icon("nope").indexOf("<svg") === 0);
const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
["site/index.html", "site/app.js", "site/icons.js"].forEach(f =>
  ok("no emoji in " + f, !emojiRe.test(fsx.readFileSync(__dirname + "/" + f, "utf8"))));
const htmlx = fsx.readFileSync(__dirname + "/site/index.html", "utf8");
const usedx = [...htmlx.matchAll(/data-icon="([a-zA-Z]+)"/g)].map(m => m[1]);
ok("every data-icon registered (" + usedx.length + " slots)", usedx.length >= 30 && usedx.every(n => !!IC.ICONS[n]));
ok("sw caches icons.js", fsx.readFileSync(__dirname + "/site/sw.js", "utf8").indexOf("icons.js") >= 0);

console.log(pass + "/" + (pass + fail) + " unit tests passed");
process.exit(fail ? 1 : 0);
