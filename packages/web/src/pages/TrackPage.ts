import { type Track, TrackId, TrackSummary } from "@bafle/domain/Catalog/Track";
import { Component, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Cover } from "../components/Artwork.ts";
import { FOLDING_LINE_CLASS, FoldingPill, FoldingWords, Pill } from "../components/Control.ts";
import { SongCredits } from "../components/SongCredits.ts";
import { Said } from "../components/Feedback.ts";
import { CheckIcon, PauseIcon, PlayIcon, RetryIcon, SpinnerIcon } from "../components/Icon.ts";
import { type ActionLook, actionLookOf } from "../components/Menu.ts";
import {
  type DetailKind,
  DetailPage,
  type DetailResult,
  PAGE_TITLE_CLASS,
  detailTitleOf,
  kindOf,
  pageTitleIdOf,
} from "../components/Page.ts";
import { ExplicitMarker } from "../components/TrackRow.ts";
import { PlayerProvider, PlayerProviderMessage } from "../player/PlayerProvider.ts";
import { TrackDetail } from "../queries/TrackDetail.ts";
import { PAGE_IDS } from "../view/documentIds.ts";
import { Presence } from "../view/layout.ts";
import { QueuePlace, type TrackStatus, isInPlayer, isPlayable } from "../view/track.ts";
import { askedUnlessRefusedAt, titleOnScreen } from "./detail.ts";
import { ROW_EVENTS, ROW_REQUESTS, trackStatusOf } from "./rows.ts";
import { Refusal, shownResult } from "./section.ts";
import { Language } from "../words/languages.ts";
import { type Words, wordsOf } from "../words/words.ts";

// A TRACK

// A track's own page (`/track/:trackId`), the plain one: its cover beside its
// title, its album, its Play control, who is credited on it and what the
// catalog knows of it. A component that watches its own query entry
// (`TrackDetail`), drawn only while it is on screen, and kept behind no page
// reached from it.
//
// Its Play control is the track's own while the player holds it, and beside
// it, once something else plays, are the two ways to queue the track ("How
// it looks" 12). A press of any of them is sent to the player.

const kindIn = (words: Words): DetailKind => kindOf(words, "Track", PAGE_IDS.Track);

/** What the page is called: the song's title once the catalog has told it. */
export const titleOf = (words: Words, track: DetailResult<Track>): string =>
  detailTitleOf(kindIn(words), track, (found) => found.title);

/** The cover beside the rest where the page has the room, above it where it has not. */
// NOTE: the room is the page's own, not the screen's (`@container` on what
// holds this): on a desktop's screen the queue opens beside the page and
// takes room from it, and a rule that went by the screen would lay the page
// out for a width it no longer has, the words in what the cover left.
const LAYOUT_CLASS =
  "grid max-w-5xl gap-6 @xl:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] @xl:gap-10 @[44rem]:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]";

const COVER_COLUMN_CLASS = "mx-auto w-full max-w-sm @xl:max-w-none";

const BLOCK_CLASS = "animate-pulse bg-tile motion-reduce:animate-none";

const TrackPageProps = Schema.Struct({
  trackId: TrackId,
  presence: Presence,
  /** Why the catalog could not be asked for the page, while it holds nothing and is not asked again. */
  refusal: Refusal,
  /** Where the track has just been put in the queue from here, while the page shows it. */
  queued: Schema.NullOr(QueuePlace),
  /** The language the app speaks: the shell's to say, as every page of one thing is told it (`DETAIL_PROPS`). */
  language: Schema.optionalKey(Language),
});

const TrackPageMessage = UiSchema.TaggedEnum({
  ClickedPlay: { track: TrackSummary },
  ClickedQueueTrack: { track: TrackSummary, place: QueuePlace },
  ClickedTryAgain: {},
});
type TrackPageMessage = typeof TrackPageMessage.Type;

export const TrackPageEvents = UiSchema.TaggedEnum({
  /** The track was sent to the player's queue: the page's control says so for a moment. */
  QueuedTrack: ROW_EVENTS.QueuedTrack,
  /** The page could not be asked, and the listener pressed "Try again". */
  RequestedTryAgain: {},
});

/** The page before the catalog has answered: a block for the cover, lines for the title and the facts. */
const Placeholder = <M>(h: Html.H<M>) =>
  h.div
    .attr("aria-hidden", "true")
    .class(LAYOUT_CLASS)
    .children(
      h.div
        .class(COVER_COLUMN_CLASS)
        .children(h.div.class(BLOCK_CLASS, "aspect-square rounded-2xl")),
      h.div.children(
        h.div.class(BLOCK_CLASS, "h-9 w-4/5 rounded"),
        h.div.class(BLOCK_CLASS, "mt-3 h-6 w-2/5 rounded"),
        h.div
          .class("mt-6 flex items-center gap-3")
          .children(
            h.div.class(BLOCK_CLASS, "size-10 rounded-full"),
            h.div.class(BLOCK_CLASS, "h-4 w-32 rounded"),
          ),
        h.div.class(BLOCK_CLASS, "mt-8 h-4 w-40 rounded"),
        h.div.class(BLOCK_CLASS, "mt-3 h-4 w-52 rounded"),
        h.div.class(BLOCK_CLASS, "mt-3 h-4 w-36 rounded"),
      ),
    );

/** What of a track a row would show: what the player is handed. */
const summaryOf = (track: Track): TrackSummary => ({
  id: track.id,
  title: track.title,
  artist: track.artist,
  album: track.album,
  durationSeconds: track.durationSeconds,
  previewUrl: track.previewUrl,
  explicit: track.explicit,
});

/** What the page's control shows: what a press will do, and a spinner while a start is slow. */
type PlayFace = Readonly<{ words: string; icon: typeof PlayIcon; iconClass: string }>;

const playFaceOf = (words: Words, status: TrackStatus): PlayFace => {
  switch (status) {
    case "Sounding":
    case "Waiting":
      return { words: words.track.pause, icon: PauseIcon, iconClass: "size-5" };
    case "Starting":
      return {
        words: words.track.starting,
        icon: SpinnerIcon,
        iconClass: "size-5 animate-spin motion-reduce:animate-pulse",
      };
    case "Failed":
      return { words: words.tryAgain, icon: RetryIcon, iconClass: "size-5" };
    default:
      return { words: words.track.play, icon: PlayIcon, iconClass: "size-5" };
  }
};

const QUEUE_ACTIONS = { Next: "PlayNext", Last: "AddToQueue" } as const;

/** What each way to queue the track is called, as a row's menu calls it, and what it says once done. */
const queueLookOf = (words: Words, place: QueuePlace): ActionLook & Readonly<{ done: string }> => ({
  ...actionLookOf(words, QUEUE_ACTIONS[place]),
  done: words.track.queued[place],
});

/**
 * One of the page's two ways to put its track in the queue: right after the
 * current track, or after all the rest. It is what a row's menu offers for
 * its track. Pressed, it shows for a moment that it was done.
 */
const QueueControl = (
  h: Html.H<TrackPageMessage>,
  words: Words,
  track: Track,
  place: QueuePlace,
  queued: QueuePlace | null,
) => {
  const look = queueLookOf(words, place);
  return (
    Pill(h, {
      look: "Outlined",
      size: "Tall",
      onPress: TrackPageMessage.ClickedQueueTrack({ track: summaryOf(track), place }),
    })
      .key(place)
      .attr("aria-label", `${look.label}: ${track.title}`)
      // NOTE: done, its mark is a tick and its words stay: words that grew
      // ("Added to the queue") made the pill wider for that moment, and on a
      // phone pushed it off the line. What was done is said in words to
      // assistive technology (`Said`, below).
      .children(
        queued === place
          ? CheckIcon(h, "size-5 text-accent motion-safe:animate-tick-comes keyboard:animate-none")
          : look.icon(h, "size-5 text-muted"),
        look.label,
      )
  );
};

/** What the player does with the page's track, and whether it can be, or has just been, put in the queue. */
type Playing = Readonly<{
  status: TrackStatus;
  canQueue: boolean;
  queued: QueuePlace | null;
}>;

/**
 * The line the page's controls stand in, and the two ways to the queue
 * within it: set close where the line is short, on a phone's screen, where
 * the three share its width.
 */
const CONTROLS_CLASS = "flex flex-wrap items-center gap-x-2 gap-y-3 @md/line:gap-x-4";

/**
 * The page's own control for its track. While the player holds the track it
 * is that track's control: it shows what the player is doing and a press
 * stops the sound or brings it back. Beside it, once something else is
 * playing, are the two ways to put the track in the queue. A track with
 * nothing to play has no control, and the page says why.
 */
const PlayControl = (
  h: Html.H<TrackPageMessage>,
  words: Words,
  track: Track,
  { status, canQueue, queued }: Playing,
) => {
  if (!isPlayable(track)) {
    return h.p.class("mt-6 text-sm text-muted").children(words.row.silent);
  }
  const face = playFaceOf(words, status);
  const isQueueOffered = canQueue && !isInPlayer(status);

  const label = `${face.words}: ${track.title}`;
  const onPress = TrackPageMessage.ClickedPlay({ track: summaryOf(track) });
  const busy = status === "Starting" ? "true" : "false";

  // NOTE: with the two ways to the queue beside it, the control that plays
  // folds to its mark where the line is short: with its word, the three did
  // not fit on a phone's line, and one was left under the others. By itself
  // it always has the room, and is whole. The two are one piece beside it:
  // on a screen too narrow even so, they go under it together.
  return h.div.class("mt-6", FOLDING_LINE_CLASS).children(
    h.div.class(CONTROLS_CLASS).children(
      isQueueOffered
        ? FoldingPill(h, { label, onPress })
            .key("play")
            .attr("aria-busy", busy)
            .children(face.icon(h, face.iconClass), FoldingWords(h, face.words))
        : Pill(h, { look: "Filled", size: "Tall", onPress })
            .key("play")
            .attrs({ "aria-label": label, "aria-busy": busy })
            .children(face.icon(h, face.iconClass), face.words),
      isQueueOffered
        ? h.div
            .key("queue")
            .class(CONTROLS_CLASS)
            .children(
              QueueControl(h, words, track, "Next", queued),
              QueueControl(h, words, track, "Last", queued),
            )
        : undefined,
      status === "Failed"
        ? h.p.key("failed").class("text-sm text-muted").children(words.row.notPlayed)
        : undefined,
      // Said to assistive technology: the control's own words change, and a
      // change of name is not always read out.
      Said(h, queued === null ? "" : `${words.track.queued[queued]}.`).key("said"),
    ),
  );
};

const Found = (h: Html.H<TrackPageMessage>, words: Words, track: Track, playing: Playing) =>
  h.div.class(LAYOUT_CLASS).children(
    h.div.class(COVER_COLUMN_CLASS).children(
      Cover(h, {
        trackId: track.id,
        maybeArtwork: Option.fromNullishOr(track.album.cover),
        isInPlayer: isInPlayer(playing.status),
      }),
    ),
    h.div.class("min-w-0").children(
      h.h1
        .attr("id", pageTitleIdOf(PAGE_IDS.Track))
        .class(PAGE_TITLE_CLASS)
        .children(track.title, track.explicit ? ExplicitMarker(h, words) : undefined),
      h.p.class("mt-1 text-lg text-muted").children(track.album.title),
      PlayControl(h, words, track, playing),
      SongCredits(h, words, track),
    ),
  );

/**
 * A track's page goes by its own width, not the screen's (`@container`):
 * the queue opens beside it.
 */
export const TrackPageNoDeps = Html.component({
  name: "TrackPage",
  props: TrackPageProps,
  model: Schema.Struct({}),
  message: TrackPageMessage,
  events: TrackPageEvents,
  reads: { player: PlayerProvider },
  queries: {
    track: {
      query: TrackDetail,
      args: ({ props }) => askedUnlessRefusedAt(props.refusal, { trackId: props.trackId }),
    },
  },
  restore: false,
}).make({
  init: () => ({}),
  update: ($, message) =>
    TrackPageMessage.match(message, {
      // NOTE: the page is a list of one: its track is the queue alone.
      ClickedPlay: ({ track }) =>
        $.send(
          PlayerProvider,
          PlayerProviderMessage.RequestedTrack({ trackId: track.id, list: [track] }),
        ),
      ClickedQueueTrack: (queued) =>
        $.send(PlayerProvider, ROW_REQUESTS.QueuedTrack(queued)).emit(
          TrackPageEvents.QueuedTrack(queued),
        ),
      ClickedTryAgain: () => $.emit(TrackPageEvents.RequestedTryAgain()),
    }),
  head: ({ props, queries }) =>
    titleOnScreen(
      props.presence,
      titleOf(wordsOf(props.language), shownResult(queries.track, props.refusal)),
    ),
  view: (h) => {
    const words = wordsOf(h.props.language);
    return DetailPage(
      h,
      words,
      {
        kind: kindIn(words),
        key: h.props.trackId,
        presence: h.props.presence,
        bodyClass: "@container",
      },
      {
        result: shownResult(h.queries.track, h.props.refusal),
        placeholder: () => Placeholder(h),
        found: (track) =>
          Found(h, words, track, {
            status: trackStatusOf(h.reads.player, track.id),
            canQueue: h.reads.player.canQueue,
            queued: h.props.queued,
          }),
        onTryAgain: TrackPageMessage.ClickedTryAgain(),
      },
    );
  },
});

/** A track's own page, with the query it watches. */
export const TrackPage = TrackPageNoDeps.pipe(Component.provide(TrackDetail.layer));
