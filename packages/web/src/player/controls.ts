import type { TrackSummary } from "@bafle/domain/Catalog/Track";
import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { coverTransitionName } from "../components/Artwork.ts";
import { PressButton } from "../components/Control.ts";
import { NoteIcon, PauseIcon, PlayIcon, RetryIcon, SpinnerIcon } from "../components/Icon.ts";
import { PlayerProviderMessage } from "./PlayerProvider.ts";
import {
  type Playback,
  type Session,
  isShowingActivity,
  isUnderWay,
  wantsToSound,
} from "./session.ts";
import type { Words } from "../words/words.ts";

// THE PLAYER'S CONTROLS

// The controls of what is playing and its cover, as view functions. They are
// drawn by whatever shows the player, the island and the expanded player, and
// say what was pressed in its messages (`CONTROL_MESSAGES`), which it sends on
// to the player (`REQUESTS`).

/** What whatever draws the player's controls hears from them. */
export const CONTROL_MESSAGES = {
  ClickedPlay: {},
  ClickedPause: {},
  ClickedNext: {},
  ClickedPrevious: {},
  ClickedTryAgain: {},
  /** The bar of the sound's progress is being moved, and is now at this place. */
  MovedSeek: { positionSeconds: Schema.Number },
  /** The bar of the sound's progress was left at this place. */
  CommittedSeek: { positionSeconds: Schema.Number },
} as const;

/** What the controls say, as the messages of whatever draws them. */
export type ControlMessages<M> = Readonly<{
  ClickedPlay: () => M;
  ClickedPause: () => M;
  ClickedNext: () => M;
  ClickedPrevious: () => M;
  ClickedTryAgain: () => M;
  MovedSeek: (fields: { positionSeconds: number }) => M;
  CommittedSeek: (fields: { positionSeconds: number }) => M;
}>;

/** What each thing the controls say asks of the player. */
export const REQUESTS = {
  ClickedPlay: () => PlayerProviderMessage.RequestedPlay(),
  ClickedPause: () => PlayerProviderMessage.RequestedPause(),
  ClickedNext: () => PlayerProviderMessage.RequestedNext(),
  ClickedPrevious: () => PlayerProviderMessage.RequestedPrevious(),
  ClickedTryAgain: () => PlayerProviderMessage.RequestedRetry(),
  MovedSeek: ({ positionSeconds }: { readonly positionSeconds: number }) =>
    PlayerProviderMessage.RequestedScrub({ positionSeconds }),
  CommittedSeek: ({ positionSeconds }: { readonly positionSeconds: number }) =>
    PlayerProviderMessage.RequestedSeek({ positionSeconds }),
} as const;

const CONTROL_CLASS =
  "relative inline-flex shrink-0 touch-manipulation items-center justify-center rounded-full focus-ring";

// THE MAIN CONTROL

/** A glyph arrives by growing into place: small, quick, and still under reduced motion. */
const GLYPH_CLASS =
  "flex transition-[opacity,scale] duration-150 ease-out starting:scale-50 starting:opacity-0 motion-reduce:transition-none keyboard:transition-none! [button:focus-visible_&]:transition-none";

/** The glyphs the main control shows, as each says of itself. */
type Glyph = "pause" | "pause-wished" | "play" | "retry";

/** What a glyph is drawn with: its mark, and fainter while it is only a wish. */
const GLYPHS: Readonly<Record<Glyph, Readonly<{ icon: typeof PlayIcon; look?: string }>>> = {
  pause: { icon: PauseIcon },
  "pause-wished": { icon: PauseIcon, look: "opacity-50" },
  play: { icon: PlayIcon },
  retry: { icon: RetryIcon },
};

/** What a press of the main control asks for, by what the control is called (`words.player.main`). */
const ACTIONS = {
  Pause: "ClickedPause",
  Play: "ClickedPlay",
  TryAgain: "ClickedTryAgain",
} as const;

const mainActionOf = (playback: Playback): keyof typeof ACTIONS => {
  if (wantsToSound(playback)) return "Pause";
  return playback._tag === "Failed" ? "TryAgain" : "Play";
};

/** Solid only on the engine's word: a wish to sound is drawn fainter than sound. */
const glyphOf = (playback: Playback): Glyph => {
  if (wantsToSound(playback)) return isUnderWay(playback) ? "pause" : "pause-wished";
  return playback._tag === "Failed" ? "retry" : "play";
};

/**
 * What is happening, round the main control: a turning mark while the engine
 * has not answered for long enough to say so, and a breathing one while it
 * waits for more of a track that was sounding.
 */
const ActivityMark = <M>(h: Html.H<M>, playback: Playback) => {
  if (isShowingActivity(playback)) {
    return h.span
      .key("starting")
      .attr("data-activity", "starting")
      .class("absolute inset-0")
      .children(SpinnerIcon(h, "size-full animate-spin motion-reduce:animate-pulse"));
  }
  return playback._tag === "Waiting"
    ? h.span
        .key("waiting")
        .attrs({ "aria-hidden": "true", "data-activity": "waiting" })
        .class(
          "absolute inset-0 animate-ping rounded-full border-2 border-accent motion-reduce:animate-pulse",
        )
    : undefined;
};

/** Where the main control stands: in the island's swell, or under the expanded player's progress. */
export type MainControlPlace = "OnIsland" | "OnSheet";

/**
 * The main control's disc, the size of its glyph, and the ring it wears when
 * the system stopped the sound, in each place it stands.
 */
// NOTE: on the island the ring has to fit in the rim of island around the
// control, which is three pixels wide: one of gap and two of ring. On the
// sheet the control is 84 across and its glyph half of that, and it is
// pressed in under the finger and comes back when it is let go, as the
// island swells under a press: quickly in, and back on the island's own
// spring. It has the one colour in both places.
const MAIN_CONTROL_LOOKS: Readonly<
  Record<MainControlPlace, Readonly<{ disc: string; glyph: string; stopped: string }>>
> = {
  OnIsland: {
    disc: "size-12 cursor-pointer bg-island-control text-on-island-control hover:brightness-110",
    glyph: "size-6",
    stopped: "ring-2 ring-island-light ring-offset-1 ring-offset-island",
  },
  OnSheet: {
    disc: "size-[5.25rem] cursor-pointer bg-island-control text-on-island-control hover:brightness-110 motion-safe:transition-[scale] motion-safe:duration-280 motion-safe:ease-(--ease-island-out) motion-safe:active:scale-[0.935] motion-safe:active:duration-85 motion-safe:active:ease-[ease-out]",
    glyph: "size-[2.625rem]",
    stopped: "ring-2 ring-island-light ring-offset-2 ring-offset-canvas",
  },
};

/**
 * The one control that starts and stops the sound. It shows what a press
 * will do, and around that, what is happening: nothing for sound, a turning
 * mark for a slow start, a breathing one for a stall, a ring when the system
 * stopped the sound and a press is what brings it back.
 */
// NOTE: each glyph is keyed, so that changing from one to another puts a new
// element in the document and its arrival is seen.
export const MainControl = <M>(
  h: Html.H<M>,
  words: Words,
  session: Session,
  place: MainControlPlace,
  messages: ControlMessages<M>,
) => {
  const { playback, current } = session;
  const look = MAIN_CONTROL_LOOKS[place];
  const action = mainActionOf(playback);
  const glyph = glyphOf(playback);

  return PressButton(h, messages[ACTIONS[action]]())
    .attrs({
      "aria-label": `${words.player.main[action]}: ${current.title}`,
      "aria-busy": isShowingActivity(playback) ? "true" : "false",
      "data-playback": playback._tag,
    })
    .class(CONTROL_CLASS, look.disc, playback._tag === "Stopped" ? look.stopped : undefined)
    .children(
      h.span
        .key(glyph)
        .attr("data-glyph", glyph)
        .class(GLYPH_CLASS, look.glyph, GLYPHS[glyph].look)
        .children(GLYPHS[glyph].icon(h, "size-full")),
      ActivityMark(h, playback),
    );
};

// PREVIOUS AND NEXT

/** Whether a step leads anywhere: one that does not is dim, and no pointer lights it. */
const STEP_STATES = {
  Enabled: "cursor-pointer",
  Disabled: "cursor-default opacity-40",
} as const;

/**
 * A control that goes to the track before or after. A step that leads
 * nowhere is not to be pressed, and says so, and stays in the order of
 * focus: its look says that by what the control says of itself
 * (`not-aria-disabled`).
 */
export const StepControl = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: Readonly<{
    label: string;
    isEnabled: boolean;
    onPress: M;
    lookClass: string;
    icon: C;
  }>,
) =>
  PressButton(h, options.onPress, !options.isEnabled)
    .attr("aria-label", options.label)
    .class(
      CONTROL_CLASS,
      options.isEnabled ? STEP_STATES.Enabled : STEP_STATES.Disabled,
      options.lookClass,
    )
    .children(options.icon);

/** Where Previous leads: the track before. The first track has none behind it. */
export const previousLabel = (words: Words, session: Session): string => {
  const before = session.earlier.at(-1);
  return before === undefined ? words.player.previous : words.player.previousTo(before.title);
};

export const nextLabel = (words: Words, session: Session): string => {
  const after = session.later[0];
  return after === undefined ? words.player.next : words.player.nextTo(after.title);
};

// THE COVER

/**
 * The cover the row handed over. The picture is the rendition the row had
 * already drawn, so it is there at once. It is keyed by its track: another
 * track's cover is another picture, and comes in place of this one. One with
 * no name in a view transition stays in the picture of what it is drawn in:
 * the island's under the expanded player's sheet, whose own cover carries
 * the name, and the second one at the head of the song's face.
 */
// NOTE: a large one has the small rendition under it: the small one is the
// one the row and the island have already drawn, so it is there at once, and
// the cover is never an empty box on the way.
export const PlayerCover = <M>(
  h: Html.H<M>,
  track: TrackSummary,
  options: Readonly<{ boxClass: string; rendition: "small" | "large"; isNamed: boolean }>,
) => {
  const name = coverTransitionName(track.id);
  return h.div
    .key(track.id)
    .attrs({ "data-cover": "", "data-flight": options.isNamed ? name : undefined })
    .class(options.boxClass, "catalog-art overflow-hidden bg-tile")
    .style({
      viewTransitionName: options.isNamed ? name : "none",
      viewTransitionClass: "track-cover island-cover",
    })
    .children(
      Option.match(Option.fromNullishOr(track.album.cover), {
        onNone: () =>
          h.div
            .class("flex size-full items-center justify-center text-muted")
            .children(NoteIcon(h, "size-2/5")),
        onSome: (cover) => [
          h.img
            .attrs({ decoding: "sync", src: cover.small, alt: "" })
            .class("absolute inset-0 size-full object-cover"),
          options.rendition === "large"
            ? h.img
                .attrs({ decoding: "async", src: cover.large, alt: "" })
                .class("absolute inset-0 size-full object-cover")
            : undefined,
        ],
      }),
    );
};

// WHAT IS SAID

/**
 * The island's words for the two states a control alone cannot explain, cut
 * to what a capsule has room for. The whole sentence is said to assistive
 * technology (`announcement`).
 */
export const shortNotice = (words: Words, playback: Playback): string | undefined =>
  noticeOf(words.player.short, playback);

/** The words for the two states a control alone cannot explain, of those a place has room for. */
const noticeOf = (
  of: Readonly<{ Refused: string; Stopped: string; Failed: string }>,
  playback: Playback,
): string | undefined => {
  switch (playback._tag) {
    case "Stopped":
      return playback.cause === "Refused" ? of.Refused : of.Stopped;
    case "Failed":
      return of.Failed;
    default:
      return undefined;
  }
};

/** The whole of what the island says in a few words: the expanded player has the room for it. */
export const wholeNotice = (words: Words, playback: Playback): string | undefined =>
  noticeOf(words.player.whole, playback);

/**
 * Said to assistive technology when the state changes, and only then: the
 * words name the track and the state, never the position, so a second of
 * progress changes nothing here.
 */
export const announcement = (words: Words, { current, playback }: Session): string => {
  const { title } = current;
  const { said } = words.player;
  switch (playback._tag) {
    case "Acknowledged":
      return "";
    case "Starting":
    case "Recovering":
      return said.loading(title);
    case "Sounding":
      return said.nowPlaying(title, current.artist.name);
    case "Waiting":
      return said.waiting(title);
    case "Paused":
      return said.paused(title);
    case "Stopped":
      return playback.cause === "Refused" ? said.refused(title) : said.stopped(title);
    case "Failed":
      return said.failed(title);
  }
};
