import type { ArtistId } from "@bafle/domain/Catalog/Artist";
import type { TrackSummary } from "@bafle/domain/Catalog/Track";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import * as Array from "effect/Array";
import * as Option from "effect/Option";
import { FOCUS_STOP, GRID_CELL, GRID_ROW } from "../kit/FocusGroup.ts";
import { besideOf } from "./Beside.ts";
import { formatDuration } from "../view/time.ts";
import type { CatalogError } from "../catalog/CatalogError.ts";
import type { Presence } from "../view/layout.ts";
import { type QueuePlace, type TrackStatus, isInPlayer, isPlayable } from "../view/track.ts";
import { Artwork, type PictureLoading, coverTransitionStyle, flightOf } from "./Artwork.ts";
import { PressButton } from "./Control.ts";
import { Said, reason } from "./Feedback.ts";
import { AlertIcon, CheckIcon, MoreIcon, SpinnerIcon } from "./Icon.ts";
import { Record, type RecordState, SLEEVE_CLASSES } from "./Record.ts";
import type { Words } from "../words/words.ts";

// A ROW OF SONGS

// One row of a list of songs: its surface, the control that plays its track
// and the control at its end that opens the menu of what else can be done with
// it (`TrackRow`). Where a class goes by a condition, the choice is a table of
// whole lists, and a list is made of whole lists set side by side, never of
// parts of names.
//
// A row is drawn in a frame that every row of songs shares, the queue's
// among them: the row, with the line under it; its surface, which is what a
// press lights; and the control that plays, which is the whole row but its
// last place.
//
// NOTE: the row's last place is drawn by `RowMenu` (`RowMenu.ts`), which the
// row is given as its `menuControl`: the control and the menu it opens.

// THE LINE UNDER A ROW
//
// The line is the row's and not its surface's. A surface has rounded corners
// and reaches a little past the lines between the rows, so a line that ran
// up to a lit surface would meet a curve it does not follow. A lit surface
// therefore stands free: the line under its own row and the line under the
// row above it are not seen. A row is lit while it is pressed, while a
// pointer is over it, and for as long as the player holds its track.
//
// NOTE: a lit row covers the two lines with the ground's own colour, a strip
// a line high over each, drawn by what lights it: the control that plays,
// while it is pressed or a pointer is over it, and the surface, while the
// player holds its track. The row at the head of a column of a list laid out
// in columns has no line over it there, and its strip covers nothing. The
// lines were once taken away instead, by the rows round the lit one asking
// what was in them (`:has()`, eight of them on every row): Safari weighs
// such rules again for every row in the document whenever anything changes,
// and a playlist of 500 songs, kept in the document behind the page on
// screen, slowed every page after it until the app was loaded again (the
// player took a second to open over a list of twenty songs).

/** A row, with the line under it. */
export const ROW_CLASS = "border-b border-line";

/**
 * What a row's surface is lit with, and the ground its strips are in. On a
 * page it is the panel's colour, and a tile's while pressed, over the page's
 * ground; in the queue's column, whose ground is the panel's own colour, it
 * is a share of the ink's.
 */
export type SurfaceGround = "OnPage" | "OnPanel";

/** Whether the player holds the row's track: its surface is then tinted for as long as it does. */
export type SurfaceHeld = "Free" | "InPlayer";

/**
 * A row's surface: it reaches a little past the row at both ends, and is the
 * box what lights it is drawn in. The surface of the track the player holds
 * is tinted for as long as the player holds it, and covers the lines next to
 * it.
 */
export const ROW_SURFACE_CLASSES: Readonly<
  Record<SurfaceGround, Readonly<Record<SurfaceHeld, string>>>
> = {
  OnPage: {
    Free: "relative isolate -mx-2 flex items-center rounded-lg transition-[background-color] duration-150",
    InPlayer:
      "relative isolate -mx-2 flex items-center rounded-lg transition-[background-color] duration-150 bg-accent-wash after:pointer-events-none after:absolute after:inset-x-2 after:-inset-y-px after:-z-1 after:border-y after:border-canvas",
  },
  OnPanel: {
    Free: "relative isolate -mx-2 flex items-center rounded-lg transition-[background-color] duration-150",
    InPlayer:
      "relative isolate -mx-2 flex items-center rounded-lg transition-[background-color] duration-150 bg-accent-wash after:pointer-events-none after:absolute after:inset-x-2 after:-inset-y-px after:-z-1 after:border-y after:border-panel",
  },
};

// NOTE: a pointer over a row that is being pressed is still over it, so what
// a pointer lights is said not to hold during a press: the two never both
// hold, and which is written first does not matter.
/**
 * How the control that plays lights its row: under all of the surface, the
 * last control's place included (`::before`, placed by the surface), and
 * over the two lines next to it (`::after`), while it is pressed, or while a
 * pointer is over it where there is one.
 */
export const ROW_PLAY_LIT_CLASSES: Readonly<Record<SurfaceGround, string>> = {
  OnPage:
    "before:pointer-events-none before:absolute before:inset-0 before:-z-1 before:rounded-lg before:transition-[background-color] before:duration-150 active:before:bg-tile can-hover:hover:not-active:before:bg-panel after:pointer-events-none after:absolute after:inset-x-2 after:-inset-y-px after:-z-1 after:border-y after:border-canvas after:opacity-0 after:transition-opacity after:duration-150 active:after:opacity-100 can-hover:hover:after:opacity-100",
  OnPanel:
    "before:pointer-events-none before:absolute before:inset-0 before:-z-1 before:rounded-lg before:transition-[background-color] before:duration-150 active:before:bg-ink/12 hover:not-active:before:bg-ink/8 after:pointer-events-none after:absolute after:inset-x-2 after:-inset-y-px after:-z-1 after:border-y after:border-panel after:opacity-0 after:transition-opacity after:duration-150 active:after:opacity-100 can-hover:hover:after:opacity-100",
};

/**
 * The cell of a row that holds the control that plays: all of the row but
 * its last place. It takes the room the control took, and lays nothing out
 * of its own.
 */
export const ROW_CELL_CLASS = "flex min-w-0 flex-1";

/** What a row shows, laid out: the whole row but its last place. */
const ROW_BODY_CLASS = "flex min-w-0 flex-1 items-center";

/**
 * The control that plays a row's track. It has no colour of its own: a
 * press, or a pointer over it, lights the row's whole surface, the last
 * control's place included, so the row answers as one piece.
 */
export const ROW_PLAY_CLASS =
  "flex min-w-0 flex-1 items-center cursor-pointer rounded-lg select-none focus-ring-inset";

/** What marks the control that plays, on the control: the row's line and its surface are lit by it. */
export const ROW_PLAY_ATTRIBUTES: Readonly<Record<string, string>> = { "data-row-play": "" };

/** A press held on a row is a press, not the start of picking out its words. */
export const ROW_TOUCH_CLASS = "touch-manipulation [-webkit-touch-callout:none]";

const THUMBNAIL_CLASS = "w-11 shrink-0 relative";

/** That a track is explicit: a mark beside its title, and the word for whoever cannot see it. */
export const ExplicitMarker = <M>(h: Html.H<M>, words: Words) =>
  h.span
    .class("ml-2 inline-flex shrink-0 items-center")
    .children(
      h.span
        .attr("aria-hidden", "true")
        .class("rounded-sm bg-muted px-1 text-10 leading-4 font-bold text-canvas")
        .children("E"),
      h.span.class("sr-only").children(words.row.explicit),
    );

// WHAT A ROW HAS TO SAY OF THE PAGES IT LEADS TO

/**
 * What a row has to say about opening one of the pages it leads to: its
 * track's, or the album's. It is read from what the catalog said of that
 * page, so a row is in one state at a time for each: it cannot be loading
 * and failed at once. A page held, or one being refreshed behind itself,
 * opens at once: its row is a plain row.
 */
export type RowPage =
  | Readonly<{ _tag: "Openable" }>
  | Readonly<{ _tag: "Opening" }>
  | Readonly<{ _tag: "Failed"; error: CatalogError }>
  | Readonly<{ _tag: "NotAvailable" }>;

export const OPENABLE: RowPage = { _tag: "Openable" };

/**
 * What a row has to say of the two pages its menu leads to. What is said of
 * the album is said by one row, the one it was asked from: an album can be
 * on every row of a list, and only one of them was used. That the catalog
 * does not have the album is true of them all: the row that asked says so,
 * and the others do not offer it (`isAlbumOffered`).
 */
export type RowPages = Readonly<{ song: RowPage; album: RowPage; isAlbumOffered: boolean }>;

/** A row that has asked for neither of its pages. */
export const AT_REST: RowPages = { song: OPENABLE, album: OPENABLE, isAlbumOffered: true };

export const isOpening = (pages: RowPages): boolean =>
  pages.song._tag === "Opening" || pages.album._tag === "Opening";

/** A page that would not open, or that the catalog does not have: the row has something to answer for. */
const isAmiss = (page: RowPage): boolean => page._tag === "Failed" || page._tag === "NotAvailable";

export const hasSomethingAmiss = (pages: RowPages): boolean =>
  isAmiss(pages.song) || isAmiss(pages.album);

/** A page the row asked for could not be asked: its thumbnail's record breaks. */
const hasFailed = (pages: RowPages): boolean =>
  pages.song._tag === "Failed" || pages.album._tag === "Failed";

// THE MARK OF THE TRACK THE PLAYER HOLDS

/**
 * Where the mark of the track the player holds is drawn: over the track's
 * cover, dark under white bars, or over the row's number where a list has no
 * covers (an album's), in the accent's colours.
 */
type MarkPlace = "OverCover" | "OverNumber";

// NOTE: the mark comes over the cover, or the row's number, out of nothing.
const MARK_CLASS =
  "motion-safe:transition-opacity motion-safe:duration-150 motion-safe:ease-[ease-out] motion-safe:starting:opacity-0";

// THE SPINNER AND THE BARS
//
// Both are in the mark whatever it shows, one over the other, and the one
// that is not shown is small and clear: the spinner draws in as the bars
// come out of where it was, so the one turns into the other. The one that
// goes is gone sooner than the other is whole, and is taken out of the
// picture only once it is clear.
const MARK_PIECE_CLASS =
  "col-start-1 row-start-1 motion-safe:transition-[opacity,scale,visibility]";

// NOTE: each is a whole way of moving, the one that comes and the one that
// goes: its times and its curves, for the three things that change. The one
// that goes is quicker, and is hidden only once it is small and clear.
export const MARK_PIECES = {
  Shown:
    "motion-safe:duration-[160ms,240ms,0s] motion-safe:ease-[ease-out,var(--ease-settle),ease]",
  Gone: "invisible scale-[0.4] opacity-0 motion-safe:delay-[0s,0s,160ms] motion-safe:duration-[110ms,160ms,0s] motion-safe:ease-[ease-in,ease-in,ease]",
} as const;

type MarkLook = Readonly<{
  sounding: string;
  failed: string;
  failedIcon: string;
  bar: string;
  spinner: string;
  spinnerIcon: string;
}>;

const MARK_LOOKS: Readonly<Record<MarkPlace, MarkLook>> = {
  OverCover: {
    sounding: "absolute inset-0 grid items-end justify-items-center rounded-lg bg-shade/50 pb-3.5",
    failed: "absolute inset-0 grid place-items-center rounded-lg bg-shade/55",
    failedIcon: "size-5 text-on-night",
    bar: "w-0.5 origin-bottom rounded-full bg-on-night",
    spinner: "mb-[-0.125rem] flex",
    spinnerIcon: "size-5 animate-spin text-on-night motion-reduce:animate-pulse",
  },
  // NOTE: a little taller than the number it stands over, which is one line
  // of small figures: the bars need the room.
  OverNumber: {
    sounding:
      "absolute inset-x-0 -inset-y-[0.15rem] grid items-center justify-items-center rounded-lg bg-accent-wash",
    failed: "absolute inset-x-0 -inset-y-[0.15rem] grid place-items-center rounded-lg bg-canvas",
    failedIcon: "size-5 text-danger",
    bar: "w-0.5 origin-bottom rounded-full bg-accent",
    spinner: "flex",
    spinnerIcon: "size-5 animate-spin text-accent motion-reduce:animate-pulse",
  },
};

/** The statuses the bars are drawn for: the player holds the track, and it has not failed. */
type BarStatus = Exclude<TrackStatus, "Elsewhere" | "Chosen" | "Failed">;

/** How a bar stands: tall and moving while the engine says it sounds, low while it does not, and pulsing while it waits for data. */
const BAR_CLASSES: Readonly<Record<BarStatus, string>> = {
  Starting: "h-1",
  Sounding: "h-3.5 animate-equalize motion-reduce:animate-none",
  Waiting: "h-1 animate-pulse motion-reduce:animate-none",
  Paused: "h-1",
  Stopped: "h-1",
};

/** Each bar's start in the one movement they share, so that the three never move as one. */
const BAR_DELAYS: ReadonlyArray<string | undefined> = [
  "[animation-delay:-600ms]",
  "[animation-delay:-300ms]",
  undefined,
];

/**
 * The mark of the track the player holds. The bars move while the engine
 * says it sounds and lie low while it does not; a start slow enough to
 * mention turns a spinner instead. Under reduced motion the bars keep still,
 * tall for sound and low for silence.
 *
 * The spinner and the bars are both in the mark whatever it shows, one over
 * the other, and the one that is not shown is drawn small and clear
 * (`MARK_PIECE_CLASS`). So a start that was slow turns into sound where it
 * stands, the spinner drawing in as the bars come out of it, and is not one
 * picture taken away and another put in its place.
 */
const NowPlayingMark = <M>(h: Html.H<M>, status: TrackStatus, place: MarkPlace) => {
  if (status === "Elsewhere" || status === "Chosen") {
    return undefined;
  }
  const look = MARK_LOOKS[place];
  // NOTE: a song that could not be played says so where it would have shown
  // that it sounds, and the row stays the height it was: words under the
  // row made it a row of three lines among rows of two.
  if (status === "Failed") {
    return h.span
      .attrs({ "aria-hidden": "true", "data-now-playing": "Failed" })
      .class(MARK_CLASS, look.failed)
      .children(AlertIcon(h, look.failedIcon));
  }
  const isStarting = status === "Starting";

  return h.span
    .attrs({ "aria-hidden": "true", "data-now-playing": status })
    .class(MARK_CLASS, look.sounding)
    .children(
      h.span
        .class(MARK_PIECE_CLASS, look.spinner, isStarting ? MARK_PIECES.Shown : MARK_PIECES.Gone)
        .children(SpinnerIcon(h, look.spinnerIcon)),
      h.span
        .class(
          MARK_PIECE_CLASS,
          "flex h-3.5 items-end gap-0.5",
          isStarting ? MARK_PIECES.Gone : MARK_PIECES.Shown,
        )
        .children(BAR_DELAYS.map((delay) => h.span.class(look.bar, delay, BAR_CLASSES[status]))),
    );
};

// THE ROW

/**
 * What a row leads with. A list with covers has each track's thumbnail, and
 * before it the track's place when the list is a chart; a list of one
 * album's songs has no covers to tell them by, and leads with the track's
 * number, set close, with the mark of the track the player holds over it.
 */
export type RowLead = "Cover" | "Number";

/** How far a row's parts stand from its edges, and how tall it is at the least. */
const ROW_DENSITY_CLASS: Readonly<Record<RowLead, string>> = {
  Cover: "py-2.5 pl-2",
  Number: "min-h-13 py-2.5 pl-2",
};

/**
 * When what a row shows is worked out: always, or only once it comes near
 * the screen (`content-visibility: auto`). A long list (`LONG_LIST`) is drawn
 * only where it is seen, and each row stands meanwhile at its own height, so
 * that the list is as long as it will be and a scroll put back lands where it
 * was; once drawn, it stands at the height it had. A shorter list is always
 * drawn whole, as is a row whose record is out to break, which reaches past
 * the row's thumbnail.
 */
export type RowDrawn = "Always" | "WhenNear";

/** How many songs a list has for its rows to be drawn only where they are seen. */
export const LONG_LIST = 50;

// NOTE: on what the row shows, and not on the row: what is not worked out is
// also cut at its edges, and the row's surface and what lights it reach past
// the row on purpose. It is cut at the edges even once worked out, and the
// glyphs it holds are placed a fraction of a pixel apart from where they were,
// which is why a short list, whose cost is nothing, is left as it was drawn.
// A cover is 44 px; a number and the words are less than what a numbered row
// is at the least, which then decides its height. It stretches to the row's
// height, so that what it shows is centred in the row as it always was.
/** What a row shows, set close: its number or its cover, its words and its length. */
const ROW_CONTENT_CLASSES: Readonly<Record<RowLead, Readonly<Record<RowDrawn, string>>>> = {
  Cover: {
    Always: "flex min-w-0 flex-1 items-center gap-4 self-stretch",
    WhenNear:
      "flex min-w-0 flex-1 items-center gap-4 self-stretch [content-visibility:auto] [contain-intrinsic-block-size:auto_2.75rem]",
  },
  Number: {
    Always: "flex min-w-0 flex-1 items-center gap-3 self-stretch",
    WhenNear:
      "flex min-w-0 flex-1 items-center gap-3 self-stretch [content-visibility:auto] [contain-intrinsic-block-size:auto_2rem]",
  },
};

/** When a row's content is worked out: near the screen in a long list, unless its record is out. */
const drawnOf = (row: TrackRowOf, says: RowSays): RowDrawn =>
  row.isInLongList && !hasFailed(says.pages) ? "WhenNear" : "Always";

const ROW_SURFACE_HEIGHT_CLASS: Readonly<Record<RowLead, string | undefined>> = {
  Cover: undefined,
  Number: "min-h-13",
};

/**
 * How many figures the longest place in a list takes, which every row's place
 * is as wide as, so that the titles of a list stand in one column: a list of
 * 1,284 songs ran its places from 100 on into the titles.
 */
export type Figures = "Two" | "Three" | "Four";

export const figuresOf = (count: number): Figures =>
  count < 100 ? "Two" : count < 1000 ? "Three" : "Four";

const POSITION_CLASS: Readonly<Record<RowLead, Readonly<Record<Figures, string>>>> = {
  Cover: {
    Two: "relative w-6 shrink-0 text-right text-sm text-muted tabular-nums",
    Three: "relative w-7.5 shrink-0 text-right text-sm text-muted tabular-nums",
    Four: "relative w-9.5 shrink-0 text-right text-sm text-muted tabular-nums",
  },
  Number: {
    Two: "relative w-5.5 shrink-0 text-left text-13 leading-(--text-sm--line-height) text-muted tabular-nums",
    Three:
      "relative w-7 shrink-0 text-left text-13 leading-(--text-sm--line-height) text-muted tabular-nums",
    Four: "relative w-9 shrink-0 text-left text-13 leading-(--text-sm--line-height) text-muted tabular-nums",
  },
};

/** How a row's title is set: in the accent while the player holds its track, fainter when it has nothing to play. */
type TitleLook = "Plain" | "InPlayer" | "Silent";

const TITLE_CLASSES: Readonly<Record<TitleLook, string>> = {
  Plain: "flex items-center font-medium",
  InPlayer: "flex items-center font-medium text-accent",
  Silent: "flex items-center font-medium text-muted",
};

const titleLookOf = (track: TrackSummary, status: TrackStatus): TitleLook => {
  if (!isPlayable(track)) {
    return "Silent";
  }
  return isInPlayer(status) ? "InPlayer" : "Plain";
};

/**
 * One row of a list: its track, and what the list says of it. `maybePosition`
 * is the row's place where the list numbers its rows, a chart's or an
 * album's; `isColumnHead` is whether the row stands at the head of a column
 * of a list laid out in columns; `isInLongList` whether its list is long
 * enough for its rows to be drawn only where they are seen (`LONG_LIST`).
 */
export type TrackRowOf = Readonly<{
  track: TrackSummary;
  maybePosition: Option.Option<number>;
  /** How many figures the longest place in the row's list takes. */
  figures: Figures;
  lead: RowLead;
  loading: PictureLoading;
  isColumnHead: boolean;
  isInLongList: boolean;
}>;

/**
 * What a row is drawn from beside its track, as values: what the player is
 * doing with the track, whether the page the list is on is the one on
 * screen, the artist of the album the list is (whose name the rows then
 * leave out), what the row has to say of the pages it leads to, and whether
 * its track has just been queued.
 */
export type RowSays = Readonly<{
  status: TrackStatus;
  presence: Presence;
  albumArtistId?: ArtistId | undefined;
  pages: RowPages;
  maybeQueued: Option.Option<QueuePlace>;
}>;

/**
 * A row's thumbnail is a sleeve with a record behind it, as a tile's picture
 * is, but its record only comes out to break: when the page the row asked
 * for, its song's or its album's, could not be asked. Opening, the row's
 * control says so, as it says the rest.
 */
const Thumbnail = <M>(h: Html.H<M>, row: TrackRowOf, says: RowSays) => {
  const record: RecordState = hasFailed(says.pages) ? "Broken" : "Behind";
  const flight = coverTransitionStyle(row.track.id, {
    presence: says.presence,
    isInPlayer: isInPlayer(says.status),
  });
  return h.div.class(THUMBNAIL_CLASS).children(
    Record(h, record, "Thumbnail"),
    h.div
      .attrs({ "data-cover": "", "data-flight": flightOf(flight) })
      .class(SLEEVE_CLASSES.Thumbnail[record])
      .style(flight)
      .children(
        Artwork(h, {
          maybeArtwork: Option.fromNullishOr(row.track.album.cover),
          shape: "Square",
          size: "small",
          loading: row.loading,
        }),
        NowPlayingMark(h, says.status, "OverCover"),
      ),
  );
};

/**
 * What every row shows, whatever can be done with it. A track with nothing
 * to play says so where its length would be, and is drawn fainter: a length
 * is of no use for what cannot be played, and the row stays two lines.
 */
const RowContent = <M>(h: Html.H<M>, words: Words, row: TrackRowOf, says: RowSays) => {
  const { track, lead } = row;
  return [
    Option.match(row.maybePosition, {
      onNone: () => undefined,
      // Hidden from assistive technology: the ordered list already says the position.
      onSome: (position) =>
        h.span
          .attr("aria-hidden", "true")
          .class(POSITION_CLASS[lead][row.figures])
          .children(
            lead === "Number"
              ? [String(position).padStart(2, "0"), NowPlayingMark(h, says.status, "OverNumber")]
              : [position.toString()],
          ),
    }),
    lead === "Number" ? undefined : Thumbnail(h, row, says),
    h.div
      .class("min-w-0 flex-1 text-left")
      .children(
        h.p
          .class(TITLE_CLASSES[titleLookOf(track, says.status)])
          .children(
            h.span.class("truncate").children(track.title),
            track.explicit ? ExplicitMarker(h, words) : undefined,
          ),
        says.albumArtistId === track.artist.id
          ? undefined
          : h.p.class("truncate text-sm text-muted").children(track.artist.name),
      ),
    isPlayable(track)
      ? h.span
          .class("flex min-w-10 shrink-0 justify-end text-sm text-muted tabular-nums")
          .children(formatDuration(track.durationSeconds))
      : h.span
          .attr("data-silent", "")
          .class("shrink-0 text-xs font-medium text-muted")
          .children(words.row.noAudio),
  ];
};

/**
 * What the row's control is called. The name replaces what the row shows, so
 * it carries all of it: what a press does, the track, whether it is
 * explicit, who it is by and how long it is.
 */
const rowLabel = (words: Words, track: TrackSummary, status: TrackStatus): string =>
  words.row.label({
    isSounding: status === "Sounding" || status === "Waiting",
    title: track.title,
    isExplicit: track.explicit,
    artist: track.artist.name,
    length: formatDuration(track.durationSeconds),
  });

/**
 * Pressing a row plays its track, and the whole row but its last control is
 * the target. For the track the player holds, the row is that track's own
 * control: a press stops the sound or brings it back. The control has no
 * colour of its own: a press, or a pointer over it, lights the whole row,
 * the last control's place included, so the row answers as one piece.
 */
const PlayRow = <M>(h: Html.H<M>, words: Words, row: TrackRowOf, says: RowSays, onPlay: M) =>
  PressButton(h, onPlay)
    .attrs({
      "aria-label": rowLabel(words, row.track, says.status),
      ...(isInPlayer(says.status) ? { "aria-current": "true" } : {}),
      "aria-busy": says.status === "Starting" ? "true" : "false",
      ...ROW_PLAY_ATTRIBUTES,
      ...FOCUS_STOP,
      ...besideOf("Menu"),
    })
    .class(
      ROW_PLAY_CLASS,
      ROW_PLAY_LIT_CLASSES.OnPage,
      ROW_TOUCH_CLASS,
      ROW_DENSITY_CLASS[row.lead],
    )
    .children(
      h.span
        .class(ROW_CONTENT_CLASSES[row.lead][drawnOf(row, says)])
        .children(RowContent(h, words, row, says)),
    );

/** A track with nothing to play: the row is there to be read, and is not a control. */
const SilentRow = <M>(h: Html.H<M>, words: Words, row: TrackRowOf, says: RowSays) =>
  h.div
    .class(ROW_BODY_CLASS, ROW_DENSITY_CLASS[row.lead])
    .children(
      h.span
        .class(ROW_CONTENT_CLASSES[row.lead][drawnOf(row, says)])
        .children(RowContent(h, words, row, { ...says, status: "Elsewhere" })),
    );

/**
 * What a row has to say in words, for assistive technology: what is shown of
 * it is a mark, a spinner or a tick in the row itself, and the words of it
 * are in the row's menu.
 */
const sentences = (words: Words, track: TrackSummary, says: RowSays): ReadonlyArray<string> =>
  Array.getSomes([
    Option.liftPredicate(words.row.silent, () => !isPlayable(track)),
    Option.liftPredicate(words.row.notPlayed, () => says.status === "Failed"),
    pageSentence(words, says.pages.song, words.row.song),
    pageSentence(words, says.pages.album, words.row.album),
    Option.map(says.maybeQueued, (place) => words.row.queued[place]),
  ]);

const pageSentence = (
  words: Words,
  page: RowPage,
  of: Readonly<{ opening: string; failed: string; notAvailable: string }>,
): Option.Option<string> => {
  switch (page._tag) {
    case "Openable":
      return Option.none();
    case "Opening":
      return Option.some(of.opening);
    case "Failed":
      return Option.some(`${of.failed} ${reason(words, page.error)}`);
    case "NotAvailable":
      return Option.some(of.notAvailable);
  }
};

/**
 * A row: its surface, with the control that plays and the control that
 * opens the menu, and under it what the row has to say. The surface of the
 * track the player holds is tinted from the tap on, before the engine has
 * said anything: that is how it shows it was chosen.
 *
 * Where a row says what became of its track, to assistive technology (that
 * its page or its album's is opening, that it failed to open, that the track
 * or the album is gone, that it has nothing to play, that it could not be
 * played, or that it was queued), is a status: said politely when it
 * changes, without taking the focus, and taking no room.
 */
export const TrackRow = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  words: Words,
  options: Readonly<{
    row: TrackRowOf;
    says: RowSays;
    /** What a press of the row says: play its track, or stop or bring back the sound of the one the player holds. */
    onPlay: M;
    /** What stands in the row's last place: the way to its menu (`RowMenu`). */
    menuControl: C;
  }>,
) => {
  const { row, says } = options;
  const { track } = row;
  const held: SurfaceHeld = isInPlayer(says.status) ? "InPlayer" : "Free";

  // NOTE: a row of its list's grid, of two cells: the control that plays,
  // with what the row has to say, and the menu's (`RowMenu`, which is its
  // own cell).
  return h.li
    .key(track.id)
    .attrs({ ...GRID_ROW, ...(row.isColumnHead ? { "data-column-head": "" } : {}) })
    .class(ROW_CLASS)
    .children(
      h.div
        .attrs({
          "data-track": track.id,
          ...(held === "InPlayer" ? { "data-in-player": "" } : {}),
        })
        .class(ROW_SURFACE_CLASSES.OnPage[held], ROW_SURFACE_HEIGHT_CLASS[row.lead])
        .children(
          h.div
            .attrs(GRID_CELL)
            .class(ROW_CELL_CLASS)
            .children(
              isPlayable(track)
                ? PlayRow(h, words, row, says, options.onPlay)
                : SilentRow(h, words, row, says),
              Said(h, Array.join(sentences(words, track, says), " ")),
            ),
          options.menuControl,
        ),
    );
};

/** A row as `TrackRow` draws it: an item that a long list can place (`VirtualList`). */
export type TrackRowElement<M> = ReturnType<typeof TrackRow<M, View.Children<M, never>>>;

// THE ROW'S LAST CONTROL

/**
 * What the row's last control shows. It answers at once what was chosen
 * from its menu: a spinner while the page chosen is on its way, since the
 * URL does not move until the page takes the screen; a tick for a moment
 * when the track was queued; and a mark, in the colour of what went wrong,
 * for a page that would not open or is not to be had. The menu it opens says
 * which, and is the way to try again.
 */
// NOTE: the mark stands in the row's last place and not under the row. What
// a row had to say was once a line of its own under it, with its own "Try
// again": a row of three lines among rows of two, and wider than the row
// where the words were long.
export const MoreContent = <M>(h: Html.H<M>, says: RowSays, isMenuOpen: boolean) => {
  // An open menu says it itself, on the item that was chosen.
  if (isOpening(says.pages) && !isMenuOpen) {
    return SpinnerIcon(h, "size-5 animate-spin motion-reduce:animate-pulse");
  }
  if (Option.isSome(says.maybeQueued)) {
    return CheckIcon(h, "size-5 text-accent motion-safe:animate-tick-comes keyboard:animate-none");
  }
  return hasSomethingAmiss(says.pages) ? AlertIcon(h, "size-5 text-danger") : MoreIcon(h, "size-5");
};
