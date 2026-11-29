import { describe, test } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import * as Scenarios from "./scenarios.ts";
import { type AppDrawing, appLooksAs, pressed, scrolled } from "./draw.ts";

// THE PLAYER, LOOKED AT

// The whole app, played the scenario that reaches each state of the player
// (`scenarios.ts`) and held to the picture kept under its name.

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

const drawings: Readonly<Record<string, AppDrawing>> = PICTURES;

describe("the player", () => {
  for (const [name, drawing] of Object.entries(drawings)) {
    test(name, () => appLooksAs(name, drawing));
  }
});
