import * as Schema from "effect/Schema";

// THE THEMES

// A theme is a palette: the colours the app's tokens take, on the light page
// and on the dark one (`theme/palettes.css`). The listener chooses one in
// Settings (`pages/SettingsPage.ts`), the shell's Model holds it, and the
// document says which on its root, where the palettes' sheet finds it.

/**
 * The palettes, in the order Settings offers them. Aubergine is the mark's
 * own, and the one a document that says none is drawn in. Each of the others
 * was designed as five colours, from which its tokens are written out
 * (`scripts/palettes.mjs`): a palette is added by adding its five there and
 * its name here.
 */
export const Theme = Schema.Literals([
  "Aubergine",
  "AuroraNight",
  "MangoTango",
  "Watermelon",
  "SeaGlass",
  "NeonCitrus",
  "DesertSand",
  "LilacHaze",
  "CoralReef",
  "DeepOcean",
  "MatchaLatte",
  "CottonCandy",
  "Volcanic",
  "TropicalPunch",
  "SteelSky",
  "RoseGold",
  "CherryCola",
  "ElectricDream",
  "Peacock",
  "GrapeSoda",
  "MidnightBloom",
]);
export type Theme = typeof Theme.Type;

/**
 * What each theme is called. A palette's name is its own, as a song's title
 * is: it is the same whatever language the app speaks.
 */
export const THEME_NAMES: Readonly<Record<Theme, string>> = {
  Aubergine: "Aubergine",
  AuroraNight: "Aurora Night",
  MangoTango: "Mango Tango",
  Watermelon: "Watermelon",
  SeaGlass: "Sea Glass",
  NeonCitrus: "Neon Citrus",
  DesertSand: "Desert Sand",
  LilacHaze: "Lilac Haze",
  CoralReef: "Coral Reef",
  DeepOcean: "Deep Ocean",
  MatchaLatte: "Matcha Latte",
  CottonCandy: "Cotton Candy",
  Volcanic: "Volcanic",
  TropicalPunch: "Tropical Punch",
  SteelSky: "Steel Sky",
  RoseGold: "Rosé Gold",
  CherryCola: "Cherry Cola",
  ElectricDream: "Electric Dream",
  Peacock: "Peacock",
  GrapeSoda: "Grape Soda",
  MidnightBloom: "Midnight Bloom",
};

/** Every theme, in the order Settings offers them. */
export const THEMES: ReadonlyArray<Theme> = Theme.literals;

export const DEFAULT_THEME: Theme = "Aubergine";

export const isTheme = Schema.is(Theme);

/** Where an element says which palette it is drawn in: the document's root for the page, and any piece for itself. */
export const THEME_ATTRIBUTE = "data-theme";

// THE DOCUMENT

/** Marks the colour a `theme-color` carries for the page's own ground (`PaintSystemBar` in `App.ts`). */
export const CANVAS_ATTRIBUTE = "data-canvas";

/**
 * What the page says of a palette for what stands outside the app, as
 * variables on its root (index.html): the ground the mark stands on while the
 * app launches and the ground of the app's pages, on the light page, and the
 * one ground that is both on the dark one.
 */
const LAUNCH_GROUNDS = {
  Light: { ground: "--launch-ground", canvas: "--launch-canvas" },
  Dark: { ground: "--launch-ground-dark", canvas: "--launch-ground-dark" },
} as const;

/**
 * Says on the document which palette it is drawn in, and gives the bar a
 * phone draws over the installed app that palette's grounds ("How it looks
 * and installs", 8): each `theme-color` keeps the ground it was showing, the
 * mark's or the page's, in the new palette.
 *
 * NOTE: the grounds are read from the page's own variables, which stand
 * before the style sheet does (index.html). A document without them, a
 * test's, is left with the colours it has.
 */
export const paintTheme = (theme: Theme): void => {
  const root = document.documentElement;
  root.setAttribute(THEME_ATTRIBUTE, theme);
  const said = getComputedStyle(root);
  document
    .querySelectorAll<HTMLMetaElement>(`meta[name="theme-color"][${CANVAS_ATTRIBUTE}]`)
    .forEach((colour) => {
      const names = LAUNCH_GROUNDS[colour.media.includes("dark") ? "Dark" : "Light"];
      const ground = said.getPropertyValue(names.ground).trim();
      const canvas = said.getPropertyValue(names.canvas).trim();
      if (ground === "" || canvas === "") return;
      const showsPage = colour.content === colour.getAttribute(CANVAS_ATTRIBUTE);
      colour.setAttribute(CANVAS_ATTRIBUTE, canvas);
      colour.content = showsPage ? canvas : ground;
    });
};
