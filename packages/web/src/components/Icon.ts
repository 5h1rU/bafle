import type { Html } from "effect/ui/html";

// ICONS

// The marks the app draws, each a view function over the caller's `h`.

/**
 * What an icon wears while the page it leads to is on its way: it breathes
 * where it stands, drawing in and coming back as a pressed thing does, and
 * nothing takes its place. Whoever asks for less motion sees it grow dim and
 * bright instead.
 */
export const BREATHES_CLASS = "motion-safe:animate-breathe motion-reduce:animate-pulse";

/** A 24-unit outline icon, hidden from assistive technology: the text beside it names the thing. */
const OutlineIcon = <M>(h: Html.H<M>, className: string, paths: ReadonlyArray<string>) =>
  h.svg
    .attrs({
      "aria-hidden": "true",
      xmlns: "http://www.w3.org/2000/svg",
      fill: "none",
      viewBox: "0 0 24 24",
      "stroke-width": "1.75",
      stroke: "currentColor",
    })
    .class(className)
    .children(
      paths.map((path) =>
        h.path.attrs({ "stroke-linecap": "round", "stroke-linejoin": "round", d: path }),
      ),
    );

/** A 24-unit filled icon, for the player's controls: shapes that read at a glance. */
const SolidIcon = <M>(h: Html.H<M>, className: string, paths: ReadonlyArray<string>) =>
  h.svg
    .attrs({
      "aria-hidden": "true",
      xmlns: "http://www.w3.org/2000/svg",
      fill: "currentColor",
      viewBox: "0 0 24 24",
    })
    .class(className)
    .children(paths.map((path) => h.path.attr("d", path)));

/**
 * Bafle's mark, the speaker, in the colour of the words it stands with. It
 * is taller than it is wide (196 by 266), so its class says both.
 */
export const MarkIcon = <M>(h: Html.H<M>, className: string) =>
  h.svg
    .attrs({
      "aria-hidden": "true",
      xmlns: "http://www.w3.org/2000/svg",
      fill: "currentColor",
      viewBox: "0 0 196 266",
    })
    .class(className)
    .children(
      h.path.attrs({
        "fill-rule": "evenodd",
        d: "M15 0h166a15 15 0 0 1 15 15v236a15 15 0 0 1-15 15H15a15 15 0 0 1-15-15V15A15 15 0 0 1 15 0Z M69 53a29 29 0 1 0 58 0a29 29 0 1 0-58 0Z M85 53a13 13 0 1 0 26 0a13 13 0 1 0-26 0Z M19 174a79 79 0 1 0 158 0a79 79 0 1 0-158 0Z M64 174a34 34 0 1 0 68 0a34 34 0 1 0-68 0Z",
      }),
    );

export const HomeIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, ["M4 11.5 12 4l8 7.5", "M6 10v9.5h4.5V15h3v4.5H18V10"]);

/**
 * A flame: what is new is what is hot now. Not a sparkle, which every app
 * that has an assistant in it has taken for that.
 */
export const NewIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, [
    "M12 2.75c.6 2.9 2.2 4.6 3.9 6.4 1.5 1.6 2.6 3.4 2.6 5.6a6.5 6.5 0 0 1-13 0c0-1.9.8-3.5 1.9-4.7.3 1.3 1 2.2 2 2.7-.3-3.6.6-6.9 2.6-10Z",
    "M12 20.5a2.75 2.75 0 0 0 2.75-2.75c0-1.4-1-2.3-2.75-4-1.75 1.7-2.75 2.6-2.75 4A2.75 2.75 0 0 0 12 20.5Z",
  ]);

/** Four tiles: music sorted into its kinds. */
export const GenresIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, [
    "M4.5 4.5h6v6h-6v-6Z",
    "M13.5 4.5h6v6h-6v-6Z",
    "M4.5 13.5h6v6h-6v-6Z",
    "M13.5 13.5h6v6h-6v-6Z",
  ]);

/** A mast and the waves it sends out: a station on air. */
export const RadioIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, [
    "M12 13.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z",
    "M12 13.5V20",
    "M8.8 15.2a4.5 4.5 0 0 1 0-6.4",
    "M15.2 8.8a4.5 4.5 0 0 1 0 6.4",
    "M6 18a8.5 8.5 0 0 1 0-12",
    "M18 6a8.5 8.5 0 0 1 0 12",
  ]);

export const SearchIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, [
    "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Z",
    "M15.5 15.5 20 20",
  ]);

/** Stands where a picture would be when the catalog has none. */
export const NoteIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, [
    "M9 17.5V6l10-2v11.5",
    "M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
    "M19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  ]);

/** Three quarters of a ring. Spinning is the caller's class to add. */
export const SpinnerIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, ["M12 3.5a8.5 8.5 0 1 0 8.5 8.5"]);

export const PlayIcon = <M>(h: Html.H<M>, className: string) =>
  SolidIcon(h, className, ["M8 5v14l11.5-7L8 5Z"]);

// NOTE: the three glyphs of the transport are the design's own
// (design/album.pen), with their corners rounded: one shape each, so a
// glyph is the same on the island and in the expanded player.
export const PauseIcon = <M>(h: Html.H<M>, className: string) =>
  SolidIcon(h, className, [
    "M5 4q0-1 1-1h3q1 0 1 1v16q0 1-1 1h-3q-1 0-1-1z m9 0q0-1 1-1h3q1 0 1 1v16q0 1-1 1h-3q-1 0-1-1z",
  ]);

export const NextIcon = <M>(h: Html.H<M>, className: string) =>
  SolidIcon(h, className, [
    "M2 5q0-2 2-1l11 6.5q2 1.5 0 3l-11 6.5q-2 1-2-1z m15 0q0-1 1-1h2q1 0 1 1v14q0 1-1 1h-2q-1 0-1-1z",
  ]);

export const PreviousIcon = <M>(h: Html.H<M>, className: string) =>
  SolidIcon(h, className, [
    "M22 5q0-2-2-1l-11 6.5q-2 1.5 0 3l11 6.5q2 1 2-1z m-15 0q0-1-1-1h-2q-1 0-1 1v14q0 1 1 1h2q1 0 1-1z",
  ]);

/** An arrow turning back on itself: do it again. */
export const RetryIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, ["M19 12a7 7 0 1 1-2.05-4.95", "M19 4.5V8h-3.5"]);

/** Points onward, to a page with more. */
export const ForwardIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, ["M9.5 5.5 16 12l-6.5 6.5"]);

/** Points back, to what came before. */
export const BackIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, ["M14.5 5.5 8 12l6.5 6.5"]);

/** An arrow up and out: what it stands on opens a page of its own. */
export const OpenIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, ["M7.5 16.5 16.5 7.5", "M9 7.5h7.5V15"]);

/** Three dots in a row: there is more that can be done here. */
export const MoreIcon = <M>(h: Html.H<M>, className: string) =>
  SolidIcon(h, className, [
    "M5.5 10.25a1.75 1.75 0 1 1 0 3.5 1.75 1.75 0 0 1 0-3.5Z",
    "M12 10.25a1.75 1.75 0 1 1 0 3.5 1.75 1.75 0 0 1 0-3.5Z",
    "M18.5 10.25a1.75 1.75 0 1 1 0 3.5 1.75 1.75 0 0 1 0-3.5Z",
  ]);

/** Done. */
export const CheckIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, ["M5.5 12.5 10 17l8.5-10"]);

/** A list with a track put at its head: it plays next. */
export const PlayNextIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, ["M4 4.75v5.5l4.5-2.75L4 4.75Z", "M12 7.5h8", "M4 13h16", "M4 18h16"]);

/** A list with a note at its end: the songs that are to play. */
export const QueueIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, [
    "M16 5H3",
    "M11 12H3",
    "M11 19H3",
    "M21 16V5",
    "M21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  ]);

/** A list with a track put at its foot: it plays after the rest. */
export const PlayLastIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, [
    "M4 6h16",
    "M4 11h16",
    "M4 13.75v5.5l4.5-2.75L4 13.75Z",
    "M12 16.5h8",
  ]);

/** A record: the album a track is on. */
export const AlbumIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, [
    "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Z",
    "M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  ]);

/** More about this one thing. */
export const DetailsIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, [
    "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Z",
    "M12 11v5.5",
    "M12 7.75v.01",
  ]);

/** A cog: how the app is set to be, for whoever uses it. */
export const SettingsIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, [
    "M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z",
    "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  ]);

/** Six dots, two by three: the handle of a row in the queue's column, where a pointer takes it up. */
export const GripDotsIcon = <M>(h: Html.H<M>, className: string) =>
  SolidIcon(h, className, [
    "M9.25 4.75a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z",
    "M14.75 4.75a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z",
    "M9.25 10.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z",
    "M14.75 10.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z",
    "M9.25 16.25a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z",
    "M14.75 16.25a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z",
  ]);

/** A cross: what it stands on is closed. */
export const CloseIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, ["M6.5 6.5 17.5 17.5", "M17.5 6.5 6.5 17.5"]);

/** A ring with a stroke and a dot in it: something went wrong here. */
export const AlertIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, [
    "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Z",
    "M12 7.75v5",
    "M12 16.25v.01",
  ]);

/** A picture's frame, with its hill and its sun, struck through: the picture did not come. */
export const PictureFailedIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, [
    "M6 4.5h12A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V6A1.5 1.5 0 0 1 6 4.5Z",
    "m4.5 15.5 4-4 3 3",
    "M15.5 9.25v.01",
    "M3.5 3.5l17 17",
  ]);

// NOTE: the two below are the marks of the places they lead to, drawn as
// those places draw them: the one thing here that is not the app's own.

/** The mark of X. */
export const XIcon = <M>(h: Html.H<M>, className: string) =>
  SolidIcon(h, className, [
    "M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z",
  ]);

/** The mark of LinkedIn. */
export const LinkedInIcon = <M>(h: Html.H<M>, className: string) =>
  SolidIcon(h, className, [
    "M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286ZM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065Zm1.782 13.019H3.555V9h3.564v11.452ZM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003Z",
  ]);

/** Three bars: the handle a row of a list is taken up by, to be put elsewhere in it. */
export const GripIcon = <M>(h: Html.H<M>, className: string) =>
  OutlineIcon(h, className, ["M5 8.5h14", "M5 12h14", "M5 15.5h14"]);
