import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import { Language } from "./languages.ts";

// THE LANGUAGE, FOR WHATEVER IS DRAWN IN THE APP

// The shell holds the language the listener chose and writes this round all
// it draws, so a component at any depth reads it (`reads`) and takes its
// words in it (`wordsOf` in `words.ts`). It holds nothing of its own: the
// language is the shell's, handed down as a prop, and changes only when the
// listener chooses another in Settings.

/** The language of the app, shared with whatever is drawn in it. */
export const LanguageProvider = Html.component({
  name: "LanguageProvider",
  props: Schema.Struct({ language: Language }),
  model: Schema.Struct({}),
  message: Schema.Never,
  shares: { value: ({ props }) => props.language },
  restore: false,
}).make({
  init: () => ({}),
  update: ($) => $.model,
});

/**
 * How a component reads the language: from the shell when it is drawn in the
 * app, and as none when it is drawn by itself, a scene's or a picture's, where
 * its words are English (`wordsOf`).
 */
export const SPOKEN = { owner: LanguageProvider, optional: true } as const;
