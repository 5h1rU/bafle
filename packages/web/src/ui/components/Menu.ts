import type { Html } from "@effect/ui/html";
import { AlbumIcon, DetailsIcon, PlayLastIcon, PlayNextIcon } from "./Icon.ts";

// MENUS

// What every menu of the app looks like, whatever it offers and whichever
// component draws it: the one at the end of a row, the player's, and what
// Home's control opens. The Foldkit app's (`src/view/menu.ts`), drawn over
// ui-kit's `Menu` and `Popover`, which put a menu in the top layer, over
// everything, and place it under the control that opens it; it grows out of
// the corner nearest that control.
//
// NOTE: the kit names what Foldkit UI named otherwise: an item the keys or
// the pointer are on is `data-highlighted` (Foldkit UI's `data-active`), the
// side the menu stands on is `data-side` (`data-placement`), and a menu
// coming or going is `data-starting-style` for its first frame and
// `data-ending-style` while it goes (`data-closed` around Foldkit UI's
// enter and leave). Each class list here is written whole with the kit's
// names.

/**
 * The box the kit places a menu by. It is a popover in the top layer, and the
 * browser gives a popover a border, padding, a ground and a scrollbar of its
 * own: this one has none of them, so that only the menu is seen, its shadow
 * whole round it.
 */
export const MENU_POSITIONER_CLASS = "border-0 bg-transparent p-0 overflow-visible";

// NOTE: Foldkit UI puts a menu in the document's body, outside the shell
// that smooths the app's type (`antialiased`), so a Mac draws a menu's words
// with its own smoothing. The kit's menu is written inside the row that
// opens it and would take the shell's: it says the system's smoothing
// itself, so that a menu reads as it did. No other system heeds either.
/** A menu: a card that grows out of the corner nearest the control that opened it. */
export const MENU_CLASS =
  "subpixel-antialiased min-w-60 origin-top-right data-[side=top]:origin-bottom-right overflow-hidden rounded-2xl bg-canvas text-ink shadow-menu ring-1 ring-line outline-none transition-[scale,opacity] duration-150 ease-out data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 motion-reduce:transition-none";

export const MENU_ITEM_CLASS =
  "flex cursor-pointer items-center justify-between gap-8 border-line px-4 py-3 select-none not-first:border-t data-highlighted:bg-panel active:bg-tile";

/** The mark at the end of an item, for what the item does. */
export const MENU_ITEM_ICON_CLASS = "size-5 shrink-0 text-muted";

/**
 * What hears the press that closes a menu: a press anywhere else. It is over
 * the whole screen, so nothing under it is pressed or scrolled while the
 * menu is open. The kit places it, over the whole screen, in the top layer:
 * like the menu's box, it has nothing of a popover's own to be seen.
 */
export const MENU_BACKDROP_CLASS = "touch-none border-0 bg-transparent p-0";

/** Where a menu stands by the control that opens it: under it, at its far end, a little apart, and kept off the screen's edges. */
export const MENU_PLACE = {
  side: "bottom",
  align: "end",
  sideOffset: 4,
  collisionPadding: 12,
} as const;

/** What can be done with a track from a row's menu, or from the player's. */
export type TrackAction = "PlayNext" | "AddToQueue" | "OpenAlbum" | "OpenSong" | "SongDetails";

/** What a thing a menu offers is called, and its mark. */
export type ActionLook = Readonly<{ label: string; icon: typeof DetailsIcon }>;

/**
 * What can be done with a track, wherever it is offered: at the end of its
 * row, under the player's controls, on its own page. One name and one mark
 * for each, so the same thing is called the same everywhere.
 */
export const ACTION_LOOKS: Readonly<Record<TrackAction, ActionLook>> = {
  PlayNext: { label: "Play next", icon: PlayNextIcon },
  AddToQueue: { label: "Add to queue", icon: PlayLastIcon },
  OpenAlbum: { label: "Go to album", icon: AlbumIcon },
  OpenSong: { label: "Song details", icon: DetailsIcon },
  SongDetails: { label: "Song details", icon: DetailsIcon },
};

/** An item as it is at rest: its name, and its mark at the far end. */
export const MenuItemContent = <M>(h: Html.H<M>, look: ActionLook) =>
  h.div.class("contents").children(h.span(look.label), look.icon(h, MENU_ITEM_ICON_CLASS));
