import { AlbumId } from "@bafle/domain/Catalog/Album";
import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import { Story } from "@effect/ui/testing";
import { describe, expect, test } from "vite-plus/test";
import {
  AppMessage,
  type AppModel,
  AppNoDeps,
  AskAhead,
  CLOSE_DETAIL,
  OPEN_DETAIL,
  OpenPage,
  PLAYER_CLOSES,
  PLAYER_OPENS,
  QUEUE_COLUMN_CLOSES,
  QUEUE_COLUMN_OPENS,
  RefreshPage,
  SWITCH_SECTION,
  WaitForTypingPause,
  transitionOf,
} from "../src/App.ts";
import { coverTransitionName, pictureFlightName } from "../src/components/Artwork.ts";
import { QUEUE_CONTROL_ID } from "../src/player/Queue.ts";
import { AppRoute } from "../src/routes.ts";
import { firstTrack, fullAlbum, secondTrack } from "./visual/catalog.ts";

// THE SHELL, AS A STORY

// What `OpenPage`'s answers do to the shell (navigation rules 1 to 7): a page
// that can take the screen does, and the URL with it; one chosen from a tile
// that could not be asked stays behind its tile; one the shell holds takes
// the screen at once, and is asked again behind it. And which view
// transition each change of the screen is drawn with (`transitionOf`).

type Steps = Story.Steps<typeof AppNoDeps>;

/** A move of `by` entries through the history, which lands on one of `route`. */
const landed = (s: Steps, by: number, route: AppRoute): AppMessage =>
  AppMessage.Landed({ route, at: s.model.at + by });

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
    expect(pendingNames(s)).toEqual(["PaintSystemBar", "app/AskAhead"]);
    // Each is asked for once the one before it is done with, come or not.
    for (const route of [AppRoute.New(), AppRoute.Genres(), AppRoute.Radio()]) {
      expect(
        s.pending
          .filter(({ command }) => command.name === "app/AskAhead")
          .map(({ command }) => command.args),
      ).toEqual([{ route }]);
      s.resolve(AskAhead, AppMessage.CompletedAskAhead({ route, held: route._tag !== "Genres" }));
    }
    expect(pendingNames(s)).toEqual(["PaintSystemBar"]);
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
    s.resolve(
      WaitForTypingPause,
      AppMessage.SucceededRefreshPage({ route: searchFor("punk"), missing: false }),
    );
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
    s.send(landed(s, -1, album));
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
    s.send(landed(s, -1, searchFor("daft")));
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

describe("the player expanded (playback rules 4, 9 and 10)", () => {
  const REPLACE = "@effect/ui/Router/Replace";
  const BACK = "@effect/ui/Router/Back";

  const newRoute = AppRoute.New();
  const first = AppRoute.Track({ params: { trackId: firstTrack.id } });
  const second = AppRoute.Track({ params: { trackId: secondTrack.id } });

  /** New on screen over Home, with the first track in the player. */
  const playing = (): Steps => {
    const s = homeShown();
    s.resolve(AskAhead, AppMessage.CompletedAskAhead({ route: newRoute, held: true }));
    leaveTheDocument(s.send(AppMessage.ClickedLink({ route: newRoute })));
    s.resolve(RefreshPage, AppMessage.SucceededRefreshPage({ route: newRoute, missing: false }));
    return s.send(AppMessage.ChangedPlayerTrack({ trackId: firstTrack.id }));
  };

  /** The island pressed: the player expanded on the first track, over New. */
  const expanded = (): Steps =>
    leaveTheDocument(playing().send(AppMessage.ClickedLink({ route: first })));

  /** A track's own page reached by its address, and played there: no page of the app is behind it. */
  const expandedAlone = (): Steps => {
    const s = Story.start(AppNoDeps, { route: first });
    s.resolve(
      OpenPage,
      AppMessage.SucceededOpenPage({ route: first, forScreen: true, missing: false }),
    );
    return leaveTheDocument(s).send(AppMessage.ChangedPlayerTrack({ trackId: firstTrack.id }));
  };

  const count = (s: Steps, name: string): number =>
    pendingNames(s).filter((each) => each === name).length;

  test("takes the screen and its entry at once, and asks the catalog for what it adds", () => {
    const s = playing().send(AppMessage.ClickedLink({ route: first }));
    expect(s.model.route).toEqual(first);
    expect(s.model.awaiting._tag).toBe("Nothing");
    expect(s.model.trail).toEqual([home, newRoute]);
    expect(s.pending.find(({ command }) => command.name === "app/OpenPage")?.command.args).toEqual({
      route: first,
      forScreen: true,
    });
  });

  test("on a desktop's screen does not expand: the track's page is waited for", () => {
    const s = playing()
      .send(AppMessage.ChangedScreen({ screen: "Desktop" }))
      .send(AppMessage.ClickedLink({ route: first }));
    expect(s.model.route).toEqual(newRoute);
    expect(s.model.awaiting).toMatchObject({ _tag: "Intention", route: first });
  });

  test("gone on to another track, the screen follows and its entry is rewritten, so Back still closes it", () => {
    const s = expanded();
    const pushes = count(s, PUSH);
    s.send(AppMessage.ChangedPlayerTrack({ trackId: secondTrack.id }));
    expect(s.model.route).toEqual(second);
    expect(s.model.trail).toEqual([home, newRoute]);
    expect(count(s, REPLACE)).toBe(1);
    expect(count(s, PUSH)).toBe(pushes);
    leaveTheDocument(s);
    // The URL's own change, coming back, changes nothing.
    const followed = s.model;
    s.send(AppMessage.ChangedRoute({ route: second }));
    expect(s.model).toBe(followed);
    s.send(landed(s, -1, newRoute));
    expect(s.model.route).toEqual(newRoute);
    expect(s.model.trail).toEqual([home]);
  });

  test("as its island, or beside another track's page, the screen does not follow its track", () => {
    const s = playing().send(AppMessage.ChangedPlayerTrack({ trackId: secondTrack.id }));
    expect(s.model.route).toEqual(newRoute);
    expect(count(s, REPLACE)).toBe(0);
  });

  test("a page waited for is waited for still, but not one that arrives as the track changes", () => {
    const s = expanded();
    s.resolve(
      OpenPage,
      AppMessage.SucceededOpenPage({ route: first, forScreen: true, missing: false }),
    );
    leaveTheDocument(s).send(AppMessage.ClickedLink({ route: album }));
    s.send(AppMessage.ChangedPlayerTrack({ trackId: secondTrack.id }));
    expect(s.model.route).toEqual(second);
    expect(s.model.awaiting).toMatchObject({ _tag: "Intention", route: album });

    const t = expanded();
    t.resolve(
      OpenPage,
      AppMessage.SucceededOpenPage({ route: first, forScreen: true, missing: false }),
    );
    leaveTheDocument(t).send(AppMessage.ClickedLink({ route: second }));
    expect(t.model.awaiting).toMatchObject({ _tag: "Intention", route: second });
    t.send(AppMessage.ChangedPlayerTrack({ trackId: secondTrack.id }));
    expect(t.model.awaiting._tag).toBe("Nothing");
    expect(t.model.trail).toEqual([home, newRoute]);
  });

  test("while the browser's URL is at a page on its way, that URL is not rewritten", () => {
    const s = expanded();
    s.resolve(
      OpenPage,
      AppMessage.SucceededOpenPage({ route: first, forScreen: true, missing: false }),
    );
    leaveTheDocument(s).send(landed(s, -1, album));
    expect(s.model.awaiting).toMatchObject({ _tag: "Arrival", route: album });
    leaveTheDocument(s).send(AppMessage.ChangedPlayerTrack({ trackId: secondTrack.id }));
    expect(s.model.route).toEqual(second);
    expect(s.model.awaiting).toMatchObject({ _tag: "Arrival", route: album });
    expect(count(s, REPLACE)).toBe(0);
  });

  test("is closed by its handle, and by a sheet swiped away, back through the history", () => {
    const byHandle = expanded().send(AppMessage.RequestedClosePlayer({ reason: "CloseControl" }));
    expect(count(byHandle, BACK)).toBe(1);
    // Nothing moves until the browser has: the route is still the player's.
    expect(byHandle.model.route).toEqual(first);

    const swiped = expanded()
      .send(AppMessage.ReachedPlayerSheet({ reach: "Partly" }))
      .send(AppMessage.ReachedPlayerSheet({ reach: "Gone" }));
    expect(count(swiped, BACK)).toBe(0);
    swiped.send(AppMessage.LeftPlayerSheet());
    expect(count(swiped, BACK)).toBe(1);
  });

  test("closed while the browser is already at a page on its way, shows that page and goes back no further", () => {
    /** Back from the player to a page the shell does not hold: the URL is at the album, the screen the player's. */
    const arriving = (): Steps => {
      const s = expanded();
      s.resolve(
        OpenPage,
        AppMessage.SucceededOpenPage({ route: first, forScreen: true, missing: false }),
      );
      return leaveTheDocument(leaveTheDocument(s).send(landed(s, -1, album)));
    };
    const closings: ReadonlyArray<(s: Steps) => Steps> = [
      (s) => s.send(AppMessage.RequestedClosePlayer({ reason: "CloseControl" })),
      (s) => s.send(AppMessage.RequestedClosePlayer({ reason: "Escape" })),
      (s) =>
        s.send(AppMessage.ReachedPlayerSheet({ reach: "Gone" })).send(AppMessage.LeftPlayerSheet()),
    ];
    for (const close of closings) {
      const s = arriving();
      expect(s.model.awaiting).toMatchObject({ _tag: "Arrival", route: album });
      expect(s.model.route).toEqual(first);
      const { trail } = s.model;
      const pushes = count(s, PUSH);
      close(s);
      // The album is where the browser is: it takes the screen, and the history is left alone.
      expect(s.model.route).toEqual(album);
      expect(s.model.awaiting._tag).toBe("Nothing");
      expect(s.model.trail).toEqual(trail);
      expect(count(s, BACK)).toBe(0);
      expect(count(s, PUSH)).toBe(pushes);
      // It is asked for as the page on screen, so that a failure is said on it.
      expect(s.pending.map(({ command }) => [command.name, command.args])).toContainEqual([
        "app/OpenPage",
        { route: album, forScreen: true },
      ]);
    }
  });

  test("with no page behind, a sheet swiped away or closed with Escape leaves Home on screen at once", () => {
    const left = expandedAlone()
      .send(AppMessage.ReachedPlayerSheet({ reach: "Gone" }))
      .send(AppMessage.LeftPlayerSheet());
    expect(left.model.route).toEqual(home);
    expect(left.model.trail).toEqual([first]);
    expect(count(left, PUSH)).toBe(1);
    expect(left.pending.map(({ command }) => command.args)).toContainEqual({
      selector: "#home-page",
      orElse: null,
      preventScroll: false,
    });

    const before = expandedAlone();
    const opened = before.model;
    const escaped = before.send(AppMessage.RequestedClosePlayer({ reason: "Escape" }));
    expect(escaped.model.route).toEqual(home);
    expect(transitionOf(opened, escaped.model)).toBeUndefined();
  });

  test("a sheet's word that comes after the player closed closes nothing else", () => {
    const s = expanded();
    leaveTheDocument(s.send(landed(s, -1, newRoute)));
    const closed = s.model;
    s.send(AppMessage.ReachedPlayerSheet({ reach: "Gone" })).send(AppMessage.LeftPlayerSheet());
    expect(s.model).toBe(closed);
    expect(count(s, BACK)).toBe(0);
  });

  test("the album chosen from its menu is followed, and takes the screen with whatever there is to say", () => {
    const s = expanded();
    s.resolve(
      OpenPage,
      AppMessage.SucceededOpenPage({ route: first, forScreen: true, missing: false }),
    );
    leaveTheDocument(s).send(AppMessage.RequestedPlayerAlbum({ albumId }));
    expect(s.model.route).toEqual(first);
    expect(s.model.awaiting).toEqual({
      _tag: "Intention",
      route: album,
      viaKeyboard: false,
      onPage: true,
    });
  });

  test("holds the page chosen from it while what the catalog adds is still on its way", () => {
    const s = expanded().send(AppMessage.RequestedPlayerAlbum({ albumId }));
    expect(s.model.route).toEqual(first);
    expect(s.model.awaiting).toMatchObject({ _tag: "Intention", route: album });
  });

  test("what is scrolled in it, and how it is found again, leave the navigation as it was", () => {
    const s = expanded();
    for (const message of [
      AppMessage.ScrolledDown(),
      AppMessage.MeasuredReturnedPage({ top: 400 }),
    ]) {
      s.send(message);
      expect(s.model.navigation).toBe("Open");
    }
  });

  test("opens and closes as a transition, with its cover, but once its sheet has left", () => {
    const cover = coverTransitionName(firstTrack.id);
    const before = playing().model;
    const s = expanded();
    const open = s.model;
    expect(transitionOf(before, open)).toEqual([PLAYER_OPENS, cover]);

    expect(transitionOf(open, s.send(landed(s, -1, newRoute)).model)).toEqual([
      PLAYER_CLOSES,
      cover,
    ]);

    const swiping = expanded().send(AppMessage.ReachedPlayerSheet({ reach: "Partly" }));
    const partly = swiping.model;
    leaveTheDocument(swiping.send(AppMessage.ReachedPlayerSheet({ reach: "Gone" })));
    const gone = swiping.model;
    const closed = swiping.send(landed(swiping, -1, newRoute)).model;
    expect(transitionOf(gone, closed)).toBeUndefined();
    // Nor when the sheet's last word and the page change reach one frame together.
    expect(transitionOf(partly, closed)).toBeUndefined();

    // Opened again, the sheet is whole, whatever was said of the last one.
    leaveTheDocument(swiping).send(AppMessage.ClickedLink({ route: first }));
    expect(swiping.model.playerSheet).toEqual({ reach: "Whole", dismissedByKeyboard: false });
  });

  test("closed with Escape, goes with nothing set moving, however long the history takes", () => {
    const s = expanded().send(AppMessage.RequestedClosePlayer({ reason: "Escape" }));
    const asked = s.model;
    expect(count(s, BACK)).toBe(1);
    leaveTheDocument(s).send(landed(s, -1, newRoute));
    expect(transitionOf(asked, s.model)).toBeUndefined();
  });

  test("is no transition as it goes on to another track, nor for a window made wider", () => {
    const s = expanded();
    const before = s.model;
    s.send(AppMessage.ChangedPlayerTrack({ trackId: secondTrack.id }));
    expect(transitionOf(before, s.model)).toBeUndefined();
    expect(transitionOf(before, { ...before, screen: "Desktop" })).toBeUndefined();
  });

  test("a track played from its own page expands on it", () => {
    const s = Story.start(AppNoDeps, { route: first });
    s.resolve(
      OpenPage,
      AppMessage.SucceededOpenPage({ route: first, forScreen: true, missing: false }),
    );
    const before = leaveTheDocument(s).model;
    s.send(AppMessage.ChangedPlayerTrack({ trackId: firstTrack.id }));
    expect(transitionOf(before, s.model)).toEqual([
      PLAYER_OPENS,
      coverTransitionName(firstTrack.id),
    ]);
  });
});

describe("the queue beside the page (playback rule 13)", () => {
  const { ToggledQueueColumn, ClickedCloseQueueColumn } = AppMessage;

  /** Home on a desktop's screen, its first track in the player. */
  const onDesktop = (): Steps =>
    leaveTheDocument(
      homeShown()
        .send(AppMessage.ChangedScreen({ screen: "Desktop" }))
        .send(AppMessage.ChangedPlayerTrack({ trackId: firstTrack.id })),
    );

  test("the island's control opens it and closes it, and nothing of the route or the history moves", () => {
    const s = onDesktop();
    const before = s.model;
    const pending = pendingNames(s);
    s.send(ToggledQueueColumn());
    const opened = s.model;
    expect(opened).toEqual({ ...before, columnOpen: true });
    expect(transitionOf(before, opened)).toEqual([QUEUE_COLUMN_OPENS]);
    s.send(ToggledQueueColumn());
    expect(s.model).toEqual(before);
    expect(transitionOf(opened, s.model)).toEqual([QUEUE_COLUMN_CLOSES]);
    expect(pendingNames(s)).toEqual(pending);
  });

  test("its own control closes it and hands the focus back to the island's", () => {
    const s = onDesktop().send(ToggledQueueColumn());
    const opened = s.model;
    s.send(ClickedCloseQueueColumn());
    expect(s.model.columnOpen).toBe(false);
    expect(transitionOf(opened, s.model)).toEqual([QUEUE_COLUMN_CLOSES]);
    expect(s.pending.at(-1)?.command.args).toEqual({
      selector: `#${QUEUE_CONTROL_ID}`,
      orElse: null,
      preventScroll: true,
    });
  });

  test("it stays open on another page, and is no transition for the keys, nor for the window's width", () => {
    const s = onDesktop();
    const before = s.model;
    s.send(ToggledQueueColumn());
    const opened = s.model;
    expect(transitionOf(before, { ...opened, inputMethod: "Keyboard" })).toBeUndefined();
    expect(transitionOf(opened, { ...opened, screen: "Compact" })).toBeUndefined();
    leaveTheDocument(s.send(AppMessage.ClickedLink({ route: AppRoute.Search() })));
    expect(s.model.route).toEqual(AppRoute.Search());
    expect(s.model.columnOpen).toBe(true);
    expect(transitionOf(opened, s.model)).toEqual([SWITCH_SECTION]);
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
