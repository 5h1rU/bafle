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
