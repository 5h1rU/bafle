import { type Track, type TrackId, TrackSummary } from "@bafle/domain/Catalog/Track";
import { UiSchema } from "@effect/ui";
import * as Array from "effect/Array";
import { pipe } from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { type TrackStatus, isPlayable } from "../view/track.ts";

// WHAT THE PLAYER HOLDS ONCE SOMETHING HAS BEEN PLAYED

// The Foldkit app's (`src/player/model.ts`), less what is a thing on screen
// and has an owner of its own here: the slider is the kit's, the menu and
// the face of the expanded player are kept by whoever draws them, and the
// song being carried is the queue's (`kit/QueueReorder.ts`).

/** A track as the queue holds it: what a row shows, whichever page it was played from. */
export const toQueued = (track: TrackSummary | Track): TrackSummary => ({
  id: track.id,
  title: track.title,
  artist: track.artist,
  album: track.album,
  durationSeconds: track.durationSeconds,
  previewUrl: track.previewUrl,
  explicit: track.explicit,
});

/**
 * Where playing the current track has got to, as the listener is told it.
 * The wish and the fact are one value, so they cannot disagree: the first
 * two are a wish to hear it that the engine has not answered, `Sounding` and
 * `Waiting` are the engine's own word, and the rest are the ways of not
 * sounding, each with its own cause.
 */
export const Playback = UiSchema.TaggedEnum({
  /** Asked for an instant ago. Nothing is worth saying yet but that the tap was heard. */
  Acknowledged: {},
  /** Asked for, and taking long enough to say so. */
  Starting: {},
  /** The engine says it sounds. */
  Sounding: {},
  /** The engine was sounding and has run out of data. */
  Waiting: {},
  /** The listener asked for silence. */
  Paused: {},
  /**
   * Silent, and not by the listener's wish: the system would not let the
   * sound start, or stopped it under way. Only the listener can undo it.
   */
  Stopped: { cause: Schema.Literals(["Refused", "Interrupted"]) },
  /** The engine could not load the source: the catalog is being asked for the track again. */
  Recovering: {},
  /** The source the catalog gave on asking again could not be loaded either. */
  Failed: {},
});
export type Playback = typeof Playback.Type;

/**
 * Where the listener wants the position to be, while it is not there.
 * Dragging moves the wish and asks nothing of the engine; letting go asks,
 * and the wish stands until the engine says it has arrived.
 */
export const Seek = UiSchema.TaggedEnum({
  Settled: {},
  Scrubbing: { targetSeconds: Schema.Number },
  Seeking: { targetSeconds: Schema.Number },
});
export type Seek = typeof Seek.Type;

/**
 * How playback moved to this track: an in-app choice, the end of the
 * previous track, or a headset, lock-screen or keyboard media control.
 */
export const Cue = Schema.Literals(["Chosen", "Followed", "Remote"]);
export type Cue = typeof Cue.Type;

/**
 * What the player holds once something has been played. The queue is the
 * list the track was played from, split around the current track: there is
 * always exactly one, and never a position that points at nothing.
 */
export const Session = Schema.Struct({
  earlier: Schema.Array(TrackSummary),
  current: TrackSummary,
  later: Schema.Array(TrackSummary),
  cue: Cue,
  playback: Playback,
  /** Whether the source loaded is the one the catalog gave on being asked again after a failure. */
  sourceRefresh: Schema.Literals(["Untried", "Tried"]),
  /** The engine's own account, as last reported in answer to the latest order. */
  positionSeconds: Schema.Number,
  /** The length of the audio as the engine read it, not the length the catalog lists. */
  maybeDurationSeconds: Schema.Option(Schema.Number),
  bufferedSeconds: Schema.Number,
  seek: Seek,
  /**
   * How many drags of the bar were given up with Escape. The bar is keyed by
   * it, so the drag given up ends with the bar it was of, and what is left
   * of it, the moves until the finger lifts and the letting go, says nothing.
   */
  dragsGivenUp: Schema.Int,
});
export type Session = typeof Session.Type;

/**
 * The session a tap on a track in a list starts: the list is the queue, less
 * the tracks with nothing to play, split around the track. A track that has
 * nothing to play, or is not in the list, starts none.
 */
export const queueFrom = (
  list: ReadonlyArray<TrackSummary>,
  trackId: TrackId,
): Option.Option<Session> => {
  const [earlier, rest] = pipe(
    Array.filter(list, isPlayable),
    Array.map(toQueued),
    Array.span((track) => track.id !== trackId),
  );
  return Array.match(rest, {
    onEmpty: () => Option.none(),
    onNonEmpty: (found) =>
      Option.some({
        earlier,
        current: Array.headNonEmpty(found),
        later: Array.tailNonEmpty(found),
        cue: "Chosen",
        playback: Playback.Acknowledged(),
        sourceRefresh: "Untried",
        positionSeconds: 0,
        maybeDurationSeconds: Option.none(),
        bufferedSeconds: 0,
        seek: Seek.Settled(),
        dragsGivenUp: 0,
      }),
  });
};

// READ

/** Wanting to sound: every state a press of the main control would answer with silence. */
export const wantsToSound = Playback.isAnyOf([
  "Acknowledged",
  "Starting",
  "Sounding",
  "Waiting",
  "Recovering",
]);

/** The engine has sounded this source: it sounds now, or waits for more of it. */
export const isUnderWay = Playback.isAnyOf(["Sounding", "Waiting"]);

/** Asked to sound, with nothing heard from the engine yet: no sound, and no refusal. */
export const isAwaitingFirstSound = Playback.isAnyOf(["Acknowledged", "Starting"]);

/** A wait long enough to show: the slow start, and the second try with a fresh source. */
export const isShowingActivity = Playback.isAnyOf(["Starting", "Recovering"]);

/** What each state of playing shows of the track the player holds, on its row and on its page. */
const STATUSES: Readonly<Record<Playback["_tag"], TrackStatus>> = {
  Acknowledged: "Chosen",
  Starting: "Starting",
  Recovering: "Starting",
  Sounding: "Sounding",
  Waiting: "Waiting",
  Paused: "Paused",
  Stopped: "Stopped",
  Failed: "Failed",
};

/** What a track's row, or its page, has to show of the track the player holds. */
export const statusOf = (playback: Playback): TrackStatus => STATUSES[playback._tag];

/** Where the progress bar stands: where the listener wants to be while seeking, else where the engine is. */
export const shownPositionSeconds = (session: Session): number =>
  Seek.match(session.seek, {
    Settled: () => session.positionSeconds,
    Scrubbing: ({ targetSeconds }) => targetSeconds,
    Seeking: ({ targetSeconds }) => targetSeconds,
  });

/**
 * Whether the bar of the sound's progress follows the sound: there is sound,
 * and the bar stands where the engine is, with no place the listener wants
 * in its stead. Only then is the engine asked where the sound is, several
 * times a second (`soundPlaces` in `PlayerProvider.ts`).
 */
export const followsSound = (session: Session): boolean =>
  session.playback._tag === "Sounding" && session.seek._tag === "Settled";

export const hasLater = (session: Session): boolean => session.later.length > 0;

/** Whether a track was played before this one, for Previous to lead back to. */
export const hasEarlier = (session: Session): boolean => session.earlier.length > 0;

// THE ISLAND'S LIGHT

/**
 * The light that travels the island's edge. It is dark until there has been
 * sound. From then on it travels while there is sound and rests, dimmed,
 * where it stopped when there is not.
 */
export const Light = Schema.Literals(["Dark", "Travelling", "Resting"]);
export type Light = typeof Light.Type;

/**
 * What the light does once the playback is `playback`. Only the engine's
 * word that there is sound sets it going. A tap not yet answered changes
 * nothing, however long the start takes: going on to another track does not
 * halt the light, and a first track does not light it. Anything else, a
 * pause, a stop, a failure, sound that ran out of data, puts a light that
 * has travelled to rest, and leaves one that never travelled dark.
 */
export const lightAfter = (light: Light, playback: Playback): Light => {
  if (playback._tag === "Sounding") return "Travelling";
  if (isAwaitingFirstSound(playback)) return light;
  return light === "Dark" ? "Dark" : "Resting";
};
