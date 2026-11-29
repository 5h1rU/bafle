import { describe, expect, it } from "@effect/vitest";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import * as Effect from "effect/Effect";
import { SearchPageEvents, SearchPageNoDeps, ShowSearchFromTop } from "../src/pages/SearchPage.ts";
import { ROWS_AT_REST } from "../src/pages/rows.ts";
import { AppRoute, addressOf } from "../src/routes.ts";
import { found, nothingFound } from "./catalogFixtures.ts";

// SEARCH, AS A SCENE

// Search's own view, drawn from what its query holds (`s.loaded`) and from
// what the shell tells it: where the field stands, derived from the answer
// (navigation rule 8, "How it looks and installs", 13), and what the field
// and the page say to the shell.

const ON_SCREEN = {
  presence: "OnScreen",
  text: "daft",
  opening: null,
  failed: null,
  refusal: null,
  keptTerm: null,
  rows: ROWS_AT_REST,
} as const;

const page = Locator.attr("id", "search-page");
const field = HtmlLocator.label("Search the catalog");
const tryAgain = HtmlLocator.role("button", { name: "Try again" });

/** What the page tells its element of where its field stands, which brings the screen to its top as the field goes up. */
const fieldAt = (docked: boolean) => ShowSearchFromTop({ docked, onScreen: true });

describe("Search", () => {
  it.effect("with nothing typed, stands with its field in the middle, and asks nothing", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(SearchPageNoDeps, { ...ON_SCREEN, text: "" });
      expect(s.queryInfo.map(({ args }) => args)).toEqual([undefined]);
      s.expect(page)
        .toHaveAttributes({ "data-field": "centered" })
        .expect(HtmlLocator.role("heading", { name: "Search" }))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Clear search" }))
        .toBeAbsent()
        .expectMount(fieldAt(false));
    }),
  );

  it.effect(
    "asks for the term without the spaces round it, its field in the middle until the answer",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(SearchPageNoDeps, { ...ON_SCREEN, text: " daft " });
        expect(s.queryInfo.map(({ args }) => args)).toEqual([{ term: "daft" }]);
        s.expect(page)
          .toHaveAttributes({ "data-field": "centered" })
          .expectMount(fieldAt(false))
          .loaded("results", { term: "daft", results: found })
          .expect(page)
          .toHaveAttributes({ "data-field": "docked" })
          .expect(HtmlLocator.role("heading", { name: "Top result" }))
          .toExist()
          .expect(Locator.text("Results for “daft”"))
          .toHaveAttributes({ role: "status", class: "sr-only" })
          .expectMount(fieldAt(true));
      }),
  );

  it.effect("found nothing, keeps its field at the head, and says so", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(SearchPageNoDeps, ON_SCREEN);
      s.loaded("results", { term: "daft", results: nothingFound })
        .expect(page)
        .toHaveAttributes({ "data-field": "docked" })
        .expect(Locator.text("No results for “daft”"))
        .toHaveCount(2)
        .expectMount(fieldAt(true));
    }),
  );

  it.effect("says the failure the shell says, under its field at the head, and asks nothing", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(SearchPageNoDeps, { ...ON_SCREEN, refusal: "Unreachable" });
      expect(s.queryInfo.map(({ args }) => args)).toEqual([undefined]);
      s.expect(page)
        .toHaveAttributes({ "data-field": "docked" })
        .expectMount(fieldAt(true))
        .click(tryAgain)
        .emitted(SearchPageEvents.RequestedTryAgain());
    }),
  );

  it.effect(
    "says what is typed, and asks for the field to be emptied by its control or by Escape",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(SearchPageNoDeps, ON_SCREEN);
        s.expectMount(fieldAt(false))
          .keepPending("results")
          .type(field, "daft p")
          .emitted(SearchPageEvents.ChangedText({ text: "daft p" }))
          .click(HtmlLocator.role("button", { name: "Clear search" }))
          .emitted(SearchPageEvents.RequestedClear())
          .keydown(field, "Escape")
          .emitted(SearchPageEvents.RequestedClear());
      }),
  );

  it.effect("says the artist's card pressed, as a tile is", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(SearchPageNoDeps, ON_SCREEN);
      const [artist] = found.artists;
      if (artist === undefined) throw new Error("The search found no artist");
      s.loaded("results", { term: "daft", results: found })
        .expectMount(fieldAt(true))
        .click(Locator.attr("data-artist-tile", artist.id))
        .emitted(
          SearchPageEvents.RequestedPage({
            route: AppRoute.Artist({ params: { artistId: artist.id } }),
          }),
        );
    }),
  );

  it.effect("the artist's card says that its page is on its way, or that it could not open", () =>
    Effect.gen(function* () {
      const [artist] = found.artists;
      if (artist === undefined) throw new Error("The search found no artist");
      const card = Locator.attr("data-artist-tile", artist.id);
      const artistPage = addressOf(AppRoute.Artist({ params: { artistId: artist.id } }));
      const s = yield* HtmlScene.make(SearchPageNoDeps, { ...ON_SCREEN, opening: artistPage });
      s.loaded("results", { term: "daft", results: found })
        .expectMount(fieldAt(true))
        .expect(card)
        .toHaveAttributes({ "aria-busy": "true" })
        .props({ ...ON_SCREEN, failed: artistPage })
        .expect(card)
        .toHaveAttributes({ "aria-busy": "false" })
        .expect(card)
        .toHaveText(/Could not open\. Activate to try again\./);
    }),
  );
});
