/* Scan to 3D icon registry — custom SVG icons, zero emoji UI (UMD).
   Bangees icon system: 24px grid, 1.8 stroke, rounded caps/joins, currentColor. */
(function (root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.ScanIcons = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var F = ' fill="currentColor" stroke="none"';
  var ICONS = {
    cube: '<path d="m12 3.2 7.8 4.3v8.6L12 20.4l-7.8-4.3V7.5Z"/><path d="M4.2 7.5 12 11.8l7.8-4.3M12 11.8v8.6"/>',
    cubeScan: '<path d="m12 5.4 5.6 3.1v6.2L12 17.8l-5.6-3.1V8.5Z"/><path d="M6.4 8.5 12 11.6l5.6-3.1M12 11.6v6.2"/><path d="M2.8 5.4V3.6A.8.8 0 0 1 3.6 2.8h1.8M18.6 2.8h1.8a.8.8 0 0 1 .8.8v1.8M21.2 18.6v1.8a.8.8 0 0 1-.8.8h-1.8M5.4 21.2H3.6a.8.8 0 0 1-.8-.8v-1.8"/>',
    spin: '<path d="M20.2 12a8.2 8.2 0 1 1-2.4-5.8"/><path d="M20.4 3.2v4.6h-4.6"/><path d="m12 8.6 3.4 3.4-3.4 3.4-3.4-3.4Z"/>',
    image: '<rect x="3.2" y="4.6" width="17.6" height="14.8" rx="2.4"/><circle cx="9" cy="10" r="1.8"/><path d="m4.8 17.8 4.8-4.6 3.2 3 3.4-3.4 3 3"/>',
    camera: '<path d="M4.4 8.2h2.4l1.8-2.6h6.8l1.8 2.6h2.4a1.8 1.8 0 0 1 1.8 1.8v8.4a1.8 1.8 0 0 1-1.8 1.8H4.4A1.8 1.8 0 0 1 2.6 18.4V10a1.8 1.8 0 0 1 1.8-1.8Z"/><circle cx="12" cy="13.6" r="3.6"/><circle cx="12" cy="13.6" r="1.1"'+F+'/>',
    upload: '<path d="M12 16.4V4.8M7.2 9.2 12 4.4l4.8 4.8"/><path d="M4 16.8v2.4A1.8 1.8 0 0 0 5.8 21h12.4a1.8 1.8 0 0 0 1.8-1.8v-2.4"/>',
    film: '<rect x="3.2" y="4.6" width="17.6" height="14.8" rx="2.4"/><path d="M7.6 4.6v14.8M16.4 4.6v14.8M3.2 9.4h4.4M3.2 14.6h4.4M16.4 9.4h4.4M16.4 14.6h4.4"/>',
    play: '<path d="M8 5.4v13.2L19 12Z"'+F+'/>',
    pause: '<rect x="6.4" y="5" width="3.8" height="14" rx="1.2"'+F+'/><rect x="13.8" y="5" width="3.8" height="14" rx="1.2"'+F+'/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2.4"'+F+'/>',
    expand: '<path d="M9 4.4H5a1.6 1.6 0 0 0-1.6 1.6v3M15 4.4h4A1.6 1.6 0 0 1 20.6 6v3M20.6 15v3a1.6 1.6 0 0 1-1.6 1.6h-4M9 19.6H5A1.6 1.6 0 0 1 3.4 18v-3"/>',
    save: '<path d="M5 3.6h11L20.4 8v11a1.6 1.6 0 0 1-1.6 1.6H5A1.6 1.6 0 0 1 3.4 19V5.2A1.6 1.6 0 0 1 5 3.6Z"/><path d="M7 3.6V9h9V3.6M7 20.6v-6.4h10v6.4"/>',
    download: '<path d="M12 4v11.2M7.2 11 12 15.8 16.8 11"/><path d="M4 16.8v2.4A1.8 1.8 0 0 0 5.8 21h12.4a1.8 1.8 0 0 0 1.8-1.8v-2.4"/>',
    archive: '<rect x="3.4" y="4" width="17.2" height="4.6" rx="1.4"/><path d="M5.4 8.6v10a1.8 1.8 0 0 0 1.8 1.8h9.6a1.8 1.8 0 0 0 1.8-1.8v-10M9.8 12.6h4.4"/>',
    cpu: '<rect x="6.4" y="6.4" width="11.2" height="11.2" rx="2.2"/><rect x="10" y="10" width="4" height="4" rx="1"/><path d="M9.4 6.4V3.6M14.6 6.4V3.6M9.4 20.4v-2.8M14.6 20.4v-2.8M6.4 9.4H3.6M6.4 14.6H3.6M20.4 9.4h-2.8M20.4 14.6h-2.8"/>',
    dome: '<path d="M4 18.6a8 8 0 0 1 16 0Z"/><path d="M2.8 21h18.4M12 10.6v8M7.8 12.8c1 1.8 1.6 3.8 1.8 5.8M16.2 12.8c-1 1.8-1.6 3.8-1.8 5.8"/>',
    library: '<path d="M5.4 4.4a1.6 1.6 0 0 1 1.6-1.6h11.6v16.4H7a1.6 1.6 0 0 0-1.6 1.6Z"/><path d="M5.4 19.2A1.6 1.6 0 0 1 7 17.6h11.6v3.6H7a1.6 1.6 0 0 1-1.6-1.6v-.4Z"/><path d="M9.4 7.4h5.2"/>',
    trash: '<path d="M4.6 6.4h14.8M9.4 6.4V4.8A1.4 1.4 0 0 1 10.8 3.4h2.4a1.4 1.4 0 0 1 1.4 1.4v1.6M6.4 6.4l.8 12.4A1.8 1.8 0 0 0 9 20.4h6a1.8 1.8 0 0 0 1.8-1.6l.8-12.4M10 10.6v6M14 10.6v6"/>',
    check: '<path d="m4.6 12.8 4.8 4.8L19.4 7"/>',
    checkCircle: '<circle cx="12" cy="12" r="8.8"/><path d="m8.4 12.4 2.6 2.6 4.8-5.4"/>',
    alert: '<path d="M12 4 2.8 19.6h18.4Z"/><path d="M12 10v4.2"/><circle cx="12" cy="17" r="1.1"'+F+'/>',
    layers: '<path d="m12 3.6 8.8 4.4L12 12.4 3.2 8Z"/><path d="m4.4 12.4 7.6 3.8 7.6-3.8M4.4 16.4l7.6 3.8 7.6-3.8"/>',
    printer: '<path d="M7 8V3.8h10V8"/><rect x="3.6" y="8" width="16.8" height="8" rx="2"/><path d="M7 13.4h10v7H7Z"/><circle cx="17.4" cy="11" r="1"'+F+'/>',
    ruler: '<rect x="2.8" y="8.6" width="18.4" height="6.8" rx="1.6"/><path d="M7 8.6v3M11 8.6v3.8M15 8.6v3M19 8.6v3.8"/>',
    eye: '<path d="M2.5 12S6 5.2 12 5.2 21.5 12 21.5 12 18 18.8 12 18.8 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="1"'+F+'/>',
    sparkles: '<path d="M10.8 4.2l1.5 4.6 4.6 1.5-4.6 1.5-1.5 4.6-1.5-4.6L4.7 10.3l4.6-1.5Z"/><path d="M17.8 14.6l.9 2.7 2.7.9-2.7.9-.9 2.7-.9-2.7-2.7-.9 2.7-.9Z"/>',
    arrowRight: '<path d="M4.4 12h14.2M14 6.6l5.4 5.4-5.4 5.4"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    zoomIn: '<circle cx="10.8" cy="10.8" r="6.6"/><path d="m20.6 20.6-4.9-4.9M10.8 8v5.6M8 10.8h5.6"/>',
    drag: '<path d="M12 3.4v17.2M3.4 12h17.2"/><path d="m8.8 6.2 3.2-3.2 3.2 3.2M8.8 17.8l3.2 3.2 3.2-3.2M6.2 8.8 3 12l3.2 3.2M17.8 8.8 21 12l-3.2 3.2"/>',
    info: '<circle cx="12" cy="12" r="8.8"/><path d="M12 11v5.4"/><circle cx="12" cy="7.8" r="1.15"'+F+'/>',
    shield: '<path d="M12 3.2 5 5.6v5.6c0 4.6 3 7.8 7 9.6 4-1.8 7-5 7-9.6V5.6Z"/><path d="m9 11.8 2.2 2.2 4-4.4"/>',
    pencil: '<path d="M4 20l1-4L16.6 4.4a2.1 2.1 0 0 1 3 3L8 19Z"/><path d="m14.8 6.2 3 3"/>',
    folder: '<path d="M3.4 6.4A1.8 1.8 0 0 1 5.2 4.6h4.2l2.2 2.6h7.2a1.8 1.8 0 0 1 1.8 1.8v9.2a1.8 1.8 0 0 1-1.8 1.8H5.2a1.8 1.8 0 0 1-1.8-1.8Z"/>',
    crosshair: '<circle cx="12" cy="12" r="6.4"/><path d="M12 2.8v4M12 17.2v4M2.8 12h4M17.2 12h4"/><circle cx="12" cy="12" r="1.1"'+F+'/>',
    gauge: '<path d="M4.6 19a9 9 0 1 1 14.8 0"/><path d="M12 14.6 15.8 9"/><circle cx="12" cy="14.6" r="1.4"/><path d="M5.4 14.6H3.8M20.2 14.6h-1.6M12 5.4V3.8"/>',
    grid: '<rect x="3.6" y="3.6" width="16.8" height="16.8" rx="2"/><path d="M9.2 3.6v16.8M14.8 3.6v16.8M3.6 9.2h16.8M3.6 14.8h16.8"/>',
    compass: '<circle cx="12" cy="12" r="8.8"/><path d="m15.6 8.4-1.9 5.3-5.3 1.9 1.9-5.3Z"/><circle cx="12" cy="12" r="1"'+F+'/>',
    pin: '<path d="M12 21s-6.4-5.3-6.4-10.4a6.4 6.4 0 1 1 12.8 0C18.4 15.7 12 21 12 21Z"/><circle cx="12" cy="10.6" r="2.4"/>',
    compare: '<rect x="3.4" y="4.6" width="17.2" height="14.8" rx="2.2"/><path d="M12 4.6v14.8M6.6 9.2h2.8M14.6 14.8h2.8"/>',
    rotateCcw: '<path d="M3.8 12a8.2 8.2 0 1 0 2.4-5.8"/><path d="M3.6 3.2v4.6h4.6"/>',
    swap: '<path d="M4.4 8.2h13.4M14.4 4.8l3.6 3.4-3.6 3.4M19.6 15.8H6.2M9.6 12.4 6 15.8l3.6 3.4"/>',
    spool: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="3"/><path d="M12 3.4v5.6M12 15v5.6M3.4 12H9M15 12h5.6"/>',
    bed: '<rect x="3.2" y="5" width="17.6" height="14" rx="2"/><path d="M3.2 9.7h17.6M3.2 14.3h17.6M8.1 5v14M15.9 5v14"/>',
    list: '<path d="M8.6 6h11.8M8.6 12h11.8M8.6 18h11.8"/><circle cx="4.4" cy="6" r="1.15"'+F+'/><circle cx="4.4" cy="12" r="1.15"'+F+'/><circle cx="4.4" cy="18" r="1.15"'+F+'/>',
    external: '<path d="M13.4 4.4h6.2v6.2M19.2 4.8 11 13"/><path d="M18.8 14.6v4.2a1.8 1.8 0 0 1-1.8 1.8H5.2a1.8 1.8 0 0 1-1.8-1.8V7a1.8 1.8 0 0 1 1.8-1.8h4.2"/>'
  };

  function icon(name, size, cls) {
    var body = ICONS[name] || ICONS.info;
    size = size || 20;
    return '<svg class="ic' + (cls ? " " + cls : "") + '" width="' + size +
      '" height="' + size + '" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" ' +
      'stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      body + "</svg>";
  }

  function hydrate(scope) {
    var els = (scope || document).querySelectorAll("[data-icon]");
    els.forEach(function (el) {
      if (el.dataset.done) return;
      el.innerHTML = icon(el.dataset.icon, Number(el.dataset.size) || 20);
      el.dataset.done = "1";
    });
  }

  return { ICONS: ICONS, icon: icon, hydrate: hydrate };
});
