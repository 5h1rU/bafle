import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { OPEN_DETAIL, PUSH_PAGE, SWITCH_SECTION } from "../../src/ui/App.ts";
import { CHOOSE_TRACK, ISLAND_APPEARS } from "../../src/ui/components/Artwork.ts";
import { makeViewTransition } from "../../src/ui/viewTransitions.ts";

import "../../src/styles.css";

// WHAT THE HOST MAKES OF A VIEW TRANSITION ASKED FOR

// The host's hook over the real document and the browser's own transitions:
// which types each one starts with, by what the outgoing screen draws, and
// that the cover on its way is a picture of its own, taken of the old screen,
// with no name before the transition or after it.

const COVER = "track-cover-tr-1";

/** A transition started: its types, and whether the cover is a picture of its own taken of the old screen. */
type Started = Readonly<{ types: ReadonlyArray<string>; carriesCover: boolean }>;

let started: Array<Promise<Started>> = [];
let hook: ReturnType<typeof makeViewTransition>;

const picture = (): HTMLElement | null => document.querySelector("[data-flight]");

const nameNow = (): string => {
  const shown = picture();
  return shown === null ? "no picture" : getComputedStyle(shown).viewTransitionName;
};

/** A row's cover on the screen, as its list draws it. */
const drawCover = (): void => {
  const cover = document.createElement("div");
  cover.className = "catalog-art";
  cover.dataset["flight"] = COVER;
  cover.style.viewTransitionName = COVER;
  cover.textContent = "cover";
  document.body.append(cover);
};

/** The pictures the browser took of the old screen, by their names, as its transition moves them. */
const picturesOfOldScreen = (): ReadonlyArray<string> =>
  document.getAnimations().flatMap(({ effect }) => {
    const pseudo = effect instanceof KeyframeEffect ? effect.pseudoElement : null;
    return pseudo?.startsWith("::view-transition-old") === true ? [pseudo] : [];
  });

/** The hook asked for `types`: what it started, if anything, once the update has been drawn and is over. */
const asked = async (types: ReadonlyArray<string>): Promise<Started | undefined> => {
  const before = started.length;
  const drawn = Promise.withResolvers<void>();
  hook(() => drawn.resolve(), types);
  await drawn.promise;
  const transition = await started[before];
  await document.activeViewTransition?.finished;
  return transition;
};

beforeEach(() => {
  started = [];
  hook = makeViewTransition();
  const start = document.startViewTransition.bind(document);
  vi.spyOn(document, "startViewTransition").mockImplementation((options) => {
    if (typeof options !== "object" || options === null) throw new Error("Started untyped");
    const transition = start(options);
    started.push(
      transition.ready.then(() => ({
        types: [...(options.types ?? [])],
        carriesCover: picturesOfOldScreen().some((pseudo) => pseudo.includes(COVER)),
      })),
    );
    return transition;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe("a track put in the player", () => {
  test("its cover travels, named on the old screen for its flight alone", async () => {
    drawCover();
    expect(nameNow()).toBe("none");
    expect(await asked([CHOOSE_TRACK, COVER])).toEqual({
      types: [CHOOSE_TRACK, COVER],
      carriesCover: true,
    });
    expect(nameNow()).toBe("none");
  });

  test("the first brings the island, with the cover on its way or on its disc", async () => {
    expect((await asked([CHOOSE_TRACK, COVER, ISLAND_APPEARS]))?.types).toEqual([ISLAND_APPEARS]);
    drawCover();
    expect((await asked([CHOOSE_TRACK, COVER, ISLAND_APPEARS]))?.types).toEqual([
      CHOOSE_TRACK,
      COVER,
      ISLAND_APPEARS,
    ]);
  });

  test("a later one from a list with no picture of it has nothing to carry, and sets nothing moving", async () => {
    expect(await asked([CHOOSE_TRACK, COVER])).toBeUndefined();
  });
});

describe("a change of page", () => {
  test("opened from a list with its picture, the picture travels; with none, the page comes over", async () => {
    expect((await asked([OPEN_DETAIL, COVER]))?.types).toEqual([PUSH_PAGE]);
    drawCover();
    expect(await asked([OPEN_DETAIL, COVER])).toEqual({
      types: [OPEN_DETAIL, COVER],
      carriesCover: true,
    });
    expect(await asked([SWITCH_SECTION])).toEqual({
      types: [SWITCH_SECTION],
      carriesCover: false,
    });
  });
});
