import { describe, expect, it } from "@effect/vitest";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { Menu, MenuEvents } from "@effect/ui-kit";
import * as Effect from "effect/Effect";
import { GenresPageEvents, GenresPageNoDeps } from "../src/pages/GenresPage.ts";
import { NewPageEvents, NewPageNoDeps } from "../src/pages/NewPage.ts";
import { RadioPageEvents, RadioPageNoDeps } from "../src/pages/RadioPage.ts";
import { ROWS_AT_REST } from "../src/pages/rows.ts";
import { PlayerProvider, PlayerProviderMessage } from "../src/player/PlayerProvider.ts";
import type { SectionProps } from "../src/pages/section.ts";
import { rowMenuId } from "../src/components/RowMenu.ts";
import { AppRoute } from "../src/routes.ts";
import {
  album,
  allGenres,
  allStations,
  explicitTrack,
  otherGenre,
  station,
  track,
  trending,
} from "./catalogFixtures.ts";

// NEW, GENRES AND RADIO, AS SCENES

// Each section's own view, drawn from what its query holds (`s.loaded`) and
// from what the shell tells it: placeholders in the page's shape until the
// catalog answers, what it answered once it has, the failure the shell says
// while its query waits, and what a press of a tile or of "Try again" says
// to the shell.

const ON_SCREEN: SectionProps = {
  presence: "OnScreen",
  opening: null,
  failed: null,
  refusal: null,
};

const tryAgain = HtmlLocator.role("button", { name: "Try again" });

describe("New", () => {
  const props = { ...ON_SCREEN, rows: ROWS_AT_REST };

  it.effect("stands in the shape of its chart and its shelf until the catalog answers", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(NewPageNoDeps, props);
      s.expect(HtmlLocator.role("heading", { name: "New" }))
        .toExist()
        .expect(Locator.text("Top songs"))
        .toExist()
        .expect(Locator.text("Top albums"))
        .toExist()
        .expect(Locator.attr("data-track"))
        .toBeAbsent()
        .keepPending("trending");
    }),
  );

  it.effect("lists the chart, ranked, over the albums played most", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(NewPageNoDeps, props);
      s.loaded("trending", trending)
        .expect(Locator.attr("data-track"))
        .toHaveCount(2)
        .expect(Locator.inside(HtmlLocator.role("list", { name: "Top songs" }), Locator.tag("li")))
        .toHaveCount(2)
        .expect(HtmlLocator.role("list", { name: "Top songs" }))
        .toHaveAttributes({ "data-columns": "1" })
        .click(HtmlLocator.role("link", { name: new RegExp(album.title) }))
        .emitted(
          NewPageEvents.RequestedPage({ route: AppRoute.Album({ params: { albumId: album.id } }) }),
        );
    }),
  );

  it.effect("says a row pressed, and asks the shell to open and close its menu", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(NewPageNoDeps, props);
      const menuId = rowMenuId("New", explicitTrack.id);
      s.loaded("trending", trending)
        .click(Locator.inside(Locator.attr("data-track", track.id), Locator.attr("data-row-play")))
        .sent(
          PlayerProvider,
          PlayerProviderMessage.RequestedTrack({ trackId: track.id, list: trending.tracks }),
        )
        .childEmit(
          Menu,
          menuId,
          MenuEvents.RequestedOpen({ reason: "trigger-press", triggerId: `${menuId}-button` }),
        )
        .emitted(NewPageEvents.RequestedOpenRowMenu({ menuId }))
        .props({ ...props, rows: { ...ROWS_AT_REST, openMenu: menuId } })
        .expect(Locator.attr("id", `${menuId}-button`))
        .toHaveAttributes({ "aria-controls": `${menuId}-items` })
        .childEmit(Menu, menuId, MenuEvents.Picked({ value: "OpenSong" }))
        .emitted(NewPageEvents.ChoseRowAction({ track: explicitTrack, action: "OpenSong" }))
        .childEmit(Menu, menuId, MenuEvents.RequestedClose({ reason: "outside-press" }))
        .emitted(NewPageEvents.RequestedCloseRowMenu());
    }),
  );

  it.effect("says so in place of its charts when the catalog has none", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(NewPageNoDeps, props);
      s.loaded("trending", { tracks: [], albums: [] })
        .expect(Locator.text("The catalog has no charts right now."))
        .toExist()
        .expect(Locator.text("Top songs"))
        .toBeAbsent();
    }),
  );

  it.effect("says the failure the shell says, and asks nothing while it does", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(NewPageNoDeps, { ...props, refusal: "Unreachable" });
      expect(s.queryInfo.map(({ args }) => args)).toEqual([undefined]);
      s.expect(tryAgain).toExist().click(tryAgain).emitted(NewPageEvents.RequestedTryAgain());
    }),
  );
});

describe("Genres", () => {
  it.effect("stands as a grid of blocks until the catalog answers", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GenresPageNoDeps, ON_SCREEN);
      s.expect(HtmlLocator.role("heading", { name: "Genres" }))
        .toExist()
        // The one link is the head's, to Settings: nothing of the catalog's is there yet.
        .expect(HtmlLocator.role("link"))
        .toHaveCount(1)
        .expect(HtmlLocator.role("link", { name: "Settings" }))
        .toExist()
        .keepPending("genres");
    }),
  );

  it.effect("shows every genre as a tile, named by the page, each leading to its page", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GenresPageNoDeps, ON_SCREEN);
      s.loaded("genres", allGenres)
        .expect(Locator.inside(HtmlLocator.role("list", { name: "Genres" }), Locator.tag("li")))
        .toHaveCount(2)
        // Its picture travels as a playlist's does.
        .expect(Locator.attr("data-flight", `genre-picture-${otherGenre.id}`))
        .toHaveStyle({ "view-transition-class": "playlist-picture" })
        .click(HtmlLocator.role("link", { name: new RegExp(otherGenre.name) }))
        .emitted(
          GenresPageEvents.RequestedPage({
            route: AppRoute.Genre({ params: { genreId: otherGenre.id } }),
          }),
        );
    }),
  );

  it.effect("turns the tile whose page is on its way", () =>
    Effect.gen(function* () {
      const opening = AppRoute.print(AppRoute.Genre({ params: { genreId: otherGenre.id } }));
      const s = yield* HtmlScene.make(GenresPageNoDeps, { ...ON_SCREEN, opening });
      s.loaded("genres", allGenres).expect(Locator.attr("data-opening")).toHaveCount(1);
    }),
  );

  it.effect("says when the catalog lists no genres", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GenresPageNoDeps, ON_SCREEN);
      s.loaded("genres", { genres: [] })
        .expect(Locator.text("The catalog lists no genres right now."))
        .toExist();
    }),
  );

  it.effect("says the failure the shell says, with a way to try again", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(GenresPageNoDeps, {
        ...ON_SCREEN,
        refusal: "CatalogUnavailable",
      });
      s.click(tryAgain).emitted(GenresPageEvents.RequestedTryAgain());
    }),
  );
});

describe("Radio", () => {
  it.effect("stands as untitled shelves until the catalog answers", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(RadioPageNoDeps, ON_SCREEN);
      s.expect(HtmlLocator.role("heading", { name: "Radio" }))
        .toExist()
        // The one link is the head's, to Settings: nothing of the catalog's is there yet.
        .expect(HtmlLocator.role("link"))
        .toHaveCount(1)
        .expect(HtmlLocator.role("link", { name: "Settings" }))
        .toExist()
        .keepPending("stations");
    }),
  );

  it.effect("puts each genre's stations on a shelf of its own, under the genre's name", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(RadioPageNoDeps, ON_SCREEN);
      s.loaded("stations", allStations)
        .expect(HtmlLocator.role("list", { name: "Electro" }))
        .toExist()
        .expect(HtmlLocator.role("list", { name: "Dance" }))
        .toExist()
        .click(HtmlLocator.role("link", { name: new RegExp(station.title) }))
        .emitted(
          RadioPageEvents.RequestedPage({
            route: AppRoute.Station({ params: { stationId: station.id } }),
          }),
        );
    }),
  );

  it.effect("says when the catalog has no stations", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(RadioPageNoDeps, ON_SCREEN);
      s.loaded("stations", { groups: [] })
        .expect(Locator.text("The catalog has no stations right now."))
        .toExist();
    }),
  );

  it.effect("says the failure the shell says, with a way to try again", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(RadioPageNoDeps, { ...ON_SCREEN, refusal: "Unreachable" });
      s.expect(Locator.text("Radio could not load."))
        .toExist()
        .click(tryAgain)
        .emitted(RadioPageEvents.RequestedTryAgain());
    }),
  );
});
