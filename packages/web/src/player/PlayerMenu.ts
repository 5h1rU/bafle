import type { TrackSummary } from "@bafle/domain/Catalog/Track";
import type { Html } from "@effect/ui/html";
import { Menu } from "@effect/ui-kit";
import * as Schema from "effect/Schema";
import { iconControlClass } from "../components/Control.ts";
import { MoreIcon } from "../components/Icon.ts";
import {
  MENU_BACKDROP_CLASS,
  MENU_CLASS,
  MENU_ITEM_CLASS,
  MENU_POSITIONER_CLASS,
  MenuItemContent,
  actionLookOf,
} from "../components/Menu.ts";
import type { Words } from "../words/words.ts";

// THE PLAYER'S MENU

// The control, three dots, that opens a menu of what else can be done with the
// track that is playing, as the control at the end of a row does for the row's
// track. It is drawn over ui-kit's `Menu`. Whether it is open is its owner's
// to keep (`isOpen`), and nothing is done here about what is chosen from it.

/**
 * What the player's menu can offer: the page of the album the track is on,
 * and what the catalog knows of the track.
 */
export const PlayerAction = Schema.Literals(["OpenAlbum", "SongDetails"]);
export type PlayerAction = typeof PlayerAction.Type;

const MENU_ID = "player-more";

/** Where the menu's control stands: on the island of a desktop's screen, or under the expanded player's controls. */
type PlayerMenuPlace = "OnIsland" | "OnSheet";

/** The control's mark in each place, at rest and while a page chosen from the menu is on its way: it then breathes. */
const GLYPHS: Readonly<Record<PlayerMenuPlace, Readonly<{ rest: string; opening: string }>>> = {
  OnIsland: {
    rest: "size-5",
    opening: "size-5 motion-safe:animate-breathe motion-reduce:animate-pulse",
  },
  OnSheet: {
    rest: "size-6",
    opening: "size-6 motion-safe:animate-breathe motion-reduce:animate-pulse",
  },
};

/** Where the menu stands by its control: over it, at the control's inner end, and kept off the screen's edges. */
const PLACES = {
  OnIsland: { side: "top", align: "end", sideOffset: 8, collisionPadding: 12 },
  OnSheet: { side: "top", align: "start", sideOffset: 8, collisionPadding: 12 },
} as const;

/**
 * The control and its menu. While a page chosen from the menu is on its way
 * the control says so, as a navigation item does: its mark breathes.
 */
export const PlayerMenu = <M>(
  h: Html.H<M>,
  words: Words,
  options: Readonly<{
    track: TrackSummary;
    place: PlayerMenuPlace;
    actions: ReadonlyArray<PlayerAction>;
    isPageOpening: boolean;
    isOpen: boolean;
    onChose: (action: PlayerAction) => M;
    onRequestedOpen: M;
    onRequestedClose: M;
  }>,
) => {
  const { actions, isOpen, isPageOpening, place } = options;
  const isAction = (value: string): value is PlayerAction =>
    actions.some((action) => action === value);

  return Menu(h, {
    props: {
      open: isOpen,
      id: `${MENU_ID}-items`,
      modal: false,
      items: actions.map((action) => ({ value: action, label: words.actions[action] })),
      ...PLACES[place],
    },
    onEmit: {
      RequestedOpen: () => options.onRequestedOpen,
      RequestedClose: () => options.onRequestedClose,
      Picked: ({ value }) => (isAction(value) ? options.onChose(value) : undefined),
      Highlighted: () => undefined,
      RequestedQuery: () => undefined,
      Settled: () => undefined,
    },
    view: (menu) =>
      h.div.children(
        menu
          .trigger({
            element: h.button
              .attrs({
                id: `${MENU_ID}-button`,
                "aria-label": words.menu.more(options.track.title),
                "aria-busy": isPageOpening ? "true" : "false",
                // NOTE: lit by its owner's own word that the menu is open,
                // which is taken back the moment it is closed. What the kit
                // says on its control holds for as long as the menu takes to
                // fade away, and a control lit by that stayed lit over a
                // menu that was no longer there.
                ...(isOpen ? { "data-lit": "" } : {}),
              })
              .class(iconControlClass(place)),
          })
          .children(MoreIcon(h, GLYPHS[place][isPageOpening ? "opening" : "rest"])),
        menu.mounted ? menu.backdrop(h.div).class(MENU_BACKDROP_CLASS) : undefined,
        menu.mounted
          ? menu
              .positioner(h.div)
              .class(MENU_POSITIONER_CLASS)
              .children(
                menu
                  .popup(h.div)
                  .class(MENU_CLASS)
                  .children(
                    actions.map((action) =>
                      menu
                        .item({ element: h.div, value: action })
                        .class(MENU_ITEM_CLASS)
                        .children(MenuItemContent(h, actionLookOf(words, action))),
                    ),
                  ),
              )
          : undefined,
      ),
  });
};
