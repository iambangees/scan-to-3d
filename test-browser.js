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

  /* demo scan */
  await page.click("#demoBtn");
  await page.waitForFunction(() => window.__scan3d && __scan3d.scan.frames.length === 24, { timeout: 20000 });
  ok("demo scan 24 frames", true);
  ok("thumbs rendered", await page.$$eval("#thumbs .thumb", t => t.length === 24));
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
  await sleep(400);
  await page.$eval("#viewerCard", el => el.scrollIntoView());
  await sleep(300);
  await page.screenshot({ path: path.join(__dirname, "test-screenshot-viewer.png") });

  /* silhouette STL */
  const sil = await page.evaluate(async () => {
    __scan3d.setMeshMethod("sil");
    const r = await __scan3d.generateMeshSTL();
    const dv = new DataView(r.buf);
    return { bytes: r.buf.byteLength, tris: r.triangles, count: dv.getUint32(80, true), note: r.note };
  });
  ok("silhouette STL triangles", sil.tris > 10000 && sil.count === sil.tris);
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

  /* photo plate tab still works */
  await page.click("#tabPlate");
  await sleep(800);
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
