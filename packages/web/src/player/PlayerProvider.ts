import { Track, TrackId, TrackSummary } from "@bafle/domain/Catalog/Track";
import { Command, type Component, Subscription, UiSchema } from "effect/ui";
import { Html, HtmlSubscription } from "effect/ui/html";
import * as Array from "effect/Array";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { AudioEngine, EngineReport, StartOutcome, isSameReport } from "./audioEngine.ts";
import { Screen } from "../screen.ts";
import { CHOOSE_TRACK, ISLAND_APPEARS, coverTransitionName } from "../components/Artwork.ts";
import { REPLY_TIMEOUT } from "../queries/asking.ts";
import { TrackDetail } from "../queries/TrackDetail.ts";
import { InputMethod } from "../services/DocumentGestures.ts";
import { MediaKey, MediaSession } from "../services/MediaSession.ts";
import { QueuePlace, isPlayable, playableSource } from "../view/track.ts";
import {
  type Cue,
  Light,
  Playback,
  Seek,
  Session,
  followsSound,
  isAwaitingFirstSound,
  isUnderWay,
  lightAfter,
  queueFrom,
  statusOf,
  toQueued,
  wantsToSound,
} from "./session.ts";

// THE PLAYER

// What is playing, for the whole app: the engine's orders and its word, the
// queue, and the island's light. The shell draws everything inside it, so
// whatever is drawn can read the little a page needs of it (`shares`) and ask
// it for what it does (`receives`): a page's row sends it the track to play,
// the island its controls. It lives for as long as the page does, and is known
// to no domain.
//
// NOTE: it tells the shell of one thing, another track become the one it
// holds (`ChangedTrack`), and hears nothing from it but how the app is
// reached and on what screen: a parent cannot send a child a message.

// PROPS

// NOTE: both optional, so that a component that reads the player can be
// tested with none above it (`effect/ai-docs/src/90_ui/05_state/LLMS.md`,
// "Sharing state with descendants").
export const PlayerProviderProps = Schema.Struct({
  /** On a desktop's screen the island has the bar of the sound's progress, which the engine is asked for. */
  screen: Schema.optional(Screen),
  /**
   * The track whose page is on screen, where the player expands (a compact
   * screen): while it is the one the player holds, the player is expanded
   * (playback rule 9).
   */
  pageTrackId: Schema.optional(Schema.NullOr(TrackId)),
  /** Nothing is set moving for the keys. */
  inputMethod: Schema.optional(InputMethod),
});
export type PlayerProviderProps = typeof PlayerProviderProps.Type;

// MODEL

export const PlayerProviderModel = Schema.Struct({
  /**
   * The number of the latest order given to the engine. A report counts only
   * if the engine made it after hearing that order: the latest wish wins, and
   * what the engine says of an earlier one is dropped.
   */
  lastOrder: Schema.Int,
  /** Nothing until the first track is played; from then on, for the life of the page. */
  session: Schema.NullOr(Session),
  /** What the island's light does, which follows what it did before and what the engine says since. */
  light: Light,
});
export type PlayerProviderModel = typeof PlayerProviderModel.Type;

// MESSAGES

export const PlayerProviderMessage = UiSchema.TaggedEnum({
  /** A row, or a track's page, was pressed: its track is to play, and the list it is in to be the queue. */
  RequestedTrack: { trackId: TrackId, list: Schema.Array(TrackSummary) },
  /** A track is to go in the queue: after the current one, or after all the rest. */
  RequestedEnqueue: { track: TrackSummary, place: QueuePlace },
  RequestedPlay: {},
  RequestedPause: {},
  RequestedNext: {},
  RequestedPrevious: {},
  /** The place the listener wants the sound at, while they are still choosing it. */
  RequestedScrub: { positionSeconds: Schema.Number },
  /** The place the listener wants the sound at, chosen. */
  RequestedSeek: { positionSeconds: Schema.Number },
  /** Escape, while the bar of the sound's progress is being dragged. */
  PressedEscapeWhileScrubbing: {},
  RequestedRetry: {},
  /** A song of the queue was chosen, by its place among those to come. */
  RequestedQueueTrack: { index: Schema.Int, trackId: TrackId },
  /** A song of the queue was put down elsewhere: both places are among the others, the song moved left out. */
  RequestedMoveInQueue: { from: Schema.Int, to: Schema.Int },
  PressedMediaKey: { key: MediaKey },
  /** The system's own bar for the sound, on a lock screen or a headset's display, was moved to another place. */
  MovedMediaPosition: { positionSeconds: Schema.Number },
  /** The engine's word. Everything the interface says of the sound comes from here. */
  UpdatedEngineStatus: { report: EngineReport },
  CompletedStartPlayback: { order: Schema.Int, outcome: StartOutcome },
  CompletedResumePlayback: { order: Schema.Int, outcome: StartOutcome },
  CompletedWaitBeforeShowingActivity: { order: Schema.Int },
  SucceededRefreshSource: { order: Schema.Int, track: Track },
  FailedRefreshSource: { order: Schema.Int },
});
export type PlayerProviderMessage = typeof PlayerProviderMessage.Type;

export const PlayerProviderEvents = UiSchema.TaggedEnum({
  /** Another track has become the one the player holds: chosen, or come by itself as the one before ended. */
  ChangedTrack: { fromTrackId: Schema.NullOr(TrackId), trackId: TrackId },
  /** The track it holds could not be sounded, asked of the catalog again included (playback rule 7). */
  CouldNotSound: {},
});
export type PlayerProviderEvents = typeof PlayerProviderEvents.Type;

// COMMANDS

// NOTE: the orders to the engine run together (`concurrent`, the default).
// Each carries its number, and it is the number that says which of them the
// listener still wants: an order is never interrupted by the next.

/**
 * How long a start may take before the interface says it is waiting. A start
 * that sounds sooner shows no activity at all: a spinner that flashes for a
 * tenth of a second says something went slowly when nothing did.
 */
export const SHOW_ACTIVITY_AFTER = Duration.millis(400);

/**
 * Sounds a source from a position.
 *
 * NOTE: the engine's `start` is the first thing this does. Under
 * `MicrotaskScheduler` (`scheduler.ts`) a Command runs in a microtask of the
 * event that caused it, which is still inside the listener's tap as a phone
 * counts it; anything awaited before `start` would put the sound outside it,
 * and the phone would refuse (playback rule 5). What a view transition holds
 * up is readied by `AudioEngine.unlock` instead (`UnlockSound` in `App.ts`).
 */
export class StartPlayback extends Command.Service<StartPlayback>()("player/StartPlayback", {
  args: { order: Schema.Int, source: Schema.String, positionSeconds: Schema.Number },
  success: PlayerProviderMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      AudioEngine,
      (engine) => (start) =>
        Effect.map(engine.start(start), (outcome) =>
          PlayerProviderMessage.CompletedStartPlayback({ order: start.order, outcome }),
        ),
    ),
  );
}

/** Sounds again what is loaded: the engine's `resume` is the first thing it does, as `StartPlayback`'s `start` is. */
export class ResumePlayback extends Command.Service<ResumePlayback>()("player/ResumePlayback", {
  args: { order: Schema.Int },
  success: PlayerProviderMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      AudioEngine,
      (engine) =>
        ({ order }) =>
          Effect.map(engine.resume(order), (outcome) =>
            PlayerProviderMessage.CompletedResumePlayback({ order, outcome }),
          ),
    ),
  );
}

export class PausePlayback extends Command.Service<PausePlayback>()("player/PausePlayback", {
  args: { order: Schema.Int },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      AudioEngine,
      (engine) =>
        ({ order }) =>
          engine.pause(order),
    ),
  );
}

export class SeekPlayback extends Command.Service<SeekPlayback>()("player/SeekPlayback", {
  args: { order: Schema.Int, positionSeconds: Schema.Number },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      AudioEngine,
      (engine) =>
        ({ order, positionSeconds }) =>
          engine.seek(order, positionSeconds),
    ),
  );
}

export const WaitBeforeShowingActivity = Command.make(
  "WaitBeforeShowingActivity",
  { args: { order: Schema.Int } },
  ({ order }) =>
    Effect.sleep(SHOW_ACTIVITY_AFTER).pipe(
      Effect.as(PlayerProviderMessage.CompletedWaitBeforeShowingActivity({ order })),
    ),
);

/**
 * Asks the catalog again for the track whose source failed (playback rule
 * 7), and gives it ten seconds. A track the catalog no longer has is no
 * source either.
 *
 * NOTE: what the query holds is marked stale first: it is where the source
 * that failed may have come from, since the track's own page is drawn from
 * it, and `get` alone would answer with that same source.
 */
export class RefreshSource extends Command.Service<RefreshSource>()("player/RefreshSource", {
  args: { order: Schema.Int, trackId: TrackId },
  success: PlayerProviderMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const queries = yield* Effect.context<TrackDetail>();
      return ({ order, trackId }) =>
        Effect.andThen(TrackDetail.invalidate({ trackId }), TrackDetail.get({ trackId })).pipe(
          Effect.map(
            Option.match({
              onNone: () => PlayerProviderMessage.FailedRefreshSource({ order }),
              onSome: (track) => PlayerProviderMessage.SucceededRefreshSource({ order, track }),
            }),
          ),
          Effect.orElseSucceed(() => PlayerProviderMessage.FailedRefreshSource({ order })),
          Effect.timeoutOrElse({
            duration: REPLY_TIMEOUT,
            orElse: () => Effect.succeed(PlayerProviderMessage.FailedRefreshSource({ order })),
          }),
          Effect.provideContext(queries),
        );
    }),
  );
}

/** Tells the system what is playing, for the lock screen and for a headset's display (playback rule 14). */
export class PublishNowPlaying extends Command.Service<PublishNowPlaying>()(
  "player/PublishNowPlaying",
  {
    args: {
      title: Schema.String,
      artist: Schema.String,
      album: Schema.String,
      maybeArtworkUrl: Schema.Option(Schema.String),
    },
  },
) {
  static readonly layer = this.toLayer(Effect.map(MediaSession, (session) => session.publish));
}

// UPDATE

/** Past this many seconds, going to the previous track goes to the start of this one instead. */
export const RESTART_AFTER_SECONDS = 3;

type PlayerCommand =
  | ReturnType<typeof StartPlayback.make>
  | ReturnType<typeof ResumePlayback.make>
  | ReturnType<typeof PausePlayback.make>
  | ReturnType<typeof SeekPlayback.make>
  | ReturnType<typeof WaitBeforeShowingActivity.make>
  | ReturnType<typeof RefreshSource.make>
  | ReturnType<typeof PublishNowPlaying.make>;

type Model = PlayerProviderModel;

/** What an update comes to: the Model it leaves, and the Commands it gives, in order. */
type Outcome = Readonly<{ model: Model; commands: ReadonlyArray<PlayerCommand> }>;

type Step = (model: Model) => Outcome;

const unchanged: Step = (model) => ({ model, commands: [] });

const changed = (session: Session, fields: Partial<Session>): Session => ({
  ...session,
  ...fields,
});

/** Runs a step on what is playing. With nothing played yet there is nothing to act on. */
const onSession =
  (act: (session: Session) => Step): Step =>
  (model) =>
    model.session === null ? unchanged(model) : act(model.session)(model);

/** A session the step left as it found it leaves the Model the very same, to be drawn the very same. */
const settle =
  (session: Session): Step =>
  (model) =>
    model.session === session ? unchanged(model) : { model: { ...model, session }, commands: [] };

/**
 * What the engine or a timer says of an order counts only while that order
 * is the latest: the listener has asked for something else since, and what
 * is said of the earlier wish is dropped (playback rule 3).
 */
const forLatestOrder =
  (order: number, step: Step): Step =>
  (model) =>
    order === model.lastOrder ? step(model) : unchanged(model);

/**
 * Gives the engine an order. It takes the next number, and from here on only
 * what the engine says in answer to that number counts.
 */
const giveOrder =
  (session: Session, toCommands: (order: number) => ReadonlyArray<PlayerCommand>): Step =>
  (model) => {
    const order = model.lastOrder + 1;
    return { model: { ...model, lastOrder: order, session }, commands: toCommands(order) };
  };

const withPlayback = (session: Session, playback: Playback): Session =>
  Equal.equals(session.playback, playback) ? session : changed(session, { playback });

const publishNowPlaying = (track: TrackSummary): PlayerCommand =>
  PublishNowPlaying.make({
    title: track.title,
    artist: track.artist.name,
    album: track.album.title,
    maybeArtworkUrl: Option.map(Option.fromNullishOr(track.album.cover), (cover) => cover.medium),
  });

/**
 * Gives the engine the current track to sound from a position. Nothing is
 * claimed of the sound: the listener's wish is recorded, and the engine will
 * say when it sounds.
 */
const startCurrent = (session: Session, playback: Playback, positionSeconds: number): Step =>
  Option.match(playableSource(session.current), {
    // NOTE: the track as it is held has nothing to play. That happens when
    // the catalog, asked again after a failure, answered without a source:
    // the answer is kept, and a later "Try again" would otherwise find
    // nothing to start and fail on the spot, without asking anybody. So the
    // catalog is asked once more, as it is for a source that failed, and
    // only an answer that is empty again is the end.
    //
    // NOTE: the engine is given the order too, and it is to be silent. What
    // it holds is the track before this one, which an order it never heard
    // would leave sounding under this track's name, with all it says from
    // then on said of an earlier order. Nothing of that track's audio is
    // this one's either, so its length and what is held of it go.
    onNone: () =>
      session.sourceRefresh === "Untried"
        ? giveOrder(
            changed(session, {
              playback: Playback.Recovering(),
              positionSeconds,
              maybeDurationSeconds: Option.none(),
              bufferedSeconds: positionSeconds,
              seek: Seek.Settled(),
            }),
            (order) => [
              PausePlayback.make({ order }),
              RefreshSource.make({ order, trackId: session.current.id }),
            ],
          )
        : settle(withPlayback(session, Playback.Failed())),
    onSome: (source) =>
      giveOrder(
        changed(session, {
          playback,
          positionSeconds,
          maybeDurationSeconds: Option.none(),
          bufferedSeconds: positionSeconds,
          seek: Seek.Settled(),
        }),
        (order) => [
          StartPlayback.make({ order, source, positionSeconds }),
          WaitBeforeShowingActivity.make({ order }),
          publishNowPlaying(session.current),
        ],
      ),
  });

/** A track becomes the current one, from its beginning, with the catalog still to ask if its source fails. */
const startTrack = (session: Session, cue: Cue): Step =>
  startCurrent(changed(session, { cue, sourceRefresh: "Untried" }), Playback.Acknowledged(), 0);

const pause = (session: Session): Step =>
  giveOrder(withPlayback(session, Playback.Paused()), (order) => [PausePlayback.make({ order })]);

const resume = (session: Session): Step =>
  giveOrder(withPlayback(session, Playback.Acknowledged()), (order) => [
    ResumePlayback.make({ order }),
    WaitBeforeShowingActivity.make({ order }),
  ]);

/**
 * What a new order leaves of the state. Sound is not claimed across it: the
 * engine has said nothing since. A start not yet answered has lost the timer
 * that would have shown it was slow, so it shows that now.
 */
const acrossAnOrder = (playback: Playback): Playback => {
  if (playback._tag === "Sounding") return Playback.Waiting();
  return playback._tag === "Acknowledged" ? Playback.Starting() : playback;
};

/**
 * Asks the engine for another position. The wish stands until the engine
 * says it is there.
 */
// NOTE: while the catalog is being asked for a fresh source there is nothing
// to ask the engine, and an order given now would take the next number: the
// catalog's answer, made for the number before, would then be dropped as
// stale and the player would wait for it for ever. So the position is only
// noted, and the fresh source starts from there.
const seekTo = (session: Session, targetSeconds: number): Step =>
  session.playback._tag === "Recovering" || session.playback._tag === "Failed"
    ? settle(changed(session, { positionSeconds: targetSeconds, seek: Seek.Settled() }))
    : giveOrder(
        changed(session, {
          seek: Seek.Seeking({ targetSeconds }),
          playback: acrossAnOrder(session.playback),
        }),
        (order) => [SeekPlayback.make({ order, positionSeconds: targetSeconds })],
      );

/** The drag of the bar is given up: the bar is where the sound is again, and nothing is asked of the engine. */
const giveUpDrag = (session: Session): Step =>
  session.seek._tag === "Scrubbing"
    ? settle(changed(session, { seek: Seek.Settled(), dragsGivenUp: session.dragsGivenUp + 1 }))
    : unchanged;

/** The listener asks to hear the current track: what that takes depends on why it is silent. */
// NOTE: a track held with nothing to play has nothing loaded to sound again:
// what the engine would resume is the track before it. It is started over,
// which asks the catalog for it (`startCurrent`).
const play = (session: Session): Step => {
  switch (session.playback._tag) {
    case "Paused":
    case "Stopped":
      return Option.isSome(playableSource(session.current))
        ? resume(session)
        : startTrack(session, session.cue);
    case "Failed":
      return startTrack(session, session.cue);
    default:
      return unchanged;
  }
};

const silence = (session: Session): Step =>
  wantsToSound(session.playback) ? pause(session) : unchanged;

/** The track after the current one becomes the current one. */
const advance = (
  session: Session,
  later: Array.NonEmptyReadonlyArray<TrackSummary>,
  cue: Cue,
): Step =>
  startTrack(
    changed(session, {
      earlier: [...session.earlier, session.current],
      current: Array.headNonEmpty(later),
      later: Array.tailNonEmpty(later),
    }),
    cue,
  );

const next = (session: Session, cue: Cue): Step =>
  Array.match(session.later, {
    onEmpty: () => unchanged,
    onNonEmpty: (later) => advance(session, later, cue),
  });

/**
 * Back to the start of the current track. One that is loaded goes there
 * where it stands; one that fell silent without the listener's wish is
 * started again; one still on its way to its first sound is at its start
 * already.
 */
const restart = (session: Session): Step => {
  if (Playback.isAnyOf(["Stopped", "Recovering", "Failed"])(session.playback)) {
    return startTrack(session, session.cue);
  }
  return Option.isSome(session.maybeDurationSeconds) ? seekTo(session, 0) : unchanged;
};

/**
 * Back to the track before, in the first seconds of this one. The track
 * left becomes the first of those to come, and the one gone back to is
 * taken out of them: it may have been queued again since it played, and a
 * queue holds a track once among those to come and never the current one.
 */
const previous = (session: Session, cue: Cue): Step =>
  Array.match(session.earlier, {
    onEmpty: () => restart(session),
    onNonEmpty: (earlier) => {
      if (session.positionSeconds > RESTART_AFTER_SECONDS) return restart(session);
      const back = Array.lastNonEmpty(earlier);
      return startTrack(
        changed(session, {
          earlier: Array.initNonEmpty(earlier),
          current: back,
          later: [
            session.current,
            ...session.later.filter(({ id }) => id !== back.id && id !== session.current.id),
          ],
        }),
        cue,
      );
    },
  });

/** A song of the queue chosen: those before it are behind it now, where Previous leads. */
const playFromQueue = (session: Session, index: number, trackId: TrackId): Step => {
  const current = session.later[index];
  return current === undefined || current.id !== trackId
    ? unchanged
    : startTrack(
        changed(session, {
          earlier: [...session.earlier, session.current, ...session.later.slice(0, index)],
          current,
          later: session.later.slice(index + 1),
        }),
        "Chosen",
      );
};

/**
 * A song of the queue put down in another place in it. `to` is its place
 * among the songs to come once it is there, counted without it.
 */
const moveInQueue = (session: Session, from: number, to: number): Step => {
  const track = session.later[from];
  if (track === undefined || from === to) return unchanged;
  const later = [...session.later];
  later.splice(from, 1);
  later.splice(Math.max(0, Math.min(to, later.length)), 0, track);
  return settle(changed(session, { later }));
};

/**
 * The track ended. The next one starts by itself; after the last, the player
 * stops on it, rewound, with nothing more to ask of the listener than play.
 */
const ended = (session: Session): Step =>
  Array.match(session.later, {
    onEmpty: () =>
      giveOrder(
        changed(session, {
          playback: Playback.Paused(),
          positionSeconds: 0,
          seek: Seek.Settled(),
        }),
        (order) => [SeekPlayback.make({ order, positionSeconds: 0 })],
      ),
    onNonEmpty: (later) => advance(session, later, "Followed"),
  });

/**
 * The engine could not load the source. Any catalog's source can go stale,
 * so the catalog is asked for the track again, once. A source it gave on
 * being asked again that fails too is a failure, and it is stated: the queue
 * does not move on by itself past a track that could not be played.
 */
const sourceFailed =
  (session: Session): Step =>
  (model) =>
    session.sourceRefresh === "Untried"
      ? {
          model: { ...model, session: withPlayback(session, Playback.Recovering()) },
          commands: [RefreshSource.make({ order: model.lastOrder, trackId: session.current.id })],
        }
      : settle(withPlayback(session, Playback.Failed()))(model);

const hasArrived = (session: Session, report: EngineReport): boolean =>
  session.seek._tag === "Seeking" && !report.isSeeking;

const isSameTiming = (session: Session, report: EngineReport): boolean =>
  session.positionSeconds === report.positionSeconds &&
  session.bufferedSeconds === report.bufferedSeconds &&
  Equal.equals(session.maybeDurationSeconds, report.maybeDurationSeconds) &&
  !hasArrived(session, report);

/** Takes the engine's numbers. A session they do not change is returned as it was. */
const withTiming = (session: Session, report: EngineReport): Session =>
  isSameTiming(session, report)
    ? session
    : changed(session, {
        positionSeconds: report.positionSeconds,
        maybeDurationSeconds: report.maybeDurationSeconds,
        bufferedSeconds: report.bufferedSeconds,
        seek: hasArrived(session, report) ? Seek.Settled() : session.seek,
      });

/** A source that sounds is a good one: should it fail later, the catalog can be asked again. */
const withSounding = (session: Session): Session =>
  session.sourceRefresh === "Untried" && session.playback._tag === "Sounding"
    ? session
    : changed(session, { playback: Playback.Sounding(), sourceRefresh: "Untried" });

/**
 * The engine's word while the listener wants sound. Silence nobody asked for
 * is the system's doing: a refusal where sound never started, an
 * interruption where it had. Running out of data is a stall only once it has
 * sounded; before that it is the start still under way.
 */
const heedWishingToSound = (
  timed: Session,
  report: EngineReport,
  silenced: "Refused" | "Interrupted",
): Step => {
  switch (report.phase) {
    case "Sounding":
      return settle(withSounding(timed));
    case "Waiting":
      return settle(silenced === "Interrupted" ? withPlayback(timed, Playback.Waiting()) : timed);
    case "Paused":
      return settle(withPlayback(timed, Playback.Stopped({ cause: silenced })));
    case "Ended":
      return ended(timed);
    case "Failed":
      return sourceFailed(timed);
    case "Idle":
      return settle(timed);
  }
};

/** What the engine's word changes, read against what the listener last asked for. */
const heed = (session: Session, report: EngineReport): Step => {
  // NOTE: a track held with nothing to play has nothing in the engine. What
  // the engine says is of the track before it, silenced: none of it is taken.
  if (Option.isNone(playableSource(session.current))) return unchanged;
  const timed = withTiming(session, report);
  switch (session.playback._tag) {
    case "Acknowledged":
    case "Starting":
      return heedWishingToSound(timed, report, "Refused");
    case "Sounding":
    case "Waiting":
      return heedWishingToSound(timed, report, "Interrupted");
    // Silent by the listener's wish or the system's: only sound the engine
    // reports changes that.
    case "Paused":
    case "Stopped":
      return settle(report.phase === "Sounding" ? withSounding(timed) : timed);
    // NOTE: the source is being replaced, or is past replacing, and the
    // engine's numbers are that dead source's: they are not taken either.
    case "Recovering":
    case "Failed":
      return unchanged;
  }
};

/** The system would not let the sound start: the same end whether the track was new or resumed. */
const startAnswered = (order: number, outcome: StartOutcome): Step =>
  outcome === "Refused"
    ? forLatestOrder(
        order,
        onSession((session) =>
          isAwaitingFirstSound(session.playback)
            ? settle(withPlayback(session, Playback.Stopped({ cause: "Refused" })))
            : unchanged,
        ),
      )
    : unchanged;

/** The start has outlasted the threshold: it is slow enough to say so. */
const showActivity = (order: number): Step =>
  forLatestOrder(
    order,
    onSession((session) =>
      session.playback._tag === "Acknowledged"
        ? settle(withPlayback(session, Playback.Starting()))
        : unchanged,
    ),
  );

/** The catalog answered: its source is tried from where the old one stopped, and it is the last try. */
const retryWithFreshSource = (order: number, track: Track): Step =>
  forLatestOrder(
    order,
    onSession((session) =>
      session.playback._tag === "Recovering" && session.current.id === track.id
        ? startCurrent(
            changed(session, { current: toQueued(track), sourceRefresh: "Tried" }),
            Playback.Starting(),
            session.positionSeconds,
          )
        : unchanged,
    ),
  );

const giveUpOnSource = (order: number): Step =>
  forLatestOrder(
    order,
    onSession((session) =>
      session.playback._tag === "Recovering"
        ? settle(withPlayback(session, Playback.Failed()))
        : unchanged,
    ),
  );

const pressedMediaKey = (session: Session, key: MediaKey): Step => {
  switch (key) {
    case "Play":
      return play(session);
    case "Pause":
      return silence(session);
    case "Next":
      return next(session, "Remote");
    case "Previous":
      return previous(session, "Remote");
  }
};

/**
 * The system's own bar for the sound was moved: the engine is asked for that
 * place at once, as a key on the player's own bar asks. The place is kept
 * within the audio's length, which the system may know less exactly than the
 * engine does. Before the engine has read a length there is nothing to move
 * within.
 */
const movedMediaPosition = (session: Session, positionSeconds: number): Step =>
  Option.match(session.maybeDurationSeconds, {
    onNone: () => unchanged,
    onSome: (durationSeconds) =>
      seekTo(session, Math.min(durationSeconds, Math.max(0, positionSeconds))),
  });

/** The current track's own control, wherever it is drawn: a press stops the sound or brings it back. */
const toggle = (session: Session): Step =>
  isUnderWay(session.playback) ? pause(session) : play(session);

/**
 * The listener chose a track from a list. The list becomes the queue and the
 * track the current one; a track with nothing to play cannot be chosen.
 * Choosing the track that is already current does what its own control does:
 * it is not started over, and a second tap while it starts changes nothing.
 */
const choose =
  (trackId: TrackId, list: ReadonlyArray<TrackSummary>): Step =>
  (model) =>
    model.session !== null && model.session.current.id === trackId
      ? toggle(model.session)(model)
      : Option.match(queueFrom(list, trackId), {
          onNone: () => unchanged(model),
          onSome: (session) => startTrack(session, "Chosen")(model),
        });

/**
 * Whether a track can be put in the queue of a player that holds
 * `playingTrackId`. Three things cannot: a track with nothing to play, the
 * current track, and anything while nothing has been played, since a queue
 * is what comes after a track.
 */
export const canEnqueue = (track: TrackSummary, playingTrackId: string | null): boolean =>
  isPlayable(track) && playingTrackId !== null && playingTrackId !== track.id;

/**
 * The listener put a track in the queue: next, right after the current
 * track, or last, after all the rest. Nothing sounds differently for it. A
 * queue holds a track once among those to come, so one already waiting there
 * moves to where it was put.
 */
const enqueue = (session: Session, track: TrackSummary, place: QueuePlace): Step => {
  if (!canEnqueue(track, session.current.id)) return unchanged;
  const rest = session.later.filter((queued) => queued.id !== track.id);
  const queued = toQueued(track);
  return settle(
    changed(session, { later: place === "Next" ? [queued, ...rest] : [...rest, queued] }),
  );
};

const stepOf = (message: PlayerProviderMessage): Step =>
  PlayerProviderMessage.match(message, {
    RequestedTrack: ({ trackId, list }) => choose(trackId, list),
    RequestedEnqueue: ({ track, place }) => onSession((session) => enqueue(session, track, place)),
    RequestedPlay: () => onSession(play),
    RequestedPause: () => onSession(silence),
    RequestedNext: () => onSession((session) => next(session, "Chosen")),
    RequestedPrevious: () => onSession((session) => previous(session, "Chosen")),
    RequestedScrub: ({ positionSeconds }) =>
      onSession((session) =>
        settle(changed(session, { seek: Seek.Scrubbing({ targetSeconds: positionSeconds }) })),
      ),
    RequestedSeek: ({ positionSeconds }) =>
      onSession((session) => seekTo(session, positionSeconds)),
    PressedEscapeWhileScrubbing: () => onSession(giveUpDrag),
    RequestedRetry: () => onSession(play),
    RequestedQueueTrack: ({ index, trackId }) =>
      onSession((session) => playFromQueue(session, index, trackId)),
    RequestedMoveInQueue: ({ from, to }) => onSession((session) => moveInQueue(session, from, to)),
    PressedMediaKey: ({ key }) => onSession((session) => pressedMediaKey(session, key)),
    MovedMediaPosition: ({ positionSeconds }) =>
      onSession((session) => movedMediaPosition(session, positionSeconds)),
    UpdatedEngineStatus: ({ report }) =>
      forLatestOrder(
        report.order,
        onSession((session) => heed(session, report)),
      ),
    CompletedStartPlayback: ({ order, outcome }) => startAnswered(order, outcome),
    CompletedResumePlayback: ({ order, outcome }) => startAnswered(order, outcome),
    CompletedWaitBeforeShowingActivity: ({ order }) => showActivity(order),
    SucceededRefreshSource: ({ order, track }) => retryWithFreshSource(order, track),
    FailedRefreshSource: ({ order }) => giveUpOnSource(order),
  });

/** The island's light follows whatever a message did to the playback, settled here once for every one of them. */
const withLight = (model: Model): Model => {
  if (model.session === null) return model;
  const light = lightAfter(model.light, model.session.playback);
  return light === model.light ? model : { ...model, light };
};

/** Whether the player is expanded, its track being the one whose page is on screen. */
const isExpandedOn = ({ session }: Model, { pageTrackId }: PlayerProviderProps): boolean =>
  session !== null && session.current.id === pageTrackId;

/**
 * The view transition another track becoming the one the player holds is
 * drawn with, or none. A track the listener chose travels from where it was
 * pressed to the island: the cover is named, and the first one brings the
 * island too, which is seen to come (playback rule 11). A track that
 * followed the one before by itself, or that a headset's control asked for,
 * has none: nobody tapped, and a transition would hold the page still for a
 * moment under a listener who may be scrolling it. An expanded player that
 * goes on to another track is the same sheet with other words, and one that
 * expands on the track just chosen, played from its own page, is the shell's
 * to draw (`transitionOf` in `App.ts`). Nothing is drawn moving for the keys.
 */
// NOTE: whether the outgoing screen has that cover only the document knows,
// so the host decides what of this is drawn (`viewTransitions.ts`).
export const trackTransitionOf = (
  before: Model,
  after: Model,
  props: PlayerProviderProps,
): ReadonlyArray<string> | undefined => {
  const session = after.session;
  if (
    session === null ||
    session.cue !== "Chosen" ||
    session.current.id === before.session?.current.id ||
    props.inputMethod === "Keyboard" ||
    isExpandedOn(before, props) ||
    isExpandedOn(after, props)
  ) {
    return undefined;
  }
  // NOTE: the cover's name is what the host reads second.
  return [
    CHOOSE_TRACK,
    coverTransitionName(session.current.id),
    ...(before.session === null ? [ISLAND_APPEARS] : []),
  ];
};

// SUBSCRIPTIONS

/**
 * How often the engine is asked where the sound is while the bar of its
 * progress follows it. The bar takes a little longer than this to get to
 * each place said (`GLIDES` in `SoundProgress.ts`), so it is still on its way
 * when the next is said.
 */
export const SOUND_PLACE_EVERY = Duration.millis(250);

/**
 * Where the sound is, asked of the engine at once and then four times a
 * second: what the bar of the sound's progress is drawn from while the sound
 * goes on. The engine's own reports come when the second changes, as late as
 * its clock happens to run, so a bar drawn from those alone was a second
 * behind and halted whenever one came later than the one before. Asked at an
 * even pace, and to the fraction, the places are evenly apart, and the bar's
 * own transition takes it from each to the next: the movement is the style
 * sheet's, drawn without the app. A place is heeded as any report is; asked
 * while the engine has nothing new to say, it says nothing.
 */
const soundPlaces: Stream.Stream<PlayerProviderMessage, never, AudioEngine> = Stream.unwrap(
  Effect.map(AudioEngine, (engine) =>
    Stream.tick(SOUND_PLACE_EVERY).pipe(
      Stream.mapEffect(() => engine.now),
      Stream.changesWith(isSameReport),
      Stream.map((report) => PlayerProviderMessage.UpdatedEngineStatus({ report })),
    ),
  ),
);

/** The engine's word, as it comes: the only way the player learns what is sounding. */
const engineReports: Stream.Stream<PlayerProviderMessage, never, AudioEngine> = Stream.unwrap(
  Effect.map(AudioEngine, (engine) =>
    Stream.map(engine.reports, (report) => PlayerProviderMessage.UpdatedEngineStatus({ report })),
  ),
);

/** What the system's own controls for a player say (playback rule 14). */
const mediaKeys: Stream.Stream<PlayerProviderMessage, never, MediaSession> = Stream.unwrap(
  Effect.map(MediaSession, (session) =>
    Stream.map(session.actions, (action) =>
      action._tag === "PressedMediaKey"
        ? PlayerProviderMessage.PressedMediaKey({ key: action.key })
        : PlayerProviderMessage.MovedMediaPosition({ positionSeconds: action.positionSeconds }),
    ),
  ),
);

/**
 * Whether a bar of the sound's progress is on screen and follows the sound:
 * the expanded player's, or on a desktop's screen the island's, always there.
 */
const drawsSoundProgress = (model: Model, props: PlayerProviderProps): boolean =>
  model.session !== null &&
  (props.screen === "Desktop" || isExpandedOn(model, props)) &&
  followsSound(model.session);

/**
 * Escape, while the bar is dragged: the drag is given up. It is heard on the
 * document, wherever the focus is, and nothing else hears it: the expanded
 * player's sheet, which closes by Escape, leaves it alone meanwhile
 * (`escapeTaken` in `kit/Sheet.ts`).
 */
const scrubEscape = HtmlSubscription.shortcuts([
  {
    key: "Escape",
    message: PlayerProviderMessage.PressedEscapeWhileScrubbing(),
    whileTyping: true,
    whileModal: true,
  },
]);

/** The player before anything is played. */
const initialPlayer: PlayerProviderModel = { lastOrder: 0, session: null, light: "Dark" };

/**
 * What the player makes of a message: what it holds then, what it asks of
 * the engine, and, when another track has become the one it holds, what the
 * shell is told and the view transition that is drawn with.
 */
const update = (
  $: Component.Update<
    PlayerProviderModel,
    PlayerProviderMessage,
    PlayerProviderEvents,
    PlayerProviderProps
  >,
  message: PlayerProviderMessage,
) => {
  const before = $.model;
  const outcome = stepOf(message)(before);
  const after = withLight(outcome.model);
  const ran = $.set(after).run(...outcome.commands);
  const failed =
    before.session?.playback._tag !== "Failed" && after.session?.playback._tag === "Failed";
  const step = failed ? ran.emit(PlayerProviderEvents.CouldNotSound()) : ran;
  const fromTrackId = before.session?.current.id ?? null;
  const trackId = after.session?.current.id ?? null;
  if (trackId === null || trackId === fromTrackId) return step;
  const told = step.emit(PlayerProviderEvents.ChangedTrack({ fromTrackId, trackId }));
  const types = trackTransitionOf(before, after, $.props);
  return types === undefined ? told : told.viewTransition(types);
};

/**
 * All the player does, apart from what is drawn in it.
 *
 * NOTE: a value of its own, so that a Story can be told of it: a Story runs
 * no headless component, and the player is one (`player.story.test.ts`).
 */
export const playerLogic = {
  init: (): PlayerProviderModel => initialPlayer,
  update,
  subscriptions: ({
    model,
    props,
  }: Readonly<{ model: PlayerProviderModel; props: PlayerProviderProps }>) => [
    // NOTE: the engine and the system's controls are listened to from the
    // first track played, and from then on.
    ...(model.session === null
      ? []
      : [
          Subscription.make("engineReports", engineReports),
          Subscription.make("mediaKeys", mediaKeys),
        ]),
    ...(drawsSoundProgress(model, props) ? [Subscription.make("soundPlace", soundPlaces)] : []),
    ...(model.session?.seek._tag === "Scrubbing" ? [scrubEscape] : []),
  ],
};

// THE PROVIDER

/**
 * The player over the app. It shares with whatever is drawn in it only what
 * a row or a page needs, three values that compare as they are, so that a
 * list is drawn again when one of its tracks changes state and not on every
 * second of progress. What the island needs, the whole session, is its part
 * (`session`, `light`), which the shell hands to the island.
 *
 * NOTE: `restore: false`, so that a reload finds nothing current (playback
 * rule 9).
 */
export const PlayerProvider = Html.component({
  name: "PlayerProvider",
  props: PlayerProviderProps,
  model: PlayerProviderModel,
  message: PlayerProviderMessage,
  events: PlayerProviderEvents,
  shares: {
    value: ({ model }) => ({
      playingTrackId: model.session?.current.id ?? null,
      playingStatus: model.session === null ? "Elsewhere" : statusOf(model.session.playback),
      /** Whether anything plays, for a track to be queued after it. */
      canQueue: model.session !== null,
    }),
    receives: [
      "RequestedTrack",
      "RequestedEnqueue",
      "RequestedPlay",
      "RequestedPause",
      "RequestedNext",
      "RequestedPrevious",
      "RequestedScrub",
      "RequestedSeek",
      "RequestedRetry",
      "RequestedQueueTrack",
      "RequestedMoveInQueue",
    ],
  },
  restore: false,
}).make({
  ...playerLogic,
  parts: (_, model) => ({ session: model.session, light: model.light }),
});

/**
 * The player's Commands, over the engine, the system's controls and the
 * catalog: what the shell provides for the one player there is, which stays
 * mounted for as long as the app runs (playback rule 4).
 * `Component.provide` takes no headless component, so they cannot be provided
 * on the player itself.
 *
 * NOTE: the engine itself is the platform's, and is named by the entry with
 * the rest of it (`resources` in `entry.ts`), one for the life of the page.
 * Provided by the shell, it would be the innermost one, and no test of the
 * app could put its own in its place.
 */
export const PlayerCommands = Layer.mergeAll(
  StartPlayback.layer,
  ResumePlayback.layer,
  PausePlayback.layer,
  SeekPlayback.layer,
  RefreshSource.layer.pipe(Layer.provide(TrackDetail.layer)),
  PublishNowPlaying.layer,
);
