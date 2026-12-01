import * as Schema from "effect/Schema";

// THE LANGUAGES

// The languages the app speaks. The listener chooses one in Settings
// (`pages/SettingsPage.ts`), the shell's Model holds it, and every part that
// draws words takes them in it (`words/words.ts`). Until one is chosen it is
// the first of the browser's own that the app speaks, and English when it
// speaks none of them.

/** A language the app speaks, by its tag, which is what the document says of itself (`lang`). */
export const Language = Schema.Literals(["en", "es"]);
export type Language = typeof Language.Type;

/** Every language, in the order Settings offers them. */
export const LANGUAGES: ReadonlyArray<Language> = Language.literals;

export const DEFAULT_LANGUAGE: Language = "en";

export const isLanguage = Schema.is(Language);

/** What each language is called, in itself: a listener finds their own whatever the app speaks now. */
export const LANGUAGE_NAMES: Readonly<Record<Language, string>> = {
  en: "English",
  es: "Español",
};

/**
 * The language for a listener who has chosen none: the first of those their
 * browser asks for that the app speaks, whatever the region (`es-CO` is
 * Spanish), and English when it speaks none of them.
 */
export const languageAmong = (asked: ReadonlyArray<string>): Language =>
  asked
    .map((tag) => tag.toLowerCase().split("-")[0])
    .find((tag): tag is Language => isLanguage(tag)) ?? DEFAULT_LANGUAGE;

// THE DOCUMENT

/**
 * The language the document says it is in, for a page with no Model to read
 * one from: the one that says the app stopped, when the shell itself failed
 * or could not start.
 */
export const saidLanguage = (): Language => {
  const said = document.documentElement.lang;
  return isLanguage(said) ? said : DEFAULT_LANGUAGE;
};

/** Says on the document which language it is in, for whatever reads it aloud or offers to translate it. */
export const sayLanguage = (language: Language): void => {
  document.documentElement.lang = language;
};
