import { describe, test } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { looksAs, pressed, scrolled } from "./draw.ts";
import * as Scenarios from "./scenarios.ts";

// THE PLAYER, LOOKED AT

describe("the island", () => {
  test("over the navigation, on a phone", () =>
    looksAs("island-phone", { scenario: Scenarios.sounding, screen: "Phone" }));

  test("on the dark page", () =>
    looksAs("island-phone-dark", {
      scenario: Scenarios.sounding,
      screen: "Phone",
      scheme: "dark",
    }));

  test("in the navigation's row, once the page is scrolled", () =>
    looksAs("island-docked-phone", {
      scenario: Scenarios.soundingScrolled,
      screen: "Phone",
      arrange: scrolled("#new-page", 300),
    }));

  test("on a desktop's screen, with the progress in its chin", () =>
    looksAs("island-desktop", { scenario: Scenarios.sounding, screen: "Desktop" }));

  test("on a desktop's dark page", () =>
    looksAs("island-desktop-dark", {
      scenario: Scenarios.sounding,
      screen: "Desktop",
      scheme: "dark",
    }));
});

describe("a row's menu", () => {
  test("open on a phone", () =>
    looksAs("row-menu-phone", {
      scenario: Scenarios.sounding,
      screen: "Phone",
      arrange: pressed("More: Kerala"),
    }));

  test("open on a desktop", () =>
    looksAs("row-menu-desktop", {
      scenario: Scenarios.sounding,
      screen: "Desktop",
      arrange: pressed("More: Kerala"),
    }));
});

describe("a row under the pointer", () => {
  test("lights its whole surface", () =>
    looksAs("row-hovered-desktop", {
      scenario: Scenarios.newMusic,
      screen: "Desktop",
      arrange: async (root) => {
        const row = root.querySelector("#new-page [data-row-play]");
        if (row === null) {
          throw new Error("No row to lay the pointer on");
        }
        await userEvent.hover(row);
      },
    }));
});

describe("the player expanded", () => {
  test("on the song's face", () =>
    looksAs("player-song-phone", { scenario: Scenarios.expanded, screen: "Phone" }));

  test("on the song's face, on the dark page", () =>
    looksAs("player-song-phone-dark", {
      scenario: Scenarios.expanded,
      screen: "Phone",
      scheme: "dark",
    }));

  test("on the queue's face", () =>
    looksAs("player-queue-phone", { scenario: Scenarios.expandedQueue, screen: "Phone" }));

  test("on the face of the song's details", () =>
    looksAs("player-details-phone", { scenario: Scenarios.expandedDetails, screen: "Phone" }));

  test("with its menu open", () =>
    looksAs("player-menu-phone", {
      scenario: Scenarios.expanded,
      screen: "Phone",
      arrange: pressed(/^More: /),
    }));
});

describe("the queue beside the page", () => {
  test("on a desktop", () =>
    looksAs("queue-column-desktop", { scenario: Scenarios.queueBeside, screen: "Desktop" }));

  test("on a desktop's dark page", () =>
    looksAs("queue-column-desktop-dark", {
      scenario: Scenarios.queueBeside,
      screen: "Desktop",
      scheme: "dark",
    }));
});
