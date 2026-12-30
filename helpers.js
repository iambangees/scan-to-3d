/* Scan to 3D — pure helpers (UMD: browser global ScanHelpers + Node require) */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ScanHelpers = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------- angles / frames ---------- */
  function normalizeAngle(deg) {
    let a = deg % 360;
    if (a < 0) a += 360;
    return a;
  }
  /* angle (deg, any range) -> nearest frame index for n evenly spaced frames */
  function angleToFrame(deg, n) {
    if (!n || n < 1) return 0;
    const step = 360 / n;
    return ((Math.round(normalizeAngle(deg) / step) % n) + n) % n;
  }
  function frameAngle(i, n) { return n > 0 ? (i * 360 / n) : 0; }
  /* fractional frame position for crossfade interpolation */
  function angleToFrameFloat(deg, n) {
    if (!n || n < 1) return 0;
    return normalizeAngle(deg) / (360 / n);
  }
  /* pick `target` evenly spaced indices out of `count` (all if count<=target) */
  function selectEvenFrames(count, target) {
    if (count <= 0) return [];
    if (target >= count) return Array.from({ length: count }, (_, i) => i);
    const out = [];
    for (let k = 0; k < target; k++) out.push(Math.floor(k * count / target));
    return out;
  }
  function capturePrompt(captured, target) {
    if (captured >= target) return "Full circle done — tap Finish scan";
    if (captured === 0) return "Frame the object in the ring, then capture";
    const pct = captured / target;
    if (pct < 0.25) return "Move slowly to your right, keep the object centred…";
    if (pct < 0.5) return "Keep going right — you're a quarter round";
    if (pct < 0.75) return "Halfway — now showing the back, keep moving right";
    return "Almost full circle — a few more steps right";
  }

  /* ---------- capture quality / coverage ----------
     frameQuality estimates sharpness from the strongest gradients in a
     downscaled grayscale frame (top 2% mean gradient). A sharp frame has
     hard edges somewhere (object outline, texture, label); motion blur
     spreads those edges and the top gradients collapse. It is an
     estimate: a plain matte object on a plain background can read
     "soft" even in focus, so the UI warns by default and only rejects
     when the user opts in. gray: Float32Array [0,1], gw x gh. */
  function frameQuality(gray, gw, gh) {
    let sum = 0, dark = 0, bright = 0;
    for (let k = 0; k < gray.length; k++) {
      sum += gray[k];
      if (gray[k] < 0.05) dark++;
      if (gray[k] > 0.95) bright++;
    }
    const brightness = gray.length ? sum / gray.length : 0;
    const grads = [];
    for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) {
      const k = j * gw + i;
      grads.push(Math.abs(gray[k + 1] - gray[k]) + Math.abs(gray[k + gw] - gray[k]));
    }
    grads.sort((a, b) => b - a);
    const topN = Math.max(1, Math.round(grads.length * 0.02));
    let topSum = 0;
    for (let k = 0; k < topN; k++) topSum += grads[k];
    const sharpness = grads.length ? topSum / topN : 0;
    let verdict, label;
    if (brightness < 0.10) { verdict = "dark"; label = "Too dark"; }
    else if (brightness > 0.93) { verdict = "bright"; label = "Washed out"; }
    else if (sharpness < 0.10) { verdict = "blurry"; label = "Blurry"; }
    else if (sharpness < 0.22) { verdict = "soft"; label = "Soft"; }
    else { verdict = "sharp"; label = "Sharp"; }
    return {
      sharpness, brightness,
      darkRatio: gray.length ? dark / gray.length : 0,
      brightRatio: gray.length ? bright / gray.length : 0,
      verdict, label,
      bad: verdict === "blurry" || verdict === "dark" || verdict === "bright",
    };
  }
  /* guard modes: "off" (badges only), "warn" (badges + message),
     "reject" (camera shots that read blurry/dark/washed-out are dropped) */
  function qualityAction(verdict, mode) {
    if (mode === "off" || verdict === "sharp") return "keep";
    if (mode === "reject" && verdict !== "soft") return "reject";
    return "warn";
  }
  function qualitySummary(qualities) {
    const counts = { sharp: 0, soft: 0, blurry: 0, dark: 0, bright: 0 };
    const badIdx = [];
    let worst = -1, worstSharp = Infinity;
    (qualities || []).forEach((q, i) => {
      if (!q) return;
      if (counts[q.verdict] != null) counts[q.verdict]++;
      if (q.bad) badIdx.push(i);
      if (q.sharpness < worstSharp) { worstSharp = q.sharpness; worst = i; }
    });
    return { counts, badIdx, worst, assessed: (qualities || []).filter(Boolean).length };
  }
  /* Coverage assumes even steps around the circle (the app cannot know
     the true angle of each shot), so the UI labels it as an estimate. */
  function coverageInfo(count, target) {
    const t = Math.max(1, target || 24);
    const stepDeg = 360 / t;
    const pct = Math.min(1, count / t);
    let state, label;
    if (count === 0) { state = "empty"; label = "No frames yet — start at the front of the object"; }
    else if (count < 8) { state = "low"; label = "Keep going — a scan needs at least 8 frames"; }
    else if (count < t) { state = "usable"; label = "Usable already — keep walking for the full circle"; }
    else { state = "full"; label = "Full circle covered — ready to finish"; }
    return {
      pct, stepDeg, remaining: Math.max(0, t - count),
      nextDeg: Math.round((count % t) * stepDeg) % 360,
      state, label,
    };
  }

  /* ---------- viewer depth: turntable, angle jumps, pins ----------
     Angles assume frame 1 is the front and frames are evenly spaced
     around the circle (true for guided capture; an estimate for
     uploads), so the UI labels Front/Right/Back/Left as approximate. */
  const TURNTABLE_SPEEDS = { slow: 15, steady: 36, fast: 72 };
  function turntableDegPerSec(key) {
    return TURNTABLE_SPEEDS[key] || TURNTABLE_SPEEDS.steady;
  }
  function normalizeSpinSpeed(key) {
    return TURNTABLE_SPEEDS[key] ? key : "steady";
  }
  /* shortest signed delta from one angle to another, in (-180, 180] */
  function angleDelta(from, to) {
    let d = normalizeAngle(to) - normalizeAngle(from);
    if (d > 180) d -= 360;
    if (d <= -180) d += 360;
    return d;
  }
  function angleLabel(deg) {
    const a = normalizeAngle(deg);
    const names = ["Front", "Front-right", "Right", "Back-right",
      "Back", "Back-left", "Left", "Front-left"];
    return names[Math.round(a / 45) % 8];
  }
  const ANGLE_JUMPS = [
    { key: "front", label: "Front", deg: 0 },
    { key: "right", label: "Right", deg: 90 },
    { key: "back", label: "Back", deg: 180 },
    { key: "left", label: "Left", deg: 270 },
  ];
  /* A pin marks an angle worth returning to (a label, a crack, a port).
     Labels are trimmed/capped; angles normalised. Invalid -> null. */
  function normalizePin(raw) {
    if (!raw || !isFinite(raw.angle)) return null;
    const label = String(raw.label || "").trim().replace(/\s+/g, " ").slice(0, 40);
    return {
      id: String(raw.id || ""),
      angle: Math.round(normalizeAngle(raw.angle) * 10) / 10,
      label: label || "Pin",
    };
  }
  function sortPins(pins) {
    return (pins || []).map(normalizePin).filter(Boolean)
      .sort((a, b) => a.angle - b.angle);
  }
  /* Add a pin, replacing any existing pin within 1 degree (same spot,
     new label) instead of stacking duplicates. Cap keeps the rail legible. */
  function upsertPin(pins, pin, cap) {
    const p = normalizePin(pin);
    const list = sortPins(pins);
    if (!p) return list;
    const i = list.findIndex(q => Math.abs(angleDelta(q.angle, p.angle)) < 1);
    if (i >= 0) list[i] = Object.assign({}, list[i], { label: p.label });
    else if (list.length < (cap || 24)) list.push(p);
    return sortPins(list);
  }
  function nearestPin(pins, deg, tolerance) {
    let best = null, bestD = Infinity;
    for (const p of sortPins(pins)) {
      const d = Math.abs(angleDelta(p.angle, deg));
      if (d < bestD) { bestD = d; best = p; }
    }
    return best && bestD <= (tolerance == null ? 7.5 : tolerance) ? best : null;
  }

  /* ---------- mesh / STL ---------- */
  /* heights: Float32Array gw*gh top Z (mm), back at z=0. Returns flat vertex list. */
  function buildTriangles(h, gw, gh, widthMM, heightMM) {
    const dx = widthMM / (gw - 1), dy = heightMM / (gh - 1);
    const tris = [];
    const P = (i, j) => [i * dx, j * dy, h[j * gw + i]];
    const B = (i, j) => [i * dx, j * dy, 0];
    const quad = (a, b, c, d) => { tris.push(a, b, c, a, c, d); };
    for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++)
      quad(P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j));
    for (let i = 0; i < gw - 1; i++) {
      quad(B(i, 0), B(i + 1, 0), P(i + 1, 0), P(i, 0));
      quad(B(i, gh - 1), P(i, gh - 1), P(i + 1, gh - 1), B(i + 1, gh - 1));
    }
    for (let j = 0; j < gh - 1; j++) {
      quad(B(0, j), P(0, j), P(0, j + 1), B(0, j + 1));
      quad(B(gw - 1, j), B(gw - 1, j + 1), P(gw - 1, j + 1), P(gw - 1, j));
    }
    for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++)
      quad(B(i, j), B(i + 1, j), B(i + 1, j + 1), B(i, j + 1));
    return tris;
  }
  function trianglesToSTLBuffer(tris) {
    const n = tris.length / 3;
    const buf = new ArrayBuffer(84 + n * 50);
    const dv = new DataView(buf);
    const header = "Scan to 3D - binary STL";
    for (let i = 0; i < header.length && i < 80; i++) dv.setUint8(i, header.charCodeAt(i));
    dv.setUint32(80, n, true);
    let o = 84;
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1; nx /= len; ny /= len; nz /= len;
      dv.setFloat32(o, nx, true); dv.setFloat32(o + 4, ny, true); dv.setFloat32(o + 8, nz, true);
      const vs = [a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]];
      for (let k = 0; k < 9; k++) dv.setFloat32(o + 12 + k * 4, vs[k], true);
      dv.setUint16(o + 48, 0, true);
      o += 50;
    }
    return buf;
  }
  function heightsFromBrightness(b, gw, gh, mode, maxThick) {
    const out = new Float32Array(gw * gh);
    for (let k = 0; k < b.length; k++) {
      out[k] = mode === "litho"
        ? 0.8 + (1 - b[k]) * (maxThick - 0.8)
        : 1.2 + b[k] * maxThick;
    }
    return out;
  }
  /* depth values in [0,1] (1 = nearest) -> heights on a base plate.
     Background (depth < bgCut) is flattened to the base so the object stands out. */
  function depthToHeights(depth, gw, gh, depthMM, baseMM, bgCut) {
    const out = new Float32Array(gw * gh);
    const cut = bgCut == null ? 0.08 : bgCut;
    let lo = 1, hi = 0;
    for (let k = 0; k < depth.length; k++) { if (depth[k] > cut) { lo = Math.min(lo, depth[k]); hi = Math.max(hi, depth[k]); } }
    if (hi <= lo) { lo = 0; hi = 1; }
    for (let k = 0; k < depth.length; k++) {
      const t = depth[k] <= cut ? 0 : Math.min(1, Math.max(0, (depth[k] - lo) / (hi - lo)));
      out[k] = baseMM + t * depthMM;
    }
    return out;
  }
  /* Silhouette dome: guess background from image corners, mask the object,
     height = chamfer distance inside the mask (a smooth dome). Rough but
     printable — an honest fallback when no depth model is available.
     gray: Float32Array [0,1]. Returns {heights, maskRatio}. */
  function silhouetteHeights(gray, gw, gh, depthMM, baseMM, threshold) {
    const corner = [];
    const cs = Math.max(1, Math.floor(Math.min(gw, gh) * 0.08));
    for (let j = 0; j < cs; j++) for (let i = 0; i < cs; i++) {
      corner.push(gray[j * gw + i], gray[j * gw + (gw - 1 - i)],
                  gray[(gh - 1 - j) * gw + i], gray[(gh - 1 - j) * gw + (gw - 1 - i)]);
    }
    corner.sort((a, b) => a - b);
    const bg = corner[Math.floor(corner.length / 2)];
    const thr = threshold == null ? 0.12 : threshold;
    const mask = new Uint8Array(gw * gh);
    let inside = 0;
    for (let k = 0; k < gray.length; k++) {
      mask[k] = Math.abs(gray[k] - bg) > thr ? 1 : 0;
      inside += mask[k];
    }
    /* chamfer distance transform (two passes) */
    const INF = 1e6, dist = new Float32Array(gw * gh);
    for (let k = 0; k < dist.length; k++) dist[k] = mask[k] ? INF : 0;
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const k = j * gw + i; if (!mask[k]) continue;
      let m = dist[k];
      if (i > 0) m = Math.min(m, dist[k - 1] + 1);
      if (j > 0) m = Math.min(m, dist[k - gw] + 1);
      if (i > 0 && j > 0) m = Math.min(m, dist[k - gw - 1] + 1.414);
      if (i < gw - 1 && j > 0) m = Math.min(m, dist[k - gw + 1] + 1.414);
      dist[k] = m;
    }
    let maxD = 0;
    for (let j = gh - 1; j >= 0; j--) for (let i = gw - 1; i >= 0; i--) {
      const k = j * gw + i; if (!mask[k]) continue;
      let m = dist[k];
      if (i < gw - 1) m = Math.min(m, dist[k + 1] + 1);
      if (j < gh - 1) m = Math.min(m, dist[k + gw] + 1);
      if (i < gw - 1 && j < gh - 1) m = Math.min(m, dist[k + gw + 1] + 1.414);
      if (i > 0 && j < gh - 1) m = Math.min(m, dist[k + gw - 1] + 1.414);
      dist[k] = m; if (m > maxD) maxD = m;
    }
    const heights = new Float32Array(gw * gh);
    for (let k = 0; k < heights.length; k++) {
      const t = maxD > 0 ? Math.sqrt(Math.min(1, dist[k] / maxD)) : 0;
      heights[k] = baseMM + t * depthMM;
    }
    return { heights, maskRatio: inside / (gw * gh), bg };
  }
  function meshTriangleCount(gw, gh) {
    return 4 * (gw - 1) * (gh - 1) + 4 * (gw - 1) + 4 * (gh - 1);
  }

  /* ---------- export depth: detail/size presets + print estimate ---------- */
  /* Mesh detail = sampling grid across the frame. Bigger grid captures finer
     relief but the STL grows with the square of the grid (50 bytes/triangle),
     so each preset states its grid plainly. */
  const MESH_DETAIL_PRESETS = [
    { id: "draft", label: "Draft", grid: 96, blurb: "Fast, small file — chunky shapes and test prints" },
    { id: "balanced", label: "Balanced", grid: 160, blurb: "The everyday setting" },
    { id: "fine", label: "Fine", grid: 224, blurb: "More relief detail, bigger file" },
    { id: "ultra", label: "Ultra", grid: 288, blurb: "Most detail this relief can hold — large file, slower on phones" }
  ];
  function normalizeMeshDetail(id) {
    return MESH_DETAIL_PRESETS.some(p => p.id === id) ? id : "balanced";
  }
  function meshDetailPreset(id) {
    return MESH_DETAIL_PRESETS.find(p => p.id === normalizeMeshDetail(id));
  }
  const PRINT_SIZE_PRESETS = [
    { id: "pocket", label: "Pocket", widthMM: 50, depthMM: 18 },
    { id: "desk", label: "Desk", widthMM: 80, depthMM: 30 },
    { id: "shelf", label: "Shelf", widthMM: 120, depthMM: 42 },
    { id: "large", label: "Large", widthMM: 180, depthMM: 60 }
  ];
  const BED_PRESETS = [180, 220, 256, 300];
  function normalizeBed(mm) {
    const n = Math.round(Number(mm));
    return BED_PRESETS.includes(n) ? n : 220;
  }
  /* Live print estimate from the chosen settings. aspect = frame height/width.
     Material is an honest UPPER bound: the solid box the relief fits inside,
     in PLA at 1.24 g/cm3. A real slicer with infill uses less, and the relief
     itself is shallower than the box over most of its area — never present
     this as the filament you will use. */
  function printEstimate(opts) {
    const o = opts || {};
    const widthMM = Math.min(400, Math.max(10, Number(o.widthMM) || 80));
    const depthMM = Math.min(200, Math.max(1, Number(o.depthMM) || 30));
    const baseMM = o.baseMM == null ? 2 : Math.max(0, Number(o.baseMM) || 0);
    const aspect = Math.min(3, Math.max(0.2, Number(o.aspect) || 0.75));
    const detail = meshDetailPreset(o.detail);
    const gw = detail.grid;
    const gh = Math.max(2, Math.round(gw * aspect));
    const heightMM = widthMM * gh / gw;
    const triangles = meshTriangleCount(gw, gh);
    const stlBytes = 84 + triangles * 50;
    const solidVolumeCm3 = widthMM * heightMM * (depthMM + baseMM) / 1000;
    const plaGramsSolid = solidVolumeCm3 * 1.24;
    const bedMM = normalizeBed(o.bedMM);
    const fitsBed = widthMM <= bedMM && heightMM <= bedMM;
    const tightFit = fitsBed && (bedMM - Math.max(widthMM, heightMM) < 6);
    return { widthMM, heightMM, depthMM, baseMM, totalDepthMM: depthMM + baseMM,
      aspect, detail: detail.id, gw, gh, triangles, stlBytes,
      solidVolumeCm3, plaGramsSolid, bedMM, fitsBed, tightFit };
  }
  /* Frame-pack handoff text (goes in the ZIP as README.txt). The pack is
     photos, not a mesh — say so, and give the real next steps + fixes. */
  function meshroomReadme(frameCount) {
    const n = Math.max(0, Math.round(Number(frameCount) || 0));
    const step = n > 0 ? Math.round(360 / n) : 0;
    return "Scan to 3D - frame pack\n" +
      "========================\n\n" +
      n + " photos taken walking around the object" +
      (step ? " (roughly " + step + " degrees apart)" : "") + ".\n" +
      "This pack is photos, not a mesh yet. Reconstruction happens free on a PC:\n\n" +
      "Meshroom (easiest)\n" +
      "1. Install Meshroom free from alicevision.org (Windows/Linux; needs a\n" +
      "   reasonably modern PC, an NVIDIA GPU helps a lot).\n" +
      "2. Unzip this pack, drag all frame-*.jpg photos into Meshroom's Images panel.\n" +
      "3. Press Start and wait - a full circle of photos can take 10-60 minutes.\n" +
      "4. The result is a textured mesh (.obj) in the output folder. Clean it in\n" +
      "   free Blender (remove stray background, fill the bottom), then export\n" +
      "   STL for your slicer.\n\n" +
      "COLMAP (alternative, also free)\n" +
      "- colmap.github.io - more manual, works without an NVIDIA GPU (slower).\n\n" +
      "If reconstruction fails or comes out holey:\n" +
      "- Photos need overlap and texture: rescan slower with 36 frames, keep the\n" +
      "  object filling the frame, matte surface, plain background, even light.\n" +
      "- Glass, mirrors, plain white-on-white and moving subjects defeat it.\n" +
      "- Keep the object still and move yourself around it, same height.\n\n" +
      "No PC handy? The STL button in Scan to 3D prints a depth relief of one\n" +
      "frame straight from your phone - flat back, front only, but instant.\n";
  }

  /* ---------- ZIP (store-only, no compression) ---------- */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  /* files: [{name, data:Uint8Array}] -> Uint8Array zip */
  function zipStore(files) {
    const enc = new TextEncoder();
    const chunks = [], central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name);
      const crc = crc32(f.data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0x0800, true);           // UTF-8 names
      local.setUint16(8, 0, true);                // store
      local.setUint32(14, crc, true);
      local.setUint32(18, f.data.length, true);
      local.setUint32(22, f.data.length, true);
      local.setUint16(26, name.length, true);
      chunks.push(new Uint8Array(local.buffer), name, f.data);

      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true);
      cen.setUint16(4, 20, true); cen.setUint16(6, 20, true);
      cen.setUint16(8, 0x0800, true);
      cen.setUint16(10, 0, true);
      cen.setUint32(16, crc, true);
      cen.setUint32(20, f.data.length, true);
      cen.setUint32(24, f.data.length, true);
      cen.setUint16(28, name.length, true);
      cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), name);
      offset += 30 + name.length + f.data.length;
    }
    const centralSize = central.reduce((s, c) => s + c.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, offset, true);
    const all = [...chunks, ...central, new Uint8Array(end.buffer)];
    const total = all.reduce((s, c) => s + c.length, 0);
    const out = new Uint8Array(total);
    let o = 0;
    for (const c of all) { out.set(c, o); o += c.length; }
    return out;
  }

  /* ---------- misc ---------- */
  function slugify(s) {
    return String(s || "scan").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "scan";
  }
  function formatBytes(n) {
    if (n < 1024) return n + " B";
    if (n < 1048576) return (n / 1024).toFixed(0) + " KB";
    return (n / 1048576).toFixed(1) + " MB";
  }

  return {
    normalizeAngle, angleToFrame, frameAngle, angleToFrameFloat,
    selectEvenFrames, capturePrompt,
    frameQuality, qualityAction, qualitySummary, coverageInfo,
    TURNTABLE_SPEEDS, turntableDegPerSec, normalizeSpinSpeed,
    angleDelta, angleLabel, ANGLE_JUMPS,
    normalizePin, sortPins, upsertPin, nearestPin,
    buildTriangles, trianglesToSTLBuffer, heightsFromBrightness,
    depthToHeights, silhouetteHeights, meshTriangleCount,
    MESH_DETAIL_PRESETS, normalizeMeshDetail, meshDetailPreset,
    PRINT_SIZE_PRESETS, BED_PRESETS, normalizeBed, printEstimate, meshroomReadme,
    crc32, zipStore, slugify, formatBytes
  };
});
