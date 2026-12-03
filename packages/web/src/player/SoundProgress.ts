import type { Html } from "effect/ui/html";
import { Slider } from "effect/ui/kit";
import * as Option from "effect/Option";
import { type TimeSpan, formatDuration, timeSpanOf } from "../view/time.ts";
import type { ControlMessages } from "./controls.ts";
import { type Session, isAwaitingFirstSound, shownPositionSeconds } from "./session.ts";
import type { Words } from "../words/words.ts";

// THE PROGRESS OF THE SOUND

// The bar of the sound's progress, over ui-kit's `Slider`, which is told where
// the sound is and says where the listener moves it: every place on the way
// (`Moved`), which is only a wish, and the place it was left at, by letting go
// or by a key (`Committed`), which the engine is asked for.
//
// NOTE: the kit's slider keeps the focus on a range input hidden in its thumb,
// so the thumb's ring is drawn by what it holds
// (`group-has-focus-visible/thumb`). Nor does the kit's hear Escape: while the
// bar is dragged the player does (`scrubEscape` in `PlayerProvider.ts`), and
// counts the drags given up (`dragsGivenUp`).

/** Where the progress bar stands: in the chin of the island of a desktop's screen, or on the expanded player's sheet. */
type SeekPlace = "OnIsland" | "OnSheet";

/** The slider steps by whole seconds: an arrow key moves one, Page Up and Down ten. */
const SEEK_STEP_SECONDS = 1;

// NOTE: a time has a box of a fixed size that lays out nothing outside
// itself (`contain`). The elapsed time changes once a second while there is
// sound, and it is the one thing in the player whose change is a change of
// layout. The player is drawn in a box that scrolls and snaps (the sheet's),
// and a browser that lays such a box out again may put it back on the place
// it last rested at, which under a swipe is the sheet whole: a tick of the
// clock must not reach that box. Beside the island's bar, in its chin, there
// is less room than on the sheet, and the times are drawn smaller. The box is
// as wide as the track's longest time, counted down (`−1:58:29`): a set of
// an hour was cut to `−58:2`.
const TIME_CLASSES: Readonly<Record<SeekPlace, Readonly<Record<TimeSpan, string>>>> = {
  OnIsland: {
    Minutes:
      "h-4 shrink-0 overflow-hidden leading-4 font-demi tabular-nums [contain:strict] w-8.5 text-11",
    TensOfMinutes:
      "h-4 shrink-0 overflow-hidden leading-4 font-demi tabular-nums [contain:strict] w-[6.5ch] text-11",
    Hours:
      "h-4 shrink-0 overflow-hidden leading-4 font-demi tabular-nums [contain:strict] w-[8.5ch] text-11",
  },
  OnSheet: {
    Minutes:
      "h-4 shrink-0 overflow-hidden leading-4 font-demi tabular-nums [contain:strict] w-11 text-xs",
    TensOfMinutes:
      "h-4 shrink-0 overflow-hidden leading-4 font-demi tabular-nums [contain:strict] w-11 text-xs",
    Hours:
      "h-4 shrink-0 overflow-hidden leading-4 font-demi tabular-nums [contain:strict] w-[8.5ch] text-xs",
  },
};

/** What is left of the track to play, as the listener reads it: counted down. */
const formatRemaining = (seconds: number): string => `−${formatDuration(Math.max(0, seconds))}`;

const fractionOfDuration = (seconds: number, duration: number): number =>
  Math.max(0, Math.min(1, seconds / duration));

/**
 * What the listener is told of where the sound is: whole seconds, as the
 * slider's keys move it, and the audio's whole length at its end. The engine
 * says the fraction too, which is the bar's to draw. The time played and
 * the time left are both counted from this, so the two change together.
 */
const countedSeconds = (seconds: number, duration: number): number =>
  seconds >= duration ? duration : Math.floor(seconds);

/**
 * How the bar is drawn in each place it stands: the box it lies in, the rail
 * it runs on, the dot that is moved along it, and how much around the dot
 * answers a press.
 */
// NOTE: on the island the bar lies in the chin under the island's body,
// which is lower than a finger is wide, and the room round the bar and its
// dot is a pointer's: a finger's would reach up over the track's words.
const SEEK_LOOKS: Readonly<
  Record<SeekPlace, Readonly<{ place: string; rail: string; dot: string; reach: string }>>
> = {
  OnIsland: {
    place: "group/seek relative flex w-full touch-none items-center h-6",
    rail: "relative touch-none [container-type:inline-size] h-1 w-full cursor-pointer rounded-full before:absolute before:inset-x-0 before:content-[''] bg-on-island/20 before:-inset-y-2.5",
    dot: "rounded-full shadow group-has-focus-visible/thumb:outline-2 group-has-focus-visible/thumb:outline-offset-2 group-has-focus-visible/thumb:outline-accent group-data-dragging/seek:scale-125 size-2.5 bg-on-island",
    reach: "size-6",
  },
  OnSheet: {
    place: "group/seek relative flex w-full touch-none items-center h-11",
    rail: "relative touch-none [container-type:inline-size] h-1 w-full cursor-pointer rounded-full before:absolute before:inset-x-0 before:content-[''] bg-player-rail before:-inset-y-5",
    dot: "rounded-full shadow group-has-focus-visible/thumb:outline-2 group-has-focus-visible/thumb:outline-offset-2 group-has-focus-visible/thumb:outline-accent group-data-dragging/seek:scale-125 size-3 bg-ink",
    reach: "size-11",
  },
};

/** How the bar goes to a place: the sound's at the sound's pace, and any other at once. */
// NOTE: the bar is sent to the place the player says the sound is, and takes
// 350 ms to get there. While the sound goes on the player is told that place
// every 250 ms (`SOUND_PLACE_EVERY` in `PlayerProvider.ts`), to the fraction,
// so the bar is always on its way to a place just said: it moves at the pace
// of the sound, a third of a second behind it, and the movement is the
// browser's own, with nothing of the app's running for it. The time is
// longer than the places are apart on purpose. A bar given just the time
// until the next place had arrived whenever that one came late, and stood
// still until it did; this one makes up what it is out by at each place
// said, and a place said late finds it still moving. Paused, or out of data,
// it comes to rest on the last place said the same way.
//
// Two things it does not travel to. A place the listener wants (`seek`): the
// bar stands there at once, under the finger. And the start of another
// track: a bar that travelled back from the end of the last would be seen to
// rewind.
const GLIDES = {
  Glides: "motion-safe:transition-transform motion-safe:duration-[350ms] motion-safe:ease-linear",
  AtOnce: "transition-none",
} as const;

const BUFFERED_CLASS =
  "pointer-events-none absolute inset-0 origin-left rounded-full bg-muted/40 motion-safe:transition-transform motion-safe:duration-300";

const PLAYED_CLASS =
  "absolute inset-0 origin-left pointer-events-none rounded-full bg-island-control";

const THUMB_CLASS =
  "group/thumb absolute left-0 top-1/2 flex touch-none -translate-y-1/2 cursor-grab items-center justify-center rounded-full outline-none group-data-dragging/seek:cursor-grabbing";

/**
 * The bar: thin, with a target that is not. The rail answers a press well
 * above and below it, and the thumb is wide around a small dot. Behind the
 * part played lies the part the engine holds. While the listener is seeking
 * it stands where they want to be, and is drawn as a wish until the engine
 * says the sound is there.
 */
// NOTE: the part played and the thumb are each placed by a transform, and
// not by the place the slider says on them (`--slider-thumb-position`): a
// width and a left are laid out again for every frame they move in.
//
// It is keyed by the track: a drag under way as another track begins is of
// a bar that is gone. So is a drag given up with Escape, and the bar is keyed
// by how many were too.
const SeekBar = <M>(
  h: Html.H<M>,
  words: Words,
  session: Session,
  durationSeconds: number,
  place: SeekPlace,
  messages: ControlMessages<M>,
) => {
  const { current, seek, playback } = session;
  const look = SEEK_LOOKS[place];
  const isWish = seek._tag !== "Settled";
  const played = fractionOfDuration(shownPositionSeconds(session), durationSeconds);
  const glide = GLIDES[isWish || isAwaitingFirstSound(playback) ? "AtOnce" : "Glides"];
  const shownSeconds = countedSeconds(shownPositionSeconds(session), durationSeconds);

  return Slider(h, {
    key: `${current.id}/${session.dragsGivenUp}`,
    props: {
      value: shownSeconds,
      min: 0,
      max: durationSeconds,
      step: SEEK_STEP_SECONDS,
    },
    onEmit: {
      Moved: ({ value }) =>
        typeof value === "number" ? messages.MovedSeek({ positionSeconds: value }) : undefined,
      Committed: ({ value }) =>
        typeof value === "number" ? messages.CommittedSeek({ positionSeconds: value }) : undefined,
    },
    view: (slider) =>
      slider
        .root(h.div)
        .attr("data-seek", seek._tag)
        .class(look.place)
        .children(
          slider
            .control(slider.track(h.div))
            .class(look.rail)
            .children(
              h.div
                .attr("data-buffered", "")
                .class(BUFFERED_CLASS)
                .style({
                  transform: `scaleX(${fractionOfDuration(session.bufferedSeconds, durationSeconds)})`,
                }),
              h.div
                .attr("data-played", "")
                .class(PLAYED_CLASS, glide, isWish ? "opacity-50" : undefined)
                .style({ transform: `scaleX(${played})` }),
              slider
                .thumb({
                  element: h.div
                    // cqw is relative to the track; 50% is half the thumb's own hit area.
                    .style({ transform: `translateX(calc(${played * 100}cqw - 50%))` })
                    .class(THUMB_CLASS, look.reach, glide),
                  input: h.input.attrs({
                    "aria-label": words.player.seek(current.title),
                    "aria-valuetext": words.player.playedOf(
                      formatDuration(shownSeconds),
                      formatDuration(durationSeconds),
                    ),
                  }),
                })
                .children(h.span.class(look.dot, isWish ? "opacity-60" : undefined)),
            ),
        ),
  });
};

// NOTE: the chin runs from past the cover to just before the swell, whatever
// the island's width, and what is in it stands a little above its middle:
// its foot is round.
const ISLAND_PROGRESS_CLASS =
  "absolute top-11 right-30 left-20.5 flex h-6.25 items-center gap-2 pb-1.75";

/** The time played: a wish while the listener is seeking, and the engine's word otherwise. */
const ELAPSED_COLORS: Readonly<Record<SeekPlace, Readonly<Record<"wish" | "fact", string>>>> = {
  OnIsland: { wish: "text-accent", fact: "text-island-muted" },
  OnSheet: { wish: "text-accent", fact: "text-player-time" },
};

/** The time played stands out while it is waited for: the sound is on its way to it, or has run out of data. */
const isElapsedWaiting = ({ seek, playback }: Session): boolean =>
  seek._tag === "Seeking" || playback._tag === "Waiting";

const WAITS_CLASS = "animate-pulse motion-reduce:animate-none";

/**
 * The progress of the sound on the island of a desktop's screen, where the
 * player does not expand and the bar has no sheet to stand on: in the chin
 * under the island's body (design/desktop.pen; `chinUnderside` in
 * view/islandOutline.ts), with the time played before it and the time left
 * after it. The bar is dragged, pressed, or moved with the keys. Before the
 * engine has read the audio's length there is no bar to move along, and an
 * empty one stands for it.
 */
export const IslandProgress = <M>(
  h: Html.H<M>,
  words: Words,
  session: Session,
  messages: ControlMessages<M>,
) =>
  h.div.class(ISLAND_PROGRESS_CLASS).children(
    Option.match(session.maybeDurationSeconds, {
      onNone: () => [
        h.span
          .key("elapsed")
          .class(
            TIME_CLASSES.OnIsland[timeSpanOf(session.positionSeconds)],
            "text-right text-island-muted",
          )
          .children(formatDuration(session.positionSeconds)),
        h.div
          .key("no-bar")
          .attr("aria-hidden", "true")
          .class("flex h-6 min-w-0 flex-1 items-center")
          .children(
            h.div.class(
              "h-1 w-full rounded-full bg-on-island/20",
              session.playback._tag === "Starting" ? WAITS_CLASS : undefined,
            ),
          ),
        h.span
          .key("remaining")
          .attr("aria-hidden", "true")
          .class(TIME_CLASSES.OnIsland.Minutes, "text-left text-island-muted")
          .children("–:––"),
      ],
      onSome: (durationSeconds) => {
        const shownSeconds = countedSeconds(shownPositionSeconds(session), durationSeconds);
        const elapsed = session.seek._tag === "Settled" ? "fact" : "wish";
        return [
          h.span
            .key("elapsed")
            .attr("data-elapsed", elapsed)
            .class(
              TIME_CLASSES.OnIsland[timeSpanOf(durationSeconds)],
              "text-right",
              ELAPSED_COLORS.OnIsland[elapsed],
              isElapsedWaiting(session) ? WAITS_CLASS : undefined,
            )
            .children(formatDuration(shownSeconds)),
          h.div
            .key("bar")
            .class("min-w-0 flex-1")
            .children(SeekBar(h, words, session, durationSeconds, "OnIsland", messages)),
          h.span
            .key("remaining")
            .attr("data-remaining", "")
            .class(
              TIME_CLASSES.OnIsland[timeSpanOf(durationSeconds)],
              "text-left text-island-muted",
            )
            .children(formatRemaining(durationSeconds - shownSeconds)),
        ];
      },
    }),
  );

// NOTE: the bar is four pixels of a place forty-four high, which is what a
// finger needs. The place is drawn in over the pieces around it, so that
// the bar stands seven pixels under the cover and the times ten under the
// bar, as they are drawn, and the block is thirty-nine high.
const SHEET_PROGRESS_CLASS = "-mt-[13px] h-[3.25rem]";
const SHEET_TIMES_CLASS = "-mt-[10px] flex justify-between";

/**
 * The progress of the sound on the expanded player's sheet: the bar, with
 * the time played and the time left under its two ends. Before the engine
 * has read the audio's length there is no bar to move along, and an empty
 * one stands for it.
 */
export const SheetProgress = <M>(
  h: Html.H<M>,
  words: Words,
  session: Session,
  messages: ControlMessages<M>,
) =>
  h.div.class(SHEET_PROGRESS_CLASS).children(
    Option.match(session.maybeDurationSeconds, {
      onNone: () => [
        h.div
          .key("no-bar")
          .attr("aria-hidden", "true")
          .class("flex h-11 items-center")
          .children(
            h.div.class(
              "h-1 w-full rounded-full bg-player-rail",
              session.playback._tag === "Starting" ? WAITS_CLASS : undefined,
            ),
          ),
        h.div
          .key("times")
          .class(SHEET_TIMES_CLASS)
          .children(
            h.span
              .class(
                TIME_CLASSES.OnSheet[timeSpanOf(session.positionSeconds)],
                "text-left text-player-time",
              )
              .children(formatDuration(session.positionSeconds)),
            h.span
              .attr("aria-hidden", "true")
              .class(TIME_CLASSES.OnSheet.Minutes, "text-right text-player-time")
              .children("–:––"),
          ),
      ],
      onSome: (durationSeconds) => {
        const shownSeconds = countedSeconds(shownPositionSeconds(session), durationSeconds);
        const elapsed = session.seek._tag === "Settled" ? "fact" : "wish";
        return [
          SeekBar(h, words, session, durationSeconds, "OnSheet", messages),
          h.div
            .key("times")
            .class(SHEET_TIMES_CLASS)
            .children(
              h.span
                .attr("data-elapsed", elapsed)
                .class(
                  TIME_CLASSES.OnSheet[timeSpanOf(durationSeconds)],
                  "text-left",
                  ELAPSED_COLORS.OnSheet[elapsed],
                  isElapsedWaiting(session) ? WAITS_CLASS : undefined,
                )
                .children(formatDuration(shownSeconds)),
              h.span
                .attr("data-remaining", "")
                .class(
                  TIME_CLASSES.OnSheet[timeSpanOf(durationSeconds)],
                  "text-right text-player-time",
                )
                .children(formatRemaining(durationSeconds - shownSeconds)),
            ),
        ];
      },
    }),
  );
