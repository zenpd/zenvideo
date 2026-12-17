// The conversation player: two people talk at a desk in an office, a wall screen between them shows the key points.
// Built from window.VIDEO (the timeline from explainer.voice.narrate_dialogue); the people are Inkscape drawings
// (explainer/characters/<id>.svg) moved by name. Every movement is a function of the time t - lip-sync from Kokoro's
// phonemes morphed with GSAP's MorphSVG, gestures, nods, breathing and sway (seeded simplex noise), blinks, glances,
// the camera - set by seek(t), so the renderer can take any frame exactly; in a normal browser window the player
// plays along with the voice (preview).
(() => {
  const V = window.VIDEO;
  const ICON = V.icons || {};
  const LINES = V.lines;
  const ANIMS = [];
  const TICKS = [];
  const NS = "http://www.w3.org/2000/svg";
  const E = { out: "cubic-bezier(.16,1,.3,1)", back: "cubic-bezier(.34,1.56,.64,1)", inOut: "cubic-bezier(.65,0,.35,1)" };

  // ── helpers ────────────────────────────────────────────────────────────────
  function el(tag, cls, parent, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  // an SVG element; colours given as var(--x) go through style (presentation attributes can't take var())
  function S(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (typeof v === "string" && v.startsWith("var(")) n.style.setProperty(k, v);
      else n.setAttribute(k, v);
    }
    if (parent) parent.appendChild(n);
    return n;
  }
  function anim(node, frames, at, dur, opts = {}) {
    const a = node.animate(frames, { duration: dur * 1000, delay: at * 1000, easing: opts.ease || E.out,
      fill: opts.fill || "both", iterations: opts.iter || 1, direction: opts.dir || "normal" });
    a.pause();
    ANIMS.push(a);
    return a;
  }
  const rise = (n, at, d = 0.6, y = 24) =>
    anim(n, [{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: "none" }], at, d);
  const pop = (n, at, d = 0.6) =>
    anim(n, [{ opacity: 0, transform: "scale(.5)" }, { opacity: 1, transform: "none" }], at, d, { ease: E.back });
  const fadeOut = (n, at, d = 0.4) => anim(n, [{ opacity: 1 }, { opacity: 0 }], at, d, { fill: "forwards" });
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
  const mix = (a, b, k) => a + (b - a) * k;
  function countUp(node, value, at, dur = 1.2) {
    const m = String(value).match(/^(.*?)(\d[\d,]*(?:\.\d+)?)(.*)$/);
    if (!m) { node.textContent = value; return; }
    const [, pre, num, post] = m;
    const target = parseFloat(num.replace(/,/g, ""));
    const dec = (num.split(".")[1] || "").length;
    node.textContent = value;
    TICKS.push((t) => { const p = clamp((t - at) / dur); node.textContent = pre + (target * (1 - Math.pow(1 - p, 3))).toFixed(dec) + post; });
  }
  const rand = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };   // fixed noise

  // ── the office ─────────────────────────────────────────────────────────────
  function office(cam) {
    const s = S("svg", { viewBox: "0 0 1920 1080" }, cam);
    const defs = S("defs", {}, s);
    const grad = (id, stops, y2 = 1) => {
      const g = S("linearGradient", { id, x1: 0, y1: 0, x2: 0, y2 }, defs);
      stops.forEach(([o, c]) => S("stop", { offset: o, "stop-color": c }, g));
    };
    grad("wall", [[0, "var(--wall1)"], [1, "var(--wall2)"]]);
    grad("sky", [[0, "var(--sky1)"], [1, "var(--sky2)"]]);
    grad("desk", [[0, "var(--desk1)"], [1, "var(--desk2)"]]);
    const glow = S("radialGradient", { id: "glow" }, defs);
    S("stop", { offset: 0, "stop-color": "var(--glow)" }, glow);
    S("stop", { offset: 1, "stop-color": "rgba(255,255,255,0)" }, glow);
    S("rect", { x: 0, y: 0, width: 1920, height: 1080, fill: "url(#wall)" }, s);
    S("ellipse", { cx: 960, cy: -60, rx: 1100, ry: 560, fill: "url(#glow)" }, s);
    S("rect", { x: 0, y: 780, width: 1920, height: 300, fill: "var(--floor)" }, s);
    S("rect", { x: 560, y: 70, width: 800, height: 650, rx: 44, fill: "var(--panel)" }, s);   // the wall behind the screen

    // window and the city outside
    S("rect", { x: 56, y: 96, width: 368, height: 568, rx: 16, fill: "var(--frame)" }, s);
    S("rect", { x: 74, y: 114, width: 332, height: 532, fill: "url(#sky)" }, s);
    const city = S("g", {}, s);
    let x = 74;
    for (let i = 0; x < 406; i++) {
      const w = 34 + rand(i) * 46, h = 120 + rand(i + 50) * 260;
      const bx = Math.min(x, 406 - 10), bw = Math.min(w, 406 - bx);
      S("rect", { x: bx, y: 646 - h, width: bw, height: h, fill: "var(--city)" }, city);
      for (let r = 0; r < h / 26 - 1; r++) for (let c = 0; c < bw / 16 - 1; c++)
        if (rand(i * 97 + r * 13 + c) > 0.62) S("rect", { x: bx + 7 + c * 16, y: 646 - h + 12 + r * 26, width: 7, height: 11,
          fill: "var(--lit)", opacity: 0.8 }, city);
      x += w + 6;
    }
    S("rect", { x: 236, y: 114, width: 8, height: 532, fill: "var(--frame)" }, s);
    S("rect", { x: 74, y: 372, width: 332, height: 8, fill: "var(--frame)" }, s);
    S("rect", { x: 44, y: 660, width: 392, height: 20, rx: 6, fill: "var(--frame)" }, s);

    // shelf with books and a plant
    S("rect", { x: 1566, y: 230, width: 300, height: 14, rx: 4, fill: "var(--shelf)" }, s);
    S("rect", { x: 1566, y: 400, width: 300, height: 14, rx: 4, fill: "var(--shelf)" }, s);
    const bookColors = ["var(--accent)", "#334155", "var(--accent2)", "#e2e8f0", "#64748b", "#f59e0b"];
    [[1580, 400], [1600, 400], [1626, 400], [1660, 400], [1760, 400], [1784, 400]].forEach(([bx, by], i) => {
      const h = 92 + rand(i + 9) * 50, w = 18 + rand(i + 3) * 12;
      S("rect", { x: bx, y: by - h, width: w, height: h, rx: 3, fill: bookColors[i % bookColors.length] }, s);
    });
    S("rect", { x: 1700, y: 340, width: 46, height: 60, rx: 6, fill: "#e2e8f0" }, s);   // a framed photo
    S("rect", { x: 1706, y: 346, width: 34, height: 48, rx: 3, fill: "var(--accent2)", opacity: 0.6 }, s);
    const plant = S("g", {}, s);
    S("path", { d: "M1600,230 L1612,180 L1660,180 L1672,230 Z", fill: "#c2703d" }, plant);
    const leaves = S("g", { transform: "translate(1636,182)" }, plant);
    [[-40, 0], [-20, -12], [0, -4], [22, -14], [40, 2], [-55, 14], [56, 16]].forEach(([dx, rot], i) =>
      S("ellipse", { cx: dx * 0.4, cy: -52, rx: 15, ry: 52, transform: `rotate(${dx * 0.9 + rot})`, fill: i % 2 ? "#2f855a" : "#38a169" }, leaves));
    anim(leaves, [{ transform: "translate(1636px,182px) rotate(-1.5deg)" }, { transform: "translate(1636px,182px) rotate(1.5deg)" }],
      0, 3.2, { iter: Infinity, dir: "alternate", ease: E.inOut });

    // wall clock - its second hand moves with the video
    const clock = S("g", { transform: "translate(1716,124)" }, s);
    S("circle", { r: 50, fill: "var(--frame)", stroke: "#334155", "stroke-width": 6 }, clock);
    for (let k = 0; k < 12; k++) S("rect", { x: -2, y: -42, width: 4, height: 9, fill: "#334155", transform: `rotate(${k * 30})` }, clock);
    const hour = S("rect", { x: -3, y: -24, width: 6, height: 28, rx: 3, fill: "#1f2937" }, clock);
    const minute = S("rect", { x: -2.5, y: -36, width: 5, height: 40, rx: 2.5, fill: "#1f2937" }, clock);
    const second = S("rect", { x: -1, y: -40, width: 2, height: 48, fill: "#ef4444" }, clock);
    S("circle", { r: 5, fill: "#ef4444" }, clock);
    TICKS.push((t) => {
      hour.setAttribute("transform", `rotate(${300 + t / 120})`);
      minute.setAttribute("transform", `rotate(${60 + t / 10})`);
      second.setAttribute("transform", `rotate(${t * 6})`);
    });

    // the wall screen
    S("rect", { x: 640, y: 178, width: 640, height: 362, rx: 22, fill: "#000", opacity: 0.18 }, s);
    S("rect", { x: 650, y: 180, width: 620, height: 350, rx: 18, fill: "#0d0f14" }, s);
    S("rect", { x: 940, y: 530, width: 40, height: 8, rx: 3, fill: "#0d0f14" }, s);
    if (V.brand) {   // the company's colours on the wall behind the screen: a band in its accent colour
      S("rect", { x: 560, y: 690, width: 800, height: 10, fill: "var(--accent)" }, s);
      S("rect", { x: 560, y: 70, width: 800, height: 6, fill: "var(--accent)", opacity: 0.9 }, s);
    }
  }
  // ── the studio room, for the seated pair traced from a picture (Ethan and Maya, "scene" in explainer.dialogue.CAST):
  // drawn as in their own room page (build/Room.zip, room_template.html) - a cream wall, a dark slatted wall with the
  // big screen, shelves, a window, a plant and the two armchair backs behind them; armrests and a coffee table in front
  const LINE = 'stroke="#2b1d24" stroke-linejoin="round"';
  const ROOM_BACK = `<svg viewBox="0 0 1920 1080" aria-hidden="true"><defs>
    <linearGradient id="rm-wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#efe6d8"/><stop offset="1" stop-color="#e2d6c4"/></linearGradient>
    <linearGradient id="rm-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd0f0"/><stop offset="1" stop-color="#e6f4fb"/></linearGradient>
    <linearGradient id="rm-floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c79a6b"/><stop offset="1" stop-color="#a97c50"/></linearGradient>
    <linearGradient id="rm-panel" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#34495a"/><stop offset=".5" stop-color="#3f586a"/><stop offset="1" stop-color="#34495a"/></linearGradient>
    <radialGradient id="rm-glow" cx=".5" cy=".5" r=".6"><stop offset="0" stop-color="#7fb2ff" stop-opacity=".35"/><stop offset="1" stop-color="#7fb2ff" stop-opacity="0"/></radialGradient></defs>
    <rect width="1920" height="900" fill="url(#rm-wall)"/>
    <rect x="430" y="0" width="1060" height="884" fill="url(#rm-panel)" stroke="#2b1d24" stroke-width="4"/>
    <path d="${Array.from({ length: 19 }, (_, k) => `M${483 + 53 * k},0V884`).join("")}" stroke="#2a3b49" stroke-width="3" opacity=".7"/>
    <ellipse cx="960" cy="310" rx="620" ry="380" fill="url(#rm-glow)"/>
    <rect y="884" width="1920" height="196" fill="url(#rm-floor)"/>
    <path d="M0,940H1920M0,1010H1920M240,884V940M700,884V940M1180,884V940M1650,884V940M470,940V1010M960,940V1010M1420,940V1010" stroke="#8e6540" stroke-width="3" opacity=".6"/>
    <rect y="868" width="1920" height="20" fill="#f6f0e6" stroke="#2b1d24" stroke-width="4"/>
    <g ${LINE} stroke-width="4">
      <rect x="46" y="296" width="352" height="18" rx="4" fill="#a97c50"/>
      <rect x="70" y="214" width="34" height="82" fill="#d9534f"/><rect x="104" y="230" width="28" height="66" fill="#f0ad4e"/>
      <rect x="132" y="206" width="38" height="90" fill="#3c8d8a"/><rect x="170" y="238" width="26" height="58" fill="#5b6ee1"/>
      <path d="M204,296 L222,220 L252,226 L236,296 Z" fill="#8e6bbf"/>
      <path d="M296,296 L302,258 H352 L358,296 Z" fill="#e8ded0"/>
      <path d="M327,258 C300,236 296,204 312,188 C324,206 328,226 327,258 Z M327,258 C330,222 346,200 366,196 C368,222 352,246 327,258 Z M327,258 C318,238 316,214 326,172 C338,204 336,232 327,258 Z" fill="#4f9d69"/>
      <rect x="96" y="150" width="230" height="16" rx="4" fill="#a97c50"/>
      <rect x="120" y="76" width="92" height="74" fill="#fff8ec"/><path d="M130,138 L156,104 L174,124 L188,110 L202,138 Z" fill="#7fb2d9"/><circle cx="188" cy="94" r="8" fill="#f0ad4e"/>
      <path d="M262,150 V122 H250 C250,96 300,96 300,122 H288 V150 Z" fill="#f0c24e"/></g>
    <g ${LINE} stroke-width="4">
      <rect x="1540" y="64" width="320" height="270" rx="8" fill="#fff8ec"/>
      <rect x="1558" y="82" width="284" height="234" fill="url(#rm-sky)"/>
      <path d="M1558,316 V262 H1600 V228 H1640 V270 H1676 V206 H1722 V250 H1760 V232 H1800 V276 H1842 V316 Z" fill="#b9c9d6" stroke-width="3"/>
      <path d="M1590,140 c10,-22 44,-22 50,-2 c22,-6 34,18 16,28 h-66 c-18,-4 -16,-24 0,-26 Z" fill="#fff" stroke-width="3"/>
      <path d="M1700,82 V316 M1558,196 H1842" stroke-width="5"/>
      <rect x="1526" y="330" width="348" height="18" rx="5" fill="#fff8ec"/></g>
    <rect x="548" y="560" width="824" height="14" rx="7" fill="#000" opacity=".25"/>
    <rect x="540" y="70" width="840" height="478" rx="16" fill="#14161c" stroke="#2b1d24" stroke-width="5"/>
    <circle cx="960" cy="540" r="3" fill="#59e37a"/>
    <g ${LINE} stroke-width="4">
      <path d="M1872,900 C1868,760 1870,640 1880,520" fill="none" stroke-width="6"/>
      <path d="M1880,520 C1840,480 1832,420 1852,380 C1884,420 1892,470 1880,520 Z M1878,620 C1830,610 1800,570 1800,530 C1846,540 1872,574 1878,620 Z M1874,720 C1832,716 1806,688 1802,650 C1844,656 1868,682 1874,720 Z M1880,560 C1900,520 1916,500 1940,492 C1940,530 1916,556 1880,560 Z M1876,670 C1896,640 1912,628 1936,624 C1934,656 1910,674 1876,670 Z" fill="#4f9d69"/></g>
    <g ${LINE} stroke-width="5">
      <path d="M44,1084 V706 C44,640 96,596 168,596 H452 C524,596 576,640 576,706 V1084 Z" fill="#3c8d8a"/>
      <path d="M84,1084 V724 C84,676 122,640 176,640 H444 C498,640 536,676 536,724 V1084 Z" fill="#46a09c" stroke-width="3"/>
      <path d="M1262,1084 V722 C1262,656 1314,612 1386,612 H1724 C1796,612 1848,656 1848,722 V1084 Z" fill="#e0a63a"/>
      <path d="M1302,1084 V740 C1302,692 1340,656 1394,656 H1716 C1770,656 1808,692 1808,740 V1084 Z" fill="#edb64c" stroke-width="3"/></g></svg>`;
  const ROOM_FRONT = `<svg viewBox="0 0 1920 1080" aria-hidden="true"><g ${LINE} stroke-width="5">
    <path d="M-10,1084 V968 C-10,936 14,916 46,916 H92 C124,916 146,936 146,968 V1084 Z" fill="#2f7774"/>
    <path d="M566,1084 V1004 C566,976 588,958 616,958 H648 C676,958 698,976 698,1004 V1084 Z" fill="#2f7774"/>
    <path d="M1236,1084 V1000 C1236,972 1258,954 1286,954 H1322 C1350,954 1372,972 1372,1000 V1084 Z" fill="#c98f2a"/>
    <path d="M1790,1084 V962 C1790,930 1814,910 1846,910 H1886 C1918,910 1940,930 1940,962 V1084 Z" fill="#c98f2a"/>
    <ellipse cx="968" cy="1052" rx="236" ry="44" fill="#8e6540"/>
    <ellipse cx="968" cy="1040" rx="236" ry="44" fill="#c79a6b"/>
    <path d="M872,1006 h54 v40 c0,14 -54,14 -54,0 Z" fill="#fff8ec"/><path d="M926,1014 c22,0 22,26 0,26" fill="none"/>
    <path d="M1016,1000 h54 v40 c0,14 -54,14 -54,0 Z" fill="#d9534f"/><path d="M1070,1008 c22,0 22,26 0,26" fill="none"/></g></svg>`;
  const html = (parent, markup) => { parent.insertAdjacentHTML("beforeend", markup); return parent.lastElementChild; };
  // steam from the mugs on the coffee table, rising with the video
  function roomFront(cam) {
    const s = html(cam, ROOM_FRONT);
    [884, 906, 1032, 1054].forEach((x, k) => {
      const st = S("path", { d: `M${x},1000 c-6,-10 6,-14 0,-24 c-6,-10 6,-14 0,-24`, fill: "none", stroke: "#fff",
        "stroke-width": 4, "stroke-linecap": "round", opacity: 0 }, s);
      anim(st, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 0.7, offset: 0.4 }, { opacity: 0, transform: "translateY(-26px)" }],
        k * 0.6, 2.4, { iter: Infinity, ease: "linear", fill: "forwards" });
    });
  }

  // ── the people ─────────────────────────────────────────────────────────────
  // Each person is an Inkscape drawing, explainer/characters/<id>.svg (inlined as V.characters[id]), with named
  // groups - see explainer/characters/README.md. Drawn seated in a three-quarter view facing +x in a 600x860 box (the
  // person on the right is mirrored). The player never changes the drawing: it wraps the named parts in groups of its
  // own and moves those, shows one of eyes_open / eyes_closed and the hands, and morphs the mouth between
  // mouth_rest, mouth_A ... mouth_H (Preston Blair's set, see explainer.voice.BLAIR) and mouth_smile with GSAP's
  // MorphSVG. Every value is a function of t (noise, blinks and glances are seeded), so the same t gives the same frame.
  const INK = "http://www.inkscape.org/namespaces/inkscape";
  // poses: [upper arm angle, forearm angle] per arm (left, right), in degrees; 0 = hanging down, + = clockwise
  const REST = [[8, -78], [-8, 78]];
  const GESTURE = {
    explain: [null, [-24, -162]],
    count: [null, [-14, -172]],
    point: [null, [-118, -142]],
    open: [[30, 126], [-30, -126]],
    think: [null, [14, -172]],
    wave: [null, [-150, -176]],
    none: [null, null],
  };
  const MOUTHS = ["rest", "A", "B", "C", "D", "E", "F", "G", "H", "smile"];
  const PARTS = ["inner", "tongue", "teeth_low", "teeth", "lips"];
  const BLEND = 0.075;        // a mouth shape morphs into the next over this long (less when the shape is short)
  const SMILE_BLEND = 0.3;    // into and out of a listener's smile

  // seeded randomness: the same person gets the same blinks, glances and idle motion in every render
  function seeded(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let x = Math.imul(a ^ (a >>> 15), 1 | a);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }
  const hash = (s) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  // 2D simplex noise (Gustavson), in -1..1; noise(t * speed, channel) is a smooth wander per channel
  function simplex(rnd) {
    const p = [...Array(256).keys()];
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    const perm = new Uint8Array(512).map((_, i) => p[i & 255]);
    const GR = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
    const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
    const corner = (x, y, g) => {
      let q = 0.5 - x * x - y * y;
      if (q < 0) return 0;
      q *= q;
      return q * q * (GR[g & 7][0] * x + GR[g & 7][1] * y);
    };
    return (x, y) => {
      const s = (x + y) * F2, i = Math.floor(x + s), j = Math.floor(y + s);
      const t = (i + j) * G2, x0 = x - (i - t), y0 = y - (j - t);
      const i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1;
      const ii = i & 255, jj = j & 255;
      return 70 * (corner(x0, y0, perm[ii + perm[jj]]) +
        corner(x0 - i1 + G2, y0 - j1 + G2, perm[ii + i1 + perm[jj + j1]]) +
        corner(x0 - 1 + 2 * G2, y0 - 1 + 2 * G2, perm[ii + 1 + perm[jj + 1]]));
    };
  }
  // blinks every 1.8-5.4 s (now and then a longer stare, or a double blink); each takes 0.2 s: 70 ms closing,
  // 30 ms shut, 100 ms opening
  function blinkTimes(rnd, end) {
    const out = [];
    for (let t = 0.4 + rnd() * 1.8; t < end;) {
      out.push(t);
      if (rnd() < 0.15) { t += 0.3 + rnd() * 0.1; out.push(t); }
      t += 1.8 + rnd() * 3.6 + (rnd() < 0.2 ? rnd() * 2.5 : 0);
    }
    return out;
  }
  function blinkAt(list, t) {
    let b = 0;
    for (const s of list) {
      const d = t - s;
      if (d < 0) break;
      if (d < 0.2) b = Math.max(b, d < 0.07 ? d / 0.07 : d < 0.1 ? 1 : 1 - (d - 0.1) / 0.1);
    }
    return b;
  }
  // small eye movements: a new resting point every 0.5-2 s, reached in 40 ms
  function glanceTimes(rnd, end) {
    const out = [[0, 0, 0]];
    for (let t = 0.5 + rnd(); t < end; t += 0.5 + rnd() * 1.5) out.push([t, (rnd() - 0.5) * 2.4, (rnd() - 0.5) * 1.6]);
    return out;
  }
  function glanceAt(list, t) {
    let k = 0;
    while (k + 1 < list.length && list[k + 1][0] <= t) k++;
    const e = k ? smooth((t - list[k][0]) / 0.04) : 1, a = list[Math.max(0, k - 1)], b = list[k];
    return [mix(a[1], b[1], e), mix(a[2], b[2], e)];
  }

  // the part of a drawing with this Inkscape label (or id)
  function named(root, name) {
    for (const n of root.querySelectorAll("*")) if (n.getAttributeNS(INK, "label") === name) return n;
    return root.querySelector(`[id="${name}"]`);
  }
  // a group of the player's own around a part, to move it without touching the drawing's own transforms
  function wrap(node) {
    if (!node) return null;
    const w = document.createElementNS(NS, "g");
    node.parentNode.insertBefore(w, node);
    w.appendChild(node);
    return w;
  }
  const show = (n, on) => n && (n.style.display = on ? "inline" : "none");
  const styleOf = (n, k) => (n && (n.style.getPropertyValue(k) || n.getAttribute(k))) || "";
  // ids made unique per person (both drawings have "pivot_head", "clip_eye_L", ...), and the references to them
  // (ids: every id in the drawing, as the arms may use a gradient from the body's defs)
  function prefixIds(svg, pre, ids) {
    const fix = (v) => v.replace(/url\(#([^)]+)\)/g, (m, id) => (ids.has(id) ? `url(#${pre}${id})` : m));
    for (const n of svg.querySelectorAll("*")) {
      for (const a of [...n.attributes]) {
        if (a.name === "id") n.id = pre + a.value;
        else if (/href$/.test(a.name) && a.value[0] === "#" && ids.has(a.value.slice(1))) a.value = "#" + pre + a.value.slice(1);
        else if (a.value.includes("url(#")) a.value = fix(a.value);
      }
    }
  }
  function pivot(svg, name, fallback) {
    const n = named(svg, name);
    return n ? [parseFloat(n.getAttribute("cx")), parseFloat(n.getAttribute("cy"))] : fallback;
  }
  function origin(n) {     // where a group's transform puts its origin (Inkscape may write it as a matrix)
    const m = n && n.transform.baseVal.consolidate();
    return m ? { x: m.matrix.e, y: m.matrix.f } : { x: 0, y: 0 };
  }

  function person(p, i, bodyLayer, armLayer) {
    const place = i === 0 ? "translate(170,140)" : "translate(1750,140) scale(-1,1)";
    const body = S("g", { transform: place }, bodyLayer);
    const front = S("g", { transform: place }, armLayer);
    const src = (V.characters || {})[p.id] || Object.values(V.characters || {})[i];
    const svg = new DOMParser().parseFromString(src, "image/svg+xml").documentElement;
    document.adoptNode(svg);
    const headPivot = pivot(svg, "pivot_head", [304, 418]), torsoPivot = pivot(svg, "pivot_torso", [300, 760]);

    // the chair's back behind them (the office's own colours)
    S("rect", { x: 132, y: 372, width: 336, height: 460, rx: 70, fill: "var(--chair)" }, body);
    S("rect", { x: 150, y: 388, width: 300, height: 26, rx: 13, fill: "#fff", opacity: 0.06 }, body);
    const torsoG = S("g", {}, body);
    const defs = svg.querySelector("defs");
    if (defs) torsoG.appendChild(defs);
    const layer = (name, parent) => { const n = named(svg, name); if (n) parent.appendChild(n); return n; };
    const headBack = S("g", {}, torsoG);
    layer("hair_back", headBack);
    layer("body", torsoG);
    const headTurn = S("g", {}, torsoG);
    const head = layer("head", headTurn);
    layer("arms", front);

    // eyes: each one squeezes as it starts to blink, then the closed drawing shows; the pupils look around
    const eyesOpen = named(head, "eyes_open"), eyesClosed = named(head, "eyes_closed");
    const eyes = ["L", "R"].map((side) => {
      const g = wrap(named(head, `eye_${side}`));
      const box = g ? g.getBBox() : { x: 0, y: 0, width: 0, height: 0 };
      return { g, pupil: wrap(named(head, `pupil_${side}`)), cx: box.x + box.width / 2, cy: box.y + box.height / 2 };
    });
    const brows = ["L", "R"].map((side) => {
      const b = wrap(named(head, `brow_${side}`));
      const box = b ? b.getBBox() : { x: 0, y: 0, width: 0, height: 0 };
      return { b, cx: box.x + box.width / 2, cy: box.y + box.height / 2 };
    });

    // the mouth: one live drawing (copies of mouth_rest's parts, the teeth and tongue clipped to the opening) whose
    // paths are morphed between the shapes' parts; the shapes themselves stay hidden
    const box = named(head, "mouth");
    const shapes = {};
    for (const name of MOUTHS) {
      const g = named(box, `mouth_${name}`);
      if (!g) continue;
      shapes[name] = { d: {}, lip: parseFloat(styleOf(named(g, "lips"), "stroke-width")) || 4 };
      for (const part of PARTS) {
        let n = named(g, part);
        if (n && n.tagName !== "path") n = MorphSVGPlugin.convertToPath(n)[0];
        if (n) shapes[name].d[part] = n.getAttribute("d");
      }
      show(g, false);
    }
    // the arms: shoulder and elbow from the drawing (where arm_L / forearm_L sit); the player sets their angles
    const arms = ["L", "R"].map((side) => {
      const upper = named(front, `arm_${side}`), fore = named(front, `forearm_${side}`);
      const sh = origin(upper), el = origin(fore);
      return { upper, fore, sx: sh.x, sy: sh.y, ex: el.x, ey: el.y,
        hands: { relaxed: named(front, `hand_${side}_relaxed`), open: named(front, `hand_${side}_open`) } };
    });

    const rest = named(box, "mouth_rest");
    const restParts = PARTS.map((part) => named(rest, part));
    // only now that every part is found (by label, or else by its id in the file)
    const ids = new Set([...torsoG.querySelectorAll("[id]"), ...front.querySelectorAll("[id]")].map((n) => n.id));
    prefixIds(torsoG, `p${i}-`, ids);
    prefixIds(front, `p${i}-`, ids);
    const live = S("g", {}, box);
    const clipId = `p${i}-mouth-live`;
    const clipPath = S("path", {}, S("clipPath", { id: clipId }, S("defs", {}, live)));
    const parts = {};
    const inside = S("g", { "clip-path": `url(#${clipId})` });
    for (const [k, part] of PARTS.entries()) {
      const from = restParts[k];
      if (!from || !shapes.rest.d[part]) continue;
      const n = from.cloneNode(false);
      n.removeAttribute("id");
      (part === "inner" || part === "lips" ? live : inside).appendChild(n);
      parts[part] = n;
      if (part === "inner") live.appendChild(inside);
    }
    if (!inside.parentNode) live.appendChild(inside);
    if (parts.lips) live.appendChild(parts.lips);

    const rnd = seeded(hash(p.id || p.name || "") + i * 7919);
    return { torsoG, head: headTurn, headBack, headPivot, torsoPivot, eyesOpen, eyesClosed, eyes, brows, shapes, parts,
      clipPath, arms, noise: simplex(rnd), blinks: blinkTimes(rnd, V.duration + 5), glances: glanceTimes(rnd, V.duration + 5),
      morphs: new Map(), track: mouthTrack(i) };
  }

  // how far a forearm turns from one angle to another: of the two ways round, the one that keeps the hand higher
  // (further from hanging down, 0), so it never swings down through the desk on its way into or out of a gesture
  const signed = (a) => ((a % 360) + 540) % 360 - 180;   // an angle as -180..180
  function reach(from, to) {
    const d = signed(to - from), other = d > 0 ? d - 360 : d + 360;
    if (!d) return 0;                                   // staying put is not a full turn
    return Math.abs(signed(from + other / 2)) > Math.abs(signed(from + d / 2)) ? other : d;
  }

  function setArm(a, up, abs, dy, open = false) {
    if (!a.upper) return;
    a.upper.setAttribute("transform", `translate(${a.sx},${a.sy + dy}) rotate(${up})`);
    a.fore.setAttribute("transform", `translate(${a.ex},${a.ey}) rotate(${abs - up})`);
    show(a.hands.relaxed, !open);
    show(a.hands.open, open);
  }

  // ── lip-sync ─────────────────────────────────────────────────────────────
  // One track per person for the whole video: [time, shape, blend]. While they talk, their lines' Preston Blair
  // shapes (from explainer.voice.mouth_track: already early, merged, at least 60 ms each); between, the mouth at rest,
  // or a smile while the other person says something happy (and after their own happy line).
  function mouthTrack(i) {
    const keys = [[0, "rest", 0]];
    LINES.forEach((ln) => {
      const happy = ["happy", "excited"].includes(ln.mood);
      if (ln.speaker === i) {
        for (const [t, shape] of ln.mouth) keys.push([t, shape === "X" ? (ln.mood === "happy" ? "smile" : "rest") : shape, BLEND]);
        if (ln.mood === "happy") keys.push([ln.end + 0.7, "rest", SMILE_BLEND]);
      } else {
        if (happy) keys.push([ln.start + 0.2, "smile", SMILE_BLEND], [ln.end + 0.3, "rest", SMILE_BLEND]);
        // the listener's short reply in the middle of the line ("Right.")
        if (ln.react && ln.react.who === i)
          for (const [t, shape] of ln.react.mouth) keys.push([t, shape === "X" ? (happy ? "smile" : "rest") : shape, BLEND]);
      }
    });
    keys.sort((a, b) => a[0] - b[0]);
    // a blend never runs past the next shape's start: each shape is fully reached before the next begins
    keys.forEach((k, n) => { if (n + 1 < keys.length) k[2] = Math.min(k[2], 0.7 * (keys[n + 1][0] - k[0])); });
    return keys;
  }
  // the morph between two shapes' versions of one part at k (0..1). MorphSVG matches the two paths once per pair
  // (normalizeStrings: the same number of points, the start points lined up); the in-between is then MorphSVG's own
  // linear blend of those points, computed here - no running tweens, so a frame depends on t alone
  const NUM = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
  function morphPart(P, part, a, b, k) {
    const da = (P.shapes[a] || P.shapes.rest).d[part], db = (P.shapes[b] || P.shapes.rest).d[part];
    if (!da || !db || da === db || k >= 1) return db || da;
    if (k <= 0) return da;
    const key = `${part}:${a}>${b}`;
    let m = P.morphs.get(key);
    if (!m) {
      const count = (d) => (d.match(/[a-df-z]/gi) || []).length;
      const [na, nb] = MorphSVGPlugin.normalizeStrings(da, db, { shapeIndex: count(da) === count(db) ? 0 : "auto", map: "size" });
      const xa = na.match(NUM) || [], xb = nb.match(NUM) || [];
      m = xa.length === xb.length ? { cmds: na.split(NUM), xa: xa.map(Number), xb: xb.map(Number) } : { cmds: null };
      P.morphs.set(key, m);
    }
    if (!m.cmds) return k < 0.5 ? da : db;
    let out = m.cmds[0];
    for (let n = 0; n < m.xa.length; n++) out += +(m.xa[n] + (m.xb[n] - m.xa[n]) * k).toFixed(2) + m.cmds[n + 1];
    return out;
  }
  function drawMouth(P, t) {
    const keys = P.track;
    let lo = 0, hi = keys.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (keys[mid][0] <= t) lo = mid; else hi = mid - 1; }
    const [t0, b, blend] = keys[lo];
    const a = lo ? keys[lo - 1][1] : b;
    const k = blend > 0 ? smooth((t - t0) / blend) : 1;
    for (const [part, n] of Object.entries(P.parts)) n.setAttribute("d", morphPart(P, part, a, b, k));
    if (P.parts.inner) P.clipPath.setAttribute("d", P.parts.inner.getAttribute("d"));
    if (P.parts.lips) {
      const wa = (P.shapes[a] || P.shapes.rest).lip, wb = (P.shapes[b] || P.shapes.rest).lip;
      P.parts.lips.style.strokeWidth = mix(wa, wb, k);
    }
  }

  // what each person does at time t
  function animatePerson(P, i, t) {
    const other = 1 - i;
    const n = P.noise;
    let cur = null;
    for (const ln of LINES) if (ln.start - 0.25 <= t) cur = ln;
    const mine = LINES.filter((ln) => ln.speaker === i && t >= ln.start - 0.3 && t <= ln.end + 0.7)[0];
    const speaking = cur && cur.speaker === i && t >= cur.start - 0.05 && t <= cur.end + 0.08;

    // idle: breathing (a slow rise and fall whose pace wanders), the shoulders shifting, the head swaying
    const breath = Math.sin(t * 2 * Math.PI / 4.1 + 1.4 * n(t * 0.07, 0.5));
    const shoulder = [1.2 * n(t * 0.31, 3.5), 1.2 * n(t * 0.29, 4.5)];

    // arms: rest, or the line's gesture eased in after it starts and out after it ends
    const w = mine ? smooth((t - mine.start + 0.1) / 0.5) * smooth((mine.end + 0.5 - t) / 0.5) : 0;
    const g = (mine && GESTURE[mine.gesture]) || GESTURE.none;
    [0, 1].forEach((side) => {
      const target = g[side] || REST[side];
      let up = mix(REST[side][0], target[0], w), abs = REST[side][1] + reach(REST[side][1], target[1]) * w;
      if (g[side] && mine) {
        const beat = mine.beats.reduce((s, b) => s + Math.exp(-(((t - b + 0.15) / 0.18) ** 2)), 0);
        const wobble = mine.gesture === "wave" ? 16 * Math.sin(t * 9) : mine.gesture === "point" ? 2 * Math.sin(t * 2) : 9 * Math.sin(t * 3.1 + side) + 10 * beat;
        abs += wobble * w * (side ? 1 : -1);
      }
      up += shoulder[side] * (side ? -1 : 1);
      setArm(P.arms[side], up, abs, -1.6 * breath + 1.5 * shoulder[side],
        !!g[side] && w > 0.45 && ["explain", "open", "count", "wave"].includes(mine.gesture));
    });

    // head: talking sways and nods on the beats; the listener tilts towards the speaker and nods now and then
    let tilt = 0;
    if (speaking) {
      tilt = 2.2 * Math.sin(t * 2.3 + i * 1.7) + cur.beats.reduce((s, b, k) => s + (k % 2 ? 0 : 3.5 * Math.exp(-(((t - b - 0.05) / 0.16) ** 2))), 0);
    } else if (cur && cur.speaker === other) {
      tilt = 3 * smooth((t - cur.start) / 0.6) + cur.beats.reduce((s, b, k) => s + (cur.words.length > 8 && k % 3 === 1 ? 4.5 * Math.exp(-(((t - b - 0.25) / 0.2) ** 2)) : 0), 0);
      if (cur.react && cur.react.who === i) tilt += 5 * Math.exp(-(((t - cur.react.start - 0.12) / 0.2) ** 2));   // a nod with the reply
    }
    tilt += 1.8 * n(t * 0.22, 1.5);
    const [hx, hy] = P.headPivot;
    const turn = `translate(${1.6 * n(t * 0.18, 2.5)} ${0.9 * n(t * 0.2, 5.5) - 0.7 * breath}) rotate(${tilt} ${hx} ${hy})`;
    P.head.setAttribute("transform", turn);
    P.headBack.setAttribute("transform", turn);
    const lean = (cur && t >= cur.start - 0.3 ? (cur.speaker === other ? 1.6 : 0.8) * smooth((t - cur.start + 0.3) / 0.8) : 0) + 0.5 * n(t * 0.12, 6.5);
    const [px, py] = P.torsoPivot;
    P.torsoG.setAttribute("transform", `translate(0 ${-1.4 * breath}) rotate(${lean} ${px} ${py}) ` +
      `translate(${px} ${py}) scale(1 ${1 + 0.004 * breath}) translate(${-px} ${-py})`);

    // eyes: at the other person; at the wall screen when it changes (or while pointing at it); small glances; blinks
    let look = [6, 0];
    const sc = LINES.filter((ln) => ln.screen && t >= ln.screen.at && t <= ln.screen.at + 1.3)[0];
    if (sc || (mine && mine.gesture === "point" && w > 0.5)) look = [7, -7];
    if (mine && mine.gesture === "think" && w > 0.5) look = [3, -9];
    const [gx, gy] = glanceAt(P.glances, t);
    const blink = blinkAt(P.blinks, t);
    show(P.eyesOpen, blink < 0.6);
    show(P.eyesClosed, blink >= 0.6);
    P.eyes.forEach((e) => {
      if (!e.g) return;
      e.g.setAttribute("transform", `translate(${e.cx} ${e.cy}) scale(1 ${1 - 1.2 * Math.min(blink, 0.6)}) translate(${-e.cx} ${-e.cy})`);
      if (e.pupil) e.pupil.setAttribute("transform", `translate(${(look[0] + gx) * 0.5} ${(look[1] + gy) * 0.5})`);
    });

    // brows: raised for questions and curiosity, knitted for concern; a little lift as they talk
    const line = mine || (cur && cur.speaker === i ? cur : null);
    const mood = line ? line.mood : "neutral";
    const ask = line && /\?\s*$/.test(line.say) ? 1 : 0;
    const lift = (mood === "curious" ? 7 : mood === "excited" || mood === "happy" ? 4 : 0) + ask * 6;
    const raise = lift * 0.7 * (line ? smooth((t - line.start + 0.2) / 0.4) : 0) + (speaking ? 0.8 + 0.8 * n(t * 0.9, 7.5) : 0);
    P.brows.forEach((br, k) => {
      if (!br.b) return;
      const knit = mood === "concerned" ? (k === 0 ? 8 : -8) : 0;
      br.b.setAttribute("transform", `translate(0 ${-raise}) rotate(${knit * 0.7} ${br.cx} ${br.cy})`);
    });

    drawMouth(P, t);
  }

  // ── the seated pair: cut-out puppets traced from a picture (explainer/characters/ethan.svg, maya.svg, built by the
  // project in build/Characters.zip). Each drawing keeps the picture's own coordinates (2x of 1024 x 576) and is placed
  // in an armchair at 0.66. Found by id after the drawing's prefix (e1_, m1_): the whole person (all, from the seat),
  // the head (with the eyes, brows and mouth inside it), Ethan's forearms or Maya's clasped hands, each about its
  // pivot_* in the hidden rig. The torso never moves. Every value is a smooth function of t - slow sines, seeded
  // noise and eased envelopes - with nothing stepped on single mouth shapes, so nobody shakes.
  const SEAT = 0.66;
  const SEAT_AT = { left: [30, 320], right: [1290, 320] };
  // how far each part may go before the painted-in areas behind it show (the drawing's README)
  const LIMITS = { head: [-5, 5], nod: [-4, 8], lean: [-3, 3], forearm_R: [-32, 45], forearm_L: [-28, 22], hands: [-44, 12],
    hands_tilt: [-4, 4] };
  // a soft limit: the same as the value well inside the range, easing into its ends instead of stopping dead
  const soft = (v, [lo, hi]) => { const m = (lo + hi) / 2, h = (hi - lo) / 2; return m + h * Math.tanh((v - m) / h); };
  // the gestures of explainer.dialogue (explain, count, point, open, think, wave), as poses over time; s = t in seconds
  const ARM_MOVES = {
    explain: (s) => ({ forearm_R: -10 + 12 * Math.sin(s * 1.9), forearm_L: -3 * Math.sin(s * 1.3), head: 1.4 * Math.sin(s * 1.2) }),
    count: (s) => ({ forearm_R: -12 + 9 * Math.sin(s * 2.8), forearm_L: -6, nod: 1 }),
    point: () => ({ forearm_R: -27, head: -2, lean: -0.8 }),
    open: (s) => ({ forearm_R: -24 + 3 * Math.sin(s * 1.5), forearm_L: -18, head: 2, lean: 1.2 }),
    think: () => ({ forearm_R: 30, forearm_L: -16, head: -3.5, nod: -3, lean: -1.2 }),
    wave: (s) => ({ forearm_R: -20 + 9 * Math.sin(s * 6), forearm_L: -10, head: 2 }),
    none: (s) => ({ forearm_R: -5 + 5 * Math.sin(s * 1.6) }),
  };
  const HAND_MOVES = {
    explain: (s) => ({ hands: -20 + 8 * Math.sin(s * 2.1), hands_tilt: 2.5 * Math.sin(s * 1.6), head: -1.4 }),
    count: (s) => ({ hands: -24 + 9 * Math.sin(s * 2.8), nod: -1 }),
    point: (s) => ({ hands: -28 + 3 * Math.sin(s * 1.5), head: 2.4, lean: -0.8 }),
    open: (s) => ({ hands: -30 + 4 * Math.sin(s * 1.4), hands_tilt: 2, head: 2, lean: 1 }),
    think: () => ({ hands: -40, hands_tilt: -3, head: -3, nod: -3, lean: 1.2 }),
    wave: (s) => ({ hands: -32 + 7 * Math.sin(s * 6), hands_tilt: 3 * Math.sin(s * 6) }),
    none: (s) => ({ hands: -8 + 4 * Math.sin(s * 1.6) }),
  };
  const bump = (t, at, width) => Math.exp(-(((t - at) / width) ** 2));

  function seated(c, i, layer) {
    const svg = new DOMParser().parseFromString(V.characters[c.id], "image/svg+xml").documentElement;
    const [vx, vy, vw] = (svg.getAttribute("viewBox") || "0 0 2048 1152").split(/[\s,]+/).map(Number);
    const g = S("g", {}, layer);
    for (const n of [...svg.childNodes]) if (n.nodeName !== "title") g.appendChild(document.importNode(n, true));
    const all = [...g.querySelectorAll("[id]")].find((n) => /(^|_)all$/.test(n.id)) || g;
    const pre = all === g ? "" : all.id.slice(0, -3);      // the drawing's own prefix (e1_all -> e1_)
    const part = (name) => g.querySelector(`[id="${pre}${name}"]`);
    const pivot = (name, fb) => { const n = part("pivot_" + name); return n ? [+n.getAttribute("cx"), +n.getAttribute("cy")] : fb; };
    const head = pivot("head", [vx + vw / 2, 480]);
    c.side = head[0] < 1024 ? "left" : "right";             // which armchair: the drawing faces the other person
    const [x, y] = SEAT_AT[c.side];
    g.setAttribute("transform", `translate(${x - vx * SEAT} ${y - vy * SEAT}) scale(${SEAT})`);

    // the mouth: every shape in the drawing is its own smile scaled like a jaw hinged under the top lip, so one copy
    // (mouth_rest's) is shown and its scale glides between the shapes' scales - the jaw opens and closes smoothly
    const jaw = {};
    let live = null, hinge = [0, 0];
    for (const m of MOUTHS) {
      const s = part(`mouth_${m}`);
      if (!s) continue;
      const inner = s.querySelector("g");
      const k = ((inner && inner.getAttribute("transform")) || "").match(/translate\(([-\d.]+)[ ,]+([-\d.]+)\)\s*scale\(([-\d.]+)[ ,]+([-\d.]+)\)/);
      jaw[m] = k ? [+k[3], +k[4]] : [1, 1];
      if (m === "rest") { live = inner; if (k) hinge = [+k[1], +k[2]]; }
      show(s, m === "rest");
    }
    const eyes = ["L", "R"].map((side) => {
      const e = part(`eye_${side}`), b = e ? e.getBBox() : { x: 0, y: 0, width: 0, height: 0 };
      return { e, pupil: part(`pupil_${side}`), cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
    });
    const rnd = seeded(hash(c.id || c.name || "") + i * 7919);
    const hands = part("hands");
    return { all, fx: vx + vw / 2, face: c.side === "left" ? 1 : -1, head: part("head"), headPivot: head,
      arms: ["forearm_L", "forearm_R"].map((n) => ({ n, g: part(n), p: pivot(n, [0, 0]) })).filter((a) => a.g),
      hands, handsPivot: pivot("hands", [0, 0]), moves: hands ? HAND_MOVES : ARM_MOVES,
      limits: { ...LIMITS, head: hands ? [-3.5, 3.5] : LIMITS.head },
      eyesOpen: part("eyes_open"), eyesClosed: part("eyes_closed"), eyes, brows: ["L", "R"].map((s) => part(`brow_${s}`)),
      live, hinge, jaw, said: saidBy(i), noise: simplex(rnd), blinks: blinkTimes(rnd, V.duration + 5),
      glances: glanceTimes(rnd, V.duration + 5) };
  }
  // what a person says through the video: their lines and their short replies ("Right.") in the other's lines,
  // each with its mouth shapes, as [start, end, [[t, shape], ...]]
  function saidBy(i) {
    const out = [];
    LINES.forEach((ln) => {
      if (ln.speaker === i && ln.mouth) out.push([ln.start, ln.end, ln.mouth]);
      if (ln.react && ln.react.who === i && ln.react.mouth) out.push([ln.react.start, ln.react.end, ln.react.mouth]);
    });
    return out;
  }
  // the jaw at t: the shape's [width, height] scale, averaged over a few milliseconds round t (a Gaussian, 24 ms), so
  // shapes flow into each other the way a real jaw moves; the listener's smile eased in and out over 0.3 s
  function jawAt(P, t) {
    const shapeAt = (u) => {
      for (const [a, b, keys] of P.said) {
        if (u < a - 0.1 || u > b + 0.1) continue;
        let k = -1;
        for (let n = 0; n < keys.length && keys[n][0] <= u; n++) k = n;
        const s = k < 0 || keys[k][1] === "X" ? "rest" : keys[k][1];
        return P.jaw[s] || P.jaw.rest;
      }
      return P.jaw.rest;
    };
    let w = 0, sx = 0, sy = 0;
    for (let d = -48; d <= 48; d += 12) {
      const k = Math.exp(-((d / 24) ** 2)), [x, y] = shapeAt(t + d / 1000);
      w += k; sx += k * x; sy += k * y;
    }
    const talk = P.said.reduce((m, [a, b]) => Math.max(m, smooth((t - a + 0.3) / 0.3) * smooth((b + 0.4 - t) / 0.3)), 0);
    return [mix(1, sx / w, talk), mix(1, sy / w, talk)];
  }

  function animateSeated(P, i, t) {
    const n = P.noise;
    // how much each of their lines is on: eased in before it starts, out after it ends; summed, so two lines in a
    // row hand over without a jump
    const mineW = LINES.map((ln) => (ln.speaker === i ? smooth((t - ln.start + 0.35) / 0.6) * smooth((ln.end + 0.75 - t) / 0.6) : 0));
    const talk = Math.min(1, mineW.reduce((a, b) => a + b, 0));
    const pose = { head: 1.1 * n(t * 0.15, 1.5), nod: 0.9 * n(t * 0.19, 2.5), lean: 0.35 * n(t * 0.1, 3.5),
      forearm_R: 2 * n(t * 0.17, 4.5), forearm_L: 1.5 * n(t * 0.13, 5.5), hands: 2.5 * n(t * 0.16, 6.5), hands_tilt: 0.8 * n(t * 0.14, 7.5) };
    const add = (p, w) => { for (const k in p) pose[k] += p[k] * w; };
    LINES.forEach((ln, k) => {
      const w = mineW[k];
      if (w <= 0) return;
      add((P.moves[ln.gesture] || P.moves.none)(t + k * 1.7), w);
      // the stressed ends of phrases: a small nod down and the hands with it
      const beat = ln.beats.reduce((s, b) => s + bump(t, b - 0.12, 0.2), 0);
      add({ nod: 3.2 * beat, forearm_R: 8 * beat, hands: -7 * beat }, w);
      add({ head: 1.5 * Math.sin(t * 1.7 + i) }, w);
    });
    // listening: turned a little towards the speaker, a nod now and then on their phrase ends, and with a reply;
    // before a line they think about first, the thinking pose (with the thought bubble)
    LINES.forEach((ln) => {
      if (ln.speaker === i) {
        if (ln.gesture === "think") add(P.moves.think(t), smooth((t - ln.start + THINK) / 0.4) * (1 - smooth((t - ln.start + 0.1) / 0.5)));
        return;
      }
      const on = smooth((t - ln.start + 0.2) / 0.6) * smooth((ln.end + 0.4 - t) / 0.6);
      if (on <= 0) return;
      add({ head: 1.8 }, on);
      add({ nod: ln.beats.reduce((s, b, k) => s + (k % 2 ? 0 : 5 * bump(t, b + 0.2, 0.22)), 0) }, on);
      if (ln.react && ln.react.who === i) add({ nod: 6 * bump(t, ln.react.start + 0.1, 0.22) }, 1);
    });
    const L = P.limits;
    for (const k in pose) pose[k] = soft(pose[k], L[k]);

    const [hx, hy] = P.headPivot;
    if (P.head) P.head.setAttribute("transform", `translate(0 ${pose.nod.toFixed(2)}) rotate(${(pose.head * P.face).toFixed(3)} ${hx} ${hy})`);
    for (const a of P.arms) a.g.setAttribute("transform", `rotate(${pose[a.n].toFixed(3)} ${a.p[0]} ${a.p[1]})`);
    if (P.hands) P.hands.setAttribute("transform", `translate(0 ${pose.hands.toFixed(2)}) rotate(${pose.hands_tilt.toFixed(3)} ${P.handsPivot[0]} ${P.handsPivot[1]})`);
    // the whole person from the seat: a slow breath and a lean towards the other person while talking
    const breath = 1 + 0.003 * Math.sin(t * 2 * Math.PI / 4.2 + i * 2 + 0.6 * n(t * 0.07, 8.5));
    const lean = P.face * (pose.lean + 0.8 * talk);
    P.all.setAttribute("transform", `rotate(${lean.toFixed(3)} ${P.fx} 1152) translate(${P.fx} 1152) scale(1 ${breath.toFixed(5)}) translate(${-P.fx} -1152)`);

    // eyes: blinks (squeezing shut, then the closed drawing), small glances, up at the screen when it changes
    const blink = blinkAt(P.blinks, t);
    show(P.eyesOpen, blink < 0.6);
    show(P.eyesClosed, blink >= 0.6);
    const sc = LINES.some((ln) => ln.screen && t >= ln.screen.at && t <= ln.screen.at + 1.2);
    const [gx, gy] = glanceAt(P.glances, t);
    P.eyes.forEach((e) => {
      if (!e.e) return;
      e.e.setAttribute("transform", `translate(${e.cx} ${e.cy}) scale(1 ${(1 - 1.2 * Math.min(blink, 0.6)).toFixed(3)}) translate(${-e.cx} ${-e.cy})`);
      if (e.pupil) e.pupil.setAttribute("transform", `translate(${(gx * 1.4 + (sc ? 2 * P.face : 0)).toFixed(2)} ${(gy * 1.4 - (sc ? 4 : 0)).toFixed(2)})`);
    });
    // brows: up for a question or curiosity, a little lift while talking
    const line = LINES.find((ln, k) => mineW[k] > 0);
    const ask = line && (/\?\s*$/.test(line.say) || line.mood === "curious") ? 7 : line && ["happy", "excited"].includes(line.mood) ? 4 : 0;
    const raise = ask * (line ? smooth((t - line.start + 0.2) / 0.4) * smooth((line.end + 0.3 - t) / 0.4) : 0) + 1.5 * talk * (0.5 + 0.5 * n(t * 0.8, 9.5));
    P.brows.forEach((b) => b && b.setAttribute("transform", `translate(0 ${(-raise).toFixed(2)})`));

    const [sx, sy] = jawAt(P, t);
    if (P.live) P.live.setAttribute("transform", `translate(${P.hinge[0]} ${P.hinge[1]}) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(${-P.hinge[0]} ${-P.hinge[1]})`);
  }

  // ── a thought bubble over the one who thinks before they speak (lines with the "think" gesture): dots that bounce
  // while the other person finishes, then a light bulb, gone as they start talking
  const THINK = 1.7;           // seconds before the line
  const CLOUD = '<path d="M70,128 C28,128 14,92 36,70 C22,36 64,12 96,26 C116,2 170,2 190,24 C222,8 272,22 272,58 C312,62 320,112 284,124 C276,146 232,152 214,136 C192,154 132,154 114,134 C104,140 84,138 70,128 Z"/><circle cx="236" cy="162" r="13"/><circle cx="258" cy="184" r="7"/>';
  const BULB = '<svg viewBox="0 0 44 44"><path d="M22 4c-8 0-14 6-14 13 0 5 3 8 5 11 1 2 2 3 2 5h14c0-2 1-3 2-5 2-3 5-6 5-11 0-7-6-13-14-13z" fill="#ffd166" stroke="#2b1d24" stroke-width="3" stroke-linejoin="round"/><path d="M16 37h12M18 41h8" stroke="#2b1d24" stroke-width="3" stroke-linecap="round"/></svg>';
  function bubbles(cam) {
    V.cast.forEach((c, i) => {
      const times = LINES.filter((ln) => ln.speaker === i && ln.gesture === "think").map((ln) => ln.start);
      if (!times.length) return;
      const left = c.side === "left";
      const b = el("div", "bubble", cam);
      Object.assign(b.style, { left: left ? "60px" : "1390px", top: left ? "92px" : "100px", transformOrigin: left ? "72% 100%" : "28% 100%" });
      b.innerHTML = `<svg viewBox="0 0 330 190"><g fill="#fff" stroke="#2b1d24" stroke-width="5" stroke-linejoin="round"${left ? "" : ' transform="translate(330 0) scale(-1 1)"'}>${CLOUD}</g></svg>` +
        `<div class="txt"><div class="dots"><b></b><b></b><b></b></div><div class="idea">${BULB}</div></div>`;
      const dots = b.querySelector(".dots"), idea = b.querySelector(".idea"), dot = [...dots.children];
      TICKS.push((t) => {
        const at = times.find((s) => t >= s - THINK - 0.2 && t <= s + 0.4);
        const v = at == null ? 0 : smooth((t - at + THINK) / 0.3) * (1 - smooth((t - at + 0.05) / 0.3));
        b.style.opacity = Math.min(1, v * 1.6).toFixed(3);
        b.style.transform = `scale(${(0.35 + 0.65 * v + 0.12 * Math.sin(v * Math.PI)).toFixed(3)})`;
        if (at == null) return;
        const lit = t >= at - THINK * 0.42;
        dots.style.display = lit ? "none" : "flex";
        idea.style.display = lit ? "flex" : "none";
        if (lit) idea.style.transform = `scale(${(0.6 + 0.4 * smooth((t - at + THINK * 0.42) / 0.25)).toFixed(3)})`;
        else dot.forEach((d, k) => { const s = Math.max(0, Math.sin(t * 6.7 - k * 0.9)); d.style.transform = `translateY(${(-12 * s).toFixed(1)}px)`; d.style.opacity = (0.35 + 0.65 * s).toFixed(2); });
      });
    });
  }

  // ── subtitles in the room: the words said, a phrase at a time, with the speaker's name
  function subtitles(stage) {
    const bar = el("div", "over sub", stage), who = el("span", "who", bar), say = el("span", "say", bar);
    const chunks = [];
    LINES.forEach((ln) => {
      let cur = [];
      const words = ln.words || [];
      words.forEach((w, k) => {
        cur.push(w);
        if (cur.length >= 9 || /[.?!;:]$/.test(w.word) || (cur.length >= 6 && /,$/.test(w.word)) || k === words.length - 1) {
          chunks.push({ ln, a: cur[0].start - 0.12, text: cur.map((x) => x.word).join(" ") });
          cur = [];
        }
      });
    });
    chunks.forEach((c, k) => { const nx = chunks[k + 1]; c.b = nx && nx.ln === c.ln ? nx.a : c.ln.end + 0.35; });
    const from = LINES[0].start + (V.explain_html ? 0 : 1.4);          // after the title card
    let shown = null;
    TICKS.push((t) => {
      const c = t >= from ? chunks.find((x) => t >= x.a && t < x.b) : null;
      if (c !== shown) {
        shown = c;
        if (c) {
          const s = V.cast[c.ln.speaker];
          who.textContent = s.name;
          who.className = "who " + (s.side || "left");
          say.textContent = c.text;
        }
      }
      bar.style.opacity = c ? "1" : "0";
    });
  }

  // ── the desk (in front of the people's bodies, behind their arms) ──────────
  function desk(layer) {
    S("rect", { x: 90, y: 786, width: 1740, height: 70, rx: 14, fill: "var(--desk1)" }, layer);
    S("rect", { x: 110, y: 842, width: 1700, height: 260, fill: "var(--desk2)" }, layer);
    S("rect", { x: 90, y: 786, width: 1740, height: 8, rx: 4, fill: "#fff", opacity: 0.18 }, layer);
    // a laptop in front of the expert (its back to us)
    S("path", { d: "M1146,800 L1170,660 L1386,660 L1362,800 Z", fill: "#cbd5e1" }, layer);
    S("circle", { cx: 1268, cy: 728, r: 14, fill: "#f8fafc" }, layer);
    S("rect", { x: 1126, y: 798, width: 256, height: 12, rx: 5, fill: "#94a3b8" }, layer);
    // two mugs with steam, and a notebook
    [[742, "var(--accent)"], [1508, "var(--accent2)"]].forEach(([mx, c], k) => {
      S("path", { d: `M${mx - 34},742 L${mx + 30},742 L${mx + 26},806 L${mx - 30},806 Z`, fill: c }, layer);
      S("path", { d: `M${mx + 28},756 C${mx + 56},756 ${mx + 56},790 ${mx + 26},790`, fill: "none", stroke: c, "stroke-width": 8 }, layer);
      [-12, 10].forEach((dx, j) => {
        const st = S("path", { d: `M${mx + dx},730 C${mx + dx - 12},712 ${mx + dx + 12},696 ${mx + dx},678`, fill: "none",
          stroke: "#fff", "stroke-width": 5, "stroke-linecap": "round", opacity: 0 }, layer);
        anim(st, [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 0.55, offset: 0.4 }, { opacity: 0, transform: "translateY(-30px)" }],
          k * 0.7 + j * 1.1, 2.4, { iter: Infinity, ease: "linear", fill: "forwards" });
      });
    });
    S("rect", { x: 520, y: 776, width: 150, height: 26, rx: 5, fill: "#f8fafc", transform: "rotate(-4 595 789)" }, layer);
    S("rect", { x: 528, y: 772, width: 132, height: 8, rx: 3, fill: "var(--accent2)", opacity: 0.6, transform: "rotate(-4 595 789)" }, layer);
  }

  // ── the wall screen's slides ───────────────────────────────────────────────
  // kinds: points (a list with icons), steps (a process), compare (before / after), stat (one big figure), chart
  // (the line's figures as bars). A script without kinds (written before them) gets steps for a titled process and
  // stat for a figure alone; points without an icon get one guessed from their words.
  const GUESS = [[/secur|safe|protect|complian|risk/i, "shield"], [/fast|quick|speed|instant|second/i, "speed"],
    [/time|hour|day|week|minute|schedul/i, "clock"], [/team|people|user|customer|client|colleague|staff/i, "people"],
    [/cost|price|free|budget|sav|money|pay|spend/i, "tag"], [/\bai\b|model|agent|automat|robot|gpt/i, "robot"],
    [/data|chart|report|metric|analy|dashboard|growth/i, "chart"], [/voice|talk|chat|conversation|speak|narrat/i, "chat"],
    [/doc|script|text|write|word|pdf/i, "document"], [/cloud|online|web|internet/i, "cloud"],
    [/code|develop|api|engineer|build/i, "code"], [/brand|logo|design|style|look/i, "star"], [/idea|smart|insight/i, "bulb"],
    [/global|world|language|country/i, "globe"], [/sync|integrat|connect|link/i, "link"], [/lock|private|access|login/i, "lock"],
    [/video|film|render|animat|slide|deck|layer/i, "layers"], [/setting|config|custom|option/i, "settings"],
    [/search|find|discover/i, "search"], [/mail|email|send/i, "mail"], [/check|review|approv|quality|test/i, "check"]];
  const iconOf = (p) => String.fromCodePoint(ICON[p.icon] || ICON[(GUESS.find(([re]) => re.test(p.text)) || [])[1]] ||
    ICON.check || 0xE73E);
  function kindOf(sc) {
    if (sc.kind && sc.kind !== "points") return sc.kind;
    if (!sc.kind && sc.value && !sc.points.length) return "stat";
    if (!sc.kind && sc.points.length >= 2 && /\b(steps?|how it works|process|flow|workflow|pipeline)\b/i.test(sc.title || "")) return "steps";
    return "points";
  }
  function screen(cam) {
    const tv = el("div", "tv", cam);
    tv.style.position = "absolute";
    const shows = LINES.filter((ln) => ln.screen);
    const splash = el("div", "slide splash" + (V.logo ? " brand" : ""), tv);
    if (V.logo) { const i = el("img", "", splash); i.src = V.logo; i.alt = ""; }
    else el("div", "logo", splash, ((V.brand_name || V.app_name || V.title || "•").trim()[0] || "•").toUpperCase());
    // the hosted explainer: only the company here (the topic's name comes up after "Let's get started")
    if (!V.explain_html || !V.logo) el("div", "ttl", splash, V.explain_html ? V.brand_name || "" : V.app_name || V.title);
    if (shows.length) fadeOut(splash, shows[0].screen.at, 0.4);
    shows.forEach((ln, k) => {
      const sc = ln.screen;
      const kind = kindOf(sc);
      const slide = el("div", "slide" + (["steps", "compare", "chart"].includes(kind) ? " top" : ""), tv);
      if (kind === "steps") {
        if (sc.title) el("div", "ttl sm", slide, sc.title);
        const row = el("div", "steps", slide);
        sc.points.slice(0, 4).forEach((p, n) => {
          if (n) anim(el("i", "", el("div", "link", row)), [{ transform: "scaleX(0)" }, { transform: "none" }], p.at - 0.4, 0.45);
          const st = el("div", "step", row);
          const badge = el("div", "badge", st);
          el("i", "ic", badge, iconOf(p));
          el("b", "", badge, String(n + 1));
          el("div", "lbl", st, p.text);
          pop(st, p.at, 0.55);
        });
      } else if (kind === "compare") {
        if (sc.title) el("div", "ttl sm", slide, sc.title);
        const cols = el("div", "cmp", slide);
        ["before", "after"].forEach((side) => {
          const mine = sc.points.filter((p) => (p.side || "after") === side);
          const col = el("div", "col " + side, cols);
          el("div", "hd", col, sc[side] || (side === "before" ? "Before" : "After"));
          mine.forEach((p) => {
            const row = el("div", "row", col);
            el("i", "ic", row, String.fromCodePoint(side === "before" ? 0xE711 : ICON.check || 0xE73E));
            el("span", "", row, p.text);
            rise(row, p.at, 0.45, 12);
          });
          rise(col, Math.min(sc.at + 0.4 + (side === "after" ? 0.25 : 0), ...mine.map((p) => p.at - 0.2)), 0.5, 10);
        });
      } else if (kind === "stat") {
        const box = el("div", "stat", slide);
        const pct = parseFloat(String(sc.value).replace(/[^\d.]/g, ""));
        if (/%/.test(sc.value) && pct > 0 && pct <= 100) {      // a ring that fills to the percentage
          const ring = S("svg", { viewBox: "0 0 120 120", class: "ring" }, box);
          const C = 2 * Math.PI * 52;
          S("circle", { cx: 60, cy: 60, r: 52, fill: "none", stroke: "rgba(255,255,255,.12)", "stroke-width": 12 }, ring);
          const arc = S("circle", { cx: 60, cy: 60, r: 52, fill: "none", stroke: "var(--accent)", "stroke-width": 12,
            "stroke-linecap": "round", "stroke-dasharray": C.toFixed(1) }, ring);
          anim(arc, [{ strokeDashoffset: C }, { strokeDashoffset: C * (1 - pct / 100) }], sc.at + 0.3, 1.2);
        }
        const txt = el("div", "", box);
        countUp(el("div", "val", txt), sc.value, sc.at + 0.3, 1.2);
        if (sc.title) el("div", "lbl", txt, sc.title);
        rise(box, sc.at + 0.15, 0.5, 14);
      } else if (kind === "chart") {
        if (sc.title) el("div", "ttl sm", slide, sc.title);
        const bars = el("div", "bars", slide);
        const num = (v) => parseFloat(String(v).replace(/,/g, "").replace(/[^\d.]/g, "")) || 0;
        const top = Math.max(...sc.points.map((p) => num(p.value)), 1);
        sc.points.forEach((p) => {
          const r = el("div", "bar", bars);
          el("div", "", r, p.text);
          const fill = el("i", "", el("div", "track", r));
          fill.style.width = (100 * num(p.value) / top).toFixed(1) + "%";
          anim(fill, [{ transform: "scaleX(0)" }, { transform: "none" }], p.at, 0.9);
          countUp(el("b", "v", r), p.value, p.at, 0.9);
          rise(r, p.at - 0.25, 0.35, 8);
        });
      } else {
        if (sc.title) el("div", "ttl", slide, sc.title);
        if (sc.value) countUp(el("div", "val", slide), sc.value, sc.at + 0.3, 1.2);
        if (sc.points.length) {
          const pts = el("div", "pts", slide);
          sc.points.forEach((p) => {
            const row = el("div", "pt", pts);
            el("i", "ic dot", row, iconOf(p));
            el("span", "", row, p.text);
            rise(row, p.at, 0.5, 18);
          });
        }
      }
      anim(slide, [{ opacity: 0, transform: "translateX(40px)" }, { opacity: 1, transform: "none" }], sc.at, 0.55);
      const next = shows[k + 1];
      if (next) anim(slide, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(-40px)" }], next.screen.at - 0.1, 0.4,
        { fill: "forwards" });
    });
    el("div", "glare", tv);
  }

  // ── the camera: establishing shot, then gentle moves - a little closer and a little towards the speaker, or up
  // to the screen when it changes. Never so close that either person leaves the frame; every move a glide, no cuts.
  const HEAD = [[470, 440], [1450, 440]];
  const ROOM_HEAD = { left: 360, right: 1560 };     // the seated pair's heads in the room
  const ZOOM = { wide: 1.04, speaker: 1.1, screen: 1.13 };
  const ROOM_ZOOM = { wide: 1.0, speaker: 1.05, screen: 1.08 };   // they sit near the edges: closer would cut them off
  const TOWARDS = 0.12;      // how far the frame drifts towards the speaker (of the way from the centre to them)
  const GLIDE = 0.9;         // seconds to move from one shot to the next
  const CAMV = { cx: 960, cy: 540, s: 1 };     // where the camera is at the current frame
  function shots(room) {
    const out = [{ t: 0, cx: 960, cy: 540, s: 1.0, ease: 0 }];
    const key = (s) => `${Math.round(s.cx)},${Math.round(s.cy)},${s.s}`;
    const Z = room ? ROOM_ZOOM : ZOOM;
    LINES.forEach((ln, k) => {
      const hx = room ? ROOM_HEAD[V.cast[ln.speaker].side || "left"] : HEAD[ln.speaker][0];
      let s;
      if (ln.screen) s = { cx: 960, cy: room ? 470 : 490, s: Z.screen };
      else if (k === 0 || k % 5 === 4) s = { cx: 960, cy: 545, s: Z.wide };
      else s = { cx: 960 + (hx - 960) * TOWARDS, cy: room ? 560 : 520, s: Z.speaker };
      s.t = ln.start - 0.3;
      s.ease = GLIDE;
      if (key(s) !== key(out[out.length - 1])) out.push(s);
    });
    out.push({ t: LINES[LINES.length - 1].end + 0.3, cx: 960, cy: 540, s: 1.0, ease: 1.2 });
    if (V.grow) {     // the hosted explainer: a push in towards the screen as it grows, and back out as it shrinks
      const g = V.grow[1] - V.grow[0], k = out.findIndex((s) => s.t > V.grow[0]);
      out.splice(k < 0 ? out.length : k, 0, { t: V.grow[0], cx: 960, cy: 300, s: 1.2, ease: g },
        { t: V.shrink[0], cx: 960, cy: 545, s: Z.wide, ease: V.shrink[1] - V.shrink[0] });
    }
    return out.map((s) => {   // never show past the stage's edges
      const hw = 960 / s.s, hh = 540 / s.s;
      return { ...s, cx: clamp(s.cx, hw, 1920 - hw), cy: clamp(s.cy, hh, 1080 - hh) };
    });
  }
  function camera(cam, room = false) {
    const list = shots(room);
    const at = (s, t) => ({ cx: s.cx, cy: s.cy, s: s.s * (1 + 0.003 * clamp(t - s.t, 0, 10)) });   // a slow push-in (3% at most)
    TICKS.push((t) => {
      let k = 0;
      while (k + 1 < list.length && list[k + 1].t <= t) k++;
      let v = at(list[k], t);
      if (k > 0 && list[k].ease && t < list[k].t + list[k].ease) {
        const from = at(list[k - 1], list[k].t);
        const e = smooth((t - list[k].t) / list[k].ease);
        v = { cx: mix(from.cx, v.cx, e), cy: mix(from.cy, v.cy, e), s: mix(from.s, v.s, e) };
      }
      const hw = 960 / v.s, hh = 540 / v.s;
      const cx = clamp(v.cx, hw, 1920 - hw), cy = clamp(v.cy, hh, 1080 - hh);
      Object.assign(CAMV, { cx, cy, s: v.s });
      cam.style.transform = `translate(${960 - cx * v.s}px, ${540 - cy * v.s}px) scale(${v.s})`;
    });
  }

  // ── the hosted explainer (explainer.hosted): the explainer's own page (explainer/web/player.js) on the wall screen.
  // It sits exactly on the screen while they talk in the room, grows to fill the frame (V.grow: the camera pushes
  // in as it does), stays full screen while they explain in voice-over, and shrinks back onto the screen (V.shrink)
  // for their conclusion. While it fills the frame the room is not drawn at all (fast), and a chip shows who speaks.
  let EXPLAIN = null;          // resolves when the explainer's page is ready
  const fullAt = (t) => !!V.grow && t >= V.grow[1] && t < V.shrink[0];
  function hosted(stage, cam) {
    stage.classList.add("hosted");
    const tv = cam.querySelector(".tv");
    const box = tv.getBoundingClientRect(), base = stage.getBoundingClientRect(), k0 = base.width / 1920;
    const R = { x: (box.left - base.left) / k0, y: (box.top - base.top) / k0, w: box.width / k0, h: box.height / k0 };
    const wrap = el("div", "explain", stage);
    const frame = el("iframe", "", wrap);
    frame.setAttribute("scrolling", "no");
    frame.setAttribute("title", "Explainer");
    EXPLAIN = new Promise((done) => {
      frame.onload = () => { const wait = () => (frame.contentWindow.READY ? done() : setTimeout(wait, 30)); wait(); };
    });
    frame.srcdoc = V.explain_html;
    const [g0, g1] = V.grow, [s0, s1] = V.shrink;
    TICKS.push((t) => {
      const k = t < g0 ? 0 : t < g1 ? smooth((t - g0) / (g1 - g0)) : t < s0 ? 1 : t < s1 ? 1 - smooth((t - s0) / (s1 - s0)) : 0;
      // the screen where the camera shows it now, and the whole frame
      const x = 960 + (R.x - CAMV.cx) * CAMV.s, y = 540 + (R.y - CAMV.cy) * CAMV.s, w = R.w * CAMV.s, h = R.h * CAMV.s;
      const W = mix(w, 1920, k), H = mix(h, 1080, k);
      wrap.style.transform = `translate(${mix(x, 0, k).toFixed(2)}px, ${mix(y, 0, k).toFixed(2)}px) scale(${(W / 1920).toFixed(5)}, ${(H / 1080).toFixed(5)})`;
      wrap.style.borderRadius = `${(8 * (1 - k) * 1920 / W).toFixed(2)}px`;
      // until "Let's get started" the wall screen shows the company's logo (the room's own splash, under it)
      wrap.style.opacity = clamp((t - (V.title_at || 0)) / 0.5).toFixed(3);
      cam.style.visibility = fullAt(t) ? "hidden" : "visible";
      const win = frame.contentWindow;
      if (win && win.seek) win.seek(t);
    });
    // who speaks while it fills the frame: their name and role, and a voice meter
    const chip = el("div", "over talker", stage);
    const av = el("div", "av", chip), txt = el("div", "", chip), name = el("div", "n", txt), role = el("div", "r", txt);
    const meter = el("div", "meter", chip);
    const bars = [0, 1, 2, 3, 4].map(() => el("i", "", meter));
    const turns = V.speakers || [];
    let who = -1;
    TICKS.push((t) => {
      const k = t < g1 ? 0 : t < s0 ? 1 : 0;
      const on = turns.find((x) => t >= x.start - 0.3 && t < x.end + 0.4);
      const fade = on ? clamp((t - on.start + 0.3) / 0.25) * clamp((on.end + 0.4 - t) / 0.25) : 0;
      chip.style.opacity = (k * fade).toFixed(3);
      if (on && on.who !== who) {
        who = on.who;
        const c = V.cast[who];
        av.textContent = c.name[0];
        av.className = "av " + (c.side || (who ? "right" : "left"));
        name.textContent = c.name;
        role.textContent = c.role || "";
      }
      const talking = on && t >= on.start && t <= on.end;
      bars.forEach((b, j) => {
        const v = talking ? 0.25 + 0.75 * Math.abs(Math.sin(t * (9 + j * 1.7) + j * 2.1) * Math.sin(t * 4.3 + j)) : 0.18;
        b.style.transform = `scaleY(${v.toFixed(3)})`;
      });
    });
  }

  // ── titles over the picture ────────────────────────────────────────────────
  function overlays(stage) {
    const first = LINES[0], last = LINES[LINES.length - 1];
    if (!V.explain_html) {     // the hosted explainer brings its title up on the wall screen instead
      const card = el("div", "over title-card", stage);
      if (V.brand_name || (V.app_name && V.app_name !== V.title)) el("div", "k", card, V.brand_name || V.app_name);
      el("div", "t", card, V.title);
      rise(card, 0.3, 0.8, 30);
      fadeOut(card, first.start + 0.9, 0.5);
    }
    V.cast.forEach((c, i) => {
      const firstLine = LINES.find((ln) => ln.speaker === i);
      if (!firstLine) return;
      const tag = el("div", "over tag", stage);
      tag.style[c.side || (i === 0 ? "left" : "right")] = "80px";
      el("div", "av", tag, c.name[0]);
      const txt = el("div", "", tag);
      el("div", "n", txt, c.name);
      el("div", "r", txt, c.role);
      const t0 = Math.max(firstLine.start + 0.2, first.start + 1.5);
      rise(tag, t0, 0.6, 20);
      fadeOut(tag, t0 + 3.4, 0.5);
    });
    const close = el("div", "over closing", stage);
    const name = V.app_name || V.title;
    let logo;
    if (V.logo) { logo = el("div", "plate", close); const i = el("img", "", logo); i.src = V.logo; i.alt = ""; }
    else logo = el("div", "logo", close, (name.trim()[0] || "•").toUpperCase());
    el("div", "t", close, name);
    const sub = V.closing && V.closing !== name ? V.closing : V.app_name && V.title !== V.app_name ? V.title : "";
    if (sub) el("div", "s", close, sub);
    const t1 = last.end + 0.6;
    anim(close, [{ opacity: 0 }, { opacity: 1 }], t1, 0.8);
    pop(logo, t1 + 0.3, 0.7);
    const bar = el("div", "progress", stage);
    anim(bar, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], 0, V.duration, { ease: "linear" });
  }

  // ── quick quizzes for the viewer (explainer.quiz): a card over the picture - the question as it is asked, four
  // options, a countdown while the viewer thinks (quiz.WAIT), then the right one lights up as it is said, with why
  function quizzes(stage) {
    const list = V.quiz || [];
    const check = String.fromCodePoint(ICON.check || 0xE73E), bulb = String.fromCodePoint(0xE82F);
    list.forEach((q, k) => {
      const card = el("div", "over quiz", stage);
      el("div", "qbg", card);
      const box = el("div", "qbox", card);
      const head = el("div", "qhead", box);
      const pill = el("div", "qpill", head);
      el("span", "qmark", pill, "?");
      el("span", "", pill, "Quick quiz");
      el("div", "qnum", head, `Question ${k + 1} of ${list.length}`);
      const top = el("div", "qtop", box);
      const text = el("div", "qq", top, q.question);
      // the countdown: a ring that drains, the seconds left inside it
      const clock = el("div", "qclock", top);
      const svg = S("svg", { viewBox: "0 0 120 120" }, clock);
      S("circle", { cx: 60, cy: 60, r: 52, class: "qtrack" }, svg);
      const ring = S("circle", { cx: 60, cy: 60, r: 52, class: "qring", transform: "rotate(-90 60 60)" }, svg);
      const C = 2 * Math.PI * 52;
      ring.style.strokeDasharray = C.toFixed(2);
      const secs = el("div", "qsec", clock, "");
      const grid = el("div", "qgrid", box);
      const opts = q.options.map((o, i) => {
        const row = el("div", "qo" + (i === q.answer ? " right" : ""), grid);
        el("div", "qok", row);
        el("div", "ql", row, "ABCD"[i]);
        el("div", "qt", row, o);
        if (i === q.answer) el("i", "ic qtick", row, check);
        return row;
      });
      const why = q.why ? el("div", "qwhy", box) : null;
      if (why) { el("i", "ic", why, bulb); el("span", "", why, q.why); }

      const [a0] = q.ask, [w0, w1] = q.wait, [r0] = q.reply;
      anim(card, [{ opacity: 0 }, { opacity: 1 }], q.start, 0.35);
      fadeOut(card, q.end - 0.4, 0.4);
      rise(head, q.start + 0.05, 0.5, 18);
      rise(text, a0 - 0.15, 0.6, 22);
      opts.forEach((row, i) => rise(row, a0 + 0.55 + i * 0.16, 0.5, 26));
      pop(clock, w0 - 0.25, 0.5);
      TICKS.push((t) => {
        const left = clamp((w1 - t) / (w1 - w0));
        ring.style.strokeDashoffset = (C * (1 - left)).toFixed(2);
        // 5, 4, 3, 2, 1 a second each from the end of the question (the clock ticks with them), then the answer
        const s = Math.max(1, Math.ceil(w1 - Math.max(t, w0) - 0.5 - 1e-6));
        secs.textContent = t < w1 ? String(s) : check;
        secs.classList.toggle("ic", t >= w1);
        // a little beat on every second of the countdown
        const beat = t >= w0 && t < w1 ? Math.exp(-((t - w0) % 1) * 6) : 0;
        clock.style.setProperty("--beat", (1 + 0.07 * beat).toFixed(3));
        clock.classList.toggle("done", t >= w1);
      });
      // the answer: the right option lights up and grows a little, the others fade
      opts.forEach((row, i) => {
        if (i === q.answer) {
          anim(row.querySelector(".qok"), [{ opacity: 0 }, { opacity: 1 }], w1, 0.35);
          anim(row, [{ transform: "none" }, { transform: "scale(1.045)" }], w1, 0.5, { ease: E.back, fill: "forwards" });
          pop(row.querySelector(".qtick"), w1 + 0.1, 0.5);
        } else {
          anim(row, [{ opacity: 1 }, { opacity: 0.32 }], w1 + 0.05, 0.4, { fill: "forwards" });
        }
      });
      if (why) rise(why, Math.max(w1 + 0.6, r0 + 1.2), 0.5, 18);
    });
  }

  function build() {
    // the morphs are set by seek(t) only: GSAP's own frame loop stays asleep (it would keep the page "animating",
    // and Chrome then rasterises a frame differently depending on the frames before it)
    gsap.registerPlugin(MorphSVGPlugin);
    gsap.ticker.sleep();
    const stage = document.getElementById("stage");
    stage.className = "theme-" + (V.brand ? "daylight" : V.theme || "midnight");   // a company's own colours: a light office
    document.body.className = stage.className + (window.RENDER ? "" : " preview");
    const b = V.brand || {};
    [["--accent", b.accent], ["--accent2", b.accent2], ["--bg1", b.primary], ["--bg2", b.primary2], ["--panel", b.primary2],
     ["--on-accent", b.primary]].forEach(([k, v]) => v && stage.style.setProperty(k, v));
    const cam = el("div", "", stage);
    cam.id = "cam";
    const room = V.cast.every((c) => c.scene);     // the seated pair traced from a picture: the studio room
    if (room) { stage.classList.add("room"); document.body.classList.add("room"); html(cam, ROOM_BACK); } else office(cam);
    if (V.logo || V.brand_name) {
      const sign = el("div", "sign", cam);
      if (V.logo) { const i = el("img", "", sign); i.src = V.logo; i.alt = ""; } else el("div", "word", sign, V.brand_name);
    }
    screen(cam);
    if (room) {
      const layer = S("svg", { viewBox: "0 0 1920 1080" }, cam);
      const people = V.cast.map((c, i) => seated(c, i, layer));
      roomFront(cam);
      bubbles(cam);
      TICKS.push((t) => { if (!fullAt(t)) people.forEach((P, i) => animateSeated(P, i, t)); });
      camera(cam, true);
      subtitles(stage);
    } else {
      const bodies = S("svg", { viewBox: "0 0 1920 1080" }, cam);
      const front = S("svg", { viewBox: "0 0 1920 1080" }, cam);
      desk(S("g", {}, front));
      const armLayer = S("g", {}, front);
      const people = V.cast.map((c, i) => person(c, i, bodies, armLayer));
      TICKS.push((t) => { if (!fullAt(t)) people.forEach((P, i) => animatePerson(P, i, t)); });
      camera(cam);
    }
    if (V.explain_html) hosted(stage, cam);
    overlays(stage);
    quizzes(stage);
  }

  window.seek = (t) => {
    const ms = t * 1000;
    for (const a of ANIMS) a.currentTime = ms;
    for (const f of TICKS) f(t);
  };

  async function start() {
    await document.fonts.load('60px "Segoe Fluent Icons"', "");
    await document.fonts.load('800 60px "Segoe UI Variable Display"');
    await document.fonts.ready;
    build();
    await Promise.all([...document.images].map((im) => (im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
    if (EXPLAIN) await EXPLAIN;
    window.seek(0);
    window.READY = true;
    if (!window.RENDER) preview();
  }

  function preview() {
    const stage = document.getElementById("stage");
    const scale = () => {
      const k = Math.min(innerWidth / 1920, (innerHeight - 44) / 1080);
      stage.style.transform = `scale(${k})`;
      stage.style.left = (innerWidth - 1920 * k) / 2 + "px";
      stage.style.top = (innerHeight - 44 - 1080 * k) / 2 + "px";
    };
    scale();
    addEventListener("resize", scale);
    const audio = new Audio(V.audio || "audio/mix.wav");
    const bar = el("div", "controls", document.body);
    const btn = el("button", "", bar, "Play");
    const range = el("input", "", bar);
    Object.assign(range, { type: "range", min: 0, max: V.duration, step: 0.01, value: 0 });
    const time = el("span", "", bar, "0:00");
    const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
    btn.onclick = () => (audio.paused ? audio.play() : audio.pause());
    audio.onplay = () => (btn.textContent = "Pause");
    audio.onpause = () => (btn.textContent = "Play");
    range.oninput = () => { audio.currentTime = +range.value; window.seek(+range.value); };
    const loop = () => {
      if (!audio.paused) { window.seek(audio.currentTime); range.value = audio.currentTime; }
      time.textContent = `${clock(+range.value)} / ${clock(V.duration)}`;
      requestAnimationFrame(loop);
    };
    loop();
  }

  start();
})();
