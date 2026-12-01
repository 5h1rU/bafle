import type { Html } from "@effect/ui/html";
import type { Words } from "../words/words.ts";

// WHAT STANDS BESIDE THE CONTROL THAT PLAYS A SONG, IN WORDS

// A song's row is two controls: the one that plays it and, beside it, its
// menu's, or in the queue its handle. The arrows go from song to song on the
// control the focus is on, so going down a list never comes to the one
// beside: the control that plays says that it is there. It says so as its
// description, which a screen reader says after the control's name and its
// place in the list, and leaves out for whoever has asked for fewer words.
//
// The words are in the document once, drawn by the shell (`BesideWords`) and
// never shown, and each control names them (`besideOf`).

/** What stands beside the control that plays a song: its menu's control, or the handle it is moved by. */
export type Beside = "Menu" | "Handle";

const IDS: Readonly<Record<Beside, string>> = {
  Menu: "beside-menu",
  Handle: "beside-handle",
};

/** What the control that plays a song says of what stands beside it, in its attributes. */
export const besideOf = (beside: Beside): Readonly<Record<string, string>> => ({
  "aria-describedby": IDS[beside],
});

/** The words themselves, once for the whole document, in the listener's language. */
export const BesideWords = <M>(h: Html.H<M>, words: Words) =>
  h.div
    .attr("hidden", "")
    .children(
      h.p.attr("id", IDS.Menu).children(words.beside.Menu),
      h.p.attr("id", IDS.Handle).children(words.beside.Handle),
    );
