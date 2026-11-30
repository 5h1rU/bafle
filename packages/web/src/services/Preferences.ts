import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { DEFAULT_THEME, type Theme, isTheme } from "../theme/themes.ts";
import { DEFAULT_LANGUAGE, type Language, isLanguage, languageAmong } from "../words/languages.ts";

// PREFERENCES

// What the listener chose in Settings, kept on their device so that the app
// opens as they left it: the language it speaks and the theme it is drawn in.
// It is kept in the browser's own storage, and nowhere else: nothing of it is
// sent, and Bafle still keeps nothing of who listens.

/** What the app opens with: the language it speaks and the theme it is drawn in. */
export type Preferred = Readonly<{ language: Language; theme: Theme }>;

export class Preferences extends Context.Service<
  Preferences,
  {
    /**
     * What the app opens with: what the listener chose, and for what they
     * never chose the browser's own language, where the app speaks it, and
     * the mark's theme.
     */
    readonly preferred: Effect.Effect<Preferred>;
    /** Keeps the language the listener chose. A browser that keeps nothing is no failure: the choice holds until the app is closed. */
    readonly keepLanguage: (language: Language) => Effect.Effect<void>;
    /** Keeps the theme the listener chose. */
    readonly keepTheme: (theme: Theme) => Effect.Effect<void>;
  }
>()("bafle/Preferences") {}

// THE BROWSER

/**
 * What each choice is kept under in the browser's storage.
 *
 * NOTE: the page reads the theme itself, by this very name, before anything
 * is drawn (index.html): the mark it opens on stands on the theme's ground.
 */
export const KEPT_UNDER = { language: "bafle:language", theme: "bafle:theme" } as const;

// NOTE: a browser may refuse its storage altogether, by throwing: one that
// keeps no site's data, or a page opened in a private window.
const kept = (name: string): string | null => {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
};

const keep = (name: string, value: string): Effect.Effect<void> =>
  Effect.ignore(Effect.try(() => localStorage.setItem(name, value)));

/** The preferences kept in the page's own storage, read each time they are asked for. */
export const browser: typeof Preferences.Service = {
  preferred: Effect.sync(() => {
    const language = kept(KEPT_UNDER.language);
    const theme = kept(KEPT_UNDER.theme);
    return {
      language: isLanguage(language) ? language : languageAmong(navigator.languages),
      theme: isTheme(theme) ? theme : DEFAULT_THEME,
    };
  }),
  keepLanguage: (language) => keep(KEPT_UNDER.language, language),
  keepTheme: (theme) => keep(KEPT_UNDER.theme, theme),
};

export const layer: Layer.Layer<Preferences> = Layer.succeed(Preferences, browser);

// THE FAKE

/** A device that remembers what it was asked to keep. */
export interface PreferencesFake {
  readonly layer: Layer.Layer<Preferences>;
  /** What was kept, in order. */
  readonly kept: ReadonlyArray<Partial<Preferred>>;
}

/** A device that opens the app with `preferred`, English in the mark's theme unless a test says otherwise. */
export const makeFake = (
  preferred: Preferred = { language: DEFAULT_LANGUAGE, theme: DEFAULT_THEME },
): PreferencesFake => {
  const kept: Array<Partial<Preferred>> = [];
  return {
    layer: Layer.succeed(Preferences, {
      preferred: Effect.succeed(preferred),
      keepLanguage: (language) => Effect.sync(() => void kept.push({ language })),
      keepTheme: (theme) => Effect.sync(() => void kept.push({ theme })),
    }),
    kept,
  };
};
