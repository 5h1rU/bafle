import type { Html } from "effect/ui/html";
import * as Schema from "effect/Schema";
import { IconButton } from "../components/Control.ts";
import { NextIcon, PreviousIcon, QueueIcon } from "../components/Icon.ts";
import {
  type ControlMessages,
  MainControl,
  StepControl,
  nextLabel,
  previousLabel,
  wholeNotice,
} from "./controls.ts";
import { type PlayerAction, PlayerMenu } from "./PlayerMenu.ts";
import { nextLine } from "./Queue.ts";
import { type Session, hasEarlier, hasLater } from "./session.ts";
import { SheetProgress } from "./SoundProgress.ts";
import type { Words } from "../words/words.ts";

// THE DECK OF THE EXPANDED PLAYER

// The progress of the sound, the three controls, and the two under them: one
// piece on every face of the expanded player, which says where it stands.

/** The faces of the expanded player: the song's, with its cover; the queue's; and what the catalog knows of the song. */
export const Face = Schema.Literals(["Artwork", "Queue", "Details"]);
export type Face = typeof Face.Type;

/** The songs to come, on the queue's face: what the way to the queue opens. */
export const QUEUE_PANEL_ID = "player-queue";

/** What the way to the queue says plays next, to assistive technology. */
const QUEUE_NEXT_ID = "player-queue-next";

// NOTE: the two beside the main control answer a press as it does, by their
// shape alone: no ground comes under them. One that is not to be pressed
// does not answer.
const STEP_CLASS =
  "size-12 text-ink motion-safe:transition-[scale] motion-safe:duration-(--dock-out) motion-safe:ease-(--ease-island-out) motion-safe:not-aria-disabled:active:scale-[0.86] motion-safe:not-aria-disabled:active:duration-85 motion-safe:not-aria-disabled:active:ease-[ease-out]";
const STEP_GLYPH_CLASS = "size-[2.3125rem]";

// NOTE: the three stand further apart on a wider sheet, by a share of the
// sheet's own width (`cqw`), and never closer or further than the design's.
const TRANSPORT_CLASS =
  "mt-4.25 flex h-21.75 items-center justify-center gap-[clamp(1.5rem,13cqw,3.25rem)]";

const Transport = <M>(h: Html.H<M>, words: Words, session: Session, messages: ControlMessages<M>) =>
  h.div
    .key("transport")
    .attrs({ role: "group", "aria-label": words.player.playback })
    .class(TRANSPORT_CLASS)
    .children(
      StepControl(h, {
        way: "Previous",
        label: previousLabel(words, session),
        isEnabled: hasEarlier(session),
        onPress: messages.ClickedPrevious(),
        lookClass: STEP_CLASS,
        icon: [PreviousIcon(h, STEP_GLYPH_CLASS)],
      }),
      MainControl(h, words, session, "OnSheet", messages),
      StepControl(h, {
        way: "Next",
        label: nextLabel(words, session),
        isEnabled: hasLater(session),
        onPress: messages.ClickedNext(),
        lookClass: STEP_CLASS,
        icon: [NextIcon(h, STEP_GLYPH_CLASS)],
      }),
    );

/** The progress of the sound, or the words of a state a control alone cannot explain. */
const ProgressOrNotice = <M>(
  h: Html.H<M>,
  words: Words,
  session: Session,
  messages: ControlMessages<M>,
) => {
  const notice = wholeNotice(words, session.playback);
  return notice === undefined
    ? h.div.key("progress").children(SheetProgress(h, words, session, messages))
    : h.p
        .key("notice")
        .class("flex h-[2.4375rem] items-center text-sm text-muted")
        .children(notice);
};

/**
 * The way to the queue and back from it. On the queue's face it is lit, and
 * leads back to the song; on any other it leads to the queue. What plays
 * next is said to assistive technology.
 */
const QueueControl = <M>(
  h: Html.H<M>,
  words: Words,
  { later }: Session,
  isOpen: boolean,
  onPress: M,
) =>
  IconButton(h, { look: "OnSheet", label: words.player.playingNext, onPress })
    .attrs({
      "aria-describedby": QUEUE_NEXT_ID,
      "aria-expanded": isOpen ? "true" : "false",
      "aria-controls": QUEUE_PANEL_ID,
      ...(isOpen ? { "data-lit": "" } : {}),
    })
    .children(
      QueueIcon(h, "size-6"),
      h.span
        .attr("id", QUEUE_NEXT_ID)
        .class("sr-only")
        .children(nextLine(words, later[0] ?? null)),
    );

/** What the deck is drawn with beside what plays: the face it is on, its menu, and what each of its own controls says. */
export type DeckOf<M> = Readonly<{
  face: Face;
  /** Whether the album's page, chosen from the menu, is on its way. */
  isAlbumOpening: boolean;
  isMenuOpen: boolean;
  onChose: (action: PlayerAction) => M;
  onRequestedOpenMenu: M;
  onRequestedCloseMenu: M;
  onQueue: M;
}>;

/** What the menu offers on each face: the face of the song's details is not offered from itself. */
const ACTIONS: Readonly<Record<Face, ReadonlyArray<PlayerAction>>> = {
  Artwork: ["OpenAlbum", "SongDetails"],
  Queue: ["OpenAlbum", "SongDetails"],
  Details: ["OpenAlbum"],
};

// NOTE: on the song's face the deck stands right under the cover. On the
// other faces it stands at the foot of the sheet, over what scrolls.
const DECK_CLASSES: Readonly<Record<"Song" | "Face", string>> = {
  Song: "player-deck relative flex-none bg-canvas px-6 pb-[max(1rem,env(safe-area-inset-bottom))] pt-1.75",
  Face: "player-deck relative flex-none bg-canvas px-6 pb-[max(1rem,env(safe-area-inset-bottom))] z-3 order-2 border-t border-line pt-2.5 tall:sticky tall:bottom-0",
};

/**
 * The deck. `player-deck` is what the style sheet finds it by, to carry it
 * between its two places as the face turns (player/transitions.css).
 */
export const Deck = <M>(
  h: Html.H<M>,
  words: Words,
  session: Session,
  deck: DeckOf<M>,
  messages: ControlMessages<M>,
) =>
  h.div.class(DECK_CLASSES[deck.face === "Artwork" ? "Song" : "Face"]).children(
    ProgressOrNotice(h, words, session, messages),
    Transport(h, words, session, messages),
    h.div
      .key("actions")
      .class("mt-2 flex items-center justify-between px-1")
      .children(
        PlayerMenu(h, words, {
          track: session.current,
          place: "OnSheet",
          actions: ACTIONS[deck.face],
          isPageOpening: deck.isAlbumOpening,
          isOpen: deck.isMenuOpen,
          onChose: deck.onChose,
          onRequestedOpen: deck.onRequestedOpenMenu,
          onRequestedClose: deck.onRequestedCloseMenu,
        }),
        QueueControl(h, words, session, deck.face === "Queue", deck.onQueue),
      ),
  );
