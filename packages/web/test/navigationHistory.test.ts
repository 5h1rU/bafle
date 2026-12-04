import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import * as NavigationHistory from "../src/services/NavigationHistory.ts";

// The history the Router runs on, over this page's own Navigation API
// (`src/services/NavigationHistory.ts`), by itself: what the Router asks of a
// history (`Router.History`), kept. The Router over it, and the app over
// that, are in `historyMoves.test.ts`.

const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 150));

type Popped = Readonly<{ url: string; state: unknown; animated: boolean | undefined }>;

let address = "";
let state: unknown = null;
let over = NavigationHistory.make(window);
let popped: Array<Popped> = [];
let moved: Array<number> = [];
let added: Array<boolean> = [];

// NOTE: an entry of the test's own, so that a move back never leaves the page
// that runs it. The address is put back after, and the entries stay.
beforeEach(() => {
  address = `${location.pathname}${location.search}${location.hash}`;
  state = history.state;
  history.pushState(null, "", "/new");
  over = NavigationHistory.make(window);
  popped = [];
  moved = [];
  added = [];
  over.history.listen((url, entry, animated) => popped.push({ url, state: entry, animated }));
  over.moved((move) => {
    moved.push(move.at);
    added.push(move.added);
  });
});

afterEach(() => {
  over.stop();
  vi.restoreAllMocks();
  history.replaceState(state, "", address);
});

describe("an entry the Router writes", () => {
  test("is there to read as soon as it is written, and is no move", () => {
    const start = over.position();

    over.history.push("/radio", { n: 1 });
    expect(over.history.current()).toEqual({ url: "/radio", state: { n: 1 } });
    expect(over.position()).toBe(start + 1);

    over.history.replace("/genres?a=b#part", { n: 2 });
    expect(over.history.current()).toEqual({ url: "/genres?a=b#part", state: { n: 2 } });
    expect(over.position()).toBe(start + 1);

    expect(popped).toEqual([]);
    expect(moved).toEqual([]);
  });

  test.each([
    {
      refusal: "aloud",
      refuse: () => {
        throw new DOMException("The page is being put away", "InvalidStateError");
      },
    },
    {
      refusal: "on its promises alone",
      refuse: () => ({
        committed: Promise.reject(new DOMException("Refused", "AbortError")),
        finished: Promise.reject(new DOMException("Refused", "AbortError")),
      }),
    },
  ])("is written the old way when the browser refuses it $refusal", ({ refuse }) => {
    const start = over.position();
    vi.spyOn(navigation, "navigate").mockImplementation(refuse);

    over.history.push("/radio", { n: 1 });
    expect(over.history.current()).toEqual({ url: "/radio", state: { n: 1 } });
    expect(over.position()).toBe(start + 1);

    over.history.replace("/genres", { n: 2 });
    expect(over.history.current()).toEqual({ url: "/genres", state: { n: 2 } });
    expect(over.position()).toBe(start + 1);

    expect(popped).toEqual([]);
    expect(moved).toEqual([]);
  });
});

describe("a move through the history", () => {
  test("is told to the Router and then to the app, with the entry's state and its position", async () => {
    const start = over.position();
    over.history.push("/radio", { n: 1 });
    over.history.push("/genres", { n: 2 });

    const order: Array<string> = [];
    over.history.listen(() => order.push("the Router"));
    over.moved(() => order.push("the app"));

    over.history.go(-1);
    await settled();
    over.history.go(1);
    await settled();
    expect(popped).toEqual([
      { url: "/radio", state: { n: 1 }, animated: false },
      { url: "/genres", state: { n: 2 }, animated: false },
    ]);
    expect(moved).toEqual([start + 1, start + 2]);
    expect(order).toEqual(["the Router", "the app", "the Router", "the app"]);

    // Over however many entries, to one the Router did not write.
    over.history.go(-2);
    await settled();
    expect(popped.at(-1)).toEqual({ url: "/new", state: undefined, animated: false });
    expect(moved.at(-1)).toBe(start);
  });

  test("past either end of what is known goes nowhere", async () => {
    over.history.push("/radio", { n: 1 });
    over.history.go(1);
    await settled();
    expect(over.history.current().url).toBe("/radio");
    expect(popped).toEqual([]);
  });

  test("is told as one the browser drew when the browser says so", async () => {
    over.history.push("/radio", { n: 1 });
    vi.spyOn(NavigateEvent.prototype, "hasUAVisualTransition", "get").mockReturnValue(true);
    history.back();
    await settled();
    expect(popped).toEqual([{ url: "/new", state: undefined, animated: true }]);
  });

  test("is no longer told once the history is stopped", async () => {
    over.history.push("/radio", { n: 1 });
    over.stop();
    history.back();
    await settled();
    expect(popped).toEqual([]);
    expect(moved).toEqual([]);
  });
});

describe("the entries round the one the browser is at", () => {
  test("are there to read, behind and ahead, in the order the history has them", async () => {
    over.history.push("/radio", { n: 1 });
    over.history.push("/genres?a=b", { n: 2 });
    over.history.push("/search", { n: 3 });
    over.history.go(-2);
    await settled();
    const { behind, ahead } = over.around();
    // NOTE: behind are the entries every test of this page left too.
    expect(behind.at(-1)).toBe("/new");
    expect(ahead).toEqual(["/genres?a=b", "/search"]);
  });

  test("one is gone to by its position, over however many entries, in one move", async () => {
    const start = over.position();
    over.history.push("/radio", { n: 1 });
    over.history.push("/genres", { n: 2 });
    over.history.push("/search", { n: 3 });

    over.goTo(start);
    await settled();
    expect(over.history.current().url).toBe("/new");
    expect(moved).toEqual([start]);

    over.goTo(start + 3);
    await settled();
    expect(over.history.current()).toEqual({ url: "/search", state: { n: 3 } });
    expect(moved).toEqual([start, start + 3]);
  });

  test("it is that very entry, wherever the browser has got to by then", async () => {
    const start = over.position();
    over.history.push("/radio", { n: 1 });
    over.history.push("/genres", { n: 2 });
    // The listener's Back is on its way as the app asks for its own move.
    history.back();
    over.goTo(start);
    await settled();
    expect(over.history.current().url).toBe("/new");
    expect(over.position()).toBe(start);
  });

  test("where there is none, or it is the one the browser is at, nothing moves", async () => {
    const start = over.position();
    over.goTo(start);
    over.goTo(start + 5);
    await settled();
    expect(over.position()).toBe(start);
    expect(moved).toEqual([]);
  });
});

describe("a browser that lets go of its oldest entries", () => {
  // NOTE: a browser keeps so many entries for a tab and no more (Chromium,
  // 50). No test fills a tab's history, which is not this frame's alone, so
  // what Chromium was seen to do then is said for it: some time after the
  // push, and with no event, the oldest entries are gone and every other is
  // numbered again, that many less.
  const letGoOf = (gone: number): void => {
    const entries = navigation.entries.bind(navigation);
    const index = Object.getOwnPropertyDescriptor(NavigationHistoryEntry.prototype, "index")?.get;
    vi.spyOn(navigation, "entries").mockImplementation(() => entries().slice(gone));
    vi.spyOn(NavigationHistoryEntry.prototype, "index", "get").mockImplementation(function (
      this: NavigationHistoryEntry,
    ) {
      const real: unknown = index?.call(this);
      return typeof real === "number" ? real - gone : -1;
    });
  };

  test("keeps every position it gave, and goes to the entry each was of", async () => {
    const start = over.position();
    over.history.push("/radio", { n: 1 });
    over.history.push("/genres", { n: 2 });
    over.history.push("/search", { n: 3 });
    expect(over.position()).toBe(start + 3);

    letGoOf(2);
    expect(navigation.currentEntry?.index).toBe(start + 1);
    expect(over.position()).toBe(start + 3);

    // An entry added after that is one further on, as the shell counts it.
    over.history.push("/settings", { n: 4 });
    expect(over.position()).toBe(start + 4);

    over.goTo(start + 1);
    await settled();
    expect(over.history.current()).toEqual({ url: "/radio", state: { n: 1 } });
    expect(over.position()).toBe(start + 1);
    expect(moved).toEqual([start + 1]);

    history.forward();
    await settled();
    expect(over.history.current().url).toBe("/genres");
    expect(moved).toEqual([start + 1, start + 2]);
  });
});

describe("what someone else writes", () => {
  test("a fragment set by hand is told as a move, and an entry written the old way is not", async () => {
    const start = over.position();
    location.hash = "part";
    await settled();
    expect(popped).toEqual([{ url: "/new#part", state: undefined, animated: false }]);
    expect(moved).toEqual([start + 1]);
    // It is an entry added there, and a move back to the one before is not.
    expect(added).toEqual([true]);
    history.back();
    await settled();
    expect(added).toEqual([true, false]);
    history.forward();
    await settled();

    history.pushState({ other: true }, "", "/radio");
    await settled();
    expect(popped).toHaveLength(3);
    expect(over.position()).toBe(start + 2);
  });
});
