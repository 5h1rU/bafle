import { describe, test } from "vite-plus/test";
import { looksAs, scrolled } from "./draw.ts";
import * as Scenarios from "./scenarios.ts";

// SEARCH, LOOKED AT

describe("Search", () => {
  test("with nothing asked, on a phone", () =>
    looksAs("search-empty-phone", { scenario: Scenarios.searchEmpty, screen: "Phone" }));

  test("with nothing asked, on a desktop", () =>
    looksAs("search-empty-desktop", { scenario: Scenarios.searchEmpty, screen: "Desktop" }));

  test("while the first answer is on its way", () =>
    looksAs("search-asking-phone", { scenario: Scenarios.searchAsking, screen: "Phone" }));

  test("with what was found, on a phone", () =>
    looksAs("search-found-phone", { scenario: Scenarios.searchFound, screen: "Phone" }));

  test("with what was found, on a desktop", () =>
    looksAs("search-found-desktop", { scenario: Scenarios.searchFound, screen: "Desktop" }));

  test("with what was found, on the dark page", () =>
    looksAs("search-found-desktop-dark", {
      scenario: Scenarios.searchFound,
      screen: "Desktop",
      scheme: "dark",
    }));

  test("further down what was found, on a phone", () =>
    looksAs("search-found-further-phone", {
      scenario: Scenarios.searchFound,
      screen: "Phone",
      arrange: scrolled("#search-page", 700),
    }));

  test("further down what was found, on a desktop", () =>
    looksAs("search-found-further-desktop", {
      scenario: Scenarios.searchFound,
      screen: "Desktop",
      arrange: scrolled("#search-page", 520),
    }));

  test("with no artist found first, on a desktop", () =>
    looksAs("search-no-artist-desktop", {
      scenario: Scenarios.searchFoundNoArtist,
      screen: "Desktop",
    }));

  test("with no artist found first, on a phone", () =>
    looksAs("search-no-artist-phone", {
      scenario: Scenarios.searchFoundNoArtist,
      screen: "Phone",
    }));

  test("with nothing found, on a phone", () =>
    looksAs("search-nothing-phone", { scenario: Scenarios.searchNothing, screen: "Phone" }));

  test("with nothing found, on a desktop", () =>
    looksAs("search-nothing-desktop", { scenario: Scenarios.searchNothing, screen: "Desktop" }));

  test("when the catalog could not be asked", () =>
    looksAs("search-failed-phone", { scenario: Scenarios.searchFailed, screen: "Phone" }));
});
