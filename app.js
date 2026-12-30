"use strict";
const H = window.ScanHelpers;
const IC = window.ScanIcons;
if (IC) IC.hydrate(document);
const $ = id => document.getElementById(id);

/* ================= tabs ================= */
function setTab(which) {
  $("tab360").classList.toggle("on", which === "360");
  $("tabPlate").classList.toggle("on", which === "plate");
  $("pane360").classList.toggle("hidden", which !== "360");
  $("panePlate").classList.toggle("hidden", which !== "plate");
}
$("tab360").onclick = () => setTab("360");
$("tabPlate").onclick = () => setTab("plate");

/* ================= capture state ================= */
const cap = {
  frames: [],          // [{blob, url, quality}]
  target: 24,
  stream: null,
  autoTimer: null,
  guard: "warn",       // off | warn | reject (frame quality guard)
  liveTimer: null,
};
function prefGet(k, dflt) { try { const v = localStorage.getItem("scan3d-" + k); return v == null ? dflt : v; } catch (e) { return dflt; } }
function prefSet(k, v) { try { localStorage.setItem("scan3d-" + k, v); } catch (e) {} }
const scan = {
  frames: [],          // [{blob, url}] currently in viewer
  name: "",
  id: null,
  angle: 0,
  zoom: 1,
  vel: 0,
  spinning: false,
  spinSpeed: "steady",   // slow | steady | fast (turntable presets)
  spinDir: 1,            // 1 | -1
  compareAngle: null,    // frozen right-hand side, or null
  pins: [],              // [{id, angle, label}] angle annotations
  nearPinId: null,
  meshMethod: "ai",
  meshDetail: "balanced", // draft | balanced | fine | ultra (export presets)
  bedMM: 220,             // square printer bed for the fit check
  frameAspect: 0.75,      // height/width of current frames (4:3 capture)
};

function blobToImage(blob) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => res({ img, url });
    img.onerror = rej;
    img.src = url;
  });
}
function canvasToBlob(c, type, q) {
  return new Promise(res => c.toBlob(res, type || "image/jpeg", q == null ? 0.85 : q));
}
/* draw source (video/img/canvas) centre-cropped 4:3, max 1024 wide -> jpeg blob */
async function grabFrame(source, sw, sh) {
  const targetRatio = 4 / 3;
  let cw = sw, ch = sh;
  if (sw / sh > targetRatio) cw = Math.round(sh * targetRatio); else ch = Math.round(sw / targetRatio);
  const scale = Math.min(1, 1024 / cw);
  const c = document.createElement("canvas");
  c.width = Math.round(cw * scale); c.height = Math.round(ch * scale);
  const x = c.getContext("2d");
  x.drawImage(source, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, c.width, c.height);
  return canvasToBlob(c);
}

function refreshCaptureUI() {
  const n = cap.frames.length;
  $("capCount").textContent = n + " / " + cap.target;
  $("capPrompt").textContent = cap.stream || n
    ? H.capturePrompt(n, cap.target)
    : "Start the camera, or upload photos / a video of you circling the object.";
  const C = 578;
  $("ring").style.strokeDashoffset = String(C * (1 - Math.min(1, n / cap.target)));
  $("finishBtn").disabled = n < 8;
  $("finishBtn").innerHTML = (n >= 8 ? "Finish scan (" + n + " frames)" : "Finish scan (need 8+)") + IC.icon("arrowRight");
  const t = $("thumbs");
  t.innerHTML = "";
  if (!n) {
    const e = document.createElement("div");
    e.className = "thumb-empty";
    e.textContent = "No frames yet — each shot lands here with a sharpness badge, so weak frames are easy to spot and retake.";
    t.appendChild(e);
  }
  cap.frames.forEach((f, i) => {
    const d = document.createElement("div");
    const q = f.quality;
    d.className = "thumb" + (q ? " q-" + (q.bad ? "bad" : q.verdict) : "");
    d.innerHTML = '<img alt=""><span class="n">' + (i + 1) + '</span>' +
      (q ? '<span class="qbadge">' + q.label + '</span>' : "") +
      '<button aria-label="Delete frame ' + (i + 1) + '">' + IC.icon("x", 15) + '</button>';
    if (q) d.title = "Frame " + (i + 1) + ": " + q.label +
      " (sharpness " + q.sharpness.toFixed(2) + ", brightness " + Math.round(q.brightness * 100) + "%)";
    d.querySelector("img").src = f.url;
    d.querySelector("button").onclick = () => {
      URL.revokeObjectURL(cap.frames[i].url);
      cap.frames.splice(i, 1);
      refreshCaptureUI();
    };
    t.appendChild(d);
  });
  t.scrollLeft = t.scrollWidth;
  refreshCoverage();
  refreshQualitySummary();
}

function refreshCoverage() {
  const n = cap.frames.length;
  const cov = H.coverageInfo(n, cap.target);
  $("coverageOut").textContent = Math.round(cov.pct * 100) + "%";
  const segs = $("coverageSegs");
  if (segs.children.length !== cap.target) {
    segs.innerHTML = "";
    for (let k = 0; k < cap.target; k++) segs.appendChild(document.createElement("i"));
  }
  [...segs.children].forEach((s, k) => {
    s.className = k < Math.min(n, cap.target) ? "on" : (k === n && n < cap.target ? "next" : "");
  });
  $("coverageNote").textContent = cov.label +
    (cov.state === "full" ? "" : " Next shot ≈ " + cov.nextDeg + "° (" + cov.stepDeg + "° steps, assuming even steps).");
}

function refreshQualitySummary() {
  const sum = H.qualitySummary(cap.frames.map(f => f.quality));
  const box = $("qualitySummary"), btn = $("removeBadBtn");
  if (!sum.assessed) { box.classList.add("hidden"); btn.classList.add("hidden"); return; }
  const c = sum.counts;
  const parts = [];
  if (c.sharp) parts.push("<b>" + c.sharp + " sharp</b>");
  if (c.soft) parts.push("<b>" + c.soft + " soft</b>");
  if (c.blurry) parts.push("<b>" + c.blurry + " blurry</b>");
  if (c.dark) parts.push("<b>" + c.dark + " too dark</b>");
  if (c.bright) parts.push("<b>" + c.bright + " washed out</b>");
  box.innerHTML = IC.icon(sum.badIdx.length ? "alert" : "checkCircle", 19) + "<span>Frame quality: " +
    parts.join(" · ") +
    (sum.badIdx.length
      ? ". Weak frame" + (sum.badIdx.length > 1 ? "s" : "") + " " +
        sum.badIdx.map(i => "#" + (i + 1)).join(", ") +
        " — retake from that angle or remove them; a gap hurts less than a blur."
      : ". Looking good — sharp frames make a clean spin and a better mesh.") +
    "</span>";
  box.classList.toggle("warn", sum.badIdx.length > 0);
  box.classList.remove("hidden");
  btn.classList.toggle("hidden", !sum.badIdx.length);
  btn.innerHTML = IC.icon("trash") + "Remove " + sum.badIdx.length + " weak frame" + (sum.badIdx.length > 1 ? "s" : "");
}

/* Score a frame blob for sharpness/brightness (96x72 grayscale estimate).
   Returns null if the blob cannot be decoded — never blocks capture. */
async function assessFrame(blob) {
  try {
    const { img, url } = await blobToImage(blob);
    const q = H.frameQuality(grayGrid(img, 96, 72), 96, 72);
    URL.revokeObjectURL(url);
    return q;
  } catch (e) { return null; }
}

/* source: "camera" | "upload" | "video" | "demo". Auto-reject applies to
   camera shots only — uploaded/video frames are flagged with a badge but
   never silently dropped (dropping them would break the even spacing). */
async function addCaptureFrame(blob, source) {
  if (!blob || cap.frames.length >= 60) return false;
  const quality = await assessFrame(blob);
  const action = quality ? H.qualityAction(quality.verdict, cap.guard) : "keep";
  if (action === "reject" && source === "camera") {
    const fl = $("flash");
    fl.style.background = "#ff7a7a"; fl.style.opacity = "0.55";
    setTimeout(() => { fl.style.opacity = "0"; fl.style.background = "#fff"; }, 160);
    if (navigator.vibrate) navigator.vibrate([40, 40, 40]);
    $("guardMsg").textContent = "Shot rejected — it reads " + quality.label.toLowerCase() +
      " (sharpness " + quality.sharpness.toFixed(2) + "). Hold steady, add light, and retake this angle.";
    return false;
  }
  cap.frames.push({ blob, url: URL.createObjectURL(blob), quality });
  const fl = $("flash");
  fl.style.opacity = "0.85";
  setTimeout(() => fl.style.opacity = "0", 60);
  if (navigator.vibrate) navigator.vibrate(15);
  if (action === "warn" && quality) {
    $("guardMsg").textContent = "Frame " + cap.frames.length + " reads " + quality.label.toLowerCase() +
      " — keep walking, or delete it in the strip below and retake that angle.";
  } else if (quality && quality.verdict === "sharp") {
    $("guardMsg").textContent = "";
  }
  refreshCaptureUI();
  if (cap.frames.length >= cap.target && cap.autoTimer) setAuto(false);
  return true;
}

async function startCamera() {
  try {
    cap.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false
    });
    const v = $("cam");
    v.srcObject = cap.stream;
    v.classList.remove("hidden");
    $("stageImg").classList.add("hidden");
    await v.play();
    $("shootBtn").disabled = false;
    $("camBtn").innerHTML = IC.icon("stop") + "Stop camera";
    startLiveQuality();
    refreshCaptureUI();
  } catch (e) {
    $("capPrompt").textContent = "Camera blocked or unavailable — upload photos or a video instead. (" + e.name + ")";
  }
}
function stopCamera() {
  if (cap.stream) cap.stream.getTracks().forEach(t => t.stop());
  cap.stream = null;
  $("cam").classList.add("hidden");
  $("shootBtn").disabled = true;
  $("camBtn").innerHTML = IC.icon("camera") + "Start camera";
  setAuto(false);
  stopLiveQuality();
  refreshCaptureUI();
}
$("camBtn").onclick = () => cap.stream ? stopCamera() : startCamera();
$("shootBtn").onclick = async () => {
  const v = $("cam");
  if (!cap.stream || !v.videoWidth) return;
  await addCaptureFrame(await grabFrame(v, v.videoWidth, v.videoHeight), "camera");
};
function setAuto(on) {
  $("autoCap").checked = on;
  clearInterval(cap.autoTimer); cap.autoTimer = null;
  if (on) {
    if (!cap.stream) { $("capPrompt").textContent = "Start the camera first, then auto-capture."; $("autoCap").checked = false; return; }
    cap.autoTimer = setInterval(() => $("shootBtn").click(), 1400);
  }
}
$("autoCap").onchange = e => setAuto(e.target.checked);
function setTarget(n) {
  cap.target = n;
  $("target24").classList.toggle("on", n === 24);
  $("target36").classList.toggle("on", n === 36);
  refreshCaptureUI();
}
$("target24").onclick = () => setTarget(24);
$("target36").onclick = () => setTarget(36);
$("clearFramesBtn").onclick = () => {
  cap.frames.forEach(f => URL.revokeObjectURL(f.url));
  cap.frames = [];
  $("guardMsg").textContent = "";
  refreshCaptureUI();
};
$("removeBadBtn").onclick = () => {
  const before = cap.frames.length;
  cap.frames = cap.frames.filter(f => {
    if (f.quality && f.quality.bad) { URL.revokeObjectURL(f.url); return false; }
    return true;
  });
  $("guardMsg").textContent = "Removed " + (before - cap.frames.length) +
    " weak frame(s). Reshoot those angles if you can — the circle works best with even steps.";
  refreshCaptureUI();
};

/* frame quality guard modes + alignment guides (remembered) */
const GUARD_NOTES = {
  off: "Badges still mark each frame Sharp / Soft / Blurry in the strip below, but nothing is flagged or dropped. Sharpness is an estimate — a plain matte object can read soft even in focus.",
  warn: "Every frame is scored as you shoot and weak ones are flagged in the strip, so you can retake that angle before moving on. Nothing is dropped automatically.",
  reject: "Camera shots that read blurry, too dark or washed out are dropped on the spot — retake the same angle. Uploaded and video frames are only flagged, never dropped, so their spacing stays even.",
};
function setGuard(mode) {
  cap.guard = ["off", "warn", "reject"].includes(mode) ? mode : "warn";
  $("guardOff").classList.toggle("on", cap.guard === "off");
  $("guardWarn").classList.toggle("on", cap.guard === "warn");
  $("guardReject").classList.toggle("on", cap.guard === "reject");
  $("guardNote").textContent = GUARD_NOTES[cap.guard];
  prefSet("guard", cap.guard);
}
$("guardOff").onclick = () => setGuard("off");
$("guardWarn").onclick = () => setGuard("warn");
$("guardReject").onclick = () => setGuard("reject");
function setGuides(on) {
  $("guides").classList.toggle("hidden", !on);
  $("guidesToggle").checked = on;
  prefSet("guides", on ? "1" : "0");
}
$("guidesToggle").onchange = e => setGuides(e.target.checked);

/* live focus pill: sample the camera feed ~1x/sec before shooting */
function updateLiveQuality() {
  const v = $("cam");
  if (!cap.stream || !v.videoWidth) return;
  const q = H.frameQuality(grayGrid(v, 96, 72), 96, 72);
  const pill = $("liveQuality");
  pill.className = "liveq q-" + (q.bad ? "bad" : q.verdict);
  $("liveQualityText").textContent = q.label + " · " + q.sharpness.toFixed(2);
  pill.title = "Live estimate — sharpness " + q.sharpness.toFixed(2) +
    ", brightness " + Math.round(q.brightness * 100) + "%";
}
function startLiveQuality() {
  stopLiveQuality();
  $("liveQuality").classList.remove("hidden");
  updateLiveQuality();
  cap.liveTimer = setInterval(updateLiveQuality, 900);
}
function stopLiveQuality() {
  clearInterval(cap.liveTimer); cap.liveTimer = null;
  $("liveQuality").classList.add("hidden");
}

/* upload photos */
$("upPhotosBtn").onclick = () => $("photoFiles").click();
$("photoFiles").onchange = async e => {
  const files = [...e.target.files].filter(f => /^image\//.test(f.type));
  for (const f of files.slice(0, 60)) {
    const { img, url } = await blobToImage(f);
    await addCaptureFrame(await grabFrame(img, img.naturalWidth, img.naturalHeight), "upload");
    URL.revokeObjectURL(url);
  }
  e.target.value = "";
};
/* upload video -> extract evenly spaced frames */
$("upVideoBtn").onclick = () => $("videoFile").click();
$("videoFile").onchange = async e => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  const url = URL.createObjectURL(f);
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.src = url;
  await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = rej; });
  const dur = v.duration;
  if (!isFinite(dur) || dur <= 0) { $("capPrompt").textContent = "Couldn't read that video's length."; return; }
  $("capPrompt").textContent = "Extracting " + cap.target + " frames from your video…";
  for (let k = 0; k < cap.target; k++) {
    const t = dur * (k + 0.5) / cap.target;
    await new Promise(res => { v.onseeked = res; v.currentTime = t; });
    await addCaptureFrame(await grabFrame(v, v.videoWidth, v.videoHeight), "video");
  }
  URL.revokeObjectURL(url);
  refreshCaptureUI();
};

/* demo scan: synthetic rotating cube, 24 frames */
async function makeDemoScan() {
  cap.frames.forEach(f => URL.revokeObjectURL(f.url));
  cap.frames = [];
  const N = 24;
  for (let k = 0; k < N; k++) {
    const a = k / N * Math.PI * 2;
    const c = document.createElement("canvas"); c.width = 800; c.height = 600;
    const x = c.getContext("2d");
    const bg = x.createLinearGradient(0, 0, 0, 600);
    bg.addColorStop(0, "#20303c"); bg.addColorStop(1, "#101c24");
    x.fillStyle = bg; x.fillRect(0, 0, 800, 600);
    x.fillStyle = "#0a141b"; x.beginPath(); x.ellipse(400, 500, 230, 42, 0, 0, 7); x.fill();
    // cube: 4 side faces with distinct colours/labels, rotate around Y
    const faces = [
      { col: "#3e7de2", label: "BACK" }, { col: "#e2b53e", label: "LEFT" },
      { col: "#e2543e", label: "FRONT" }, { col: "#2e9e6b", label: "RIGHT" }
    ];
    const S = 150, cy = 310, hh = 170;
    const proj = (px, pz) => {
      const rx = px * Math.cos(a) - pz * Math.sin(a);
      const rz = px * Math.sin(a) + pz * Math.cos(a);
      const s = 1 + rz / 900;
      return [400 + rx * s, rz, s];
    };
    const corners = [[-S, -S], [S, -S], [S, S], [-S, S]]; // x,z
    const drawn = [];
    for (let f = 0; f < 4; f++) {
      const c1 = corners[f], c2 = corners[(f + 1) % 4];
      const p1 = proj(c1[0], c1[1]), p2 = proj(c2[0], c2[1]);
      drawn.push({ f, p1, p2, depth: (p1[1] + p2[1]) / 2 });
    }
    drawn.sort((p, q) => p.depth - q.depth);
    for (const d of drawn) {
      if (d.depth < -S * 0.98) continue;
      const top1 = cy - hh * d.p1[2], bot1 = cy + hh * d.p1[2];
      const top2 = cy - hh * d.p2[2], bot2 = cy + hh * d.p2[2];
      x.beginPath();
      x.moveTo(d.p1[0], top1); x.lineTo(d.p2[0], top2); x.lineTo(d.p2[0], bot2); x.lineTo(d.p1[0], bot1);
      x.closePath();
      const shade = 0.65 + 0.35 * Math.max(0, Math.min(1, (d.depth + S) / (2 * S)));
      x.globalAlpha = shade; x.fillStyle = faces[d.f].col; x.fill(); x.globalAlpha = 1;
      x.strokeStyle = "rgba(0,0,0,.35)"; x.lineWidth = 3; x.stroke();
      const mx = (d.p1[0] + d.p2[0]) / 2;
      if (Math.abs(d.p2[0] - d.p1[0]) > 70) {
        x.fillStyle = "#fff"; x.font = "800 34px system-ui"; x.textAlign = "center";
        x.fillText(faces[d.f].label, mx, cy + 12);
        x.beginPath(); x.arc(mx, cy - 70, 26, 0, 7); x.fillStyle = "rgba(255,255,255,.85)"; x.fill();
      }
    }
    // top face
    const tc = corners.map(([px, pz]) => proj(px, pz));
    x.beginPath();
    tc.forEach((p, i) => i ? x.lineTo(p[0], cy - hh * p[2]) : x.moveTo(p[0], cy - hh * p[2]));
    x.closePath(); x.fillStyle = "#dfe9ee"; x.fill(); x.strokeStyle = "rgba(0,0,0,.3)"; x.stroke();
    x.fillStyle = "#9fc3d1"; x.font = "600 22px system-ui"; x.textAlign = "center";
    x.fillText("DEMO CUBE · " + Math.round(k / N * 360) + "°", 400, 565);
    await addCaptureFrame(await canvasToBlob(c), "demo");
  }
  $("scanName").value = "Demo cube";
  finishScan();
}
$("demoBtn").onclick = makeDemoScan;

/* ================= viewer ================= */
function loadIntoViewer(frames, name, id) {
  scan.frames = frames;
  scan.name = name || "";
  scan.id = id || null;
  scan.angle = 0; scan.zoom = 1; scan.vel = 0;
  scan.compareAngle = null; scan.nearPinId = null;
  $("scanName").value = scan.name;
  loadPins();
  refreshViewerTools();
  $("saveScanBtn").disabled = !frames.length;
  $("zipBtn").disabled = !frames.length;
  $("stlBtn").disabled = !frames.length;
  $("viewHint").textContent = frames.length
    ? "Drag to spin · pinch or scroll to zoom · " + frames.length + " frames"
    : "Capture or open a scan, then drag to spin";
  renderViewer();
  if (frames.length) blobToImage(frames[0].blob).then(({ img, url }) => {
    if (img.naturalWidth) scan.frameAspect = img.naturalHeight / img.naturalWidth;
    URL.revokeObjectURL(url);
    updatePrintEstimate();
  }).catch(() => updatePrintEstimate());
  else updatePrintEstimate();
}
function renderViewer() {
  const n = scan.frames.length;
  const A = $("viewA"), B = $("viewB");
  if (!n) {
    A.removeAttribute("src"); B.removeAttribute("src");
    $("viewHud").textContent = "No scan yet";
    $("angleSide").textContent = "";
    $("comparePane").classList.add("hidden");
    $("viewer").classList.remove("comparing");
    return;
  }
  const f = H.angleToFrameFloat(scan.angle, n);
  const i0 = Math.floor(f) % n, i1 = (i0 + 1) % n, frac = f - Math.floor(f);
  if (A.dataset.i != i0) { A.src = scan.frames[i0].url; A.dataset.i = i0; }
  if (B.dataset.i != i1) { B.src = scan.frames[i1].url; B.dataset.i = i1; }
  B.style.opacity = frac.toFixed(3);
  const tr = "scale(" + scan.zoom.toFixed(3) + ")";
  A.style.transform = tr; B.style.transform = tr;
  $("viewHud").innerHTML = "<b>" + Math.round(H.normalizeAngle(scan.angle)) + "°</b> · frame " +
    (H.angleToFrame(scan.angle, n) + 1) + "/" + n + " · " + scan.zoom.toFixed(1) + "×";
  $("scrub").value = Math.round(H.normalizeAngle(scan.angle));
  $("angleSide").textContent = H.angleLabel(scan.angle) + " · " +
    Math.round(H.normalizeAngle(scan.angle)) + "°";
  /* frozen compare side (right half) */
  const pane = $("comparePane");
  if (scan.compareAngle == null) {
    pane.classList.add("hidden");
    $("viewer").classList.remove("comparing");
  } else {
    pane.classList.remove("hidden");
    $("viewer").classList.add("comparing");
    const ci = H.angleToFrame(scan.compareAngle, n);
    const cimg = $("viewCompare");
    if (cimg.dataset.i != ci) { cimg.src = scan.frames[ci].url; cimg.dataset.i = ci; }
    $("compareLabel").textContent = "Frozen " +
      Math.round(H.normalizeAngle(scan.compareAngle)) + "° · frame " + (ci + 1);
  }
  /* highlight the pin we are passing, without rebuilding the list per frame */
  const near = H.nearestPin(scan.pins, scan.angle, 180 / n);
  const nearId = near ? near.id : null;
  if (nearId !== scan.nearPinId) { scan.nearPinId = nearId; renderPins(); }
}

/* ---------- viewer depth: turntable, jumps, compare, pins ---------- */
function refreshViewerTools() {
  const has = scan.frames.length > 0;
  document.querySelectorAll("[data-jump]").forEach(b => b.disabled = !has);
  $("compareSet").disabled = !has;
  $("compareSwap").disabled = !has || scan.compareAngle == null;
  $("compareClear").disabled = !has || scan.compareAngle == null;
  $("pinAdd").disabled = !has;
  $("pinLabel").disabled = !has;
  $("compareNote").textContent = scan.compareAngle == null
    ? "Freeze one side on the right, then spin the live view to check the opposite side against it — handy for labels, ports and damage."
    : "Right side frozen at " + Math.round(H.normalizeAngle(scan.compareAngle)) +
      "° (" + H.angleLabel(scan.compareAngle) + "). Spin or jump the live view; Swap exchanges the two sides.";
}
function setSpinSpeed(key) {
  scan.spinSpeed = H.normalizeSpinSpeed(key);
  $("speedSlow").classList.toggle("on", scan.spinSpeed === "slow");
  $("speedSteady").classList.toggle("on", scan.spinSpeed === "steady");
  $("speedFast").classList.toggle("on", scan.spinSpeed === "fast");
  prefSet("spinSpeed", scan.spinSpeed);
}
function setSpinDir(dir) {
  scan.spinDir = dir < 0 ? -1 : 1;
  $("spinDir").classList.toggle("on", scan.spinDir < 0);
  $("spinDir").setAttribute("aria-pressed", scan.spinDir < 0 ? "true" : "false");
  prefSet("spinDir", String(scan.spinDir));
}
function setSpinning(on) {
  scan.spinning = !!on;
  $("spinBtn").innerHTML = IC.icon(scan.spinning ? "pause" : "play") +
    (scan.spinning ? "Pause" : "Auto-spin");
}
function jumpToAngle(deg) {
  if (!scan.frames.length) return;
  setSpinning(false);
  scan.vel = 0;
  scan.angle = H.normalizeAngle(deg);
  renderViewer();
}
function setCompare(deg) {
  scan.compareAngle = deg == null ? null : H.normalizeAngle(deg);
  refreshViewerTools();
  renderViewer();
}
$("speedSlow").onclick = () => setSpinSpeed("slow");
$("speedSteady").onclick = () => setSpinSpeed("steady");
$("speedFast").onclick = () => setSpinSpeed("fast");
$("spinDir").onclick = () => setSpinDir(-scan.spinDir);
document.querySelectorAll("[data-jump]").forEach(b =>
  b.onclick = () => jumpToAngle(+b.dataset.jump));
$("compareSet").onclick = () => { if (scan.frames.length) setCompare(scan.angle); };
$("compareClear").onclick = () => setCompare(null);
$("compareSwap").onclick = () => {
  if (scan.compareAngle == null) return;
  const live = scan.angle;
  scan.angle = scan.compareAngle;
  scan.vel = 0;
  setCompare(live);
};

/* Pins persist on-device: by scan id once saved, else by scan name.
   An unnamed unsaved scan keeps pins for the visit only. */
function pinKey() {
  if (scan.id) return "pins-id-" + scan.id;
  const name = ($("scanName").value || scan.name || "").trim();
  return name ? "pins-name-" + H.slugify(name) : null;
}
function loadPins() {
  scan.pins = [];
  const k = pinKey();
  if (k) {
    try { scan.pins = H.sortPins(JSON.parse(prefGet(k, "[]"))); } catch (e) { scan.pins = []; }
  }
  scan.nearPinId = null;
  renderPins();
}
function savePins() {
  const k = pinKey();
  if (k) prefSet(k, JSON.stringify(scan.pins));
}
function renderPins() {
  const rail = $("pinRail"), list = $("pinList");
  rail.querySelectorAll("i").forEach(el => el.remove());
  $("pinRailNote").classList.toggle("hidden", scan.pins.length > 0);
  list.innerHTML = "";
  scan.pins.forEach(p => {
    const tick = document.createElement("i");
    tick.style.left = (p.angle / 360 * 100) + "%";
    if (p.id === scan.nearPinId) tick.className = "near";
    rail.appendChild(tick);
    const chip = document.createElement("span");
    chip.className = "pinchip" + (p.id === scan.nearPinId ? " near" : "");
    const go = document.createElement("button");
    go.className = "go";
    go.title = "Jump to " + Math.round(p.angle) + "°";
    go.innerHTML = IC.icon("pin", 15);
    const txt = document.createElement("span");
    txt.textContent = p.label;
    const deg = document.createElement("span");
    deg.className = "deg";
    deg.textContent = Math.round(p.angle) + "°";
    go.append(txt, deg);
    go.onclick = () => jumpToAngle(p.angle);
    const del = document.createElement("button");
    del.className = "del";
    del.setAttribute("aria-label", "Delete pin " + p.label);
    del.innerHTML = IC.icon("x", 15);
    del.onclick = () => {
      scan.pins = scan.pins.filter(q => q.id !== p.id);
      savePins(); renderPins(); renderViewer();
    };
    chip.append(go, del);
    list.appendChild(chip);
  });
}
function addPin(label) {
  if (!scan.frames.length) return null;
  const before = scan.pins.length;
  scan.pins = H.upsertPin(scan.pins, {
    id: "p" + Date.now().toString(36) + Math.floor(Math.random() * 1e4),
    angle: scan.angle,
    label: (label || "").trim() || ("Pin " + (before + 1)),
  });
  savePins();
  scan.nearPinId = null;
  renderViewer();
  renderPins();
  return scan.pins.length;
}
$("pinAdd").onclick = () => {
  addPin($("pinLabel").value);
  $("pinLabel").value = "";
};
$("pinLabel").addEventListener("keydown", e => {
  if (e.key === "Enter") $("pinAdd").click();
});
function finishScan() {
  if (cap.frames.length < 8) return;
  stopCamera();
  loadIntoViewer(cap.frames.map(f => ({ blob: f.blob, url: f.url, quality: f.quality })), $("scanName").value.trim(), null);
  $("viewerCard").scrollIntoView({ behavior: "smooth", block: "start" });
}
$("finishBtn").onclick = finishScan;

/* drag spin + pinch zoom + inertia */
(function () {
  const el = $("viewer");
  const pointers = new Map();
  let lastX = 0, lastT = 0, pinchD = 0;
  el.addEventListener("pointerdown", e => {
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    lastX = e.clientX; lastT = performance.now(); scan.vel = 0;
    if (pointers.size === 2) {
      const p = [...pointers.values()];
      pinchD = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]);
    }
  });
  el.addEventListener("pointermove", e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      const p = [...pointers.values()];
      const d = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]);
      if (pinchD > 0) scan.zoom = Math.min(4, Math.max(1, scan.zoom * d / pinchD));
      pinchD = d;
      renderViewer();
      return;
    }
    const dx = e.clientX - lastX;
    const now = performance.now();
    const degPerPx = 180 / Math.max(200, el.clientWidth);
    scan.angle -= dx * degPerPx * 2;
    if (now > lastT) scan.vel = -dx * degPerPx * 2 / ((now - lastT) / 1000);
    lastX = e.clientX; lastT = now;
    renderViewer();
  });
  const up = e => { pointers.delete(e.pointerId); pinchD = 0; };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("wheel", e => {
    e.preventDefault();
    scan.zoom = Math.min(4, Math.max(1, scan.zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
    renderViewer();
  }, { passive: false });
  /* inertia + auto-spin loop */
  let prev = performance.now();
  (function loop(now) {
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    if (scan.frames.length && pointers.size === 0) {
      if (scan.spinning) {
        scan.angle += H.turntableDegPerSec(scan.spinSpeed) * scan.spinDir * dt;
        renderViewer();
      }
      else if (Math.abs(scan.vel) > 2) {
        scan.angle += scan.vel * dt;
        scan.vel *= Math.pow(0.12, dt); // friction
        renderViewer();
      }
    }
    requestAnimationFrame(loop);
  })(prev);
})();
$("scrub").addEventListener("input", e => { scan.angle = +e.target.value; scan.vel = 0; renderViewer(); });
$("spinBtn").onclick = () => setSpinning(!scan.spinning);
$("fullBtn").onclick = () => {
  const el = $("viewer");
  if (document.fullscreenElement) document.exitFullscreen();
  else if (el.requestFullscreen) el.requestFullscreen();
};

/* ================= IndexedDB library ================= */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      if (DB.db) return res(DB.db);
      const r = indexedDB.open("scan-to-3d", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("scans", { keyPath: "id" });
      r.onsuccess = () => { DB.db = r.result; res(DB.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async tx(mode, fn) {
    const db = await DB.open();
    return new Promise((res, rej) => {
      const t = db.transaction("scans", mode);
      const req = fn(t.objectStore("scans"));
      t.oncomplete = () => res(req && req.result);
      t.onerror = () => rej(t.error);
    });
  },
  put: rec => DB.tx("readwrite", s => s.put(rec)),
  del: id => DB.tx("readwrite", s => s.delete(id)),
  all: () => DB.tx("readonly", s => s.getAll()),
};
async function refreshLibrary() {
  let scans = [];
  try { scans = (await DB.all()) || []; } catch (e) { /* IDB unavailable */ }
  scans.sort((a, b) => b.created - a.created);
  const lib = $("lib");
  lib.innerHTML = "";
  $("libEmpty").classList.toggle("hidden", scans.length > 0);
  let total = 0;
  for (const s of scans) {
    const bytes = s.frames.reduce((sum, b) => sum + (b.size || 0), 0);
    total += bytes;
    const d = document.createElement("div");
    d.className = "scan";
    d.innerHTML = '<img alt=""><div class="meta"><b></b><span></span></div>' +
      '<div class="row"><button class="open">' + IC.icon("eye", 16) + 'Open</button><button class="ren">' + IC.icon("pencil", 16) + 'Rename</button><button class="del">' + IC.icon("trash", 16) + 'Delete</button></div>';
    d.querySelector("img").src = URL.createObjectURL(s.frames[0]);
    d.querySelector("b").textContent = s.name || "Untitled scan";
    d.querySelector("span").textContent = s.frames.length + " frames · " + H.formatBytes(bytes) +
      " · " + new Date(s.created).toLocaleDateString();
    d.querySelector(".open").onclick = () =>
      loadIntoViewer(s.frames.map(b => ({ blob: b, url: URL.createObjectURL(b) })), s.name, s.id);
    d.querySelector(".ren").onclick = async () => {
      const name = prompt("Rename scan", s.name || "");
      if (name == null) return;
      s.name = name.trim() || s.name;
      await DB.put(s); refreshLibrary();
    };
    d.querySelector(".del").onclick = async () => {
      if (!confirm("Delete “" + (s.name || "Untitled scan") + "”?")) return;
      await DB.del(s.id); refreshLibrary();
    };
    lib.appendChild(d);
  }
  let quota = "";
  if (navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (est.quota) quota = " · device storage " + H.formatBytes(est.usage || 0) + " of " + H.formatBytes(est.quota) + " used";
    } catch (e) {}
  }
  $("libStats").textContent = scans.length
    ? scans.length + " scan(s) · " + H.formatBytes(total) + " on this device" + quota
    : "Stored only on this device (IndexedDB)." + quota;
}
$("saveScanBtn").onclick = async () => {
  if (!scan.frames.length) return;
  const name = $("scanName").value.trim() || "Scan " + new Date().toLocaleDateString();
  const rec = {
    id: scan.id || ("s" + Date.now().toString(36)),
    name, created: Date.now(),
    frames: scan.frames.map(f => f.blob),
  };
  try {
    await DB.put(rec);
    scan.id = rec.id; scan.name = name;
    savePins(); /* pins now follow the saved scan id */
    $("saveScanBtn").innerHTML = IC.icon("checkCircle") + "Saved";
    setTimeout(() => $("saveScanBtn").innerHTML = IC.icon("save") + "Save to library", 1600);
    refreshLibrary();
  } catch (e) {
    alert("Couldn't save — device storage may be full. (" + e.name + ")");
  }
};

/* ================= frame pack ZIP ================= */
$("zipBtn").onclick = async () => {
  if (!scan.frames.length) return;
  const name = H.slugify($("scanName").value.trim() || scan.name || "scan");
  const files = [];
  for (let i = 0; i < scan.frames.length; i++) {
    const buf = new Uint8Array(await scan.frames[i].blob.arrayBuffer());
    files.push({ name: name + "/frame-" + String(i + 1).padStart(3, "0") + ".jpg", data: buf });
  }
  const readme = H.meshroomReadme(scan.frames.length);
  files.push({ name: name + "/README.txt", data: new TextEncoder().encode(readme) });
  const zip = H.zipStore(files);
  download(new Blob([zip], { type: "application/zip" }), name + "-frames.zip");
};
function download(blob, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ================= depth mesh STL ================= */
const DEPTH_MODEL = "onnx-community/depth-anything-v2-small"; // verified on HF 2026-12-15, q8 ≈ 27 MB
let depthPipe = null, depthLoading = null;

function setMeshMethod(m) {
  scan.meshMethod = m;
  $("meshAI").classList.toggle("on", m === "ai");
  $("meshSil").classList.toggle("on", m === "sil");
  $("meshNote").textContent = m === "ai"
    ? "Depth Anything V2 (small) runs on your device. First use downloads the model (~27 MB, then cached). Best quality of the two."
    : "Instant, no download: finds the object's outline against the background and domes it. Works best on a plain background that contrasts with the object.";
}
$("meshAI").onclick = () => setMeshMethod("ai");
$("meshSil").onclick = () => setMeshMethod("sil");
function meshOutputs() {
  $("oMeshW").textContent = $("rMeshW").value + " mm";
  $("oMeshD").textContent = $("rMeshD").value + " mm";
}
$("rMeshW").addEventListener("input", () => { meshOutputs(); updatePrintEstimate(); });
$("rMeshD").addEventListener("input", () => { meshOutputs(); updatePrintEstimate(); });

/* ---- export depth: size/detail/bed presets + live print estimate ---- */
function chipBtn(label, sub2, on, fn) {
  const b = document.createElement("button");
  b.innerHTML = label + (sub2 ? ' <span class="deg">' + sub2 + "</span>" : "");
  b.classList.toggle("on", !!on);
  b.setAttribute("aria-pressed", on ? "true" : "false");
  b.onclick = fn;
  return b;
}
function renderExportPresets() {
  const w = +$("rMeshW").value, d = +$("rMeshD").value;
  const sp = $("sizePresets"); sp.innerHTML = "";
  H.PRINT_SIZE_PRESETS.forEach(p => sp.appendChild(chipBtn(p.label, p.widthMM + " mm",
    w === p.widthMM && d === p.depthMM, () => {
      $("rMeshW").value = p.widthMM; $("rMeshD").value = p.depthMM;
      meshOutputs(); updatePrintEstimate();
    })));
  const dp = $("detailPresets"); dp.innerHTML = "";
  H.MESH_DETAIL_PRESETS.forEach(p => {
    const b = chipBtn(p.label, p.grid + " grid", scan.meshDetail === p.id, () => setMeshDetail(p.id));
    b.id = "detail-" + p.id;
    dp.appendChild(b);
  });
  $("detailNote").textContent = H.meshDetailPreset(scan.meshDetail).blurb +
    ". Detail samples the relief on a finer grid — it cannot invent detail the depth estimate missed.";
  const bp = $("bedPresets"); bp.innerHTML = "";
  H.BED_PRESETS.forEach(mm => {
    const b = chipBtn(mm + " × " + mm, "mm", scan.bedMM === mm, () => setBed(mm));
    b.id = "bed-" + mm;
    bp.appendChild(b);
  });
}
function setMeshDetail(id) {
  scan.meshDetail = H.normalizeMeshDetail(id);
  prefSet("meshDetail", scan.meshDetail);
  updatePrintEstimate();
}
function setBed(mm) {
  scan.bedMM = H.normalizeBed(mm);
  prefSet("bedMM", String(scan.bedMM));
  updatePrintEstimate();
}
function currentEstimate() {
  return H.printEstimate({ widthMM: +$("rMeshW").value, depthMM: +$("rMeshD").value,
    aspect: scan.frameAspect, detail: scan.meshDetail, bedMM: scan.bedMM });
}
function updatePrintEstimate() {
  renderExportPresets();
  const e = currentEstimate();
  prefSet("meshW", String(e.widthMM)); prefSet("meshD", String(e.depthMM));
  $("estSize").textContent = Math.round(e.widthMM) + " × " + Math.round(e.heightMM) +
    " × " + Math.round(e.totalDepthMM) + " mm";
  $("estSizeSub").textContent = "Width × height × total depth (incl. 2 mm base), from your frame's shape";
  $("estTris").textContent = e.triangles.toLocaleString() + " · " + H.formatBytes(e.stlBytes);
  $("estTrisSub").textContent = e.gw + " × " + e.gh + " grid at " +
    H.meshDetailPreset(e.detail).label + " detail";
  $("estPla").textContent = "≤ " + Math.round(e.plaGramsSolid) + " g";
  const fit = $("bedFit");
  fit.className = "bedfit" + (e.fitsBed ? (e.tightFit ? " warn" : "") : " bad");
  fit.querySelector("[data-icon], .ic")?.remove();
  fit.insertAdjacentHTML("afterbegin", IC.icon(e.fitsBed ? (e.tightFit ? "alert" : "checkCircle") : "alert", 18));
  $("bedFitText").innerHTML = e.fitsBed
    ? (e.tightFit
      ? "<b>Tight fit</b> on a " + e.bedMM + " × " + e.bedMM + " mm bed — check your slicer's usable area and brim."
      : "<b>Fits</b> a " + e.bedMM + " × " + e.bedMM + " mm bed with room to spare.")
    : "<b>Too big</b> for a " + e.bedMM + " × " + e.bedMM + " mm bed at this size — shrink the print width or pick a bigger bed. Your slicer can also scale it down.";
  return e;
}
function initExportPrefs() {
  scan.meshDetail = H.normalizeMeshDetail(prefGet("meshDetail", "balanced"));
  scan.bedMM = H.normalizeBed(prefGet("bedMM", "220"));
  const w = +prefGet("meshW", "80"), d = +prefGet("meshD", "30");
  if (w >= 30 && w <= 200) $("rMeshW").value = w;
  if (d >= 5 && d <= 80) $("rMeshD").value = d;
  meshOutputs();
  updatePrintEstimate();
}

/* current viewer frame as an Image */
async function currentFrameImage() {
  const n = scan.frames.length;
  const i = H.angleToFrame(scan.angle, n);
  const { img } = await blobToImage(scan.frames[i].blob);
  return img;
}
/* sample image to gw x gh grayscale [0,1] */
function grayGrid(img, gw, gh) {
  const c = document.createElement("canvas"); c.width = gw; c.height = gh;
  const x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(img, 0, 0, gw, gh);
  const px = x.getImageData(0, 0, gw, gh).data;
  const g = new Float32Array(gw * gh);
  for (let k = 0; k < gw * gh; k++)
    g[k] = (0.2126 * px[k * 4] + 0.7152 * px[k * 4 + 1] + 0.0722 * px[k * 4 + 2]) / 255;
  return g;
}
async function loadDepthPipe() {
  if (depthPipe) return depthPipe;
  if (depthLoading) return depthLoading;
  depthLoading = (async () => {
    const bar = $("dlProgress");
    bar.classList.remove("hidden");
    const fill = bar.querySelector("i");
    try {
      const tf = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2");
      tf.env.allowLocalModels = false;
      depthPipe = await tf.pipeline("depth-estimation", DEPTH_MODEL, {
        dtype: "q8", device: "wasm",
        progress_callback: p => {
          if (p.status === "progress" && p.total)
            fill.style.width = Math.round(p.loaded / p.total * 100) + "%";
        }
      });
      fill.style.width = "100%";
      return depthPipe;
    } finally {
      setTimeout(() => bar.classList.add("hidden"), 600);
      depthLoading = null;
    }
  })();
  return depthLoading;
}
/* AI depth for an image -> Float32Array [0,1], 1 = nearest, at gw x gh */
async function aiDepth(img, gw, gh) {
  const pipe = await loadDepthPipe();
  const c = document.createElement("canvas");
  const scale = Math.min(1, 640 / img.naturalWidth);
  c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const out = await pipe(c.toDataURL("image/jpeg", 0.9));
  const d = out.depth; // RawImage, 1 channel
  const dw = d.width, dh = d.height, data = d.data;
  let lo = 255, hi = 0;
  for (let k = 0; k < data.length; k++) { if (data[k] < lo) lo = data[k]; if (data[k] > hi) hi = data[k]; }
  const res = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const sx = Math.floor(i * dw / gw), sy = Math.floor(j * dh / gh);
    res[j * gw + i] = hi > lo ? (data[sy * dw + sx] - lo) / (hi - lo) : 0;
  }
  return res;
}
function drawDepthPreview(depth, gw, gh) {
  const cv = $("depthView");
  cv.classList.remove("hidden");
  cv.width = gw; cv.height = gh;
  const x = cv.getContext("2d");
  const im = x.createImageData(gw, gh);
  for (let k = 0; k < gw * gh; k++) {
    const v = Math.round(depth[k] * 255);
    im.data[k * 4] = Math.round(v * 0.45); im.data[k * 4 + 1] = v;
    im.data[k * 4 + 2] = Math.min(255, Math.round(v * 1.05)); im.data[k * 4 + 3] = 255;
  }
  x.putImageData(im, 0, 0);
}
async function generateMeshSTL() {
  if (!scan.frames.length) throw new Error("no scan");
  const img = await currentFrameImage();
  const widthMM = +$("rMeshW").value, depthMM = +$("rMeshD").value, baseMM = 2;
  const gw = H.meshDetailPreset(scan.meshDetail).grid;
  const gh = Math.max(2, Math.round(gw * img.naturalHeight / img.naturalWidth));
  const heightMM = widthMM * gh / gw;
  let heights, note;
  if (scan.meshMethod === "ai") {
    const depth = await aiDepth(img, gw, gh);
    drawDepthPreview(depth, gw, gh);
    heights = H.depthToHeights(depth, gw, gh, depthMM, baseMM);
    note = "AI depth (Depth Anything V2 small, on-device)";
  } else {
    const gray = grayGrid(img, gw, gh);
    const r = H.silhouetteHeights(gray, gw, gh, depthMM, baseMM);
    const vis = new Float32Array(gw * gh);
    for (let k = 0; k < vis.length; k++) vis[k] = (r.heights[k] - baseMM) / depthMM;
    drawDepthPreview(vis, gw, gh);
    heights = r.heights;
    note = "silhouette dome (object covers " + Math.round(r.maskRatio * 100) + "% of frame" +
      (r.maskRatio < 0.05 || r.maskRatio > 0.9 ? " — outline detection looks off; try a plainer background or AI depth" : "") + ")";
  }
  const tris = H.buildTriangles(heights, gw, gh, widthMM, heightMM);
  const buf = H.trianglesToSTLBuffer(tris);
  return { buf, triangles: tris.length / 3, widthMM, heightMM, depthMM, gw, gh, detail: scan.meshDetail, note };
}
$("stlBtn").onclick = async () => {
  const btn = $("stlBtn");
  btn.disabled = true;
  const old = btn.innerHTML;
  btn.innerHTML = scan.meshMethod === "ai" && !depthPipe
    ? "Downloading depth model (~27 MB)…" : "Building mesh…";
  try {
    const r = await generateMeshSTL();
    const name = H.slugify($("scanName").value.trim() || scan.name || "scan");
    download(new Blob([r.buf], { type: "model/stl" }), name + "-mesh.stl");
    $("meshStats").innerHTML = "Mesh: <b>" + r.widthMM + " × " + r.heightMM.toFixed(0) + " mm</b>, " +
      r.depthMM + " mm deep on a 2 mm base · <b>" + r.triangles.toLocaleString() +
      "</b> triangles · STL <b>" + H.formatBytes(r.buf.byteLength) + "</b><br>Method: " + r.note;
  } catch (e) {
    $("meshStats").innerHTML = "Mesh failed (" + (e.message || e.name) + "). " +
      (scan.meshMethod === "ai" ? "Check your connection for the first model download, or switch to Silhouette dome." : "Try AI depth instead.");
  } finally {
    btn.disabled = false; btn.innerHTML = old;
  }
};

/* ================= photo plate (v1, preserved) ================= */
const plate = { img: null, mode: "litho", brightness: null, gw: 0, gh: 0, yaw: -0.6, pitch: 0.9 };
function makeSample() {
  const c = document.createElement("canvas"); c.width = 640; c.height = 480;
  const x = c.getContext("2d");
  const sky = x.createLinearGradient(0, 0, 0, 480);
  sky.addColorStop(0, "#dfeef5"); sky.addColorStop(0.55, "#9db8c4"); sky.addColorStop(1, "#5d7683");
  x.fillStyle = sky; x.fillRect(0, 0, 640, 480);
  x.fillStyle = "#ffffff"; x.beginPath(); x.arc(490, 105, 52, 0, 7); x.fill();
  x.fillStyle = "#7d97a5"; x.beginPath();
  x.moveTo(0, 300); x.lineTo(150, 205); x.lineTo(300, 290); x.lineTo(450, 200); x.lineTo(640, 285); x.lineTo(640, 480); x.lineTo(0, 480); x.fill();
  x.fillStyle = "#42565f"; x.beginPath();
  x.moveTo(0, 360); x.lineTo(180, 285); x.lineTo(360, 355); x.lineTo(520, 295); x.lineTo(640, 350); x.lineTo(640, 480); x.lineTo(0, 480); x.fill();
  x.fillStyle = "#1d2c33"; x.fillRect(0, 415, 640, 65);
  x.strokeStyle = "#101c21"; x.lineWidth = 13; x.beginPath();
  x.moveTo(110, 420); x.lineTo(110, 320); x.stroke();
  x.fillStyle = "#22333b"; x.beginPath(); x.arc(110, 285, 62, 0, 7); x.fill();
  x.fillStyle = "#2c414b"; x.beginPath(); x.arc(150, 305, 42, 0, 7); x.fill();
  const img = new Image();
  img.onload = () => { plate.img = img; rebuildPlate(); };
  img.src = c.toDataURL("image/png");
}
function loadPlateFile(file) {
  if (!file || !/^image\//.test(file.type)) return;
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => { plate.img = img; URL.revokeObjectURL(url); rebuildPlate(); };
  img.src = url;
}
function computeBrightness(detail) {
  const img = plate.img; if (!img) return;
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const gw = detail, gh = Math.max(2, Math.round(detail * ih / iw));
  const gray = grayGrid(img, gw, gh);
  const contrast = +$("rContrast").value / 100, invert = $("cInvert").checked;
  const b = new Float32Array(gw * gh);
  for (let k = 0; k < gw * gh; k++) {
    let v = Math.min(1, Math.max(0, (gray[k] - 0.5) * contrast + 0.5));
    b[k] = invert ? 1 - v : v;
  }
  plate.brightness = b; plate.gw = gw; plate.gh = gh;
}
function plateHeights(gw, gh) {
  const b = plate.brightness, W = plate.gw, Hh = plate.gh;
  const small = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++)
    small[j * gw + i] = b[Math.floor(j * Hh / gh) * W + Math.floor(i * W / gw)];
  return H.heightsFromBrightness(small, gw, gh, plate.mode, +$("rThick").value);
}
function plateDims() {
  const w = +$("rWidth").value;
  return { w, h: w * plate.gh / plate.gw };
}
function drawPlate2D() {
  const cv = $("preview2d"), x = cv.getContext("2d");
  const { gw, gh } = plate; if (!gw) return;
  const cell = Math.max(1, Math.floor(Math.min(cv.width / gw, cv.height / gh)));
  const ox = (cv.width - cell * gw) / 2, oy = (cv.height - cell * gh) / 2;
  x.fillStyle = "#071a23"; x.fillRect(0, 0, cv.width, cv.height);
  const hs = plateHeights(gw, gh);
  let mx = 0; for (const v of hs) mx = Math.max(mx, v);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const t = hs[j * gw + i] / mx;
    const g = Math.round(30 + t * 225);
    x.fillStyle = "rgb(" + Math.round(g * 0.45) + "," + g + "," + Math.round(g * 1.05) + ")";
    x.fillRect(ox + i * cell, oy + j * cell, cell, cell);
  }
}
function drawPlate3D() {
  const cv = $("preview3d"), x = cv.getContext("2d");
  x.fillStyle = "#071a23"; x.fillRect(0, 0, cv.width, cv.height);
  if (!plate.gw) return;
  const pw = Math.min(120, plate.gw), ph = Math.max(2, Math.round(pw * plate.gh / plate.gw));
  const hs = plateHeights(pw, ph);
  const { w, h } = plateDims();
  const dx = w / (pw - 1), dy = h / (ph - 1);
  const cy = Math.cos(plate.yaw), sy = Math.sin(plate.yaw), cp = Math.cos(plate.pitch), sp = Math.sin(plate.pitch);
  const pts = new Float32Array(pw * ph * 3);
  const scale = Math.min(cv.width, cv.height) * 0.92 / Math.max(w, h);
  for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) {
    const X = (i * dx - w / 2) * scale, Y = (j * dy - h / 2) * scale, Z = hs[j * pw + i] * scale;
    const x1 = X * cy - Y * sy, y1 = X * sy + Y * cy;
    const z2 = Z * cp - y1 * sp, y2 = Z * sp + y1 * cp;
    pts[(j * pw + i) * 3] = cv.width / 2 + x1;
    pts[(j * pw + i) * 3 + 1] = cv.height / 2 - z2;
    pts[(j * pw + i) * 3 + 2] = y2;
  }
  const faces = [];
  for (let j = 0; j < ph - 1; j++) for (let i = 0; i < pw - 1; i++) {
    const a = j * pw + i, b2 = a + 1, c = a + pw, d = c + 1;
    faces.push([(pts[a * 3 + 2] + pts[b2 * 3 + 2] + pts[c * 3 + 2] + pts[d * 3 + 2]) / 4,
      a, b2, d, c, (hs[a] + hs[b2] + hs[c] + hs[d]) / 4]);
  }
  faces.sort((p, q) => p[0] - q[0]);
  let mx = 0; for (const v of hs) mx = Math.max(mx, v);
  for (const [, a, b2, d, c, shade] of faces) {
    const t = shade / mx;
    x.beginPath();
    [a, b2, d, c].forEach((idx, k) => k ? x.lineTo(pts[idx * 3], pts[idx * 3 + 1]) : x.moveTo(pts[idx * 3], pts[idx * 3 + 1]));
    x.closePath();
    x.fillStyle = "rgb(" + Math.round(20 + t * 60) + "," + Math.round(90 + t * 130) + "," + Math.round(110 + t * 140) + ")";
    x.fill();
  }
}
function plateStats() {
  if (!plate.gw) return;
  const { w, h } = plateDims();
  const tris = H.meshTriangleCount(plate.gw, plate.gh);
  $("stats").innerHTML =
    "Model size: <b>" + w.toFixed(0) + " × " + h.toFixed(0) + " mm</b>, up to <b>" +
    (+$("rThick").value).toFixed(1) + " mm</b> thick<br>Mesh: <b>" + plate.gw + " × " + plate.gh +
    "</b> grid · <b>" + tris.toLocaleString() + "</b> triangles · STL ≈ <b>" +
    H.formatBytes(84 + tris * 50) + "</b>";
}
function plateOutputs() {
  $("oWidth").textContent = $("rWidth").value + " mm";
  $("oThick").textContent = (+$("rThick").value).toFixed(1) + " mm";
  $("oDetail").textContent = $("rDetail").value + " across";
  $("oContrast").textContent = $("rContrast").value + "%";
}
function rebuildPlate() {
  if (!plate.img) return;
  computeBrightness(+$("rDetail").value);
  plateOutputs(); drawPlate2D(); drawPlate3D(); plateStats();
}
function setPlateMode(m) {
  plate.mode = m;
  $("modeLitho").classList.toggle("on", m === "litho");
  $("modeRelief").classList.toggle("on", m === "relief");
  $("modeNote").textContent = m === "litho"
    ? "A backlit photo panel. Bright parts print thin so light shines through; dark parts print thick. Best with light-coloured filament."
    : "The picture as a raised surface on a solid base plate — print it, paint it, or use it as a stamp or texture mould.";
  $("mapWord").textContent = m === "litho" ? "thinner (more light through)" : "higher (more raised)";
  if (plate.img) { drawPlate2D(); drawPlate3D(); plateStats(); }
}
$("uploadBtn").onclick = () => $("file").click();
$("file").onchange = e => loadPlateFile(e.target.files[0]);
$("sampleBtn").onclick = makeSample;
$("modeLitho").onclick = () => setPlateMode("litho");
$("modeRelief").onclick = () => setPlateMode("relief");
for (const id of ["rWidth", "rThick", "rContrast", "cInvert"])
  $(id).addEventListener("input", () => {
    plateOutputs();
    if (plate.img) {
      if (id === "rContrast" || id === "cInvert") computeBrightness(+$("rDetail").value);
      drawPlate2D(); drawPlate3D(); plateStats();
    }
  });
$("rDetail").addEventListener("input", rebuildPlate);
$("dlBtn").onclick = () => {
  if (!plate.gw) return;
  const { w, h } = plateDims();
  const buf = H.trianglesToSTLBuffer(H.buildTriangles(plateHeights(plate.gw, plate.gh), plate.gw, plate.gh, w, h));
  download(new Blob([buf], { type: "model/stl" }), plate.mode === "litho" ? "lithophane.stl" : "relief.stl");
};
const drop = $("drop");
for (const ev of ["dragover", "dragenter"]) drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); });
for (const ev of ["dragleave", "drop"]) drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); });
drop.addEventListener("drop", e => loadPlateFile(e.dataTransfer.files[0]));
const p3 = $("preview3d"); let pdrag = null;
p3.addEventListener("pointerdown", e => { pdrag = [e.clientX, e.clientY]; p3.setPointerCapture(e.pointerId); });
p3.addEventListener("pointermove", e => {
  if (!pdrag) return;
  plate.yaw += (e.clientX - pdrag[0]) * 0.008;
  plate.pitch = Math.min(1.45, Math.max(0.05, plate.pitch + (e.clientY - pdrag[1]) * 0.008));
  pdrag = [e.clientX, e.clientY]; drawPlate3D();
});
p3.addEventListener("pointerup", () => pdrag = null);

/* ================= init ================= */
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(function (r) { r.update().catch(function () {}); }).catch(() => {});
setMeshMethod("ai");
meshOutputs();
setGuard(prefGet("guard", "warn"));
setGuides(prefGet("guides", "1") !== "0");
setSpinSpeed(prefGet("spinSpeed", "steady"));
setSpinDir(prefGet("spinDir", "1") === "-1" ? -1 : 1);
refreshViewerTools();
renderPins();
initExportPrefs();
refreshCaptureUI();
refreshLibrary();
setPlateMode("litho");
makeSample();

/* test hooks */
window.__scan3d = {
  cap, scan, makeDemoScan, generateMeshSTL, setMeshMethod, setMeshDetail, setBed, currentEstimate,
  addCaptureFrame, assessFrame, setGuard, setGuides,
  setSpinSpeed, setSpinDir, setSpinning, jumpToAngle, setCompare, addPin,
  setAngle: a => { scan.angle = a; renderViewer(); },
  zipBytes: async () => {
    const files = [];
    for (let i = 0; i < scan.frames.length; i++)
      files.push({ name: "frame-" + (i + 1) + ".jpg", data: new Uint8Array(await scan.frames[i].blob.arrayBuffer()) });
    return H.zipStore(files).length;
  },
  save: () => $("saveScanBtn").click(),
};

/* SW update: reload once when a new version takes over. */
if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
  var __hadSW = !!navigator.serviceWorker.controller, __relSW = false;
  navigator.serviceWorker.addEventListener("controllerchange", function () {
    if (__hadSW && !__relSW) { __relSW = true; location.reload(); }
  });
}
