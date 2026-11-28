import * as Record from "effect/Record";
import { describe, expect, test } from "vitest";
import type { Model } from "../../src/model.ts";
import { TILE_ATTRIBUTES } from "../../src/view/layout.ts";
import { tracks } from "./catalog.ts";
import { type Drawing, looksAs, pressed } from "./draw.ts";
import { type ScreenName, found, foundIn } from "./frame.ts";
import * as Models from "./models.ts";
import {
  PIECES,
  type PieceDrawing,
  type PieceName,
  type PieceState,
  pictureName,
} from "./pieces.ts";

// THE PIECES THE APP IS BUILT FROM, LOOKED AT ONE BY ONE

// Each picture is of one piece, drawn by the app's own view where the app
// draws it, from a Model reached by the app's own `update`, and alone on
// the stage written down for it (`pieces.ts`, `frame.ts`). What the piece
// is drawn as is said there in plain values, and the document is held to
// them before the picture is taken.

const trackOf = (trackId: string) => {
  const track = tracks.find((each) => each.id === trackId);
  if (track === undefined) {
    throw new Error(`The catalog has no track ${trackId}`);
  }
  return track;
};

/** The control that plays a track in the queue: what its row or its card is drawn round. */
const queuePlay = (trackId: string): string => {
  const track = trackOf(trackId);
  return `[aria-label="Play: ${track.title} by ${track.artist.name}"]`;
};

const TILE_PAGES = {
  Album: "home-page",
  Artist: "home-page",
  Playlist: "home-page",
  Genre: "genres-page",
  Station: "radio-page",
} as const;

const ROW_PAGES = { New: "new-page", Album: "album-page" } as const;

const RECORDS = { Rest: "behind", Opening: "turning", Failed: "broken" } as const;

/** The elements the app draws a piece with, in its state. */
const drawnAs = (state: PieceState, root: HTMLElement): ReadonlyArray<Element> => {
  switch (state.piece) {
    case "Tile": {
      const tile = `#${TILE_PAGES[state.kind]} [data-${TILE_ATTRIBUTES[state.kind]}="${state.id}"]`;
      return [foundIn(root, tile, "li")];
    }
    case "Row": {
      const row = foundIn(root, `#${ROW_PAGES[state.list]} [data-track="${state.trackId}"]`, "li");
      return state.isMenuOpen ? [row, found(document, '[role="menu"]')] : [row];
    }
    case "Island":
      return [found(root, '[data-layout="island"]')];
    case "SheetHead":
      return [found(root, '[data-layout="expanded"] header')];
    case "QueueRow":
      return [
        foundIn(
          root,
          `:is(#player-queue, #player-queue-column ol) ${queuePlay(state.trackId)}`,
          "li",
        ),
      ];
    case "QueueNext":
      return [foundIn(root, `#player-queue-column ${queuePlay(state.trackId)}`, "h3 + div")];
  }
};

/** The document says of the piece what its state says. */
const holds = (
  state: PieceState,
  screen: ScreenName,
  [piece, ...rest]: ReadonlyArray<Element>,
): void => {
  if (piece === undefined) {
    throw new Error("The piece is drawn with nothing");
  }
  switch (state.piece) {
    case "Tile":
      expect(piece.querySelector("[data-record]")?.getAttribute("data-record")).toBe(
        RECORDS[state.page],
      );
      expect(piece.querySelector("[data-opening]") !== null).toBe(state.page === "Opening");
      return;
    case "Row": {
      expect(piece.querySelector("[data-cover]") !== null).toBe(state.list === "New");
      expect(piece.querySelector('[data-now-playing="Sounding"]') !== null).toBe(state.isSounding);
      expect(piece.querySelector("[data-amiss]") !== null).toBe(state.isRefused);
      expect(piece.querySelector("[data-silent]") !== null).toBe(!state.hasAudio);
      expect(rest.length > 0).toBe(state.isMenuOpen);
      return;
    }
    case "Island": {
      const track = trackOf(state.trackId);
      expect(piece.getAttribute("data-playback")).toBe("Sounding");
      expect(piece.textContent).toContain(track.title);
      for (const line of ["title", "artist"] as const) {
        const marquee = found(piece, `[data-marquee="${line}"]`);
        expect(marquee.getAttribute("data-phase")).toBe("Standing");
        expect(marquee.hasAttribute("data-overflowing")).toBe(
          state.lines[screen][line] === "Travels",
        );
      }
      return;
    }
    case "SheetHead":
    case "QueueRow":
    case "QueueNext":
      expect(piece.textContent).toContain(trackOf(state.trackId).title);
      if (state.piece === "QueueRow") {
        expect(piece.textContent).toContain(String(state.place));
      }
      return;
  }
};

// NOTE: a marquee's Mount says whether its line fits once the line has kept
// its width for a moment (`MEASURES_AFTER`, in `marquee/mount.ts`), and the
// island is drawn again with what it said. Its first pass waits on a
// Command, which is not run here, so the line is at rest.
const measured = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 400));

/** What the app is given to draw each piece in its state: the Model, and what is done once it is drawn. */
const FOLDKIT: Readonly<
  Record<PieceName, Readonly<{ model: Model; arrange?: Drawing["arrange"] }>>
> = {
  "tile-album-rest": { model: Models.home },
  "tile-artist-rest": { model: Models.home },
  "tile-playlist-rest": { model: Models.home },
  "tile-genre-rest": { model: Models.genres },
  "tile-station-rest": { model: Models.radio },
  "tile-album-opening": { model: Models.albumOpening },
  "tile-album-failed": { model: Models.albumFailedFromTile },
  "row-rest": { model: Models.newMusic },
  "row-album-rest": { model: Models.album },
  "row-sounding": { model: Models.sounding },
  "row-failed": { model: Models.rowFailed },
  "row-no-audio": { model: Models.newMusic },
  "row-menu-open": {
    model: Models.sounding,
    arrange: pressed(`More: ${trackOf(PIECES["row-menu-open"].state.trackId).title}`),
  },
  "island-sounding-title-fits": { model: Models.soundingTitleFits, arrange: measured },
  "island-sounding-title-travels": { model: Models.soundingTitleTravels, arrange: measured },
  "sheet-head": { model: Models.expanded },
  "queue-row": { model: Models.expandedQueue },
  "queue-next-card": { model: Models.queueBeside },
};

/** On a desktop's screen the queue is the column beside the page. */
const FOLDKIT_ON_DESKTOP: Readonly<Partial<Record<PieceName, Model>>> = {
  "queue-row": Models.queueBeside,
};

const SCREEN_NAMES: ReadonlyArray<ScreenName> = ["Phone", "Desktop"];

for (const [name, { state, on }] of Record.toEntries<PieceName, PieceDrawing>(PIECES)) {
  describe(name, () => {
    for (const screen of SCREEN_NAMES) {
      const drawnOn = on[screen];
      if (drawnOn === undefined) {
        continue;
      }
      const { stage, schemes } = drawnOn;
      const { model, arrange } = FOLDKIT[name];
      for (const scheme of schemes) {
        const picture = pictureName(name, screen, scheme);
        test(picture, () =>
          looksAs(picture, {
            model: (screen === "Desktop" ? FOLDKIT_ON_DESKTOP[name] : undefined) ?? model,
            screen,
            scheme,
            arrange,
            piece: {
              of: (root) => {
                const elements = drawnAs(state, root);
                holds(state, screen, elements);
                return elements;
              },
              stage,
            },
          }),
        );
      }
    }
  });
}
