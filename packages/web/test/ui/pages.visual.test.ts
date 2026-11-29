import { describe, test } from "vite-plus/test";
import * as Scenarios from "../visual/scenarios.ts";
import type { Scenario } from "../visual/scenarios.ts";
import type { Scheme, ScreenName } from "../visual/frame.ts";
import { appLooksAs, scrolled } from "./draw.ts";

// THE PAGES OF ONE THING OF THE EFFECT UI APP, LOOKED AT

// The Foldkit app's pictures of its pages of one thing
// (`test/visual/pages.visual.test.ts`), taken of the Effect UI app in the
// same scenarios and held to the very pictures the Foldkit app drew:
// `resolveScreenshotPath` in `vitest.config.ts` sends this file's pictures
// to `test/visual`.

/** The pictures of the pages whose pages the Effect UI app draws. */
const PORTED: ReadonlyArray<string> = [
  "track-phone",
  "track-desktop",
  "track-waiting-desktop",
  "track-missing-phone",
  "album-phone",
  "album-desktop",
  "album-phone-dark",
  "album-scrolling-phone",
  "album-scrolled-phone",
  "album-scrolled-desktop",
  "album-of-one-song-phone",
  "album-waiting-phone",
  "album-missing-phone",
  "album-failed-desktop",
  "artist-phone",
  "artist-desktop",
  "artist-waiting-phone",
  "artist-waiting-desktop",
  "playlist-phone",
  "playlist-desktop",
  "playlist-waiting-phone",
  "genre-phone",
  "genre-desktop",
  "genre-further-desktop",
  "genre-waiting-desktop",
  "station-phone",
  "station-desktop",
  "station-waiting-phone",
];

type Picture = Readonly<{
  name: string;
  title: string;
  scenario: Scenario;
  screen: ScreenName;
  scheme?: Scheme;
  arrange?: (root: HTMLElement) => void;
}>;

const PICTURES: ReadonlyArray<Picture> = [
  {
    name: "track-phone",
    title: "A track's page on a phone",
    scenario: Scenarios.track,
    screen: "Phone",
  },
  {
    name: "track-desktop",
    title: "A track's page on a desktop",
    scenario: Scenarios.track,
    screen: "Desktop",
  },
  {
    name: "track-waiting-desktop",
    title: "A track's page before the catalog has answered",
    scenario: Scenarios.trackWaiting,
    screen: "Desktop",
  },
  {
    name: "track-missing-phone",
    title: "A track's page when the catalog does not have the track",
    scenario: Scenarios.trackMissing,
    screen: "Phone",
  },
  {
    name: "album-phone",
    title: "An album's page on a phone",
    scenario: Scenarios.album,
    screen: "Phone",
  },
  {
    name: "album-desktop",
    title: "An album's page on a desktop",
    scenario: Scenarios.album,
    screen: "Desktop",
  },
  {
    name: "album-phone-dark",
    title: "An album's page on the dark page",
    scenario: Scenarios.album,
    screen: "Phone",
    scheme: "dark",
  },
  {
    name: "album-scrolling-phone",
    title: "An album's page with its head part of the way to the bar",
    scenario: Scenarios.album,
    screen: "Phone",
    arrange: scrolled("#album-page", 180),
  },
  {
    name: "album-scrolled-phone",
    title: "An album's page with its head drawn back to the bar",
    scenario: Scenarios.album,
    screen: "Phone",
    arrange: scrolled("#album-page", 2000),
  },
  {
    name: "album-scrolled-desktop",
    title: "An album's page with its head drawn back to the bar, on a desktop",
    scenario: Scenarios.album,
    screen: "Desktop",
    arrange: scrolled("#album-page", 2000),
  },
  {
    name: "album-of-one-song-phone",
    title: "An album's page of one song",
    scenario: Scenarios.albumOfOneSong,
    screen: "Phone",
  },
  {
    name: "album-waiting-phone",
    title: "An album's page before the catalog has answered",
    scenario: Scenarios.albumWaiting,
    screen: "Phone",
  },
  {
    name: "album-missing-phone",
    title: "An album's page when the catalog does not have the album",
    scenario: Scenarios.albumMissing,
    screen: "Phone",
  },
  {
    name: "album-failed-desktop",
    title: "An album's page when the catalog could not be asked",
    scenario: Scenarios.albumFailed,
    screen: "Desktop",
  },
  {
    name: "artist-phone",
    title: "An artist's page on a phone",
    scenario: Scenarios.artist,
    screen: "Phone",
  },
  {
    name: "artist-desktop",
    title: "An artist's page on a desktop",
    scenario: Scenarios.artist,
    screen: "Desktop",
  },
  {
    name: "artist-waiting-phone",
    title: "An artist's page before the catalog has answered, on a phone",
    scenario: Scenarios.artistWaiting,
    screen: "Phone",
  },
  {
    name: "artist-waiting-desktop",
    title: "An artist's page before the catalog has answered, on a desktop",
    scenario: Scenarios.artistWaiting,
    screen: "Desktop",
  },
  {
    name: "playlist-phone",
    title: "A playlist's page on a phone",
    scenario: Scenarios.playlist,
    screen: "Phone",
  },
  {
    name: "playlist-desktop",
    title: "A playlist's page on a desktop",
    scenario: Scenarios.playlist,
    screen: "Desktop",
  },
  {
    name: "playlist-waiting-phone",
    title: "A playlist's page before the catalog has answered",
    scenario: Scenarios.playlistWaiting,
    screen: "Phone",
  },
  {
    name: "genre-phone",
    title: "A genre's page on a phone",
    scenario: Scenarios.genre,
    screen: "Phone",
  },
  {
    name: "genre-desktop",
    title: "A genre's page on a desktop",
    scenario: Scenarios.genre,
    screen: "Desktop",
  },
  {
    name: "genre-further-desktop",
    title: "A genre's page further down, on a desktop",
    scenario: Scenarios.genre,
    screen: "Desktop",
    arrange: scrolled("#genre-page", 600),
  },
  {
    name: "genre-waiting-desktop",
    title: "A genre's page before the catalog has answered",
    scenario: Scenarios.genreWaiting,
    screen: "Desktop",
  },
  {
    name: "station-phone",
    title: "A station's page on a phone",
    scenario: Scenarios.station,
    screen: "Phone",
  },
  {
    name: "station-desktop",
    title: "A station's page on a desktop",
    scenario: Scenarios.station,
    screen: "Desktop",
  },
  {
    name: "station-waiting-phone",
    title: "A station's page before the catalog has answered",
    scenario: Scenarios.stationWaiting,
    screen: "Phone",
  },
];

describe("the pages of one thing, drawn by Effect UI", () => {
  for (const picture of PICTURES) {
    (PORTED.includes(picture.name) ? test : test.skip)(picture.title, () =>
      appLooksAs(picture.name, {
        scenario: picture.scenario,
        screen: picture.screen,
        scheme: picture.scheme,
        arrange: picture.arrange,
      }),
    );
  }
});
