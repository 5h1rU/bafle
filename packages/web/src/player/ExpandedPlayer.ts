import { AlbumId } from "@bafle/domain/Catalog/Album";
import { Component, Head, Mount, UiSchema } from "effect/ui";
import { Html } from "effect/ui/html";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { AppLink } from "../components/AppLink.ts";
import { PICTURE_CLASS, coverTransitionName } from "../components/Artwork.ts";
import { PressButton } from "../components/Control.ts";
import { Said } from "../components/Feedback.ts";
import { pageTitleIdOf } from "../components/Page.ts";
import { CloseReason, Reach, Sheet } from "../kit/Sheet.ts";
import { Refusal } from "../pages/section.ts";
import { AppRoute } from "../routes.ts";
import { InputMethod } from "../services/DocumentGestures.ts";
import { PAGE_IDS } from "../view/documentIds.ts";
import { CONTROL_MESSAGES, PlayerCover, REQUESTS, announcement } from "./controls.ts";
import { Deck, Face, QUEUE_PANEL_ID } from "./Deck.ts";
import { PLAYER_ID } from "./Island.ts";
import { PlayerAction } from "./PlayerMenu.ts";
import { PlayerProvider } from "./PlayerProvider.ts";
import { Queue, queueListOf } from "./Queue.ts";
import { Session } from "./session.ts";
import { SongDetails } from "./SongDetails.ts";
import { SPOKEN } from "../words/LanguageProvider.ts";
import { type Words, wordsOf } from "../words/words.ts";

// THE EXPANDED PLAYER

// The player grown to the size of the screen, on a compact one (playback rules
// 9 and 10). It is the same piece as the island, with the same controls doing
// the same things. It carries the island's name in a view transition, and its
// cover the cover's, so the browser grows the one into the other and shrinks
// it back. Another track becoming the current one changes its words and its
// picture where they stand: the sheet does not move.
//
// It is drawn on a sheet (`kit/Sheet.ts`), which the listener can swipe
// away, and is the page of the track it holds: the box that scrolls in the
// sheet has that page's id, its name and its focus.
//
// It has three faces: the song's, with its cover at full size; the queue's,
// with the songs to come; and the one that says what the catalog knows of
// the song. The deck is one piece on all of them (`Deck.ts`).
//
// NOTE: drawn only while the player is expanded, so what it keeps, the face
// and whether its menu is open, goes with it: opened again, it shows the
// song, which is the face the island grows into, with nothing over it. The
// one other face it opens on is the song's details, when the listener chose
// them from a row of the track the player holds (`opensOn`).

/** The expanded player turning to another face, and back to its song (`player/transitions.css`). */
export const PLAYER_QUEUE_OPENS = "player-queue-opens";
export const PLAYER_QUEUE_CLOSES = "player-queue-closes";

/** Says on the player's sheet which face it shows, which the host reads too as the player closes (`viewTransitions.ts`). */
export const FACE_ATTRIBUTE = "data-pane";

const ExpandedPlayerProps = Schema.Struct({
  session: Session,
  /** Why the catalog could not be asked for the track, while it holds nothing and is not asked again. */
  refusal: Refusal,
  /** Whether the app knows of a page behind in the history, for closing to go back to. */
  hasPageBehind: Schema.Boolean,
  /** Whether the album's page, chosen from the menu, is on its way. */
  isAlbumOpening: Schema.Boolean,
  /**
   * The face the player opens on, read once, as it is first drawn: its
   * song's, or the song's details when those are what the listener asked a
   * row for. From then on the face is the player's own.
   */
  opensOn: Face,
  /** Nothing is set moving for the keys. */
  inputMethod: InputMethod,
});
type ExpandedPlayerProps = typeof ExpandedPlayerProps.Type;

const ExpandedPlayerModel = Schema.Struct({
  face: Face,
  isMenuOpen: Schema.Boolean,
});
type ExpandedPlayerModel = typeof ExpandedPlayerModel.Type;

const ExpandedPlayerMessage = UiSchema.TaggedEnum({
  ...CONTROL_MESSAGES,
  /** The control for the queue, on every face: it leads to the queue, and from it back to the song. */
  ClickedQueue: {},
  /** The head of the other faces, which leads back to the song. */
  ClickedHead: {},
  ClickedLink: { route: AppRoute },
  ChosePlayerAction: { action: PlayerAction },
  RequestedOpenMenu: {},
  RequestedCloseMenu: {},
  RequestedDetailsAgain: {},
  ReachedSheet: { reach: Reach },
  LeftSheet: {},
  RequestedCloseSheet: { reason: CloseReason },
});
type ExpandedPlayerMessage = typeof ExpandedPlayerMessage.Type;

export const ExpandedPlayerEvents = UiSchema.TaggedEnum({
  /** The listener chose, from the menu, the page of the album the track is on. */
  RequestedAlbum: { albumId: AlbumId },
  /** The handle was pressed where there is no page behind to go back to: it is a link. */
  RequestedPage: { route: AppRoute },
  /** The song's details could not be asked, and the listener pressed "Try again". */
  RequestedTryAgain: {},
  /** How much of the sheet is on screen has changed. */
  ReachedSheet: { reach: Reach },
  /** The sheet is off the screen, swiped away. */
  LeftSheet: {},
  /** The listener asked for the player to close, with its handle or with Escape. */
  RequestedClose: { reason: CloseReason },
});

const ExpandedPlayerDef = Html.component({
  name: "ExpandedPlayer",
  props: ExpandedPlayerProps,
  model: ExpandedPlayerModel,
  message: ExpandedPlayerMessage,
  events: ExpandedPlayerEvents,
  reads: { language: SPOKEN },
  restore: false,
});

type Update = Component.Update<
  ExpandedPlayerModel,
  ExpandedPlayerMessage,
  typeof ExpandedPlayerEvents.Type,
  ExpandedPlayerProps
>;

/**
 * Turns the player to another of its faces. Turning from the song's to
 * another, and back, is seen to happen: the cover travels between its place
 * at the head of the sheet and the thumbnail, and the deck between its own.
 * The two are told apart by name, since the cover lands on a different
 * picture each way.
 */
// NOTE: the cover's name is what the host reads second (`viewTransitions.ts`).
const turnTo = ($: Update, face: Face) => {
  const turned = $.evolve({ face });
  const wasSong = $.model.face === "Artwork";
  return $.props.inputMethod === "Keyboard" || wasSong === (face === "Artwork")
    ? turned
    : turned.viewTransition([
        wasSong ? PLAYER_QUEUE_OPENS : PLAYER_QUEUE_CLOSES,
        coverTransitionName($.props.session.current.id),
      ]);
};

// MOUNT

/**
 * Bound to the one piece in the sheet that scrolls: puts it back at its top
 * once the face it has turned to is drawn. The faces are of different
 * lengths and share the one box that scrolls: a face would otherwise be
 * shown from where the other was left, and the song's with its cover off the
 * screen.
 */
export const ShowFaceFromTop = Mount.make(
  "ShowFaceFromTop",
  { args: { face: Face } },
  (content: HTMLElement, first, changes) =>
    Effect.gen(function* () {
      let shown = first.face;
      yield* Stream.runForEach(changes, ({ face }) =>
        Effect.sync(() => {
          if (face !== shown) content.scrollTo({ top: 0, behavior: "instant" });
          shown = face;
        }),
      );
      return yield* Effect.never;
    }),
);

// THE SHEET'S PIECES, BY ITS FACE

// On the song's face the cover fills the head of the sheet from edge to
// edge, as high as the rest leaves, so that the controls and the way to the
// queue are on the first screen whatever its height, and the deck stands
// right under it. On the other faces the head is kept low and stands at the
// top, the deck stands at the foot of the sheet, over what scrolls, and what
// the face lists takes the room between them.

// NOTE: `cqh` and `cqw` are shares of the piece the sheet is drawn in, which
// is a size container (see `sheet/geometry.ts`): the screen, as the sheet
// has it. Under the cover the song's face needs 14rem: the progress, the
// three controls, and the two under them.
const HEAD_CLASSES: Readonly<Record<"Song" | "Face", string>> = {
  Song: "player-head relative isolate flex-none overflow-hidden h-[clamp(15rem,calc(100cqh-14rem-env(safe-area-inset-bottom)),135cqw)] bg-tile text-on-night after:pointer-events-none after:absolute after:inset-0 after:z-1 after:bg-player-veil",
  Face: "player-head relative isolate flex-none overflow-hidden z-3 bg-canvas pb-3 text-ink tall:sticky tall:top-0",
};

/**
 * What a face of the expanded player lists takes the room between the head
 * and the deck, which stands under it at the foot of the sheet. Under the
 * song's face the queue's panel takes none.
 */
const FACE_BODY_CLASSES: Readonly<Record<"UnderSong" | "Queue" | "Details", string>> = {
  UnderSong: "px-6 pt-1 pb-6 flex-none",
  Queue: "px-6 pt-1 pb-6 order-1 grow shrink-0 basis-auto",
  Details: "order-1 grow shrink-0 basis-auto px-6 pt-3 pb-6",
};

/** What a face of the expanded player lists is named once, at its head. */
const FACE_HEADING_CLASS = "text-[1.625rem] leading-[1.2] font-bold tracking-[-0.03em]";

/**
 * How large a title is drawn. The size the design gives it holds a short
 * title in two lines; a longer one is drawn smaller, so that the lines it is
 * given hold it.
 */
type TitleSize = "Large" | "Medium" | "Small" | "Smallest";

const titleSize = (title: string): TitleSize => {
  if (title.length <= 14) return "Large";
  if (title.length <= 30) return "Medium";
  return title.length <= 56 ? "Small" : "Smallest";
};

// NOTE: the title's lines are closer than its letters are tall, and a box
// that cuts what does not fit would cut the tails of the last line with it:
// the room for them is added to the box and taken back from around it.
//
// The design sets Inter, and the app Allo, which draws its letters and the
// spaces between its words closer as they grow: the letters are brought in
// less than the design says, and less the smaller the title is.
//
// A title past what three lines hold (a set's, with its venue and its year)
// is drawn smaller again, and its lines a little further apart: at the
// closest spacing, the tops of a fourth line's letters showed under the
// third, between the clamp and the artist.
const TITLE_CLASSES: Readonly<Record<TitleSize, string>> = {
  Large:
    "-my-[0.12em] -ml-[0.04em] line-clamp-3 py-[0.12em] ps-[0.04em] font-[730] text-balance text-[min(17.66cqw,4.5rem)]/[0.94] tracking-[-0.04em]",
  Medium:
    "-my-[0.12em] -ml-[0.04em] line-clamp-3 py-[0.12em] ps-[0.04em] font-[730] text-balance text-[min(12.4cqw,3.2rem)]/[1] tracking-[-0.028em]",
  Small:
    "-my-[0.12em] -ml-[0.04em] line-clamp-3 py-[0.12em] ps-[0.04em] font-[730] text-balance text-[min(9.4cqw,2.4rem)]/[1.04] tracking-[-0.016em]",
  Smallest:
    "-my-[0.12em] -ml-[0.04em] line-clamp-3 py-[0.12em] ps-[0.04em] font-[730] text-balance text-[min(7.2cqw,1.85rem)]/[1.14] tracking-[-0.008em]",
};

const PAGE_ID = PAGE_IDS.Track;
const TITLE_ID = pageTitleIdOf(PAGE_ID);

type H = Html.H<ExpandedPlayerMessage>;

/**
 * The head of the song's face: the cover from edge to edge, and the track's
 * title over its foot. Nothing else is over the cover but the sheet's
 * handle, which is the sheet's and not this face's.
 *
 * The cover is drawn twice (see player/transitions.css): the one that
 * carries its name in a view transition, and over it the one that stays in
 * the sheet's picture.
 */
// NOTE: the words are keyed by the track, so another track's words are
// another element; and not by the track's id alone, which is the cover's key.
const SongHead = (h: H, { current }: Session) =>
  h.header
    .key("song")
    .class(HEAD_CLASSES.Song)
    .children(
      PlayerCover(h, current, {
        boxClass: "absolute inset-0 size-full",
        rendition: "large",
        isNamed: true,
      }),
      h.div
        .key("art")
        .attr("aria-hidden", "true")
        .class("player-art absolute inset-0")
        .children(
          PlayerCover(h, current, {
            boxClass: "relative size-full",
            rendition: "large",
            isNamed: false,
          }),
        ),
      h.div
        .key(`${current.id}/words`)
        .class("player-caption absolute inset-x-0 bottom-0 z-2 px-6 pb-6.75 wrap-anywhere")
        .children(
          h.h1
            .attrs({ id: TITLE_ID, "data-size": titleSize(current.title) })
            .class(TITLE_CLASSES[titleSize(current.title)])
            .children(current.title),
          h.p
            .class("mt-3 truncate text-[1.375rem]/[1.2] font-medium tracking-tight")
            .children(current.artist.name),
        ),
    );

/**
 * The head of the other faces, the queue's and the one that says what the
 * catalog knows of the track: the same track, drawn back to a thumbnail
 * beside its title at the very top of the sheet, under the handle, with its
 * cover behind as the air of the place. It is kept low, so that what the
 * face is for has the room: nothing stands over it, not even the face's
 * name, which the lit control under the player's controls and the heading
 * of what is listed already say. Pressed, it leads back to the song.
 */
// NOTE: the way back lies over the whole of the head and is not wrapped
// round it: a heading has no place inside a button.
const FaceHead = (h: H, words: Words, { current }: Session, face: Face) => {
  const cover = current.album.cover;
  return h.header
    .key(face)
    .class(HEAD_CLASSES.Face)
    .children(
      cover === undefined || cover === null
        ? undefined
        : h.div
            .key("air")
            .attr("aria-hidden", "true")
            .class(
              "pointer-events-none absolute inset-0 -z-1 after:absolute after:inset-0 after:bg-ambience",
            )
            .children(
              // NOTE: the air round the song is the cover's colours alone:
              // a cover that did not come leaves it clear, with no mark.
              h.img
                .attrs({ decoding: "sync", src: cover.small, alt: "" })
                .class("size-full object-cover", PICTURE_CLASS),
            ),
      h.div
        .key("track")
        .class("relative flex items-center gap-3 px-6 pt-7")
        .children(
          PlayerCover(h, current, {
            boxClass: "relative size-13 shrink-0 rounded-lg",
            rendition: "large",
            isNamed: true,
          }),
          h.div
            .key(`${current.id}/words`)
            .class("min-w-0")
            .children(
              h.h1
                .attrs({ id: TITLE_ID, "data-size": titleSize(current.title) })
                .class("truncate text-lg/[1.2] font-bold tracking-tight")
                .children(current.title),
              h.p
                .class("mt-px truncate text-15 font-medium opacity-86")
                .children(current.artist.name),
            ),
          PressButton(h, ExpandedPlayerMessage.ClickedHead())
            .key("back")
            .attr("aria-label", words.player.backToSong)
            .class(
              "absolute inset-0 cursor-pointer touch-manipulation focus-ring-inset-4 focus-visible:rounded-2xl",
            ),
        ),
    );
};

// THE HANDLE
//
// A short bar at the very top of the sheet, as on any sheet that is swiped
// away: it says how the player is closed, and pressed it closes it. It is the
// sheet's and no face's: it stands there whatever face is shown and however
// far what is in the sheet has been scrolled, white over the cover on the
// song's face (the sheet says which face it shows) and the page's ink on the
// others.
//
// NOTE: the sheet stands under the top of the screen already, wherever it is
// drawn, so the handle is at its very top and adds no inset of its own. A
// browser that draws its own bar over the page can report the screen's inset
// to a page that is not under it, and the handle then stood far down the
// sheet.
const HANDLE_CLASS =
  "group/grabber absolute top-0 left-1/2 z-5 flex h-6 w-24 -translate-x-1/2 cursor-pointer touch-manipulation justify-center pt-1.5 text-ink focus-ring-inset focus-visible:rounded-full group-data-[pane=Artwork]/sheet:text-on-night";

const Grabber = (h: H) =>
  h.span
    .attr("aria-hidden", "true")
    .class(
      "h-1.25 w-9 rounded-full bg-current opacity-32 group-active/grabber:opacity-100 group-data-[pane=Artwork]/sheet:opacity-72 group-data-[pane=Artwork]/sheet:shadow-handle group-data-[pane=Artwork]/sheet:group-active/grabber:opacity-100",
    );

/** What is in the sheet, while the sheet is whole and while it is short of it. */
const CONTENT_CLASSES: Readonly<Record<"Whole" | "Short", string>> = {
  Whole: "relative isolate rounded-t-[inherit] focus-ring-inset overflow-y-auto",
  Short: "relative isolate rounded-t-[inherit] focus-ring-inset overflow-hidden",
};

/** What the face lists, between its head and the deck: nothing on the song's. */
const FaceBody = (h: H, words: Words, { session, refusal }: ExpandedPlayerProps, face: Face) => [
  face === "Details"
    ? h.div
        .key("details-body")
        .class(FACE_BODY_CLASSES.Details)
        .children(
          h.h2.class(FACE_HEADING_CLASS, "mb-3.5").children(words.player.songDetails),
          SongDetails(h, {
            key: session.current.id,
            props: { trackId: session.current.id, refusal },
            onEmit: { RequestedTryAgain: () => ExpandedPlayerMessage.RequestedDetailsAgain() },
          }),
        )
    : undefined,
  // NOTE: kept in the document on the other faces too, empty and hidden: the
  // control that opens it names it as what it opens.
  h.div
    .key("queue-body")
    .attrs({ id: QUEUE_PANEL_ID, hidden: face === "Queue" ? undefined : "" })
    .class(FACE_BODY_CLASSES[face === "Artwork" ? "UnderSong" : "Queue"])
    .children(
      face === "Queue"
        ? [
            h.h2.class(FACE_HEADING_CLASS).children(words.player.upNext),
            Queue(h, { props: { face: "OnSheet", ...queueListOf(session) } }),
          ]
        : undefined,
    ),
];

/** The expanded player, on its sheet. */
export const ExpandedPlayer = ExpandedPlayerDef.make({
  init: ($) => ({ face: $.props.opensOn, isMenuOpen: false }),
  update: {
    ClickedPlay: ($) => $.send(PlayerProvider, REQUESTS.ClickedPlay()),
    ClickedPause: ($) => $.send(PlayerProvider, REQUESTS.ClickedPause()),
    ClickedNext: ($) => $.send(PlayerProvider, REQUESTS.ClickedNext()),
    ClickedPrevious: ($) => $.send(PlayerProvider, REQUESTS.ClickedPrevious()),
    ClickedTryAgain: ($) => $.send(PlayerProvider, REQUESTS.ClickedTryAgain()),
    MovedSeek: ($, moved) => $.send(PlayerProvider, REQUESTS.MovedSeek(moved)),
    CommittedSeek: ($, left) => $.send(PlayerProvider, REQUESTS.CommittedSeek(left)),
    ClickedQueue: ($) => turnTo($, $.model.face === "Queue" ? "Artwork" : "Queue"),
    ClickedHead: ($) => turnTo($, "Artwork"),
    ChosePlayerAction: ($, { action }) =>
      action === "SongDetails"
        ? turnTo($, "Details")
        : $.emit(
            ExpandedPlayerEvents.RequestedAlbum({ albumId: $.props.session.current.album.id }),
          ),
    RequestedOpenMenu: ($) => $.evolve({ isMenuOpen: true }),
    RequestedCloseMenu: ($) => $.evolve({ isMenuOpen: false }),
    ClickedLink: ($, { route }) => $.emit(ExpandedPlayerEvents.RequestedPage({ route })),
    RequestedDetailsAgain: ($) => $.emit(ExpandedPlayerEvents.RequestedTryAgain()),
    ReachedSheet: ($, { reach }) => $.emit(ExpandedPlayerEvents.ReachedSheet({ reach })),
    LeftSheet: ($) => $.emit(ExpandedPlayerEvents.LeftSheet()),
    RequestedCloseSheet: ($, { reason }) => $.emit(ExpandedPlayerEvents.RequestedClose({ reason })),
  },
  head: ({ props }) => [Head.title(props.session.current.title)],
  view: (h, model) => {
    const words = wordsOf(h.reads.language);
    const { session, hasPageBehind, isAlbumOpening } = h.props;
    const { face, isMenuOpen } = model;

    return Sheet(h, {
      props: {
        id: "player-sheet",
        // NOTE: brought on screen by the island growing into it.
        initialEntrance: "AtRest",
        continuesPastEdge: true,
        backdropFollows: { keyframes: "sheet-backdrop" },
        // NOTE: Escape closes the menu first, and gives up a drag of the bar.
        escapeTaken: isMenuOpen || session.seek._tag === "Scrubbing",
      },
      onEmit: {
        Reached: ({ reach }) => ExpandedPlayerMessage.ReachedSheet({ reach }),
        Left: () => ExpandedPlayerMessage.LeftSheet(),
        RequestedClose: ({ reason }) => ExpandedPlayerMessage.RequestedCloseSheet({ reason }),
      },
      view: (sheet) =>
        sheet
          .overlay(h.div)
          // NOTE: over the navigation and the island, which float over the pages.
          .class("z-40")
          .children(
            sheet.backdrop(h.div).class("bg-canvas"),
            sheet.scroller(h.div).children(
              sheet.startMark(h.div),
              sheet
                .stage(h.div)
                .class("pt-3 md:pt-6")
                .children(
                  sheet
                    .sheet(h.section)
                    .attrs({
                      id: PLAYER_ID,
                      "aria-label": words.player.name,
                      "data-layout": "expanded",
                      [FACE_ATTRIBUTE]: face,
                      "data-playback": session.playback._tag,
                    })
                    // NOTE: `box-content`, because the sheet is given
                    // padding past its edge (see `sheetStyles`): its height
                    // is then that of what is seen of it, and the padding
                    // is more sheet below the screen. It has no border
                    // either: a border would make it a pixel taller than
                    // its place, and a sheet that does not fit its place is
                    // never whole on screen.
                    .class(
                      "player-sheet group/sheet box-content h-full w-full max-w-lg rounded-t-3xl bg-canvas text-ink",
                    )
                    .children(
                      // NOTE: it goes back through the browser's history
                      // when the app knows of a page behind, so that page is
                      // found as it was left and the history gains no entry,
                      // and is a plain link to Home when the player's page
                      // was reached directly.
                      hasPageBehind
                        ? sheet
                            .closeControl(h.button)
                            .key("handle")
                            .attrs({ tabindex: "0", "aria-label": words.player.close })
                            .class(HANDLE_CLASS)
                            .children(Grabber(h))
                        : AppLink(h, AppRoute.Home(), (route) =>
                            ExpandedPlayerMessage.ClickedLink({ route }),
                          )
                            .key("handle-home")
                            .attr("aria-label", words.player.close)
                            .class(HANDLE_CLASS)
                            .children(Grabber(h)),
                      // NOTE: what is in the sheet scrolls only while the
                      // sheet is whole. Short of that a swipe on it is the
                      // sheet's, and from the top of what is in it a swipe
                      // down goes on to the sheet: the scroll is handed on
                      // to the box around it, as any scroll that reaches
                      // its end is.
                      //
                      // It is the page: its id, its name and its focus go
                      // on the one piece in the sheet that scrolls, since
                      // arrow keys and Space scroll whatever holds the focus.
                      sheet
                        .content(h.div)
                        .key("content")
                        .attrs({
                          id: PAGE_ID,
                          role: "region",
                          "aria-labelledby": TITLE_ID,
                          tabindex: "0",
                        })
                        .class(CONTENT_CLASSES[sheet.isWhole ? "Whole" : "Short"])
                        .onMount(ShowFaceFromTop({ face }))
                        .children(
                          // NOTE: the pieces are laid in a column that is at
                          // least the sheet's height, so that on the other
                          // faces the deck can stand at its foot under a
                          // short list. The column is inside the box that
                          // scrolls, not that box itself: a column of the
                          // box's own height would press its pieces
                          // together to fit.
                          h.div.class("flex min-h-full flex-col").children(
                            face === "Artwork"
                              ? SongHead(h, session)
                              : FaceHead(h, words, session, face),
                            Deck(
                              h,
                              words,
                              session,
                              {
                                face,
                                isAlbumOpening,
                                isMenuOpen,
                                onChose: (action) =>
                                  ExpandedPlayerMessage.ChosePlayerAction({ action }),
                                onRequestedOpenMenu: ExpandedPlayerMessage.RequestedOpenMenu(),
                                onRequestedCloseMenu: ExpandedPlayerMessage.RequestedCloseMenu(),
                                onQueue: ExpandedPlayerMessage.ClickedQueue(),
                              },
                              ExpandedPlayerMessage,
                            ).key("deck"),
                            FaceBody(h, words, h.props, face),
                            Said(h, announcement(words, session)).key("said"),
                          ),
                        ),
                    ),
                ),
              sheet.endMark(h.div),
            ),
          ),
    });
  },
});
