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
  function prefixIds(svg, pre) {
    const ids = new Set([...svg.querySelectorAll("[id]")].map((n) => n.id));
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
    prefixIds(torsoG, `p${i}-`);     // only now that every part is found (by label, or else by its id in the file)
    prefixIds(front, `p${i}-`);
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
      } else if (happy) {
        keys.push([ln.start + 0.2, "smile", SMILE_BLEND], [ln.end + 0.3, "rest", SMILE_BLEND]);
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
      let up = mix(REST[side][0], target[0], w), abs = mix(REST[side][1], target[1], w);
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
  function screen(cam) {
    const tv = el("div", "tv", cam);
    tv.style.position = "absolute";
    const shows = LINES.filter((ln) => ln.screen);
    const splash = el("div", "slide splash" + (V.logo ? " brand" : ""), tv);
    if (V.logo) { const i = el("img", "", splash); i.src = V.logo; i.alt = ""; }
    else el("div", "logo", splash, ((V.app_name || V.title || "•").trim()[0] || "•").toUpperCase());
    el("div", "ttl", splash, V.app_name || V.title);
    if (shows.length) fadeOut(splash, shows[0].screen.at, 0.4);
    shows.forEach((ln, k) => {
      const sc = ln.screen;
      const slide = el("div", "slide", tv);
      if (sc.title) el("div", "ttl", slide, sc.title);
      if (sc.value) countUp(el("div", "val", slide), sc.value, sc.at + 0.3, 1.2);
      if (sc.points.length) {
        const pts = el("div", "pts", slide);
        sc.points.forEach((p) => {
          const row = el("div", "pt", pts);
          el("i", "ic dot", row, String.fromCodePoint(ICON.check || 0xE73E));
          el("span", "", row, p.text);
          rise(row, p.at, 0.5, 18);
        });
      }
      anim(slide, [{ opacity: 0, transform: "translateX(40px)" }, { opacity: 1, transform: "none" }], sc.at, 0.55);
      const next = shows[k + 1];
      if (next) anim(slide, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(-40px)" }], next.screen.at - 0.1, 0.4,
        { fill: "forwards" });
    });
    el("div", "glare", tv);
  }

  // ── the camera: establishing shot, close-ups on the speaker, two-shots with the screen ───────────────────────
  const HEAD = [[470, 440], [1450, 440]];
  function shots() {
    const out = [{ t: 0, cx: 960, cy: 540, s: 1.0, ease: 0 }];
    const key = (s) => `${Math.round(s.cx)},${Math.round(s.cy)},${s.s}`;
    LINES.forEach((ln, k) => {
      const [hx] = HEAD[ln.speaker];
      let s;
      if (ln.screen) s = { cx: (960 + hx) / 2, cy: 450, s: 1.32, ease: 0.8 };
      else if (k === 0 || k % 5 === 4) s = { cx: 960, cy: 560, s: 1.1, ease: 0.7 };
      else s = { cx: hx + (ln.speaker === 0 ? 180 : -180), cy: 442, s: 1.5, ease: 0 };   // the speaker, the screen and the sign above it
      s.t = ln.start - 0.3;
      if (key(s) !== key(out[out.length - 1])) out.push(s);
    });
    out.push({ t: LINES[LINES.length - 1].end + 0.3, cx: 960, cy: 540, s: 1.0, ease: 1.2 });
    return out.map((s) => {   // never show past the stage's edges
      const hw = 960 / s.s, hh = 540 / s.s;
      return { ...s, cx: clamp(s.cx, hw, 1920 - hw), cy: clamp(s.cy, hh, 1080 - hh) };
    });
  }
  function camera(cam) {
    const list = shots();
    const at = (s, t) => ({ cx: s.cx, cy: s.cy, s: s.s * (1 + 0.006 * clamp(t - s.t, 0, 10)) });   // a slow push-in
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
      cam.style.transform = `translate(${960 - cx * v.s}px, ${540 - cy * v.s}px) scale(${v.s})`;
    });
  }

  // ── titles over the picture ────────────────────────────────────────────────
  function overlays(stage) {
    const first = LINES[0], last = LINES[LINES.length - 1];
    const card = el("div", "over title-card", stage);
    if (V.brand_name || (V.app_name && V.app_name !== V.title)) el("div", "k", card, V.brand_name || V.app_name);
    el("div", "t", card, V.title);
    rise(card, 0.3, 0.8, 30);
    fadeOut(card, first.start + 0.9, 0.5);
    V.cast.forEach((c, i) => {
      const firstLine = LINES.find((ln) => ln.speaker === i);
      if (!firstLine) return;
      const tag = el("div", "over tag", stage);
      tag.style[i === 0 ? "left" : "right"] = "80px";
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
    office(cam);
    if (V.logo || V.brand_name) {
      const sign = el("div", "sign", cam);
      if (V.logo) { const i = el("img", "", sign); i.src = V.logo; i.alt = ""; } else el("div", "word", sign, V.brand_name);
    }
    screen(cam);
    const bodies = S("svg", { viewBox: "0 0 1920 1080" }, cam);
    const front = S("svg", { viewBox: "0 0 1920 1080" }, cam);
    desk(S("g", {}, front));
    const armLayer = S("g", {}, front);
    const people = V.cast.map((c, i) => person(c, i, bodies, armLayer));
    TICKS.push((t) => people.forEach((P, i) => animatePerson(P, i, t)));
    camera(cam);
    overlays(stage);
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
