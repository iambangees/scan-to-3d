# Scan to 3D

Walk around an object with your phone camera, spin the scan in your browser, export a printable STL — entirely on-device, no uploads, no server.

**Live:** https://iambangees.github.io/scan-to-3d/

## 360 Scan (v2)

- **Guided capture** — rear camera with guide ring, alignment guides (thirds + centre brackets, toggleable), angle prompts, progress ring, auto-capture, 24/36 frame targets, thumbnail strip with delete. Fallbacks: upload multiple photos, or upload a video and frames are extracted evenly. A synthetic demo cube scan is built in.
- **Capture guidance** — a segmented circle-coverage meter (next-shot angle, assuming even steps), a live focus pill while the camera runs, and a frame quality guard: every frame is scored for sharpness/brightness and badged Sharp / Soft / Blurry / Too dark / Washed out, with Off / Warn me / Auto-reject modes (auto-reject drops weak camera shots only; uploads are flagged, never dropped), a quality summary naming weak frames, and one-tap remove-weak-frames. Sharpness is an estimate — a plain matte object can read soft even in focus, so Warn is the default.
- **Spin viewer** — drag to rotate (frames crossfade by angle), inertia, pinch/scroll zoom, angle scrubber, auto-spin, fullscreen.
- **Viewer depth** — turntable speed presets (Slow 15°/s, Steady 36°/s, Fast 72°/s) + reverse, remembered; Front/Right/Back/Left angle jumps (frame 1 = front, even spacing assumed — labelled in the UI); side-by-side compare (freeze one side, spin the live view, swap); angle pins with labels on a 0–360° rail, tap to jump back, kept on-device with the scan.
- **Saved scans library** — IndexedDB (frames as blobs), rename/delete, storage usage shown.
- **Printable mesh (STL)** — carved from one frame's depth on a flat base, size/depth in mm:
  - *AI depth*: Depth Anything V2 small (`onnx-community/depth-anything-v2-small`, q8 ≈ 27 MB) via Transformers.js, WASM, downloaded on first use then cached.
  - *Silhouette dome*: instant fallback — background estimated from corners, object mask domed by chamfer distance transform.
- **Export depth** — print-size presets (Pocket/Desk/Shelf/Large) plus width/depth sliders, mesh-detail presets (Draft 96 / Balanced 160 / Fine 224 / Ultra 288 grid), and a live print estimate: finished size from your frame's shape, triangle count and STL file size, a solid-box PLA upper bound (labelled — a slicer with infill uses less), and a fit check against square printer beds (180/220/256/300 mm). Choices are remembered on-device.
- **Frame pack ZIP** — store-only ZIP writer in `helpers.js`; exports all frames + a step-by-step Meshroom/COLMAP handoff README (install, drag in, Start, clean in Blender, plus fixes when reconstruction fails) for true desktop photogrammetry. The pack is photos, not a mesh — stated in the UI and the README.

**Honest limits:** the viewer spins your real photos (every side captured). The STL is a single-frame depth relief — chunky shapes print recognisably, fine detail is soft. It is not Polycam-grade photogrammetry; the frame pack + Meshroom route is.

## Photo plate (v1, preserved)

- **Lithophane** — plate thickness follows photo brightness; backlight it and the picture appears.
- **Relief plate** — photo as a raised surface on a base plate.

## Tests

- `node test-unit.js` — 114 tests (angles, frame selection, capture quality/coverage, viewer depth turntable/jumps/pins, export presets/print estimate/Meshroom handoff, STL structure, depth/silhouette heights, ZIP/CRC32, icon registry + no-emoji scan).
- `node test-browser.js` — 68 headless tests (capture guidance incl. auto-reject/warn/remove-weak, demo scan, spin/scrub, turntable speeds/reverse, angle jumps, compare freeze/swap/close, pins incl. persistence across save/reload, export presets/estimate/bed-fit/handoff, silhouette STL at the chosen detail grid, ZIP, IndexedDB save/reload/reopen, plate tab, 360px overflow, tap targets, zero-emoji DOM scan, console errors) + screenshots.
- AI depth path: if the model can't load, the error path falls back to the silhouette dome with a clear message.

Part of the [Bangees](https://github.com/iambangees) family of small tools.
