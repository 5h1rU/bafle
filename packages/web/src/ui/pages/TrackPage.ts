import type { ArtistSummary } from "@bafle/domain/Catalog/Artist";
import { type Track, TrackId, TrackSummary } from "@bafle/domain/Catalog/Track";
import { Component, UiSchema, type View } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Array from "effect/Array";
import * as DateTime from "effect/DateTime";
import { pipe } from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { formatDuration } from "../../view/time.ts";
import { Artwork, Cover } from "../components/Artwork.ts";
import { Pill } from "../components/Control.ts";
import { Said } from "../components/Feedback.ts";
import { CheckIcon, PauseIcon, PlayIcon, RetryIcon, SpinnerIcon } from "../components/Icon.ts";
import { ACTION_LOOKS, type ActionLook } from "../components/Menu.ts";
import {
  type DetailKind,
  DetailPage,
  GONE,
  PAGE_TITLE_CLASS,
  detailTitleOf,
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

// A TRACK

// A track's own page (`/track/:trackId`), the plain one: its cover beside
// its title, its album, its Play control, who is credited on it and what the
// catalog knows of it. The Foldkit app's (`src/page/track.ts`), as a
// component that watches its own query entry (`TrackDetail`), drawn only
// while it is on screen, and kept behind no page reached from it.
//
// Its Play control is the track's own while the player holds it, and beside
// it, once something else plays, are the two ways to queue the track ("How
// it looks" 12). A press of any of them is sent to the player.

const KIND: DetailKind = {
  pageId: PAGE_IDS.Track,
  name: "Song",
  notAvailable: "This song is not available",
  gone: GONE,
};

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

const ArtistLine = <M>(h: Html.H<M>, artist: ArtistSummary) =>
  h.li
    .key(artist.id)
    .class("flex items-center gap-3")
    .children(
      h.div.class("w-10 shrink-0").children(
        Artwork(h, {
          maybeArtwork: Option.fromNullishOr(artist.picture),
          shape: "Round",
          size: "small",
        }),
      ),
      h.span.class("min-w-0 truncate font-medium").children(artist.name),
    );

/** One thing the catalog knows about a track, under the word that says what it is. */
type Fact<M> = Readonly<{ term: string; detail: View.Content<M> | string }>;

/** A release date as people write it: `March 12, 2001`. Nothing for a date the catalog garbled. */
const releaseDay = <M>(h: Html.H<M>, releaseDate: string): Option.Option<View.Content<M>> =>
  pipe(
    DateTime.make(releaseDate),
    Option.map(DateTime.formatUtc({ locale: "en-US", dateStyle: "long" })),
    Option.map((written) => h.time.attr("datetime", releaseDate).children(written)),
  );

/** Only what the catalog knows: a fact it lacks is left out, not shown as a blank. */
const factsOf = <M>(h: Html.H<M>, track: Track): ReadonlyArray<Fact<M>> =>
  Array.getSomes([
    Option.some<Fact<M>>({ term: "Length", detail: formatDuration(track.durationSeconds) }),
    pipe(
      Option.fromNullishOr(track.releaseDate),
      Option.flatMap((releaseDate) => releaseDay(h, releaseDate)),
      Option.map((day): Fact<M> => ({ term: "Released", detail: day })),
    ),
    pipe(
      Option.fromNullishOr(track.trackNumber),
      Option.map((trackNumber): Fact<M> => ({
        term: "On the album",
        detail: `Track ${trackNumber}`,
      })),
    ),
  ]);

const FactLine = <M>(h: Html.H<M>, fact: Fact<M>) =>
  h.div
    .key(fact.term)
    .class("flex gap-4")
    .children(
      h.dt.class("w-28 shrink-0 text-muted").children(fact.term),
      h.dd.class("tabular-nums").children(fact.detail),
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

const PLAY: PlayFace = { words: "Play", icon: PlayIcon, iconClass: "size-5" };
const PAUSE: PlayFace = { words: "Pause", icon: PauseIcon, iconClass: "size-5" };

const PLAY_FACES: Readonly<Record<TrackStatus, PlayFace>> = {
  Elsewhere: PLAY,
  Chosen: PLAY,
  Paused: PLAY,
  Stopped: PLAY,
  Sounding: PAUSE,
  Waiting: PAUSE,
  Starting: {
    words: "Starting…",
    icon: SpinnerIcon,
    iconClass: "size-5 animate-spin motion-reduce:animate-pulse",
  },
  Failed: { words: "Try again", icon: RetryIcon, iconClass: "size-5" },
};

/** What each way to queue the track is called, as a row's menu calls it, and what it says once done. */
const QUEUE_LOOKS: Readonly<Record<QueuePlace, ActionLook & Readonly<{ done: string }>>> = {
  Next: { ...ACTION_LOOKS.PlayNext, done: "Plays next" },
  Last: { ...ACTION_LOOKS.AddToQueue, done: "Added to the queue" },
};

/**
 * One of the page's two ways to put its track in the queue: right after the
 * current track, or after all the rest. It is what a row's menu offers for
 * its track. Pressed, it shows for a moment that it was done.
 */
const QueueControl = (
  h: Html.H<TrackPageMessage>,
  track: Track,
  place: QueuePlace,
  queued: QueuePlace | null,
) => {
  const look = QUEUE_LOOKS[place];
  return Pill(h, {
    look: "Outlined",
    size: "Tall",
    onPress: TrackPageMessage.ClickedQueueTrack({ track: summaryOf(track), place }),
  })
    .key(place)
    .attr("aria-label", `${look.label}: ${track.title}`)
    .children(
      queued === place
        ? [CheckIcon(h, "size-5 text-accent"), look.done]
        : [look.icon(h, "size-5 text-muted"), look.label],
    );
};

/** What the player does with the page's track, and whether it can be, or has just been, put in the queue. */
type Playing = Readonly<{
  status: TrackStatus;
  canQueue: boolean;
  queued: QueuePlace | null;
}>;

/**
 * The page's own control for its track. While the player holds the track it
 * is that track's control: it shows what the player is doing and a press
 * stops the sound or brings it back. Beside it, once something else is
 * playing, are the two ways to put the track in the queue. A track with
 * nothing to play has no control, and the page says why.
 */
const PlayControl = (
  h: Html.H<TrackPageMessage>,
  track: Track,
  { status, canQueue, queued }: Playing,
) => {
  if (!isPlayable(track)) {
    return h.p.class("mt-6 text-sm text-muted").children("This song has no audio to play.");
  }
  const face = PLAY_FACES[status];
  const isQueueOffered = canQueue && !isInPlayer(status);

  return h.div.class("mt-6 flex flex-wrap items-center gap-x-4 gap-y-2").children(
    Pill(h, {
      look: "Filled",
      size: "Tall",
      onPress: TrackPageMessage.ClickedPlay({ track: summaryOf(track) }),
    })
      .key("play")
      .attrs({
        "aria-label": `${face.words}: ${track.title}`,
        "aria-busy": status === "Starting" ? "true" : "false",
      })
      .children(face.icon(h, face.iconClass), face.words),
    isQueueOffered ? QueueControl(h, track, "Next", queued) : undefined,
    isQueueOffered ? QueueControl(h, track, "Last", queued) : undefined,
    status === "Failed"
      ? h.p.key("failed").class("text-sm text-muted").children("This song could not be played.")
      : undefined,
    // Said to assistive technology: the control's own words change, and a
    // change of name is not always read out.
    Said(h, queued === null ? "" : `${QUEUE_LOOKS[queued].done}.`).key("said"),
  );
};

/** Who is credited on the track, and what the catalog knows of it. */
const Credits = <M>(h: Html.H<M>, track: Track) => [
  h.ul
    .attrs({ role: "list", "aria-label": "Artists" })
    .class("mt-6 flex flex-col gap-3")
    .children(track.artists.map((artist) => ArtistLine(h, artist))),
  h.dl
    .class("mt-8 flex flex-col gap-2 text-sm")
    .children(factsOf(h, track).map((fact) => FactLine(h, fact))),
];

const Found = (h: Html.H<TrackPageMessage>, track: Track, playing: Playing) =>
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
        .attr("id", pageTitleIdOf(KIND.pageId))
        .class(PAGE_TITLE_CLASS)
        .children(track.title, track.explicit ? ExplicitMarker(h) : undefined),
      h.p.class("mt-1 text-lg text-muted").children(track.album.title),
      PlayControl(h, track, playing),
      Credits(h, track),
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
      detailTitleOf(KIND, shownResult(queries.track, props.refusal), (track) => track.title),
    ),
  view: (h) =>
    DetailPage(
      h,
      { kind: KIND, key: h.props.trackId, presence: h.props.presence, bodyClass: "@container" },
      {
        result: shownResult(h.queries.track, h.props.refusal),
        placeholder: () => Placeholder(h),
        found: (track) =>
          Found(h, track, {
            status: trackStatusOf(h.reads.player, track.id),
            canQueue: h.reads.player.canQueue,
            queued: h.props.queued,
          }),
        onTryAgain: TrackPageMessage.ClickedTryAgain(),
      },
    ),
});

/** A track's own page, with the query it watches. */
export const TrackPage = TrackPageNoDeps.pipe(Component.provide(TrackDetail.layer));
