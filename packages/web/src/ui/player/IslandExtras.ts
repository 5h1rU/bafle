import { TrackSummary } from "@bafle/domain/Catalog/Track";
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import { IconButton } from "../components/Control.ts";
import { QueueIcon } from "../components/Icon.ts";
import { PlayerAction, PlayerMenu } from "./PlayerMenu.ts";

// WHAT THE ISLAND HAS OF ITS OWN ON A DESKTOP'S SCREEN

// Before its transport: the way to the queue, which opens beside the page,
// and the menu of what else can be done with the track, which on a compact
// screen stands under the expanded player's controls (playback rule 13): the
// Foldkit app's `islandExtrasView` (`src/player/view.ts`).
//
// NOTE: a component of its own, drawn on a desktop's screen alone, for the
// one thing it keeps, whether the menu is open: a menu left open as the
// window is made narrower goes with it, and is found closed.
//
// NOTE: the queue's column comes with the queue (step 17 of the move), which
// has this control as a part: until then it is drawn, says what plays next,
// and a press of it changes nothing.

/** What the control says plays next, said to assistive technology. */
const NEXT_IN_ISLAND_ID = "player-queue-control-next";

const CONTROL_ID = "player-queue-control";

/** What plays next, in a line: the song and who it is by, or that there is none. */
const nextLine = (next: TrackSummary | null): string =>
  next === null ? "No upcoming songs" : `${next.title} · ${next.artist.name}`;

const IslandExtrasProps = Schema.Struct({
  current: TrackSummary,
  /** The song that plays next, if there is one. */
  next: Schema.NullOr(TrackSummary),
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
  /** Something was chosen from the player's menu, for the track it holds. */
  ChosePlayerAction: { action: PlayerAction },
});

export const IslandExtras = Html.component({
  name: "IslandExtras",
  props: IslandExtrasProps,
  model: Schema.Struct({ isMenuOpen: Schema.Boolean }),
  message: IslandExtrasMessage,
  events: IslandExtrasEvents,
  restore: false,
}).make({
  init: () => ({ isMenuOpen: false }),
  update: ($, message) =>
    IslandExtrasMessage.match(message, {
      ClickedQueue: () => $.model,
      ChosePlayerAction: ({ action }) => $.emit(IslandExtrasEvents.ChosePlayerAction({ action })),
      RequestedOpenMenu: () => $.evolve({ isMenuOpen: true }),
      RequestedCloseMenu: () => $.evolve({ isMenuOpen: false }),
    }),
  view: (h, model) =>
    h.div.class("mr-2.5 flex flex-none items-center gap-1").children(
      IconButton(h, {
        look: "OnIsland",
        label: "Queue",
        onPress: IslandExtrasMessage.ClickedQueue(),
      })
        .attrs({
          id: CONTROL_ID,
          "aria-describedby": NEXT_IN_ISLAND_ID,
          "aria-expanded": "false",
        })
        .children(
          QueueIcon(h, "size-5"),
          h.span.attr("id", NEXT_IN_ISLAND_ID).class("sr-only").children(nextLine(h.props.next)),
        ),
      PlayerMenu(h, {
        track: h.props.current,
        place: "OnIsland",
        actions: ["OpenAlbum", "SongDetails"],
        isPageOpening: h.props.isPageOpening,
        isOpen: model.isMenuOpen,
        onChose: (action) => IslandExtrasMessage.ChosePlayerAction({ action }),
        onRequestedOpen: IslandExtrasMessage.RequestedOpenMenu(),
        onRequestedClose: IslandExtrasMessage.RequestedCloseMenu(),
      }),
    ),
});
