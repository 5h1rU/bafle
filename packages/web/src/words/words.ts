import { en } from "./en.ts";
import { es } from "./es.ts";
import { DEFAULT_LANGUAGE, type Language } from "./languages.ts";

// THE APP'S WORDS

// What the app says of its own, in the language the listener chose
// (Settings). The words of each language are one object of one shape
// (`Words`), and a view takes them as it takes anything it draws: the shell
// reads the language off its Model, a component reads it off the shell
// (`LanguageProvider.ts`), and each hands the words on to the view functions
// it calls. No view reads a language from anywhere else, so what is on screen
// is always the Model's.

/** Every word the app says, in one language. */
export type Words = typeof en;

const WORDS: Readonly<Record<Language, Words>> = { en, es };

/** The app's words in a language: English where none is said, as a piece drawn by itself has none above it to read. */
export const wordsOf = (language: Language | undefined): Words =>
  WORDS[language ?? DEFAULT_LANGUAGE];
