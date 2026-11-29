import { describe, test } from "vitest";
import * as Scenarios from "../visual/scenarios.ts";
import type { Scenario } from "../visual/scenarios.ts";
import type { Scheme, ScreenName } from "../visual/frame.ts";
import { appLooksAs, pressed } from "./draw.ts";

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
  { name: "home-phone", title: "on a phone", scenario: Scenarios.home, screen: "Phone" },
  { name: "home-desktop", title: "on a desktop", scenario: Scenarios.home, screen: "Desktop" },
  {
    name: "home-phone-dark",
    title: "on the dark page",
    scenario: Scenarios.home,
    screen: "Phone",
    scheme: "dark",
  },
  {
    name: "home-waiting-phone",
    title: "before the catalog has answered",
    scenario: Scenarios.homeWaiting,
    screen: "Phone",
  },
  {
    name: "home-failed-phone",
    title: "when the catalog could not be asked",
    scenario: Scenarios.homeFailed,
    screen: "Phone",
  },
  {
    name: "home-empty-phone",
    title: "when the catalog has nothing to recommend",
    scenario: Scenarios.homeEmpty,
    screen: "Phone",
  },
  {
    name: "home-about-phone",
    title: "with who made the app open",
    scenario: Scenarios.home,
    screen: "Phone",
    arrange: pressed("About Bafle"),
  },
  {
    name: "home-album-opening-phone",
    title: "with a tile's page on its way",
    scenario: Scenarios.albumOpening,
    screen: "Phone",
  },
  {
    name: "home-album-failed-phone",
    title: "with a tile whose page could not be asked",
    scenario: Scenarios.albumFailedFromTile,
    screen: "Phone",
  },
  {
    name: "home-album-failed-desktop",
    title: "with a tile whose page could not be asked, on a desktop",
    scenario: Scenarios.albumFailedFromTile,
    screen: "Desktop",
  },
  {
    name: "home-stale-phone",
    title: "showing what it loaded earlier",
    scenario: Scenarios.homeStale,
    screen: "Phone",
  },
  {
    name: "home-stale-desktop",
    title: "showing what it loaded earlier, on a desktop",
    scenario: Scenarios.homeStale,
    screen: "Desktop",
  },
];

describe("Home, drawn by Effect UI", () => {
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
