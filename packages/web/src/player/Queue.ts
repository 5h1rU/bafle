import { TrackId, TrackSummary } from "@bafle/domain/Catalog/Track";
import { type Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import * as Array from "effect/Array";
import * as Schema from "effect/Schema";
import { formatDuration } from "../view/time.ts";
import { FailedPicture, PICTURE_BOX_CLASS, PICTURE_CLASS } from "../components/Artwork.ts";
import { IconButton, PressButton } from "../components/Control.ts";
import { CloseIcon, GripDotsIcon, GripIcon, NoteIcon } from "../components/Icon.ts";
import {
  ROW_CELL_CLASS,
  ROW_CLASS,
  ROW_PLAY_ATTRIBUTES,
  ROW_PLAY_CLASS,
  ROW_PLAY_LIT_CLASSES,
  ROW_SURFACE_CLASSES,
  ROW_TOUCH_CLASS,
} from "../components/TrackRow.ts";
import { besideOf } from "../components/Beside.ts";
import { FOCUS_GROUP, FOCUS_STOP, GRID, GRID_CELL, GRID_ROW } from "../kit/FocusGroup.ts";
import { QueueReorder } from "../kit/QueueReorder.ts";
import { PlayerProvider, PlayerProviderMessage } from "./PlayerProvider.ts";
import type { Session } from "./session.ts";
import { SPOKEN } from "../words/LanguageProvider.ts";
import { type Words, wordsOf } from "../words/words.ts";

// THE QUEUE

// The songs to come. On a compact screen they are a face of the expanded
// player, and the way to it and back is a control under the player's controls.
// On a desktop's they are a column beside the page, opened and closed from the
// island (`THE QUEUE BESIDE THE PAGE`, below). It is the same queue, moved the
// same way: one of the two is in the document at a time, never both.
//
// A row is a list's row, and plays its song. It ends in a handle: a song is
// taken up by it and carried to another place in the queue, or moved there
// with the keys (`kit/QueueReorder.ts`). That is the whole of what can be
// done to the queue's order, with nothing to switch on first. The order is
// the player's, which is told.

/** What plays next, in a line: the song and who it is by, or that there is none. */
export const nextLine = (words: Words, next: TrackSummary | null): string =>
  next === null ? words.queue.none : `${next.title} · ${next.artist.name}`;

/** A song's place in all that is played: the current one's, and on from there. */
const placeLabel = (place: number): string => String(place).padStart(2, "0");

/** A row of the queue: its song, where it stands among those to come, and what it is known and moved by. */
type QueueRow = Readonly<{ track: TrackSummary; index: number; rowId: string }>;

// NOTE: a playlist may repeat a song, so a row is known by its song and by
// which of that song's turns it is: its identity holds across a reordering.
const rowsOf = (later: ReadonlyArray<TrackSummary>): ReadonlyArray<QueueRow> => {
  const occurrences = new Map<string, number>();
  return later.map((track, index) => {
    const occurrence = occurrences.get(track.id) ?? 0;
    occurrences.set(track.id, occurrence + 1);
    return { track, index, rowId: `${track.id}/${occurrence}` };
  });
};

/** Where the queue is drawn: on a face of the expanded player's sheet, or in the column beside the page. */
const QueueFace = Schema.Literals(["OnSheet", "InColumn"]);
type QueueFace = typeof QueueFace.Type;

const QueueProps = Schema.Struct({
  face: QueueFace,
  /** The songs to come. */
  later: Schema.Array(TrackSummary),
  /** The place the first of them has in all that is played. */
  firstPlace: Schema.Int,
});

/** What the queue lists of what plays: the songs to come, and the place the first of them has. */
export const queueListOf = ({ earlier, later }: Session) => ({
  later,
  firstPlace: earlier.length + 2,
});

const QueueMessage = UiSchema.TaggedEnum({
  ClickedSong: { index: Schema.Int, trackId: TrackId },
  /** A song was put down in another place: taken out at `from`, it goes back in at `to`. */
  MovedSong: { from: Schema.Int, to: Schema.Int },
});
type QueueMessage = typeof QueueMessage.Type;

type H = Html.H<QueueMessage>;

/** The parts of the list whose songs are moved. */
type Reorder = Component.Headless.Parts<typeof QueueReorder>;

// MOVING A SONG OF THE QUEUE

// A song is taken up by its handle and carried: the row it came from grows
// dim, the song is drawn at the height of the finger that carries it, and a
// line shows where it would be put down. Put down, it is seen to settle in
// its new place, from the dim it was carried in.
//
// NOTE: the line is drawn in the row's own box, over its top or under its
// foot, and takes no room: rows that moved to show the place would move what
// the place is measured by.
const MOVE_CLASS =
  "data-moved:*:opacity-35 motion-safe:data-landed:*:animate-row-lands data-[put=before]:inset-shadow-[0_2px_0_var(--color-accent)] data-[put=after]:inset-shadow-[0_-2px_0_var(--color-accent)]";

/**
 * The handle a song is taken up by, at the end of its row: three bars on the
 * sheet, where a finger takes it, and in the column six dots, smaller, beside
 * a song's length.
 */
const GRIPS: Readonly<
  Record<QueueFace, Readonly<{ className: string; icon: typeof GripIcon; iconClass: string }>>
> = {
  OnSheet: {
    className:
      "flex flex-none cursor-grab items-center justify-center rounded-lg text-muted focus-ring-inset active:cursor-grabbing active:text-ink -mr-2 h-14.25 w-11",
    icon: GripIcon,
    iconClass: "size-6",
  },
  InColumn: {
    className:
      "flex flex-none cursor-grab items-center justify-center rounded-lg text-muted focus-ring-inset active:cursor-grabbing active:text-ink -mr-1.5 h-11 w-8",
    icon: GripDotsIcon,
    iconClass: "size-5",
  },
};

const Grip = (
  h: H,
  words: Words,
  { track, rowId }: QueueRow,
  face: QueueFace,
  reorder: Reorder,
) => {
  const { className, icon, iconClass } = GRIPS[face];
  return reorder
    .handle(h.button, rowId)
    .attrs({ "aria-label": words.queue.move(track.title), ...FOCUS_STOP })
    .class(className)
    .children(icon(h, iconClass));
};

/**
 * The song being carried, at the height of the finger that carries it. It
 * goes up and down only. A song is moved to another place in a list that
 * runs one way, so the finger's drift to either side says nothing, and a row
 * that followed it sideways looked like one being taken out of the list.
 * Across, it stands where the list stands: in a lane as wide as the page the
 * sheet is drawn over, beside the navigation where that is a column, or as
 * the column the queue stands in.
 */
// NOTE: a popover, to which the browser gives a place, a size, a border,
// padding, a ground and a scrollbar of its own: this one has none of them.
const GHOST_CLASSES: Readonly<Record<QueueFace, string>> = {
  OnSheet:
    "pointer-events-none fixed top-0 right-0 bottom-auto left-0 m-0 flex w-auto justify-center overflow-visible border-0 bg-transparent p-0 md:left-60",
  InColumn:
    "pointer-events-none fixed top-0 right-0 bottom-auto left-auto m-0 flex w-(--queue-column) justify-center overflow-visible border-0 bg-transparent p-0",
};

const Ghost = (
  h: H,
  rows: ReadonlyArray<QueueRow>,
  face: QueueFace,
  { carried, ghost }: Reorder,
) => {
  const row = rows.find(({ rowId }) => rowId === carried);
  return row === undefined
    ? undefined
    : ghost(h.div)
        .key("ghost")
        .class(GHOST_CLASSES[face])
        .children(
          h.div
            .class(
              "w-[min(calc(100%-2rem),30rem)] -translate-y-1/2 truncate rounded-[0.875rem] bg-canvas px-4.5 py-4 text-lg/[1.5] font-demi tracking-[-0.03em] text-ink shadow-carried",
            )
            .children(row.track.title),
        );
};

// A SONG OF THE QUEUE

/** The control that plays a song of the queue: the whole of its row, or its card, but the handle. */
const Play = (h: H, words: Words, { track, index }: QueueRow) =>
  PressButton(h, QueueMessage.ClickedSong({ index, trackId: track.id })).attrs({
    "aria-label": words.queue.play(track.title, track.artist.name),
    ...ROW_PLAY_ATTRIBUTES,
    ...FOCUS_STOP,
    ...besideOf("Handle"),
  });

// NOTE: a song is a row of two cells, to assistive technology: the control
// that plays it and its handle. Each cell takes the room its control took.
const PlayCell = (h: H, play: ReturnType<typeof Play>) =>
  h.div.attrs(GRID_CELL).class(ROW_CELL_CLASS).children(play);

const GripCell = (h: H, words: Words, row: QueueRow, face: QueueFace, reorder: Reorder) =>
  h.div
    .attrs(GRID_CELL)
    .class("flex flex-none")
    .children(Grip(h, words, row, face, reorder));

/** A song's title over who it is by, in the two sizes the column has. */
const ColumnWords = (h: H, track: TrackSummary, titleClass: string, artistClass: string) =>
  h.span
    .class("block min-w-0 flex-1")
    .children(
      h.span.class("block truncate", titleClass).children(track.title),
      h.span.class("block truncate text-muted", artistClass).children(track.artist.name),
    );

const ColumnLength = (h: H, track: TrackSummary) =>
  h.span
    .class("shrink-0 pl-3 text-13 text-muted tabular-nums")
    .children(formatDuration(track.durationSeconds));

/**
 * What a row of the queue shows of its song, and how tall it is. On the
 * sheet: its place in all that is played, and its title, large; what
 * matters of a song there is its place, and the handle stands where a list's
 * row has the song's length. In the column: its place, its title over who it
 * is by, and its length.
 */
const RowSong = (h: H, words: Words, row: QueueRow, place: number, face: QueueFace) =>
  face === "OnSheet"
    ? Play(h, words, row)
        .class(
          ROW_PLAY_CLASS,
          ROW_SURFACES.OnSheet.lit,
          ROW_TOUCH_CLASS,
          "-ml-2 min-h-14.25 gap-3.5 pl-2",
        )
        .children(
          h.span
            .attr("aria-hidden", "true")
            .class("w-5.25 shrink-0 text-left text-13 text-muted tabular-nums")
            .children(placeLabel(place)),
          h.span
            .class("min-w-0 flex-1 truncate text-left text-lg font-demi tracking-[-0.03em]")
            .children(row.track.title),
        )
    : Play(h, words, row)
        .class(ROW_PLAY_CLASS, ROW_SURFACES.InColumn.lit, "-ml-2 min-h-13 gap-3 pl-2 text-left")
        .children(
          h.span
            .attr("aria-hidden", "true")
            .class("w-5 shrink-0 text-xs text-muted tabular-nums")
            .children(placeLabel(place)),
          ColumnWords(
            h,
            row.track,
            "text-15 leading-snug font-semibold tracking-[-0.01em]",
            "text-xs",
          ),
          ColumnLength(h, row.track),
        );

// NOTE: a row of the queue is a list's row (`components/TrackRow.ts`): the
// same row with the line under it, the same surface that a press lights, the
// same control that plays.
const ROW_SURFACES: Readonly<
  Record<QueueFace, Readonly<{ ground: string; lit: string; height: string }>>
> = {
  OnSheet: {
    ground: ROW_SURFACE_CLASSES.OnPage.Free,
    lit: ROW_PLAY_LIT_CLASSES.OnPage,
    height: "min-h-14.25 px-2",
  },
  InColumn: {
    ground: ROW_SURFACE_CLASSES.OnPanel.Free,
    lit: ROW_PLAY_LIT_CLASSES.OnPanel,
    height: "min-h-13 px-2",
  },
};

/** A song of those to come: what the face shows of it, and the handle it is moved by. */
const Row = (h: H, words: Words, row: QueueRow, place: number, face: QueueFace, reorder: Reorder) =>
  reorder
    .item(h.li.key(row.rowId), row.rowId)
    .attrs(GRID_ROW)
    .class(ROW_CLASS, MOVE_CLASS)
    .children(
      h.div
        .class(ROW_SURFACES[face].ground, ROW_SURFACES[face].height)
        .children(
          PlayCell(h, RowSong(h, words, row, place, face)),
          GripCell(h, words, row, face, reorder),
        ),
    );

// THE QUEUE ON THE SHEET

/** The songs to come, each with its place in all that is played and the handle it is moved by. */
const SheetList = (
  h: H,
  words: Words,
  rows: ReadonlyArray<QueueRow>,
  firstPlace: number,
  reorder: Reorder,
) =>
  Array.match(rows, {
    onEmpty: () => h.p.key("none").class("mt-3 text-sm text-muted").children(words.queue.noneSaid),
    onNonEmpty: (some) =>
      reorder
        .list(h.ol.key("songs"))
        .attrs({ "aria-label": words.queue.upcoming, ...GRID })
        .class("mt-2")
        .children(
          some.map((row) => Row(h, words, row, firstPlace + row.index, "OnSheet", reorder)),
        ),
  });

// THE QUEUE BESIDE THE PAGE

/** The island's control for the queue, on a desktop's screen, and the column it opens. */
export const QUEUE_CONTROL_ID = "player-queue-control";
export const QUEUE_COLUMN_ID = "player-queue-column";

const COLUMN_TITLE_ID = "player-queue-column-title";
const UP_NEXT_ID = "player-queue-up-next";

const COLUMN_HEADING_CLASS = "text-15 font-[650] tracking-[-0.015em]";

/**
 * The song that plays next, set apart at the head of the column on a card of
 * its own, with its cover. It is the first of the songs to come, and is
 * moved as any of them is.
 */
// NOTE: the card has a ground of its own, and is lit as the column's rows
// are, with the ink's colour and not the panel's, which is the column's own.
const NextCard = (h: H, words: Words, row: QueueRow, reorder: Reorder) => {
  const { track } = row;
  const { cover } = track.album;
  // NOTE: a grid of the one song, named by the heading over it: the card
  // and the list under it are one stop of the Tab key and two grids.
  return reorder
    .item(h.div, row.rowId)
    .attrs({ "aria-labelledby": UP_NEXT_ID, ...GRID })
    .class("mt-3 rounded-[0.875rem]", MOVE_CLASS)
    .children(
      h.div
        .attrs(GRID_ROW)
        .class(
          "flex min-h-21 items-center rounded-[0.875rem] border border-line bg-ink/5 py-2.5 pr-1.5 pl-2.5 transition-[background-color] duration-150 has-[[data-row-play]:active]:bg-ink/12 has-[[data-row-play]:hover:not(:active)]:bg-ink/8",
        )
        .children(
          PlayCell(
            h,
            Play(h, words, row)
              .class(ROW_PLAY_CLASS, "gap-3.5 text-left")
              .children(
                h.span
                  .attr("aria-hidden", "true")
                  .class(
                    "relative flex size-14 flex-none items-center justify-center overflow-hidden rounded-lg bg-tile text-muted",
                    PICTURE_BOX_CLASS,
                  )
                  .children(
                    cover === undefined || cover === null
                      ? NoteIcon(h, "size-2/5")
                      : [
                          FailedPicture(h),
                          h.img
                            .attrs({ decoding: "async", src: cover.small, alt: "" })
                            .class("relative size-full object-cover", PICTURE_CLASS),
                        ],
                  ),
                ColumnWords(
                  h,
                  track,
                  "text-17 leading-snug font-bold tracking-[-0.02em]",
                  "mt-0.5 text-13",
                ),
                ColumnLength(h, track),
              ),
          ),
          GripCell(h, words, row, "InColumn", reorder),
        ),
    );
};

/**
 * What the column lists: the song that plays next, on its card, and under it
 * the ones that play later. The whole of it is the one place a song can be
 * put down in, so a song is carried between the card and the list as it is
 * within the list.
 */
const ColumnList = (
  h: H,
  words: Words,
  rows: ReadonlyArray<QueueRow>,
  firstPlace: number,
  reorder: Reorder,
) =>
  reorder
    .list(h.div)
    .class("min-h-0 flex-1 overflow-y-auto overscroll-contain px-5.5 pt-5 pb-8")
    .children(
      Array.match(rows, {
        onEmpty: () => [h.p.class("text-sm text-muted").children(words.queue.noneSaid)],
        onNonEmpty: (some) => {
          const rest = Array.tailNonEmpty(some);
          return [
            h.h3.attr("id", UP_NEXT_ID).class(COLUMN_HEADING_CLASS).children(words.queue.upNext),
            NextCard(h, words, Array.headNonEmpty(some), reorder),
            ...(rest.length === 0
              ? []
              : [
                  h.div
                    .class("mt-7 flex items-baseline justify-between")
                    .children(
                      h.h3.class(COLUMN_HEADING_CLASS).children(words.queue.later),
                      h.span.class("text-xs text-muted").children(words.songCount(rest.length)),
                    ),
                  h.ol
                    .attrs({ "aria-label": words.queue.later, ...GRID })
                    .class("mt-1")
                    .children(
                      rest.map((row) =>
                        Row(h, words, row, firstPlace + row.index, "InColumn", reorder),
                      ),
                    ),
                ]),
          ];
        },
      }),
    );

/**
 * The songs to come, on the face named, which can be chosen and moved. It
 * sends the player what is asked of it.
 *
 * NOTE: a component of its own, drawn again only when what it lists changes
 * or a song is moved, and not on every second of progress as what is round
 * it is. Gone, whatever was being moved goes with it.
 */
export const Queue = Html.component({
  name: "Queue",
  props: QueueProps,
  model: Schema.Struct({}),
  message: QueueMessage,
  reads: { language: SPOKEN },
  restore: false,
}).make({
  init: () => ({}),
  update: {
    ClickedSong: ($, { index, trackId }) =>
      $.send(PlayerProvider, PlayerProviderMessage.RequestedQueueTrack({ index, trackId })),
    MovedSong: ($, { from, to }) =>
      $.send(PlayerProvider, PlayerProviderMessage.RequestedMoveInQueue({ from, to })),
  },
  view: (h) => {
    const words = wordsOf(h.reads.language);
    const { face, later, firstPlace } = h.props;
    const rows = rowsOf(later);
    const List = face === "OnSheet" ? SheetList : ColumnList;
    return QueueReorder(h, {
      props: { items: rows.map(({ rowId }) => rowId) },
      onEmit: { Reordered: ({ from, to }) => QueueMessage.MovedSong({ from, to }) },
      view: (reorder) =>
        // NOTE: the queue is one stop of the Tab key: the card of the song
        // that plays next and the list under it are one group.
        h.div
          .attrs(FOCUS_GROUP)
          .class("contents")
          .children(List(h, words, rows, firstPlace, reorder), Ghost(h, rows, face, reorder)),
    });
  },
});

/**
 * The queue's column, on a desktop's screen: its name and the control that
 * closes it at its head, and under them what it lists, which scrolls by
 * itself. The page beside it and the navigation each scroll by themselves
 * too.
 */
export const QueueColumn = <M>(h: Html.H<M>, words: Words, session: Session, onClose: M) =>
  h.aside
    .attrs({ id: QUEUE_COLUMN_ID, "aria-labelledby": COLUMN_TITLE_ID })
    .class(
      "flex min-h-0 w-(--queue-column) flex-none flex-col border-l border-line bg-panel text-ink [view-transition-name:queue-column]",
    )
    .children(
      h.header
        .class(
          "mx-5.5 flex flex-none items-center justify-between border-b border-line pt-5 pb-3.5",
        )
        .children(
          h.h2
            .attr("id", COLUMN_TITLE_ID)
            .class("text-[1.6875rem] leading-[1.2] font-bold tracking-[-0.03em]")
            .children(words.queue.name),
          IconButton(h, { look: "OnPanel", label: words.queue.close, onPress: onClose }).children(
            CloseIcon(h, "size-4"),
          ),
        ),
      Queue(h, { props: { face: "InColumn", ...queueListOf(session) } }),
    );
