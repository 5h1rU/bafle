import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// THE PALETTES, WRITTEN OUT

// A theme is designed as five colours, a gradient from one end to the other
// (`PALETTES`). The app is not drawn in five colours: it has a ground, a
// panel, words, an accent, an island, each a token, each on the light page
// and on the dark one. This writes every token of every palette from its
// five, into the sheet the app is drawn by (`src/theme/palettes.css`) and
// into the page it is launched from (`index.html`, between the two marks),
// so that a palette is added by adding its five colours here and its name to
// `src/theme/themes.ts`, and running this (`pnpm palettes`).
//
// How a token is made: Aubergine, the mark's own palette, is the measure.
// Each of its tokens has a lightness and a strength (OKLCH), which is what
// makes one readable on another. Every other palette takes those very
// lightnesses, at the hue of one of its five colours: the grounds at the hue
// of its pale end, the words and the dark page at the hue of its deep end,
// the accent and the island's light at the hues of the two colours that say
// what the palette is. So what can be read in Aubergine can be read in all
// of them, and `--check` says so in numbers.

// COLOUR

const channelsOf = (hex) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

const linear = (channel) =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;

const encoded = (channel) =>
  channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055;

/** A colour as its lightness, its strength and its hue, in OKLCH. */
const lchOf = (hex) => {
  const [red, green, blue] = channelsOf(hex).map((channel) => linear(channel / 255));
  const long = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const medium = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const short = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  const a = 1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short;
  const b = 0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short;
  return {
    lightness: 0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short,
    chroma: Math.hypot(a, b),
    hue: (Math.atan2(b, a) * 180) / Math.PI,
  };
};

const linearOf = ({ lightness, chroma, hue }) => {
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const long = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ];
};

const canBeShown = (colour) =>
  linearOf(colour).every((channel) => channel >= -1e-4 && channel <= 1 + 1e-4);

/** The colour as a screen can show it: as light, at its hue, and as strong as a screen has it there. */
const hexOf = (colour) => {
  let chroma = colour.chroma;
  if (!canBeShown(colour)) {
    let [shown, refused] = [0, colour.chroma];
    for (let step = 0; step < 30; step += 1) {
      const tried = (shown + refused) / 2;
      if (canBeShown({ ...colour, chroma: tried })) shown = tried;
      else refused = tried;
    }
    chroma = shown;
  }
  const channels = linearOf({ ...colour, chroma }).map((channel) =>
    Math.round(encoded(Math.min(1, Math.max(0, channel))) * 255),
  );
  return `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
};

const luminance = (hex) => {
  const [red, green, blue] = channelsOf(hex).map((channel) => linear(channel / 255));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};

/** How far apart two colours are for whoever reads one on the other (WCAG). */
const contrast = (one, other) => {
  const [lighter, darker] = [luminance(one), luminance(other)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
};

const between = (value, least, most) => Math.min(most, Math.max(least, value));

// THE PALETTES

/**
 * Each palette as it was designed: its name, and its five colours from one
 * end of its gradient to the other. Then which of the five says what:
 * `accent` is the colour of what is lit and pressed, on the light page, and
 * `accentDark` on the dark one, where it is another only when the first would
 * be lost there; `glow` is the island's light. The grounds take the hue of
 * its palest colour and the words that of its deepest, unless `paper` and
 * `ink` say which.
 */
const PALETTES = [
  {
    id: "AuroraNight",
    stops: ["#0b1033", "#3b1e8a", "#2e8bc0", "#4ff0b4", "#d6ffe9"],
    accent: 1,
    accentDark: 3,
    glow: 3,
  },
  {
    id: "MangoTango",
    stops: ["#fff1b8", "#ffc24b", "#ff8a3d", "#f2545b", "#8e1f4a"],
    accent: 2,
    glow: 3,
  },
  {
    id: "Watermelon",
    stops: ["#ffe3e3", "#ff8fa3", "#ff4d6d", "#6fd08c", "#1f7a4c"],
    accent: 2,
    glow: 3,
  },
  {
    id: "SeaGlass",
    stops: ["#f2fff9", "#c7f2e3", "#8fd9c4", "#58a7a0", "#2f5d62"],
    accent: 3,
    glow: 2,
  },
  {
    id: "NeonCitrus",
    stops: ["#f4ff61", "#b8f94a", "#4fe08a", "#12b5a6", "#0a5c7a"],
    accent: 3,
    glow: 1,
  },
  {
    id: "DesertSand",
    stops: ["#fff5e1", "#f4d6a0", "#e0a96d", "#b5674d", "#5e3023"],
    accent: 3,
    glow: 2,
  },
  {
    id: "LilacHaze",
    stops: ["#f6f0ff", "#dcc8ff", "#b49cff", "#7c6cf2", "#3b2e9e"],
    accent: 3,
    glow: 2,
  },
  {
    id: "CoralReef",
    stops: ["#ffe5d9", "#ffb4a2", "#ff6f61", "#e63e6d", "#6b1e4f"],
    accent: 3,
    glow: 2,
  },
  {
    id: "DeepOcean",
    stops: ["#e0f7ff", "#7fd4f5", "#2a8fd8", "#1446a0", "#0a1a4a"],
    accent: 3,
    glow: 2,
  },
  {
    id: "MatchaLatte",
    stops: ["#f7f3e3", "#dce6b8", "#a9c97a", "#5e8f4a", "#24452c"],
    accent: 3,
    glow: 2,
  },
  {
    id: "CottonCandy",
    stops: ["#ffd6ec", "#ffb3de", "#d6b8ff", "#a9c8ff", "#c9f2ff"],
    accent: 2,
    glow: 1,
    paper: 0,
    ink: 2,
  },
  {
    id: "Volcanic",
    stops: ["#0d0d0d", "#3a0a0a", "#a10e0e", "#ff4d1c", "#ffb347"],
    accent: 2,
    accentDark: 4,
    glow: 3,
  },
  {
    id: "TropicalPunch",
    stops: ["#ffe14d", "#ff9f1c", "#ff4f79", "#b5179e", "#5a189a"],
    accent: 3,
    glow: 1,
  },
  {
    id: "SteelSky",
    stops: ["#f1f5f9", "#cbd5e1", "#94a3b8", "#475569", "#0f172a"],
    accent: 3,
    glow: 2,
  },
  {
    id: "RoseGold",
    stops: ["#fff4ec", "#f8d7c9", "#e8a598", "#c27c7e", "#7a4a57"],
    accent: 3,
    glow: 2,
  },
  {
    id: "CherryCola",
    stops: ["#ffe4e1", "#f28b82", "#c0262e", "#6e0f1a", "#2a0a0d"],
    accent: 2,
    glow: 1,
  },
  {
    id: "ElectricDream",
    stops: ["#00f5d4", "#00bbf9", "#4361ee", "#9b5de5", "#f15bb5"],
    accent: 2,
    accentDark: 0,
    glow: 4,
  },
  {
    id: "Peacock",
    stops: ["#0b3d2e", "#0f7b6c", "#1c9bb8", "#3e5fd9", "#2a1e7a"],
    accent: 3,
    accentDark: 2,
    glow: 1,
    ink: 0,
  },
  {
    id: "GrapeSoda",
    stops: ["#f3e8ff", "#c084fc", "#9333ea", "#6b21a8", "#2e1065"],
    accent: 2,
    glow: 1,
  },
  {
    id: "MidnightBloom",
    stops: ["#0a0a1f", "#2a1650", "#7b2cbf", "#e05297", "#ffc2e0"],
    accent: 2,
    accentDark: 3,
    glow: 3,
  },
];

/**
 * Aubergine, as it was drawn by hand: the measure the others are made by,
 * written out as it is. Its five are its own orchid going down to the
 * speaker's deep aubergine.
 */
const AUBERGINE = {
  id: "Aubergine",
  stops: ["#efdfec", "#e3a6d8", "#c45bb4", "#6e2763", "#46203f"],
  light: {
    canvas: "#fbf7fa",
    panel: "#f3eaf1",
    ink: "#24121f",
    muted: "#6e5c6a",
    line: "#e4d6e1",
    tile: "#e9dce6",
    accent: "#6e2763",
    "accent-wash": "#efdfec",
    record: "#150e13",
    signal: "#d48d9e",
    "signal-fade": "#a67fa4",
    night: "#160f15",
    "crash-canvas": "#160f15",
    "crash-ink": "#f9f5f8",
    "crash-muted": "#c3b5bf",
    "crash-orchid": "#f2d2ef",
    "on-island": "#24121f",
    "island-muted": "#6e5c6a",
    "island-control": "#46203f",
    "on-island-control": "#f6e9f3",
    "island-light": "#c45bb4",
    "island-light-head": "#5e1f55",
    "player-rail": "#e4d6e1",
    "player-time": "#6e5c6a",
  },
  dark: {
    canvas: "#160f15",
    panel: "#201620",
    ink: "#f5edf3",
    muted: "#b2a3af",
    line: "#34262f",
    tile: "#2c2029",
    accent: "#e3a6d8",
    "accent-wash": "#3b2036",
    "on-accent": "#24121f",
    record: "#33262f",
    island: "#2b1f29",
    "on-island": "#f7f0f5",
    "island-muted": "#b8aab5",
    "island-control": "#efc5e6",
    "on-island-control": "#37162f",
    "island-light": "#e48ad6",
    "island-light-head": "#fff0fb",
    "player-rail": "#594753",
    "player-time": "#d5c7d2",
  },
};

// A PALETTE'S TOKENS

/** A colour of the five with too little strength to have a hue of its own: a grey, a black. */
const GREY_UNDER = 0.012;

/** The hue a colour of the five gives: its own, or its neighbour's when it is a grey. */
const hueOf = (stops, at) => {
  const order = [at, at + 1, at - 1, at + 2, at - 2].filter(
    (each) => each >= 0 && each < stops.length,
  );
  const found = order.find((each) => lchOf(stops[each]).chroma >= GREY_UNDER) ?? at;
  return lchOf(stops[found]).hue;
};

const tokensOf = ({ stops, accent, accentDark = accent, glow, paper, ink }) => {
  const measured = stops.map(lchOf);
  const byLightness = measured.map((each, at) => [each.lightness, at]).sort(([a], [b]) => a - b);
  const paperAt = paper ?? byLightness.at(-1)[1];
  const inkAt = ink ?? byLightness[0][1];
  // NOTE: how strong the grounds and the words are goes by how strong the
  // palette's own ends are: a palette of greys stays grey, and one whose
  // pale end is a yellow has a ground that is seen to be warm.
  const paperStrength = between(measured[paperAt].chroma / 0.04, 0.25, 1.6);
  const inkStrength = between(measured[inkAt].chroma / 0.06, 0.25, 1.5);
  const pale = (lightness, chroma) =>
    hexOf({ lightness, chroma: chroma * paperStrength, hue: hueOf(stops, paperAt) });
  const deep = (lightness, chroma) =>
    hexOf({ lightness, chroma: chroma * inkStrength, hue: hueOf(stops, inkAt) });
  // NOTE: a colour of the five keeps its own strength as it is brought to a
  // token's lightness, up to what a screen can show there.
  const of = (at, lightness, share = 1, most = 0.2) =>
    hexOf({
      lightness,
      chroma: Math.min(most, measured[at].chroma * share),
      hue: hueOf(stops, at),
    });
  const wash = (at, lightness, chroma) => hexOf({ lightness, chroma, hue: hueOf(stops, at) });

  const night = deep(0.18, 0.017);
  const light = {
    canvas: pale(0.98, 0.006),
    panel: pale(0.946, 0.013),
    ink: deep(0.213, 0.037),
    muted: deep(0.497, 0.031),
    line: pale(0.891, 0.021),
    tile: pale(0.908, 0.019),
    accent: of(accent, 0.43, 1, 0.17),
    "accent-wash": wash(accent, 0.92, 0.03),
    record: deep(0.175, 0.015),
    signal: of(glow, 0.72, 0.6, 0.11),
    "signal-fade": of(accent, 0.646, 0.5, 0.08),
    night,
    "crash-canvas": night,
    "crash-ink": pale(0.974, 0.006),
    "crash-muted": pale(0.788, 0.021),
    "crash-orchid": wash(accentDark, 0.899, 0.052),
    "on-island": deep(0.213, 0.037),
    "island-muted": deep(0.497, 0.031),
    "island-control": of(inkAt === accent ? accentDark : inkAt, 0.309, 1, 0.09),
    "on-island-control": pale(0.947, 0.019),
    "island-light": of(glow, 0.63, 1.1, 0.19),
    "island-light-head": of(glow, 0.357, 1, 0.12),
    "player-rail": pale(0.891, 0.021),
    "player-time": deep(0.497, 0.031),
  };
  const dark = {
    canvas: night,
    panel: deep(0.217, 0.024),
    ink: pale(0.954, 0.012),
    muted: pale(0.732, 0.024),
    line: deep(0.289, 0.026),
    tile: deep(0.262, 0.024),
    accent: of(accentDark, 0.8, 0.85, 0.14),
    "accent-wash": wash(accentDark, 0.288, 0.054),
    "on-accent": deep(0.213, 0.037),
    record: deep(0.287, 0.025),
    island: deep(0.258, 0.026),
    "on-island": pale(0.962, 0.01),
    "island-muted": pale(0.753, 0.022),
    "island-control": of(accentDark, 0.87, 0.6, 0.09),
    "on-island-control": wash(accentDark, 0.26, 0.065),
    "island-light": of(glow, 0.752, 1, 0.16),
    "island-light-head": wash(glow, 0.97, 0.022),
    "player-rail": deep(0.421, 0.031),
    "player-time": pale(0.844, 0.022),
  };
  return { light, dark };
};

const EVERY_PALETTE = [
  AUBERGINE,
  ...PALETTES.map((palette) => ({ ...palette, ...tokensOf(palette) })),
];

// WHAT IS WRITTEN

const gradientOf = (stops) =>
  `linear-gradient(to bottom, ${stops.map((stop, at) => `${stop} ${at * 25}%`).join(", ")})`;

const block = (selector, lines, indent = "") =>
  `${indent}${selector} {\n${lines.map((line) => `${indent}  ${line}`).join("\n")}\n${indent}}`;

const coloursOf = (tokens) =>
  Object.entries(tokens).map(([name, value]) => `--color-${name}: ${value};`);

const sheetOf = ({ id, stops, light, dark }) => {
  const selector = (indent) =>
    id === "Aubergine" ? `:root,\n${indent}[data-theme="${id}"]` : `[data-theme="${id}"]`;
  return [
    `/* ${id} */`,
    "",
    block(selector(""), [
      ...coloursOf(light),
      `--night-channels: ${channelsOf(light.night).join(" ")};`,
      `--shadow-channels: ${channelsOf(light["island-control"]).join(" ")};`,
      `--background-image-theme: ${gradientOf(stops)};`,
    ]),
    "",
    `@media (prefers-color-scheme: dark) {\n${block(selector("  "), coloursOf(dark), "  ")}\n}`,
  ].join("\n");
};

const SHEET_HEAD = `/* THE PALETTES

   NOTE: written by scripts/palettes.mjs (\`pnpm palettes\`), from each
   palette's five colours: a palette is changed there, and not here.

   A theme is a palette: the colours of the app's tokens (\`@theme\` in
   styles.css), each said twice, for the light page and for the dark one. The
   listener chooses one in Settings, and the document says which on its root
   (\`data-theme\`, written by \`PaintTheme\` in App.ts and, before anything is
   drawn, by the page itself, in index.html). A document that says none is
   Aubergine, the mark's own.

   Each palette is two blocks, and each block says every token the palette
   decides: no palette leans on another's value. What is the same in every
   palette (what went wrong, what stands over a picture, the island's white
   on the light page) is not here, and stays as styles.css has it.

   A palette is found by its name on any element, not on the root alone, so
   that a piece of the page can be drawn in a palette that is not the page's:
   Settings draws each theme's picture in its own colours that way.

   A palette is designed as five colours, a gradient
   (\`--background-image-theme\`, which is how Settings pictures it). The
   tokens are made from the five to Aubergine's measure: each token as light
   as Aubergine's, at the hue of one of the five, so what can be read on one
   palette can be read on all of them. The night a picture's veil ends in is
   the palette's dark page, as Aubergine's is, and is said once more as its
   three channels, for the veils (\`--night-channels\`). \`--shadow-channels\`
   is the colour of the shadow that tells the island from the light page:
   the palette's deepest, its main control's.

   NOTE: the order is the cascade's. A palette's name is as specific as
   \`:root\`, so Aubergine's dark block, which is every document's until it
   says otherwise, comes before the others, and each palette's dark block
   after its light one.

   NOTE: Aubergine's colours on the light page are \`@theme\`'s own values too,
   since Tailwind makes a token's utilities from what stands there. A test
   holds the two to each other (\`test/theme.test.ts\`). */
`;

const sheet = `${SHEET_HEAD}\n${EVERY_PALETTE.map(sheetOf).join("\n\n")}\n`;

/** What the launch page says of a palette, before any sheet is there (index.html). */
const launchOf = ({ id, light, dark }) =>
  block(
    id === "Aubergine" ? ":root" : `:root[data-theme="${id}"]`,
    [
      `--launch-ground: ${light["accent-wash"]};`,
      `--launch-mark: ${light["island-control"]};`,
      `--launch-canvas: ${light.canvas};`,
      `--launch-ground-dark: ${dark.canvas};`,
      `--launch-mark-dark: ${light["accent-wash"]};`,
    ],
    "      ",
  );

const LAUNCH_FROM = "/* palettes: written by scripts/palettes.mjs */";
const LAUNCH_TO = "/* palettes: end */";

const launch = `${LAUNCH_FROM}\n${EVERY_PALETTE.map(launchOf).join("\n")}\n      ${LAUNCH_TO}`;

// WHETHER IT CAN BE READ

/** Each pair of tokens one of which is read on the other, and how far apart it has to be at the least. */
const READ_ON = [
  ["ink", "canvas", 7],
  ["muted", "canvas", 4.5],
  ["muted", "panel", 4.5],
  ["accent", "canvas", 4.5],
  ["accent", "accent-wash", 4.5],
  ["on-island-control", "island-control", 4.5],
];

const check = () => {
  const faults = EVERY_PALETTE.flatMap(({ id, light, dark }) =>
    [
      ...READ_ON.map(([one, other, least]) => [
        "light",
        one,
        other,
        least,
        light[one],
        light[other],
      ]),
      ["light", "white", "accent", 4.5, "#ffffff", light.accent],
      ...READ_ON.map(([one, other, least]) => ["dark", one, other, least, dark[one], dark[other]]),
      ["dark", "on-accent", "accent", 4.5, dark["on-accent"], dark.accent],
      ["dark", "on-island", "island", 7, dark["on-island"], dark.island],
    ].flatMap(([scheme, one, other, least, read, on]) => {
      const apart = contrast(read, on);
      return apart >= least
        ? []
        : [`${id}, ${scheme}: ${one} on ${other} is ${apart.toFixed(2)}, under ${least}`];
    }),
  );
  if (faults.length > 0) throw new Error(`Some palettes cannot be read:\n${faults.join("\n")}`);
  console.log(`${EVERY_PALETTE.length} palettes, each read on its own grounds.`);
};

// THE FILES

const pathOf = (relative) => fileURLToPath(new URL(relative, import.meta.url));

check();
if (!process.argv.includes("--check")) {
  writeFileSync(pathOf("../src/theme/palettes.css"), sheet);
  const page = readFileSync(pathOf("../index.html"), "utf8");
  const [from, to] = [page.indexOf(LAUNCH_FROM), page.indexOf(LAUNCH_TO)];
  if (from < 0 || to < 0) throw new Error("index.html has no place marked for the palettes");
  writeFileSync(
    pathOf("../index.html"),
    `${page.slice(0, from)}${launch}${page.slice(to + LAUNCH_TO.length)}`,
  );
  console.log("Written: src/theme/palettes.css, and the palettes of index.html.");
}
