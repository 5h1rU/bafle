import { UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import * as Schema from "effect/Schema";
import { Screen } from "../screen.ts";
import { AppLink } from "../components/AppLink.ts";
import { Said } from "../components/Feedback.ts";
import { NextIcon, PreviousIcon } from "../components/Icon.ts";
import { Marquee } from "../components/Marquee.ts";
import { AppRoute } from "../routes.ts";
import {
  CONTROL_MESSAGES,
  MainControl,
  PlayerCover,
  REQUESTS,
  StepControl,
  announcement,
  nextLabel,
  previousLabel,
  shortNotice,
} from "./controls.ts";
import { IslandExtras } from "./IslandExtras.ts";
import { IslandFigure } from "./IslandFigure.ts";
import {
  DrawFigure,
  FollowPress,
  ISLAND_CHIN_ATTRIBUTE,
  ISLAND_SURFACE_ATTRIBUTE,
  ISLAND_TAIL_ATTRIBUTE,
} from "./islandMounts.ts";
import { PlayerAction } from "./PlayerMenu.ts";
import { PlayerProvider } from "./PlayerProvider.ts";
import { Light, Session, hasEarlier, hasLater } from "./session.ts";
import { IslandProgress } from "./SoundProgress.ts";
import { SPOKEN } from "../words/LanguageProvider.ts";
import { type Words, wordsOf } from "../words/words.ts";

// THE ISLAND

// One figure over the foot of the page, light on the light page and dark on
// the dark one (playback rule 11). The cover is a disc at its left end and
// stands out a little above and below; the body curves up to meet it. The main
// control sits in a swell at the other end, and Next in a tail past it. The
// figure takes the cover's colours near the cover, and while there is sound a
// light travels its whole outline.
//
// On a narrow screen it stands above the navigation while that is whole, and
// comes down into the navigation's row, between its circle and Search, when
// the menu has drawn back: the shell says which in `data-navigation`, and
// the island moves. Its body keeps its height on the way. On a desktop's
// screen its words are no link, and it has what the expanded player would
// have held (playback rule 13): the queue's control, the menu and Previous,
// and the progress of the sound in a chin under its body.
//
// NOTE: a component, since what is drawn in the player's closure says what
// is pressed to the shell, which can ask nothing of the player: this hears
// its own controls and sends the player what they ask (`REQUESTS`). It keeps
// nothing. What plays and what the light does are the player's, and the
// shell hands them over.

/** The player's own id in the document, the island's while there is one. */
export const PLAYER_ID = "player";

const IslandProps = Schema.Struct({
  /**
   * Whether it is drawn under the expanded player's sheet, which is on its
   * way off the screen. It is then a picture of the island to come.
   */
  isUnderSheet: Schema.Boolean,
  session: Session,
  light: Light,
  screen: Screen,
  /** Whether the queue is open beside the page, on a desktop's screen. */
  isQueueOpen: Schema.Boolean,
  /** Whether a page chosen from the island's menu is on its way. */
  isPageOpening: Schema.Boolean,
});
type IslandProps = typeof IslandProps.Type;

const IslandMessage = UiSchema.TaggedEnum({
  ...CONTROL_MESSAGES,
  ClickedLink: { route: AppRoute },
  ToggledQueue: {},
  ChosePlayerAction: { action: PlayerAction },
});
type IslandMessage = typeof IslandMessage.Type;

export const IslandEvents = UiSchema.TaggedEnum({
  /** The island's words were pressed: the listener chose the page of the track it holds. */
  RequestedPage: { route: AppRoute },
  /** The way to the queue was pressed: it opens the queue beside the page, and closes it again. */
  ToggledQueue: {},
  /** Something was chosen from the player's menu, for the track it holds. */
  ChosePlayerAction: { action: PlayerAction },
});

/**
 * Where the island stands: over the navigation, and in its row, between the
 * circle and Search, once the navigation has drawn back. `dock-island` is
 * what the style sheet times its way by (view/dock.css).
 *
 * On a compact screen it is as high as its body and stands over the
 * navigation. On a desktop's it is taller by the chin under its body, where
 * the progress of the sound lies (design/desktop.pen): the body, with the
 * cover, the words and the controls, is the top of that box, and the chin
 * hangs below where the island's foot was. The box is as high as the two
 * together so that a picture of it taken for a view transition has all of
 * it.
 */
const BOX_CLASSES: Readonly<Record<Screen, string>> = {
  Compact:
    "dock-island absolute right-5 left-5 z-30 flex text-on-island max-md:w-[calc(100%-2.5rem)] minimized:w-[calc(100%-9.75rem)] minimized:transform-[translate(3.625rem,3.875rem)] md:right-6 md:left-6 md:mx-auto md:max-w-2xl bottom-[5.125rem] h-11 items-center md:bottom-[max(1rem,env(safe-area-inset-bottom))]",
  Desktop:
    "dock-island absolute right-5 left-5 z-30 flex text-on-island max-md:w-[calc(100%-2.5rem)] minimized:w-[calc(100%-9.75rem)] minimized:transform-[translate(3.625rem,3.875rem)] md:right-6 md:left-6 md:mx-auto md:max-w-2xl bottom-[max(0.6875rem,env(safe-area-inset-bottom))] h-17.25 items-start",
};

/**
 * The island's surface: what its layers and its pieces stand in. A press
 * swells all of it a little, quickly, and it comes back on the island's own
 * spring, whatever the dock is doing (`data-pressed`, from `FollowPress`).
 */
const SURFACE_CLASSES: Readonly<Record<Screen, string>> = {
  Compact:
    "relative isolate flex w-full items-center motion-safe:transition-[scale] motion-safe:duration-(--dock-out) motion-safe:ease-(--ease-island-out) motion-safe:data-pressed:scale-[1.025_1.055] motion-safe:data-pressed:duration-[85ms] motion-safe:data-pressed:ease-[ease-out] keyboard:transition-none! h-full",
  Desktop:
    "relative isolate flex w-full items-center motion-safe:transition-[scale] motion-safe:duration-(--dock-out) motion-safe:ease-(--ease-island-out) motion-safe:data-pressed:scale-[1.025_1.055] motion-safe:data-pressed:duration-[85ms] motion-safe:data-pressed:ease-[ease-out] keyboard:transition-none! h-11",
};

/** The island's words where they are no link: laid out as the link lays them out. */
const WORDS_CLASS = "flex h-full min-w-0 flex-1 items-center gap-2.5 pr-2";

const WORDS_LINK_CLASS =
  "flex h-full min-w-0 flex-1 touch-manipulation items-center gap-2.5 rounded-full pr-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-island-light";

// NOTE: drawn in, the tail has no width and Next lies under the main
// control. Next is held to the tail's far end, so as the tail is drawn in it
// travels left with that end and goes in under the control, and comes out
// from under it the same way. The island's own right edge moves with the
// tail, so the control itself stays where it is while this happens. The
// tail's width is the one thing the island's shape reads from the document
// besides the island's own (`DrawFigure` in `islandMounts.ts`).
const TAIL_CLASS =
  "dock-island-next flex h-9 w-[2.125rem] shrink-0 items-center justify-end minimized:pointer-events-none minimized:w-0";

const NEXT_CLASS =
  "h-9 w-[2.125rem] shrink-0 pr-1 text-on-island not-aria-disabled:hover:bg-on-island/10 not-aria-disabled:active:bg-on-island/10 minimized:invisible minimized:opacity-0";

// NOTE: the swell is 54 pixels across and the body 44: the control's place
// stands out of the row by five above and below, and the control sits in it
// with three of island all round. It is drawn over Next.
const SWELL_CLASS =
  "relative z-10 -my-[5px] flex size-[3.375rem] shrink-0 items-center justify-center";

// NOTE: on a desktop's screen Previous, which is otherwise the expanded
// player's, stands in the island's body, before the swell. The swell and the
// tail are where they were: the outline is drawn from the island's width and
// the tail's, and neither changes. It is Next's own box the other way round,
// hard against the swell as the tail is: the two glyphs then stand the same
// distance from the main control, one on each side of it.
const PREVIOUS_CLASS =
  "h-9 w-[2.125rem] shrink-0 pl-1 text-on-island not-aria-disabled:hover:bg-on-island/10 not-aria-disabled:active:bg-on-island/10";

/**
 * The island's words: the title, and under it who the track is by, or what
 * happened to the sound when that needs saying. They arrive with a short
 * fade when the track changes; the island itself stays where it is.
 */
// NOTE: keyed by the track, so another track's words are another element;
// and not by the track's id alone, which is the key of the cover beside
// them. Each line is keyed by its track too: another track's line starts
// from standing.
const Lines = (h: Html.H<IslandMessage>, words: Words, { current, playback }: Session) => {
  const notice = shortNotice(words, playback);
  return h.span
    .key(`${current.id}/words`)
    .class(
      "island-words block min-w-0 transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none keyboard:transition-none!",
    )
    .children(
      Marquee(h, {
        key: `${current.id}/title`,
        props: { line: "title", words: current.title },
      }),
      notice === undefined
        ? Marquee(h, {
            key: `${current.id}/artist`,
            props: { line: "artist", words: current.artist.name },
          })
        : h.span
            .attr("data-notice", "")
            .class("mt-0.5 block truncate text-xs leading-tight text-island-light")
            .children(notice),
    );
};

/**
 * The cover and the words. On a compact screen they are the way to the
 * expanded player. On a desktop's there is no expanded player to lead to,
 * and they are only words: the track's page is in the island's menu.
 */
const Lead = (
  h: Html.H<IslandMessage>,
  words: Words,
  { session, screen, isUnderSheet }: IslandProps,
) => {
  const { current } = session;
  const content = [
    PlayerCover(h, current, {
      boxClass: "relative -my-[3px] size-[3.125rem] shrink-0 rounded-full",
      rendition: "small",
      isNamed: !isUnderSheet,
    }),
    Lines(h, words, session),
  ];
  return screen === "Desktop"
    ? h.div.class(WORDS_CLASS).children(content)
    : AppLink(h, AppRoute.Track({ params: { trackId: current.id } }), (route) =>
        IslandMessage.ClickedLink({ route }),
      )
        .attr("aria-label", words.player.open(current.title, current.artist.name))
        .class(WORDS_LINK_CLASS)
        .children(content);
};

// NOTE: the pieces are keyed, so that the tail `DrawFigure` watches is the
// same element when Previous comes or goes with the screen's width.
/**
 * The island's controls: the one that starts and stops the sound, in the
 * swell of the island, and Next in the tail past it while there is room. In
 * the row with the navigation's circle and Search the island is narrower:
 * the tail is drawn in, and the swell is the island's end. Previous is on a
 * desktop's screen alone.
 */
const Transport = (h: Html.H<IslandMessage>, words: Words, { session, screen }: IslandProps) =>
  h.div
    .key("transport")
    .attrs({ role: "group", "aria-label": words.player.playback })
    .class("flex shrink-0 items-center")
    .children(
      screen === "Desktop"
        ? StepControl(h, {
            way: "Previous",
            label: previousLabel(words, session),
            isEnabled: hasEarlier(session),
            onPress: IslandMessage.ClickedPrevious(),
            lookClass: PREVIOUS_CLASS,
            icon: [PreviousIcon(h, "size-5")],
          }).key("previous")
        : undefined,
      h.div
        .key("main")
        .class(SWELL_CLASS)
        .children(MainControl(h, words, session, "OnIsland", IslandMessage)),
      h.div
        .key("tail")
        .attr(`data-${ISLAND_TAIL_ATTRIBUTE}`, "")
        .class(TAIL_CLASS)
        .children(
          StepControl(h, {
            way: "Next",
            label: nextLabel(words, session),
            isEnabled: hasLater(session),
            onPress: IslandMessage.ClickedNext(),
            lookClass: NEXT_CLASS,
            icon: [NextIcon(h, "size-5")],
          }),
        ),
    );

/**
 * The island, while something has been played. What stands under its body,
 * the chin's progress among it, is no part of the surface a press swells.
 */
// NOTE: under the sheet the island is out of reach, and gives up its id and
// its names: the player on the sheet has them, and two pieces by one name
// end a view transition before it starts. `data-under-sheet` takes the names
// of its light and its shadow too (`IslandFigure.ts`).
export const Island = Html.component({
  name: "Island",
  props: IslandProps,
  model: Schema.Struct({}),
  message: IslandMessage,
  events: IslandEvents,
  reads: { language: SPOKEN },
  restore: false,
}).make({
  init: () => ({}),
  update: ($, message) =>
    IslandMessage.match(message, {
      ClickedPlay: () => $.send(PlayerProvider, REQUESTS.ClickedPlay()),
      ClickedPause: () => $.send(PlayerProvider, REQUESTS.ClickedPause()),
      ClickedNext: () => $.send(PlayerProvider, REQUESTS.ClickedNext()),
      ClickedPrevious: () => $.send(PlayerProvider, REQUESTS.ClickedPrevious()),
      ClickedTryAgain: () => $.send(PlayerProvider, REQUESTS.ClickedTryAgain()),
      MovedSeek: (moved) => $.send(PlayerProvider, REQUESTS.MovedSeek(moved)),
      CommittedSeek: (left) => $.send(PlayerProvider, REQUESTS.CommittedSeek(left)),
      ClickedLink: ({ route }) => $.emit(IslandEvents.RequestedPage({ route })),
      ToggledQueue: () => $.emit(IslandEvents.ToggledQueue()),
      ChosePlayerAction: ({ action }) => $.emit(IslandEvents.ChosePlayerAction({ action })),
    }),
  view: (h) => {
    const { session, light, screen, isQueueOpen, isPageOpening, isUnderSheet } = h.props;
    const { current } = session;
    const isDesktop = screen === "Desktop";
    const words = wordsOf(h.reads.language);

    return h.section
      .attrs({
        ...(isUnderSheet ? { "data-under-sheet": "", inert: "" } : { id: PLAYER_ID }),
        "aria-label": words.player.name,
        "data-layout": "island",
        "data-playback": session.playback._tag,
        // The figure has a chin on a desktop's screen: read as it is drawn.
        ...(isDesktop ? { [`data-${ISLAND_CHIN_ATTRIBUTE}`]: "" } : {}),
      })
      .class(BOX_CLASSES[screen])
      .onMount(DrawFigure())
      .children(
        h.div
          .attr(`data-${ISLAND_SURFACE_ATTRIBUTE}`, "")
          .class(SURFACE_CLASSES[screen])
          .onMount(FollowPress())
          .children(
            IslandFigure(h, current.album.cover?.small, light),
            Lead(h, words, h.props),
            isDesktop
              ? IslandExtras(h, {
                  props: {
                    current,
                    next: session.later[0] ?? null,
                    isQueueOpen,
                    isPageOpening,
                  },
                  onEmit: {
                    ToggledQueue: () => IslandMessage.ToggledQueue(),
                    ChosePlayerAction: ({ action }) => IslandMessage.ChosePlayerAction({ action }),
                  },
                })
              : undefined,
            Transport(h, words, h.props),
          ),
        isDesktop ? IslandProgress(h, words, session, IslandMessage) : undefined,
        Said(h, announcement(words, session)),
      );
  },
});
