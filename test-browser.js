/* Scan to 3D — headless browser tests + screenshots */
const http = require("http"), fs = require("fs"), path = require("path");
const puppeteer = require("/home/hatch/workspace/demo-video/node_modules/puppeteer");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".png": "image/png", ".webmanifest": "application/manifest+json" };
const siteDir = path.join(__dirname, "site");
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]); if (p === "/") p = "/index.html";
  fs.readFile(path.join(siteDir, p), (err, data) => {
    if (err) { res.writeHead(404); res.end("nf"); return; }
    res.writeHead(200, { "Content-Type": MIME[path.extname(p)] || "application/octet-stream" });
    res.end(data);
  });
});
let pass = 0, fail = 0;
function ok(n, c) { if (c) { pass++; console.log("PASS —", n); } else { fail++; console.log("FAIL —", n); } }
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  await new Promise(r => server.listen(0, r));
  const port = server.address().port;
  const browser = await puppeteer.launch({ args: ["--no-sandbox"] });
  const page = await browser.newPage();
  const errors = [];
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", e => errors.push(String(e)));
  page.on("dialog", d => d.accept());

  await page.setViewport({ width: 1280, height: 1000 });
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle0", timeout: 30000 });
  ok("360 tab default", await page.$eval("#pane360", el => !el.classList.contains("hidden")));
  ok("honest note present", (await page.$eval(".honest", el => el.textContent)).includes("not"));
  ok("hub footer single link", await page.$$eval("footer.more a", a => a.length === 1 && a[0].href.includes("bangees-hub")));


  /* icons: zero emoji UI (quality bar) */
  const iconCheck = await page.evaluate(() => {
    const re = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    const ph = [...document.querySelectorAll("[placeholder]")].map(e => e.placeholder).join(" ");
    return { svgs: document.querySelectorAll("svg.ic").length,
             emoji: re.test(document.body.innerText) || re.test(ph),
             brand: !!document.querySelector(".brandtile svg.ic"),
             tabs: document.querySelectorAll(".tabs button svg.ic").length };
  });
  ok("custom SVG icons render (30+)", iconCheck.svgs >= 30);
  ok("zero emoji in rendered UI", !iconCheck.emoji);
  ok("brand tile + both tabs iconed", iconCheck.brand && iconCheck.tabs === 2);

  /* capture guidance: coverage meter, guides, quality guard (24 Dec) */
  ok("coverage segments = target", await page.$$eval("#coverageSegs i", s => s.length === 24));
  ok("coverage starts 0%", (await page.$eval("#coverageOut", el => el.textContent)) === "0%");
  ok("alignment guides visible", await page.$eval("#guides", el => !el.classList.contains("hidden")));
  ok("guard defaults to warn", await page.$eval("#guardWarn", el => el.classList.contains("on")));
  ok("empty thumbs placeholder", await page.$eval("#thumbs", el => el.textContent.includes("No frames yet")));
  ok("viewer tools disabled with no scan", await page.evaluate(() =>
    document.getElementById("compareSet").disabled &&
    document.getElementById("pinAdd").disabled &&
    document.querySelector("[data-jump='90']").disabled));
  ok("turntable defaults steady", await page.$eval("#speedSteady", el => el.classList.contains("on")));
  const guardFlow = await page.evaluate(async () => {
    const mk = draw => new Promise(res => {
      const c = document.createElement("canvas"); c.width = 400; c.height = 300;
      draw(c.getContext("2d"));
      c.toBlob(res, "image/jpeg", 0.9);
    });
    const flat = () => mk(x => { x.fillStyle = "#808080"; x.fillRect(0, 0, 400, 300); });
    const checker = () => mk(x => {
      for (let j = 0; j < 15; j++) for (let i = 0; i < 20; i++) {
        x.fillStyle = (i + j) % 2 ? "#e8e8e8" : "#222"; x.fillRect(i * 20, j * 20, 20, 20);
      }
    });
    document.getElementById("guardReject").click();
    const rejected = await __scan3d.addCaptureFrame(await flat(), "camera");
    const afterReject = __scan3d.cap.frames.length;
    const msg = document.getElementById("guardMsg").textContent;
    const keptSharp = await __scan3d.addCaptureFrame(await checker(), "camera");
    const keptUpload = await __scan3d.addCaptureFrame(await flat(), "upload");
    return { rejected, afterReject, msg, keptSharp, keptUpload, n: __scan3d.cap.frames.length,
             verdicts: __scan3d.cap.frames.map(f => f.quality && f.quality.verdict) };
  });
  ok("auto-reject drops blurry camera shot", guardFlow.rejected === false && guardFlow.afterReject === 0);
  ok("reject message explains retake", /rejected/.test(guardFlow.msg) && /retake/.test(guardFlow.msg));
  ok("sharp camera shot kept", guardFlow.keptSharp === true && guardFlow.verdicts[0] === "sharp");
  ok("blurry upload flagged, never dropped", guardFlow.keptUpload === true && guardFlow.n === 2 && guardFlow.verdicts[1] === "blurry");
  ok("thumb quality badges", await page.$$eval("#thumbs .qbadge", b => b.length === 2 && b[0].textContent === "Sharp" && b[1].textContent === "Blurry"));
  ok("coverage updates", (await page.$eval("#coverageOut", el => el.textContent)) === "8%");
  ok("quality summary names weak frame", (await page.$eval("#qualitySummary", el => el.textContent)).includes("#2"));
  await page.click("#removeBadBtn");
  ok("remove weak frames works", await page.evaluate(() => __scan3d.cap.frames.length === 1));
  await page.click("#guidesToggle");
  ok("guides toggle off", await page.$eval("#guides", el => el.classList.contains("hidden")));
  await page.click("#guidesToggle");
  await page.click("#clearFramesBtn");
  await page.click("#guardWarn");
  ok("guard reset to warn + frames cleared", await page.evaluate(() => __scan3d.cap.frames.length === 0 && __scan3d.cap.guard === "warn"));

  /* demo scan */
  await page.click("#demoBtn");
  await page.waitForFunction(() => window.__scan3d && __scan3d.scan.frames.length === 24, { timeout: 20000 });
  ok("demo scan 24 frames", true);
  ok("thumbs rendered", await page.$$eval("#thumbs .thumb", t => t.length === 24));
  ok("demo frames all quality-badged", await page.$$eval("#thumbs .qbadge", b => b.length === 24));
  ok("coverage full after demo", (await page.$eval("#coverageOut", el => el.textContent)) === "100%");
  ok("quality summary after demo", await page.$eval("#qualitySummary", el => !el.classList.contains("hidden") && el.textContent.includes("Frame quality")));
  const capCard = await page.$("#pane360 .card");
  await capCard.screenshot({ path: path.join(__dirname, "test-screenshot-capture.png") });
  ok("viewer hud frame 1", (await page.$eval("#viewHud", el => el.textContent)).includes("frame 1/24"));
  await sleep(600);
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-desktop.png") });

  /* spin via angle hook + scrubber + drag */
  await page.evaluate(() => __scan3d.setAngle(90));
  ok("angle 90 -> frame 7", (await page.$eval("#viewHud", el => el.textContent)).includes("frame 7/24"));
  const box = await page.$eval("#viewer", el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  await page.mouse.move(box.x + box.w * 0.7, box.y + box.h / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.w * 0.3, box.y + box.h / 2, { steps: 12 });
  await page.mouse.up();
  await sleep(300);
  const angleAfterDrag = await page.evaluate(() => __scan3d.scan.angle);
  ok("drag spins viewer", Math.abs(angleAfterDrag - 90) > 20);
  await page.evaluate(() => { const s = document.getElementById("scrub"); s.value = 180; s.dispatchEvent(new Event("input")); });
  ok("scrubber to 180", (await page.$eval("#viewHud", el => el.textContent)).includes("180°"));
  await page.evaluate(() => __scan3d.setAngle(0));

  /* viewer depth: turntable speeds/direction, jumps, compare, pins (27 Dec) */
  await page.click("#speedFast");
  ok("fast speed preset on", await page.$eval("#speedFast", el => el.classList.contains("on")));
  await page.click("#spinBtn");
  await sleep(600);
  const fastAngle = await page.evaluate(() => __scan3d.scan.angle);
  ok("fast turntable spins ~72deg/s", fastAngle > 20 && fastAngle < 70);
  await page.click("#spinBtn"); /* pause */
  await page.click("#spinDir");
  ok("reverse toggle pressed", await page.$eval("#spinDir", el => el.getAttribute("aria-pressed") === "true"));
  await page.click("#spinBtn");
  await sleep(500);
  const revAngle = await page.evaluate(() => __scan3d.scan.angle);
  ok("reverse turntable goes back", revAngle < fastAngle - 15);
  await page.click("#spinBtn");
  await page.click("#spinDir");
  await page.click("#speedSteady");
  ok("speed/dir prefs remembered", await page.evaluate(() =>
    localStorage.getItem("scan3d-spinSpeed") === "steady" &&
    localStorage.getItem("scan3d-spinDir") === "1"));
  await page.click("[data-jump='180']");
  ok("jump to back", (await page.$eval("#viewHud", el => el.textContent)).includes("180°") &&
     (await page.$eval("#angleSide", el => el.textContent)).includes("Back"));
  await page.click("#compareSet");
  ok("compare frozen at back", await page.$eval("#comparePane", el =>
    !el.classList.contains("hidden") && document.getElementById("compareLabel").textContent.includes("Frozen 180")));
  await page.click("[data-jump='0']");
  ok("live front vs frozen back", (await page.$eval("#viewHud", el => el.textContent)).includes("0°") &&
     await page.$eval("#comparePane", el => !el.classList.contains("hidden")));
  await page.click("#compareSwap");
  ok("compare swap exchanges sides", await page.evaluate(() =>
    Math.round(__scan3d.scan.angle) === 180 && Math.round(__scan3d.scan.compareAngle) === 0));
  await page.click("#compareClear");
  ok("compare closes", await page.$eval("#comparePane", el => el.classList.contains("hidden")));
  /* pins */
  await page.click("[data-jump='90']");
  await page.type("#pinLabel", "Charging port");
  await page.click("#pinAdd");
  await page.click("[data-jump='270']");
  await page.type("#pinLabel", "Seam");
  await page.click("#pinAdd");
  ok("two pins listed + rail ticks", await page.evaluate(() =>
    document.querySelectorAll("#pinList .pinchip").length === 2 &&
    document.querySelectorAll("#pinRail i").length === 2));
  ok("pins persisted by scan name", await page.evaluate(() =>
    (localStorage.getItem("scan3d-pins-name-demo-cube") || "").includes("Charging port")));
  await page.click("[data-jump='180']");
  await page.click("#compareSet");
  await page.click("[data-jump='0']");
  await sleep(400);
  await page.$eval("#viewerCard", el => el.scrollIntoView());
  await sleep(300);
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-viewer.png") });
  await page.evaluate(() => document.querySelectorAll("#pinList .pinchip .go")[0].click());
  ok("pin chip jumps to its angle + highlights", await page.evaluate(() =>
    Math.round(__scan3d.scan.angle) === 90 &&
    document.querySelector("#pinList .pinchip").classList.contains("near")));
  await page.evaluate(() => document.querySelectorAll("#pinList .pinchip .del")[1].click());
  ok("pin delete works", await page.evaluate(() => __scan3d.scan.pins.length === 1));
  await page.click("#compareClear");
  await page.evaluate(() => __scan3d.setAngle(0));

  /* export depth: presets, estimate, bed fit, handoff (30 Dec) */
  ok("handoff card with meshroom+colmap links", await page.evaluate(() => {
    const h = document.getElementById("meshroomHandoff");
    return h && h.textContent.includes("photos, not a mesh") &&
      [...h.querySelectorAll("a")].some(a => a.href.includes("alicevision.org")) &&
      [...h.querySelectorAll("a")].some(a => a.href.includes("colmap.github.io"));
  }));
  ok("estimate shows size+tris+pla bound", await page.evaluate(() => {
    const t = document.getElementById("printEstimate").textContent;
    return /80 × 60 × 32 mm/.test(t) && t.includes("Triangles") && t.includes("upper bound") && t.includes("Flat back");
  }));
  await page.evaluate(() => [...document.querySelectorAll("#sizePresets button")].find(b => b.textContent.includes("Shelf")).click());
  ok("size preset sets sliders+estimate", await page.evaluate(() =>
    document.getElementById("rMeshW").value === "120" &&
    document.getElementById("printEstimate").textContent.includes("120 × 90")));
  await page.click("#detail-draft");
  const draftEst = await page.evaluate(() => __scan3d.currentEstimate());
  ok("draft detail shrinks estimate", draftEst.gw === 96 && draftEst.triangles < 40000);
  ok("detail pref remembered", await page.evaluate(() => localStorage.getItem("scan3d-meshDetail") === "draft"));
  await page.evaluate(() => { const s = document.getElementById("rMeshW"); s.value = 200; s.dispatchEvent(new Event("input")); });
  await page.click("#bed-180");
  ok("too-big bed warning", await page.evaluate(() =>
    document.getElementById("bedFitText").textContent.includes("Too big") &&
    document.getElementById("bedFit").classList.contains("bad")));
  await page.click("#bed-300");
  ok("fits bigger bed", await page.evaluate(() =>
    document.getElementById("bedFitText").textContent.includes("Fits")));
  await page.evaluate(() => [...document.querySelectorAll("#sizePresets button")].find(b => b.textContent.includes("Desk")).click());
  await page.$eval("#printEstimate", el => el.scrollIntoView());
  await sleep(300);
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-export.png") });

  /* silhouette STL (at draft detail: grid must follow the preset) */
  const sil = await page.evaluate(async () => {
    __scan3d.setMeshMethod("sil");
    const r = await __scan3d.generateMeshSTL();
    const dv = new DataView(r.buf);
    return { bytes: r.buf.byteLength, tris: r.triangles, count: dv.getUint32(80, true), note: r.note };
  });
  ok("silhouette STL triangles", sil.tris > 10000 && sil.count === sil.tris);
  ok("silhouette STL uses draft grid", sil.tris === draftEst.triangles);
  ok("silhouette STL size matches", sil.bytes === 84 + sil.tris * 50);
  ok("silhouette note honest", /silhouette dome/.test(sil.note));

  /* zip pack */
  const zipLen = await page.evaluate(() => __scan3d.zipBytes());
  ok("zip pack has bytes", zipLen > 50000);

  /* save to library (IndexedDB) + reload persistence */
  await page.click("#saveScanBtn");
  await page.waitForFunction(() => document.querySelectorAll("#lib .scan").length === 1, { timeout: 10000 });
  ok("saved to library", true);
  ok("library stats bytes", (await page.$eval("#libStats", el => el.textContent)).includes("MB") ||
     (await page.$eval("#libStats", el => el.textContent)).includes("KB"));
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForFunction(() => document.querySelectorAll("#lib .scan").length === 1, { timeout: 10000 });
  ok("library persists after reload", true);
  await page.click("#lib .scan .open");
  await page.waitForFunction(() => __scan3d.scan.frames.length === 24, { timeout: 10000 });
  ok("reopen saved scan", true);
  ok("pin survives save + reload + reopen", await page.evaluate(() =>
    __scan3d.scan.pins.length === 1 && __scan3d.scan.pins[0].label === "Charging port" &&
    document.querySelectorAll("#pinList .pinchip").length === 1));

  /* photo plate tab still works */
  await page.click("#tabPlate");
  await page.waitForFunction(() => document.getElementById("stats").textContent.includes("triangles"), { timeout: 15000 }).catch(() => {});
  ok("plate preview drawn", await page.$eval("#stats", el => el.textContent.includes("triangles")));
  await page.click("#modeRelief");
  ok("relief mode", await page.$eval("#modeRelief", el => el.classList.contains("on")));
  await page.click("#tab360");

  /* mobile 360px */
  await page.setViewport({ width: 360, height: 740 });
  await sleep(500);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok("no horizontal overflow 360px", overflow <= 0);
  const smallTargets = await page.evaluate(() =>
    [...document.querySelectorAll("button")].filter(b => b.offsetParent !== null && b.getBoundingClientRect().height < 38 && !b.closest(".thumb")).length);
  ok("tap targets >=38px (excl thumb delete)", smallTargets === 0);
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-mobile.png") });

  ok("zero console errors", errors.length === 0);
  if (errors.length) console.log("errors:", errors.slice(0, 5));

  await browser.close();
  server.close();
  console.log(pass + "/" + (pass + fail) + " browser tests passed");
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
