import { describe, test } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import * as Scenarios from "../visual/scenarios.ts";
import { type AppDrawing, appLooksAs, pressed, scrolled } from "./draw.ts";

// THE PLAYER, LOOKED AT, DRAWN BY EFFECT UI

// The whole Effect UI app, played the scenarios of the Foldkit app's
// `test/visual/player.visual.test.ts` and held to the same pictures, by the
// same names. A picture is here once what it shows is ported (`PORTED`), and
// until then it is skipped, by name.

/** What each picture is of: the scenario, the screen and the page, and what is done once the app is drawn. */
const PICTURES = {
  "island-phone": { scenario: Scenarios.sounding, screen: "Phone" },
  "island-phone-dark": { scenario: Scenarios.sounding, screen: "Phone", scheme: "dark" },
  "island-docked-phone": {
    scenario: Scenarios.soundingScrolled,
    screen: "Phone",
    arrange: scrolled("#new-page", 300),
  },
  "island-desktop": { scenario: Scenarios.sounding, screen: "Desktop" },
  "island-desktop-dark": { scenario: Scenarios.sounding, screen: "Desktop", scheme: "dark" },
  "row-menu-phone": {
    scenario: Scenarios.sounding,
    screen: "Phone",
    arrange: pressed("More: Kerala"),
  },
  "row-menu-desktop": {
    scenario: Scenarios.sounding,
    screen: "Desktop",
    arrange: pressed("More: Kerala"),
  },
  "row-hovered-desktop": {
    scenario: Scenarios.newMusic,
    screen: "Desktop",
    arrange: async (root) => {
      const row = root.querySelector("#new-page [data-row-play]");
      if (row === null) {
        throw new Error("No row to lay the pointer on");
      }
      await userEvent.hover(row);
    },
  },
  "player-song-phone": { scenario: Scenarios.expanded, screen: "Phone" },
  "player-song-phone-dark": { scenario: Scenarios.expanded, screen: "Phone", scheme: "dark" },
  "player-queue-phone": { scenario: Scenarios.expandedQueue, screen: "Phone" },
  "player-details-phone": { scenario: Scenarios.expandedDetails, screen: "Phone" },
  "player-menu-phone": {
    scenario: Scenarios.expanded,
    screen: "Phone",
    arrange: pressed(/^More: /),
  },
  "queue-column-desktop": { scenario: Scenarios.queueBeside, screen: "Desktop" },
  "queue-column-desktop-dark": {
    scenario: Scenarios.queueBeside,
    screen: "Desktop",
    scheme: "dark",
  },
} as const satisfies Readonly<Record<string, AppDrawing>>;

type PictureName = keyof typeof PICTURES;

/** The pictures whose screens are ported and held to the Foldkit app's. */
const PORTED: ReadonlyArray<PictureName> = [
  "island-phone",
  "island-phone-dark",
  "island-docked-phone",
  "island-desktop",
  "island-desktop-dark",
  "row-menu-phone",
  "row-menu-desktop",
  "row-hovered-desktop",
  "player-song-phone",
  "player-song-phone-dark",
  "player-queue-phone",
  "player-details-phone",
  "player-menu-phone",
  "queue-column-desktop",
  "queue-column-desktop-dark",
];

const drawings: Readonly<Record<string, AppDrawing>> = PICTURES;

describe("the player", () => {
  for (const [name, drawing] of Object.entries(drawings)) {
    if (PORTED.some((ported) => ported === name)) {
      test(name, () => appLooksAs(name, drawing));
    } else {
      test.skip(name, () => {});
    }
  }
});
