import { TrackId, TrackSummary } from "@bafle/domain/Catalog/Track";
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import { PressButton } from "../components/Control.ts";
import { GripIcon } from "../components/Icon.ts";
import {
  ROW_CLASSES,
  ROW_PLAY_ATTRIBUTES,
  ROW_PLAY_CLASS,
  ROW_SURFACE_CLASSES,
  ROW_TOUCH_CLASS,
} from "../components/TrackRow.ts";

// THE QUEUE

// The songs to come, on a face of the expanded player: the Foldkit app's
// (`src/player/queue/view.ts`). A row is a list's row, and plays its song.
// The order is the player's.
//
// NOTE: each row ends in the handle its song is taken up by. Carrying it, or
// moving it with the keys, and the queue's column on a desktop's screen come
// with step 17 of the move: until then a handle is drawn, named for what it
// will do, and is out of the order of focus.

/** What plays next, in a line: the song and who it is by, or that there is none. */
export const nextLine = (next: TrackSummary | null): string =>
  next === null ? "No upcoming songs" : `${next.title} · ${next.artist.name}`;

/** A song's place in all that is played: the current one's, and on from there. */
const placeLabel = (place: number): string => String(place).padStart(2, "0");

/** A row of the queue: its song, where it stands among those to come, and what it is known by. */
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

const QueueProps = Schema.Struct({
  /** The songs to come. */
  later: Schema.Array(TrackSummary),
  /** The place the first of them has in all that is played. */
  firstPlace: Schema.Int,
});

const QueueMessage = UiSchema.TaggedEnum({
  ClickedSong: { index: Schema.Int, trackId: TrackId },
});
type QueueMessage = typeof QueueMessage.Type;

export const QueueEvents = UiSchema.TaggedEnum({
  /** A song was chosen, by its place among those to come. */
  Picked: { index: Schema.Int, trackId: TrackId },
});

/** A song of those to come: its place in all that is played, its title, large, and its handle. */
const Row = (h: Html.H<QueueMessage>, { track, index, rowId }: QueueRow, place: number) =>
  h.li
    .key(rowId)
    .class(ROW_CLASSES.InColumn)
    .children(
      h.div.class(ROW_SURFACE_CLASSES.OnPage.Free, "min-h-14.25 px-2").children(
        PressButton(h, QueueMessage.ClickedSong({ index, trackId: track.id }))
          .attrs({
            "aria-label": `Play: ${track.title} by ${track.artist.name}`,
            ...ROW_PLAY_ATTRIBUTES,
          })
          .class(ROW_PLAY_CLASS, ROW_TOUCH_CLASS, "-ml-2 min-h-14.25 gap-3.5 pl-2")
          .children(
            h.span
              .attr("aria-hidden", "true")
              .class("w-5.25 shrink-0 text-left text-13 text-muted tabular-nums")
              .children(placeLabel(place)),
            h.span
              .class("min-w-0 flex-1 truncate text-left text-lg font-demi tracking-[-0.03em]")
              .children(track.title),
          ),
        h.span
          .attrs({ role: "button", "aria-label": `Move: ${track.title}` })
          .class(
            "flex flex-none cursor-grab items-center justify-center rounded-lg text-muted focus-ring-inset active:cursor-grabbing active:text-ink -mr-2 h-14.25 w-11",
          )
          .children(GripIcon(h, "size-6")),
      ),
    );

/**
 * The songs to come, each with its place in all that is played.
 *
 * NOTE: a component of its own, drawn again only when what it lists changes,
 * and not on every second of progress as the player's sheet is.
 */
export const Queue = Html.component({
  name: "Queue",
  props: QueueProps,
  model: Schema.Struct({}),
  message: QueueMessage,
  events: QueueEvents,
  restore: false,
}).make({
  init: () => ({}),
  update: {
    ClickedSong: ($, picked) =>
      $.emit(QueueEvents.Picked({ index: picked.index, trackId: picked.trackId })),
  },
  view: (h) => {
    const { later, firstPlace } = h.props;
    return later.length === 0
      ? h.p.key("none").class("mt-3 text-sm text-muted").children("No upcoming songs.")
      : h.ol
          .key("songs")
          .attr("aria-label", "Upcoming songs")
          .class("mt-2")
          .children(rowsOf(later).map((row) => Row(h, row, firstPlace + row.index)));
  },
});
