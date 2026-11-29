import { describe, test } from "vite-plus/test";
import * as Scenarios from "./scenarios.ts";
import type { Scenario } from "./scenarios.ts";
import type { Scheme, ScreenName } from "./frame.ts";
import { appLooksAs, scrolled } from "./draw.ts";

// SEARCH, LOOKED AT

// Search in each of its states, reached by its scenario (`scenarios.ts`) and
// held to the picture kept under its name.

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
    name: "search-empty-phone",
    title: "with nothing asked, on a phone",
    scenario: Scenarios.searchEmpty,
    screen: "Phone",
  },
  {
    name: "search-empty-desktop",
    title: "with nothing asked, on a desktop",
    scenario: Scenarios.searchEmpty,
    screen: "Desktop",
  },
  {
    name: "search-asking-phone",
    title: "while the first answer is on its way",
    scenario: Scenarios.searchAsking,
    screen: "Phone",
  },
  {
    name: "search-found-phone",
    title: "with what was found, on a phone",
    scenario: Scenarios.searchFound,
    screen: "Phone",
  },
  {
    name: "search-found-desktop",
    title: "with what was found, on a desktop",
    scenario: Scenarios.searchFound,
    screen: "Desktop",
  },
  {
    name: "search-found-desktop-dark",
    title: "with what was found, on the dark page",
    scenario: Scenarios.searchFound,
    screen: "Desktop",
    scheme: "dark",
  },
  {
    name: "search-found-further-phone",
    title: "further down what was found, on a phone",
    scenario: Scenarios.searchFound,
    screen: "Phone",
    arrange: scrolled("#search-page", 700),
  },
  {
    name: "search-found-further-desktop",
    title: "further down what was found, on a desktop",
    scenario: Scenarios.searchFound,
    screen: "Desktop",
    arrange: scrolled("#search-page", 520),
  },
  {
    name: "search-no-artist-desktop",
    title: "with no artist found first, on a desktop",
    scenario: Scenarios.searchFoundNoArtist,
    screen: "Desktop",
  },
  {
    name: "search-no-artist-phone",
    title: "with no artist found first, on a phone",
    scenario: Scenarios.searchFoundNoArtist,
    screen: "Phone",
  },
  {
    name: "search-nothing-phone",
    title: "with nothing found, on a phone",
    scenario: Scenarios.searchNothing,
    screen: "Phone",
  },
  {
    name: "search-nothing-desktop",
    title: "with nothing found, on a desktop",
    scenario: Scenarios.searchNothing,
    screen: "Desktop",
  },
  {
    name: "search-failed-phone",
    title: "when the catalog could not be asked",
    scenario: Scenarios.searchFailed,
    screen: "Phone",
  },
];

describe("Search", () => {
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
