import type { TrackSummary } from "@bafle/domain/Catalog/Track";
import type { Html } from "@effect/ui/html";
import { Menu } from "@effect/ui-kit";
import { FOCUS_STOP, GRID_CELL } from "../kit/FocusGroup.ts";
import { TRACK_ROW_ATTRIBUTE } from "../view/layout.ts";
import { type TrackStatus, isInPlayer, isPlayable } from "../view/track.ts";
import { reason } from "./Feedback.ts";
import { AlertIcon, RetryIcon, SpinnerIcon } from "./Icon.ts";
import {
  MENU_BACKDROP_CLASS,
  MENU_CLASS,
  MENU_ITEM_CLASS,
  MENU_PLACE,
  MENU_POSITIONER_CLASS,
  MenuItemContent,
  actionLookOf,
} from "./Menu.ts";
import { iconControlClass } from "./Control.ts";
import {
  MoreContent,
  type RowPage,
  type RowPages,
  type RowSays,
  hasSomethingAmiss,
  isOpening,
} from "./TrackRow.ts";
import type { Words } from "../words/words.ts";

// THE MENU AT THE END OF A ROW

// Every row of a list ends in a control that opens a menu of what can be done
// with its track besides playing it, which is what a press of the row does
// (playback rule 12). It is drawn over ui-kit's `Menu`. Whether a row's menu
// is open is its owner's to keep (`isOpen`): the menu asks for it to open and
// close, and says what was chosen from it, and nothing is done about either
// here.
//
// NOTE: one ui-kit `Menu` for each row, keyed by the row's menu id, and not
// one for a whole list with a trigger for each row. What a menu writes is
// named after it: the trigger's id (`${menuId}-button`), and the items'
// (`${menuId}-items`), which the trigger names while the menu is open. A menu
// that is closed draws nothing but its trigger.

/** What a row's menu can offer. */
export type RowAction = "PlayNext" | "AddToQueue" | "OpenAlbum" | "OpenSong";

/** The id a row's menu goes by, from the page its list is on and its track. */
export const rowMenuId = (from: string, trackId: string): string =>
  `row-menu-${from.toLowerCase()}-${trackId}`;

/**
 * What a row's menu offers for its track, in the order it is offered. A
 * track is queued once something else is playing: a queue is what comes
 * after a track. Its page and its album's are always listed: one the
 * catalog does not have is listed as not available, and cannot be chosen,
 * so the menu is where the row says what became of what was asked of it.
 */
export const rowActionsOf = (
  track: TrackSummary,
  pages: RowPages,
  status: TrackStatus,
  isPlayerHolding: boolean,
): ReadonlyArray<RowAction> => [
  ...(isPlayable(track) && isPlayerHolding && !isInPlayer(status)
    ? (["PlayNext", "AddToQueue"] as const)
    : []),
  ...(pages.isAlbumOffered ? (["OpenAlbum"] as const) : []),
  "OpenSong",
];

/** What a row has to say of the page an item of its menu leads to, if it leads to one. */
const pageOf = (action: RowAction, pages: RowPages): RowPage => {
  switch (action) {
    case "OpenSong":
      return pages.song;
    case "OpenAlbum":
      return pages.album;
    default:
      return { _tag: "Openable" };
  }
};

/**
 * Whether choosing an item closes the menu. Queueing does. An item that
 * leads to a page answers a press where it was pressed: the menu stays open
 * while the page is on its way, and says on the item if it could not be
 * opened.
 */
const CLOSES_ON_CHOICE: Readonly<Record<RowAction, boolean>> = {
  PlayNext: true,
  AddToQueue: true,
  OpenAlbum: false,
  OpenSong: false,
};

/** An item's name over a line that says what became of what it leads to. */
const ItemWithNote = <M>(h: Html.H<M>, label: string, note: string, noteClass: string) =>
  h.span
    .class("flex min-w-0 flex-col")
    .children(h.span(label), h.span.class(noteClass).children(note));

const SPINNING_ITEM_ICON_CLASS =
  "size-5 shrink-0 text-muted animate-spin motion-reduce:animate-pulse";

/**
 * What an item shows. An item that leads to a page answers a press where it
 * was pressed: the menu stays open, the item's mark turns while the page is
 * on its way, and if the page fails to open the item says so, in the colour
 * of what went wrong, with why, and is the way to try again. Nobody has to
 * open the menu a second time to do that. A page the catalog does not have
 * is listed as not available, and is not to be pressed.
 */
const ItemContent = <M>(h: Html.H<M>, words: Words, action: RowAction, pages: RowPages) => {
  const look = actionLookOf(words, action);
  const page = pageOf(action, pages);
  switch (page._tag) {
    case "Openable":
      return MenuItemContent(h, look);
    case "NotAvailable":
      return h.div
        .attr("data-item-state", "not-available")
        .class("contents text-muted")
        .children(
          ItemWithNote(h, look.label, words.menu.notAvailable, "text-sm text-danger"),
          AlertIcon(h, "size-5 shrink-0 text-danger"),
        );
    case "Opening":
      return h.div
        .attr("data-item-state", "opening")
        .class("contents")
        .children(h.span(look.label), SpinnerIcon(h, SPINNING_ITEM_ICON_CLASS));
    case "Failed":
      return h.div
        .attr("data-item-state", "failed")
        .class("contents text-danger")
        .children(
          ItemWithNote(
            h,
            look.label,
            words.menu.tapToTryAgain(reason(words, page.error)),
            "text-sm",
          ),
          RetryIcon(h, "size-5 shrink-0"),
        );
  }
};

// NOTE: a menu's trigger is no `PressButton`: the kit's menu writes no
// `tabindex` on it.
/**
 * The row's last control and the menu it opens: what else can be done with
 * the row's track. The control is where the row keeps the focus, so it
 * carries the mark the focus is given back by (`TRACK_ROW_ATTRIBUTE`), and
 * it says that the page it asked for is on its way, or that something is
 * amiss. It stands in its menu's wrapper, which says, as the control does,
 * that the menu is open; while it is, the control names the menu's items
 * (`aria-controls`).
 *
 * The menu is not modal: its backdrop covers the screen and hears the press
 * that closes it, so the list behind keeps still and a press anywhere else
 * only closes the menu.
 */
export const RowMenu = <M>(
  h: Html.H<M>,
  words: Words,
  options: Readonly<{
    track: TrackSummary;
    says: RowSays;
    /** The page the row's list is on, which tells its menu from the same track's on another page. */
    from: string;
    /** Whether something is playing, so that the track can be queued after it. */
    isPlayerHolding: boolean;
    isOpen: boolean;
    onChose: (action: RowAction) => M;
    onRequestedOpen: M;
    onRequestedClose: M;
  }>,
) => {
  const { track, says, isOpen } = options;
  const menuId = rowMenuId(options.from, track.id);
  const actions = rowActionsOf(track, says.pages, says.status, options.isPlayerHolding);
  const isAction = (value: string): value is RowAction =>
    actions.some((action) => action === value);

  return Menu(h, {
    key: menuId,
    props: {
      open: isOpen,
      id: `${menuId}-items`,
      modal: false,
      items: actions.map((action) => ({
        value: action,
        label: words.actions[action],
        disabled: pageOf(action, says.pages)._tag === "NotAvailable",
      })),
      ...MENU_PLACE,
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
      h.div.attrs({ ...GRID_CELL, ...(menu.mounted ? { "data-open": "" } : {}) }).children(
        menu
          .trigger({
            element: h.button
              .attrs({
                id: `${menuId}-button`,
                "aria-label": words.menu.more(track.title),
                [`data-${TRACK_ROW_ATTRIBUTE}`]: track.id,
                "aria-busy": isOpening(says.pages) ? "true" : "false",
                ...(hasSomethingAmiss(says.pages) ? { "data-amiss": "" } : {}),
                ...(menu.mounted ? { "data-open": "" } : {}),
                ...FOCUS_STOP,
              })
              .style(menu.mounted ? { position: "relative", zIndex: "1" } : {})
              .class(iconControlClass("OnPage")),
          })
          .children(MoreContent(h, says, isOpen)),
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
                        .item({
                          element: h.div,
                          value: action,
                          closeOnClick: CLOSES_ON_CHOICE[action],
                        })
                        .class(MENU_ITEM_CLASS)
                        .children(ItemContent(h, words, action, says.pages)),
                    ),
                  ),
              )
          : undefined,
      ),
  });
};
