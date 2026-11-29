import { describe, test } from "vite-plus/test";
import * as Scenarios from "../visual/scenarios.ts";
import type { Scenario } from "../visual/scenarios.ts";
import type { Scheme, ScreenName } from "../visual/frame.ts";
import { appLooksAs, pressed, stoppedLooksAs } from "./draw.ts";

// THE SECTIONS OF THE EFFECT UI APP, LOOKED AT

// The Foldkit app's pictures of its sections (`test/visual/sections.visual.test.ts`),
// taken of the Effect UI app in the same scenarios and held to the very
// pictures the Foldkit app drew: `resolveScreenshotPath` in
// `vitest.config.ts` sends this file's pictures to `test/visual`. A picture
// is taken here once its page is ported; until then it is skipped, by name.

/** The pictures of the sections whose pages the Effect UI app draws. */
const PORTED: ReadonlyArray<string> = [
  "home-phone",
  "home-desktop",
  "home-phone-dark",
  "home-waiting-phone",
  "home-failed-phone",
  "home-empty-phone",
  "home-about-phone",
  "home-album-opening-phone",
  "home-album-failed-phone",
  "home-album-failed-desktop",
  "home-stale-phone",
  "home-stale-desktop",
  "new-phone",
  "new-desktop",
  "new-desktop-dark",
  "new-waiting-phone",
  "new-waiting-desktop",
  "genres-phone",
  "genres-desktop",
  "genres-waiting-phone",
  "radio-phone",
  "radio-desktop",
  "radio-waiting-desktop",
  "not-found-phone",
];

type Picture = Readonly<{
  name: string;
  title: string;
  scenario: Scenario;
  screen: ScreenName;
  scheme?: Scheme;
  arrange?: () => Promise<void>;
}>;

const PICTURES: ReadonlyArray<Picture> = [
  { name: "home-phone", title: "Home on a phone", scenario: Scenarios.home, screen: "Phone" },
  { name: "home-desktop", title: "Home on a desktop", scenario: Scenarios.home, screen: "Desktop" },
  {
    name: "home-phone-dark",
    title: "Home on the dark page",
    scenario: Scenarios.home,
    screen: "Phone",
    scheme: "dark",
  },
  {
    name: "home-waiting-phone",
    title: "Home before the catalog has answered",
    scenario: Scenarios.homeWaiting,
    screen: "Phone",
  },
  {
    name: "home-failed-phone",
    title: "Home when the catalog could not be asked",
    scenario: Scenarios.homeFailed,
    screen: "Phone",
  },
  {
    name: "home-empty-phone",
    title: "Home when the catalog has nothing to recommend",
    scenario: Scenarios.homeEmpty,
    screen: "Phone",
  },
  {
    name: "home-about-phone",
    title: "Home with who made the app open",
    scenario: Scenarios.home,
    screen: "Phone",
    arrange: pressed("About Bafle"),
  },
  {
    name: "home-album-opening-phone",
    title: "Home with a tile's page on its way",
    scenario: Scenarios.albumOpening,
    screen: "Phone",
  },
  {
    name: "home-album-failed-phone",
    title: "Home with a tile whose page could not be asked",
    scenario: Scenarios.albumFailedFromTile,
    screen: "Phone",
  },
  {
    name: "home-album-failed-desktop",
    title: "Home with a tile whose page could not be asked, on a desktop",
    scenario: Scenarios.albumFailedFromTile,
    screen: "Desktop",
  },
  {
    name: "home-stale-phone",
    title: "Home showing what it loaded earlier",
    scenario: Scenarios.homeStale,
    screen: "Phone",
  },
  {
    name: "home-stale-desktop",
    title: "Home showing what it loaded earlier, on a desktop",
    scenario: Scenarios.homeStale,
    screen: "Desktop",
  },
  { name: "new-phone", title: "New on a phone", scenario: Scenarios.newMusic, screen: "Phone" },
  {
    name: "new-desktop",
    title: "New on a desktop",
    scenario: Scenarios.newMusic,
    screen: "Desktop",
  },
  {
    name: "new-desktop-dark",
    title: "New on the dark page, on a desktop",
    scenario: Scenarios.newMusic,
    screen: "Desktop",
    scheme: "dark",
  },
  {
    name: "new-waiting-phone",
    title: "New before the catalog has answered, on a phone",
    scenario: Scenarios.newWaiting,
    screen: "Phone",
  },
  {
    name: "new-waiting-desktop",
    title: "New before the catalog has answered, on a desktop",
    scenario: Scenarios.newWaiting,
    screen: "Desktop",
  },
  { name: "genres-phone", title: "Genres on a phone", scenario: Scenarios.genres, screen: "Phone" },
  {
    name: "genres-desktop",
    title: "Genres on a desktop",
    scenario: Scenarios.genres,
    screen: "Desktop",
  },
  {
    name: "genres-waiting-phone",
    title: "Genres before the catalog has answered",
    scenario: Scenarios.genresWaiting,
    screen: "Phone",
  },
  { name: "radio-phone", title: "Radio on a phone", scenario: Scenarios.radio, screen: "Phone" },
  {
    name: "radio-desktop",
    title: "Radio on a desktop",
    scenario: Scenarios.radio,
    screen: "Desktop",
  },
  {
    name: "radio-waiting-desktop",
    title: "Radio before the catalog has answered",
    scenario: Scenarios.radioWaiting,
    screen: "Desktop",
  },
  {
    name: "not-found-phone",
    title: "a page that is not there, on a phone",
    scenario: Scenarios.notFound,
    screen: "Phone",
  },
];

describe("the sections, drawn by Effect UI", () => {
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

describe("the page that says the app stopped, drawn by Effect UI", () => {
  test("on a phone", () => stoppedLooksAs("stopped-phone", "Phone"));

  test("on a desktop", () => stoppedLooksAs("stopped-desktop", "Desktop"));
});
