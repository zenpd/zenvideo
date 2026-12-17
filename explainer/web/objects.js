// The explainer's drawn objects: small flat illustrations (a document, a database, an AI chip, a magnifier...) that
// the diagram scenes in player.js put on screen instead of bare icons. Each is SVG markup in a 200 x 200 box, coloured
// by the classes in player.css (so every theme recolours them), with its moving parts marked for player.js:
//   data-spin="s"        turns once every s seconds (negative: the other way); data-origin="x y" pivots it there
//   data-bob="s"         floats up and down        data-pulse="s"   swells and fades, like a signal
//   data-blink="s,delay" dims and lights again     data-grow="i"    drawn in from the left as the object appears
//   data-drop="s,delay"  falls through, again and again               data-squash="s"  narrows and widens (a turn)
//   data-tilt="s,deg"    rocks between -deg and +deg                    data-bar="s"     rises and settles (a bar)
//   data-dash="1"        a stroke drawn in as the object appears
// The names are explainer.visuals.OBJECTS (the model picks one by name), kept in step by a check there.
(() => {
  const gear = (cx, cy, r, teeth, depth) => {     // a gear's outline: teeth as trapezoids around a circle
    let d = "";
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2, s = Math.PI / teeth;
      const pts = [[r, a - s * 0.95], [r + depth, a - s * 0.5], [r + depth, a + s * 0.5], [r, a + s * 0.95]];
      pts.forEach(([rad, ang], k) => {
        d += (i === 0 && k === 0 ? "M" : "L") + (cx + rad * Math.cos(ang)).toFixed(1) + " " + (cy + rad * Math.sin(ang)).toFixed(1);
      });
    }
    return d + "Z";
  };
  const shadow = (w = 58) => `<ellipse class="sh" cx="100" cy="186" rx="${w}" ry="8"/>`;
  const page = (x, y, w, h, lines = 4, first = 0) => {
    let s = `<path class="w" d="M${x + 8} ${y}h${w - 36}l28 28v${h - 36}a8 8 0 0 1-8 8H${x + 8}a8 8 0 0 1-8-8V${y + 8}a8 8 0 0 1 8-8z"/>` +
      `<path class="a" d="M${x + w - 28} ${y}v20a8 8 0 0 0 8 8h20z"/>` +
      `<rect class="ac" x="${x + 14}" y="${y + 40}" width="${w * 0.45}" height="8" rx="4" data-grow="${first}"/>`;
    for (let i = 0; i < lines; i++) {
      s += `<rect class="ln" x="${x + 14}" y="${y + 58 + i * 16}" width="${(w - 28) * (i % 2 ? 0.8 : 1)}" height="6" rx="3" data-grow="${first + i + 1}"/>`;
    }
    return s;
  };
  const person = (cx, cy, k = 1, cls = "a") =>
    `<circle class="w" cx="${cx}" cy="${cy - 26 * k}" r="${20 * k}"/>` +
    `<path class="${cls}" d="M${cx - 38 * k} ${cy + 42 * k}c0-26 17-42 ${38 * k}-42s${38 * k} 16 ${38 * k} 42z"/>`;

  const O = {
    document: shadow(50) + page(48, 22, 104, 150, 5),
    documents: shadow(62) +
      `<g transform="rotate(-14 100 110)" opacity=".55">${page(44, 34, 96, 136, 0)}</g>` +
      `<g transform="rotate(-6 100 110)" opacity=".8">${page(50, 28, 96, 136, 0)}</g>` + page(58, 24, 96, 140, 4),
    chunks: shadow(60) + [0, 1, 2].map((i) =>
      `<g data-bob="${1.8 + i * 0.3}"><rect class="w" x="40" y="${26 + i * 52}" width="120" height="40" rx="9"/>` +
      `<rect class="a" x="40" y="${26 + i * 52}" width="12" height="40" rx="6"/>` +
      `<rect class="ln" x="62" y="${36 + i * 52}" width="${80 - i * 12}" height="6" rx="3"/>` +
      `<rect class="ln" x="62" y="${50 + i * 52}" width="${60 + i * 10}" height="6" rx="3"/></g>`).join(""),
    database: shadow(64) +
      `<path class="d" d="M40 52v96c0 14 27 25 60 25s60-11 60-25V52z"/>` +
      `<path class="a" d="M40 84c0 14 27 25 60 25s60-11 60-25v9c0 14-27 25-60 25s-60-11-60-25z" data-blink="1.6,0"/>` +
      `<path class="a" d="M40 118c0 14 27 25 60 25s60-11 60-25v9c0 14-27 25-60 25s-60-11-60-25z" data-blink="1.6,0.5"/>` +
      `<ellipse class="a" cx="100" cy="52" rx="60" ry="22"/><ellipse class="hl" cx="100" cy="52" rx="42" ry="12"/>` +
      `<circle class="good" cx="142" cy="74" r="5" data-blink="0.9,0"/><circle class="good" cx="142" cy="140" r="5" data-blink="0.9,0.4"/>`,
    vectors: shadow(56) +
      `<path class="sk" d="M50 32H36v136h14M150 32h14v136h-14"/>` +
      [0, 1, 2, 3, 4].map((r) => [0, 1, 2].map((c) =>
        `<rect class="${(r + c) % 2 ? "a" : "ac"}" x="${56 + c * 30}" y="${40 + r * 25}" width="26" height="19" rx="5" ` +
        `opacity="${0.45 + ((r * 3 + c) * 37 % 55) / 100}" data-blink="${1.4 + ((r + c) % 3) * 0.4},${(r * 3 + c) * 0.13}"/>`).join("")).join(""),
    ai: shadow(56) +
      `<rect class="skr" x="36" y="36" width="128" height="128" rx="28" data-pulse="1.8"/>` +
      [0, 1, 2, 3].map((i) => `<rect class="a2" x="${66 + i * 20}" y="38" width="8" height="16" rx="3"/>` +
        `<rect class="a2" x="${66 + i * 20}" y="146" width="8" height="16" rx="3"/>` +
        `<rect class="a2" x="38" y="${66 + i * 20}" width="16" height="8" rx="3"/>` +
        `<rect class="a2" x="146" y="${66 + i * 20}" width="16" height="8" rx="3"/>`).join("") +
      `<rect class="d" x="50" y="50" width="100" height="100" rx="20"/><rect class="a" x="66" y="66" width="68" height="68" rx="14"/>` +
      `<text x="100" y="113" text-anchor="middle" class="tx" font-size="34">AI</text>`,
    robot: shadow(54) + `<g data-bob="2.4">` +
      `<line class="sk" x1="100" y1="40" x2="100" y2="22"/><circle class="ac" cx="100" cy="20" r="8" data-pulse="1.2"/>` +
      `<rect class="a2" x="34" y="78" width="14" height="40" rx="7"/><rect class="a2" x="152" y="78" width="14" height="40" rx="7"/>` +
      `<rect class="w" x="46" y="40" width="108" height="104" rx="30"/><rect class="d" x="60" y="58" width="80" height="54" rx="20"/>` +
      `<circle class="ac" cx="84" cy="85" r="9" data-blink="2.6,0"/><circle class="ac" cx="116" cy="85" r="9" data-blink="2.6,0"/>` +
      `<rect class="a" x="80" y="124" width="40" height="7" rx="3.5"/><path class="a" d="M62 150h76l10 28H52z"/></g>`,
    user: shadow(50) + person(100, 112, 1.5),
    team: shadow(70) + person(56, 122, 1.0, "a2") + person(144, 122, 1.0, "a2") + person(100, 116, 1.25),
    chat: shadow(60) +
      `<path class="a" d="M112 30h52a14 14 0 0 1 14 14v34a14 14 0 0 1-14 14h-6l-12 14v-14h-34a14 14 0 0 1-14-14V44a14 14 0 0 1 14-14z" data-bob="2.2"/>` +
      `<path class="w" d="M38 70h86a16 16 0 0 1 16 16v46a16 16 0 0 1-16 16H72l-20 20v-20H38a16 16 0 0 1-16-16V86a16 16 0 0 1 16-16z"/>` +
      [0, 1, 2].map((i) => `<circle class="ac" cx="${58 + i * 23}" cy="109" r="8" data-blink="1.2,${i * 0.25}"/>`).join(""),
    question: shadow(52) + `<g data-bob="2"><path class="a" d="M100 26c41 0 70 26 70 60s-29 60-70 60c-9 0-17-1-25-4l-33 18 9-30c-13-11-21-26-21-44 0-34 29-60 70-60z"/>` +
      `<text x="100" y="114" text-anchor="middle" class="tx" font-size="76">?</text></g>`,
    search: shadow(56) + `<g data-bob="1.8"><line class="skw" x1="128" y1="128" x2="166" y2="166" style="stroke-width:20"/>` +
      `<circle class="w" cx="90" cy="88" r="54"/><circle class="a" cx="90" cy="88" r="40" opacity=".9"/>` +
      `<circle class="hl" cx="74" cy="72" r="13"/><circle class="sk" cx="90" cy="88" r="54" style="stroke-width:10"/></g>`,
    server: shadow(56) + [0, 1, 2].map((i) =>
      `<rect class="d" x="46" y="${30 + i * 50}" width="108" height="42" rx="9"/>` +
      `<rect class="ln" x="62" y="${48 + i * 50}" width="44" height="6" rx="3"/>` +
      `<circle class="good" cx="128" cy="${51 + i * 50}" r="5" data-blink="${0.7 + i * 0.25},${i * 0.3}"/>` +
      `<circle class="ac" cx="142" cy="${51 + i * 50}" r="5" data-blink="${1.1 + i * 0.2},${0.2 + i * 0.2}"/>`).join(""),
    cloud: shadow(66) + `<path class="w" d="M56 150a34 34 0 0 1-4-68 46 46 0 0 1 88-12 38 38 0 0 1 8 80z"/>` +
      `<g data-bob="1.4"><path class="a" d="M100 84l-24 26h15v26h18v-26h15z"/></g>`,
    gear: shadow(60) + `<path class="a" d="${gear(84, 92, 40, 10, 12)}" data-spin="8" data-origin="84 92"/>` +
      `<circle class="d" cx="84" cy="92" r="16"/>` +
      `<path class="a2" d="${gear(146, 138, 22, 8, 9)}" data-spin="-5" data-origin="146 138"/><circle class="d" cx="146" cy="138" r="8"/>`,
    chart: shadow(64) + `<path class="sk" d="M36 30v138h134" style="stroke:var(--muted)"/>` +
      [[52, 70, "a2"], [84, 100, "a"], [116, 60, "a2"], [148, 124, "a"]].map(([x, h, c], i) =>
        `<rect class="${c}" x="${x}" y="${162 - h}" width="22" height="${h}" rx="5" data-bar="${1.6 + i * 0.3}"/>`).join("") +
      `<path class="sk2" d="M48 120l36-30 32 18 40-56" data-dash="1"/><circle class="ac" cx="156" cy="52" r="7" data-pulse="1.2"/>`,
    globe: shadow(58) + `<circle class="a" cx="100" cy="96" r="70"/>` +
      `<ellipse class="skw" cx="100" cy="96" rx="30" ry="70" data-squash="3"/><ellipse class="skw" cx="100" cy="96" rx="70" ry="24"/>` +
      `<line class="skw" x1="30" y1="96" x2="170" y2="96"/><line class="skw" x1="100" y1="26" x2="100" y2="166"/>` +
      `<circle class="hl" cx="72" cy="66" r="16"/>`,
    book: shadow(66) + `<path class="a" d="M24 52c28-10 54-8 76 6 22-14 48-16 76-6v114c-28-10-54-8-76 6-22-14-48-16-76-6z"/>` +
      `<path class="w" d="M32 50c24-8 46-6 64 6v104c-18-12-40-14-64-6zM168 50c-24-8-46-6-64 6v104c18-12 40-14 64-6z"/>` +
      [0, 1, 2, 3].map((i) => `<rect class="ln" x="44" y="${76 + i * 18}" width="40" height="5" rx="2.5" data-grow="${i}"/>` +
        `<rect class="ln" x="116" y="${76 + i * 18}" width="40" height="5" rx="2.5" data-grow="${i + 4}"/>`).join(""),
    bulb: shadow(40) + `<g data-pulse="1.6">` + [[-90, 0], [-45, 0], [-135, 0], [0, 0], [180, 0]].map(([a]) => {
      const r = (a * Math.PI) / 180;
      return `<line class="sk" x1="${100 + 66 * Math.cos(r)}" y1="${84 + 66 * Math.sin(r)}" x2="${100 + 84 * Math.cos(r)}" y2="${84 + 84 * Math.sin(r)}"/>`;
    }).join("") + `</g>` +
      `<path class="gold" d="M100 32a52 52 0 0 1 30 94c-6 5-8 10-8 18H78c0-8-2-13-8-18a52 52 0 0 1 30-94z"/>` +
      `<circle class="hl" cx="84" cy="66" r="14"/><rect class="d" x="78" y="148" width="44" height="12" rx="4"/>` +
      `<rect class="d" x="84" y="164" width="32" height="10" rx="5"/>`,
    warning: shadow(64) + `<g data-bob="2"><path class="warn" d="M100 26c6 0 10 3 13 8l60 104c6 11-1 22-13 22H40c-12 0-19-11-13-22L87 34c3-5 7-8 13-8z"/>` +
      `<rect x="92" y="66" width="16" height="50" rx="8" class="dk"/><circle cx="100" cy="134" r="9" class="dk"/></g>`,
    check: shadow(56) + `<circle class="good" cx="100" cy="96" r="70"/><circle class="skg" cx="100" cy="96" r="82" data-pulse="1.6"/>` +
      `<path class="skw" d="M66 98l22 22 46-48" style="stroke-width:14" data-dash="1"/>`,
    clock: shadow(56) + `<circle class="a" cx="100" cy="96" r="72"/><circle class="w" cx="100" cy="96" r="58"/>` +
      [0, 1, 2, 3].map((i) => `<rect class="d" x="97" y="44" width="6" height="12" rx="3" transform="rotate(${i * 90} 100 96)"/>`).join("") +
      `<rect class="d" x="96" y="62" width="8" height="38" rx="4" data-spin="24" data-origin="100 96"/>` +
      `<rect class="ac" x="97" y="50" width="6" height="50" rx="3" data-spin="4" data-origin="100 96"/><circle class="d" cx="100" cy="96" r="8"/>`,
    graph: shadow(66) + `<g class="edges">` +
      [[56, 60, 112, 44], [56, 60, 92, 110], [112, 44, 152, 92], [92, 110, 152, 92], [92, 110, 60, 152], [152, 92, 140, 154], [92, 110, 140, 154]]
        .map(([a, b, c, d]) => `<line class="skm" x1="${a}" y1="${b}" x2="${c}" y2="${d}"/>`).join("") + `</g>` +
      [[56, 60, 14, "a"], [112, 44, 12, "a2"], [92, 110, 20, "ac"], [152, 92, 14, "a"], [60, 152, 11, "a2"], [140, 154, 13, "a"]]
        .map(([x, y, r, c], i) => `<circle class="${c}" cx="${x}" cy="${y}" r="${r}" data-pulse="${1.4 + i * 0.2}"/>`).join(""),
    puzzle: shadow(62) +
      `<path class="a" d="M30 60h36a14 14 0 1 1 28 0h36v36a14 14 0 1 0 0 28v36H30z"/>` +
      `<g data-bob="1.6"><path class="w" d="M136 70h40v90h-40v-30a14 14 0 1 0 0-28z"/></g>`,
    filter: shadow(40) + `<path class="a" d="M30 36h140l-52 64v54l-36 18v-72z"/><path class="hl" d="M44 44h112l-12 14H56z"/>` +
      [0, 1, 2].map((i) => `<circle class="ac" cx="${88 + i * 12}" cy="16" r="6" data-drop="1.8,${i * 0.6}"/>`).join(""),
    code: shadow(66) + `<rect class="d" x="26" y="36" width="148" height="122" rx="14"/><rect class="a" x="26" y="36" width="148" height="24" rx="12"/>` +
      `<rect class="a" x="26" y="48" width="148" height="12"/>` +
      [0, 1, 2].map((i) => `<circle class="w" cx="${44 + i * 16}" cy="48" r="5"/>`).join("") +
      `<path class="sk" d="M70 90l-20 18 20 18M130 90l20 18-20 18" style="stroke-width:9"/>` +
      `<path class="sk2" d="M108 82l-16 52" style="stroke-width:9"/>`,
    lock: shadow(52) + `<path class="sk" d="M70 92V68a30 30 0 0 1 60 0v24" style="stroke-width:14"/>` +
      `<rect class="a" x="48" y="88" width="104" height="84" rx="18"/><circle class="d" cx="100" cy="122" r="12"/>` +
      `<rect class="d" x="95" y="126" width="10" height="24" rx="5"/>`,
    shield: shadow(52) + `<path class="a" d="M100 24l64 22v46c0 40-28 70-64 84-36-14-64-44-64-84V46z"/>` +
      `<path class="hl" d="M100 38l50 17v37c0 30-20 54-50 67z"/><path class="skw" d="M72 100l20 20 38-40" style="stroke-width:13" data-dash="1"/>`,
    money: shadow(62) + [0, 1, 2, 3].map((i) =>
      `<ellipse class="gold-d" cx="78" cy="${158 - i * 22}" rx="44" ry="15"/><ellipse class="gold" cx="78" cy="${152 - i * 22}" rx="44" ry="15"/>`).join("") +
      `<g data-bob="1.8"><circle class="gold-d" cx="140" cy="84" r="38"/><circle class="gold" cx="136" cy="80" r="38"/>` +
      `<text x="136" y="96" text-anchor="middle" class="tx-dk" font-size="44">$</text></g>`,
    rocket: shadow(40) + `<g data-bob="1.2"><path class="warn" d="M86 150l14 34 14-34z" data-pulse="0.5"/>` +
      `<path class="a2" d="M70 116l-22 34 30-8zM130 116l22 34-30-8z"/>` +
      `<path class="w" d="M100 18c26 22 36 56 30 96l-8 36H78l-8-36c-6-40 4-74 30-96z"/>` +
      `<circle class="a" cx="100" cy="78" r="17"/><circle class="hl" cx="95" cy="73" r="6"/></g>`,
    phone: shadow(46) + `<rect class="d" x="58" y="18" width="84" height="164" rx="18"/><rect class="a" x="66" y="34" width="68" height="124" rx="8"/>` +
      [0, 1, 2].map((i) => `<rect class="w" x="74" y="${46 + i * 30}" width="${52 - i * 8}" height="20" rx="6" data-grow="${i}"/>`).join("") +
      `<rect class="ln" x="88" y="166" width="24" height="6" rx="3"/>`,
    building: shadow(66) + `<rect class="w" x="46" y="34" width="108" height="144" rx="8"/><rect class="a" x="38" y="26" width="124" height="16" rx="6"/>` +
      [0, 1, 2, 3].map((r) => [0, 1, 2].map((c) =>
        `<rect class="${(r + c) % 3 ? "a" : "ac"}" x="${60 + c * 30}" y="${54 + r * 26}" width="20" height="16" rx="3" ` +
        `data-blink="${2 + ((r * 3 + c) % 4) * 0.5},${(r * 3 + c) * 0.21}"/>`).join("")).join("") +
      `<rect class="d" x="88" y="150" width="24" height="28" rx="4"/>`,
    layers: shadow(64) + [2, 1, 0].map((i) =>
      `<g data-bob="${1.6 + i * 0.3}"><path class="${["a", "a2", "w"][i]}" d="M100 ${54 + i * 36}l70 30-70 30-70-30z" opacity="${1 - i * 0.12}"/></g>`).join(""),
    target: shadow(58) + `<circle class="w" cx="96" cy="100" r="70"/><circle class="a" cx="96" cy="100" r="52"/>` +
      `<circle class="w" cx="96" cy="100" r="34"/><circle class="a2" cx="96" cy="100" r="16"/>` +
      `<g data-bob="1.4"><line class="skd" x1="98" y1="98" x2="168" y2="28"/><path class="ac" d="M160 18l20 2-4 16-14-4z"/></g>`,
    link: shadow(60) + `<g data-bob="2"><rect class="sk" x="26" y="74" width="88" height="48" rx="24" style="stroke-width:16"/></g>` +
      `<rect class="sk2" x="86" y="78" width="88" height="48" rx="24" style="stroke-width:16"/>`,
    calendar: shadow(60) + `<rect class="w" x="34" y="40" width="132" height="132" rx="16"/><path class="a" d="M50 40h100a16 16 0 0 1 16 16v20H34V56a16 16 0 0 1 16-16z"/>` +
      `<rect class="d" x="62" y="26" width="10" height="28" rx="5"/><rect class="d" x="128" y="26" width="10" height="28" rx="5"/>` +
      [0, 1, 2].map((r) => [0, 1, 2, 3].map((c) =>
        `<rect class="${r === 1 && c === 2 ? "ac" : "ln"}" x="${50 + c * 27}" y="${92 + r * 24}" width="18" height="14" rx="4"` +
        `${r === 1 && c === 2 ? ' data-pulse="1.2"' : ""}/>`).join("")).join(""),
    mail: shadow(64) + `<g data-bob="2"><rect class="w" x="28" y="52" width="144" height="100" rx="14"/>` +
      `<path class="a" d="M30 60l70 52 70-52v-2a6 6 0 0 0-6-6H36a6 6 0 0 0-6 6z"/></g>`,
    star: shadow(50) + `<path class="gold" d="M100 22l22 46 50 6-37 34 10 50-45-25-45 25 10-50-37-34 50-6z" data-spin="14" data-origin="100 100"/>`,
    bank: shadow(66) + `<path class="a" d="M100 20l76 40H24z"/>` +
      [0, 1, 2, 3].map((i) => `<rect class="w" x="${40 + i * 34}" y="70" width="18" height="78" rx="4"/>`).join("") +
      `<rect class="a" x="28" y="150" width="144" height="16" rx="5"/><rect class="a2" x="22" y="168" width="156" height="12" rx="5"/>`,
    lightning: shadow(40) + `<path class="gold" d="M116 16L46 112h46l-12 74 74-104h-48z" data-pulse="1"/>`,
    speed: shadow(60) + `<path class="sk" d="M36 130a64 64 0 0 1 128 0" style="stroke-width:18;stroke:var(--card-line)"/>` +
      `<path class="sk" d="M36 130a64 64 0 0 1 104-50" style="stroke-width:18"/>` +
      `<rect class="d" x="96" y="70" width="8" height="64" rx="4" data-tilt="1.4,55" data-origin="100 130"/>` +
      `<circle class="a2" cx="100" cy="130" r="14"/>`,
    key: shadow(54) + `<g data-bob="2"><circle class="gold" cx="66" cy="96" r="38"/><circle class="d" cx="58" cy="96" r="13"/>` +
      `<path class="gold" d="M98 86h76v20h-14v18h-18v-18h-12v14H98z"/></g>`,
    cart: shadow(62) + `<path class="sk" d="M22 44h26l20 88h86l16-62H58" style="stroke-width:10"/>` +
      `<g data-bob="1.6"><rect class="a" x="70" y="70" width="34" height="34" rx="6"/><rect class="a2" x="110" y="58" width="40" height="46" rx="6"/></g>` +
      `<circle class="d" cx="80" cy="156" r="13"/><circle class="d" cx="144" cy="156" r="13"/>`,
    folder: shadow(64) + `<path class="a2" d="M28 56a10 10 0 0 1 10-10h40l14 16h70a10 10 0 0 1 10 10v88a10 10 0 0 1-10 10H38a10 10 0 0 1-10-10z"/>` +
      `<g data-bob="2">${page(62, 34, 80, 90, 2)}</g>` + `<path class="a" d="M24 94a10 10 0 0 1 10-10h132a10 10 0 0 1 10 10l-8 66a10 10 0 0 1-10 9H42a10 10 0 0 1-10-9z"/>`,
    checklist: shadow(54) + `<rect class="w" x="40" y="28" width="120" height="152" rx="14"/><rect class="a" x="72" y="18" width="56" height="22" rx="8"/>` +
      [0, 1, 2].map((i) => `<rect class="good" x="56" y="${62 + i * 36}" width="22" height="22" rx="6"/>` +
        `<path class="skw" d="M61 ${73 + i * 36}l5 5 8-9" style="stroke-width:4" data-dash="1"/>` +
        `<rect class="ln" x="88" y="${70 + i * 36}" width="${56 - i * 10}" height="7" rx="3.5" data-grow="${i}"/>`).join(""),
    tower: shadow(52) + `<rect class="d" x="52" y="16" width="96" height="164" rx="12"/>` +
      `<rect class="w" x="64" y="30" width="72" height="64" rx="10"/>` +
      [0, 1, 2, 3].map((i) => `<rect class="ln" x="66" y="${108 + i * 14}" width="50" height="6" rx="3"/>` +
        `<circle class="good" cx="128" cy="${111 + i * 14}" r="4" data-blink="${0.8 + i * 0.3},${i * 0.2}"/>`).join("") +
      `<rect class="a" x="52" y="16" width="96" height="9" rx="4"/>`,
    heart: shadow(54) + `<path class="bad" d="M100 170C38 126 22 98 22 70a38 38 0 0 1 78-16 38 38 0 0 1 78 16c0 28-16 56-78 100z" data-pulse="0.9"/>`,
    scale: shadow(60) + `<rect class="d" x="96" y="40" width="8" height="128" rx="4"/><rect class="d" x="62" y="166" width="76" height="12" rx="6"/>` +
      `<g data-tilt="2.4,7" data-origin="100 46"><rect class="a" x="30" y="42" width="140" height="8" rx="4"/>` +
      `<path class="a2" d="M24 96a24 12 0 0 0 48 0zM128 96a24 12 0 0 0 48 0z"/>` +
      `<path class="skm" d="M48 50L26 96M48 50l22 46M152 50l-22 46M152 50l22 46"/></g><circle class="ac" cx="100" cy="40" r="10"/>`,
  };
  const ALIASES = { brain: "ai", model: "ai", llm: "ai", network: "graph", web: "globe", idea: "bulb", time: "clock",
    people: "team", security: "lock", file: "document", files: "documents", data: "database", vector: "vectors",
    split: "chunks", answer: "chat", cost: "money", growth: "chart", goal: "target", fast: "speed" };
  // where a face goes on an object (x, y, size) - the sketch theme turns these objects into characters
  window.OBJECT_FACES = { tower: [100, 62, 1], database: [100, 118, 0.9], mail: [100, 128, 0.85], cloud: [100, 128, 0.85],
    document: [100, 136, 0.75], chat: [80, 112, 0.75], phone: [100, 116, 0.8] };
  window.OBJECTS = O;
  window.objectSvg = (name) => O[name] || O[ALIASES[name]] || null;
})();
