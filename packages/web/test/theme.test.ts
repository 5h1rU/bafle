import * as Effect from "effect/Effect";
import { afterEach, describe, expect, test } from "vite-plus/test";
import indexHtml from "../index.html?raw";
import palettes from "../src/theme/palettes.css?raw";
import styles from "../src/styles.css?raw";
import { PaintSystemBar, PaintTheme, SayLanguage } from "../src/App.ts";
import * as Preferences from "../src/services/Preferences.ts";
import { DEFAULT_THEME, THEMES, type Theme, paintTheme } from "../src/theme/themes.ts";
import { languageAmong } from "../src/words/languages.ts";

import "../src/styles.css";

// THE THEMES

// A theme is said in three places, which have to agree: the palettes' sheet,
// which the app is drawn by; `@theme`, whose values are the mark's own on the
// light page; and the page the app is launched from, which says each theme's
// grounds before any sheet is there. All three are read as they are written,
// so none can be changed without this hearing of it. Then what the document
// is told when a theme is chosen, by the app and by the page itself, and what
// the device keeps of it.

type Scheme = "light" | "dark";

/** The custom properties a block of a sheet declares, by name. */
const declared = (block: string): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Array.from(block.matchAll(/(--[\w-]+):\s*([^;]+);/g), ([, name, value]) => [name, value]),
  );

/** Each rule of the palettes' sheet that names `theme`, in order: its light block, then its dark one. */
const blocksOf = (theme: Theme): ReadonlyArray<Readonly<Record<string, string>>> =>
  Array.from(
    palettes.matchAll(new RegExp(`\\[data-theme="${theme}"\\] \\{([^}]*)\\}`, "g")),
    ([, block]) => declared(block ?? ""),
  );

const paletteOf = (theme: Theme, scheme: Scheme): Readonly<Record<string, string>> => {
  const [light, dark] = blocksOf(theme);
  if (light === undefined || dark === undefined) throw new Error(`${theme} has no two blocks`);
  return scheme === "light" ? light : dark;
};

const launchPage = new DOMParser().parseFromString(indexHtml, "text/html");
const launchStyle = launchPage.querySelector("head > style")?.textContent ?? "";

/** What the launch page says of a theme: its variables, as its style has them. */
const launchOf = (theme: Theme): Readonly<Record<string, string>> => {
  const selector = theme === DEFAULT_THEME ? ":root" : `:root\\[data-theme="${theme}"\\]`;
  const block = new RegExp(`${selector} \\{([^}]*)\\}`).exec(launchStyle)?.[1];
  if (block === undefined) throw new Error(`index.html says nothing of ${theme}`);
  return declared(block);
};

describe("the palettes", () => {
  test("each says every colour the mark's own says, light and dark: none leans on another's", () => {
    for (const scheme of ["light", "dark"] as const) {
      const names = Object.keys(paletteOf(DEFAULT_THEME, scheme));
      expect(names.length).toBeGreaterThan(15);
      for (const theme of THEMES) {
        expect(Object.keys(paletteOf(theme, scheme)), `${theme}, ${scheme}`).toEqual(names);
      }
    }
  });

  test("the mark's own, on the light page, is what `@theme` has: the two are one palette", () => {
    const theme = declared(/@theme \{([\s\S]*?)\n\}/.exec(styles)?.[1] ?? "");
    const light = paletteOf(DEFAULT_THEME, "light");
    for (const [name, value] of Object.entries(light)) {
      // NOTE: the channels are said by a palette alone, `@theme` has none.
      if (name.startsWith("--color-")) expect(theme[name], name).toBe(value);
    }
  });

  test("the night is the palette's dark page, and is said once more as its three channels", () => {
    for (const theme of THEMES) {
      const light = paletteOf(theme, "light");
      const night = light["--color-night"] ?? "";
      expect(night, theme).toBe(paletteOf(theme, "dark")["--color-canvas"]);
      expect(light["--color-crash-canvas"], theme).toBe(night);
      const channels = [1, 3, 5].map((at) => Number.parseInt(night.slice(at, at + 2), 16));
      expect(light["--night-channels"], theme).toBe(channels.join(" "));
    }
  });

  test("the page the app is launched from says each theme's grounds as the palette has them", () => {
    for (const theme of THEMES) {
      const light = paletteOf(theme, "light");
      expect(launchOf(theme), theme).toEqual({
        "--launch-ground": light["--color-accent-wash"],
        "--launch-mark": light["--color-island-control"],
        "--launch-canvas": light["--color-canvas"],
        "--launch-ground-dark": paletteOf(theme, "dark")["--color-canvas"],
        "--launch-mark-dark": light["--color-accent-wash"],
      });
    }
  });
});

describe("the document", () => {
  const root = document.documentElement;

  afterEach(() => {
    root.removeAttribute("data-theme");
    root.lang = "en";
    document.head.querySelectorAll("[data-from-launch-page]").forEach((each) => each.remove());
    localStorage.clear();
  });

  /** What a colour written as hex is once the browser has computed it. */
  const computed = (hex: string): string => {
    const [red, green, blue] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
    return `rgb(${red}, ${green}, ${blue})`;
  };

  const groundOf = (element: Element): string => getComputedStyle(element).backgroundColor;

  /** A piece that is the page's ground, drawn in the document or in a piece of it. */
  const canvasIn = (parent: Element): HTMLElement => {
    const piece = document.createElement("div");
    piece.className = "bg-canvas";
    parent.append(piece);
    return piece;
  };

  test("is drawn in the theme its root says, and a piece that names another is drawn in its own", () => {
    const piece = canvasIn(document.body);
    const swatch = document.createElement("div");
    swatch.setAttribute("data-theme", "Aubergine");
    document.body.append(swatch);
    const inSwatch = canvasIn(swatch);
    for (const theme of THEMES) {
      paintTheme(theme);
      expect(root.getAttribute("data-theme")).toBe(theme);
      expect(groundOf(piece), theme).toBe(
        computed(paletteOf(theme, "light")["--color-canvas"] ?? ""),
      );
      expect(groundOf(inSwatch), theme).toBe(
        computed(paletteOf("Aubergine", "light")["--color-canvas"] ?? ""),
      );
    }
    piece.remove();
    swatch.remove();
  });

  /** The launch page's own style and its two `theme-color`, in this document. */
  const withLaunchPage = (): ReadonlyArray<HTMLMetaElement> => {
    const style = document.createElement("style");
    style.textContent = launchStyle;
    const colours = Array.from(
      launchPage.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'),
      (colour) => document.importNode(colour, true),
    );
    for (const each of [style, ...colours]) {
      each.setAttribute("data-from-launch-page", "");
      document.head.append(each);
    }
    return colours;
  };

  const barOf = (colours: ReadonlyArray<HTMLMetaElement>) =>
    colours.map((colour) => [colour.content, colour.dataset["canvas"]]);

  test("a theme chosen gives the bar a phone draws that theme's grounds, the mark's until the app has launched and the page's after", async () => {
    const colours = withLaunchPage();
    await Effect.runPromise(PaintTheme.make({ theme: "MangoTango" }).effect);
    const mango = launchOf("MangoTango");
    expect(barOf(colours)).toEqual([
      [mango["--launch-ground"], mango["--launch-canvas"]],
      [mango["--launch-ground-dark"], mango["--launch-ground-dark"]],
    ]);
    await Effect.runPromise(PaintSystemBar.make({}).effect);
    await Effect.runPromise(PaintTheme.make({ theme: "Volcanic" }).effect);
    const volcanic = launchOf("Volcanic");
    expect(barOf(colours)).toEqual([
      [volcanic["--launch-canvas"], volcanic["--launch-canvas"]],
      [volcanic["--launch-ground-dark"], volcanic["--launch-ground-dark"]],
    ]);
  });

  test("the page says the theme it kept before anything is drawn, as the app does once it starts", () => {
    const script = launchPage.querySelector("head > script:not([src])")?.textContent ?? "";
    expect(script).toContain(`"${Preferences.KEPT_UNDER.theme}"`);
    const run = new Function(script);
    for (const theme of THEMES) {
      root.removeAttribute("data-theme");
      document.head.querySelectorAll("[data-from-launch-page]").forEach((each) => each.remove());
      const byPage = withLaunchPage();
      localStorage.setItem(Preferences.KEPT_UNDER.theme, theme);
      run();
      expect(root.getAttribute("data-theme")).toBe(theme);
      const said = barOf(byPage);
      // The app, from the page as it was written.
      root.removeAttribute("data-theme");
      document.head.querySelectorAll("[data-from-launch-page]").forEach((each) => each.remove());
      const byApp = withLaunchPage();
      paintTheme(theme);
      expect(said, theme).toEqual(barOf(byApp));
    }
    // With nothing kept the page is left as it is written.
    localStorage.clear();
    root.removeAttribute("data-theme");
    run();
    expect(root.hasAttribute("data-theme")).toBe(false);
  });

  test("a document without the launch page's words, a test's, is told the theme and nothing more", () => {
    const colour = document.createElement("meta");
    colour.name = "theme-color";
    colour.content = "#efdfec";
    colour.dataset["canvas"] = "#fbf7fa";
    document.head.append(colour);
    paintTheme("DeepOcean");
    expect(root.getAttribute("data-theme")).toBe("DeepOcean");
    expect([colour.content, colour.dataset["canvas"]]).toEqual(["#efdfec", "#fbf7fa"]);
    colour.remove();
  });

  test("is told the language the app speaks", async () => {
    await Effect.runPromise(SayLanguage.make({ language: "es" }).effect);
    expect(root.lang).toBe("es");
  });
});

describe("what the device keeps", () => {
  afterEach(() => localStorage.clear());

  const preferred = () => Effect.runSync(Preferences.browser.preferred);

  test("is what the listener chose, read each time it is asked for", () => {
    Effect.runSync(Preferences.browser.keepLanguage("es"));
    Effect.runSync(Preferences.browser.keepTheme("DeepOcean"));
    expect(preferred()).toEqual({ language: "es", theme: "DeepOcean" });
    expect(localStorage.getItem(Preferences.KEPT_UNDER.language)).toBe("es");
    expect(localStorage.getItem(Preferences.KEPT_UNDER.theme)).toBe("DeepOcean");
  });

  test("with nothing chosen, or a name no theme or language has, is the browser's language and the mark's theme", () => {
    const browsers = languageAmong(navigator.languages);
    expect(preferred()).toEqual({ language: browsers, theme: "Aubergine" });
    localStorage.setItem(Preferences.KEPT_UNDER.language, "tlh");
    localStorage.setItem(Preferences.KEPT_UNDER.theme, "Neon");
    expect(preferred()).toEqual({ language: browsers, theme: "Aubergine" });
  });

  test("the browser's language is the first it asks for that the app speaks, whatever the region", () => {
    expect(languageAmong(["es-CO", "en-US"])).toBe("es");
    expect(languageAmong(["fr-FR", "es", "en"])).toBe("es");
    expect(languageAmong(["en-GB", "es"])).toBe("en");
    expect(languageAmong(["de", "fr"])).toBe("en");
    expect(languageAmong([])).toBe("en");
  });

  test("the fake remembers what it was asked to keep, and opens the app as a test says", () => {
    const fake = Preferences.makeFake({ language: "es", theme: "Volcanic" });
    const kept = Effect.gen(function* () {
      const preferences = yield* Preferences.Preferences;
      yield* preferences.keepTheme("MangoTango");
      return yield* preferences.preferred;
    }).pipe(Effect.provide(fake.layer), Effect.runSync);
    expect(kept).toEqual({ language: "es", theme: "Volcanic" });
    expect(fake.kept).toEqual([{ theme: "MangoTango" }]);
  });
});
