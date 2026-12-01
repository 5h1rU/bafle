import * as Effect from "effect/Effect";
import { describe, expect, test } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { SKIP_ID } from "../src/view/documentIds.ts";
import { featured } from "./visual/catalog.ts";
import { Answer, type CatalogScript } from "./layers.ts";
import { played } from "./played.ts";

import "../src/styles.css";

// THE WAY PAST THE NAVIGATION, PLAYED

// What the listener can see of it, drawn with the app's style sheet: nothing
// until the Tab key brings the focus to it, wherever the screen is pulled to
// ("How it looks and installs", 16).

const homeOnly: CatalogScript = { HomeFeed: [Answer.value(featured)] };

const skip = (): HTMLElement => {
  const found = document.getElementById(SKIP_ID);
  if (found === null) throw new Error("There is no way past the navigation");
  return found;
};

/** Where its middle is on the screen, and whether what is seen and pressed there is it. */
const middle = () => {
  const { left, top, width, height } = skip().getBoundingClientRect();
  const x = left + width / 2;
  const y = top + height / 2;
  return { y, isSeen: skip().contains(document.elementFromPoint(x, y)) };
};

describe("the way past the navigation", () => {
  // NOTE: no browser a test drives can be pulled past the top of its page, as
  // a phone's is to load it again. What that does is move all the app draws
  // down the screen, and what stood above it with the rest.
  test("is not there to see or to press when the screen is pulled down", () =>
    played("/", homeOnly, (app) =>
      Effect.sync(() => {
        expect(middle().y).toBeLessThan(0);
        app.container.style.translate = "0 200px";
        expect(middle().y).toBeGreaterThan(0);
        expect(middle().isSeen).toBe(false);
      }),
    ));

  test("is seen once the Tab key comes to it, and gone again once pressed", () =>
    played(
      "/",
      homeOnly,
      (app) =>
        Effect.gen(function* () {
          yield* Effect.promise(() => userEvent.tab());
          yield* app.rest;
          expect(document.activeElement).toBe(skip());
          expect(middle().y).toBeGreaterThan(0);
          expect(middle().isSeen).toBe(true);

          yield* Effect.promise(() => userEvent.keyboard("{Enter}"));
          yield* app.rest;
          expect(document.activeElement?.id).toBe("home-page");
          app.container.style.translate = "0 200px";
          expect(middle().y).toBeGreaterThan(0);
          expect(middle().isSeen).toBe(false);
        }),
      400,
    ));
});
