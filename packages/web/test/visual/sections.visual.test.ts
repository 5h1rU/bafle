import { describe, test } from "vite-plus/test";
import { looksAs, pressed, stoppedLooksAs } from "./draw.ts";
import * as Scenarios from "./scenarios.ts";

// THE SECTIONS, LOOKED AT

describe("Home", () => {
  test("on a phone", () => looksAs("home-phone", { scenario: Scenarios.home, screen: "Phone" }));

  test("on a desktop", () =>
    looksAs("home-desktop", { scenario: Scenarios.home, screen: "Desktop" }));

  test("on the dark page", () =>
    looksAs("home-phone-dark", { scenario: Scenarios.home, screen: "Phone", scheme: "dark" }));

  test("before the catalog has answered", () =>
    looksAs("home-waiting-phone", { scenario: Scenarios.homeWaiting, screen: "Phone" }));

  test("when the catalog could not be asked", () =>
    looksAs("home-failed-phone", { scenario: Scenarios.homeFailed, screen: "Phone" }));

  test("when the catalog has nothing to recommend", () =>
    looksAs("home-empty-phone", { scenario: Scenarios.homeEmpty, screen: "Phone" }));

  test("with who made the app open", () =>
    looksAs("home-about-phone", {
      scenario: Scenarios.home,
      screen: "Phone",
      arrange: pressed("About Bafle"),
    }));

  test("with a tile's page on its way", () =>
    looksAs("home-album-opening-phone", { scenario: Scenarios.albumOpening, screen: "Phone" }));

  test("with a tile whose page could not be asked", () =>
    looksAs("home-album-failed-phone", {
      scenario: Scenarios.albumFailedFromTile,
      screen: "Phone",
    }));

  test("with a tile whose page could not be asked, on a desktop", () =>
    looksAs("home-album-failed-desktop", {
      scenario: Scenarios.albumFailedFromTile,
      screen: "Desktop",
    }));

  test("showing what it loaded earlier", () =>
    looksAs("home-stale-phone", { scenario: Scenarios.homeStale, screen: "Phone" }));

  test("showing what it loaded earlier, on a desktop", () =>
    looksAs("home-stale-desktop", { scenario: Scenarios.homeStale, screen: "Desktop" }));
});

describe("New", () => {
  test("on a phone", () => looksAs("new-phone", { scenario: Scenarios.newMusic, screen: "Phone" }));

  test("on a desktop", () =>
    looksAs("new-desktop", { scenario: Scenarios.newMusic, screen: "Desktop" }));

  test("on the dark page, on a desktop", () =>
    looksAs("new-desktop-dark", {
      scenario: Scenarios.newMusic,
      screen: "Desktop",
      scheme: "dark",
    }));

  test("before the catalog has answered, on a phone", () =>
    looksAs("new-waiting-phone", { scenario: Scenarios.newWaiting, screen: "Phone" }));

  test("before the catalog has answered, on a desktop", () =>
    looksAs("new-waiting-desktop", { scenario: Scenarios.newWaiting, screen: "Desktop" }));
});

describe("Genres", () => {
  test("on a phone", () =>
    looksAs("genres-phone", { scenario: Scenarios.genres, screen: "Phone" }));

  test("on a desktop", () =>
    looksAs("genres-desktop", { scenario: Scenarios.genres, screen: "Desktop" }));

  test("before the catalog has answered", () =>
    looksAs("genres-waiting-phone", { scenario: Scenarios.genresWaiting, screen: "Phone" }));
});

describe("Radio", () => {
  test("on a phone", () => looksAs("radio-phone", { scenario: Scenarios.radio, screen: "Phone" }));

  test("on a desktop", () =>
    looksAs("radio-desktop", { scenario: Scenarios.radio, screen: "Desktop" }));

  test("before the catalog has answered", () =>
    looksAs("radio-waiting-desktop", { scenario: Scenarios.radioWaiting, screen: "Desktop" }));
});

describe("a page that is not there", () => {
  test("on a phone", () =>
    looksAs("not-found-phone", { scenario: Scenarios.notFound, screen: "Phone" }));
});

describe("the page that says the app stopped", () => {
  test("on a phone", () => stoppedLooksAs("stopped-phone", "Phone"));

  test("on a desktop", () => stoppedLooksAs("stopped-desktop", "Desktop"));
});
