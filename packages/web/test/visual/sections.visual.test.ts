import { describe, test } from "vite-plus/test";
import * as Scenarios from "./scenarios.ts";
import type { Scenario } from "./scenarios.ts";
import type { Scheme, ScreenName } from "./frame.ts";
import { appLooksAs, chosen, stoppedLooksAs } from "./draw.ts";

// THE SECTIONS, LOOKED AT

// Each section, Settings in each theme, an address with no page and the page
// that says the app stopped, each held to the picture kept under its name. What is on screen is
// reached by its scenario (`scenarios.ts`).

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
  {
    name: "settings-phone",
    title: "Settings on a phone",
    scenario: Scenarios.settings,
    screen: "Phone",
  },
  {
    name: "settings-desktop",
    title: "Settings on a desktop",
    scenario: Scenarios.settings,
    screen: "Desktop",
  },
  {
    name: "settings-phone-dark",
    title: "Settings on the dark page",
    scenario: Scenarios.settings,
    screen: "Phone",
    scheme: "dark",
  },
  {
    name: "settings-mango-tango-phone",
    title: "Settings with Mango Tango chosen: the page is drawn in it",
    scenario: Scenarios.settings,
    screen: "Phone",
    arrange: chosen("Mango Tango"),
  },
  {
    name: "settings-deep-ocean-desktop-dark",
    title: "Settings with Deep Ocean chosen, on the dark page, on a desktop",
    scenario: Scenarios.settings,
    screen: "Desktop",
    scheme: "dark",
    arrange: chosen("Deep Ocean"),
  },
  {
    name: "settings-volcanic-phone-dark",
    title: "Settings with Volcanic chosen, on the dark page",
    scenario: Scenarios.settings,
    screen: "Phone",
    scheme: "dark",
    arrange: chosen("Volcanic"),
  },
  {
    name: "settings-spanish-phone",
    title: "Settings with Spanish chosen: the app speaks it",
    scenario: Scenarios.settings,
    screen: "Phone",
    arrange: chosen("Español"),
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

describe("the sections", () => {
  for (const picture of PICTURES) {
    test(picture.title, () =>
      appLooksAs(picture.name, {
        scenario: picture.scenario,
        screen: picture.screen,
        scheme: picture.scheme,
        arrange: picture.arrange,
      }),
    );
  }
});

describe("the page that says the app stopped", () => {
  test("on a phone", () => stoppedLooksAs("stopped-phone", "Phone"));

  test("on a desktop", () => stoppedLooksAs("stopped-desktop", "Desktop"));
});
