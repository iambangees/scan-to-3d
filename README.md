# Scan to 3D

Walk around an object with your phone camera, spin the scan in your browser, export a printable STL — entirely on-device, no uploads, no server.

**Live:** https://iambangees.github.io/scan-to-3d/

## 360 Scan (v2)

- **Guided capture** — rear camera with guide ring, angle prompts, progress ring, auto-capture, 24/36 frame targets, thumbnail strip with delete. Fallbacks: upload multiple photos, or upload a video and frames are extracted evenly. A synthetic demo cube scan is built in.
- **Spin viewer** — drag to rotate (frames crossfade by angle), inertia, pinch/scroll zoom, angle scrubber, auto-spin, fullscreen.
- **Saved scans library** — IndexedDB (frames as blobs), rename/delete, storage usage shown.
- **Printable mesh (STL)** — carved from one frame's depth on a flat base, size/depth in mm:
  - *AI depth*: Depth Anything V2 small (`onnx-community/depth-anything-v2-small`, q8 ≈ 27 MB) via Transformers.js, WASM, downloaded on first use then cached.
  - *Silhouette dome*: instant fallback — background estimated from corners, object mask domed by chamfer distance transform.
- **Frame pack ZIP** — store-only ZIP writer in `helpers.js`; exports all frames + Meshroom/COLMAP instructions for true desktop photogrammetry.

**Honest limits:** the viewer spins your real photos (every side captured). The STL is a single-frame depth relief — chunky shapes print recognisably, fine detail is soft. It is not Polycam-grade photogrammetry; the frame pack + Meshroom route is.

## Photo plate (v1, preserved)

- **Lithophane** — plate thickness follows photo brightness; backlight it and the picture appears.
- **Relief plate** — photo as a raised surface on a base plate.

## Tests

- `node test-unit.js` — 43 tests (angles, frame selection, STL structure, depth/silhouette heights, ZIP/CRC32).
- `node test-browser.js` — 22 headless tests (demo scan, spin/scrub, silhouette STL, ZIP, IndexedDB save/reload/reopen, plate tab, 360px overflow, tap targets, console errors) + screenshots.
- AI depth path: model id/size verified against the Hugging Face API; the sandbox browser cannot reach the CDN, so first real run is on-device (error path falls back to silhouette with a clear message).

Part of the [Bangees](https://github.com/iambangees) family of small tools.
