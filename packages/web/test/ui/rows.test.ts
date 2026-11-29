import { describe, expect, test } from "vite-plus/test";
import { ROWS_AT_REST, rowPagesOf } from "../../src/ui/pages/rows.ts";
import { AppRoute, addressOf } from "../../src/ui/routes.ts";
import { fullAlbum } from "../visual/catalog.ts";

// WHAT A ROW SAYS OF THE PAGES IT LEADS TO

// One album is on many rows: what is said of it is said by the row it was
// asked from, and that the catalog does not have it is true of every row
// (navigation rules 6 and 7, playback rule 12).

const [asking, other] = fullAlbum.tracks;
const album = addressOf(AppRoute.Album({ params: { albumId: fullAlbum.id } }));
const asked = { [fullAlbum.id]: { from: "New", trackId: asking!.id } };

describe("a row's pages", () => {
  test("the row the album was asked from says it is on its way; another row on it does not", () => {
    const rows = { ...ROWS_AT_REST, opening: album, albumRows: asked };
    expect(rowPagesOf(asking!, "New", rows).album._tag).toBe("Opening");
    expect(rowPagesOf(other!, "New", rows).album._tag).toBe("Openable");
    expect(rowPagesOf(asking!, "Search", rows).album._tag).toBe("Openable");
  });

  test("an album that could not be asked is said to have failed by the row that asked only", () => {
    const rows = {
      ...ROWS_AT_REST,
      refused: { [album]: "Unreachable" as const },
      albumRows: asked,
    };
    expect(rowPagesOf(asking!, "New", rows).album._tag).toBe("Failed");
    expect(rowPagesOf(other!, "New", rows).album._tag).toBe("Openable");
    expect(rowPagesOf(other!, "New", rows).isAlbumOffered).toBe(true);
  });

  test("an album the catalog does not have is not to be had on the row that asked, and is offered on no other", () => {
    const rows = { ...ROWS_AT_REST, refused: { [album]: "Missing" as const }, albumRows: asked };
    expect(rowPagesOf(asking!, "New", rows)).toMatchObject({
      album: { _tag: "NotAvailable" },
      isAlbumOffered: true,
    });
    expect(rowPagesOf(other!, "New", rows).isAlbumOffered).toBe(false);
  });

  test("on the album's own page no row offers the album", () => {
    expect(rowPagesOf(asking!, "Album", ROWS_AT_REST).isAlbumOffered).toBe(false);
  });
});
