import { afterEach, describe, expect, test } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import {
  FOCUS_GROUP_ATTRIBUTE,
  FOCUS_STOP_ATTRIBUTE,
  keepTabStops,
} from "../src/kit/FocusGroup.ts";

// A list that is one stop of the Tab key (`src/kit/FocusGroup.ts`), in the
// real document: which of its pieces Tab stops at, where the arrows lead,
// and which keys a piece keeps for itself.

const stops: Array<() => void> = [];

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  document.body.replaceChildren();
});

const control = (name: string): HTMLButtonElement => {
  const button = document.createElement("button");
  button.textContent = name;
  return button;
};

const piece = (name: string): HTMLButtonElement => {
  const button = control(name);
  button.setAttribute(FOCUS_STOP_ATTRIBUTE, "");
  button.style.cssText = "display: inline-block; width: 100px; height: 40px";
  return button;
};

/** A control, a list of three pieces in one line, and a control after it, with the list kept. */
const drawn = () => {
  const before = control("before");
  const list = document.createElement("div");
  list.setAttribute(FOCUS_GROUP_ATTRIBUTE, "");
  const pieces = [piece("one"), piece("two"), piece("three")] as const;
  list.append(...pieces);
  const after = control("after");
  document.body.append(before, list, after);
  stops.push(keepTabStops(document.body));
  return { before, list, pieces, after };
};

const indexes = (pieces: ReadonlyArray<HTMLElement>): ReadonlyArray<string | null> =>
  pieces.map((each) => each.getAttribute("tabindex"));

/** The observer of what is drawn in a list has run. */
const seen = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("a list that is one stop of the Tab key", () => {
  test("Tab stops at its first piece, and goes on past the others", async () => {
    const { before, pieces, after } = drawn();

    expect(indexes(pieces)).toEqual(["0", "-1", "-1"]);
    before.focus();
    await userEvent.tab();
    expect(document.activeElement).toBe(pieces[0]);
    await userEvent.tab();
    expect(document.activeElement).toBe(after);
  });

  test("the arrows, Home and End go between its pieces", async () => {
    const { pieces } = drawn();

    pieces[0].focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(pieces[1]);
    await userEvent.keyboard("{End}");
    expect(document.activeElement).toBe(pieces[2]);
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(pieces[2]);
    await userEvent.keyboard("{Home}");
    expect(document.activeElement).toBe(pieces[0]);
  });

  test("Tab comes back to the piece the focus was last on", async () => {
    const { pieces, after } = drawn();

    pieces[0].focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(indexes(pieces)).toEqual(["-1", "0", "-1"]);
    await userEvent.tab();
    expect(document.activeElement).toBe(after);
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(pieces[1]);
  });

  test("a piece given the focus by a press, or by the app, is the one Tab stops at", () => {
    const { pieces } = drawn();

    pieces[2].focus();
    expect(indexes(pieces)).toEqual(["-1", "-1", "0"]);
  });

  test("a piece drawn later takes its place among the others", async () => {
    const { list, pieces } = drawn();
    const late = piece("late");

    list.append(late);
    await seen();
    expect(indexes([...pieces, late])).toEqual(["0", "-1", "-1", "-1"]);
  });

  test("when the piece Tab stopped at goes, the first is the one", async () => {
    const { pieces } = drawn();

    pieces[1].focus();
    pieces[1].blur();
    pieces[1].remove();
    await seen();
    expect(indexes([pieces[0], pieces[2]])).toEqual(["0", "-1"]);
  });

  test("a list drawn later is kept too", async () => {
    drawn();
    const list = document.createElement("div");
    list.setAttribute(FOCUS_GROUP_ATTRIBUTE, "");
    const pieces = [piece("four"), piece("five")];
    list.append(...pieces);

    document.body.append(list);
    await seen();
    expect(indexes(pieces)).toEqual(["0", "-1"]);
  });
});

describe("the keys a piece keeps", () => {
  /** The arrows that went on down the document from a piece, past what keeps the lists. */
  const heardBelow = (): ReadonlyArray<string> => {
    const keys: Array<string> = [];
    document.documentElement.addEventListener("keydown", ({ key }) => keys.push(key), {
      capture: true,
      signal: AbortSignal.timeout(5000),
    });
    return keys;
  };

  test("an arrow on a piece goes no further down: what opens on one does not hear it", async () => {
    const { pieces } = drawn();
    const keys = heardBelow();

    pieces[0].focus();
    await userEvent.keyboard("{ArrowDown}{ArrowRight}");
    expect(keys).toEqual([]);
  });

  test("Enter and Space are the piece's own", async () => {
    const { pieces } = drawn();
    const keys = heardBelow();

    pieces[0].focus();
    await userEvent.keyboard("{Enter}");
    expect(keys).toEqual(["Enter"]);
  });

  test("a handle that has taken its song up, and a control whose menu is open, answer the arrows themselves", async () => {
    const { pieces } = drawn();
    const keys = heardBelow();

    pieces[0].setAttribute("aria-pressed", "true");
    pieces[0].focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(pieces[0]);

    pieces[1].setAttribute("aria-expanded", "true");
    pieces[1].focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(pieces[1]);
    expect(keys).toEqual(["ArrowRight", "ArrowDown"]);
  });

  test("an arrow anywhere else is no business of a list's", async () => {
    const { before } = drawn();
    const keys = heardBelow();

    before.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(keys).toEqual(["ArrowDown"]);
  });
});
