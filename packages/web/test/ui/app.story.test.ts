import { AlbumId } from "@bafle/domain/Catalog/Album";
import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import { Story } from "@effect/ui/testing";
import { describe, expect, test } from "vitest";
import {
  AppMessage,
  type AppModel,
  AppNoDeps,
  AskAhead,
  CLOSE_DETAIL,
  OPEN_DETAIL,
  OpenPage,
  RefreshPage,
  SWITCH_SECTION,
  WaitForTypingPause,
  transitionOf,
} from "../../src/ui/App.ts";
import { pictureFlightName } from "../../src/ui/components/Artwork.ts";
import { AppRoute } from "../../src/ui/routes.ts";
import { fullAlbum } from "../visual/catalog.ts";

// THE SHELL, AS A STORY

// What `OpenPage`'s answers do to the shell (navigation rules 1 to 7): a page
// that can take the screen does, and the URL with it; one chosen from a tile
// that could not be asked stays behind its tile; one the shell holds takes
// the screen at once, and is asked again behind it. And which view
// transition each change of the screen is drawn with (`transitionOf`).

type Steps = Story.Steps<typeof AppNoDeps>;

const home = AppRoute.Home();
const albumId = AlbumId.make(fullAlbum.id);
const album = AppRoute.Album({ params: { albumId } });

/** The name of the Command that pushes a history entry (`Router.push`). */
const PUSH = "@effect/ui/Router/Push";

/** The names of the Commands pending, in order. */
const pendingNames = (s: Steps): ReadonlyArray<string> =>
  s.pending.map(({ command }) => command.name);

/**
 * Marks every Command pending that only acts on the document or the history
 * (a focus, the system's bar, a push) as meant to stay pending: a story runs
 * none of them, and they would hold the next message back.
 */
const leaveTheDocument = (s: Steps): Steps => {
  for (const { command } of s.pending) {
    if (!["app/OpenPage", "app/RefreshPage", "app/AskAhead"].includes(command.name)) {
      s.keepPending(command);
    }
  }
  return s;
};

/** The app opened at Home, which the catalog answered. */
const homeShown = (): Steps => {
  const s = Story.start(AppNoDeps, { route: home });
  s.resolve(
    OpenPage,
    AppMessage.SucceededOpenPage({ route: home, forScreen: true, missing: false }),
  );
  return leaveTheDocument(s);
};

describe("the first page", () => {
  test("is on screen at once, as placeholders, and asked for", () => {
    const s = Story.start(AppNoDeps, { route: home });
    expect(s.model.route).toEqual(home);
    expect(s.model.launch).toBe("Launching");
    expect(s.pending.map(({ command }) => command.args)).toEqual([
      { route: home, forScreen: true },
    ]);
  });

  test("answered, launches the app and asks for the other sections, one at a time", () => {
    const s = homeShown();
    expect(s.model.launch).toBe("Launched");
    expect(pendingNames(s)).toEqual([
      "PaintSystemBar",
      "app/AskAhead",
      "app/AskAhead",
      "app/AskAhead",
    ]);
    expect(
      s.pending
        .filter(({ command }) => command.name === "app/AskAhead")
        .map(({ command }) => command.args),
    ).toEqual([
      { route: AppRoute.New() },
      { route: AppRoute.Genres() },
      { route: AppRoute.Radio() },
    ]);
  });

  test("that could not be asked launches the app, and asks for nothing ahead", () => {
    const s = Story.start(AppNoDeps, { route: home });
    s.resolve(
      OpenPage,
      AppMessage.FailedOpenPage({ route: home, forScreen: true, error: new CatalogUnavailable() }),
    );
    expect(s.model.launch).toBe("Launched");
    expect(s.model.refused).toEqual({ "/": "CatalogUnavailable" });
    expect(pendingNames(s)).toEqual(["PaintSystemBar"]);
  });
});

describe("a page chosen from a tile", () => {
  test("is waited for: the page on screen, the URL and the history stay", () => {
    const s = homeShown().send(AppMessage.ClickedLink({ route: album }));
    expect(s.model.route).toEqual(home);
    expect(s.model.awaiting).toEqual({ _tag: "Intention", route: album, viaKeyboard: false });
    expect(s.model.trail).toEqual([]);
    expect(pendingNames(s)).toContain("app/OpenPage");
    expect(pendingNames(s)).not.toContain(PUSH);
  });

  test("answered, takes the screen, with one new history entry behind it", () => {
    const s = homeShown()
      .send(AppMessage.ClickedLink({ route: album }))
      .resolve(
        OpenPage,
        AppMessage.SucceededOpenPage({ route: album, forScreen: false, missing: false }),
      );
    expect(s.model.route).toEqual(album);
    expect(s.model.awaiting._tag).toBe("Nothing");
    expect(s.model.trail).toEqual([home]);
    expect(s.model.held[AppRoute.print(album)]).toBe(true);
    expect(s.pending.filter(({ command }) => command.name === PUSH)).toHaveLength(1);
  });

  test("that could not be asked stays behind its tile: the screen and the URL are as they were", () => {
    const s = homeShown()
      .send(AppMessage.ClickedLink({ route: album }))
      .resolve(
        OpenPage,
        AppMessage.FailedOpenPage({
          route: album,
          forScreen: false,
          error: new CatalogUnavailable(),
        }),
      );
    expect(s.model.route).toEqual(home);
    expect(s.model.maybeFailedTile).toBe(AppRoute.print(album));
    expect(s.model.trail).toEqual([]);
    expect(s.pending.filter(({ command }) => command.name === PUSH)).toHaveLength(0);
  });

  test("an answer for an intention abandoned for another is for nothing awaited", () => {
    const s = homeShown()
      .send(AppMessage.ClickedLink({ route: album }))
      .send(AppMessage.ClickedLink({ route: AppRoute.New() }))
      .resolve(
        OpenPage,
        AppMessage.SucceededOpenPage({ route: album, forScreen: false, missing: false }),
      );
    expect(s.model.route).toEqual(home);
    expect(s.model.awaiting).toEqual({
      _tag: "Intention",
      route: AppRoute.New(),
      viaKeyboard: false,
    });
  });
});

describe("a page the shell holds", () => {
  test("takes the screen at once and is asked again behind it", () => {
    const s = homeShown();
    s.resolve(AskAhead, AppMessage.CompletedAskAhead({ route: AppRoute.New(), held: true }));
    leaveTheDocument(s.send(AppMessage.ClickedLink({ route: AppRoute.New() })));
    expect(s.model.route).toEqual(AppRoute.New());
    expect(s.model.trail).toEqual([home]);
    expect(pendingNames(s)).toContain("app/RefreshPage");
  });

  test("whose refresh failed shows what it held, and the notice says so", () => {
    const s = homeShown();
    s.send(AppMessage.ClickedLink({ route: home }));
    leaveTheDocument(s);
    s.resolve(
      RefreshPage,
      AppMessage.FailedRefreshPage({ route: home, error: new CatalogUnavailable() }),
    );
    expect(s.model.stale).toEqual({ address: "/", reason: "CatalogUnavailable" });
    expect(s.model.staleNotice).toBe("Open");
  });
});

describe("Search (navigation rule 8)", () => {
  const searchFor = (q: string) => AppRoute.Search({ search: { q } });

  /** The name of the Command that rewrites the URL's search in place (`Router.patchSearch`). */
  const PATCH_SEARCH = "@effect/ui/Router/PatchSearch";

  /** The app opened at Search with `q` in its field, which the catalog answered. */
  const searchShown = (q: string): Steps => {
    const route = searchFor(q);
    const s = Story.start(AppNoDeps, { route });
    s.resolve(OpenPage, AppMessage.SucceededOpenPage({ route, forScreen: true, missing: false }));
    return leaveTheDocument(s);
  };

  test("opens with its field, which takes the focus", () => {
    const s = Story.start(AppNoDeps, { route: AppRoute.Search() });
    expect(s.model.maybeSearchText).toBeNull();
    expect(s.pending.map(({ command }) => command.args)).toContainEqual({
      selector: "#search-field",
      orElse: null,
      preventScroll: true,
    });
  });

  test("typing rewrites Search's own entry, and waits for a pause before it asks", () => {
    const s = searchShown("daft").send(AppMessage.ChangedSearchText({ text: "daft p" }));
    expect(s.model.route).toEqual(searchFor("daft p"));
    expect(s.model.maybeSearchText).toBe("daft p");
    expect(s.model.trail).toEqual([]);
    expect(pendingNames(s)).toContain(PATCH_SEARCH);
    expect(pendingNames(s)).not.toContain(PUSH);
    expect(pendingNames(s)).toContain("app/WaitForTypingPause");
    expect(pendingNames(s)).not.toContain("app/OpenPage");
  });

  test("once the typing pauses and the catalog answers, holds the term", () => {
    const s = searchShown("daft").send(AppMessage.ChangedSearchText({ text: "punk" }));
    s.resolve(WaitForTypingPause, AppMessage.SucceededRefreshPage({ route: searchFor("punk") }));
    expect(s.model.held["/search?q=punk"]).toBe(true);
  });

  test("emptied, leads nowhere: Search with nothing in its field, and the field keeps the focus", () => {
    const s = searchShown("daft").send(AppMessage.ClearedSearch());
    expect(s.model.route).toEqual(AppRoute.Search());
    expect(s.model.maybeSearchText).toBeNull();
    expect(pendingNames(s)).toContain(PATCH_SEARCH);
    expect(s.pending.map(({ command }) => command.args)).toContainEqual({
      selector: "#search-field",
      orElse: null,
      preventScroll: true,
    });
  });

  test("typing while an arrival is awaited abandons it, and pushes Search after the arrival's page", () => {
    const s = searchShown("daft");
    // Back from Search to a page the shell does not hold: the URL is at the album, the screen at Search.
    s.send(AppMessage.ChangedRoute({ route: album }));
    leaveTheDocument(s);
    expect(s.model.awaiting).toMatchObject({ _tag: "Arrival", route: album });
    s.send(AppMessage.ChangedSearchText({ text: "punk" }));
    expect(s.model.awaiting._tag).toBe("Nothing");
    expect(s.model.route).toEqual(searchFor("punk"));
    expect(s.model.trail).toEqual([album]);
    expect(pendingNames(s)).toContain(PUSH);
    expect(pendingNames(s)).not.toContain(PATCH_SEARCH);
  });

  test("Back within Search is followed as typing is: no wait, and the catalog asked after the pause", () => {
    const s = searchShown("daft").send(AppMessage.ChangedSearchText({ text: "punk" }));
    leaveTheDocument(s);
    s.send(AppMessage.ChangedRoute({ route: searchFor("daft") }));
    expect(s.model.route).toEqual(searchFor("daft"));
    expect(s.model.awaiting._tag).toBe("Nothing");
    expect(pendingNames(s)).toContain("app/WaitForTypingPause");
  });

  test("a tile pressed while a new term waits holds Search, which still shows what the term before found", () => {
    const s = searchShown("daft").send(AppMessage.ChangedSearchText({ text: "punk" }));
    leaveTheDocument(s);
    s.send(AppMessage.ClickedLink({ route: album }));
    expect(s.model.route).toEqual(searchFor("punk"));
    expect(s.model.awaiting).toEqual({ _tag: "Intention", route: album, viaKeyboard: false });
    expect(pendingNames(s)).not.toContain(PUSH);
  });

  test("left, keeps what its field held, for the navigation's Search to lead back to", () => {
    const s = searchShown("daft").send(AppMessage.ChangedSearchText({ text: "punk" }));
    leaveTheDocument(s);
    s.send(AppMessage.ClickedLink({ route: home }));
    expect(s.model.maybeSearchText).toBe("punk");
  });
});

describe("the transition a change of the screen is drawn with", () => {
  const at = (route: AppRoute, trail: ReadonlyArray<AppRoute> = []): AppModel => ({
    ...homeShown().model,
    route,
    trail,
  });

  test("from one section to another, a change of place", () => {
    expect(transitionOf(at(home), at(AppRoute.New(), [home]))).toEqual([SWITCH_SECTION]);
  });

  test("a page opened from a list, a step deeper with its picture", () => {
    expect(transitionOf(at(home), at(album, [home]))).toEqual([
      OPEN_DETAIL,
      pictureFlightName("Album", albumId),
    ]);
  });

  test("back to the list, a step back with its picture", () => {
    expect(transitionOf(at(album, [home]), at(home))).toEqual([
      CLOSE_DETAIL,
      pictureFlightName("Album", albumId),
    ]);
  });

  test("none for the keys, for a window made wider, or within one page", () => {
    expect(
      transitionOf(at(home), { ...at(AppRoute.New(), [home]), inputMethod: "Keyboard" }),
    ).toBeUndefined();
    expect(
      transitionOf(at(home), { ...at(AppRoute.New(), [home]), screen: "Desktop" }),
    ).toBeUndefined();
    expect(transitionOf(at(home), at(home))).toBeUndefined();
  });
});
