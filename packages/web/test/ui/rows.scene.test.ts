import type { TrackId } from "@bafle/domain/Catalog/Track";
import { describe, expect, it } from "@effect/vitest";
import { Component } from "@effect/ui";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import * as Effect from "effect/Effect";
import { rowMenuId } from "../../src/ui/components/RowMenu.ts";
import { TurnRow } from "../../src/ui/components/Turning.ts";
import { HomePageNoDeps } from "../../src/ui/pages/HomePage.ts";
import { NewPageNoDeps } from "../../src/ui/pages/NewPage.ts";
import { ROWS_AT_REST, type RowsOf } from "../../src/ui/pages/rows.ts";
import { PlayerProvider } from "../../src/ui/player/PlayerProvider.ts";
import { AppRoute, addressOf } from "../../src/ui/routes.ts";
import { explicitTrack, featured, silentTrack, track, trending } from "./catalogFixtures.ts";

// A ROW AND ITS MENU, AS SCENES

// What a row of New's list shows and says of the pages it leads to and of
// its track queued, and what its menu offers (navigation rules 6 and 7,
// playback rule 12): the Foldkit app's scenes of the rows
// (`album.scene.test.ts`, `player.scene.test.ts`). What each row is told is
// in `rows.test.ts`, and how its menu opens and closes in `kit.test.ts`.

const tracks = [track, explicitTrack, silentTrack];
const songPage = addressOf(AppRoute.Track({ params: { trackId: track.id } }));
const albumPage = addressOf(AppRoute.Album({ params: { albumId: track.album.id } }));
const asked = { [track.album.id]: { from: "New", trackId: track.id } };

const item = HtmlLocator.role("menuitem");
const control = (trackId: string) => Locator.attr("id", `${rowMenuId("New", trackId)}-button`);

/** New's list, told `rows`, with the menu of `openOn`'s row open, and with a track playing or none. */
const list = (
  rows: Partial<RowsOf>,
  { openOn, playing }: { openOn?: string; playing?: TrackId } = {},
) =>
  Effect.map(
    HtmlScene.make(NewPageNoDeps, {
      presence: "OnScreen",
      opening: null,
      failed: null,
      refusal: null,
      rows: {
        ...ROWS_AT_REST,
        ...rows,
        openMenu: openOn === undefined ? null : rowMenuId("New", openOn),
      },
    }),
    (s) =>
      s
        .shared(PlayerProvider, {
          playingTrackId: playing ?? null,
          playingStatus: playing === undefined ? "Elsewhere" : "Sounding",
          canQueue: playing !== undefined,
        })
        .loaded("trending", { ...trending, tracks }),
  );

/** What each item of the menu that is open says, in order. */
const itemsOf = (s: { all: (locator: Locator.Locator) => ReadonlyArray<Locator.Node> }) =>
  s.all(item).map(Locator.textOf);

describe("what a row's menu offers", () => {
  it.effect(
    "before anything is played, the album and the song's page, and nothing of a queue",
    () =>
      Effect.gen(function* () {
        const s = yield* list({}, { openOn: track.id });
        expect(itemsOf(s)).toEqual(["Go to album", "Song details"]);
        s.expect(control(track.id)).toHaveAccessibleName(`More: ${track.title}`);
      }),
  );

  it.effect("once something plays, another track can be queued: next, or after the rest", () =>
    Effect.gen(function* () {
      const s = yield* list({}, { openOn: explicitTrack.id, playing: track.id });
      expect(itemsOf(s)).toEqual(["Play next", "Add to queue", "Go to album", "Song details"]);
    }),
  );

  it.effect(
    "the track the player holds is not queued behind itself, nor one with nothing to play",
    () =>
      Effect.gen(function* () {
        for (const openOn of [track.id, silentTrack.id]) {
          const s = yield* list({}, { openOn, playing: track.id });
          expect(itemsOf(s)).toEqual(["Go to album", "Song details"]);
        }
      }),
  );
});

describe("what a row says of the pages it asked for", () => {
  it.effect("on its way: its control is busy, and its item turns", () =>
    Effect.gen(function* () {
      const s = yield* list({ opening: songPage }, { openOn: track.id });
      s.expect(control(track.id))
        .toHaveAttributes({ "aria-busy": "true" })
        .expect(control(explicitTrack.id))
        .toHaveAttributes({ "aria-busy": "false" })
        .expect(Locator.attr("data-item-state"))
        .toHaveAttributes({ "data-item-state": "opening" })
        .expect(Locator.text("Opening…"))
        .toHaveAttributes({ role: "status" });
    }),
  );

  it.effect(
    "its song and its album both failed: each says so on its own item, which tries again",
    () =>
      Effect.gen(function* () {
        const s = yield* list(
          {
            refused: { [songPage]: "CatalogUnavailable", [albumPage]: "Unreachable" },
            albumRows: asked,
          },
          { openOn: track.id },
        );
        s.expect(Locator.attr("data-item-state", "failed")).toHaveCount(2);
        expect(itemsOf(s)).toEqual([
          expect.stringMatching(/^Go to album.*Check your connection\. Tap to try again\.$/),
          expect.stringMatching(/^Song details.*not answering right now\. Tap to try again\.$/),
        ]);
        s.expect(Locator.attr("data-amiss")).toHaveCount(1);
        // Said to assistive technology, with no line and no control of its own.
        s.expect(HtmlLocator.role("button", { name: /Try again/ }))
          .toBeAbsent()
          .expect(Locator.text("This album could not be opened."))
          .toHaveAttributes({ role: "status", class: "sr-only" });
      }),
  );

  it.effect(
    "neither is to be had: the row keeps its control, which lists both as not available",
    () =>
      Effect.gen(function* () {
        const rows = {
          refused: { [songPage]: "Missing", [albumPage]: "Missing" },
          albumRows: asked,
        } as const;
        const s = yield* list(rows, { openOn: track.id });
        s.expect(Locator.text("This song is not available. This album is not available."))
          .toExist()
          .expect(Locator.attr("data-item-state", "not-available"))
          .toHaveCount(2);
        s.expect(Locator.attr("aria-disabled", "true")).toHaveCount(2);
        // Every other row on that album offers it no longer.
        const other = yield* list(rows, { openOn: silentTrack.id });
        expect(itemsOf(other)).toEqual(["Song details"]);
      }),
  );
});

it.effect("a track queued from its row is said and ticked on that row alone, for its moment", () =>
  Effect.gen(function* () {
    const queued = { from: "New", trackId: explicitTrack.id, place: "Next" } as const;
    const s = yield* list({ queued }, { playing: track.id });
    s.expect(Locator.text("Plays next.")).toHaveAttributes({ role: "status", class: "sr-only" });
    const mark = (trackId: string) => s.get(Locator.inside(control(trackId), Locator.tag("svg")));
    expect(mark(explicitTrack.id)).toHaveProperty(
      "attrs.class",
      expect.stringContaining("text-accent"),
    );
    expect(mark(track.id)).toHaveProperty(
      "attrs.class",
      expect.not.stringContaining("text-accent"),
    );
    const last = yield* list({ queued: { ...queued, place: "Last" } }, { playing: track.id });
    last.expect(Locator.text("Added to the queue.")).toExist();
    const elsewhere = yield* list({ queued: { ...queued, from: "Search" } });
    elsewhere.expect(Locator.text("Plays next.")).toBeAbsent();
  }),
);

it.effect(
  "an arrow of a row that goes on sideways turns that row, and is out of the order of focus",
  () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(HomePageNoDeps, {
        presence: "OnScreen",
        opening: null,
        failed: null,
        refusal: null,
        aboutOpen: false,
      });
      const arrow = Locator.inside(
        Locator.attr("data-way", "onward"),
        Locator.attr("aria-controls", "home-editors-picks-row"),
      );
      s.loaded("home", featured)
        .expect(arrow)
        .toHaveAttributes({ tabindex: "-1" })
        .click(arrow)
        .expectExact(TurnRow.make({ rowId: "home-editors-picks-row", way: "Onward" }))
        .resolve(TurnRow, Component.noop);
    }),
);
