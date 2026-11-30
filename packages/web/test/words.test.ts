import { describe, expect, test } from "vite-plus/test";
import { LANGUAGES, LANGUAGE_NAMES } from "../src/words/languages.ts";
import { wordsOf } from "../src/words/words.ts";

// THE APP'S WORDS

// Every language says every word: the type holds that (`Words`). What it
// cannot hold is here: that a language's words are its own and not English
// left where it stood, and that a thing said with a name in it says the name.

/** One thing a language says: a word, or what it makes of the names it is given. */
type Said = string | ((...given: ReadonlyArray<never>) => string);

const isSaid = (value: unknown): value is Said =>
  typeof value === "string" || typeof value === "function";

/** Every thing a language says, by where it stands in its words: `player.said.paused`. */
const everySaid = (words: object, under = ""): ReadonlyArray<readonly [string, Said]> =>
  Object.entries(words).flatMap(([name, value]: readonly [string, unknown]) => {
    const at = under === "" ? name : `${under}.${name}`;
    if (isSaid(value)) return [[at, value] as const];
    return typeof value === "object" && value !== null ? everySaid(value, at) : [];
  });

/** What a function of names is tried with: names no language has a word like. */
const NAMES = ["Xq1", "Zk2", "Wv3"];

/**
 * What is said, as text: a word as it is, and a function tried with names.
 * The row's label takes what a row says of itself, and a count takes a number.
 */
const spoken = (at: string, said: Said, words: ReturnType<typeof wordsOf>): string => {
  if (typeof said === "string") return said;
  if (at === "row.label") {
    return words.row.label({
      isSounding: false,
      title: "Xq1",
      isExplicit: true,
      artist: "Zk2",
      length: "3:00",
    });
  }
  if (at === "songCount") return `${words.songCount(1)} ${words.songCount(2)}`;
  if (at === "credits.track") return words.credits.track(7);
  return Reflect.apply(said, undefined, NAMES.slice(0, said.length));
};

/**
 * What Spanish writes as English does: a word the two share, a name, or
 * punctuation round one.
 */
const SPELLED_ALIKE = new Set([
  "pages.Radio",
  "pages.Playlist",
  "kinds.Playlist.name",
  "headings.playlists",
]);

describe("the app's words", () => {
  const english = wordsOf("en");

  test("with no language said they are English: a piece drawn by itself has none above it", () => {
    expect(wordsOf(undefined)).toBe(english);
  });

  test("each language is called what it calls itself, and says where its words are", () => {
    expect(LANGUAGES).toEqual(["en", "es"]);
    expect(LANGUAGE_NAMES).toEqual({ en: "English", es: "Español" });
    for (const language of LANGUAGES) {
      expect(() => new Intl.DateTimeFormat(wordsOf(language).dates)).not.toThrow();
    }
  });

  for (const language of LANGUAGES.filter((each) => each !== "en")) {
    const words = wordsOf(language);

    test(`${language} says everything English says, in the same places`, () => {
      expect(everySaid(words).map(([at]) => at)).toEqual(everySaid(english).map(([at]) => at));
    });

    test(`${language} says nothing empty, and nothing as English left it but what the two spell alike`, () => {
      const inEnglish = new Map(everySaid(english));
      const leftInEnglish = everySaid(words)
        .filter(([at]) => at !== "dates" && !SPELLED_ALIKE.has(at))
        .filter(([at, said]) => {
          const other = inEnglish.get(at);
          return other !== undefined && spoken(at, said, words) === spoken(at, other, english);
        })
        .map(([at]) => at);
      expect(leftInEnglish).toEqual([]);
      for (const [at, said] of everySaid(words)) {
        expect(spoken(at, said, words).trim(), at).not.toBe("");
      }
    });

    test(`${language} says each name it is given`, () => {
      for (const [at, said] of everySaid(words)) {
        if (typeof said === "string" || ["row.label", "songCount", "credits.track"].includes(at)) {
          continue;
        }
        const text = spoken(at, said, words);
        for (const name of NAMES.slice(0, said.length)) expect(text, at).toContain(name);
      }
      expect(spoken("row.label", words.row.label, words)).toMatch(/Xq1.*Zk2.*3:00/);
      expect(words.songCount(1)).not.toBe(words.songCount(2).replace("2", "1"));
      expect(words.credits.track(7)).toContain("7");
    });
  }
});
