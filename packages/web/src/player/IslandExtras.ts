import { TrackSummary } from "@bafle/domain/Catalog/Track";
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import { IconButton } from "../components/Control.ts";
import { QueueIcon } from "../components/Icon.ts";
import { PlayerAction, PlayerMenu } from "./PlayerMenu.ts";
import { QUEUE_COLUMN_ID, QUEUE_CONTROL_ID, nextLine } from "./Queue.ts";
import { SPOKEN } from "../words/LanguageProvider.ts";
import { wordsOf } from "../words/words.ts";

// WHAT THE ISLAND HAS OF ITS OWN ON A DESKTOP'S SCREEN

// Before its transport: the way to the queue, which opens beside the page, and
// the menu of what else can be done with the track, which on a compact screen
// stands under the expanded player's controls (playback rule 13).
//
// NOTE: a component of its own, drawn on a desktop's screen alone, for the
// one thing it keeps, whether the menu is open: a menu left open as the
// window is made narrower goes with it, and is found closed.
// The queue's column is the shell's, which draws it beside the page: a press
// of the control is told to it, and it says whether the column is open.

/** What the control says plays next, said to assistive technology. */
const NEXT_IN_ISLAND_ID = "player-queue-control-next";

const IslandExtrasProps = Schema.Struct({
  current: TrackSummary,
  /** The song that plays next, if there is one. */
  next: Schema.NullOr(TrackSummary),
  /** Whether the queue is open beside the page. */
  isQueueOpen: Schema.Boolean,
  /** Whether a page chosen from the menu, the album's or the song's, is on its way. */
  isPageOpening: Schema.Boolean,
});

const IslandExtrasMessage = UiSchema.TaggedEnum({
  ClickedQueue: {},
  ChosePlayerAction: { action: PlayerAction },
  RequestedOpenMenu: {},
  RequestedCloseMenu: {},
});

export const IslandExtrasEvents = UiSchema.TaggedEnum({
  /** The way to the queue was pressed: it opens the queue beside the page, and closes it again. */
  ToggledQueue: {},
  /** Something was chosen from the player's menu, for the track it holds. */
  ChosePlayerAction: { action: PlayerAction },
});

export const IslandExtras = Html.component({
  name: "IslandExtras",
  props: IslandExtrasProps,
  model: Schema.Struct({ isMenuOpen: Schema.Boolean }),
  message: IslandExtrasMessage,
  events: IslandExtrasEvents,
  reads: { language: SPOKEN },
  restore: false,
}).make({
  init: () => ({ isMenuOpen: false }),
  update: ($, message) =>
    IslandExtrasMessage.match(message, {
      ClickedQueue: () => $.emit(IslandExtrasEvents.ToggledQueue()),
      ChosePlayerAction: ({ action }) => $.emit(IslandExtrasEvents.ChosePlayerAction({ action })),
      RequestedOpenMenu: () => $.evolve({ isMenuOpen: true }),
      RequestedCloseMenu: () => $.evolve({ isMenuOpen: false }),
    }),
  // NOTE: the control is lit while the queue is there. The column is in the
  // document only then, and a control must not name what is not there.
  view: (h, model) => {
    const words = wordsOf(h.reads.language);
    return h.div.class("mr-2.5 flex flex-none items-center gap-1").children(
      IconButton(h, {
        look: "OnIsland",
        label: words.queue.name,
        onPress: IslandExtrasMessage.ClickedQueue(),
      })
        .attrs({
          id: QUEUE_CONTROL_ID,
          "aria-describedby": NEXT_IN_ISLAND_ID,
          ...(h.props.isQueueOpen
            ? { "aria-expanded": "true", "aria-controls": QUEUE_COLUMN_ID, "data-lit": "" }
            : { "aria-expanded": "false" }),
        })
        .children(
          QueueIcon(h, "size-5"),
          h.span
            .attr("id", NEXT_IN_ISLAND_ID)
            .class("sr-only")
            .children(nextLine(words, h.props.next)),
        ),
      PlayerMenu(h, words, {
        track: h.props.current,
        place: "OnIsland",
        actions: ["OpenAlbum", "SongDetails"],
        isPageOpening: h.props.isPageOpening,
        isOpen: model.isMenuOpen,
        onChose: (action) => IslandExtrasMessage.ChosePlayerAction({ action }),
        onRequestedOpen: IslandExtrasMessage.RequestedOpenMenu(),
        onRequestedClose: IslandExtrasMessage.RequestedCloseMenu(),
      }),
    );
  },
});
