import type { Playlist } from "@bafle/domain/Catalog/FullPlaylist";
import { TrackId } from "@bafle/domain/Catalog/Track";
import * as Effect from "effect/Effect";
import { describe, expect, test } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { LONG_LIST } from "../src/components/TrackRow.ts";
import { featured, fullPlaylist, tracks } from "./visual/catalog.ts";
import { Answer } from "./layers.ts";
import { type Played, played } from "./played.ts";

import "../src/styles.css";

// A long list (more than `LONG_LIST` songs) has in the document only the
// rows near the screen (`VirtualList` in `components/TrackList.ts`): a list
// of 490 songs kept behind the page on screen once made every press after it
// slow in Safari, even with its rows' style left unworked out. It still
// reads as the whole list: it is as long as all its rows, says how many it
// has, draws what is scrolled to, takes Home and End to its two ends, and is
// found as it was left (navigation rule 9, How it looks and installs, 16).

const SONGS = 200;

/** A playlist of `SONGS` songs, each its own. */
const longPlaylist: Playlist = {
  ...fullPlaylist,
  tracks: Array.from({ length: SONGS }, (_, index) => {
    const track = tracks[index % tracks.length]!;
    return { ...track, id: TrackId.make(`long-${index}`), title: `${track.title} ${index + 1}` };
  }),
};

const LONG = `/playlist/${longPlaylist.id}`;

const listOf = (app: Played): HTMLElement => {
  const list = app.container.querySelector<HTMLElement>("#playlist-page [role=grid]");
  if (list === null) throw new Error("The playlist draws no list");
  return list;
};

const rowsOf = (app: Played): ReadonlyArray<HTMLElement> => [
  ...listOf(app).querySelectorAll<HTMLElement>("li[role=row]"),
];

const scrollerOf = (app: Played): HTMLElement => {
  const page = app.container.querySelector<HTMLElement>("#playlist-page");
  if (page === null) throw new Error("No playlist page");
  return page;
};

/** Whether the rows drawn cover all of the page that is seen. */
const coversWhatIsSeen = (app: Played): boolean => {
  const seen = scrollerOf(app).getBoundingClientRect();
  const rows = rowsOf(app).filter((row) => {
    const box = row.getBoundingClientRect();
    return box.bottom > seen.top && box.top < seen.bottom;
  });
  const first = rows[0]?.getBoundingClientRect();
  const last = rows.at(-1)?.getBoundingClientRect();
  return first !== undefined && last !== undefined && last.bottom >= seen.bottom - 1;
};

const indexOf = (element: Element | null): string | null =>
  element?.closest("li[role=row]")?.getAttribute("aria-rowindex") ?? null;

/** Some frames, for the list to hear a scroll and draw what it brought. */
const frames = Effect.promise(
  () =>
    new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
    ),
);

describe("a long list", () => {
  test("is longer than a list drawn whole", () => {
    expect(SONGS).toBeGreaterThan(LONG_LIST);
  });

  test("has only the rows near the screen in the document, and says it has all of them", () =>
    played(LONG, { PlaylistDetail: [Answer.value(longPlaylist)] }, (app) =>
      Effect.gen(function* () {
        expect(listOf(app).getAttribute("aria-rowcount")).toBe(String(SONGS));
        expect(rowsOf(app).length).toBeGreaterThan(0);
        expect(rowsOf(app).length).toBeLessThan(40);
        expect(indexOf(rowsOf(app)[0] ?? null)).toBe("1");
        // As long as all its rows: 65 px each, line included.
        expect(listOf(app).getBoundingClientRect().height).toBeGreaterThanOrEqual(SONGS * 65);
        expect(coversWhatIsSeen(app)).toBe(true);
      }),
    ));

  test("draws the rows a scroll brings, wherever it lands", () =>
    played(LONG, { PlaylistDetail: [Answer.value(longPlaylist)] }, (app) =>
      Effect.gen(function* () {
        scrollerOf(app).scrollTop = 100 * 65;
        yield* frames;
        yield* app.rest;
        expect(coversWhatIsSeen(app)).toBe(true);
        const drawn = rowsOf(app).map((row) => Number(row.getAttribute("aria-rowindex")));
        expect(Math.min(...drawn)).toBeGreaterThan(80);
        expect(Math.max(...drawn)).toBeLessThan(140);
      }),
    ));

  test("takes End to its last song and Home back to its first, drawn or not", () =>
    played(LONG, { PlaylistDetail: [Answer.value(longPlaylist)] }, (app) =>
      Effect.gen(function* () {
        rowsOf(app)[0]?.querySelector<HTMLElement>("[data-row-play]")?.focus();
        expect(indexOf(document.activeElement)).toBe("1");
        yield* Effect.promise(() => userEvent.keyboard("{End}"));
        yield* frames;
        yield* frames;
        expect(indexOf(document.activeElement)).toBe(String(SONGS));
        yield* Effect.promise(() => userEvent.keyboard("{Home}"));
        yield* frames;
        yield* frames;
        expect(indexOf(document.activeElement)).toBe("1");
      }),
    ));

  test("is found as it was left, its rows there, when it is gone back to", () =>
    played(
      LONG,
      {
        PlaylistDetail: [Answer.value(longPlaylist)],
        HomeFeed: [Answer.value(featured)],
      },
      (app) =>
        Effect.gen(function* () {
          scrollerOf(app).scrollTop = 120 * 65;
          yield* frames;
          yield* app.rest;
          const left = scrollerOf(app).scrollTop;
          yield* app.press('nav a[href="/"]');
          yield* app.wait(1000);
          expect(app.find("#home-page")).toBeDefined();
          yield* app.go(-1);
          yield* app.rest;
          expect(scrollerOf(app).scrollTop).toBe(left);
          expect(coversWhatIsSeen(app)).toBe(true);
        }),
    ));
});
