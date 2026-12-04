import { afterEach, beforeEach, expect, test } from "vite-plus/test";

// What `src/services/NavigationHistory.ts` leans on in the browser's
// Navigation API, on this page's own history. Each is how Chromium does it;
// where a browser does another thing, the history written over it is to be
// read again.

const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 150));

const OURS = { ours: true };

type Heard = ReadonlyArray<string | number | boolean | null>;

let address = "";
let state: unknown = null;
let heard: Array<Heard> = [];

const at = (): number => navigation.currentEntry?.index ?? -1;

const onNavigate = (event: NavigateEvent): void => {
  heard.push(["navigate", event.navigationType, event.destination.index, event.hashChange, at()]);
  if (event.info === OURS) event.intercept({ focusReset: "manual", scroll: "manual" });
};

const onChange = (event: NavigationCurrentEntryChangeEvent): void => {
  heard.push(["change", event.navigationType, at(), location.pathname]);
};

const onPop = (): void => {
  heard.push(["popstate", at(), location.pathname]);
};

/** A navigation as the Router's own are asked for: intercepted, with nothing to wait for. */
const write = (url: string, how: "push" | "replace", entry: unknown): void => {
  const { committed, finished } = navigation.navigate(url, {
    state: entry,
    history: how,
    info: OURS,
  });
  committed?.catch(() => undefined);
  finished?.catch(() => undefined);
};

// NOTE: an entry of the test's own, so that a move back never leaves the page
// that runs it. The address is put back after, and the entries stay.
beforeEach(() => {
  address = `${location.pathname}${location.search}${location.hash}`;
  state = history.state;
  history.pushState(null, "", "/new");
  heard = [];
  navigation.addEventListener("navigate", onNavigate);
  navigation.addEventListener("currententrychange", onChange);
  window.addEventListener("popstate", onPop);
});

afterEach(() => {
  navigation.removeEventListener("navigate", onNavigate);
  navigation.removeEventListener("currententrychange", onChange);
  window.removeEventListener("popstate", onPop);
  history.replaceState(state, "", address);
});

test("a navigation that is intercepted is written before `navigate` returns", () => {
  const start = at();

  write("/radio", "push", { n: 1 });
  expect(location.pathname).toBe("/radio");
  expect(at()).toBe(start + 1);
  expect(navigation.currentEntry?.getState()).toEqual({ n: 1 });

  write("/genres", "replace", { n: 2 });
  expect(location.pathname).toBe("/genres");
  expect(at()).toBe(start + 1);
  expect(navigation.currentEntry?.getState()).toEqual({ n: 2 });

  // The state is the Navigation API's own: the old one says nothing of it.
  expect(history.state).toBeNull();
  expect(heard).toEqual([
    ["navigate", "push", -1, false, start],
    ["change", "push", start + 1, "/radio"],
    ["navigate", "replace", -1, false, start + 1],
    ["change", "replace", start + 1, "/genres"],
  ]);
});

test("an entry written the old way has a position, and loses the state kept in it", () => {
  const start = at();
  write("/radio", "push", { n: 1 });

  history.replaceState({ old: true }, "", "/radio?again");
  expect(at()).toBe(start + 1);
  expect(navigation.currentEntry?.getState()).toBeUndefined();

  history.pushState({ old: true }, "", "/genres");
  expect(at()).toBe(start + 2);
  expect(navigation.currentEntry?.getState()).toBeUndefined();

  navigation.updateCurrentEntry({ state: { n: 2 } });
  expect(navigation.currentEntry?.getState()).toEqual({ n: 2 });
  expect(history.state).toEqual({ old: true });
});

test("a move through the history says where it leads before it is made, and `popstate` comes last", async () => {
  const start = at();
  write("/radio", "push", { n: 1 });
  write("/genres", "push", { n: 2 });
  heard = [];

  history.go(-2);
  await settled();
  expect(heard).toEqual([
    ["navigate", "traverse", start, false, start + 2],
    ["change", "traverse", start, "/new"],
    ["popstate", start, "/new"],
  ]);

  // By the entry's key, whatever stands between.
  heard = [];
  const ahead = navigation.entries()[start + 2];
  expect(ahead).toBeDefined();
  if (ahead === undefined) return;
  await navigation.traverseTo(ahead.key).finished;
  await settled();
  expect(heard).toEqual([
    ["navigate", "traverse", start + 2, false, start],
    ["change", "traverse", start + 2, "/genres"],
    ["popstate", start + 2, "/genres"],
  ]);
  expect(navigation.currentEntry?.getState()).toEqual({ n: 2 });
});

test("a fragment set by hand is an entry of the browser's, told as a move is", async () => {
  const start = at();
  location.hash = "part";
  await settled();
  expect(heard).toEqual([
    ["navigate", "push", -1, true, start],
    ["change", "push", start + 1, "/new"],
    ["popstate", start + 1, "/new"],
  ]);
});
