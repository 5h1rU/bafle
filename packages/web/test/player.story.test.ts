import type { Track, TrackSummary } from "@bafle/domain/Catalog/Track";
import { Component, UiSchema } from "effect/ui";
import { BrowserHost, Html } from "effect/ui/html";
import { Story } from "effect/ui/testing";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import { TestClock } from "effect/testing";
import { describe, expect, test } from "vite-plus/test";
import type { EnginePhase, EngineReport } from "../src/player/audioEngine.ts";
import { CHOOSE_TRACK, ISLAND_APPEARS, coverTransitionName } from "../src/components/Artwork.ts";
import {
  PlayerProviderMessage as Message,
  PlayerCommands,
  PlayerProvider,
  PlayerProviderEvents,
  PlayerProviderModel,
  PlayerProviderProps,
  playerLogic,
  trackTransitionOf,
} from "../src/player/PlayerProvider.ts";
import {
  Playback,
  Seek,
  type Session,
  followsSound,
  lightAfter,
  statusOf,
} from "../src/player/session.ts";
import { MediaAction } from "../src/services/MediaSession.ts";
import { playableSource } from "../src/view/track.ts";
import { explicitTrack, fullTrack, silentTrack, track } from "./catalogFixtures.ts";
import { Answer, type CatalogScript, type Fakes, makeFakes, withHeldClock } from "./layers.ts";

// THE PLAYER, AS A STORY

// What the player makes of each thing it is asked and told: `PlayerProvider`'s
// `update`, and then the player mounted with its Commands over a fake engine,
// under a clock that stands still until it is moved.

type Model = PlayerProviderModel;

/** A third track with something to play, so a queue has a middle. */
const thirdTrack: TrackSummary = {
  ...track,
  id: silentTrack.id,
  title: silentTrack.title,
  previewUrl: "https://audio.test/tr-3.mp3",
};

const list: ReadonlyArray<TrackSummary> = [track, explicitTrack, thirdTrack];

/** What the player does, as a component a Story can be told of: a Story runs no headless component. */
const Player = Html.component({
  name: "Player",
  props: PlayerProviderProps,
  model: PlayerProviderModel,
  message: Message,
  events: PlayerProviderEvents,
  restore: false,
}).make({ ...playerLogic, view: (h) => h.div });

const EMPTY: Model = { lastOrder: 0, session: null, light: "Dark" };

/** What one message comes to: the Model after it, what it asks the runtime to do, and what the shell is told. */
const told = (from: Model, message: Message) => {
  const s = Story.start(Player, {});
  s.given(from).send(message);
  return {
    model: s.model,
    asked: s.pending.map(({ command }) => [command.name, command.args] as const),
    emitted: s.current.emitted,
  };
};

/** The Model after these messages, Commands unrun: an order given and never answered. */
const after = (from: Model, ...messages: ReadonlyArray<Message>): Model =>
  messages.reduce((model, message) => told(model, message).model, from);

const session = ({ session: held }: Model): Session => {
  if (held === null) throw new Error("Nothing was played");
  return held;
};

const playback = (model: Model): Playback => session(model).playback;

/** The engine's word, in answer to an order. */
const said = (
  order: number,
  phase: EnginePhase,
  more: Partial<Omit<EngineReport, "order" | "phase">> = {},
): Message =>
  Message.UpdatedEngineStatus({
    report: {
      order,
      phase,
      positionSeconds: 0,
      maybeDurationSeconds: Option.none(),
      bufferedSeconds: 0,
      isSeeking: false,
      ...more,
    },
  });

/** The listener tapped a track in a list. */
const tapped = (trackId: TrackSummary["id"]): Message => Message.RequestedTrack({ trackId, list });

/** The first track tapped in the list of three: asked for, and nothing heard from the engine. */
const acknowledged = after(EMPTY, tapped(track.id));

/** The same, with the engine saying it sounds, twelve seconds into thirty. */
const sounding = after(
  acknowledged,
  said(1, "Sounding", {
    positionSeconds: 12,
    maybeDurationSeconds: Option.some(30),
    bufferedSeconds: 20,
  }),
);

/** The middle track sounding: one before it in the queue, one after. */
const soundingMiddle = after(
  EMPTY,
  tapped(explicitTrack.id),
  said(1, "Sounding", { maybeDurationSeconds: Option.some(30) }),
);

const ids = (tracks: ReadonlyArray<TrackSummary>) => tracks.map(({ id }) => id);

const start = (order: number, source: string, positionSeconds = 0) => [
  "player/StartPlayback",
  { order, source, positionSeconds },
];

describe("a tap plays", () => {
  test("the track is the current one at once, the list is the queue, and nothing is claimed of the sound", () => {
    const { model, asked, emitted } = told(EMPTY, tapped(explicitTrack.id));
    expect(session(model).current.id).toBe(explicitTrack.id);
    expect(ids(session(model).earlier)).toEqual([track.id]);
    expect(ids(session(model).later)).toEqual([thirdTrack.id]);
    expect(session(model).cue).toBe("Chosen");
    // Asked for, not sounding: only the engine can say that it sounds.
    expect(playback(model)).toEqual(Playback.Acknowledged());
    expect(model.lastOrder).toBe(1);
    expect(asked).toEqual([
      start(1, "https://audio.test/tr-2.mp3"),
      ["WaitBeforeShowingActivity", { order: 1 }],
      [
        "player/PublishNowPlaying",
        {
          title: "Technologic",
          artist: "Daft Punk",
          album: "Human After All",
          maybeArtworkUrl: Option.none(),
        },
      ],
    ]);
    expect(emitted).toEqual([
      PlayerProviderEvents.ChangedTrack({ fromTrackId: null, trackId: explicitTrack.id }),
    ]);
  });

  test("the source is read from the catalog's field in one place", () => {
    expect(playableSource(track)).toEqual(Option.some("https://audio.test/tr-1.mp3"));
    expect(playableSource(silentTrack)).toEqual(Option.none());
  });

  test("a track with nothing to play cannot be started, and is not queued", () => {
    const refused = told(
      EMPTY,
      Message.RequestedTrack({ trackId: silentTrack.id, list: [track, silentTrack] }),
    );
    expect(refused.model).toEqual(EMPTY);
    expect(refused.asked).toEqual([]);
    expect(refused.emitted).toEqual([]);

    const queued = after(
      EMPTY,
      Message.RequestedTrack({ trackId: track.id, list: [track, silentTrack] }),
    );
    expect(session(queued).later).toEqual([]);
  });
});

describe("starting", () => {
  test("a start that sounds within the threshold never shows activity", () => {
    // Waiting for the first data is still only a wish to sound.
    const waiting = after(acknowledged, said(1, "Waiting"));
    expect(playback(waiting)).toEqual(Playback.Acknowledged());
    const sounds = after(waiting, said(1, "Sounding"));
    expect(playback(sounds)).toEqual(Playback.Sounding());
    // The timer set at the tap goes off after the sound started: there is nothing left to say.
    expect(
      playback(after(sounds, Message.CompletedWaitBeforeShowingActivity({ order: 1 }))),
    ).toEqual(Playback.Sounding());
  });

  test("a start that takes longer says so, and then sounds on the engine's word", () => {
    const slow = after(acknowledged, Message.CompletedWaitBeforeShowingActivity({ order: 1 }));
    expect(playback(slow)).toEqual(Playback.Starting());
    expect(playback(after(slow, said(1, "Waiting")))).toEqual(Playback.Starting());
    expect(playback(after(slow, said(1, "Sounding")))).toEqual(Playback.Sounding());
  });

  test("the engine's promise that it sounds changes nothing: its reports are the word", () => {
    expect(
      after(acknowledged, Message.CompletedStartPlayback({ order: 1, outcome: "Sounding" })),
    ).toEqual(acknowledged);
  });

  test("the length is the engine's, not the catalog's", () => {
    expect(track.durationSeconds).toBe(224);
    expect(session(sounding).maybeDurationSeconds).toEqual(Option.some(30));
    expect(session(sounding).positionSeconds).toBe(12);
    expect(session(sounding).bufferedSeconds).toBe(20);
  });
});

describe("the latest wish wins", () => {
  test("a second tap on the same track while it starts changes nothing", () => {
    const again = told(acknowledged, tapped(track.id));
    expect(again.model).toEqual(acknowledged);
    expect(again.asked).toEqual([]);
  });

  test("a tap on another track while the first starts replaces it, and the first's reports are dropped", () => {
    const other = told(acknowledged, tapped(explicitTrack.id));
    expect(session(other.model).current.id).toBe(explicitTrack.id);
    expect(other.model.lastOrder).toBe(2);
    expect(other.asked[0]).toEqual(start(2, "https://audio.test/tr-2.mp3"));
    expect(other.emitted).toEqual([
      PlayerProviderEvents.ChangedTrack({ fromTrackId: track.id, trackId: explicitTrack.id }),
    ]);
    // The first track starts sounding in the engine's eyes just before it
    // hears of the second; its timer and the system's answer come late too.
    expect(
      after(
        other.model,
        said(1, "Sounding"),
        Message.CompletedWaitBeforeShowingActivity({ order: 1 }),
        Message.CompletedStartPlayback({ order: 1, outcome: "Refused" }),
      ),
    ).toEqual(other.model);
  });

  test("a report that says nothing new leaves the Model the very same, to be drawn the very same", () => {
    const repeated = after(
      sounding,
      said(1, "Sounding", {
        positionSeconds: 12,
        maybeDurationSeconds: Option.some(30),
        bufferedSeconds: 20,
      }),
    );
    expect(repeated).toBe(sounding);
  });
});

describe("paused by the listener, stopped by the system", () => {
  test("pause is the listener's wish, and is a new order", () => {
    const paused = told(sounding, Message.RequestedPause());
    expect(playback(paused.model)).toEqual(Playback.Paused());
    expect(paused.model.lastOrder).toBe(2);
    expect(paused.asked).toEqual([["player/PausePlayback", { order: 2 }]]);
    expect(playback(after(paused.model, said(2, "Paused")))).toEqual(Playback.Paused());
  });

  test("play after a pause goes through acknowledged again", () => {
    const resumed = told(after(sounding, Message.RequestedPause()), Message.RequestedPlay());
    expect(playback(resumed.model)).toEqual(Playback.Acknowledged());
    expect(resumed.asked).toEqual([
      ["player/ResumePlayback", { order: 3 }],
      ["WaitBeforeShowingActivity", { order: 3 }],
    ]);
  });

  test("the system refusing to start the sound is not a pause, and pressing play is the way out", () => {
    const refused = after(
      acknowledged,
      Message.CompletedStartPlayback({ order: 1, outcome: "Refused" }),
    );
    expect(playback(refused)).toEqual(Playback.Stopped({ cause: "Refused" }));
    expect(told(refused, Message.RequestedPlay()).asked[0]).toEqual([
      "player/ResumePlayback",
      { order: 2 },
    ]);
    // One that arrives for a track already paused changes nothing.
    const paused = after(acknowledged, Message.RequestedPause());
    expect(after(paused, Message.CompletedStartPlayback({ order: 1, outcome: "Refused" }))).toEqual(
      paused,
    );
  });

  test("silence the listener did not ask for is the system's: a refusal before sound, an interruption after", () => {
    expect(playback(after(acknowledged, said(1, "Paused")))).toEqual(
      Playback.Stopped({ cause: "Refused" }),
    );
    const interrupted = after(sounding, said(1, "Paused", { positionSeconds: 14 }));
    expect(playback(interrupted)).toEqual(Playback.Stopped({ cause: "Interrupted" }));
    expect(session(interrupted).positionSeconds).toBe(14);
    // Sound that comes back by the system's hand is sound: the engine says so.
    expect(playback(after(interrupted, said(1, "Sounding")))).toEqual(Playback.Sounding());
  });

  test("a stall mid-track is waiting", () => {
    expect(playback(after(sounding, said(1, "Waiting")))).toEqual(Playback.Waiting());
  });

  test("a pause while the track starts is a pause, and the start's late word does not undo it", () => {
    const paused = after(acknowledged, Message.RequestedPause());
    expect(playback(paused)).toEqual(Playback.Paused());
    expect(after(paused, said(1, "Sounding"))).toEqual(paused);
  });

  test("progress moves the position and what is buffered, and nothing else", () => {
    const later = after(
      sounding,
      said(1, "Sounding", {
        positionSeconds: 13,
        maybeDurationSeconds: Option.some(30),
        bufferedSeconds: 30,
      }),
    );
    expect(later).toEqual({
      ...sounding,
      session: { ...session(sounding), positionSeconds: 13, bufferedSeconds: 30 },
    });
  });
});

describe("seeking", () => {
  const scrubbed = (positionSeconds: number) => Message.RequestedScrub({ positionSeconds });
  const sought = (positionSeconds: number) => Message.RequestedSeek({ positionSeconds });

  test("dragging moves the wish at once and asks nothing of the engine", () => {
    const dragged = told(sounding, scrubbed(22));
    expect(session(dragged.model).seek).toEqual(Seek.Scrubbing({ targetSeconds: 22 }));
    expect(dragged.asked).toEqual([]);
    expect(followsSound(session(dragged.model))).toBe(false);
  });

  test("letting go asks the engine, and the wish stands until the engine is there", () => {
    const left = told(after(sounding, scrubbed(22)), sought(22));
    expect(left.asked).toEqual([["player/SeekPlayback", { order: 2, positionSeconds: 22 }]]);
    expect(session(left.model).seek).toEqual(Seek.Seeking({ targetSeconds: 22 }));
    // Sound is not claimed across the order.
    expect(playback(left.model)).toEqual(Playback.Waiting());

    const onTheWay = after(left.model, said(2, "Waiting", { isSeeking: true }));
    expect(session(onTheWay).seek).toEqual(Seek.Seeking({ targetSeconds: 22 }));
    const there = after(onTheWay, said(2, "Sounding", { positionSeconds: 22 }));
    expect(session(there).seek).toEqual(Seek.Settled());
    expect(session(there).positionSeconds).toBe(22);
    expect(followsSound(session(there))).toBe(true);
  });

  test("a drag given up with Escape asks nothing, and the bar is where the engine has the sound, another bar", () => {
    const listens = (model: Model) => Story.start(Player, {}).given(model).subscriptions.join();
    const dragging = after(sounding, scrubbed(25));
    expect(listens(dragging)).toContain("keydown");
    const givenUp = told(dragging, Message.PressedEscapeWhileScrubbing());
    expect(givenUp.asked).toEqual([]);
    expect(session(givenUp.model)).toEqual({ ...session(sounding), dragsGivenUp: 1 });
    expect(listens(givenUp.model)).not.toContain("keydown");
    // Escape with no drag under way is not the player's.
    expect(after(sounding, Message.PressedEscapeWhileScrubbing())).toBe(sounding);
  });

  test("seeking while paused stays paused", () => {
    const moved = after(sounding, Message.RequestedPause(), sought(30));
    expect(playback(moved)).toEqual(Playback.Paused());
  });

  test("a seek made before the start was answered shows the start as slow: its timer was for the order before", () => {
    expect(playback(after(acknowledged, sought(1)))).toEqual(Playback.Starting());
  });

  test("the system's own bar asks the engine at once, for a place within the audio", () => {
    const movedTo = (positionSeconds: number) =>
      told(sounding, Message.MovedMediaPosition({ positionSeconds })).asked;
    expect(movedTo(21.5)).toEqual([["player/SeekPlayback", { order: 2, positionSeconds: 21.5 }]]);
    expect(movedTo(45)).toEqual([["player/SeekPlayback", { order: 2, positionSeconds: 30 }]]);
    expect(movedTo(-3)).toEqual([["player/SeekPlayback", { order: 2, positionSeconds: 0 }]]);
    // Before the engine has read a length there is nothing to move within.
    expect(after(acknowledged, Message.MovedMediaPosition({ positionSeconds: 5 }))).toEqual(
      acknowledged,
    );
  });
});

describe("a source that cannot be loaded", () => {
  const recovering = after(sounding, said(1, "Failed", { positionSeconds: 12 }));
  const refreshed: Track = { ...fullTrack, previewUrl: "https://audio.test/tr-1-fresh.mp3" };
  const answered = (fresh: Track, order = 1) =>
    Message.SucceededRefreshSource({ order, track: fresh });

  test("the catalog is asked again, once, and the fresh source is tried from where it stopped", () => {
    const failed = told(sounding, said(1, "Failed", { positionSeconds: 12 }));
    expect(playback(failed.model)).toEqual(Playback.Recovering());
    expect(failed.asked).toEqual([["player/RefreshSource", { order: 1, trackId: track.id }]]);
    // Not yet a failure: the shell is told nothing while it is asked again.
    expect(failed.emitted).toEqual([]);

    const retried = told(failed.model, answered(refreshed));
    expect(playback(retried.model)).toEqual(Playback.Starting());
    expect(session(retried.model).sourceRefresh).toBe("Tried");
    expect(playableSource(session(retried.model).current)).toEqual(
      Option.some("https://audio.test/tr-1-fresh.mp3"),
    );
    expect(retried.asked[0]).toEqual(start(2, "https://audio.test/tr-1-fresh.mp3", 12));
    // The same track, so nothing else has become the current one.
    expect(retried.emitted).toEqual([]);

    // A source that sounds is a good one: a later failure may ask the catalog again.
    expect(session(after(retried.model, said(2, "Sounding"))).sourceRefresh).toBe("Untried");

    // One that fails too is a failure, and the queue stays where it is.
    const again = told(retried.model, said(2, "Failed"));
    expect(playback(again.model)).toEqual(Playback.Failed());
    expect(again.asked).toEqual([]);
    // The shell is told, once, so that it has the catalog checked.
    expect(again.emitted).toEqual([PlayerProviderEvents.CouldNotSound()]);
    expect(told(again.model, said(2, "Failed")).emitted).toEqual([]);
    expect(session(again.model).current.id).toBe(track.id);
    expect(ids(session(again.model).later)).toEqual([explicitTrack.id, thirdTrack.id]);
  });

  test("a catalog that cannot answer, or answers with nothing to play, is a failure", () => {
    expect(playback(after(recovering, Message.FailedRefreshSource({ order: 1 })))).toEqual(
      Playback.Failed(),
    );
    expect(told(recovering, Message.FailedRefreshSource({ order: 1 })).emitted).toEqual([
      PlayerProviderEvents.CouldNotSound(),
    ]);
    expect(playback(after(recovering, answered({ ...fullTrack, previewUrl: null })))).toEqual(
      Playback.Failed(),
    );
  });

  test("the catalog's answer is dropped when the listener has moved on", () => {
    const movedOn = after(recovering, Message.RequestedNext());
    expect(after(movedOn, answered(refreshed))).toEqual(movedOn);
  });

  test("while the catalog is asked, what the engine says of the dead source changes nothing", () => {
    expect(after(recovering, said(1, "Paused"), said(1, "Failed"))).toEqual(recovering);
  });

  test("the bar moved while the catalog is asked gives no order, and the fresh source starts from there", () => {
    const moved = told(recovering, Message.RequestedSeek({ positionSeconds: 13 }));
    // No order: the catalog's answer was made for the latest one, and still has to count.
    expect(moved.model.lastOrder).toBe(recovering.lastOrder);
    expect(moved.asked).toEqual([]);
    expect(told(moved.model, answered(refreshed)).asked[0]).toEqual(
      start(2, "https://audio.test/tr-1-fresh.mp3", 13),
    );
  });

  test("Try again starts the track over, or asks the catalog when it is held with no source", () => {
    const failed = after(recovering, Message.FailedRefreshSource({ order: 1 }));
    const over = told(failed, Message.RequestedRetry());
    expect(session(over.model).sourceRefresh).toBe("Untried");
    expect(over.asked[0]).toEqual(start(2, "https://audio.test/tr-1.mp3"));

    const empty = after(recovering, answered({ ...fullTrack, previewUrl: null }));
    const asks = told(empty, Message.RequestedRetry());
    expect(playback(asks.model)).toEqual(Playback.Recovering());
    expect(asks.asked).toEqual([
      ["player/PausePlayback", { order: 2 }],
      ["player/RefreshSource", { order: 2, trackId: track.id }],
    ]);
    expect(playback(after(asks.model, answered(refreshed, 2)))).toEqual(Playback.Starting());
  });

  describe("a track held with nothing to play, come back to from another that sounds", () => {
    // The first track's source failed and the catalog answered without one.
    // Next, and the second track sounds, nine seconds into thirty.
    const onSecond = after(
      recovering,
      answered({ ...fullTrack, previewUrl: null }),
      Message.RequestedNext(),
      said(2, "Sounding", { positionSeconds: 2, maybeDurationSeconds: Option.some(30) }),
    );
    const back = told(onSecond, Message.RequestedPrevious());

    test("silences the engine as the catalog is asked, so the other track does not sound under its name", () => {
      expect(session(onSecond).current.id).toBe(explicitTrack.id);
      expect(session(back.model).current.id).toBe(track.id);
      expect(playback(back.model)).toEqual(Playback.Recovering());
      // The engine hears the order: what it says from here on is said of it.
      expect(back.asked).toEqual([
        ["player/PausePlayback", { order: 3 }],
        ["player/RefreshSource", { order: 3, trackId: track.id }],
      ]);
      // The length the engine read was the other track's.
      expect(session(back.model).maybeDurationSeconds).toEqual(Option.none());
      expect(session(back.model).positionSeconds).toBe(0);
    });

    test("takes nothing of what the engine says, which is of the other track", () => {
      const paused = after(back.model, Message.RequestedPause());
      expect(playback(paused)).toEqual(Playback.Paused());
      const more = { positionSeconds: 9, maybeDurationSeconds: Option.some(30) };
      expect(after(paused, said(4, "Paused", more), said(4, "Sounding", more))).toEqual(paused);
    });

    test("paused and played again, is asked of the catalog again and never resumed", () => {
      const paused = after(back.model, Message.RequestedPause());
      const played = told(paused, Message.RequestedPlay());
      expect(playback(played.model)).toEqual(Playback.Recovering());
      expect(played.asked).toEqual([
        ["player/PausePlayback", { order: 5 }],
        ["player/RefreshSource", { order: 5, trackId: track.id }],
      ]);
      // The catalog has a source now: it is the one that sounds.
      expect(told(played.model, answered(refreshed, 5)).asked[0]).toEqual(
        start(6, "https://audio.test/tr-1-fresh.mp3"),
      );
    });
  });
});

describe("the queue", () => {
  test("at the end of a track the next one starts by itself, and the shell is told", () => {
    const followed = told(soundingMiddle, said(1, "Ended", { positionSeconds: 30 }));
    expect(session(followed.model).current.id).toBe(thirdTrack.id);
    expect(ids(session(followed.model).earlier)).toEqual([track.id, explicitTrack.id]);
    expect(session(followed.model).cue).toBe("Followed");
    expect(playback(followed.model)).toEqual(Playback.Acknowledged());
    expect(session(followed.model).maybeDurationSeconds).toEqual(Option.none());
    expect(followed.asked[0]).toEqual(start(2, "https://audio.test/tr-3.mp3"));
    expect(followed.emitted).toEqual([
      PlayerProviderEvents.ChangedTrack({
        fromTrackId: explicitTrack.id,
        trackId: thirdTrack.id,
      }),
    ]);
    // The engine says the old track ended once more: it is no longer the one asked about.
    expect(after(followed.model, said(1, "Ended"))).toEqual(followed.model);
  });

  test("at the end of the queue it stops on the last track, rewound, ready to play again", () => {
    const last = after(EMPTY, tapped(thirdTrack.id), said(1, "Sounding", { positionSeconds: 29 }));
    const stopped = told(last, said(1, "Ended", { positionSeconds: 30 }));
    expect(playback(stopped.model)).toEqual(Playback.Paused());
    expect(session(stopped.model).positionSeconds).toBe(0);
    expect(stopped.asked).toEqual([["player/SeekPlayback", { order: 2, positionSeconds: 0 }]]);
    expect(told(stopped.model, Message.RequestedPlay()).asked[0]).toEqual([
      "player/ResumePlayback",
      { order: 3 },
    ]);
  });

  test("Next goes to the next track, and does nothing after the last", () => {
    const next = after(soundingMiddle, Message.RequestedNext());
    expect(session(next).current.id).toBe(thirdTrack.id);
    expect(session(next).cue).toBe("Chosen");
    expect(after(next, Message.RequestedNext())).toBe(next);
  });

  test("Previous goes to the track before in the first seconds, and to this one's start further in", () => {
    const at = (positionSeconds: number) =>
      after(
        soundingMiddle,
        said(1, "Sounding", { positionSeconds, maybeDurationSeconds: Option.some(30) }),
      );
    const before = after(at(3), Message.RequestedPrevious());
    expect(session(before).current.id).toBe(track.id);
    expect(ids(session(before).later)).toEqual([explicitTrack.id, thirdTrack.id]);

    const restarted = told(at(4), Message.RequestedPrevious());
    expect(session(restarted.model).current.id).toBe(explicitTrack.id);
    expect(restarted.asked).toEqual([["player/SeekPlayback", { order: 2, positionSeconds: 0 }]]);
  });

  test("Previous to a track queued again since it played takes it out of those to come", () => {
    const queuedAgain = after(soundingMiddle, Message.RequestedEnqueue({ track, place: "Next" }));
    expect(ids(session(queuedAgain).later)).toEqual([track.id, thirdTrack.id]);
    const back = after(queuedAgain, Message.RequestedPrevious());
    expect(session(back).current.id).toBe(track.id);
    expect(ids(session(back).later)).toEqual([explicitTrack.id, thirdTrack.id]);
  });

  test("Previous on the first track: back to its start, nowhere before it has sounded, over once stopped", () => {
    expect(told(sounding, Message.RequestedPrevious()).asked).toEqual([
      ["player/SeekPlayback", { order: 2, positionSeconds: 0 }],
    ]);
    expect(after(acknowledged, Message.RequestedPrevious())).toBe(acknowledged);
    const stopped = after(acknowledged, said(1, "Paused"));
    expect(told(stopped, Message.RequestedPrevious()).asked[0]?.[0]).toBe("player/StartPlayback");
  });

  test("a track queued next, or last, changes what comes and nothing that sounds, and is held once", () => {
    const outsider: TrackSummary = { ...thirdTrack, id: fullTrack.id };
    const next = told(
      soundingMiddle,
      Message.RequestedEnqueue({ track: thirdTrack, place: "Next" }),
    );
    expect(next.asked).toEqual([]);
    expect(next.emitted).toEqual([]);
    expect(ids(session(next.model).later)).toEqual([thirdTrack.id]);

    const queue = (from: Model, queued: TrackSummary, place: "Next" | "Last") =>
      ids(session(after(from, Message.RequestedEnqueue({ track: queued, place }))).later);
    expect(queue(sounding, thirdTrack, "Next")).toEqual([thirdTrack.id, explicitTrack.id]);
    expect(queue(sounding, explicitTrack, "Last")).toEqual([thirdTrack.id, explicitTrack.id]);
    expect(queue(soundingMiddle, { ...outsider }, "Last")).toEqual([thirdTrack.id, outsider.id]);
  });

  test("the current track, one with nothing to play, and anything before a first track are not queued", () => {
    const queueing = (queued: TrackSummary) =>
      Message.RequestedEnqueue({ track: queued, place: "Next" });
    expect(after(sounding, queueing(track), queueing(silentTrack))).toBe(sounding);
    expect(after(EMPTY, queueing(explicitTrack))).toEqual(EMPTY);
  });

  test("a song of the queue chosen starts once and keeps its place for Previous", () => {
    const jump = told(sounding, Message.RequestedQueueTrack({ index: 1, trackId: thirdTrack.id }));
    expect(jump.asked[0]).toEqual(start(2, "https://audio.test/tr-3.mp3"));
    expect(ids(session(jump.model).earlier)).toEqual([track.id, explicitTrack.id]);
    expect(session(jump.model).later).toEqual([]);
    // The song is no longer where it was pressed.
    expect(after(sounding, Message.RequestedQueueTrack({ index: 0, trackId: thirdTrack.id }))).toBe(
      sounding,
    );
  });

  test("a song of the queue put down elsewhere changes the order, and nothing sounds differently", () => {
    const moved = told(sounding, Message.RequestedMoveInQueue({ from: 0, to: 1 }));
    expect(ids(session(moved.model).later)).toEqual([thirdTrack.id, explicitTrack.id]);
    expect(moved.asked).toEqual([]);
    expect(after(sounding, Message.RequestedMoveInQueue({ from: 1, to: 1 }))).toBe(sounding);
    expect(after(sounding, Message.RequestedMoveInQueue({ from: 5, to: 0 }))).toBe(sounding);
  });
});

describe("the current track's own controls", () => {
  test("tapping its row, or its page's control, stops the sound and brings it back", () => {
    const paused = told(sounding, tapped(track.id));
    expect(paused.asked).toEqual([["player/PausePlayback", { order: 2 }]]);
    expect(session(paused.model).later).toEqual(session(sounding).later);
    expect(told(paused.model, tapped(track.id)).asked[0]).toEqual([
      "player/ResumePlayback",
      { order: 3 },
    ]);
  });

  test("what a row shows of the player is read from the player, in plain words", () => {
    expect(statusOf(playback(acknowledged))).toBe("Chosen");
    expect(statusOf(playback(sounding))).toBe("Sounding");
    expect(statusOf(Playback.Recovering())).toBe("Starting");
  });

  test("the keys of a headset or a lock screen do what the island's controls do", () => {
    const paused = after(sounding, Message.RequestedPause());
    const pairs: ReadonlyArray<readonly [Model, "Pause" | "Play" | "Next" | "Previous", Message]> =
      [
        [sounding, "Pause", Message.RequestedPause()],
        [paused, "Play", Message.RequestedPlay()],
        [soundingMiddle, "Next", Message.RequestedNext()],
        [soundingMiddle, "Previous", Message.RequestedPrevious()],
      ];
    for (const [from, key, click] of pairs) {
      const byKey = told(from, Message.PressedMediaKey({ key }));
      const byClick = told(from, click);
      const changedTrack = session(from).current.id !== session(byClick.model).current.id;
      expect(session(byKey.model)).toEqual({
        ...session(byClick.model),
        cue: changedTrack ? "Remote" : session(byClick.model).cue,
      });
      expect(byKey.asked).toEqual(byClick.asked);
    }
  });

  test("before anything is played there is nothing to control", () => {
    expect(after(EMPTY, Message.RequestedPlay(), said(0, "Idle"))).toEqual(EMPTY);
  });
});

describe("the island's light", () => {
  test("only the engine's word that there is sound sets it going, and silence puts it to rest", () => {
    expect(EMPTY.light).toBe("Dark");
    expect(acknowledged.light).toBe("Dark");
    expect(sounding.light).toBe("Travelling");
    expect(after(sounding, Message.RequestedPause()).light).toBe("Resting");
    expect(after(sounding, said(1, "Waiting")).light).toBe("Resting");
    // Going on to another track does not halt it.
    expect(after(sounding, Message.RequestedNext()).light).toBe("Travelling");
    // A light that never travelled stays dark.
    expect(lightAfter("Dark", Playback.Stopped({ cause: "Refused" }))).toBe("Dark");
    expect(lightAfter("Resting", Playback.Starting())).toBe("Resting");
  });
});

describe("the view transition a track put in the player is drawn with", () => {
  test("the first brings the island with its cover, and any later one only its cover", () => {
    expect(trackTransitionOf(EMPTY, acknowledged, { inputMethod: "Pointer" })).toEqual([
      CHOOSE_TRACK,
      coverTransitionName(track.id),
      ISLAND_APPEARS,
    ]);
    const next = after(sounding, Message.RequestedNext());
    expect(trackTransitionOf(sounding, next, { inputMethod: "Pointer" })).toEqual([
      CHOOSE_TRACK,
      coverTransitionName(explicitTrack.id),
    ]);
  });

  test("none for the keys, for a track that followed or that a headset asked for, or for the same track", () => {
    expect(trackTransitionOf(EMPTY, acknowledged, { inputMethod: "Keyboard" })).toBeUndefined();
    const followed = after(soundingMiddle, said(1, "Ended"));
    expect(trackTransitionOf(soundingMiddle, followed, { inputMethod: "Pointer" })).toBeUndefined();
    const remote = after(soundingMiddle, Message.PressedMediaKey({ key: "Next" }));
    expect(trackTransitionOf(soundingMiddle, remote, { inputMethod: "Pointer" })).toBeUndefined();
    expect(trackTransitionOf(acknowledged, sounding, { inputMethod: "Pointer" })).toBeUndefined();
  });

  test("none of the player's while it is expanded, or expands on the track chosen: the shell draws those", () => {
    const next = after(sounding, Message.RequestedNext());
    expect(trackTransitionOf(sounding, next, { pageTrackId: track.id })).toBeUndefined();
    expect(trackTransitionOf(EMPTY, acknowledged, { pageTrackId: track.id })).toBeUndefined();
    expect(trackTransitionOf(EMPTY, acknowledged, { pageTrackId: thirdTrack.id })).toBeDefined();
  });
});

describe("what is listened to", () => {
  const listening = (model: Model, props: PlayerProviderProps = {}) => {
    const s = Story.start(Player, props);
    return s.given(model).subscriptions;
  };

  test("the engine and the system's controls from the first track on, and nothing before it", () => {
    expect(listening(EMPTY)).toEqual([]);
    expect(listening(acknowledged)).toEqual(["engineReports", "mediaKeys"]);
  });

  test("the sound's place only while a bar is drawn and follows the sound (playback rule 2)", () => {
    const compact = { screen: "Compact" } as const;
    const desktop = { screen: "Desktop" } as const;
    expect(listening(sounding, compact)).not.toContain("soundPlace");
    expect(listening(sounding, desktop)).toContain("soundPlace");
    // Expanded, on the page of the track it holds and on no other.
    expect(listening(sounding, { ...compact, pageTrackId: track.id })).toContain("soundPlace");
    expect(listening(sounding, { ...compact, pageTrackId: thirdTrack.id })).not.toContain(
      "soundPlace",
    );
    expect(listening(acknowledged, desktop)).not.toContain("soundPlace");
    expect(
      listening(after(sounding, Message.RequestedScrub({ positionSeconds: 3 })), desktop),
    ).not.toContain("soundPlace");
    expect(listening(after(sounding, Message.RequestedPause()), desktop)).not.toContain(
      "soundPlace",
    );
  });
});

// THE PLAYER OVER A FAKE ENGINE

const AskerMessage = UiSchema.TaggedEnum({ Pressed: { trackId: Schema.String } });

/** Something drawn in the player that asks it for a track, as a row's page does, and says what it shares. */
const Asker = Html.component({
  name: "Asker",
  model: Schema.Struct({}),
  message: AskerMessage,
  reads: { player: PlayerProvider },
}).make({
  init: () => ({}),
  update: ($, { trackId }) =>
    $.send(
      PlayerProvider,
      Message.RequestedTrack({
        trackId: list.find(({ id }) => id === trackId)?.id ?? track.id,
        list,
      }),
    ),
  view: (h) =>
    h.div.children(
      h.output.children(
        `${h.reads.player.playingTrackId ?? "nothing"} ${h.reads.player.playingStatus}`,
      ),
      list.map(({ id }) =>
        h.button
          .key(id)
          .attr("id", `asker-${id}`)
          .on("click", AskerMessage.Pressed({ trackId: id })),
      ),
    ),
});

const OwnerMessage = UiSchema.TaggedEnum({ ChangedTrack: { trackId: Schema.String } });

/** An owner of the player on a desktop's screen, as the shell is, with the player's Commands. */
const Owner = Html.component({
  name: "Owner",
  model: Schema.Struct({ heard: Schema.Array(Schema.String) }),
  message: OwnerMessage,
  restore: false,
})
  .make({
    init: () => ({ heard: [] }),
    update: ($, { trackId }) => $.evolve({ heard: (heard) => [...heard, trackId] }),
    view: (h) =>
      PlayerProvider(h, {
        props: { screen: "Desktop", inputMethod: "Pointer" },
        onEmit: {
          ChangedTrack: ({ trackId }) => OwnerMessage.ChangedTrack({ trackId }),
          CouldNotSound: () => undefined,
        },
        view: () => Asker(h, {}),
      }),
  })
  .pipe(Component.provide(PlayerCommands));

type Mounted = Readonly<{
  fakes: Fakes;
  heard: () => ReadonlyArray<string>;
  /** Presses the control that asks for a track, and says how many orders the engine had taken as the press ended. */
  press: (trackId: string) => Effect.Effect<number>;
  /** What the player shares with whatever is drawn in it, as it was last drawn. */
  shared: () => string;
  wait: (milliseconds: number) => Effect.Effect<void>;
  rest: Effect.Effect<void>;
}>;

/** Real time, for what goes by it: the document and promises. */
const settle: Effect.Effect<void> = Effect.promise(
  () => new Promise((resolve) => setTimeout(resolve, 60)),
);

const mounted = (
  script: CatalogScript,
  then: (player: Mounted) => Effect.Effect<void, unknown, TestClock.TestClock | Scope.Scope>,
): Promise<void> => {
  const fakes = makeFakes(script);
  return Effect.gen(function* () {
    const container = document.createElement("div");
    document.body.append(container);
    yield* Effect.addFinalizer(() => Effect.sync(() => container.remove()));
    const root = yield* BrowserHost.mountEffect(Owner, {}, container, { head: false });
    yield* settle;
    yield* then({
      fakes,
      heard: () => root.model()?.heard ?? [],
      press: (trackId) =>
        Effect.promise(async () => {
          const asker = container.querySelector(`#asker-${CSS.escape(trackId)}`);
          if (!(asker instanceof HTMLElement)) throw new Error(`Nothing asks for ${trackId}`);
          asker.click();
          // A microtask later, which is still the press's own task.
          await Promise.resolve();
          return fakes.engine.orders.length;
        }).pipe(Effect.tap(() => settle)),
      shared: () => container.querySelector("output")?.textContent ?? "",
      wait: (milliseconds) => Effect.andThen(TestClock.adjust(milliseconds), settle),
      rest: settle,
    });
  }).pipe(Effect.scoped, Effect.provide(fakes.layer), withHeldClock, Effect.runPromise);
};

describe("the player over a fake engine", () => {
  test("gives each order a number, says the sound only on the engine's word, and tells the shell of the track", () =>
    mounted({}, ({ fakes, heard, press, rest, shared }) =>
      Effect.gen(function* () {
        const { engine } = fakes;
        expect(shared()).toBe("nothing Elsewhere");
        yield* press(track.id);
        expect(engine.orders).toEqual([
          { _tag: "Start", order: 1, source: track.previewUrl, positionSeconds: 0 },
        ]);
        expect(heard()).toEqual([track.id]);
        expect(shared()).toBe(`${track.id} Chosen`);

        engine.say({ phase: "Sounding", maybeDurationSeconds: Option.some(30) });
        yield* rest;
        expect(shared()).toBe(`${track.id} Sounding`);

        yield* press(explicitTrack.id);
        expect(engine.orders.at(-1)).toMatchObject({ _tag: "Start", order: 2 });
        // What the engine says of the first order is of a wish the listener no longer has.
        engine.say({ order: 1, phase: "Failed" });
        yield* rest;
        expect(shared()).toBe(`${explicitTrack.id} Chosen`);
        expect(heard()).toEqual([track.id, explicitTrack.id]);
        expect(fakes.mediaSession.published.map(({ title }) => title)).toEqual([
          track.title,
          explicitTrack.title,
        ]);
      }),
    ));

  test("shows activity once a start has taken 400 ms, and not before (playback rule 6)", () =>
    mounted({}, ({ press, shared, wait }) =>
      Effect.gen(function* () {
        yield* press(track.id);
        yield* wait(399);
        expect(shared()).toBe(`${track.id} Chosen`);
        yield* wait(1);
        expect(shared()).toBe(`${track.id} Starting`);
      }),
    ));

  test("asks the catalog once for a source that failed, anew, and says so if the fresh one fails (playback rule 7)", () =>
    mounted(
      {
        TrackDetail: [
          Answer.value({ ...fullTrack, previewUrl: "https://audio.test/fresh-1.mp3" }),
          Answer.value({ ...fullTrack, previewUrl: "https://audio.test/fresh-2.mp3" }),
        ],
      },
      ({ fakes, press, rest, shared }) =>
        Effect.gen(function* () {
          const { catalog, engine } = fakes;
          yield* press(track.id);
          engine.say({ phase: "Sounding", positionSeconds: 12 });
          engine.say({ phase: "Failed", positionSeconds: 12 });
          yield* rest;
          expect(catalog.calls.map(({ read }) => read)).toEqual(["TrackDetail"]);
          expect(engine.orders.at(-1)).toEqual({
            _tag: "Start",
            order: 2,
            source: "https://audio.test/fresh-1.mp3",
            positionSeconds: 12,
          });

          engine.say({ phase: "Failed" });
          yield* rest;
          expect(shared()).toBe(`${track.id} Failed`);
          expect(catalog.calls).toHaveLength(1);
          expect(engine.orders).toHaveLength(2);

          // Tapped again it starts over, and should that source fail the
          // catalog is asked again, and not its first answer taken twice.
          yield* press(track.id);
          engine.say({ phase: "Failed" });
          yield* rest;
          expect(catalog.calls).toHaveLength(2);
          expect(engine.orders.at(-1)).toMatchObject({ source: "https://audio.test/fresh-2.mp3" });
        }),
    ));

  test("a catalog that does not answer within ten seconds is a failure", () =>
    mounted({ TrackDetail: [Answer.unanswered] }, ({ fakes, press, rest, shared, wait }) =>
      Effect.gen(function* () {
        yield* press(track.id);
        fakes.engine.say({ phase: "Failed" });
        yield* rest;
        expect(shared()).toBe(`${track.id} Starting`);
        yield* wait(10_000);
        expect(shared()).toBe(`${track.id} Failed`);
      }),
    ));

  test("the system's controls do what the player's do (playback rule 14)", () =>
    mounted({}, ({ fakes, press, rest }) =>
      Effect.gen(function* () {
        const { engine, mediaSession } = fakes;
        expect(mediaSession.isListening()).toBe(false);
        yield* press(track.id);
        engine.say({ phase: "Sounding", maybeDurationSeconds: Option.some(30) });
        yield* rest;
        expect(mediaSession.isListening()).toBe(true);
        mediaSession.use(MediaAction.movedTo(21));
        yield* rest;
        expect(engine.orders.at(-1)).toEqual({ _tag: "Seek", order: 2, positionSeconds: 21 });
        mediaSession.use(MediaAction.pressed("Pause"));
        yield* rest;
        expect(engine.orders.at(-1)).toEqual({ _tag: "Pause", order: 3 });
        mediaSession.use(MediaAction.pressed("Next"));
        yield* rest;
        expect(engine.orders.at(-1)).toMatchObject({
          _tag: "Start",
          source: explicitTrack.previewUrl,
        });
      }),
    ));

  test("starts the sound in the press's own task (playback rule 5)", () =>
    mounted({}, ({ press }) =>
      Effect.gen(function* () {
        expect(yield* press(track.id)).toBe(1);
      }),
    ));
});
