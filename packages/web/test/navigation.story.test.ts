import { AlbumId } from "@bafle/domain/Catalog/Album";
import { describe, expect, test } from "vite-plus/test";
import { AppMessage, transitionOf } from "../src/App.ts";
import { pictureFlightName } from "../src/components/Artwork.ts";
import { AppRoute, addressOf } from "../src/routes.ts";
import type { PageRefusal } from "../src/pages/rows.ts";
import { NAVIGATION_ID } from "../src/view/documentIds.ts";
import { TILE_ATTRIBUTES, TRACK_ROW_ATTRIBUTE } from "../src/view/layout.ts";
import {
  album,
  artist,
  explicitTrack,
  genre,
  playlist,
  silentTrack,
  station,
  track,
} from "./catalogFixtures.ts";
import { BACK, GO_BACK_TO, PATCH_SEARCH, Shell, refusals, shownAt } from "./shell.ts";

// THE NAVIGATION, AS STORIES

// What the shell does with each thing the listener does and each thing the
// catalog says: navigation rules 1 to 7, 9 and 11, and what 8 and 11 of "How
// it looks and installs" ask of its Model. They are told of every kind of page
// at once where the rule is one for all.

const home = AppRoute.Home();
const newMusic = AppRoute.New();
const genres = AppRoute.Genres();
const radio = AppRoute.Radio();
const blankSearch = AppRoute.Search();
const searchFor = (q: string) => AppRoute.Search({ search: { q } });
const nowhere = AppRoute.NotFound({ params: { "*": "nowhere" } });
const settings = AppRoute.Settings();

const trackPage = (trackId = track.id) => AppRoute.Track({ params: { trackId } });
const albumPage = (albumId = album.id) => AppRoute.Album({ params: { albumId } });

/** A kind of page of one thing that a tile leads to: where its tile is, and how the tile is found there. */
type Kind = Readonly<{
  kind: keyof typeof TILE_ATTRIBUTES;
  route: AppRoute;
  other: AppRoute;
  /** The page its tile is on, and that page's id. */
  from: AppRoute;
  fromId: string;
  pageId: string;
  id: string;
}>;

const KINDS: ReadonlyArray<Kind> = [
  {
    kind: "Album",
    route: albumPage(),
    other: albumPage(AlbumId.make("al-9")),
    from: home,
    fromId: "home-page",
    pageId: "album-page",
    id: album.id,
  },
  {
    kind: "Artist",
    route: AppRoute.Artist({ params: { artistId: artist.id } }),
    other: albumPage(),
    from: home,
    fromId: "home-page",
    pageId: "artist-page",
    id: artist.id,
  },
  {
    kind: "Playlist",
    route: AppRoute.Playlist({ params: { playlistId: playlist.id } }),
    other: albumPage(),
    from: home,
    fromId: "home-page",
    pageId: "playlist-page",
    id: playlist.id,
  },
  {
    kind: "Genre",
    route: AppRoute.Genre({ params: { genreId: genre.id } }),
    other: radio,
    from: genres,
    fromId: "genres-page",
    pageId: "genre-page",
    id: genre.id,
  },
  {
    kind: "Station",
    route: AppRoute.Station({ params: { stationId: station.id } }),
    other: genres,
    from: radio,
    fromId: "radio-page",
    pageId: "station-page",
    id: station.id,
  },
];

const refusedAt = (shell: Shell, route: AppRoute): PageRefusal | undefined =>
  shell.model.refused[addressOf(route)];

const tileOf = ({ kind, id }: Kind, pageId: string): string =>
  `#${pageId} [data-${TILE_ATTRIBUTES[kind]}="${id}"]`;

const rowOf = (pageId: string, trackId: string): string =>
  `#${pageId} [data-${TRACK_ROW_ATTRIBUTE}="${trackId}"]`;

/** New on screen over Home, both held. */
const onNew = (): Shell => shownAt(home).open(newMusic).refresh(newMusic);

/** Something was chosen from the menu of a row on `from`. */
const choseFromRow = (
  action: "OpenSong" | "OpenAlbum",
  { from = "New", of = track }: { from?: string; of?: typeof track } = {},
) => AppMessage.ChoseRowAction({ from, track: of, action });

describe("the first paint (navigation rule 5)", () => {
  test.each([home, newMusic, searchFor("daft"), trackPage(), ...KINDS.map(({ route }) => route)])(
    "$_tag reached by its address is on screen at once, and asked for",
    (route) => {
      const shell = new Shell(route);
      expect(shell.model.route).toEqual(route);
      expect(shell.model.awaiting._tag).toBe("Nothing");
      expect(shell.model.launch).toBe("Launching");
      expect(shell.asked).toEqual([["OpenPage", addressOf(route)]]);
    },
  );

  test.each([blankSearch, searchFor("  "), nowhere])(
    "a page that needs nothing of the catalog is complete, and launches the app: $_tag",
    (route) => {
      const shell = new Shell(route);
      expect(shell.model.launch).toBe("Launched");
      expect(shell.names).toContain("PaintSystemBar");
      expect(shell.asked.map(([request]) => request)).not.toContain("OpenPage");
    },
  );

  test("placeholders are not worth holding: a link's page takes their place, and the URL with it", () => {
    const shell = new Shell(home).link(newMusic);
    expect(shell.model.route).toEqual(newMusic);
    expect(shell.model.trail).toEqual([home]);
    expect(shell.pushed).toEqual(["/new"]);
    expect(shell.asked).toEqual([["OpenPage", "/new"]]);
  });

  test("nor are they when the browser goes elsewhere: Back from a first paint shows the other page's", () => {
    const shell = new Shell(home).link(newMusic).url(newMusic).url(home);
    expect(shell.model.route).toEqual(home);
    expect(shell.model.awaiting._tag).toBe("Nothing");
    expect(shell.pushed).toEqual([]);
  });

  test("the page that launches the app is the one on screen, whichever was asked for first", () => {
    const shell = new Shell(home).link(newMusic).answer(home);
    expect(shell.model.launch).toBe("Launching");
    expect(shell.answer(newMusic).model.launch).toBe("Launched");
  });

  test("launched is for good: a first search waits in the app, under no mark", () => {
    const shell = shownAt(home)
      .open(blankSearch)
      .tell(AppMessage.ChangedSearchText({ text: "daft" }));
    expect(shell.model.route).toEqual(searchFor("daft"));
    expect(shell.model.launch).toBe("Launched");
  });
});

describe("the sections asked ahead (navigation rule 4)", () => {
  test("a direct link to another page asks for every section, Home first", () => {
    const shell = shownAt(albumPage());
    expect(shell.asked).toEqual([["AskAhead", "/"]]);
    expect(shell.ahead(home).asked).toEqual([["AskAhead", "/new"]]);
    expect(shell.ahead(newMusic).asked).toEqual([["AskAhead", "/genres"]]);
    expect(shell.ahead(genres).asked).toEqual([["AskAhead", "/radio"]]);
    // When the last one is held, nothing more is asked.
    expect(shell.ahead(radio).asked).toEqual([]);
  });

  test("the listener goes before it: a section they chose, held or refused, is not asked when its turn comes", () => {
    const loaded = shownAt(home).link(genres).answer(genres).url(genres);
    expect(loaded.ahead(newMusic).asked).toEqual([["AskAhead", "/radio"]]);
    const failed = shownAt(home).link(genres).refuse(genres).url(genres).link(home).url(home);
    expect(failed.ahead(newMusic).asked).toEqual([["AskAhead", "/radio"]]);
    const awaited = shownAt(home).link(genres);
    expect(awaited.ahead(newMusic).asked).toEqual([["AskAhead", "/radio"]]);
  });

  test("what comes ahead is held, and nothing on screen moves for it; chosen, it takes the screen at once", () => {
    const shell = shownAt(home);
    const { awaiting, route, staleNotice, trail } = shell.model;
    shell.ahead(newMusic);
    expect(shell.model).toMatchObject({ awaiting, route, staleNotice, trail });
    expect(shell.asked).toEqual([["AskAhead", "/genres"]]);
    expect(shell.given).toHaveLength(1);

    shell.link(newMusic);
    expect(shell.model.route).toEqual(newMusic);
    expect(shell.asked).toEqual([["RefreshPage", "/new"]]);
  });

  test("one that could not be asked ahead says so nowhere, and is asked for when it is chosen", () => {
    const shell = shownAt(home).ahead(newMusic);
    const { held, refused, stale, staleNotice } = shell.model;
    shell.ahead(genres, false);
    expect(shell.model).toMatchObject({ held, refused, stale, staleNotice });
    expect(shell.asked).toEqual([["AskAhead", "/radio"]]);

    shell.link(genres);
    expect(shell.model.route).toEqual(home);
    expect(shell.asked).toEqual([["OpenPage", "/genres"]]);
    // A failure ahead of a section they are waiting for is not theirs.
    shell.ahead(genres, false);
    expect(shell.model.awaiting).toMatchObject({ _tag: "Intention", route: genres });
  });

  test("a section chosen while it is on its way takes the screen with the answer that was ahead", () => {
    const shell = shownAt(home).link(newMusic).ahead(newMusic);
    expect(shell.model.route).toEqual(newMusic);
    expect(shell.pushed).toEqual(["/new"]);
    // The answer to their own request follows, and moves nothing.
    shell
      .url(newMusic)
      .tell(AppMessage.SucceededOpenPage({ route: newMusic, forScreen: false, missing: false }));
    expect(shell.pushed).toEqual([]);
    expect(shell.model.trail).toEqual([home]);
  });
});

describe("a page the app holds takes the screen at once (navigation rules 3 and 4)", () => {
  test("choosing the page on screen refreshes it in place, goes to its top and leaves the history alone", () => {
    const shell = onNew().link(newMusic);
    expect(shell.model.trail).toEqual([home]);
    expect(shell.pushed).toEqual([]);
    expect(shell.asked).toEqual([["RefreshPage", "/new"]]);
    expect(shell.names).toContain("ScrollPageToTop");
  });

  test("choosing another page shows it as it was left: nothing scrolls it", () => {
    expect(onNew().link(home).names).not.toContain("ScrollPageToTop");
  });

  test.each([
    ...KINDS.filter(({ kind }) => kind !== "Station").map(({ route }) => route),
    trackPage(),
  ])("$_tag opened before takes the screen at once, and is asked for again behind it", (route) => {
    const shell = onNew().open(route).refresh(route).url(newMusic).link(route);
    expect(shell.model.route).toEqual(route);
    expect(shell.pushed).toEqual([addressOf(route)]);
    expect(shell.asked).toEqual([["RefreshPage", addressOf(route)]]);
  });

  test("a station is dealt once: opened again or gone back to, it is not asked for again", () => {
    const route = AppRoute.Station({ params: { stationId: station.id } });
    const shell = shownAt(radio).open(route).url(radio).link(route);
    expect(shell.model.route).toEqual(route);
    expect(shell.asked).toEqual([]);

    const back = shell.url(route).open(trackPage()).url(route);
    expect(back.model.route).toEqual(route);
    expect(back.asked).toEqual([]);
  });

  test("each track is held under its own id", () => {
    const shell = onNew().open(trackPage()).url(newMusic).link(trackPage(explicitTrack.id));
    expect(shell.model.route).toEqual(newMusic);
    expect(shell.model.awaiting).toMatchObject({ route: trackPage(explicitTrack.id) });
  });

  test("a search comes back at once for the term it answered, and another term is waited for", () => {
    const left = () => shownAt(searchFor("daft")).link(home).answer(home).url(home);
    expect(left().link(searchFor("daft")).model.route).toEqual(searchFor("daft"));

    const another = left().link(searchFor("punk"));
    expect(another.model.route).toEqual(home);
    expect(another.model.awaiting).toMatchObject({ route: searchFor("punk") });
    expect(another.asked).toEqual([["OpenPage", "/search?q=punk"]]);
  });

  test("a page that needs nothing of the catalog takes the screen, and the URL, at once", () => {
    const shell = onNew().link(blankSearch);
    expect(shell.model.route).toEqual(blankSearch);
    expect(shell.pushed).toEqual(["/search"]);
    expect(shell.focused).toEqual(["#search-field"]);
  });

  test("a refresh that fails behind it is said until the page is asked again", () => {
    const shell = onNew().link(newMusic).refuseRefresh(newMusic);
    expect(shell.model.stale).toEqual({ address: "/new", reason: "CatalogUnavailable" });
    shell.tell(AppMessage.ClickedTryAgain());
    expect(shell.model.stale).toBeNull();
    expect(shell.asked).toEqual([["RefreshPage", "/new"]]);
    expect(shell.focused).toEqual(["#new-page"]);
  });

  test("a refresh that finds the thing gone says so, and it is not asked for again", () => {
    const route = albumPage();
    const shell = onNew().open(route).refresh(route, true);
    expect(refusedAt(shell, route)).toBe("Missing");
    expect(shell.tell(AppMessage.ClickedTryAgain()).asked).toEqual([]);
  });

  test("the refresh of a page since left is no news when it fails", () => {
    const shell = onNew().link(home).url(home).refresh(home);
    const before = shell.model;
    expect(shell.refuseRefresh(newMusic).model).toBe(before);
  });
});

describe("a song from a row's menu (navigation rules 1, 6 and 7)", () => {
  const chosen = (of = track) => onNew().tell(choseFromRow("OpenSong", { of }));

  test("holds the list and the URL, with its menu open, until it arrives", () => {
    const shell = onNew()
      .tell(AppMessage.RequestedOpenRowMenu({ menuId: "new-menu" }))
      .tell(choseFromRow("OpenSong"));
    expect(shell.model.route).toEqual(newMusic);
    expect(shell.model.openRowMenu).toBe("new-menu");
    expect(shell.pushed).toEqual([]);

    shell.answer(trackPage());
    expect(shell.model.route).toEqual(trackPage());
    expect(shell.model.openRowMenu).toBeNull();
    expect(shell.model.trail).toEqual([home, newMusic]);
    expect(shell.pushed).toEqual([addressOf(trackPage())]);
    expect(shell.focused).toEqual(["#track-page"]);
  });

  test("Back to the page before takes the menu with the page it was on", () => {
    const shell = onNew()
      .tell(AppMessage.RequestedOpenRowMenu({ menuId: "new-menu" }))
      .url(home);
    expect(shell.model.openRowMenu).toBeNull();
  });

  test.each(["CatalogUnavailable", "Unreachable"] as const)(
    "that could not be asked stays on its row, and the history is untouched: %s",
    (why) => {
      const shell = chosen().refuse(trackPage(), why);
      expect(shell.model.route).toEqual(newMusic);
      expect(shell.model.trail).toEqual([home]);
      expect(shell.model.maybeFailedTile).toBeNull();
      expect(refusedAt(shell, trackPage())).toBe(why);
      expect(shell.given).toEqual([]);
    },
  );

  test("the failure stays on its row while another is opened; pressed again, it asks again and says it no longer", () => {
    const shell = chosen()
      .refuse(trackPage())
      .tell(choseFromRow("OpenSong", { of: explicitTrack }));
    expect(refusedAt(shell, trackPage())).toBe("CatalogUnavailable");

    shell.tell(choseFromRow("OpenSong"));
    expect(refusedAt(shell, trackPage())).toBeUndefined();
    expect(shell.asked).toEqual([["OpenPage", addressOf(trackPage())]]);

    expect(refusedAt(shell.refuse(trackPage(), "Unreachable"), trackPage())).toBe("Unreachable");
  });

  test("a retry abandoned for another row leaves the first a plain row: it was tried again", () => {
    const shell = chosen()
      .refuse(trackPage())
      .tell(choseFromRow("OpenSong"))
      .tell(choseFromRow("OpenSong", { of: explicitTrack }));
    expect(refusedAt(shell, trackPage())).toBeUndefined();
  });

  test("the catalog does not have stays on its row for good, which has the focus back, and is never asked again", () => {
    const shell = chosen().answer(trackPage(), true);
    expect(shell.model.route).toEqual(newMusic);
    expect(refusedAt(shell, trackPage())).toBe("Missing");
    expect(shell.focused).toEqual([rowOf("new-page", track.id)]);

    const before = shell.model;
    shell.tell(choseFromRow("OpenSong"));
    expect(shell.model).toBe(before);
    expect(shell.given).toEqual([]);
    // Other rows open as before.
    shell.tell(choseFromRow("OpenSong", { of: explicitTrack }));
    expect(shell.model.awaiting).toMatchObject({ route: trackPage(explicitTrack.id) });
  });
});

describe("an album from a row's menu (navigation rules 1, 6 and 7)", () => {
  const route = albumPage(track.album.id);
  const chosen = (from = "New") => onNew().tell(choseFromRow("OpenAlbum", { from }));

  test("holds the list, and notes the row that asked", () => {
    const shell = chosen();
    expect(shell.model.route).toEqual(newMusic);
    expect(shell.model.albumRows).toEqual({ [album.id]: { from: "New", trackId: track.id } });
    expect(shell.pushed).toEqual([]);

    shell.answer(route);
    expect(shell.model.route).toEqual(route);
    expect(shell.model.trail).toEqual([home, newMusic]);
    expect(shell.pushed).toEqual([addressOf(route)]);
    expect(shell.focused).toEqual(["#album-page"]);
  });

  test("that could not be asked leaves the list, the URL and the history as they were; pressed again, it asks again", () => {
    const shell = chosen().refuse(route);
    expect(shell.model.route).toEqual(newMusic);
    expect(shell.model.maybeFailedTile).toBeNull();
    expect(shell.given).toEqual([]);

    shell.tell(choseFromRow("OpenAlbum"));
    expect(refusedAt(shell, route)).toBeUndefined();
    expect(shell.asked).toEqual([["OpenPage", addressOf(route)]]);
  });

  test("the catalog does not have stays where its row is, for good, with the focus back on it", () => {
    const shell = chosen().answer(route, true);
    expect(shell.model.route).toEqual(newMusic);
    expect(refusedAt(shell, route)).toBe("Missing");
    expect(shell.focused).toEqual([rowOf("new-page", track.id)]);
    const before = shell.model;
    shell.tell(choseFromRow("OpenAlbum"));
    expect(shell.model).toBe(before);
    expect(shell.given).toEqual([]);
  });

  test("another row's album is another question, and a row on the same album takes it over", () => {
    const another = chosen().tell(choseFromRow("OpenAlbum", { of: explicitTrack }));
    expect(another.model.awaiting).toMatchObject({ route: albumPage(explicitTrack.album.id) });

    const sameAlbum = { ...explicitTrack, album: track.album };
    const taken = chosen().tell(choseFromRow("OpenAlbum", { of: sameAlbum }));
    expect(taken.model.albumRows[album.id]).toEqual({ from: "New", trackId: explicitTrack.id });
  });

  test("a tile chosen after a row failed to open the album takes the question from the row", () => {
    const shell = chosen().refuse(route).link(route);
    expect(shell.model.albumRows).toEqual({});
    shell.refuse(route);
    expect(shell.model.maybeFailedTile).toBe(addressOf(route));
  });

  test("gone back from, gives the focus to the row it was asked from", () => {
    const shell = chosen().answer(route).url(route).url(newMusic);
    expect(shell.model.route).toEqual(newMusic);
    expect(shell.focused).toEqual([rowOf("new-page", track.id)]);
  });
});

describe.each(KINDS)(
  "a page chosen from its tile (navigation rules 1, 3, 6, 7 and 9): $kind",
  (each) => {
    const { from, fromId, other, pageId, route } = each;
    const chosen = () => shownAt(from).link(route);

    test("the page it was chosen on is held, and the URL stays, until it arrives", () => {
      const shell = chosen();
      expect(shell.model.route).toEqual(from);
      expect(shell.model.awaiting).toMatchObject({ _tag: "Intention", route });
      expect(shell.model.albumRows).toEqual({});
      expect(shell.pushed).toEqual([]);
      expect(shell.asked).toEqual([["OpenPage", addressOf(route)]]);

      shell.answer(route);
      expect(shell.model.route).toEqual(route);
      expect(shell.model.trail).toEqual([from]);
      expect(shell.pushed).toEqual([addressOf(route)]);
      expect(shell.focused).toEqual([`#${pageId}`]);
    });

    test("one that could not be asked stays behind its tile, which is the way to try again", () => {
      const shell = chosen().refuse(route, "Unreachable");
      expect(shell.model.route).toEqual(from);
      expect(shell.model.maybeFailedTile).toBe(addressOf(route));
      expect(shell.pushed).toEqual([]);
      // The focus stays on the tile.
      expect(shell.focused).toEqual([]);

      shell.link(route);
      expect(shell.model.maybeFailedTile).toBeNull();
      expect(shell.asked).toEqual([["OpenPage", addressOf(route)]]);
      expect(shell.answer(route).model.route).toEqual(route);
    });

    test.each<readonly [string, (shell: Shell) => Shell]>([
      ["another link", (shell) => shell.link(other)],
      ["a press of the page on screen", (shell) => shell.link(from)],
      ["a move through the history", (shell) => shell.url(nowhere)],
      ["Try again", (shell) => shell.tell(AppMessage.ClickedTryAgain())],
    ])("the failure is forgotten with whatever the listener does next: %s", (_what, next) => {
      expect(next(chosen().refuse(route)).model.maybeFailedTile).toBeNull();
    });

    test("one the catalog does not have takes the screen to say so, and is not asked for again", () => {
      const shell = chosen().answer(route, true);
      expect(shell.model.route).toEqual(route);
      expect(shell.model.maybeFailedTile).toBeNull();
      expect(shell.pushed).toEqual([addressOf(route)]);

      shell.url(route).tell(AppMessage.ClickedTryAgain());
      expect(shell.asked).toEqual([]);
      const again = shell.url(from).link(route);
      expect(again.model.route).toEqual(route);
      expect(again.asked).toEqual([]);
    });

    test("the latest intention wins: another choice abandons it, and its answer leaves no trace", () => {
      const missing = chosen().link(other);
      const before = missing.model;
      expect(before.awaiting).toMatchObject({ _tag: "Intention", route: other });
      missing.tell(
        AppMessage.FailedOpenPage({ route, forScreen: false, error: refusals.Unreachable }),
      );
      expect(missing.model).toBe(before);
      missing.tell(AppMessage.SucceededOpenPage({ route, forScreen: false, missing: true }));
      expect(missing.model).toBe(before);
      missing.tell(AppMessage.SucceededOpenPage({ route, forScreen: false, missing: false }));
      expect(missing.model).toMatchObject({ awaiting: before.awaiting, route: from, refused: {} });
      expect(missing.given).toEqual([]);
    });

    test("reached by its address, its failure is its page's to say, and Try again asks for it there", () => {
      const shell = new Shell(route).refuse(route);
      expect(shell.model.route).toEqual(route);
      expect(refusedAt(shell, route)).toBe("CatalogUnavailable");
      expect(shell.model.maybeFailedTile).toBeNull();

      shell.tell(AppMessage.ClickedTryAgain());
      expect(refusedAt(shell, route)).toBeUndefined();
      expect(shell.asked).toEqual([["OpenPage", addressOf(route)]]);
      expect(shell.focused).toEqual([`#${pageId}`]);

      const gone = new Shell(route).answer(route, true);
      expect(gone.tell(AppMessage.ClickedTryAgain()).asked).toEqual([]);
    });

    test("back from it, the focus goes to its tile", () => {
      const shell = chosen().answer(route).url(route).url(from);
      expect(shell.model.route).toEqual(from);
      expect(shell.model.trail).toEqual([]);
      expect(shell.focused).toEqual([tileOf(each, fromId)]);
    });

    test("back from a song opened from one of its rows, the focus is on that row", () => {
      const shell = chosen().answer(route).url(route);
      shell
        .tell(choseFromRow("OpenSong", { from: each.kind }))
        .answer(trackPage())
        .url(trackPage());
      expect(shell.model.trail).toEqual([from, route]);
      shell.url(route);
      expect(shell.model.route).toEqual(route);
      expect(shell.focused).toEqual([rowOf(pageId, track.id)]);
    });
  },
);

describe("back from what a list led to (navigation rule 9)", () => {
  const artistPage = AppRoute.Artist({ params: { artistId: artist.id } });
  const playlistPage = AppRoute.Playlist({ params: { playlistId: playlist.id } });
  const genrePage = AppRoute.Genre({ params: { genreId: genre.id } });

  test.each([
    ["an artist's shelf", artistPage, "artist-page", albumPage(), "album-tile", album.id],
    ["a genre's shelf of albums", genrePage, "genre-page", albumPage(), "album-tile", album.id],
    ["a genre's shelf of artists", genrePage, "genre-page", artistPage, "artist-tile", artist.id],
    [
      "a genre's shelf of playlists",
      genrePage,
      "genre-page",
      playlistPage,
      "playlist-tile",
      playlist.id,
    ],
    ["what a search found", searchFor("daft"), "search-page", artistPage, "artist-tile", artist.id],
    [
      "the playlists a search found",
      searchFor("daft"),
      "search-page",
      playlistPage,
      "playlist-tile",
      playlist.id,
    ],
  ])("from %s: the tile takes the focus", (_what, list, pageId, route, attribute, id) => {
    const shell = shownAt(list).open(route).url(list);
    expect(shell.model.route).toEqual(list);
    expect(shell.focused).toEqual([`#${pageId} [data-${attribute}="${id}"]`]);
  });

  test("from Search, a row takes the focus and the field does not", () => {
    const search = searchFor("daft");
    const shell = shownAt(search)
      .tell(choseFromRow("OpenSong", { from: "Search" }))
      .answer(trackPage())
      .url(trackPage())
      .url(search);
    expect(shell.focused).toEqual([rowOf("search-page", track.id)]);
    expect(shell.asked).toEqual([["RefreshPage", "/search?q=daft"]]);
  });

  test("on an earlier search, what it found is held still, and takes the screen at once", () => {
    const daft = searchFor("daft");
    const justice = searchFor("justice");
    const shell = shownAt(daft).open(trackPage()).open(blankSearch);
    shell.tell(AppMessage.ChangedSearchText({ text: "justice" })).refresh(justice);
    shell.url(trackPage()).refresh(trackPage());
    expect(shell.model.maybeFoundTerm).toBe("justice");

    shell.url(daft);
    expect(shell.model.route).toEqual(daft);
    expect(shell.model.maybeFoundTerm).toBe("daft");
    expect(shell.focused).toEqual([rowOf("search-page", track.id)]);
  });

  test("on a list that has to load again, the row still takes the focus when it comes", () => {
    const shell = shownAt(trackPage()).link(newMusic).refuse(newMusic).url(newMusic);
    shell.open(trackPage(explicitTrack.id)).url(newMusic);
    expect(shell.model.route).toEqual(trackPage(explicitTrack.id));
    shell.answer(newMusic);
    expect(shell.model.route).toEqual(newMusic);
    expect(shell.focused).toEqual([rowOf("new-page", explicitTrack.id)]);
    expect(shell.names).toContain("MeasureReturnedPage");
  });
});

describe("a section chosen from the navigation (navigation rules 1, 3 and 6)", () => {
  test.each([newMusic, genres, radio])(
    "$_tag holds the page on screen until it arrives",
    (route) => {
      const shell = shownAt(home).link(route);
      expect(shell.model.route).toEqual(home);
      expect(shell.model.awaiting).toMatchObject({ _tag: "Intention", route });
      expect(shell.pushed).toEqual([]);

      shell.answer(route);
      expect(shell.model.route).toEqual(route);
      expect(shell.model.navigation).toBe("Open");
      expect(shell.pushed).toEqual([addressOf(route)]);
    },
  );

  test.each([newMusic, genres, radio, searchFor("daft")])(
    "$_tag that could not be asked takes the screen to say it, and the URL moves then",
    (route) => {
      const shell = shownAt(home).link(route).refuse(route, "Unreachable");
      expect(shell.model.route).toEqual(route);
      expect(shell.model.trail).toEqual([home]);
      expect(refusedAt(shell, route)).toBe("Unreachable");
      expect(shell.pushed).toEqual([addressOf(route)]);
      expect(shell.model.maybeFailedTile).toBeNull();

      shell.url(route).tell(AppMessage.ClickedTryAgain());
      expect(refusedAt(shell, route)).toBeUndefined();
      expect(shell.asked).toEqual([["OpenPage", addressOf(route)]]);
      expect(shell.pushed).toEqual([]);
    },
  );

  test("the same page chosen again asks again, and another choice replaces it", () => {
    const shell = shownAt(home).link(newMusic).link(newMusic);
    expect(shell.asked).toEqual([["OpenPage", "/new"]]);
    shell.link(genres).answer(newMusic);
    expect(shell.model.route).toEqual(home);
    expect(shell.answer(genres).model.route).toEqual(genres);
  });

  test("choosing the page on screen gives up the one on its way, and stays", () => {
    const shell = shownAt(home).link(newMusic).link(home);
    expect(shell.model.awaiting._tag).toBe("Nothing");
    expect(shell.pushed).toEqual([]);
    expect(shell.answer(newMusic).model.route).toEqual(home);
  });

  test("typing in the Search on screen gives up the page on its way", () => {
    const shell = shownAt(searchFor("daft"))
      .link(newMusic)
      .tell(AppMessage.ChangedSearchText({ text: "daft p" }));
    expect(shell.model.awaiting._tag).toBe("Nothing");
    expect(shell.answer(newMusic).model.route).toEqual(searchFor("daft p"));
  });

  test("a search reached by a link waits as any page does, and asks without a pause", () => {
    const shell = shownAt(home).link(searchFor("daft"));
    expect(shell.model.route).toEqual(home);
    expect(shell.asked).toEqual([["OpenPage", "/search?q=daft"]]);
    expect(shell.answer(searchFor("daft")).focused).toEqual(["#search-field"]);
  });
});

describe("the history only ever gains pages that were shown (navigation rule 2)", () => {
  const thirdId = silentTrack.id;

  test("any number of taps that never get a reply ask nothing of it", () => {
    const shell = onNew();
    const before = shell.model;
    const pushed: Array<string> = [];
    for (const trackId of [track.id, explicitTrack.id, track.id, thirdId, thirdId]) {
      pushed.push(...shell.link(trackPage(trackId)).pushed);
    }
    expect(pushed).toEqual([]);
    expect(shell.model).toMatchObject({ route: before.route, trail: before.trail });
  });

  test("three quick taps followed by one answer add one entry, for the page that is shown", () => {
    const shell = onNew()
      .link(trackPage(track.id))
      .link(trackPage(explicitTrack.id))
      .link(trackPage(thirdId));
    // The answers to the first two arrive late, and the third's last.
    expect(shell.answer(trackPage(explicitTrack.id)).pushed).toEqual([]);
    expect(shell.answer(trackPage(track.id)).pushed).toEqual([]);
    expect(shell.answer(trackPage(thirdId)).pushed).toEqual([addressOf(trackPage(thirdId))]);
    expect(shell.model.trail).toEqual([home, newMusic]);
  });

  test("the URL change the app asked for is no navigation: nothing loads, nothing moves", () => {
    const shell = onNew();
    const before = shell.model;
    shell.url(newMusic);
    expect(shell.model).toBe(before);
    expect(shell.given).toEqual([]);
  });

  test("a tap, then Back before the answer, leaves the list for the page behind it", () => {
    const shell = onNew().link(trackPage()).url(home);
    expect(shell.model.route).toEqual(home);
    expect(shell.pushed).toEqual([]);
    const before = shell.model;
    shell.tell(
      AppMessage.FailedOpenPage({
        route: trackPage(),
        forScreen: false,
        error: refusals.Unreachable,
      }),
    );
    expect(shell.model).toBe(before);
  });

  test("a page first asked for as it was on screen, and now awaited, is not failed by that request", () => {
    const shell = new Shell(albumPage()).link(home).answer(home).url(home).link(albumPage());
    shell.tell(
      AppMessage.FailedOpenPage({
        route: albumPage(),
        forScreen: true,
        error: refusals.Unreachable,
      }),
    );
    expect(shell.model.awaiting).toMatchObject({ route: albumPage() });
    expect(shell.model.maybeFailedTile).toBeNull();
  });
});

describe("the browser moves the URL first, so only the screen can be held (navigation rule 2)", () => {
  test("Back to a page the app holds shows it at once, and refreshes it behind", () => {
    const shell = onNew().url(home);
    expect(shell.model.route).toEqual(home);
    expect(shell.pushed).toEqual([]);
    expect(shell.asked).toEqual([["RefreshPage", "/"]]);
    expect(shell.names).toContain("MeasureReturnedPage");
  });

  test("a page it does not hold holds the screen until it comes, with nothing pushed", () => {
    const shell = shownAt(home).url(newMusic);
    expect(shell.model.route).toEqual(home);
    expect(shell.model.awaiting).toMatchObject({ _tag: "Arrival", route: newMusic });
    expect(shell.asked).toEqual([["OpenPage", "/new"]]);
    shell.answer(newMusic);
    expect(shell.model.route).toEqual(newMusic);
    expect(shell.pushed).toEqual([]);
  });

  test("the player closed while the page under it is asked again shows that page, and goes back no further", () => {
    // New could not be asked, and took the screen to say so. The island is
    // pressed, and the player expands over it.
    const shell = shownAt(home).link(newMusic).refuse(newMusic, "Unreachable").url(newMusic);
    shell.tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }));
    shell.link(trackPage()).url(trackPage());
    expect(shell.model.trail).toEqual([home, newMusic]);
    // Back: the URL is at New, which is asked again, and the player keeps the screen.
    shell.url(newMusic);
    expect(shell.model.route).toEqual(trackPage());
    expect(shell.model.awaiting).toMatchObject({ _tag: "Arrival", route: newMusic });
    expect(shell.model.trail).toEqual([home]);
    // The handle: New takes the screen. A move back from here would lead to Home.
    shell.tell(AppMessage.RequestedClosePlayer({ reason: "CloseControl" }));
    expect(shell.names).not.toContain(BACK);
    expect(shell.pushed).toEqual([]);
    expect(shell.model.route).toEqual(newMusic);
    expect(shell.model.awaiting._tag).toBe("Nothing");
    expect(shell.model.trail).toEqual([home]);
    expect(shell.asked).toEqual([["OpenPage", "/new"]]);
    // What comes of asking is said on the page.
    shell.refuse(newMusic, "Unreachable");
    expect(refusedAt(shell, newMusic)).toBe("Unreachable");
  });

  test("a track that could not be asked, or that the catalog does not have, says so on its page", () => {
    const failed = shownAt(home).url(trackPage()).refuse(trackPage());
    expect(failed.model.route).toEqual(trackPage());
    expect(refusedAt(failed, trackPage())).toBe("CatalogUnavailable");
    expect(failed.focused).toEqual(["#track-page"]);
    failed.tell(AppMessage.ClickedTryAgain());
    expect(failed.asked).toEqual([["OpenPage", addressOf(trackPage())]]);

    const missing = shownAt(home).url(trackPage()).answer(trackPage(), true);
    expect(missing.model.route).toEqual(trackPage());
    // Gone back to it again: its page at once, with nothing asked.
    const again = missing.url(home).url(trackPage());
    expect(again.model.route).toEqual(trackPage());
    expect(again.asked).toEqual([]);
  });

  test("its first answer fills the page in place: no focus moves, nothing is pushed", () => {
    const shell = new Shell(trackPage()).answer(trackPage());
    expect(shell.focused).toEqual([]);
    expect(shell.pushed).toEqual([]);
  });

  test("another move through the history gives up the page that was on its way", () => {
    const shell = shownAt(home).url(newMusic).url(home);
    expect(shell.model.route).toEqual(home);
    expect(shell.model.awaiting._tag).toBe("Nothing");
    expect(shell.answer(newMusic).model.route).toEqual(home);
  });

  test("a link pressed meanwhile first brings the URL back to the page on screen", () => {
    const shell = shownAt(home).url(newMusic).link(searchFor("daft"));
    expect(shell.model.route).toEqual(home);
    expect(shell.model.trail).toEqual([newMusic]);
    expect(shell.model.awaiting).toMatchObject({ _tag: "Intention", route: searchFor("daft") });
    expect(shell.pushed).toEqual(["/"]);
  });

  test("a link to a page that needs no wait goes straight there: one push, never two at once", () => {
    const shell = shownAt(home).url(newMusic).link(blankSearch);
    expect(shell.model.route).toEqual(blankSearch);
    expect(shell.model.trail).toEqual([newMusic]);
    expect(shell.pushed).toEqual(["/search"]);
  });

  test("Try again on a page held while another loads brings the URL back to it", () => {
    const shell = new Shell(home).refuse(home).url(newMusic);
    expect(shell.model.route).toEqual(home);
    shell.tell(AppMessage.ClickedTryAgain());
    expect(shell.pushed).toEqual(["/"]);
    expect(shell.asked).toEqual([["OpenPage", "/"]]);
    expect(shell.model.trail).toEqual([newMusic]);
  });
});

describe("the pages behind the one on screen", () => {
  test("a page opened by a link has the one it left behind it; one opened by its address has none", () => {
    expect(onNew().open(trackPage()).model.trail).toEqual([home, newMusic]);
    expect(shownAt(trackPage()).model.trail).toEqual([]);
  });

  test("going back takes the nearest off, and a link followed from there goes on", () => {
    const shell = onNew().open(trackPage()).link(home).url(home);
    expect(shell.model.trail).toEqual([home, newMusic, trackPage()]);
    expect(shell.url(trackPage()).model.trail).toEqual([home, newMusic]);
  });

  test("a link on its way does not change them", () => {
    expect(onNew().open(trackPage()).link(searchFor("daft")).model.trail).toEqual([home, newMusic]);
  });

  test("going back puts the page it left ahead, and going forward puts it back behind", () => {
    const shell = onNew().open(trackPage()).url(newMusic).url(home);
    expect(shell.model).toMatchObject({ trail: [], ahead: [newMusic, trackPage()] });
    shell.url(newMusic);
    expect(shell.model).toMatchObject({ trail: [home], ahead: [trackPage()] });
    shell.move(-1, home).move(2, trackPage());
    expect(shell.model).toMatchObject({ trail: [home, newMusic], ahead: [] });
    shell.move(-2, home);
    expect(shell.model).toMatchObject({ trail: [], ahead: [newMusic, trackPage()] });
  });

  test("one page both behind and ahead is told apart by where its entry is", () => {
    const shell = shownAt(home).open(newMusic).open(genres).open(newMusic).url(genres);
    expect(shell.model).toMatchObject({ trail: [home, newMusic], ahead: [newMusic] });
    shell.move(1, newMusic);
    expect(shell.model).toMatchObject({ trail: [home, newMusic, genres], ahead: [] });
    shell.url(genres).move(-1, newMusic);
    expect(shell.model).toMatchObject({ trail: [home], ahead: [genres, newMusic] });
  });

  test("a link followed takes the place of what is ahead; another track in the player leaves it", () => {
    const back = onNew().open(trackPage()).url(newMusic);
    expect(back.model.ahead).toEqual([trackPage()]);
    expect(back.link(home).model).toMatchObject({ trail: [home, newMusic], ahead: [] });

    const player = onNew()
      .tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }))
      .open(trackPage())
      .open(albumPage())
      .url(trackPage())
      .tell(AppMessage.ChangedPlayerTrack({ trackId: explicitTrack.id }));
    expect(player.model).toMatchObject({ trail: [home, newMusic], ahead: [albumPage()] });
  });

  test("an entry one past those known is learnt of as it is come to", () => {
    const shell = shownAt(newMusic).move(-1, genres).answer(genres);
    expect(shell.model).toMatchObject({ route: genres, trail: [], ahead: [newMusic] });
    expect(shell.move(1, newMusic).model).toMatchObject({ trail: [genres], ahead: [] });
    shell.move(1, radio).answer(radio);
    expect(shell.model).toMatchObject({ trail: [genres, newMusic], ahead: [] });
  });

  describe("loaded again in the middle of a history that says what is round its entry", () => {
    const loaded = (): Shell =>
      new Shell(newMusic, { at: 2, trail: [home, albumPage()], ahead: [genres] }).answer(newMusic);

    test("the app starts knowing the pages behind and ahead", () => {
      expect(loaded().model).toMatchObject({ at: 2, trail: [home, albumPage()], ahead: [genres] });
    });

    test("a move back or forward is to a page it knows, and what is round that one is known too", () => {
      const back = loaded().move(-1, albumPage());
      expect(back.model.awaiting).toMatchObject({ _tag: "Arrival", entrance: "Returning" });
      expect(back.model).toMatchObject({ trail: [home], ahead: [newMusic, genres] });

      const on = loaded().move(1, genres);
      expect(on.model.awaiting).toMatchObject({ _tag: "Arrival", entrance: "Advancing" });
      expect(on.model).toMatchObject({ trail: [home, albumPage(), newMusic], ahead: [] });

      // Over two entries at once, which was a gap before.
      expect(loaded().move(-2, home).model).toMatchObject({
        trail: [],
        ahead: [albumPage(), newMusic, genres],
      });
    });

    test("a link takes the place of what was ahead, and the page left is behind with the rest", () => {
      const shell = loaded().open(radio);
      expect(shell.model).toMatchObject({
        at: 3,
        trail: [home, albumPage(), newMusic],
        ahead: [],
      });
    });

    test("the player's sheet gone, the page behind takes the screen as the move back lands, held or not", () => {
      const stationPage = AppRoute.Station({ params: { stationId: station.id } });
      for (const message of [
        AppMessage.RequestedClosePlayer({ reason: "Escape" }),
        AppMessage.LeftPlayerSheet(),
      ]) {
        const shell = new Shell(trackPage(), { at: 2, trail: [radio, stationPage], ahead: [] })
          .answer(trackPage())
          .tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }));
        shell.tell(message);
        expect(shell.names).toContain(BACK);
        // The station was never asked for: the app knows of it from the history alone.
        shell.move(-1, stationPage);
        expect(shell.model.route).toEqual(stationPage);
        expect(shell.model.awaiting._tag).toBe("Nothing");
        expect(shell.asked).toEqual([["OpenPage", addressOf(stationPage)]]);
        expect(shell.model).toMatchObject({ trail: [radio], ahead: [trackPage()] });
      }
    });

    test("the page the player opens over is asked for ahead, and is there with no wait once it is held", () => {
      const stationPage = AppRoute.Station({ params: { stationId: station.id } });
      const shell = new Shell(trackPage(), { at: 2, trail: [radio, stationPage], ahead: [] })
        .answer(trackPage())
        .tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }));
      expect(shell.asked).toContainEqual(["AskAhead", addressOf(stationPage)]);

      shell.ahead(stationPage).tell(AppMessage.LeftPlayerSheet());
      expect(shell.names).toContain(BACK);
      shell.move(-1, stationPage);
      expect(shell.model.route).toEqual(stationPage);
      expect(shell.asked.map(([request]) => request)).not.toContain("OpenPage");
    });

    test("it is not asked for ahead where the app holds it, was refused it, or it is the player's own", () => {
      // Held: the page the listener came from.
      const held = onNew()
        .tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }))
        .link(trackPage());
      expect(held.model.route).toEqual(trackPage());
      expect(held.names).not.toContain("app/AskAhead");

      // Nothing behind but the player's own page.
      const alone = new Shell(trackPage(), { at: 1, trail: [trackPage()], ahead: [] })
        .answer(trackPage())
        .tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }));
      expect(alone.names).not.toContain("app/AskAhead");

      // Asked ahead once, as the player opens, and not again while it stays open.
      const stationPage = AppRoute.Station({ params: { stationId: station.id } });
      const open = new Shell(trackPage(), { at: 2, trail: [radio, stationPage], ahead: [] })
        .answer(trackPage())
        .tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }));
      // NOTE: its answer lets the next section be asked for, as any does.
      open.ahead(stationPage, false);
      expect(open.asked).not.toContainEqual(["AskAhead", addressOf(stationPage)]);
      open.tell(AppMessage.ReachedPlayerSheet({ reach: "Partly" }));
      expect(open.asked).toEqual([]);
    });

    test("closed by its handle, the player keeps the screen until the page behind is answered", () => {
      const shell = new Shell(trackPage(), { at: 1, trail: [newMusic], ahead: [] })
        .answer(trackPage())
        .tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }));
      shell.tell(AppMessage.RequestedClosePlayer({ reason: "CloseControl" })).move(-1, newMusic);
      expect(shell.model.route).toEqual(trackPage());
      expect(shell.model.awaiting).toMatchObject({ _tag: "Arrival", route: newMusic });
      expect(shell.answer(newMusic).model.route).toEqual(newMusic);
    });

    test("the expanded player closes onto the page behind it, and not onto Home", () => {
      for (const message of [
        AppMessage.RequestedClosePlayer({ reason: "CloseControl" }),
        AppMessage.RequestedClosePlayer({ reason: "Escape" }),
        AppMessage.LeftPlayerSheet(),
      ]) {
        const shell = new Shell(trackPage(), { at: 1, trail: [newMusic], ahead: [] })
          .answer(trackPage())
          .tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }));
        shell.tell(message);
        expect(shell.names).toContain(BACK);
        expect(shell.pushed).toEqual([]);
      }
    });
  });

  test("past what is known, off it, or with no position, an entry makes the app forget them", () => {
    const known = () => onNew().open(trackPage()).url(newMusic);
    for (const shell of [
      known().move(5, home),
      known().move(-5, home),
      known().move(1, settings),
      known().move(-1, settings),
      known().tell(AppMessage.Landed({ route: settings, at: null })),
    ]) {
      expect(shell.model).toMatchObject({ trail: [], ahead: [] });
    }
  });

  test("on its way, each page is where its entry is, and the one on screen stays its own entry's", () => {
    const shell = shownAt(newMusic).move(-1, genres);
    expect(shell.model).toMatchObject({ route: newMusic, at: 0 });
    expect(shell.model.awaiting).toMatchObject({ _tag: "Arrival", route: genres, at: -1 });
    shell.move(-1, radio);
    expect(shell.model).toMatchObject({ at: 0, ahead: [genres, newMusic] });
    shell.answer(radio);
    expect(shell.model).toMatchObject({ route: radio, at: -2, trail: [] });
  });

  test("given up for a link, it leaves the page on screen an entry of its own, after it", () => {
    const shell = shownAt(newMusic).move(1, genres).move(1, radio);
    expect(shell.model).toMatchObject({ route: newMusic, at: 0 });
    shell.link(searchFor("daft"));
    expect(shell.pushed).toEqual(["/new"]);
    expect(shell.model).toMatchObject({
      route: newMusic,
      at: 3,
      trail: [newMusic, genres, radio],
      ahead: [],
    });
    // The entry before it is one back.
    shell.move(-1, radio);
    expect(shell.model).toMatchObject({ trail: [newMusic, genres], ahead: [newMusic] });
  });

  test("the player gone on to its track is the page at its entry, and not at the one it was at", () => {
    const next = trackPage(explicitTrack.id);
    const shell = shownAt(home)
      .tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }))
      .open(trackPage())
      .move(1, next);
    expect(shell.model.awaiting).toMatchObject({ _tag: "Arrival", route: next, at: 2 });
    shell.tell(AppMessage.ChangedPlayerTrack({ trackId: explicitTrack.id }));
    expect(shell.model).toMatchObject({ route: next, at: 2, trail: [home, trackPage()] });
    expect(shell.model.awaiting._tag).toBe("Nothing");
    shell.move(-1, trackPage());
    expect(shell.model).toMatchObject({ trail: [home], ahead: [next] });
  });

  test("a link to the page the browser is already at, on its way, shows it there, and adds no entry", () => {
    // On a desktop's screen the player's page is waited for; on a compact one it is not.
    const shell = onNew()
      .tell(AppMessage.ChangedScreen({ screen: "Desktop" }))
      .tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }))
      .move(-1, trackPage());
    expect(shell.model.awaiting).toMatchObject({ _tag: "Arrival", route: trackPage() });
    shell.tell(AppMessage.ChangedScreen({ screen: "Compact" })).link(trackPage());
    expect(shell.model.route).toEqual(trackPage());
    expect(shell.pushed).toEqual([]);
  });

  test("a jump to another search forgets them", () => {
    const jumped = shownAt(home).open(blankSearch).url(searchFor("daft"));
    expect(jumped.model.route).toEqual(searchFor("daft"));
    expect(jumped.model.trail).toEqual([]);
  });

  describe("a move to another entry of the address the browser is at", () => {
    const other = trackPage(explicitTrack.id);

    /** The page of `track` over `from`, and the player opened over it on another, which then goes on to `track`. */
    const overItself = (from: Shell = onNew()): Shell =>
      from
        .open(trackPage())
        .tell(AppMessage.ChangedPlayerTrack({ trackId: explicitTrack.id }))
        .open(other)
        .tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }))
        .url(trackPage());

    test("back to the player's own page takes it off, and the player goes on closing, onto the one behind it", () => {
      const shell = overItself();
      expect(shell.model.route).toEqual(trackPage());
      expect(shell.model.trail).toEqual([home, newMusic, trackPage()]);
      shell.move(-1, trackPage());
      expect(shell.names).toEqual([BACK]);
      expect(shell.model.trail).toEqual([home, newMusic]);
      shell.url(newMusic);
      expect(shell.model.route).toEqual(newMusic);
      expect(shell.model.trail).toEqual([home]);
      expect(shell.focused).toEqual([rowOf("new-page", track.id)]);
    });

    test("closed by the app, the player goes to the page behind in one move, over the entry of its own page", () => {
      for (const message of [
        AppMessage.RequestedClosePlayer({ reason: "CloseControl" }),
        AppMessage.RequestedClosePlayer({ reason: "Escape" }),
        AppMessage.LeftPlayerSheet(),
      ]) {
        const shell = overItself();
        const { at } = shell.model;
        shell.tell(message);
        expect(shell.argsOf(GO_BACK_TO)).toEqual([{ at: at - 2 }]);
        expect(shell.names).not.toContain(BACK);
        shell.move(-2, newMusic);
        expect(shell.given.map(({ name }) => name)).not.toContain(GO_BACK_TO);
        expect(shell.model.route).toEqual(newMusic);
        expect(shell.model).toMatchObject({ trail: [home], ahead: [trackPage(), trackPage()] });
        expect(shell.focused).toEqual([rowOf("new-page", track.id)]);
      }
    });

    test("an entry added in place, as a fragment set by hand adds one, takes what was ahead and keeps what is behind", () => {
      // New, the player on its track, Settings, and back to the player.
      const shell = onNew()
        .tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }))
        .open(trackPage())
        .open(settings)
        .url(trackPage());
      expect(shell.model).toMatchObject({ trail: [home, newMusic], ahead: [settings] });
      const { at } = shell.model;

      shell.tell(AppMessage.Landed({ route: trackPage(), at: at + 1, added: true }));
      expect(shell.given).toEqual([]);
      expect(shell.model).toMatchObject({
        route: trackPage(),
        at: at + 1,
        trail: [home, newMusic, trackPage()],
        ahead: [],
      });

      // The player still closes onto New, over both entries of its own page.
      shell.tell(AppMessage.RequestedClosePlayer({ reason: "CloseControl" }));
      expect(shell.argsOf(GO_BACK_TO)).toEqual([{ at: at - 1 }]);
      expect(shell.pushed).toEqual([]);
    });

    test("with nothing known behind it but itself, the player closes onto Home, and never out of the app", () => {
      const opened = (): Shell => {
        const shell = shownAt(trackPage()).ahead(home);
        shell.tell(AppMessage.ChangedPlayerTrack({ trackId: explicitTrack.id }));
        shell.open(other).tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }));
        expect(shell.model.trail).toEqual([trackPage()]);
        return shell.url(trackPage());
      };
      for (const closed of [
        opened().move(-1, trackPage()),
        opened().tell(AppMessage.RequestedClosePlayer({ reason: "CloseControl" })),
        opened().tell(AppMessage.RequestedClosePlayer({ reason: "Escape" })),
        opened().tell(AppMessage.LeftPlayerSheet()),
      ]) {
        expect(closed.names).not.toContain(BACK);
        expect(closed.pushed).toEqual(["/"]);
        expect(closed.model.route).toEqual(home);
      }
    });

    test("back from a plain page takes it off, and asks nothing of the history", () => {
      const shell = overItself().tell(AppMessage.ChangedScreen({ screen: "Desktop" }));
      shell.move(-1, trackPage());
      expect(shell.given).toEqual([]);
      expect(shell.model.route).toEqual(trackPage());
      expect(shell.model.trail).toEqual([home, newMusic]);
    });

    test("forward leaves the player open, with the entry it left behind it", () => {
      const shell = overItself().move(-1, trackPage()).url(newMusic).url(trackPage());
      expect(shell.model.trail).toEqual([home, newMusic]);
      expect(shell.model.ahead).toEqual([trackPage()]);
      shell.move(1, trackPage());
      expect(shell.given).toEqual([]);
      expect(shell.model.route).toEqual(trackPage());
      expect(shell.model.trail).toEqual([home, newMusic, trackPage()]);
      expect(shell.model.ahead).toEqual([]);
      expect(shell.move(-1, trackPage()).names).toEqual([BACK]);
    });

    test("that has no position is nowhere: it forgets them, and leaves the player open", () => {
      const shell = overItself().tell(AppMessage.Landed({ route: trackPage(), at: null }));
      expect(shell.given).toEqual([]);
      expect(shell.model.route).toEqual(trackPage());
      expect(shell.model).toMatchObject({ trail: [], ahead: [], at: 0 });
    });

    test("gives up the page that was chosen, and not the one the browser is at", () => {
      const chosen = overItself().link(albumPage());
      expect(chosen.model.awaiting).toMatchObject({ _tag: "Intention", route: albumPage() });
      chosen.move(-1, trackPage());
      expect(chosen.names).toEqual([BACK]);
      expect(chosen.model.awaiting._tag).toBe("Nothing");

      const arriving = overItself().url(albumPage());
      expect(arriving.model.awaiting).toMatchObject({ _tag: "Arrival", route: albumPage() });
      const { at } = arriving.model;
      arriving.move(-1, albumPage());
      expect(arriving.given).toEqual([]);
      expect(arriving.model.awaiting).toMatchObject({ _tag: "Arrival", route: albumPage() });
      // The page on screen is still its own entry's.
      expect(arriving.model.at).toBe(at);
    });
  });

  test("typing in Search rewrites its own entry and leaves them alone", () => {
    const shell = shownAt(home).open(blankSearch);
    for (const text of ["d", "da"]) {
      shell.tell(AppMessage.ChangedSearchText({ text }));
      expect(shell.names).toContain(PATCH_SEARCH);
      expect(shell.pushed).toEqual([]);
      shell.url(searchFor(text));
    }
    expect(shell.model.trail).toEqual([home]);
  });
});

describe("a search that could not be asked (navigation rule 8)", () => {
  const typedMore = () =>
    shownAt(searchFor("daft")).tell(AppMessage.ChangedSearchText({ text: "daft punk" }));

  test("behind what an earlier term found keeps it, and the notice says so", () => {
    const shell = typedMore().refuseRefresh(searchFor("daft punk"));
    expect(shell.model.maybeFoundTerm).toBe("daft");
    expect(refusedAt(shell, searchFor("daft punk"))).toBe("CatalogUnavailable");
    expect(shell.model.staleNotice).toBe("Open");

    // Try again asks at once: a retry is not typing.
    shell.tell(AppMessage.ClickedTryAgain());
    expect(shell.model.maybeFoundTerm).toBe("daft");
    expect(shell.asked).toEqual([["OpenPage", "/search?q=daft+punk"]]);
  });

  test("with nothing before it says so on the page, and is asked again when it is typed again", () => {
    const shell = new Shell(searchFor("daft")).refuse(searchFor("daft"));
    expect(shell.model.maybeFoundTerm).toBeNull();
    shell.tell(AppMessage.ChangedSearchText({ text: "daf" }));
    shell.tell(AppMessage.ChangedSearchText({ text: "daft" }));
    expect(refusedAt(shell, searchFor("daft"))).toBeUndefined();
    expect(shell.asked).toEqual([["WaitForTypingPause", "/search?q=daft"]]);
  });

  test("a blank field shows nothing found, and a search reached from another page only its own", () => {
    expect(
      typedMore().tell(AppMessage.ChangedSearchText({ text: "  " })).model.maybeFoundTerm,
    ).toBeNull();
    const shell = shownAt(searchFor("daft")).link(home).answer(home).url(home);
    shell.link(searchFor("punk")).refuse(searchFor("punk"));
    expect(shell.model.route).toEqual(searchFor("punk"));
    expect(shell.model.maybeFoundTerm).toBeNull();
  });
});

describe("the connection (How it looks and installs, 11)", () => {
  const lost = AppMessage.LostConnection();
  const regained = AppMessage.RegainedConnection();

  test("had again, a page that could not be reached is asked again, with the focus where it was", () => {
    const shell = new Shell(home).refuse(home, "Unreachable").tell(lost).tell(regained);
    expect(shell.model.connection).toBe("Online");
    expect(shell.asked).toEqual([["OpenPage", "/"]]);
    expect(shell.focused).toEqual([]);
  });

  test("so is one that shows what loaded earlier, and what was said of it goes", () => {
    const shell = shownAt(home).link(home).refuseRefresh(home, "Unreachable").tell(lost);
    shell.tell(regained);
    expect(shell.asked).toEqual([["RefreshPage", "/"]]);
    expect(shell.model.stale).toBeNull();
  });

  test("a page up to date is not asked again, nor one the catalog itself would not answer", () => {
    expect(shownAt(home).tell(lost).tell(regained).given).toEqual([]);
    expect(new Shell(home).refuse(home).tell(lost).tell(regained).given).toEqual([]);
  });

  test("a page the listener chose and is waiting for is still waited for", () => {
    const shell = new Shell(home).refuse(home, "Unreachable").link(newMusic).tell(lost);
    shell.tell(regained);
    expect(shell.model.awaiting).toMatchObject({ route: newMusic });
    expect(shell.asked).toEqual([]);
  });

  test("had again, a row and a tile that said so for want of it are at rest, and any other is not", () => {
    const row = onNew().tell(choseFromRow("OpenSong")).refuse(trackPage(), "Unreachable");
    expect(refusedAt(row.tell(lost).tell(regained), trackPage())).toBeUndefined();

    const tile = shownAt(home).link(albumPage()).refuse(albumPage(), "Unreachable");
    expect(tile.tell(lost).tell(regained).model.maybeFailedTile).toBeNull();

    const unavailable = shownAt(home).link(albumPage()).refuse(albumPage());
    unavailable.tell(lost).tell(regained);
    expect(unavailable.model.maybeFailedTile).toBe(addressOf(albumPage()));
    const missing = onNew().tell(choseFromRow("OpenSong")).answer(trackPage(), true);
    expect(refusedAt(missing.tell(lost).tell(regained), trackPage())).toBe("Missing");
  });

  test("a notice put away comes back when the catalog cannot be asked, and when the connection is lost", () => {
    const dismissed = () =>
      shownAt(home).link(home).refuseRefresh(home).tell(AppMessage.ClickedDismissStaleNotice());
    expect(dismissed().model.staleNotice).toBe("Dismissed");
    expect(dismissed().link(home).refuseRefresh(home).model.staleNotice).toBe("Open");
    expect(dismissed().tell(lost).model).toMatchObject({
      staleNotice: "Open",
      lastNoticeReason: "Offline",
    });
  });
});

describe("the navigation draws back as a page goes down, and comes out again (navigation rule 11)", () => {
  const down = AppMessage.ScrolledDown();
  const top = AppMessage.ScrolledToTop();
  const playing = () => onNew().tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }));

  test("with nothing played it stays whole, and once there is an island the page going down draws it back", () => {
    expect(onNew().tell(down).model.navigation).toBe("Open");
    expect(playing().tell(down).model.navigation).toBe("Minimized");
    expect(playing().tell(down).tell(top).model.navigation).toBe("Open");
  });

  test("a press of its circle brings it out with the focus on it, and it draws back again from there", () => {
    const shell = playing().tell(down).tell(AppMessage.ClickedShowNavigation());
    expect(shell.model.navigation).toBe("Open");
    expect(shell.model.route).toEqual(newMusic);
    expect(shell.focused).toEqual([`#${NAVIGATION_ID} a[aria-current]`]);
    expect(shell.tell(down).model.navigation).toBe("Minimized");
  });

  test("on Search a press of the circle also goes to the section it shows, in the one press", () => {
    const shell = playing().link(blankSearch).url(blankSearch).tell(down);
    shell.tell(AppMessage.ClickedShowNavigation());
    expect(shell.model.navigation).toBe("Open");
    expect(shell.model.route).toEqual(newMusic);
    expect(shell.pushed).toEqual(["/new"]);
  });

  test("a section chosen shows it whole; a page of one thing leaves it as it was, and Back too", () => {
    expect(playing().tell(down).link(home).model.navigation).toBe("Open");
    expect(playing().tell(down).link(blankSearch).model.navigation).toBe("Open");
    for (const { route } of [...KINDS, { route: trackPage(explicitTrack.id) }]) {
      const shell = playing().tell(down).open(route);
      expect(shell.model.route).toEqual(route);
      expect(shell.model.navigation).toBe("Minimized");
      expect(shell.url(newMusic).model.navigation).toBe("Minimized");
    }
  });

  test("a page gone back to finds it as it was left beside it, and one arrived at is not measured", () => {
    const back = () => playing().tell(down).open(albumPage()).tell(top).url(newMusic);
    expect(back().names).toContain("MeasureReturnedPage");
    expect(back().tell(AppMessage.MeasuredReturnedPage({ top: 900 })).model.navigation).toBe(
      "Minimized",
    );
    expect(back().tell(AppMessage.MeasuredReturnedPage({ top: 0 })).model.navigation).toBe("Open");
    expect(playing().link(home).names).not.toContain("MeasureReturnedPage");
  });
});

describe("Settings", () => {
  test("is waited for by nobody: it asks nothing of the catalog, and takes the screen and its history entry at once", () => {
    const shell = shownAt(home).link(settings);
    expect(shell.model.route).toEqual(settings);
    expect(shell.model.awaiting._tag).toBe("Nothing");
    expect(shell.pushed).toEqual([addressOf(settings)]);
    expect(shell.names).not.toContain("app/OpenPage");
    // Reached by its address, it is launched with nothing asked.
    const direct = new Shell(settings);
    expect(direct.model.launch).toBe("Launched");
    expect(direct.names).not.toContain("app/OpenPage");
  });

  test("the language chosen is the Model's at once, is kept on the device and said on the document", () => {
    const shell = shownAt(settings);
    expect(shell.model.language).toBe("en");
    shell.tell(AppMessage.ChoseLanguage({ language: "es" }));
    expect(shell.model.language).toBe("es");
    // The head says it on the document (`test/shell.play.test.ts`).
    expect(shell.names).toEqual(["app/KeepLanguage"]);
    expect(shell.argsOf("app/KeepLanguage")).toEqual([{ language: "es" }]);
    // Chosen again, it is the one the app speaks already: nothing is done.
    expect(shell.tell(AppMessage.ChoseLanguage({ language: "es" })).given).toEqual([]);
  });

  test("the theme chosen is the Model's at once, is kept on the device and painted on the document", () => {
    const shell = shownAt(settings);
    expect(shell.model.theme).toBe("Aubergine");
    shell.tell(AppMessage.ChoseTheme({ theme: "MangoTango" }));
    expect(shell.model.theme).toBe("MangoTango");
    expect(shell.names).toEqual(["app/KeepTheme", "PaintTheme"]);
    expect(shell.argsOf("app/KeepTheme")).toEqual([{ theme: "MangoTango" }]);
    expect(shell.argsOf("PaintTheme")).toEqual([{ theme: "MangoTango" }]);
    expect(shell.tell(AppMessage.ChoseTheme({ theme: "MangoTango" })).given).toEqual([]);
  });

  test("what was chosen stays as the listener goes on through the app", () => {
    const shell = shownAt(settings)
      .tell(AppMessage.ChoseLanguage({ language: "es" }))
      .tell(AppMessage.ChoseTheme({ theme: "Volcanic" }))
      .link(home);
    expect(shell.model.language).toBe("es");
    expect(shell.model.theme).toBe("Volcanic");
  });

  test("on a desktop's screen going there and leaving it is a change of place; on a compact one, a step deeper and back", () => {
    const wide = shownAt(home).tell(AppMessage.ChangedScreen({ screen: "Desktop" }));
    const before = wide.model;
    expect(transitionOf(before, wide.link(settings).model)).toEqual(["switch-section"]);
    const there = wide.model;
    expect(transitionOf(there, wide.url(home).model)).toEqual(["switch-section"]);

    const narrow = shownAt(home);
    const from = narrow.model;
    expect(transitionOf(from, narrow.link(settings).model)).toEqual(["open-detail"]);
    const opened = narrow.model;
    expect(transitionOf(opened, narrow.url(home).model)).toEqual(["close-detail"]);
  });

  test("left by the browser's Back, the focus is given back to the way there", () => {
    const back = shownAt(home).link(settings).url(home);
    expect(back.focused).toEqual(["#home-page [data-settings-control]"]);
  });
});

describe("what is only for a moment, or goes with its page", () => {
  test("a row says its track was queued, until its moment ends; another's takes its place", () => {
    const queue = (of: typeof track) =>
      AppMessage.QueuedRowTrack({ from: "New", track: of, place: "Next" });
    const playing = () =>
      onNew().tell(AppMessage.ChangedPlayerTrack({ trackId: explicitTrack.id }));

    const shell = playing().tell(queue(track));
    expect(shell.model.queued).toEqual({ from: "New", trackId: track.id, place: "Next" });
    expect(shell.names).toEqual(["WaitToClearQueued"]);
    expect(shell.tell(AppMessage.CompletedWaitToClearQueued()).model.queued).toBeNull();

    // Nothing is queued, and nothing is shown: the track that plays, one with
    // nothing to play, and any with nothing played yet.
    for (const of of [explicitTrack, silentTrack]) {
      expect(playing().tell(queue(of)).model.queued).toBeNull();
    }
    expect(onNew().tell(queue(track)).model.queued).toBeNull();
  });
});

describe("the screen, as the document says it (playback rule 13)", () => {
  const wide = AppMessage.ChangedScreen({ screen: "Desktop" });
  const narrow = AppMessage.ChangedScreen({ screen: "Compact" });
  const playing = () => onNew().tell(AppMessage.ChangedPlayerTrack({ trackId: track.id }));
  const details = AppMessage.ChoseIslandAction({
    action: "SongDetails",
    trackId: track.id,
    albumId: album.id,
  });

  test("a window made wide under the expanded player leaves the route and the history alone, and narrow again too", () => {
    const shell = playing().link(trackPage()).url(trackPage());
    const expanded = shell.model;
    shell.tell(wide);
    expect(shell.model).toEqual({ ...expanded, screen: "Desktop" });
    expect(shell.given).toEqual([]);
    expect(transitionOf(expanded, shell.model)).toBeUndefined();
    shell.tell(narrow);
    expect(shell.model).toEqual(expanded);
    expect(shell.given).toEqual([]);
  });

  test("a song's details from the island's menu hold the page, and take the screen with their failure", () => {
    const shell = playing().tell(wide).tell(details);
    expect(shell.model.route).toEqual(newMusic);
    expect(shell.model.awaiting).toMatchObject({ route: trackPage(), onPage: true });
    expect(shell.refuse(trackPage()).model.route).toEqual(trackPage());

    const found = playing().tell(wide).tell(details).answer(trackPage());
    expect(found.model.route).toEqual(trackPage());
    expect(found.model.trail).toEqual([home, newMusic]);
    // The same song asked from its row stays behind its row.
    const fromRow = playing().tell(wide).tell(choseFromRow("OpenSong")).refuse(trackPage());
    expect(fromRow.model.route).toEqual(newMusic);
  });
});

describe("the swap is seen to happen, or is not (How it looks and installs, 4)", () => {
  const keys = AppMessage.ChangedInputMethod({ method: "Keyboard" });
  const pointer = AppMessage.ChangedInputMethod({ method: "Pointer" });

  /** The transition the last thing that happened is drawn with. */
  const drawn = (shell: Shell, happens: (shell: Shell) => Shell) => {
    const before = shell.model;
    return transitionOf(before, happens(shell).model);
  };

  test("a page chosen with the keys is immediate, though the pointer is used while it is on its way", () => {
    const shell = shownAt(home).tell(keys).link(albumPage()).tell(pointer);
    expect(drawn(shell, (held) => held.answer(albumPage()))).toBeUndefined();
    const pressed = shownAt(home).link(albumPage());
    expect(drawn(pressed, (held) => held.answer(albumPage()))).toContain("open-detail");
  });

  test("nothing is seen while a page is held, refreshed or typed into, nor as the URL catches up", () => {
    expect(drawn(shownAt(home), (held) => held.link(albumPage()))).toBeUndefined();
    expect(drawn(shownAt(home).link(home), (held) => held.refresh(home))).toBeUndefined();
    expect(
      drawn(shownAt(blankSearch), (held) => held.tell(AppMessage.ChangedSearchText({ text: "d" }))),
    ).toBeUndefined();
    expect(drawn(shownAt(home).link(blankSearch), (held) => held.url(blankSearch))).toBeUndefined();
  });

  test.each(KINDS)("$kind opens and closes as a step deeper, with its own picture", (each) => {
    const picture = pictureFlightName(each.kind, each.id);
    const shell = shownAt(each.from).link(each.route);
    expect(drawn(shell, (held) => held.answer(each.route))).toEqual(["open-detail", picture]);
    expect(drawn(shell.url(each.route), (held) => held.url(each.from))).toEqual([
      "close-detail",
      picture,
    ]);
    // Left for a section by the navigation, it is a change of place.
    const left = shownAt(each.from).open(each.route);
    expect(drawn(left, (held) => held.link(blankSearch))).toEqual(["switch-section"]);
  });
});
