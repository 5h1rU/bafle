import { describe, test } from "vite-plus/test";
import { looksAs, scrolled } from "./draw.ts";
import * as Scenarios from "./scenarios.ts";

// THE PAGES OF ONE THING, LOOKED AT

describe("a track's page", () => {
  test("on a phone", () => looksAs("track-phone", { scenario: Scenarios.track, screen: "Phone" }));

  test("on a desktop", () =>
    looksAs("track-desktop", { scenario: Scenarios.track, screen: "Desktop" }));

  test("before the catalog has answered", () =>
    looksAs("track-waiting-desktop", { scenario: Scenarios.trackWaiting, screen: "Desktop" }));

  test("when the catalog does not have the track", () =>
    looksAs("track-missing-phone", { scenario: Scenarios.trackMissing, screen: "Phone" }));
});

describe("an album's page", () => {
  test("on a phone", () => looksAs("album-phone", { scenario: Scenarios.album, screen: "Phone" }));

  test("on a desktop", () =>
    looksAs("album-desktop", { scenario: Scenarios.album, screen: "Desktop" }));

  test("on the dark page", () =>
    looksAs("album-phone-dark", { scenario: Scenarios.album, screen: "Phone", scheme: "dark" }));

  test("with its head part of the way to the bar", () =>
    looksAs("album-scrolling-phone", {
      scenario: Scenarios.album,
      screen: "Phone",
      arrange: scrolled("#album-page", 180),
    }));

  test("with its head drawn back to the bar", () =>
    looksAs("album-scrolled-phone", {
      scenario: Scenarios.album,
      screen: "Phone",
      arrange: scrolled("#album-page", 2000),
    }));

  test("with its head drawn back to the bar, on a desktop", () =>
    looksAs("album-scrolled-desktop", {
      scenario: Scenarios.album,
      screen: "Desktop",
      arrange: scrolled("#album-page", 2000),
    }));

  test("of one song", () =>
    looksAs("album-of-one-song-phone", { scenario: Scenarios.albumOfOneSong, screen: "Phone" }));

  test("before the catalog has answered", () =>
    looksAs("album-waiting-phone", { scenario: Scenarios.albumWaiting, screen: "Phone" }));

  test("when the catalog does not have the album", () =>
    looksAs("album-missing-phone", { scenario: Scenarios.albumMissing, screen: "Phone" }));

  test("when the catalog could not be asked", () =>
    looksAs("album-failed-desktop", { scenario: Scenarios.albumFailed, screen: "Desktop" }));
});

describe("an artist's page", () => {
  test("on a phone", () =>
    looksAs("artist-phone", { scenario: Scenarios.artist, screen: "Phone" }));

  test("on a desktop", () =>
    looksAs("artist-desktop", { scenario: Scenarios.artist, screen: "Desktop" }));

  test("before the catalog has answered, on a phone", () =>
    looksAs("artist-waiting-phone", { scenario: Scenarios.artistWaiting, screen: "Phone" }));

  test("before the catalog has answered, on a desktop", () =>
    looksAs("artist-waiting-desktop", { scenario: Scenarios.artistWaiting, screen: "Desktop" }));
});

describe("a playlist's page", () => {
  test("on a phone", () =>
    looksAs("playlist-phone", { scenario: Scenarios.playlist, screen: "Phone" }));

  test("on a desktop", () =>
    looksAs("playlist-desktop", { scenario: Scenarios.playlist, screen: "Desktop" }));

  test("before the catalog has answered", () =>
    looksAs("playlist-waiting-phone", { scenario: Scenarios.playlistWaiting, screen: "Phone" }));
});

describe("a genre's page", () => {
  test("on a phone", () => looksAs("genre-phone", { scenario: Scenarios.genre, screen: "Phone" }));

  test("on a desktop", () =>
    looksAs("genre-desktop", { scenario: Scenarios.genre, screen: "Desktop" }));

  test("further down, on a desktop", () =>
    looksAs("genre-further-desktop", {
      scenario: Scenarios.genre,
      screen: "Desktop",
      arrange: scrolled("#genre-page", 600),
    }));

  test("before the catalog has answered", () =>
    looksAs("genre-waiting-desktop", { scenario: Scenarios.genreWaiting, screen: "Desktop" }));
});

describe("a station's page", () => {
  test("on a phone", () =>
    looksAs("station-phone", { scenario: Scenarios.station, screen: "Phone" }));

  test("on a desktop", () =>
    looksAs("station-desktop", { scenario: Scenarios.station, screen: "Desktop" }));

  test("before the catalog has answered", () =>
    looksAs("station-waiting-phone", { scenario: Scenarios.stationWaiting, screen: "Phone" }));
});
