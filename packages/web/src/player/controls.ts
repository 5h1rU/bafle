import type { TrackSummary } from "@bafle/domain/Catalog/Track";
import { Mount, type View } from "effect/ui";
import type { Html } from "effect/ui/html";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import {
  FailedPicture,
  PICTURE_BOX_CLASS,
  PICTURE_CLASS,
  coverTransitionName,
} from "../components/Artwork.ts";
import { PressButton } from "../components/Control.ts";
import { NoteIcon, PauseIcon, PlayIcon, RetryIcon } from "../components/Icon.ts";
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

/**
 * A glyph arrives by growing into place: small, quick, and still under reduced
 * motion. Only another mark arrives: a pause that was a wish and is now heard
 * is the same mark, kept, and only grows clear.
 */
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
 * What is happening, round the main control: a light that goes round its rim
 * while the engine has not answered for long enough to say so, and a breathing
 * ring while it waits for more of a track that was sounding.
 */
// NOTE: the light is a stretch of the rim that fades from a bright head into
// nothing (a conic gradient, cut to the rim by a mask) and turns; the second
// is the first again, shorter and fainter, half a turn behind. Both are in
// the colour of the control's glyph. The rim is as wide as the place says.
const RIM_LIGHT_CLASS =
  "absolute inset-0 rounded-full animate-rim-light motion-reduce:animate-pulse [mask:radial-gradient(farthest-side,transparent_calc(100%_-_var(--rim)),#000_calc(100%_-_var(--rim)_+_0.5px))]";
const ActivityMark = <M>(h: Html.H<M>, playback: Playback, rim: string) => {
  if (isShowingActivity(playback)) {
    return h.span
      .key("starting")
      .attr("data-activity", "starting")
      .class("absolute inset-0", rim)
      .children(
        h.span.class(
          "absolute inset-0 rounded-full [box-shadow:inset_0_0_0_var(--rim)_color-mix(in_srgb,currentColor_16%,transparent)]",
        ),
        h.span.class(
          RIM_LIGHT_CLASS,
          "opacity-35 [animation-delay:-750ms] [background:conic-gradient(from_0deg,transparent_0deg,currentColor_140deg,transparent_141deg)]",
        ),
        h.span.class(
          RIM_LIGHT_CLASS,
          "[background:conic-gradient(from_0deg,transparent_0deg,color-mix(in_srgb,currentColor_10%,transparent)_110deg,color-mix(in_srgb,currentColor_45%,transparent)_190deg,currentColor_255deg,transparent_256deg)] [filter:drop-shadow(0_0_4px_color-mix(in_srgb,currentColor_70%,transparent))]",
        ),
      );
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
  Record<MainControlPlace, Readonly<{ disc: string; glyph: string; stopped: string; rim: string }>>
> = {
  OnIsland: {
    disc: "size-12 cursor-pointer bg-island-control text-on-island-control hover:brightness-110",
    glyph: "size-6",
    stopped: "ring-2 ring-island-light ring-offset-1 ring-offset-island",
    rim: "[--rim:3.5px]",
  },
  OnSheet: {
    disc: "size-[5.25rem] cursor-pointer bg-island-control text-on-island-control hover:brightness-110 motion-safe:transition-[scale] motion-safe:duration-(--dock-out) motion-safe:ease-(--ease-island-out) motion-safe:active:scale-[0.935] motion-safe:active:duration-85 motion-safe:active:ease-[ease-out]",
    glyph: "size-[2.625rem]",
    stopped: "ring-2 ring-island-light ring-offset-2 ring-offset-canvas",
    rim: "[--rim:5px]",
  },
};

/**
 * The one control that starts and stops the sound. It shows what a press
 * will do, and around that, what is happening: nothing for sound, a light
 * going round its rim for a slow start, a breathing one for a stall, a ring when the system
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
        .key(GLYPHS[glyph].icon === PauseIcon ? "pause" : glyph)
        .attr("data-glyph", glyph)
        .class(
          GLYPH_CLASS,
          look.glyph,
          GLYPHS[glyph].look,
          isShowingActivity(playback)
            ? "animate-wished-breathes motion-reduce:animate-none"
            : undefined,
        )
        .children(GLYPHS[glyph].icon(h, "size-full")),
      ActivityMark(h, playback, look.rim),
    );
};

// PREVIOUS AND NEXT

/** Whether a step leads anywhere: one that does not is dim, and no pointer lights it. */
const STEP_STATES = {
  Enabled: "cursor-pointer",
  Disabled: "cursor-default opacity-40",
} as const;

/** Which way a step leads, and so which way its glyph is pulled. */
export type StepWay = "Next" | "Previous";

const PULLS: Readonly<Record<StepWay, 1 | -1>> = { Next: 1, Previous: -1 };

/** How long a pull takes, and the shape of it: out with the glyph stretched, then back with a few rebounds. */
const PULL_MILLISECONDS = 380;
const PULL: ReadonlyArray<
  Readonly<{ at: number; push: number; stretch: readonly [number, number]; easing: string }>
> = [
  { at: 0, push: 0, stretch: [1, 1], easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" },
  { at: 0.18, push: 0.135, stretch: [1.3, 0.86], easing: "ease-in-out" },
  { at: 0.42, push: -0.068, stretch: [0.9, 1.08], easing: "ease-in-out" },
  { at: 0.64, push: 0.032, stretch: [1.04, 0.98], easing: "ease-out" },
  { at: 1, push: 0, stretch: [1, 1], easing: "linear" },
];

/**
 * Bound to a step control: a press pulls its glyph the way the step leads, as
 * if by an elastic, and lets it go. It is the document's to do, and not the
 * Model's: the player re-draws the control as the sound goes on, which would
 * take away a class that was written on it half way, and an animation of the
 * element's own is not touched by that. A step that is not to be pressed does
 * not pull, and neither does a listener who asked for less motion, nor a press
 * of the keys (a click with no count of its own, `detail` 0), since nothing the
 * keys do is seen to move. A press while the glyph is still pulled lets that
 * pull go on: begun again, it was seen to snap back to its start.
 */
export const PullOnPress = Mount.make(
  "PullOnPress",
  { args: { way: Schema.Literals(["Next", "Previous"]) } },
  (button: HTMLElement, first) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        let pulling: Animation | undefined;
        const pull = (event: MouseEvent): void => {
          const glyph = button.firstElementChild;
          if (
            glyph === null ||
            event.detail === 0 ||
            pulling?.playState === "running" ||
            button.getAttribute("aria-disabled") === "true" ||
            matchMedia("(prefers-reduced-motion: reduce)").matches
          ) {
            return;
          }
          const direction = PULLS[first.way];
          const width = glyph.getBoundingClientRect().width;
          pulling = glyph.animate(
            PULL.map(({ at, push, stretch, easing }) => ({
              offset: at,
              translate: `${direction * push * width}px`,
              scale: `${stretch[0]} ${stretch[1]}`,
              easing,
            })),
            { duration: PULL_MILLISECONDS },
          );
        };
        button.addEventListener("click", pull);
        return pull;
      }),
      (pull) => Effect.sync(() => button.removeEventListener("click", pull)),
    ).pipe(Effect.andThen(Effect.never)),
);

/**
 * A control that goes to the track before or after. A step that leads
 * nowhere is not to be pressed, and says so, and stays in the order of
 * focus: its look says that by what the control says of itself
 * (`not-aria-disabled`).
 */
export const StepControl = <M, C extends View.Children<M>>(
  h: Html.H<M>,
  options: Readonly<{
    way: StepWay;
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
    .onMount(PullOnPress({ way: options.way }))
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
    .class(options.boxClass, "catalog-art overflow-hidden bg-tile", PICTURE_BOX_CLASS)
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
          FailedPicture(h),
          h.img
            .attrs({ decoding: "sync", src: cover.small, alt: "" })
            .class("absolute inset-0 size-full object-cover", PICTURE_CLASS),
          options.rendition === "large"
            ? h.img
                .attrs({ decoding: "async", src: cover.large, alt: "" })
                .class("absolute inset-0 size-full object-cover", PICTURE_CLASS)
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
