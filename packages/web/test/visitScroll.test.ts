import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { type Visit, keepVisitScroll } from "../src/visitScroll.ts";

// Where each visit of a page was left (`src/visitScroll.ts`), by itself: a
// box that pages are put in and taken out of, as the shell's places are, and
// the visits said to it one after another.

const ALBUM_PAGE = "album-page";

let box = document.createElement("div");

/** A page of one kind takes the place: another element under the same id, as another key draws it. */
const draw = (): HTMLElement => {
  box.replaceChildren();
  const page = document.createElement("div");
  page.id = ALBUM_PAGE;
  page.style.cssText = "height: 100px; overflow: auto";
  const songs = document.createElement("div");
  songs.style.height = "2000px";
  page.append(songs);
  box.append(page);
  return page;
};

const scrollTo = (page: HTMLElement, top: number): void => {
  page.scrollTop = top;
  page.dispatchEvent(new Event("scroll"));
};

const album = (id: string, at: number, stands: Visit["stands"]): Visit => ({
  pageId: ALBUM_PAGE,
  address: `/album/${id}`,
  at,
  stands,
});

const section = (at: number): Visit => ({ pageId: null, address: "/new", at, stands: "AsLeft" });

beforeEach(() => {
  box = document.createElement("div");
  document.body.append(box);
});

afterEach(() => {
  box.remove();
});

test("a visit gone back to is where it was left", () => {
  const page = draw();
  const kept = keepVisitScroll(box, album("a", 5, "AtTop"));
  scrollTo(page, 300);
  kept.show(section(4));
  page.scrollTop = 0;
  kept.show(album("a", 5, "AsLeft"));
  expect(page.scrollTop).toBe(300);
  kept.stop();
});

test("a visit that takes the position another had is not put back where that one was left", () => {
  const first = draw();
  const kept = keepVisitScroll(box, album("a", 5, "AtTop"));
  scrollTo(first, 300);
  kept.show(section(4));

  // A link to the same album: another visit of it, at the position the first had.
  const again = draw();
  kept.show(album("a", 5, "AtTop"));
  expect(again.scrollTop).toBe(0);

  // It never scrolls, and gives its place to another album's page.
  draw();
  kept.show(album("b", 6, "AtTop"));

  // Back to it: it was left at its top.
  const back = draw();
  back.scrollTop = 300;
  kept.show(album("a", 5, "AsLeft"));
  expect(back.scrollTop).toBe(0);
  kept.stop();
});

test("a page found as it stands is left there, and gone back to is found there", () => {
  const page = draw();
  const kept = keepVisitScroll(box, album("a", 5, "AtTop"));
  scrollTo(page, 300);
  kept.show(section(6));

  // A link to the album kept behind: found as it stands, at another position.
  kept.show(album("a", 7, "AsItStands"));
  expect(page.scrollTop).toBe(300);
  kept.show(section(8));
  page.scrollTop = 0;
  kept.show(album("a", 7, "AsLeft"));
  expect(page.scrollTop).toBe(300);
  kept.stop();
});
