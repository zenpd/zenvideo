// The explainer player: builds every scene of window.VIDEO (the timeline from explainer.voice) as DOM, and every
// movement as a paused Web Animation at its absolute time. seek(t) sets all of them to second t, so the renderer can
// take any frame exactly; in a normal browser window the player plays along with the voice-over (preview).
(() => {
  const V = window.VIDEO;
  const ICON = V.icons || {};
  const ANIMS = [];
  const TICKS = [];
  const E = {
    out: "cubic-bezier(.16,1,.3,1)",        // fast in, long settle
    back: "cubic-bezier(.34,1.56,.64,1)",   // a little overshoot
    inOut: "cubic-bezier(.65,0,.35,1)",
    in: "cubic-bezier(.55,0,1,.45)",
    linear: "linear",
  };

  // ── building blocks ────────────────────────────────────────────────────────
  function el(tag, cls, parent, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }
  function icon(name, cls, parent) {
    const code = ICON[name] || ICON.check;
    return el("i", "ic " + (cls || ""), parent, String.fromCodePoint(code));
  }
  // anim(el, keyframes, at, duration): a paused animation from second `at`; fill both by default, so it holds its
  // first frame before and its last after. Animations created later win on the same property - exits use
  // fill "forwards" so they only take over once they start.
  function anim(node, frames, at, dur, opts = {}) {
    const a = node.animate(frames, {
      duration: dur * 1000, delay: at * 1000, easing: opts.ease || E.out, fill: opts.fill || "both",
      iterations: opts.iter || 1, direction: opts.dir || "normal",
    });
    a.pause();
    ANIMS.push(a);
    return a;
  }
  const rise = (n, at, d = 0.7, y = 40) =>
    anim(n, [{ opacity: 0, transform: `translateY(${y}px)` }, { opacity: 1, transform: "none" }], at, d);
  const pop = (n, at, d = 0.6) =>
    anim(n, [{ opacity: 0, transform: "scale(.5)" }, { opacity: 1, transform: "none" }], at, d, { ease: E.back });
  const fade = (n, at, d = 0.6) => anim(n, [{ opacity: 0 }, { opacity: 1 }], at, d);
  const slide = (n, at, x, d = 0.7) =>
    anim(n, [{ opacity: 0, transform: `translateX(${x}px)` }, { opacity: 1, transform: "none" }], at, d);

  // words: text as one span per word, so they can rise one after another
  function words(parent, text, highlight) {
    const spans = [];
    const hl = (highlight || "").toLowerCase().split(/\s+/).filter(Boolean);
    const list = text.split(/\s+/).filter(Boolean);
    list.forEach((w, i) => {
      const s = el("span", "w", parent, w + (i < list.length - 1 ? " " : ""));
      if (hl.length && hl.includes(w.toLowerCase().replace(/[^\w%$-]/g, ""))) {
        s.classList.add("hl");
        s.textContent = w;
        el("span", "mark", s);
        if (i < list.length - 1) el("span", "w", parent, " ");
      }
      spans.push(s);
    });
    return spans;
  }
  const riseWords = (spans, at, step = 0.06) =>
    spans.forEach((s, i) => anim(s, [{ opacity: 0, transform: "translateY(45%)" }, { opacity: 1, transform: "none" }],
      at + i * step, 0.7));

  // fit: shrink an element's font until it takes at most `lines` lines
  function fit(n, lines, min = 24) {
    let size = parseFloat(getComputedStyle(n).fontSize);
    const lh = () => parseFloat(getComputedStyle(n).lineHeight) || size * 1.15;
    while (size > min && n.getBoundingClientRect().height > lh() * lines + 2) {
      size -= 3;
      n.style.fontSize = size + "px";
    }
  }

  // count-up: "$1.2M" counts 0 -> 1.2 keeping "$" and "M", with the same decimals
  function countUp(node, value, at, dur = 1.3) {
    const m = String(value).match(/^(.*?)(\d[\d,]*(?:\.\d+)?)(.*)$/);
    if (!m) { node.textContent = value; return; }
    const [, pre, num, post] = m;
    const target = parseFloat(num.replace(/,/g, ""));
    const decimals = (num.split(".")[1] || "").length;
    const commas = num.includes(",");
    const fmt = (v) => {
      let s = v.toFixed(decimals);
      if (commas) s = Number(s).toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
      return pre + s + post;
    };
    node.textContent = fmt(target);
    TICKS.push((t) => {
      const p = Math.min(1, Math.max(0, (t - at) / dur));
      node.textContent = fmt(target * (1 - Math.pow(1 - p, 3)));
    });
  }

  function heading(pad, s, at) {
    if (!s.title) return null;
    const h = el("div", "h", pad);
    riseWords(words(h, s.title), at);
    return h;
  }

  // ── drawn objects and diagrams ─────────────────────────────────────────────
  const NS = "http://www.w3.org/2000/svg";
  function svgEl(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v));
    if (parent) parent.appendChild(n);
    return n;
  }
  // the objects' shared gradients, coloured by the theme's variables
  function gradients(stage) {
    const svg = svgEl("svg", { width: 0, height: 0, style: "position:absolute" }, stage);
    const d = svgEl("defs", {}, svg);
    [["oA", "var(--accent)", "var(--accent2)"], ["oW", "#ffffff", "#d9e2fb"], ["oD", "#2b3a6b", "#141c38"]].forEach(([id, a, b]) => {
      const g = svgEl("linearGradient", { id, x1: 0, y1: 0, x2: 1, y2: 1 }, d);
      svgEl("stop", { offset: 0, style: `stop-color:${a}` }, g);
      svgEl("stop", { offset: 1, style: `stop-color:${b}` }, g);
    });
    // the sketch theme's hand-drawn wobble: every edge displaced a little by noise whose seed changes a few times a
    // second, so the lines "boil" like a hand-drawn animation
    const f = svgEl("filter", { id: "rough", x: "-5%", y: "-5%", width: "110%", height: "110%" }, d);
    const noise = svgEl("feTurbulence", { type: "fractalNoise", baseFrequency: "0.022", numOctaves: 2, seed: 1, result: "n" }, f);
    svgEl("feDisplacementMap", { in: "SourceGraphic", in2: "n", scale: 5, xChannelSelector: "R", yChannelSelector: "G" }, f);
    if (V.theme === "sketch") TICKS.push((t) => noise.setAttribute("seed", 1 + (Math.floor(t * 6) % 4)));
  }
  const SKETCH = V.theme === "sketch";
  // a face for a drawn object (the sketch theme's characters): eyes that blink and a mouth, in a mood; returns the
  // group, so a scene can swap faces as the mood changes
  function face(svg, cx, cy, k, mood, at) {
    const g = svgEl("g", { class: "face" }, svg);
    const ink = "#22262d";
    const eyes = svgEl("g", {}, g);
    [-1, 1].forEach((side) => {
      const x = cx + side * 17 * k;
      if (mood === "dead") {
        svgEl("path", { d: `M${x - 7 * k} ${cy - 7 * k}l${14 * k} ${14 * k}M${x + 7 * k} ${cy - 7 * k}l${-14 * k} ${14 * k}`,
          style: `fill:none;stroke:${ink};stroke-width:${4 * k};stroke-linecap:round` }, eyes);
      } else if (mood === "sleep") {
        svgEl("path", { d: `M${x - 8 * k} ${cy}q${8 * k} ${7 * k} ${16 * k} 0`, style: `fill:none;stroke:${ink};stroke-width:${4 * k};stroke-linecap:round` }, eyes);
      } else {
        svgEl("ellipse", { cx: x, cy, rx: 10 * k, ry: 11 * k, style: `fill:#fff;stroke:${ink};stroke-width:${3 * k}` }, eyes);
        svgEl("circle", { cx: x + 2 * k, cy: cy + 2 * k, r: 4.6 * k, style: `fill:${ink};stroke:none` }, eyes);
      }
    });
    const mouths = {
      happy: `M${cx - 11 * k} ${cy + 18 * k}q${11 * k} ${10 * k} ${22 * k} 0`,
      worried: `M${cx - 10 * k} ${cy + 24 * k}q${10 * k} ${-8 * k} ${20 * k} 0`,
      dead: `M${cx - 9 * k} ${cy + 22 * k}h${18 * k}`, sleep: `M${cx - 5 * k} ${cy + 20 * k}h${10 * k}`,
    };
    svgEl("path", { d: mouths[mood] || mouths.happy, style: `fill:none;stroke:${ink};stroke-width:${4 * k};stroke-linecap:round` }, g);
    if (mood === "worried") {
      const drop = svgEl("path", { d: `M${cx + 30 * k} ${cy - 22 * k}q${-7 * k} ${11 * k} 0 ${15 * k}q${7 * k} ${-4 * k} 0 ${-15 * k}z`,
        style: `fill:#7cc4ff;stroke:${ink};stroke-width:${2.5 * k}` }, g);
      loop(drop, [{ transform: "translateY(0)", opacity: 1 }, { transform: `translateY(${16 * k}px)`, opacity: 0 }], at, 1.1, false, E.in);
    }
    if (mood === "sleep") {
      const z = svgEl("text", { x: cx + 26 * k, y: cy - 16 * k, style: `fill:#2a6fdb;font:${24 * k}px 'Ink Free';stroke:none` }, g);
      z.textContent = "z";
      loop(z, [{ transform: "translate(0,0)", opacity: 1 }, { transform: `translate(${10 * k}px,${-18 * k}px)`, opacity: 0 }], at, 1.6, false);
    }
    if (mood !== "dead" && mood !== "sleep") {
      eyes.style.transformBox = "fill-box";
      eyes.style.transformOrigin = "center";
      anim(eyes, [{ transform: "scaleY(1)" }, { transform: "scaleY(1)", offset: 0.93 }, { transform: "scaleY(0.1)", offset: 0.96 },
        { transform: "scaleY(1)" }], at + (cx % 7) * 0.2, 3.4, { iter: Infinity, fill: "forwards", ease: E.linear });
    }
    return g;
  }
  const loop = (n, frames, at, dur, alt = true, ease) =>
    anim(n, frames, at, dur, { iter: Infinity, dir: alt ? "alternate" : "normal", fill: "forwards", ease: ease || (alt ? E.inOut : E.linear) });
  // an object (objects.js) drawn into parent, its moving parts alive from second `at`; null when there is no such object
  function obj(name, parent, at) {
    const markup = name && window.objectSvg ? window.objectSvg(name) : null;
    if (!markup) return null;
    const svg = svgEl("svg", { viewBox: "0 0 200 200", class: "ob" }, parent);
    svg.innerHTML = markup;
    svg.querySelectorAll("[data-origin]").forEach((n) => {
      n.style.transformBox = "view-box";
      n.style.transformOrigin = n.dataset.origin.split(" ").map((v) => v + "px").join(" ");
    });
    const num = (v, i = 0) => parseFloat(String(v).split(",")[i]) || 0;
    svg.querySelectorAll("[data-spin]").forEach((n) => {
      const s = num(n.dataset.spin);
      if (s) loop(n, [{ transform: "rotate(0deg)" }, { transform: `rotate(${s > 0 ? 360 : -360}deg)` }], at, Math.abs(s), false);
    });
    svg.querySelectorAll("[data-tilt]").forEach((n) => {
      const deg = num(n.dataset.tilt, 1) || 8;
      anim(n, [{ transform: "rotate(0deg)" }, { transform: `rotate(${-deg}deg)` }], at, 0.4, { fill: "both" });
      loop(n, [{ transform: `rotate(${-deg}deg)` }, { transform: `rotate(${deg}deg)` }], at + 0.4, num(n.dataset.tilt));
    });
    svg.querySelectorAll("[data-bob]").forEach((n) =>
      loop(n, [{ transform: "translateY(0)" }, { transform: "translateY(-8px)" }], at, num(n.dataset.bob)));
    svg.querySelectorAll("[data-pulse]").forEach((n) =>
      loop(n, [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(1.13)", opacity: 0.55 }], at, num(n.dataset.pulse)));
    svg.querySelectorAll("[data-blink]").forEach((n) =>
      loop(n, [{ opacity: 1 }, { opacity: 0.25 }], at + num(n.dataset.blink, 1), num(n.dataset.blink)));
    svg.querySelectorAll("[data-squash]").forEach((n) =>
      loop(n, [{ transform: "scaleX(1)" }, { transform: "scaleX(0.12)" }], at, num(n.dataset.squash)));
    svg.querySelectorAll("[data-bar]").forEach((n) => {
      anim(n, [{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], at + 0.2, 0.8, { ease: E.back });
      loop(n, [{ transform: "scaleY(1)" }, { transform: "scaleY(0.7)" }], at + 1.0, num(n.dataset.bar));
    });
    svg.querySelectorAll("[data-drop]").forEach((n) =>
      loop(n, [{ transform: "translateY(0)", opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.7 },
        { transform: "translateY(80px)", opacity: 0 }], at + num(n.dataset.drop, 1), num(n.dataset.drop), false, E.in));
    svg.querySelectorAll("[data-grow]").forEach((n) =>
      anim(n, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], at + 0.25 + num(n.dataset.grow) * 0.09, 0.45));
    svg.querySelectorAll("[data-dash]").forEach((n) => {
      n.setAttribute("pathLength", 1);
      n.style.strokeDasharray = "1 1";
      anim(n, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], at + 0.35, 0.7, { ease: E.inOut });
    });
    const spot = SKETCH && window.OBJECT_FACES ? window.OBJECT_FACES[name] : null;
    if (spot) face(svg, spot[0], spot[1], spot[2], "happy", at);      // in the sketch theme, the objects are characters
    return svg;
  }
  // a disc holding an object (or the icon when there is no drawing), centred at x, y; with a glow for "now"
  function disc(parent, x, y, d, item, at, cls = "") {
    const b = el("div", "vo " + cls, parent);
    Object.assign(b.style, { left: x - d / 2 + "px", top: y - d / 2 + "px", width: d + "px", height: d + "px" });
    if (!obj(item.object, b, at)) {
      const i = icon(item.icon || "star", "", b);
      i.style.fontSize = d * 0.42 + "px";
    }
    const glow = el("div", "glow", b);
    anim(glow, [{ opacity: 0 }, { opacity: 0 }], 0, 0.1);
    pop(b, at, 0.65);
    return { box: b, glow };
  }
  // the glow is on from `on` until `off` (the next item), then the disc stays lit more softly
  function lit(glow, on, off) {
    anim(glow, [{ opacity: 0, transform: "scale(.9)" }, { opacity: 1, transform: "none" }], on, 0.4, { fill: "forwards" });
    if (off != null) anim(glow, [{ opacity: 1 }, { opacity: 0.25 }], off, 0.5, { fill: "forwards" });
  }
  function label(parent, x, y, w, text, sub, at) {
    const l = el("div", "vl", parent);
    Object.assign(l.style, { left: x - w / 2 + "px", top: y + "px", width: w + "px" });
    const t = el("span", "", l, text);
    if (sub) el("span", "sub", l, sub);
    rise(l, at, 0.6, 24);
    return { l, t };
  }
  // a line between two points (bent by `bend`), drawn in over [at, at + dur]; returns points along it
  function wire(svg, a, b, at, dur, bend = 0) {
    const mx = (a[0] + b[0]) / 2 - (b[1] - a[1]) * bend, my = (a[1] + b[1]) / 2 + (b[0] - a[0]) * bend;
    const d = `M${a[0]} ${a[1]}Q${mx} ${my} ${b[0]} ${b[1]}`;
    const base = svgEl("path", { d, class: "base" }, svg);
    anim(base, [{ opacity: 0 }, { opacity: 1 }], at, 0.3);
    const live = svgEl("path", { d, class: "live", pathLength: 1 }, svg);
    live.style.strokeDasharray = "1 1";
    anim(live, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], at, dur, { ease: E.inOut });
    const pts = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      pts.push([(1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * mx + t * t * b[0], (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * my + t * t * b[1]]);
    }
    return pts;
  }
  // a glowing packet travelling the points: once over [at, at + dur], or again and again from `at` (every `every` s)
  function packet(parent, pts, at, dur, every) {
    const p = el("div", "vpk", parent);
    const frames = pts.map(([x, y], i) => ({ transform: `translate(${x}px,${y}px)`, opacity: i === 0 || i === pts.length - 1 ? 0 : 1 }));
    if (every) {
      const k = dur / every;          // the trip takes the first part of each round
      const fr = frames.map((f, i) => ({ ...f, offset: (i / (frames.length - 1)) * k }));
      fr.push({ ...frames[frames.length - 1], offset: 1 });
      anim(p, fr, at, every, { iter: Infinity, fill: "forwards", ease: E.linear });
    } else {
      anim(p, frames, at, dur, { ease: E.inOut, fill: "both" });
    }
    anim(p, [{ visibility: "hidden" }, { visibility: "visible" }], at, 0.01, { fill: "both" });
    return p;
  }
  // the camera inside a diagram: it leans towards (x, y) of the area at each time, and back to all of it at the end
  function focus(zoom, area, stops, k = 1.1, pull = 0.35) {
    const cx = area[0] / 2, cy = area[1] / 2;
    const mx = (k - 1) * cx + 50, my = (k - 1) * cy + 30;          // how far it may move and still fill the frame
    const clamp = (v, m) => Math.max(-m, Math.min(m, v));
    let prev = "translate(0px,0px) scale(1)";
    stops.forEach(([at, x, y]) => {
      const next = x == null ? "translate(0px,0px) scale(1)"
        : `translate(${clamp((cx - x) * pull, mx).toFixed(1)}px,${clamp((cy - y) * pull, my).toFixed(1)}px) scale(${k})`;
      anim(zoom, [{ transform: prev }, { transform: next }], at, 1.0, { fill: "forwards", ease: E.inOut });
      prev = next;
    });
  }
  function area(pad, s, full) {
    const a = el("div", "varea", pad.parentNode);
    if (!s.title || full) Object.assign(a.style, { top: "200px", height: "700px" });
    const z = el("div", "vzoom", a);
    const svg = svgEl("svg", { class: "vlines" }, z);
    return { a, z, svg, w: 1640, h: !s.title || full ? 700 : 640 };
  }

  // ── teaching: the running example, the spotlight and the takeaway ─────────
  // text typed in from `at`; its full size is kept from the start, so nothing around it moves as it types
  function typed(parent, full, at, cls = "", perChar = 0.03, most = 1.6) {
    const w = el("div", "tw " + cls, parent);
    el("span", "ghost", w, full);
    const live = el("span", "live", w);
    const dur = Math.min(most, Math.max(0.3, full.length * perChar));
    TICKS.push((t) => {
      const p = Math.min(1, Math.max(0, (t - at) / dur));
      live.textContent = p >= 1 ? full : full.slice(0, Math.ceil(full.length * p)) + (p > 0 ? "▍" : "");
    });
    return w;
  }
  const VEC = /(^|[\s[,(])[-−]?0?\.\d{1,3}/;       // a line of numbers: an embedding or a score
  // what one part of a diagram looks like in the running example: one line is typed in on a card; several lines are
  // the pieces it was cut into, dropping in one by one; numbers are set like code
  function example(parent, x, top, w, lines, at) {
    const c = el("div", "ex" + (lines.length > 1 ? " pieces" : ""), parent);
    Object.assign(c.style, { left: x - w / 2 + "px", top: top + "px", width: w + "px" });
    lines.forEach((ln, k) => {
      const r = el("div", "exl" + (VEC.test(ln) ? " num" : ""), c);
      if (lines.length > 1) {
        r.textContent = ln;
        anim(r, [{ opacity: 0, transform: "translateY(-18px) rotate(-3deg)" }, { opacity: 1, transform: "none" }],
          at + 0.15 + k * 0.25, 0.45, { ease: E.back });
      } else {
        typed(r, ln, at + 0.1, "", 0.022, 0.8);
      }
    });
    rise(c, at, 0.5, 20);
    return c;
  }
  // the spotlight: while item i is explained, the ones before it step back; all come back once the last one is in
  function spotlight(groups, times, all) {
    groups.forEach((g, i) => {
      if (times[i + 1] == null) return;
      g.filter(Boolean).forEach((n) => {
        anim(n, [{ opacity: 1 }, { opacity: 0.35 }], times[i + 1], 0.4, { fill: "forwards" });
        anim(n, [{ opacity: 0.35 }, { opacity: 1 }], all, 0.5, { fill: "forwards" });
      });
    });
  }
  // the teacher's takeaway: once the diagram is drawn, its one key line comes up like a note on the board, beside
  // the heading
  function takeaway(pad, s, after) {
    if (!s.note) return;
    const at = Math.max(s.start + 1.0, Math.min(after, s.end - 2.0));
    const n = el("div", "tk", pad.parentNode);
    const b = el("div", "tkb", n);
    if (!obj("bulb", b, at)) icon("lightbulb", "", b);
    el("span", "", n, s.note);
    const h = pad.querySelector(".h");
    const right = h ? [...h.children].reduce((m, c) => Math.max(m, c.getBoundingClientRect().right), 0) : 0;
    n.style.maxWidth = Math.max(440, Math.min(800, 1780 - right - 70)) + "px";
    anim(n, [{ opacity: 0, transform: "translateY(-16px) rotate(-4deg) scale(.9)" }, { opacity: 1, transform: "rotate(-1.5deg)" }],
      at, 0.6, { ease: E.back });
  }

  // match, taught with its worked example: the real query on the left; on the right every item, each scored against
  // it in turn (a bar filling to its score), then the list re-ranks - the best ones rise to the top and are wired to
  // the query as they are said, the rest step back
  function matchScored(s, pad) {
    heading(pad, s, s.start + 0.2);
    const A = area(pad, s);
    const q = s.items[0], hits = s.items.slice(1);
    const qw = 540, qy = A.h / 2;
    const qc = el("div", "mq", A.z);
    Object.assign(qc.style, { left: "20px", top: qy + "px", width: qw + "px" });
    const qh = el("div", "mqh", qc);
    obj(q.object || "question", el("div", "mqi", qh), q.at);
    el("span", "", qh, q.label);
    typed(qc, `“${q.text}”`, q.at + 0.35, "mqt", 0.03, 1.5);
    anim(qc, [{ opacity: 0, transform: "translate(-50px,-50%)" }, { opacity: 1, transform: "translate(0,-50%)" }], q.at, 0.6);

    const low = [0.31, 0.18, 0.24, 0.12];
    const items = [...hits.map((h) => ({ text: h.text, score: h.score, hit: h })),
      ...s.others.map((t, i) => ({ text: t, score: low[i % low.length] }))];
    const N = items.length, gap = 14, ih = Math.min(88, (A.h - 40 - (N - 1) * gap) / N);
    const x0 = qw + 150, iw = A.w - x0 - 10;
    // first as they are stored (the matches not on top), then ranked by score
    const others = items.map((_, i) => i).filter((i) => !items[i].hit), found = items.map((_, i) => i).filter((i) => items[i].hit);
    const stored = [];
    while (others.length || found.length) {
      if (others.length) stored.push(others.shift());
      if (found.length) stored.push(found.pop());
    }
    const ranked = items.map((_, i) => i).sort((a, b) => items[b].score - items[a].score);
    const top0 = (A.h - (N * ih + (N - 1) * gap)) / 2 + 14;
    const yOf = (k) => top0 + k * (ih + gap);
    const head = el("div", "mhead", A.z, "match");
    Object.assign(head.style, { right: "34px", top: top0 - 40 + "px" });
    fade(head, q.at + 0.8);
    const scanFrom = q.at + 0.9, scanTo = Math.max(scanFrom + 1.0, hits[0].at - 0.5), rankAt = hits[0].at - 0.2;
    items.forEach((it, i) => {
      const k0 = stored.indexOf(i), k1 = ranked.indexOf(i);
      const card = el("div", "mi", A.z);
      Object.assign(card.style, { left: x0 + "px", top: yOf(k0) + "px", width: iw + "px", height: ih + "px" });
      el("div", "mit", card, it.text);
      const fill = el("div", "mif", el("div", "mib", card));
      const sc = el("div", "mis", card, "");
      slide(card, s.start + 0.5 + k0 * 0.12, 60, 0.5);
      const at = scanFrom + ((scanTo - scanFrom) * k0) / Math.max(1, N - 1);
      anim(fill, [{ transform: "scaleX(0)" }, { transform: `scaleX(${it.score})` }], at, 0.7);
      TICKS.push((t) => {
        const p = Math.min(1, Math.max(0, (t - at) / 0.7));
        sc.textContent = t < at ? "" : (it.score * (1 - Math.pow(1 - p, 3))).toFixed(2);
      });
      anim(card, [{ transform: "none" }, { transform: `translateY(${yOf(k1) - yOf(k0)}px)` }], rankAt, 0.9,
        { fill: "forwards", ease: E.inOut });
      if (it.hit) {
        const on = Math.max(it.hit.at, rankAt + 0.8);
        const g = el("div", "mig", card);
        anim(g, [{ opacity: 0 }, { opacity: 0 }], 0, 0.1);
        anim(g, [{ opacity: 0, transform: "scale(1.04)" }, { opacity: 1, transform: "none" }], on, 0.4, { fill: "forwards" });
        wire(A.svg, [20 + qw + 14, qy], [x0 - 16, yOf(k1) + ih / 2], on - 0.1, 0.5, 0.06);
      } else {
        anim(card, [{ opacity: 1 }, { opacity: 0.38 }], rankAt + 0.5, 0.5, { fill: "forwards" });
      }
    });
    takeaway(pad, s, hits[hits.length - 1].at + 1.0);
  }

  // ── the scenes ─────────────────────────────────────────────────────────────
  const SCENES = {
    title(s, pad) {
      pad.classList.add("center");
      [560, 820, 1100].forEach((d, i) => {
        const r = el("div", "ring", pad.parentNode);
        Object.assign(r.style, { width: d + "px", height: d + "px", marginLeft: -d / 2 + "px", marginTop: -d / 2 + "px" });
        anim(r, [{ opacity: 0, transform: "scale(.6)" }, { opacity: 1, transform: "none" }], s.start + 0.1 + i * 0.15, 1.4);
      });
      if (s.kicker) pop(el("div", "kicker", pad, s.kicker), s.start + 0.25);
      const t = el("div", "title", pad);
      const spans = words(t, s.title);
      fit(t, 2, 60);
      riseWords(spans, s.start + 0.45, 0.08);
      const u = el("div", "underline", pad);
      anim(u, [{ transform: "scaleX(0)" }, { transform: "none" }], s.start + 1.0, 0.9, { ease: E.inOut });
      if (s.subtitle) {
        const sub = el("div", "subtitle muted", pad, s.subtitle);
        sub.style.marginTop = "34px";
        rise(sub, s.start + 1.2);
      }
    },

    statement(s, pad) {
      pad.classList.add("center");
      if (s.object && window.objectSvg && window.objectSvg(s.object)) {     // the idea next to a drawing of it
        const pair = el("div", "pair", pad);
        const holder = el("div", "holder", pair);
        [[500, 26], [400, -18]].forEach(([d, sec]) => {
          const o = el("div", "orbit", holder);
          Object.assign(o.style, { width: d + "px", height: d + "px", left: (500 - d) / 2 + "px", top: (500 - d) / 2 + "px" });
          el("i", "", o);
          fade(o, s.start + 0.3, 0.8);
          loop(o, [{ transform: "rotate(0deg)" }, { transform: `rotate(${sec > 0 ? 360 : -360}deg)` }], s.start, Math.abs(sec), false);
        });
        const b = el("div", "vo", holder);
        Object.assign(b.style, { left: "90px", top: "90px", width: "320px", height: "320px" });
        obj(s.object, b, s.start + 0.2);
        pop(b, s.start + 0.2, 0.8);
        loop(b, [{ transform: "translateY(0)" }, { transform: "translateY(-12px)" }], s.start + 1.0, 2.2);
        const t = el("div", "text", pair);
        const spans = words(t, s.text, s.highlight);
        fit(t, 4, 46);
        riseWords(spans, s.start + 0.45, 0.07);
        t.querySelectorAll(".mark").forEach((m) =>
          anim(m, [{ transform: "scaleX(0)" }, { transform: "none" }], s.voice_start + 0.9, 0.7, { ease: E.inOut }));
        return;
      }
      if (s.icon) {
        const b = el("div", "badge bigicon", pad);
        icon(s.icon, "", b);
        pop(b, s.start + 0.2, 0.7);
        anim(b, [{ transform: "translateY(0)" }, { transform: "translateY(-14px)" }], s.start + 0.9, 1.8,
          { ease: E.inOut, iter: Infinity, dir: "alternate", fill: "forwards" });
      }
      const t = el("div", "text", pad);
      const spans = words(t, s.text, s.highlight);
      fit(t, 3, 48);
      riseWords(spans, s.start + 0.4, 0.07);
      t.querySelectorAll(".mark").forEach((m) =>
        anim(m, [{ transform: "scaleX(0)" }, { transform: "none" }], s.voice_start + 0.9, 0.7, { ease: E.inOut }));
    },

    points(s, pad) {
      heading(pad, s, s.start + 0.2);
      const cols = el("div", "cols", pad);
      const list = el("div", "list", cols);
      const hero = el("div", "hero", cols);
      const disc = el("div", "disc", hero);
      pop(disc, s.start + 0.3, 0.9);
      anim(disc, [{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], s.start, 40,
        { ease: E.linear, fill: "forwards", iter: Infinity });
      s.items.forEach((it, i) => {
        const row = el("div", "row card", list);
        row.style.position = "relative";
        const b = el("div", "badge", row);
        icon(it.icon, "", b);
        const txt = el("div", "txt", row, it.text);
        fit(txt, 2, 28);
        slide(row, it.at, 90);
        pop(b, it.at + 0.1);
        const glow = el("div", "", row);
        Object.assign(glow.style, { position: "absolute", inset: "-2px", borderRadius: "32px",
          border: "3px solid var(--accent)", pointerEvents: "none" });
        anim(glow, [{ opacity: 0 }, { opacity: 1 }], it.at, 0.4);
        const next = s.items[i + 1];
        if (next) anim(glow, [{ opacity: 1 }, { opacity: 0 }], next.at, 0.4, { fill: "forwards" });
        let big = null;
        if (it.object && window.objectSvg && window.objectSvg(it.object)) {
          big = el("div", "", hero);
          Object.assign(big.style, { position: "absolute", inset: 0 });
          obj(it.object, big, it.at);
        } else big = icon(it.icon, "", hero);
        anim(big, [{ opacity: 0, transform: "scale(.4) rotate(-25deg)" }, { opacity: 1, transform: "none" }], it.at, 0.7,
          { ease: E.back });
        if (next) anim(big, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(1.3)" }], next.at - 0.05, 0.35,
          { fill: "forwards", ease: E.in });
      });
    },

    stats(s, pad) {
      heading(pad, s, s.start + 0.2);
      const grid = el("div", "grid", pad);
      s.stats.forEach((st) => {
        const c = el("div", "stat card", grid);
        const m = String(st.value).match(/(\d+(?:\.\d+)?)\s*%/);
        if (m && parseFloat(m[1]) <= 100) {     // a percentage: a ring fills to it
          const ns = "http://www.w3.org/2000/svg";
          const svg = document.createElementNS(ns, "svg");
          svg.setAttribute("viewBox", "0 0 100 100");
          const mk = (stroke, w) => {
            const ci = document.createElementNS(ns, "circle");
            Object.entries({ cx: 50, cy: 50, r: 46, fill: "none", stroke, "stroke-width": w, "stroke-linecap": "round",
              pathLength: 100, transform: "rotate(-90 50 50)" }).forEach(([k, v]) => ci.setAttribute(k, v));
            svg.appendChild(ci);
            return ci;
          };
          mk("var(--card-line)", 2.5);
          const arc = mk("var(--accent)", 2.5);
          arc.setAttribute("stroke-dasharray", "100 100");
          c.appendChild(svg);
          anim(arc, [{ strokeDashoffset: 100 }, { strokeDashoffset: 100 - parseFloat(m[1]) }], st.at, 1.3);
        }
        const v = el("div", "value grad", c);
        countUp(v, st.value, st.at, 1.3);
        const lb = el("div", "label", c, st.label);
        fit(lb, 3, 24);
        pop(c, st.at - 0.1, 0.7);
        rise(lb, st.at + 0.4, 0.6, 20);
      });
    },

    steps(s, pad) {
      heading(pad, s, s.start + 0.2);
      const track = el("div", "track", pad);
      const line = el("div", "line", track);
      Object.assign(line.style, { left: "150px", right: "150px" });
      const fillBar = el("div", "fill", line);
      const n = s.steps.length;
      anim(fillBar, [{ transform: "scaleX(0)" }, { transform: "scaleX(0)" }], s.start, 0.1);
      s.steps.forEach((st, i) => {
        const step = el("div", "step", track);
        const drawn = st.object && window.objectSvg && window.objectSvg(st.object);
        const node = el("div", "node" + (drawn ? " obj" : ""), step);
        if (drawn) {
          const dim = obj(st.object, node, s.start + 0.4 + i * 0.12);
          dim.style.opacity = 0.35;
          dim.style.filter = "grayscale(1)";
        } else icon(st.icon, "", node);
        const on = el("div", "on", node);
        if (drawn) obj(st.object, on, st.at); else icon(st.icon, "", on);
        el("div", "num", node, String(i + 1));
        const name = el("div", "name", step, st.name);
        const txt = st.text ? el("div", "txt", step, st.text) : null;
        if (txt) fit(txt, 3, 20);
        fit(name, 2, 24);
        pop(node, s.start + 0.4 + i * 0.12, 0.6);
        anim(on, [{ opacity: 0, transform: "scale(.4)" }, { opacity: 1, transform: "none" }], st.at, 0.6, { ease: E.back });
        rise(name, st.at + 0.05, 0.6, 24);
        if (txt) rise(txt, st.at + 0.2, 0.6, 20);
        if (i > 0) {
          const from = (i - 1) / (n - 1), to = i / (n - 1);
          anim(fillBar, [{ transform: `scaleX(${from})` }, { transform: `scaleX(${to})` }], st.at - 0.5, 0.55,
            { fill: "forwards", ease: E.inOut });
        }
      });
    },

    compare(s, pad) {
      heading(pad, s, s.start + 0.2);
      const cols = el("div", "cols", pad);
      const before = el("div", "col card before", cols);
      const after = el("div", "col card after", cols);
      el("div", "lbl", before, s.before_label);
      el("div", "lbl", after, s.after_label);
      const vs = el("div", "badge vs", cols);
      icon("sync", "", vs);
      slide(before, s.start + 0.35, -80);
      slide(after, s.start + 0.5, 80);
      pop(vs, s.start + 0.8);
      s.rows.forEach((r) => {
        const b = el("div", "item", before);
        el("i", "ic", b, String.fromCodePoint(0xE711));          // cross
        el("span", "", b, r.before);
        const a = el("div", "item", after);
        el("i", "ic", a, String.fromCodePoint(0xE73E));          // check mark
        el("span", "", a, r.after);
        slide(b, r.at, -50, 0.6);
        slide(a, r.at + 0.4, 50, 0.6);
      });
    },

    chart(s, pad) {
      heading(pad, s, s.start + 0.2);
      const plot = el("div", "plot", pad);
      const labels = el("div", "labels", pad);
      const take = s.takeaway ? el("div", "takeaway muted", pad, s.takeaway) : null;
      const max = Math.max(...s.bars.map((b) => b.value)) || 1;
      const unit = s.unit || "";
      const h = plot.getBoundingClientRect().height - 80;
      s.bars.forEach((b) => {
        const bar = el("div", "bar", plot);
        const num = el("div", "num", bar);
        const col = el("div", "col", bar);
        col.style.height = Math.max(8, (b.value / max) * h) + "px";
        el("div", "", labels, b.label);
        const txt = (unit === "$" ? "$" : "") + String(b.value) + (unit && unit !== "$" ? (unit === "%" ? "%" : " " + unit) : "");
        countUp(num, txt, b.at, 1.0);
        anim(col, [{ transform: "scaleY(0)" }, { transform: "none" }], b.at, 1.0);
        fade(num, b.at, 0.4);
      });
      fade(labels, s.start + 0.5);
      if (take) rise(take, s.bars[s.bars.length - 1].at + 1.0, 0.7, 20);
    },

    icons(s, pad) {
      heading(pad, s, s.start + 0.2);
      const grid = el("div", "grid", pad);
      const n = s.items.length;
      const cols = n === 4 ? 4 : n === 5 || n === 6 ? 3 : n;
      grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
      s.items.forEach((it) => {
        const tile = el("div", "tile card", grid);
        if (n > 4) tile.style.height = "250px";
        const drawn = it.object && window.objectSvg && window.objectSvg(it.object);
        const b = el("div", drawn ? "holder" : "badge", tile);
        if (drawn) obj(it.object, b, it.at); else icon(it.icon, "", b);
        const lb = el("div", "lbl", tile, it.label);
        fit(lb, 2, 24);
        pop(tile, it.at, 0.65);
        anim(b, [{ transform: "rotate(-35deg) scale(.6)" }, { transform: "none" }], it.at + 0.1, 0.7, { ease: E.back });
      });
    },

    // flow: the parts of a process as drawn objects joined by arrows; as each is said, a packet runs along the arrow
    // into it and it lights up, the camera leaning towards it; once all are there, packets stream through the chain
    // With a running example (nodes' "show"), the diagram teaches: under each part, what the example looks like
    // there (a page, its pieces, their numbers), an arrow carrying it on to the next, and the part being explained in
    // the spotlight while the others step back
    flow(s, pad) {
      heading(pad, s, s.start + 0.2);
      const A = area(pad, s);
      const n = s.nodes.length, slot = A.w / n;
      const teach = s.nodes.some((nd) => nd.show && nd.show.length);
      // teaching: the parts, their labels and the examples under them, centred in the area together
      const lines = Math.max(1, ...s.nodes.map((nd) => (nd.show || []).length));
      const d = teach ? Math.min(170, slot * 0.45) : Math.min(230, slot * 0.62);
      const y = teach ? d / 2 + Math.max(16, (A.h - (d + 120 + lines * 70)) / 2) : A.h * 0.38;
      const xs = s.nodes.map((_, i) => slot * (i + 0.5));
      const links = [], groups = [], labels = [];
      s.nodes.forEach((nd, i) => {
        const { box, glow } = disc(A.z, xs[i], y, d, nd, nd.at);
        const nb = el("div", "num", glow.parentNode, String(i + 1));
        pop(nb, nd.at + 0.2, 0.5);
        lit(glow, nd.at, s.nodes[i + 1] ? s.nodes[i + 1].at : null);
        const lab = label(A.z, xs[i], y + d / 2 + (teach ? 20 : 34), slot - 24, nd.label, nd.text, nd.at + 0.15);
        labels.push(lab.l);
        groups.push([box, lab.l]);
        if (i) {
          const a = [xs[i - 1] + d / 2 + 16, y], b = [xs[i] - d / 2 - 22, y];
          const go = Math.max(s.nodes[i - 1].at + 0.3, nd.at - 0.6);
          const pts = wire(A.svg, a, b, go, nd.at - go + 0.05, 0);
          const head = svgEl("path", { d: `M${b[0] - 4} ${y - 13}L${b[0] + 14} ${y}L${b[0] - 4} ${y + 13}z`, class: "head" }, A.svg);
          anim(head, [{ opacity: 0 }, { opacity: 1 }], nd.at - 0.1, 0.2);
          packet(A.z, pts, go, nd.at - go + 0.1);
          links.push(pts);
        }
      });
      const all = s.nodes[n - 1].at + 1.0;
      links.forEach((pts, i) => packet(A.z, pts, all + i * 0.45, 0.9, 0.45 * links.length + 0.6));
      if (teach) {
        // the examples line up under the tallest label
        const top = Math.max(...labels.map((l) => l.offsetTop + l.offsetHeight)) + 26;
        s.nodes.forEach((nd, i) => {
          if (nd.show && nd.show.length) groups[i].push(example(A.z, xs[i], top, slot - 50, nd.show, nd.at + 0.15));
          if (i && nd.show && s.nodes[i - 1].show) {
            const c = el("div", "carry", A.z, "➜");
            Object.assign(c.style, { left: slot * i + "px", top: top + 34 + "px" });
            anim(c, [{ opacity: 0, transform: "translate(-80%,-50%)" }, { opacity: 1, transform: "translate(-50%,-50%)" }], nd.at + 0.2, 0.5);
            groups[i].push(c);
          }
        });
        spotlight(groups, s.nodes.map((nd) => nd.at), all);
        focus(A.z, [A.w, A.h], [...s.nodes.map((nd, i) => [nd.at - 0.2, xs[i], A.h * 0.45]), [all - 0.4, null, null]], 1.04, 0.2);
      } else {
        focus(A.z, [A.w, A.h], [...s.nodes.map((nd, i) => [nd.at - 0.2, xs[i], y]), [all - 0.4, null, null]], n > 4 ? 1.08 : 1.12, 0.3);
      }
      takeaway(pad, s, all + 0.2);
    },

    // hub: one central part with its pieces around it; each piece flies in and is wired to the middle as it is said,
    // then data runs from every piece into the middle
    hub(s, pad) {
      heading(pad, s, s.start + 0.2);
      const A = area(pad, s);
      const c = [A.w / 2, A.h / 2 - 10], cd = 270;
      [cd + 70, cd + 150].forEach((r, i) => {
        const h = el("div", "halo", A.z);
        Object.assign(h.style, { left: c[0] - r / 2 + "px", top: c[1] - r / 2 + "px", width: r + "px", height: r + "px" });
        fade(h, s.start + 0.6 + i * 0.2, 0.8);
        loop(h, [{ transform: "rotate(0deg)" }, { transform: `rotate(${i ? -360 : 360}deg)` }], s.start, 30 + i * 10, false);
      });
      const centerAt = Math.min(s.start + 0.5, s.spokes[0].at - 0.4);
      const mid = disc(A.z, c[0], c[1], cd, s.center, centerAt, "center");
      lit(mid.glow, centerAt + 0.3, null);
      label(A.z, c[0], c[1] + cd / 2 + 26, 420, s.center.label, "", centerAt + 0.3);
      const left = s.spokes.filter((_, i) => i % 2 === 0), right = s.spokes.filter((_, i) => i % 2 === 1);
      const m = Math.max(left.length, 1), sd = m >= 3 ? 120 : 150, gap = Math.min(300, (A.h - 30) / m);
      const spots = [];
      [[left, 230], [right, A.w - 230]].forEach(([col, x]) => col.forEach((sp, j) => {
        const yy = c[1] + (j - (col.length - 1) / 2) * gap;
        spots.push([sp, x, yy]);
      }));
      spots.sort((p, q) => p[0].at - q[0].at);
      const ways = [], groups = [];
      spots.forEach(([sp, x, yy], k) => {
        const { box, glow } = disc(A.z, x, yy, sd, sp, sp.at);
        lit(glow, sp.at, spots[k + 1] ? spots[k + 1][0].at : null);
        const side = x < c[0] ? 1 : -1;
        groups.push([box, label(A.z, x, yy + sd / 2 + 12, 340, sp.label, sp.text || "", sp.at + 0.15).l]);
        const a = [x + side * (sd / 2 + 10), yy], b = [c[0] - side * (cd / 2 + 14), c[1] + (yy - c[1]) * 0.35];
        const pts = wire(A.svg, a, b, sp.at + 0.1, 0.6, side * 0.12);
        packet(A.z, pts, sp.at + 0.1, 0.65);
        ways.push(pts);
      });
      const all = spots[spots.length - 1][0].at + 1.0;
      ways.forEach((pts, i) => packet(A.z, pts, all + i * 0.3, 1.0, 0.3 * ways.length + 1.0));
      focus(A.z, [A.w, A.h], [...spots.map(([sp, x, yy]) => [sp.at - 0.2, (x + c[0]) / 2, (yy + c[1]) / 2]),
        [all - 0.4, null, null]], 1.06, 0.3);
      spotlight(groups, spots.map(([sp]) => sp.at), all);
      takeaway(pad, s, all + 0.2);
    },

    // ladder: kinds or options from the simplest to the most advanced, as columns rising one after another
    ladder(s, pad) {
      heading(pad, s, s.start + 0.2);
      const A = area(pad, s);
      const n = s.levels.length, gapX = 40;
      const cw = Math.min(360, (A.w - gapX * (n - 1)) / n);
      const x0 = (A.w - (cw * n + gapX * (n - 1))) / 2, base = A.h - 110;
      const climb = s.note ? 150 : 200;      // the takeaway note sits above the tallest column
      const hs = s.levels.map((_, i) => 200 + (n > 1 ? (climb * i) / (n - 1) : 100));
      const axis = el("div", "axis", A.z);
      Object.assign(axis.style, { left: x0 + "px", right: A.w - x0 - (cw * n + gapX * (n - 1)) + "px", top: base + 24 + "px", bottom: "auto" });
      anim(axis, [{ transform: "scaleX(0)" }, { transform: "none" }], s.start + 0.4, 1.0, { ease: E.inOut });
      [[s.from_label, x0, "left"], [s.to_label, A.w - x0, "right"]].forEach(([t, x, side]) => {
        if (!t) return;
        const l = el("div", "axis-l", A.z, t);
        Object.assign(l.style, side === "left" ? { left: x + "px" } : { right: A.w - x + "px" }, { top: base + 46 + "px", bottom: "auto" });
        fade(l, s.start + 0.9);
      });
      const stops = [];
      s.levels.forEach((lv, i) => {
        const x = x0 + i * (cw + gapX), h = hs[i], top = base - h;
        const col = el("div", "col", A.z);
        Object.assign(col.style, { left: x + "px", width: cw + "px", top: top + "px", height: h + "px", bottom: "auto" });
        anim(col, [{ transform: "scaleY(0)", opacity: 0 }, { transform: "none", opacity: 1 }], lv.at - 0.1, 0.7, { ease: E.out });
        const edge = el("div", "edge", A.z);
        Object.assign(edge.style, { left: x + "px", width: cw + "px", top: top + "px", height: h + "px", bottom: "auto" });
        anim(edge, [{ opacity: 0 }, { opacity: 0 }], 0, 0.1);
        anim(edge, [{ opacity: 0 }, { opacity: 1 }], lv.at + 0.3, 0.4, { fill: "forwards" });
        if (s.levels[i + 1]) anim(edge, [{ opacity: 1 }, { opacity: 0 }], s.levels[i + 1].at, 0.4, { fill: "forwards" });
        const d = Math.min(150, cw * 0.5);
        disc(A.z, x + cw / 2, top - d / 2 - 14, d, lv, lv.at + 0.25);
        const l = label(A.z, x + cw / 2, top + 28, cw - 30, lv.label, lv.text, lv.at + 0.35);
        fit(l.t, 2, 26);
        stops.push([lv.at - 0.2, x + cw / 2, top]);
      });
      focus(A.z, [A.w, A.h], [...stops, [s.levels[n - 1].at + 1.4, null, null]], 1.05, 0.25);
      takeaway(pad, s, s.levels[n - 1].at + 1.6);
    },

    // chat: a live assistant demo - the question types itself, the sources it found come up, the answer streams in
    chat(s, pad) {
      heading(pad, s, s.start + 0.2);
      const A = area(pad, s);
      const win = el("div", "win", A.z);
      pop(win, s.start + 0.3, 0.7);
      const bar = el("div", "bar", win);
      [0, 1, 2].forEach(() => el("i", "", bar));
      const who = el("div", "who", bar);
      obj("robot", who, s.start + 0.4);
      el("span", "", bar, s.assistant || "AI assistant");
      const msgs = el("div", "msgs", win);
      s.messages.forEach((m, i) => {
        const prev = i ? s.messages[i - 1].at : s.start + 0.6;
        if (m.from === "user") {
          const b = el("div", "msg user", msgs, m.text);
          slide(b, m.at, 60, 0.5);
          const full = m.text, dur = Math.min(1.6, full.length * 0.035);
          TICKS.push((t) => {
            const p = Math.min(1, Math.max(0, (t - m.at) / dur));
            b.textContent = p >= 1 ? full : full.slice(0, Math.ceil(full.length * p)) + (p > 0 ? "▍" : "");
          });
        } else if (m.from === "source") {
          const c = el("div", "src", msgs);
          const doc = el("div", "doc", c);
          obj("document", doc, m.at);
          el("span", "", c, m.text);
          slide(c, m.at, -50, 0.5);
        } else {
          const row = el("div", "row", msgs);
          row.style.position = "relative";
          const ava = el("div", "ava", row);
          obj("robot", ava, m.at);
          const b = el("div", "msg ai", row);
          const ws = words(b, m.text);
          pop(ava, Math.max(prev + 0.3, m.at - 1.2), 0.5);
          if (m.at - prev > 1.0) {        // the assistant is "typing" until its answer comes
            const ty = el("div", "typing", row);
            Object.assign(ty.style, { left: "88px", top: "0px" });
            const dots = [0, 1, 2].map(() => el("b", "", ty));
            const on = Math.max(prev + 0.4, m.at - 1.2);
            anim(ty, [{ opacity: 0 }, { opacity: 1 }], on, 0.3);
            anim(ty, [{ opacity: 1 }, { opacity: 0 }], m.at, 0.2, { fill: "forwards" });
            dots.forEach((dt, k) => loop(dt, [{ transform: "translateY(0)" }, { transform: "translateY(-10px)" }], on + k * 0.15, 0.35));
          }
          fade(b, m.at, 0.3);
          const span = Math.min(2.6, ws.length * 0.16);
          ws.forEach((w, k) => fade(w, m.at + (k * span) / ws.length, 0.25));
        }
      });
      takeaway(pad, s, s.messages[s.messages.length - 1].at + 2.0);
    },

    // match: a question lands among many pieces of information and the closest ones light up, wired to it
    match(s, pad) {
      if (s.items[0].text && s.others && s.others.length) return matchScored(s, pad);
      heading(pad, s, s.start + 0.2);
      const A = area(pad, s);
      const q = s.items[0], hits = s.items.slice(1);
      const c = [A.w / 2, A.h / 2];
      let seed = 7;
      const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
      const near = hits.map((_, i) => {
        const ang = [195, -15, 95, 145, 40][i % 5] * (Math.PI / 180);
        return [c[0] + Math.cos(ang) * 250, c[1] + Math.sin(ang) * 190];
      });
      const dots = [];
      for (let i = 0; i < 64 && dots.length < 46; i++) {
        const x = 40 + rnd() * (A.w - 80), y = 30 + rnd() * (A.h - 60);
        if (Math.hypot((x - c[0]) / 1.4, y - c[1]) < 210 || near.some(([a, b]) => Math.hypot(x - a, y - b) < 90)) continue;
        dots.push([x, y]);
      }
      const others = [];
      dots.forEach(([x, y], i) => {
        const dt = el("div", "dot", A.z);
        Object.assign(dt.style, { left: x + "px", top: y + "px" });
        anim(dt, [{ opacity: 0, transform: "scale(.3)" }, { opacity: 1, transform: "none" }], s.start + 0.3 + (i % 23) * 0.04, 0.5, { ease: E.back });
        loop(dt, [{ transform: "translate(0,0)" }, { transform: `translate(${(rnd() - 0.5) * 16}px,${(rnd() - 0.5) * 16}px)` }], s.start + 0.9, 2 + rnd() * 2);
        others.push(dt);
      });
      const first = hits.length ? hits[0].at : q.at + 2;
      others.forEach((dt) => anim(dt, [{ opacity: 1 }, { opacity: 0.3 }], first, 0.6, { fill: "forwards" }));
      // the question
      const qb = el("div", "vo q", A.z);
      Object.assign(qb.style, { left: c[0] + "px", top: c[1] + "px" });
      obj(q.object || "question", qb, q.at);
      anim(qb, [{ opacity: 0, transform: "translateY(-260px) scale(.6)" }, { opacity: 1, transform: "none" }], q.at, 0.8, { ease: E.back });
      [0, 1, 2].forEach((k) => {
        const r = el("div", "ripple", A.z);
        Object.assign(r.style, { left: c[0] + "px", top: c[1] + "px" });
        anim(r, [{ opacity: 0 }, { opacity: 0 }], 0, 0.1);
        loop(r, [{ opacity: 0.9, transform: "scale(1)" }, { opacity: 0, transform: "scale(3.2)" }], q.at + 0.7 + k * 0.6, 1.8, false, E.out);
      });
      const qt = el("div", "qtag", A.z, q.label);
      Object.assign(qt.style, { left: c[0] + "px", top: c[1] - 130 + "px", transform: "translateX(-50%)" });
      anim(qt, [{ opacity: 0, transform: "translateX(-50%) translateY(20px)" }, { opacity: 1, transform: "translateX(-50%)" }], q.at + 0.4, 0.6);
      hits.forEach((h, i) => {
        const [x, y] = near[i];
        const dt = el("div", "dot hit", A.z);
        Object.assign(dt.style, { left: x + "px", top: y + "px" });
        anim(dt, [{ opacity: 0, transform: "scale(.3)" }, { opacity: 1, transform: "scale(2.3)" }], h.at, 0.6, { ease: E.back });
        loop(dt, [{ transform: "scale(2.3)" }, { transform: "scale(2.55)" }], h.at + 0.6, 0.9);
        const pts = wire(A.svg, [c[0] + (x - c[0]) * 0.28, c[1] + (y - c[1]) * 0.28], [x, y], h.at - 0.35, 0.4, 0.1);
        packet(A.z, pts.slice().reverse(), h.at + 0.6, 0.8, 2.4);
        const tg = el("div", "tag", A.z, h.label);
        const right = x >= c[0];
        Object.assign(tg.style, { top: y - 26 + "px" }, right ? { left: x + 62 + "px" } : { right: A.w - x + 62 + "px" });
        slide(tg, h.at + 0.2, right ? 40 : -40, 0.5);
      });
      takeaway(pad, s, hits[hits.length - 1].at + 1.0);
    },

    // overload: a row of servers sharing the incoming traffic - the story of an outage. As each phase is said, some
    // servers drop out (fall asleep), the traffic piles up at the rest, and the rest are overwhelmed (red, shaking).
    // items: 2-3 phases, in that order; each one also comes up as a note
    overload(s, pad) {
      heading(pad, s, s.start + 0.2);
      const A = area(pad, s);
      const n = 6, size = 290, x0 = 640, gap = (A.w - x0 - 110) / (n - 1), y = A.h * 0.42;
      const [tDown, tPile, tOver] = [0, 1, 2].map((k) => (s.items[k] ? s.items[k].at : null));
      const lost = new Set([1, 3, 4]);
      const xs = [...Array(n)].map((_, i) => x0 + i * gap);
      const swap = (from, to, at) => {
        anim(from, [{ opacity: 1 }, { opacity: 0 }], at, 0.15, { fill: "forwards" });
        anim(to, [{ opacity: 0 }, { opacity: 1 }], at, 0.15);
      };
      xs.forEach((x, i) => {
        const box = el("div", "", A.z);
        Object.assign(box.style, { position: "absolute", left: x - size / 2 + "px", top: y - size / 2 + "px", width: size + "px", height: size + "px" });
        const born = s.start + 0.3 + i * 0.08;
        const svg = obj("tower", box, born);
        pop(box, born, 0.6);
        const happy = svg.querySelector(".face") || svgEl("g", {}, svg);
        const spot = (window.OBJECT_FACES || {}).tower || [100, 62, 1];
        if (lost.has(i) && tDown != null) {
          const at = tDown + [...lost].indexOf(i) * 0.3;
          swap(happy, face(svg, spot[0], spot[1], spot[2], "sleep", at), at);
          anim(box, [{ opacity: 1, filter: "grayscale(0)" }, { opacity: 0.45, filter: "grayscale(1)" }], at, 0.5, { fill: "forwards" });
          anim(box, [{ transform: "rotate(0deg)" }, { transform: "rotate(-4deg) translateY(10px)" }], at, 0.5, { fill: "forwards", ease: E.back });
        } else {
          let cur = happy;
          if (tPile != null) {
            const w = face(svg, spot[0], spot[1], spot[2], "worried", tPile);
            swap(cur, w, tPile + i * 0.1);
            cur = w;
          }
          if (tOver != null) {
            swap(cur, face(svg, spot[0], spot[1], spot[2], "dead", tOver), tOver + i * 0.25);
            anim(box, [{ filter: "none" }, { filter: "sepia(1) saturate(5) hue-rotate(-40deg)" }], tOver + i * 0.25, 0.4, { fill: "forwards" });
            loop(box, [{ transform: "translateX(-5px)" }, { transform: "translateX(5px)" }], tOver + i * 0.25, 0.09);
          }
        }
      });
      // the traffic: envelopes flying in to the servers, faster once it piles up
      const env = (x1, y1, at, dur, every, until) => {
        const e = el("div", "", A.z);
        Object.assign(e.style, { position: "absolute", left: 0, top: 0, width: "64px", height: "64px", margin: "-32px 0 0 -32px" });
        obj("mail", e, at);
        const k = dur / every;
        anim(e, [{ transform: `translate(-60px,${y + 40}px)`, opacity: 0, offset: 0 }, { opacity: 1, offset: 0.1 * k },
          { transform: `translate(${x1}px,${y1}px)`, opacity: 1, offset: k * 0.95 }, { transform: `translate(${x1}px,${y1}px)`, opacity: 0, offset: k },
          { transform: `translate(${x1}px,${y1}px)`, opacity: 0, offset: 1 }], at, every, { iter: Infinity, fill: "forwards", ease: E.linear });
        anim(e, [{ visibility: "hidden" }, { visibility: "visible" }], at, 0.01);
        if (until != null) anim(e, [{ visibility: "visible" }, { visibility: "hidden" }], until, 0.01, { fill: "forwards" });
      };
      xs.forEach((x, i) => env(x - size / 2, y + 30, s.start + 0.8 + i * 0.37, 1.5, 2.2, lost.has(i) ? tDown : null));
      if (tPile != null) {
        xs.forEach((x, i) => { if (!lost.has(i)) env(x - size / 2, y + 30, tPile + 0.2 + i * 0.21, 1.0, 1.1, null); });
        let seed = 3;
        const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
        for (let k = 0; k < 16; k++) {           // the pile at the door
          const e = el("div", "", A.z);
          const px = 290 + rnd() * 170, py = y + 190 - Math.floor(k / 4) * 34 - rnd() * 10;
          Object.assign(e.style, { position: "absolute", left: px - 34 + "px", top: py - 34 + "px", width: "68px", height: "68px",
            transform: `rotate(${(rnd() - 0.5) * 40}deg)` });
          obj("mail", e, tPile + k * 0.28);
          anim(e, [{ opacity: 0, transform: "translateY(-80px)" }, { opacity: 1, transform: "none" }], tPile + k * 0.28, 0.4, { ease: E.back });
        }
      }
      s.items.forEach((it, k) => {        // the phases as notes, in the order they are said
        const note = el("div", "note", A.z);
        Object.assign(note.style, { left: "0px", top: 10 + k * 104 + "px" });
        el("b", "", note, String(k + 1));
        el("span", "", note, it.label);
        slide(note, it.at, -60, 0.5);
      });
    },

    quote(s, pad) {
      pad.classList.add("center");
      const q = el("div", "q grad", pad, "“");
      pop(q, s.start + 0.2, 0.8);
      const t = el("div", "text", pad);
      const spans = words(t, s.text);
      fit(t, 4, 40);
      const span = Math.max(1.5, (s.voice_end - s.voice_start) * 0.7);
      riseWords(spans, s.start + 0.5, Math.min(0.12, span / spans.length));
      if (s.attribution) rise(el("div", "who", pad, "— " + s.attribution), s.start + 0.6 + span * 0.8);
    },

    closing(s, pad) {
      pad.classList.add("center");
      const name = V.app_name || s.title || "";
      if (/\?\s*$/.test(name)) {          // a question, not a product: a drawing instead of its first letter
        const b = el("div", "vo", pad);
        Object.assign(b.style, { position: "relative", width: "200px", height: "200px", marginBottom: "40px" });
        obj(s.object || "bulb", b, s.start + 0.25);
        pop(b, s.start + 0.25, 0.8);
      } else {
        const logo = el("div", "badge logo", pad, (name.trim()[0] || "•").toUpperCase());
        pop(logo, s.start + 0.25, 0.8);
      }
      const t = el("div", "title", pad);
      const spans = words(t, s.title);
      fit(t, 2, 56);
      riseWords(spans, s.start + 0.6, 0.08);
      if (s.subtitle) rise(el("div", "subtitle muted", pad, s.subtitle), s.start + 1.1);
      if (s.cta) {
        const cta = el("div", "cta", pad, s.cta);
        const glow = el("div", "glow", cta);
        pop(cta, s.start + 1.5, 0.7);
        anim(glow, [{ opacity: 0.9, transform: "none" }, { opacity: 0, transform: "scale(1.25, 1.6)" }], s.start + 2.3, 1.6,
          { iter: Infinity, fill: "forwards", ease: E.out });
      }
    },
  };

  // ── the whole video ────────────────────────────────────────────────────────
  function build() {
    const stage = document.getElementById("stage");
    stage.className = "theme-" + (V.theme || "midnight");
    document.body.className = stage.className + (window.RENDER || V.embedded ? "" : " preview");

    gradients(stage);
    const bg = el("div", "bg", stage);
    const dots = el("div", "dots", bg);
    anim(dots, [{ transform: "translate(0,0)" }, { transform: "translate(44px,44px)" }], 0, 9,
      { ease: E.linear, iter: Infinity });
    [["b1", 120, 70, 17], ["b2", -140, -60, 21], ["b3", -90, 110, 13]].forEach(([c, x, y, d]) =>
      anim(el("div", "blob " + c, bg), [{ transform: "translate(0,0) scale(1)" },
        { transform: `translate(${x}px,${y}px) scale(1.12)` }], 0, d, { ease: E.inOut, iter: Infinity, dir: "alternate" }));

    V.scenes.forEach((s, i) => {
      const root = el("div", "scene t-" + s.type, stage);
      const cam = el("div", "cam", root);
      const pad = el("div", "pad", cam);
      SCENES[s.type](s, pad);
      const last = i === V.scenes.length - 1;
      anim(root, [{ opacity: 0, transform: "translateY(36px) scale(.985)" }, { opacity: 1, transform: "none" }],
        s.start, 0.65);
      if (!last) anim(root, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-30px) scale(1.02)" }],
        s.end - 0.15, 0.5, { fill: "forwards", ease: E.in });
      anim(cam, [{ transform: "scale(1)" }, { transform: "scale(1.035)" }], s.start, Math.max(1, s.end - s.start + 0.5),
        { ease: E.linear });
      TICKS.push((t) => { root.style.visibility = t >= s.start - 0.02 && (last || t <= s.end + 0.4) ? "visible" : "hidden"; });
    });

    if (V.app_name && V.scenes.length > 2) {
      const brand = el("div", "brand", stage);
      if (!/\?\s*$/.test(V.app_name)) el("div", "mark", brand, V.app_name.trim()[0].toUpperCase());
      el("span", "", brand, V.app_name);
      const from = V.scenes[1].start + 0.3, to = V.scenes[V.scenes.length - 1].start;
      anim(brand, [{ opacity: 0, transform: "translateY(-20px)" }, { opacity: 1, transform: "none" }], from, 0.6);
      anim(brand, [{ opacity: 1 }, { opacity: 0 }], to, 0.4, { fill: "forwards" });
    }
    if (V.logo) brand(stage);
    if (SKETCH) captions(stage);
    if (V.embedded) return;      // on the hosted explainer's wall screen: the room's page has the progress bar
    const bar = el("div", "progress", stage);
    anim(bar, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], 0, V.duration, { ease: E.linear });
  }

  // the company: an opening card (its logo, the studio's name under it) for the first V.intro seconds, then its logo
  // in the top-right corner until the end
  function brand(stage) {
    const intro = V.intro || 0;
    if (intro > 0) {
      const card = el("div", "intro", stage);
      const logo = el("img", "", card);
      logo.src = V.logo;
      const line = el("div", "line", card);
      const name = el("div", "studio", card);
      words(name, V.studio || "").forEach((w, i) =>
        anim(w, [{ opacity: 0, transform: "translateY(40%)" }, { opacity: 1, transform: "none" }], 0.9 + i * 0.12, 0.6));
      anim(logo, [{ opacity: 0, transform: "scale(.86)", filter: "blur(8px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }], 0.15, 0.8);
      anim(line, [{ transform: "scaleX(0)" }, { transform: "none" }], 0.6, 0.7, { ease: E.inOut });
      // it fades out over the first scene's fade-in (that starts about LEAD before its first word), so there is no gap
      anim(card, [{ opacity: 1 }, { opacity: 0, transform: "scale(1.04)" }], intro + 0.1, 0.6, { fill: "forwards", ease: E.in });
      TICKS.push((t) => { card.style.visibility = t < intro + 0.8 ? "visible" : "hidden"; });
    }
    const corner = el("img", "corner-logo", stage);
    corner.src = V.logo;
    anim(corner, [{ opacity: 0, transform: "translateY(-14px)" }, { opacity: 1, transform: "none" }], Math.max(0, intro - 0.2), 0.6);
  }

  // the caption strip (sketch theme): the voice-over a few words at a time, the word being said highlighted
  function captions(stage) {
    const all = V.scenes.flatMap((s) => s.w || []);
    if (!all.length) return;
    const strip = el("div", "capstrip", stage);
    const chunks = [];
    let cur = [];
    all.forEach((w, i) => {
      cur.push(w);
      const next = all[i + 1];
      if (!next || cur.length >= 6 || (/[.!?,;:]$/.test(w[0]) && cur.length >= 2) || next[1] - w[2] > 0.45) {
        chunks.push(cur);
        cur = [];
      }
    });
    const built = chunks.map((ws, i) => {
      const c = el("span", "c", strip);
      const spans = ws.map((w, k) => el("span", "cw", c, w[0] + (k < ws.length - 1 ? " " : "")));
      const from = ws[0][1] - 0.05, to = chunks[i + 1] ? Math.min(chunks[i + 1][0][1] - 0.05, ws[ws.length - 1][2] + 0.8) : ws[ws.length - 1][2] + 0.8;
      return { c, ws, spans, from, to };
    });
    TICKS.push((t) => {
      let any = false;
      built.forEach((b) => {
        const on = t >= b.from && t < b.to;
        b.c.classList.toggle("on", on);
        if (!on) return;
        any = true;
        b.ws.forEach((w, k) => {
          b.spans[k].className = "cw " + (t >= w[1] - 0.03 && t < (b.ws[k + 1] ? b.ws[k + 1][1] - 0.03 : w[2] + 0.3) ? "now" : t >= w[1] ? "past" : "next");
        });
      });
      strip.style.visibility = any ? "visible" : "hidden";
    });
  }

  window.seek = (t) => {
    const ms = t * 1000;
    for (const a of ANIMS) a.currentTime = ms;
    for (const f of TICKS) f(t);
  };

  async function start() {
    await document.fonts.load('60px "Segoe Fluent Icons"', "");
    await document.fonts.load('800 60px "Segoe UI Variable Display"');
    if (V.theme === "sketch") await document.fonts.load('60px "Ink Free"');
    await document.fonts.ready;
    build();
    window.seek(0);
    window.READY = true;
    if (!window.RENDER && !V.embedded) preview();     // embedded: the page around it seeks it
  }

  // preview: the voice-over plays and the animation follows it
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
      if (!audio.paused) {
        window.seek(audio.currentTime);
        range.value = audio.currentTime;
      }
      time.textContent = `${clock(+range.value)} / ${clock(V.duration)}`;
      requestAnimationFrame(loop);
    };
    loop();
  }

  start();
})();
