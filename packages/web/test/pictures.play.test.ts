import * as Effect from "effect/Effect";
import { describe, expect, test } from "vite-plus/test";
import { FAILED_PICTURE_ATTRIBUTE } from "../src/components/Artwork.ts";
import { featured } from "./visual/catalog.ts";
import { Answer } from "./layers.ts";
import { played } from "./played.ts";

import "../src/styles.css";

// A picture that does not come (navigation rule 10): its box shows Bafle's
// mark of a picture that did not come, on the box's own ground, and never the
// browser's mark of a broken picture. The style sheet the app ships is drawn
// here, since what is seen is the class lists' (`PICTURE_CLASS`,
// `FailedPicture` in `components/Artwork.ts`).
//
// NOTE: a picture's own failure and its load, as the browser tells them: an
// `error` and a `load` on the picture, heard at the document on their way
// down (`MarkFailedPictures`).

/** The mark in a picture's box: what stands under the picture. */
const markOf = (picture: HTMLImageElement): Element => {
  const mark = picture.parentElement?.querySelector(":scope > span[aria-hidden]");
  if (mark === null || mark === undefined) throw new Error("The picture's box has no mark");
  return mark;
};

describe("a picture that does not come", () => {
  test("is not seen, and Bafle's mark stands in its place until it comes after all", () =>
    played("/", { HomeFeed: [Answer.value(featured)] }, (app) =>
      Effect.gen(function* () {
        const picture = app.container.querySelector<HTMLImageElement>("#home-page img");
        if (picture === null) throw new Error("Home draws no picture");
        // NOTE: the pictures here are drawn in the page itself (`data:`), so
        // that they come: a picture that came is the one to make fail.
        yield* Effect.promise(() => picture.decode());

        // Come, it is what is seen: the mark under it is not.
        expect(getComputedStyle(markOf(picture)).display).toBe("none");

        picture.dispatchEvent(new Event("error"));
        yield* app.rest;
        expect(picture.getAttribute(FAILED_PICTURE_ATTRIBUTE)).toBe("failed");
        expect(getComputedStyle(picture).visibility).toBe("hidden");
        expect(getComputedStyle(markOf(picture)).display).toBe("flex");

        picture.dispatchEvent(new Event("load"));
        yield* app.rest;
        expect(picture.hasAttribute(FAILED_PICTURE_ATTRIBUTE)).toBe(false);
        expect(getComputedStyle(picture).visibility).toBe("visible");
        expect(getComputedStyle(markOf(picture)).display).toBe("none");
      }),
    ));
});
