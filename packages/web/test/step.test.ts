import * as Array from "effect/Array";
import * as Option from "effect/Option";
import { describe, expect, test } from "vite-plus/test";
import { type Box, steppedFrom } from "../src/step.ts";

// Where an arrow key leads among the pieces of a list (`src/step.ts`), by
// where each stands: a shelf, a grid, and a list of songs, in one column and
// in several.

const box = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

/** Tiles 160 square and 20 apart, `across` to a line. */
const tiles = (count: number, across: number): ReadonlyArray<Box> =>
  Array.makeBy(count, (index) =>
    box((index % across) * 180, Math.floor(index / across) * 220, 160, 160),
  );

/** A song's two controls: the one that plays, wide, and its menu's, shorter and at the row's end. */
const PLAYS = 0;
const MENU = 1;
const song = (column: number, line: number, hasAudio = true): ReadonlyArray<Box> => [
  ...(hasAudio ? [box(column * 400, line * 56, 300, 56)] : []),
  box(column * 400 + 310, line * 56 + 6, 44, 44),
];

describe("a shelf, one line of tiles", () => {
  const shelf = tiles(5, 5);

  test("left and right go to the tile beside, and stop at either end", () => {
    expect(steppedFrom("ArrowRight", 0, shelf)).toEqual(Option.some(1));
    expect(steppedFrom("ArrowLeft", 3, shelf)).toEqual(Option.some(2));
    expect(steppedFrom("ArrowLeft", 0, shelf)).toEqual(Option.none());
    expect(steppedFrom("ArrowRight", 4, shelf)).toEqual(Option.none());
  });

  test("up and down lead nowhere: they are left to scroll the page", () => {
    expect(steppedFrom("ArrowUp", 2, shelf)).toEqual(Option.none());
    expect(steppedFrom("ArrowDown", 2, shelf)).toEqual(Option.none());
  });

  test("Home and End go to its ends, and nowhere from them", () => {
    expect(steppedFrom("Home", 3, shelf)).toEqual(Option.some(0));
    expect(steppedFrom("End", 3, shelf)).toEqual(Option.some(4));
    expect(steppedFrom("Home", 0, shelf)).toEqual(Option.none());
    expect(steppedFrom("End", 4, shelf)).toEqual(Option.none());
  });
});

describe("a grid, three tiles to a line and the last line short", () => {
  const grid = tiles(8, 3);

  test("up and down keep to the column", () => {
    expect(steppedFrom("ArrowDown", 1, grid)).toEqual(Option.some(4));
    expect(steppedFrom("ArrowUp", 4, grid)).toEqual(Option.some(1));
  });

  test("down to a short line goes to its nearest tile", () => {
    expect(steppedFrom("ArrowDown", 5, grid)).toEqual(Option.some(7));
  });

  test("a line's end does not lead on to the next line", () => {
    expect(steppedFrom("ArrowRight", 2, grid)).toEqual(Option.none());
    expect(steppedFrom("ArrowLeft", 3, grid)).toEqual(Option.none());
  });
});

describe("a list of songs", () => {
  const list = [...song(0, 0), ...song(0, 1), ...song(0, 2)];

  test("down goes from a song to the next, on the control it was on", () => {
    expect(steppedFrom("ArrowDown", PLAYS, list)).toEqual(Option.some(2 + PLAYS));
    expect(steppedFrom("ArrowDown", MENU, list)).toEqual(Option.some(2 + MENU));
    expect(steppedFrom("ArrowUp", 4 + MENU, list)).toEqual(Option.some(2 + MENU));
  });

  test("left and right go between a song's two controls", () => {
    expect(steppedFrom("ArrowRight", 2 + PLAYS, list)).toEqual(Option.some(2 + MENU));
    expect(steppedFrom("ArrowLeft", 2 + MENU, list)).toEqual(Option.some(2 + PLAYS));
    expect(steppedFrom("ArrowRight", 2 + MENU, list)).toEqual(Option.none());
  });

  test("a song with nothing to play is reached by its menu, and left by it", () => {
    const withSilent = [...song(0, 0), ...song(0, 1, false), ...song(0, 2)];

    expect(steppedFrom("ArrowDown", PLAYS, withSilent)).toEqual(Option.some(2));
    expect(steppedFrom("ArrowDown", 2, withSilent)).toEqual(Option.some(3 + MENU));
    expect(steppedFrom("ArrowUp", 2, withSilent)).toEqual(Option.some(MENU));
  });

  test("in columns, right goes on from a song's menu to the song beside it", () => {
    const columns = [...song(0, 0), ...song(0, 1), ...song(1, 0), ...song(1, 1)];

    expect(steppedFrom("ArrowRight", 2 + MENU, columns)).toEqual(Option.some(6 + PLAYS));
    expect(steppedFrom("ArrowLeft", 6 + PLAYS, columns)).toEqual(Option.some(2 + MENU));
    expect(steppedFrom("ArrowDown", 2 + PLAYS, columns)).toEqual(Option.none());
  });
});
