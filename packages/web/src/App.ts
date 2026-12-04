import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import { AlbumId } from "@bafle/domain/Catalog/Album";
import type { CatalogHealth } from "@bafle/domain/Catalog/CatalogHealth";
import { TrackId, TrackSummary } from "@bafle/domain/Catalog/Track";
import {
  Command,
  Component,
  Head,
  Mount,
  Router,
  Subscription,
  UiSchema,
  type View,
} from "effect/ui";
import { Html, HtmlHead, HtmlSubscription } from "effect/ui/html";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { AudioEngine } from "./player/audioEngine.ts";
import { DESKTOP_QUERY, Screen } from "./screen.ts";
import { asWait } from "./timing.ts";
import { startWhenSeen, transitionsJustMade } from "./view/seenStart.ts";
import { CatalogError, Unreachable } from "./catalog/CatalogError.ts";
import { CatalogCheck } from "./queries/CatalogCheck.ts";
import {
  MarkFailedPictures,
  coverTransitionName,
  pictureFlightName,
} from "./components/Artwork.ts";
import { BesideWords } from "./components/Beside.ts";
import { Pill } from "./components/Control.ts";
import { Crash } from "./components/Crash.ts";
import { DockNavigation } from "./components/DockNavigation.ts";
import { reason } from "./components/Feedback.ts";
import { MarkIcon } from "./components/Icon.ts";
import { Notice, type NoticeOf, type NoticeReason } from "./components/Notice.ts";
import { pageTitleIdOf } from "./components/Page.ts";
import {
  SETTINGS_CONTROL_ATTRIBUTE,
  SETTINGS_ROW_ID,
  SettingsRow,
} from "./components/SettingsLink.ts";
import { GenresPage } from "./pages/GenresPage.ts";
import { HomePage } from "./pages/HomePage.ts";
import { NewPage } from "./pages/NewPage.ts";
import { AlbumPage } from "./pages/AlbumPage.ts";
import { ArtistPage } from "./pages/ArtistPage.ts";
import { GenrePage } from "./pages/GenrePage.ts";
import { NotFoundPage } from "./pages/NotFoundPage.ts";
import { PageStatus } from "./pages/PageStatus.ts";
import { PlaylistPage } from "./pages/PlaylistPage.ts";
import { StationPage } from "./pages/StationPage.ts";
import { TrackPage } from "./pages/TrackPage.ts";
import {
  AlbumRow,
  PageRefusal,
  QueuedRow,
  RowPageAction,
  type RowsOf,
  queuedPlaceOf,
} from "./pages/rows.ts";
import { RadioPage } from "./pages/RadioPage.ts";
import { SearchPage, TYPING_PAUSE } from "./pages/SearchPage.ts";
import { SettingsPage } from "./pages/SettingsPage.ts";
import type { SectionProps } from "./pages/section.ts";
import { KeepTabStops } from "./kit/FocusGroup.ts";
import { CloseReason, Reach } from "./kit/Sheet.ts";
import { Face } from "./player/Deck.ts";
import { ExpandedPlayer } from "./player/ExpandedPlayer.ts";
import { Island } from "./player/Island.ts";
import { PlayerAction } from "./player/PlayerMenu.ts";
import { PlayerCommands, PlayerProvider, canEnqueue } from "./player/PlayerProvider.ts";
import { QUEUE_CONTROL_ID, QueueColumn } from "./player/Queue.ts";
import type { Light, Session } from "./player/session.ts";
import { REPLY_TIMEOUT } from "./queries/asking.ts";
import { CatalogQueries } from "./queries/catalogLayer.ts";
import { type PageQueries, isMissing, pageEntryOf } from "./queries/pages.ts";
import {
  AppRoute,
  type MenuSection,
  addressOf,
  circleSectionOf,
  isSamePage,
  isSameRoute,
  isSection,
  menuSectionRoute,
  searchedTerm,
} from "./routes.ts";
import { screenDrawn } from "./screenHeld.ts";
import {
  type DocumentGestures,
  InputMethod,
  TOP_WITHIN_PIXELS,
  inputMethodChanges,
  reachedTop,
  searchFieldDrags,
  wentDown,
} from "./services/DocumentGestures.ts";
import { FIRST_POSITION, HistoryMoves, type Landing, landings } from "./services/HistoryMoves.ts";
import { Preferences } from "./services/Preferences.ts";
import { CANVAS_ATTRIBUTE, DEFAULT_THEME, Theme, paintTheme } from "./theme/themes.ts";
import { NAVIGATION_ID, SEARCH_FIELD_ID, SKIP_ID, pageIdOf } from "./view/documentIds.ts";
import { KeepVisitScroll } from "./visitScroll.ts";
import { firstPicturesOf } from "./view/firstPictures.ts";
import { type Presence, TILE_ATTRIBUTES, TRACK_ROW_ATTRIBUTE } from "./view/layout.ts";
import { preparePictures } from "./view/pictures.ts";
import { QueuePlace } from "./view/track.ts";
import { LanguageProvider } from "./words/LanguageProvider.ts";
import { DEFAULT_LANGUAGE, Language } from "./words/languages.ts";
import { type Words, wordsOf } from "./words/words.ts";

// THE SHELL

// The app's root: the page on screen and the one the listener is heading for,
// every page in its place, the navigation, the notice over the page and what
// is said of it to assistive technology.
//
// What the catalog said of a page is never in the Model: each page watches
// its own query entry (`pages/`), and the shell only notes what it learned
// of each page as it asked (`held`, `refused`), which is what the listener
// did and what decides where the screen goes (navigation rules 1 to 7).
//
// The player (`player/PlayerProvider.ts`) is round all of it: what is drawn
// in it reads what plays, and sends it what is to play. The shell hears of
// the player only which track it holds. On a compact screen, while that
// track's page is on screen, that page is the player expanded, on its sheet
// (`player/ExpandedPlayer.ts`).

// MODEL

/**
 * How a page comes to take the screen: gone back to, gone forward to, or
 * chosen. A page at an entry that cannot be placed comes as one chosen does.
 */
const Entrance = Schema.Literals(["Returning", "Advancing", "Arriving"]);
type Entrance = typeof Entrance.Type;

/**
 * The one page the app is waiting to put on screen in place of the one that
 * is there. A link chose it (`Intention`): the URL has not moved, and moves
 * when the page takes the screen. Or the browser went to it by Back or
 * Forward, or a direct link (`Arrival`): the URL has moved already, and only
 * the screen is held. Whatever the listener does next abandons it.
 */
const Awaiting = UiSchema.TaggedEnum({
  Nothing: {},
  // NOTE: `onPage` marks a page asked for from where there is no room to
  // say how it went, the island's menu: it takes the screen with whatever
  // there is to say of it.
  Intention: {
    route: AppRoute,
    viaKeyboard: Schema.Boolean,
    onPage: Schema.optionalKey(Schema.Literal(true)),
  },
  Arrival: {
    route: AppRoute,
    at: Schema.Number,
    entrance: Entrance,
    viaKeyboard: Schema.Boolean,
  },
});
type Awaiting = typeof Awaiting.Type;

/**
 * What the catalog said of a page that could not be shown with what it
 * holds: that it has no such thing, which will not change, or why it could
 * not be asked.
 */
const Refusal = PageRefusal;
type Refusal = PageRefusal;

const StaleReason = Schema.Literals(["CatalogUnavailable", "Unreachable"]);

/**
 * What the sheet the expanded player is drawn on has said of itself. There
 * is a sheet only while the player is expanded, which is derived
 * (`isPlayerExpanded`), and the last one's word outlives it: it tells a
 * player that was swiped away, or closed with Escape, from one that closed
 * with something to see (`transitionOf`).
 */
const PlayerSheet = Schema.Struct({
  reach: Reach,
  dismissedByKeyboard: Schema.Boolean,
});

/** The sheet as it enters the document: whole, brought on screen by the island growing into it. */
const SHEET_ENTERING: typeof PlayerSheet.Type = { reach: "Whole", dismissedByKeyboard: false };

/**
 * What the shell starts from: the route the browser is at, and what the
 * listener chose in Settings another day, read off their device as the app
 * is mounted (`entry.ts`). Each is a seed: the shell copies it into its Model
 * and holds it from then on. Without them the app speaks English in the
 * mark's theme, as a test's does.
 */
const AppProps = Schema.Struct({
  route: AppRoute,
  /** The position of the browser's entry: past the first, when the app is loaded again. */
  initialPosition: Schema.optionalKey(Schema.Number),
  /**
   * The pages of the entries right behind that one and right ahead of it,
   * where the history can say (`around` in `services/HistoryMoves.ts`): the
   * app loaded again in the middle of a history starts knowing them.
   */
  initialTrail: Schema.optionalKey(Schema.Array(AppRoute)),
  initialAhead: Schema.optionalKey(Schema.Array(AppRoute)),
  initialLanguage: Schema.optionalKey(Language),
  initialTheme: Schema.optionalKey(Theme),
});

export const AppModel = Schema.Struct({
  /** The route whose page is on screen. It is the URL too, but while an `Arrival` is awaited. */
  route: AppRoute,
  /** The position, in the browser's history, of the entry whose page is on screen. */
  at: Schema.Number,
  /** How the page on screen came to take it. */
  entrance: Entrance,
  awaiting: Awaiting,
  /**
   * The pages of the entries right behind the one the browser is at, the
   * nearest last, as far as the app knows: a page chosen by a link puts the
   * one it left here.
   */
  trail: Schema.Array(AppRoute),
  /**
   * The pages of the entries right ahead of it, the nearest first, as far as
   * the app knows: a move back puts the ones it left here, and a page chosen
   * by a link takes their place.
   */
  ahead: Schema.Array(AppRoute),
  /** The pages the catalog has answered, by address: they take the screen at once, and refresh behind it. */
  held: Schema.Record(Schema.String, Schema.Boolean),
  /** The pages the catalog has none of, or could not be asked for with nothing held, by address. */
  refused: Schema.Record(Schema.String, Refusal),
  /** The page whose refresh failed behind what it holds, and why. */
  stale: Schema.NullOr(Schema.Struct({ address: Schema.String, reason: StaleReason })),
  /** The page a tile chose that could not be asked: the tile says so, and the page on screen stays. */
  maybeFailedTile: Schema.NullOr(Schema.String),
  /** What Search's field held when the listener left it, which the navigation's Search leads back to. */
  maybeSearchText: Schema.NullOr(Schema.String),
  /**
   * The term of the answer Search shows, while it shows one: the field's
   * own, or an earlier one's, whose results stay while the field's waits or
   * could not be asked (navigation rule 8).
   */
  maybeFoundTerm: Schema.NullOr(Schema.String),
  /**
   * Whether the first page has had anything of its own to show yet. Until it
   * has, the mark the page opened with stands over the placeholders.
   */
  launch: Schema.Literals(["Launching", "Launched"]),
  /** The sections still to be asked for ahead of the listener, after the one being asked for now. */
  toAskAhead: Schema.Array(Schema.Literals(["Home", "New", "Genres", "Radio"])),
  staleNotice: Schema.Literals(["Open", "Dismissed"]),
  connection: Schema.Literals(["Online", "Offline"]),
  /** Why the notice last spoke, so that it says the same as it goes. */
  lastNoticeReason: Schema.Literals([
    "Offline",
    "Unreachable",
    "CatalogUnavailable",
    "SoundDown",
    "PicturesDown",
  ]),
  /**
   * Whether the catalog is being checked (`CatalogCheck`): from the moment
   * something it gives outside its answers failed (a song's sound, a
   * picture) until it says it all works again. A page it did not answer says
   * so already. What the check says is the query's, and not the Model's.
   */
  checkingCatalog: Schema.Boolean,
  screen: Screen,
  inputMethod: InputMethod,
  /** The navigation at the foot of a narrow screen: whole, or drawn back to its circle. */
  navigation: Schema.Literals(["Open", "Minimized"]),
  /** The language the app speaks, which the listener chooses in Settings. */
  language: Language,
  /** The theme the app is drawn in, which the listener chooses in Settings: the document says it (`PaintTheme`). */
  theme: Theme,
  /** The id of the row's menu that is open, if one is: one at a time, on the page on screen. */
  openRowMenu: Schema.NullOr(Schema.String),
  /**
   * The row each album was last asked from, by the album's id: of all the
   * rows an album is on, that one says the album is on its way, or that it
   * could not be opened.
   */
  albumRows: Schema.Record(Schema.String, AlbumRow),
  /** The row, or the track's page, whose track has just been queued: its control shows it for a moment. */
  queued: Schema.NullOr(QueuedRow),
  /** The track the player holds, as the player told it (`ChangedPlayerTrack`): until there is one there is no island. */
  playingTrackId: Schema.NullOr(TrackId),
  playerSheet: PlayerSheet,
  /**
   * The face the expanded player opens on: its song's, but when the listener
   * chose Song details from a row of the track the player holds, which is
   * that player's own face for them. It is the player's to keep once it is
   * open (`face` in its Model), and is forgotten here as the player closes.
   */
  playerOpensOn: Face,
  /**
   * Whether the queue stands open beside the page, on a desktop's screen. It
   * is no page's and no list's: left open, it stays open on another page and
   * when another list is played.
   */
  columnOpen: Schema.Boolean,
  /** Whether a part of the app has failed: the page that says the app stopped then has the screen, for good. */
  stopped: Schema.Boolean,
});
export type AppModel = typeof AppModel.Type;

export const AppMessage = UiSchema.TaggedEnum({
  /** The Router's word of the address, which a move through the history says more of (`Landed`). */
  ChangedRoute: { route: AppRoute },
  /** A move through the browser's history landed on an entry: its page, and its position, if it has one. */
  Landed: {
    route: AppRoute,
    at: Schema.NullOr(Schema.Number),
    added: Schema.optionalKey(Schema.Boolean),
  },
  ClickedLink: { route: AppRoute },
  ClickedTryAgain: {},
  ClickedDismissStaleNotice: {},
  /** A picture in the document did not come (`MarkFailedPictures`). */
  FailedPicture: {},
  /** The player could not sound the track it holds, asked again included. */
  PlayerCouldNotSound: {},
  /** The catalog was checked: what of it is down, the first of what the listener would miss, or nothing. */
  CheckedCatalog: {
    down: Schema.NullOr(Schema.Literals(["SoundDown", "PicturesDown", "CatalogUnavailable"])),
  },
  ClickedShowNavigation: {},
  /** Another language was chosen, in Settings. */
  ChoseLanguage: { language: Language },
  /** Another theme was chosen, in Settings. */
  ChoseTheme: { theme: Theme },
  /** The way past the navigation was pressed: the first thing the Tab key comes to. */
  ClickedSkipToContent: {},
  RequestedOpenRowMenu: { menuId: Schema.String },
  RequestedCloseRowMenu: {},
  ChoseRowAction: { from: Schema.String, track: TrackSummary, action: RowPageAction },
  /** A track was sent to the player's queue, from a row's menu or from its own page. */
  QueuedRowTrack: { from: Schema.String, track: TrackSummary, place: QueuePlace },
  CompletedWaitToClearQueued: {},
  ChangedPlayerTrack: { trackId: TrackId },
  /** Something was chosen from the island's menu, for the track the player holds. */
  ChoseIslandAction: { action: PlayerAction, trackId: TrackId, albumId: AlbumId },
  /** The island's way to the queue, on a desktop's screen: it opens the queue beside the page, and closes it. */
  ToggledQueueColumn: {},
  /** The control at the head of the queue's column. */
  ClickedCloseQueueColumn: {},
  /** The expanded player's menu: the page of the album its track is on. */
  RequestedPlayerAlbum: { albumId: AlbumId },
  /** How much of the expanded player's sheet is on screen has changed. */
  ReachedPlayerSheet: { reach: Reach },
  /** The expanded player's sheet is off the screen, swiped away. */
  LeftPlayerSheet: {},
  /** The expanded player was asked to close, with its handle or with Escape. */
  RequestedClosePlayer: { reason: CloseReason },
  SucceededOpenPage: { route: AppRoute, forScreen: Schema.Boolean, missing: Schema.Boolean },
  FailedOpenPage: { route: AppRoute, forScreen: Schema.Boolean, error: CatalogError },
  SucceededRefreshPage: { route: AppRoute, missing: Schema.Boolean },
  FailedRefreshPage: { route: AppRoute, error: CatalogError },
  CompletedAskAhead: { route: AppRoute, held: Schema.Boolean },
  ChangedScreen: { screen: Screen },
  ChangedInputMethod: { method: InputMethod },
  RegainedConnection: {},
  LostConnection: {},
  ScrolledDown: {},
  ScrolledToTop: {},
  MeasuredReturnedPage: { top: Schema.Number },
  ChangedSearchText: { text: Schema.String },
  ClearedSearch: {},
  DraggedSearchPage: {},
  /** The player, a page, the island or what the shell says failed. */
  FailedPart: {},
});
export type AppMessage = typeof AppMessage.Type;

// WHAT THE MODEL SAYS

/** The page the app is waiting to put on screen, if any. */
const maybeHeadedFor = (model: AppModel): AppRoute | undefined =>
  model.awaiting._tag === "Nothing" ? undefined : model.awaiting.route;

/** An entry of the browser's history: its page, and its position. */
type Place = Readonly<{ route: AppRoute; at: number }>;

/** The entry the app takes the browser to be at. */
const urlPlaceOf = ({ awaiting, route, at }: AppModel): Place =>
  awaiting._tag === "Arrival" ? { route: awaiting.route, at: awaiting.at } : { route, at };

/** The page behind the one on screen in the browser's history, when the app knows of one. */
const wayBackOn = (trail: ReadonlyArray<AppRoute>): AppRoute | undefined => trail.at(-1);

/**
 * Whether the app holds what a route's page shows, so the page can take the
 * screen without a wait. A page that needs nothing of the catalog always does.
 */
const isHeld = (model: AppModel, route: AppRoute): boolean =>
  pageEntryOf(route) === undefined || model.held[addressOf(route)] === true;

const refusalOf = (model: AppModel, route: AppRoute): Refusal | undefined =>
  model.refused[addressOf(route)];

/** Why a page could not be asked, when it could not and holds nothing. */
const loadErrorOf = (model: AppModel, route: AppRoute): CatalogError["_tag"] | undefined => {
  const refusal = refusalOf(model, route);
  return refusal === undefined || refusal === "Missing" ? undefined : refusal;
};

/** The term whose results Search keeps while the one its field asks for could not be asked, when it has any. */
const termKeptBehindFailure = (model: AppModel, route: AppRoute): string | null =>
  route._tag === "Search" && loadErrorOf(model, route) !== undefined ? model.maybeFoundTerm : null;

/**
 * Why the page on screen shows what it loaded earlier: a refresh behind it
 * failed, or Search could not be asked for what its field holds and keeps
 * what an earlier term found.
 */
const staleErrorOf = (model: AppModel): CatalogError["_tag"] | undefined => {
  if (termKeptBehindFailure(model, model.route) !== null) return loadErrorOf(model, model.route);
  return model.stale !== null && model.stale.address === addressOf(model.route)
    ? model.stale.reason
    : undefined;
};

/**
 * Whether a route's page is the player itself, expanded: the page of the
 * track it holds, on a compact screen. On a desktop's screen the player does
 * not expand, and that page is a track's page like any other.
 */
const isPlayersPage = (model: AppModel, route: AppRoute): boolean =>
  model.screen === "Compact" &&
  route._tag === "Track" &&
  route.params.trackId === model.playingTrackId;

/**
 * Whether a route's page has more than placeholders to show: what the
 * catalog said of it, or that it could not be asked. Search shows what an
 * earlier term found while a new one waits (navigation rule 8), so it has
 * something to show while it holds any term's answer. The page of the track
 * the player holds always has: it is the player itself.
 */
const canShow = (model: AppModel, route: AppRoute): boolean =>
  isHeld(model, route) ||
  refusalOf(model, route) !== undefined ||
  (route._tag === "Search" && model.maybeFoundTerm !== null) ||
  isPlayersPage(model, route);

/**
 * Whether the player is expanded (playback rule 9). Nothing records this:
 * the route says which track is on screen, the player said which it holds,
 * and the two are compared. On any other page the player is its island.
 */
const isPlayerExpanded = (model: AppModel): boolean => isPlayersPage(model, model.route);

/**
 * The page the expanded player is over, in the browser's history as far as
 * the app knows of it: where closing it leads. An entry of the player's own
 * page is none, since that page is the player (playback rule 9). There is one
 * behind it when it was opened over the page of a track it then went on to
 * (`moveInPlace`).
 */
const behindPlayer = (model: AppModel): AppRoute | undefined =>
  model.trail.findLast((route) => !isPlayersPage(model, route));

/**
 * The move through the history that closes the expanded player onto the page
 * it is over, when the app knows of one: one move, to that page's own entry.
 * It is the entry right behind, but for when entries of the player's own
 * page stand between (`moveInPlace`), which are passed over in the same move.
 */
// NOTE: a move to each entry in turn landed on the player's own page first,
// which had nothing to show, and went on from there once that was answered.
const backFromPlayer = (model: AppModel): AppCommand | undefined => {
  const behind = model.trail.findLastIndex((route) => !isPlayersPage(model, route));
  if (behind === -1) return undefined;
  const entries = model.trail.length - behind;
  return entries === 1 ? wentBack() : GoBackTo.make({ at: model.at - entries });
};

/**
 * Whether the expanded player's sheet is short of whole: on its way off the
 * screen under the listener's finger, or already off it. What is behind the
 * sheet is drawn only then. With the sheet whole nothing of it could be seen,
 * and it stays as it is behind any other page: hidden, and out of reach.
 */
const isSheetAway = (model: AppModel): boolean =>
  isPlayerExpanded(model) && model.playerSheet.reach !== "Whole";

/**
 * Whether the expanded player's sheet has left the screen, swiped away or
 * dismissed by the keyboard: nothing of the player is left to see, and the
 * screen is whatever is behind it.
 */
const hasSheetGone = (model: AppModel): boolean =>
  isPlayerExpanded(model) &&
  (model.playerSheet.reach === "Gone" || model.playerSheet.dismissedByKeyboard);

/**
 * Whether a page can take the screen without a wait: the app holds what it
 * shows, or the screen only holds placeholders, which is nothing worth
 * holding. The page of the track the player holds is a third case, on a
 * compact screen: it is the player expanded, drawn from what its queue
 * already holds, and what the catalog adds fills in place. A player whose
 * sheet has gone is a fourth: the screen holds nothing at all.
 */
// NOTE: the page behind the player is not always held. The app loaded again
// knows of it from the history (`initialTrail`) and has asked nothing of it:
// held back until its answer came, it left the listener an empty screen at
// its address.
const needsNoWait = (model: AppModel, route: AppRoute): boolean =>
  isHeld(model, route) ||
  !canShow(model, model.route) ||
  isPlayersPage(model, route) ||
  hasSheetGone(model);

/**
 * Whether a page was chosen from a tile: an album's that no row asked for,
 * or an artist's, a playlist's, a genre's or a station's, which only a tile
 * leads to. An album asked from a row's menu is that row's to speak for.
 */
const isChosenFromTile = (model: AppModel, route: AppRoute): boolean =>
  (route._tag === "Album" && model.albumRows[route.params.albumId] === undefined) ||
  route._tag === "Artist" ||
  route._tag === "Playlist" ||
  route._tag === "Genre" ||
  route._tag === "Station";

/** Whether what is awaited is a page that takes the screen with whatever there is to say of it. */
const isSaidOnPage = (awaiting: Awaiting): boolean =>
  awaiting._tag === "Intention" && awaiting.onPage === true;

/**
 * The track of the row a page was asked from, when a row asked for it: a
 * track's page is opened from its row's menu, and an album's is when a row
 * asked for it.
 */
const maybeAskingRowTrack = (model: AppModel, route: AppRoute): string | undefined => {
  if (route._tag === "Track") return route.params.trackId;
  return route._tag === "Album" ? model.albumRows[route.params.albumId]?.trackId : undefined;
};

/** The pages that lead to an album's: a section, or the page of something that shelves albums. */
const leadsToAlbums = (route: AppRoute): boolean =>
  isSection(route) ||
  route._tag === "Artist" ||
  route._tag === "Playlist" ||
  route._tag === "Genre" ||
  route._tag === "Station";

/** The pages an artist or a playlist is opened from: a section, or a genre's page. Each shelves them. */
const leadsToArtistsAndPlaylists = (route: AppRoute): boolean =>
  isSection(route) || route._tag === "Genre";

/**
 * How a page of a kind stands: on screen, kept behind it, or uncovered by
 * the player's sheet as it goes. The page a sheet uncovers is the one the
 * player was opened over, which is where closing it leads.
 */
const presenceOf = (model: AppModel, kind: AppRoute["_tag"]): Presence => {
  if (model.route._tag === kind) return "OnScreen";
  return isSheetAway(model) && behindPlayer(model)?._tag === kind ? "Uncovered" : "Kept";
};

// UPDATE

/** The Commands the shell gives. */
type AppCommand =
  | ReturnType<typeof OpenPage.make>
  | ReturnType<typeof RefreshPage.make>
  | ReturnType<typeof AskAhead.make>
  | ReturnType<typeof FocusElement.make>
  | ReturnType<typeof ScrollPageToTop.make>
  | ReturnType<typeof MeasureReturnedPage.make>
  | ReturnType<typeof PaintSystemBar.make>
  | ReturnType<typeof WaitForTypingPause.make>
  | ReturnType<typeof LetGoOfSearchField.make>
  | ReturnType<typeof WaitToClearQueued.make>
  | ReturnType<typeof KeepLanguage.make>
  | ReturnType<typeof KeepTheme.make>
  | ReturnType<typeof PaintTheme.make>
  | ReturnType<typeof pushed>
  | ReturnType<typeof replaced>
  | ReturnType<typeof wentBack>
  | ReturnType<typeof GoBackTo.make>
  | ReturnType<typeof patchedSearch>;

/** What an update comes to: the Model it leaves, and the Commands it gives, in order. */
type Outcome = Readonly<{ model: AppModel; commands: ReadonlyArray<AppCommand> }>;

type Step = (model: AppModel) => Outcome;

const done = (model: AppModel): Outcome => ({ model, commands: [] });

const giving = (model: AppModel, ...commands: ReadonlyArray<AppCommand>): Outcome => ({
  model,
  commands,
});

/** Each step in turn, each from the Model the one before left. */
const combine = (model: AppModel, steps: ReadonlyArray<Step>): Outcome =>
  steps.reduce<Outcome>((outcome, step) => {
    const next = step(outcome.model);
    return { model: next.model, commands: [...outcome.commands, ...next.commands] };
  }, done(model));

const evolve = (model: AppModel, fields: Partial<AppModel>): AppModel => ({ ...model, ...fields });

/** The URL follows the screen: a new history entry, for a page that is shown. */
const pushed = (route: AppRoute) => Router.push(AppRoute, route).pipe(Command.asNoop);

/** The URL follows the screen in the history entry it has, which is rewritten. */
const replaced = (route: AppRoute) => Router.replace(AppRoute, route).pipe(Command.asNoop);

/** Back through the browser's history, to the page it has behind. */
const wentBack = () => Router.Back.make({}).pipe(Command.asNoop);

const SearchRoute = AppRoute.subset(["Search"]);
type SearchRoute = typeof SearchRoute.Type;

/**
 * What Search's field holds, written in the URL in place of what it held:
 * the current history entry is rewritten, so Back never walks a term back
 * letter by letter (navigation rule 8).
 */
const patchedSearch = (held: SearchRoute, text: string) =>
  Router.patchSearch(AppRoute, held, { q: text === "" ? undefined : text }).pipe(Command.asNoop);

/** Search with `text` in its field, and nothing in it when that is empty. */
const searchRouteOf = (text: string): AppRoute =>
  text === "" ? AppRoute.Search() : AppRoute.Search({ search: { q: text } });

/** Gives the focus to Search's field, without scrolling: a page the listener comes back to stays where they left it. */
const focusSearchField = () =>
  FocusElement.make({ selector: `#${SEARCH_FIELD_ID}`, orElse: null, preventScroll: true });

/**
 * A page is asked for, again or for the first time: that it could not be
 * asked before, or not be refreshed, is said of it no longer. Abandoned
 * before it is answered, it is as a page never asked for: it was tried again.
 */
const forgetFailure = (model: AppModel, route: AppRoute): AppModel => {
  const address = addressOf(route);
  const asked = model.stale?.address === address ? evolve(model, { stale: null }) : model;
  if (loadErrorOf(asked, route) === undefined) return asked;
  const { [address]: _, ...refused } = asked.refused;
  return evolve(asked, { refused });
};

/**
 * Asks for what the page on screen shows. A page the app holds is asked
 * again behind it; one it does not is asked for the first time, with its
 * placeholders on screen. What the catalog is known not to have is not asked
 * again, since it would say the same (navigation rule 7). A station is never
 * asked again once held: a catalog deals its songs afresh each time, so the
 * list the listener left would not be found again (navigation rules 4 and 9).
 */
const loadForScreen =
  (route: AppRoute): Step =>
  (model) => {
    if (pageEntryOf(route) === undefined || refusalOf(model, route) === "Missing") {
      return done(model);
    }
    const asked = forgetFailure(model, route);
    if (!isHeld(asked, route)) return giving(asked, OpenPage.make({ route, forScreen: true }));
    return route._tag === "Station" ? done(asked) : giving(asked, RefreshPage.make({ route }));
  };

/** Gives the focus to the row of a track on a page, without scrolling, or to the page when it has no such row. */
const focusRow = (pageId: string, trackId: string) =>
  FocusElement.make({
    selector: `#${pageId} [data-${TRACK_ROW_ATTRIBUTE}="${CSS.escape(trackId)}"]`,
    orElse: `#${pageId}`,
    preventScroll: true,
  });

/**
 * What takes the focus when another page takes the screen. Back from a track
 * it is the row that opened it, so the list is as the listener left it,
 * down to where the keyboard was. Back from an album it is what opened the
 * album: the row whose menu it was asked from, else its tile on a shelf.
 * Back from an artist or a playlist it is the tile, the only way to either,
 * and so it is back from a genre, on Genres, and from a station, on Radio.
 * Back from Settings it is the way there: the cog of the section gone back to, where a narrow
 * screen draws it, or else the row at the foot of the navigation's column.
 * A page of one thing takes it itself, and so does Settings. Search gives it
 * to its field, ready to be typed into.
 */
const focusOn = (
  model: AppModel,
  { route: entered, at }: Place,
  entrance: Entrance,
): ReadonlyArray<AppCommand> => {
  // NOTE: over several entries at once, what the listener left the page by is
  // the one right ahead of it, and not the page they come from.
  const left = model.at === at + 1 ? model.route : (model.ahead[0] ?? model.route);
  const pageId = pageIdOf(entered);
  const tile = (kind: keyof typeof TILE_ATTRIBUTES, id: string) => [
    FocusElement.make({
      selector: `#${pageId} [data-${TILE_ATTRIBUTES[kind]}="${CSS.escape(id)}"]`,
      orElse: `#${pageId}`,
      preventScroll: true,
    }),
  ];
  if (entrance === "Returning") {
    if (left._tag === "Track" && entered._tag !== "Track") {
      return [focusRow(pageId, left.params.trackId)];
    }
    if (left._tag === "Album" && leadsToAlbums(entered)) {
      const row = model.albumRows[left.params.albumId];
      return row === undefined
        ? tile("Album", left.params.albumId)
        : [focusRow(pageId, row.trackId)];
    }
    if (left._tag === "Artist" && leadsToArtistsAndPlaylists(entered)) {
      return tile("Artist", left.params.artistId);
    }
    if (left._tag === "Playlist" && leadsToArtistsAndPlaylists(entered)) {
      return tile("Playlist", left.params.playlistId);
    }
    if (left._tag === "Genre" && entered._tag === "Genres") {
      return tile("Genre", left.params.genreId);
    }
    if (left._tag === "Station" && entered._tag === "Radio") {
      return tile("Station", left.params.stationId);
    }
    if (left._tag === "Settings") {
      // NOTE: the cog is only drawn on a narrow screen, and a thing not
      // drawn cannot hold the focus: the row takes it then (`focusWhenShown`).
      return [
        FocusElement.make({
          selector: `#${pageId} [${SETTINGS_CONTROL_ATTRIBUTE}]`,
          orElse: `#${SETTINGS_ROW_ID}`,
          preventScroll: true,
        }),
      ];
    }
  }
  if (entered._tag === "Search") return [focusSearchField()];
  return isSection(entered) || entered._tag === "NotFound"
    ? []
    : [FocusElement.make({ selector: `#${pageId}`, orElse: null, preventScroll: false })];
};

/**
 * A page takes the screen. The focus follows, unless the screen only moved
 * within the page. A section the listener chose shows the navigation whole:
 * they have just used it. Beside a page gone back or forward to it stands as
 * it stood. A row's menu goes with its list.
 */
const showPage =
  (place: Place, entrance: Entrance): Step =>
  (model) => {
    const { route, at } = place;
    const shown = evolve(model, {
      route,
      at,
      entrance,
      ...(route._tag === "Search" ? { maybeSearchText: route.search?.q ?? null } : {}),
    });
    if (isSamePage(model.route, route)) return done(shown);
    return giving(
      evolve(shown, {
        openRowMenu: null,
        navigation: entrance === "Arriving" && isSection(route) ? "Open" : shown.navigation,
      }),
      ...focusOn(model, place, entrance),
      ...(entrance === "Arriving" ? [] : [MeasureReturnedPage.make({ pageId: pageIdOf(route) })]),
    );
  };

/**
 * A page chosen by a link takes the screen, and only now does the URL move:
 * one new history entry, for a page that is shown, in place of those that
 * were ahead. Behind it is the entry the URL was at. Where the URL is at
 * that page already, on its way by Back or Forward, its entry is there.
 */
const commit =
  (route: AppRoute, behind: Place): Step =>
  (model) =>
    isSameRoute(route, behind.route)
      ? showPage(behind, "Arriving")(model)
      : combine(evolve(model, { trail: [...model.trail, behind.route], ahead: [] }), [
          showPage({ route, at: behind.at + 1 }, "Arriving"),
          (shown) => giving(shown, pushed(route)),
        ]);

/**
 * The listener did something else, so whatever was awaited is abandoned
 * without a trace: a tile that was turning is at rest again, and the reply,
 * if it still comes, is for nothing awaited.
 */
const abandon = (model: AppModel): AppModel =>
  evolve(model, { awaiting: Awaiting.Nothing(), maybeFailedTile: null });

/**
 * The listener's next choice leaves the page on screen where it is, so the
 * URL has to be that page's again. It is not when a page reached by Back or
 * Forward was still on its way: the page on screen gets the entry after it.
 */
const bringUrlToScreen =
  (abandoned: Awaiting): Step =>
  (model) =>
    abandoned._tag === "Arrival"
      ? giving(
          evolve(model, {
            at: abandoned.at + 1,
            entrance: "Arriving",
            trail: [...model.trail, abandoned.route],
            ahead: [],
          }),
          pushed(model.route),
        )
      : done(model);

/**
 * Whatever was awaited is given up, and the page on screen is asked again
 * where it stands. A page that could not be asked is on its way again, as it
 * was before it failed (`forgetFailure`): what it says now is its
 * placeholders.
 */
const reload: Step = (model) =>
  combine(abandon(model), [
    bringUrlToScreen(model.awaiting),
    (stood) => loadForScreen(stood.route)(stood),
  ]);

/**
 * A link chose a route. The latest choice wins: whatever was awaited is
 * abandoned first. A page the app holds takes the screen at once and
 * refreshes behind it, and so does any page when the screen only holds
 * placeholders. Otherwise the intention is noted and the page asked for:
 * the page on screen stays, the URL stays, and the answer decides the rest.
 * Choosing the page on screen again asks for its top, as a tab bar does. A
 * track the catalog is known not to have is no longer something to open, so
 * choosing it changes nothing, unless the player holds it.
 */
const follow =
  (route: AppRoute): Step =>
  (model) => {
    if (
      route._tag === "Track" &&
      refusalOf(model, route) === "Missing" &&
      route.params.trackId !== model.playingTrackId
    ) {
      return done(model);
    }
    if (isSameRoute(route, model.route)) {
      return combine(model, [
        reload,
        (reloaded) => giving(reloaded, ScrollPageToTop.make({ pageId: pageIdOf(route) })),
      ]);
    }
    const freed = abandon(model);
    if (needsNoWait(freed, route)) {
      return combine(freed, [commit(route, urlPlaceOf(model)), loadForScreen(route)]);
    }
    return combine(freed, [
      bringUrlToScreen(model.awaiting),
      (stood) =>
        giving(
          evolve(forgetFailure(stood, route), {
            awaiting: Awaiting.Intention({ route, viaKeyboard: model.inputMethod === "Keyboard" }),
          }),
          OpenPage.make({ route, forScreen: false }),
        ),
    ]);
  };

/**
 * Search asks for what its field holds once the typing pauses
 * (`WaitForTypingPause`). A blank field asks for nothing, and cuts short a
 * pause under way. A term that could not be asked before is asked again.
 */
const followTyping =
  (route: AppRoute): Step =>
  (model) =>
    giving(forgetFailure(model, route), WaitForTypingPause.make({ route }));

/**
 * The listener typed in Search: the field holds `text` now. Whatever was
 * awaited is abandoned, and the URL follows the field, in the entry Search
 * has. That is not its own while a page reached by Back or Forward was still
 * on its way: the URL is at that page, so Search is given an entry after it
 * (`bringUrlToScreen`).
 */
const followText =
  (text: string): Step =>
  (model) => {
    const held = model.route;
    if (held._tag !== "Search") return done(model);
    const route = searchRouteOf(text);
    return combine(abandon(model), [
      showPage({ route, at: model.at }, "Arriving"),
      model.awaiting._tag === "Arrival"
        ? bringUrlToScreen(model.awaiting)
        : (shown) => giving(shown, patchedSearch(held, text)),
      followTyping(route),
    ]);
  };

/**
 * The browser is already at a route: Back, Forward, or the address the app
 * was opened at. Only the screen can be held. A page the app holds takes it
 * at once and refreshes behind it; any other holds the page on screen until
 * its answer comes, but when the screen only holds placeholders. Within
 * Search, a move through the history is followed as typing is.
 */
const enterByUrl =
  (place: Place, entrance: Entrance): Step =>
  (model) => {
    const { route } = place;
    if (route._tag === "Search" && model.route._tag === "Search") {
      return combine(model, [showPage(place, entrance), followTyping(route)]);
    }
    if (isSamePage(route, model.route) || needsNoWait(model, route)) {
      return combine(model, [showPage(place, entrance), loadForScreen(route)]);
    }
    return giving(
      evolve(forgetFailure(model, route), {
        awaiting: Awaiting.Arrival({
          ...place,
          entrance,
          viaKeyboard: model.inputMethod === "Keyboard",
        }),
      }),
      OpenPage.make({ route, forScreen: false }),
    );
  };

/**
 * What is behind the entry a move landed on, what is ahead of it, and how
 * its page comes. The entries the app knows of stand in a row, round the one
 * the browser was at, and the position says which of them it is at now, or
 * that it is one past either end, which the app learns of now. One further
 * off leaves a gap, one that is not the page the app took it to be makes the
 * rest no better known, and one with no position is nowhere: what was known
 * is then forgotten rather than trusted.
 */
// NOTE: the position and not the address, which can be behind and ahead at
// once: a move forward to it was taken for one back.
const retraced = (
  model: AppModel,
  { route, at }: Landing,
): Readonly<{ entrance: Entrance }> & Pick<AppModel, "trail" | "ahead"> => {
  const from = urlPlaceOf(model);
  if (at === null || at === from.at) return { trail: [], ahead: [], entrance: "Arriving" };
  const entrance = at < from.at ? "Returning" : "Advancing";
  const known = [...model.trail, from.route, ...model.ahead];
  const index = model.trail.length + at - from.at;
  const taken = known[index];
  const isPlaced =
    taken === undefined ? index === -1 || index === known.length : isSameRoute(taken, route);
  return isPlaced
    ? { trail: known.slice(0, Math.max(0, index)), ahead: known.slice(index + 1), entrance }
    : { trail: [], ahead: [], entrance };
};

/** A move through the history landed at another address: the listener's Back or Forward, or the app's own move back. */
const arriveAt =
  (landing: Landing): Step =>
  (model) => {
    const { entrance, ...around } = retraced(model, landing);
    const place = { route: landing.route, at: landing.at ?? FIRST_POSITION };
    return enterByUrl(place, entrance)(evolve(abandon(model), around));
  };

/** What the catalog said of a page, noted: held from now on, and missing when it has none such. */
const noteHeld = (model: AppModel, route: AppRoute, missing: boolean): AppModel => {
  const address = addressOf(route);
  const { [address]: _, ...refused } = model.refused;
  return evolve(model, {
    held: { ...model.held, [address]: true },
    refused: missing ? { ...refused, [address]: "Missing" } : refused,
    stale: model.stale?.address === address ? null : model.stale,
  });
};

/**
 * The catalog could not be asked. A page that holds nothing says so where
 * the listener is; one that holds something shows it, and the notice says
 * it could not be refreshed. A notice the listener put away was about an
 * earlier failure: this is news, and is said again.
 */
const noteRefused = (model: AppModel, route: AppRoute, error: CatalogError): AppModel => {
  const address = addressOf(route);
  return evolve(model, {
    ...(model.held[address] === true
      ? { stale: { address, reason: error._tag } }
      : { refused: { ...model.refused, [address]: error._tag } }),
    staleNotice: "Open",
    lastNoticeReason: error._tag,
  });
};

/**
 * Something the catalog gives failed: whether the catalog itself is down is
 * asked (`CatalogCheck`), and asked again every minute until it all works.
 */
const startCheckingCatalog = (model: AppModel): AppModel =>
  model.checkingCatalog ? model : evolve(model, { checkingCatalog: true });

/**
 * What of the catalog is down, as the notice would say it: the first of what
 * the listener would miss. Its sound, which nothing else can make up for; its
 * pictures, which the app draws a mark in place of; and its answers, which a
 * page asked of it says too.
 */
export const catalogDownOf = (
  health: CatalogHealth,
): "SoundDown" | "PicturesDown" | "CatalogUnavailable" | null =>
  health.sound === "Down"
    ? "SoundDown"
    : health.pictures === "Down"
      ? "PicturesDown"
      : health.answers === "Down"
        ? "CatalogUnavailable"
        : null;

/**
 * The answer to the page awaited has come. A page that can take the screen
 * does, and the URL with it. A track does so only with the track itself:
 * one that failed to open, or that the catalog does not have, says so on its
 * row, and the list stays as it is; so does an album asked from a row's
 * menu. A page the catalog does not have gives the focus back to the row,
 * whose menu now lists it as not to be had. A page chosen from a tile that
 * could not be asked stays behind its tile, which says so, and the focus
 * stays on it; one the catalog does not have takes the screen to say so. A
 * section takes the screen with its failure: a navigation item has no room
 * to state one, and neither has the island's menu.
 */
const answerAwaited =
  (route: AppRoute, failed: boolean): Step =>
  (model) => {
    const awaited = model.awaiting;
    const settled = evolve(model, { awaiting: Awaiting.Nothing() });
    if (awaited._tag === "Arrival") return showPage(awaited, awaited.entrance)(settled);
    if (isSaidOnPage(awaited)) return commit(route, urlPlaceOf(model))(settled);
    const rowTrack = maybeAskingRowTrack(model, route);
    if (rowTrack !== undefined) {
      if (!failed && refusalOf(model, route) !== "Missing") {
        return commit(route, urlPlaceOf(model))(settled);
      }
      return failed ? done(settled) : giving(settled, focusRow(pageIdOf(model.route), rowTrack));
    }
    if (failed && isChosenFromTile(model, route)) {
      return done(evolve(settled, { maybeFailedTile: addressOf(route) }));
    }
    return commit(route, urlPlaceOf(model))(settled);
  };

/**
 * What was chosen from a row's menu. Opening the song is the row's way to
 * its track's page, and opening the album its way to the album's: each is
 * followed as a link to the page would be, so the page on screen is held and
 * the row says that it is opening. The row is noted as the one the album was
 * asked from: of all the rows the album is on, it is the one that speaks for
 * it. An album the catalog is known not to have is no longer something to
 * open, so asking for it changes nothing.
 */
const chooseFromRow = (
  model: AppModel,
  from: string,
  track: TrackSummary,
  action: RowPageAction,
): Outcome => {
  switch (action) {
    // NOTE: the page of the track the player holds is the player expanded
    // (navigation rule 1), and what the listener asked for is what the
    // catalog knows of the song: the player opens on that face.
    case "OpenSong": {
      const route = AppRoute.Track({ params: { trackId: track.id } });
      return follow(route)(
        isPlayersPage(model, route) ? evolve(model, { playerOpensOn: "Details" }) : model,
      );
    }
    case "OpenAlbum": {
      const route = AppRoute.Album({ params: { albumId: track.album.id } });
      return refusalOf(model, route) === "Missing"
        ? done(model)
        : follow(route)(
            evolve(model, {
              albumRows: { ...model.albumRows, [track.album.id]: { from, trackId: track.id } },
            }),
          );
    }
  }
};

/**
 * A track was put in the queue from a row's menu, or from its own page: the
 * control it was asked from shows that it was done, for a moment. What the
 * player would not queue was not, and nothing is shown.
 */
const showQueued = (
  model: AppModel,
  from: string,
  track: TrackSummary,
  place: QueuePlace,
): Outcome =>
  canEnqueue(track, model.playingTrackId)
    ? giving(
        evolve(model, { queued: { from, trackId: track.id, place } }),
        WaitToClearQueued.make({}),
      )
    : done(model);

/**
 * A page chosen from the island's menu, where there is no row or tile to say
 * how it went: followed as a link to it would be, and it takes the screen
 * with whatever there is to say of it, the catalog's failure to answer among
 * that.
 */
const followOnPage =
  (route: AppRoute): Step =>
  (model) =>
    combine(model, [
      follow(route),
      (followed) =>
        done(
          followed.awaiting._tag === "Intention" && isSameRoute(followed.awaiting.route, route)
            ? evolve(followed, { awaiting: { ...followed.awaiting, onPage: true } })
            : followed,
        ),
    ]);

/** The page of the album the track the player holds is on, chosen from the player's menu: no row asked for it. */
const openAlbumOfPlayer = (model: AppModel, albumId: AlbumId): Outcome => {
  const route = AppRoute.Album({ params: { albumId } });
  return followOnPage(route)(forgetAlbumRow(model, route));
};

/**
 * What was chosen from the island's menu, on a desktop's screen, where the
 * player does not expand: the page of the album the track it holds is on,
 * which no row asked for, or that track's own page.
 */
const chooseFromIsland = (
  model: AppModel,
  action: PlayerAction,
  { trackId, albumId }: Readonly<{ trackId: TrackId; albumId: AlbumId }>,
): Outcome =>
  action === "SongDetails"
    ? followOnPage(AppRoute.Track({ params: { trackId } }))(model)
    : openAlbumOfPlayer(model, albumId);

/**
 * Another track has become the one the player holds. An expanded player
 * takes the screen and the URL with it: its page was the page of the track
 * it held, and is now the page of this one, whether Next was pressed or the
 * track followed by itself. The history entry is rewritten, not added to, so
 * Back still closes the player (playback rule 4).
 *
 * Two things already under way are left alone. A page the listener chose and
 * is waiting for keeps being waited for, but when it turns out to be this
 * very one, which has arrived by another way. And where the browser has
 * already moved the URL to a page still on its way, that URL is not this
 * page's to rewrite, unless it is this page's own.
 */
// NOTE: what the catalog knows of the new track is asked for whatever is
// awaited: a request for the page on screen takes nothing from the one
// awaited.
const changePlayerTrack =
  (trackId: TrackId): Step =>
  (model) => {
    const holding = evolve(model, { playingTrackId: trackId });
    if (!isPlayerExpanded(model)) return done(holding);
    const route = AppRoute.Track({ params: { trackId } });
    const shown = evolve(holding, { route });
    const followed = isAwaited(model, route)
      ? evolve(abandon(shown), { at: urlPlaceOf(model).at })
      : shown;
    return combine(followed, [
      (moved) => (model.awaiting._tag === "Arrival" ? done(moved) : giving(moved, replaced(route))),
      loadForScreen(route),
    ]);
  };

/**
 * The player is closed while the browser is already at a page still on its
 * way: Back was pressed first, and the player kept the screen until that
 * page's answer came. The URL is where closing leads already, so that page
 * takes the screen at once, in placeholders until its answer comes, and
 * nothing is asked of the history: a move back from here would be a second
 * one, past the page the listener went back to.
 */
const showArriving =
  (arrival: Place & Readonly<{ entrance: Entrance }>): Step =>
  (model) =>
    combine(abandon(model), [showPage(arrival, arrival.entrance), loadForScreen(arrival.route)]);

/**
 * The way out of the expanded player, whoever asks for it: back through the
 * browser's history to the page it was opened over when the app knows of
 * one, and to Home when the player's page was reached directly.
 */
const closePlayer: Step = (model) => {
  if (model.awaiting._tag === "Arrival") return showArriving(model.awaiting)(model);
  const back = backFromPlayer(model);
  return back === undefined ? follow(AppRoute.Home())(model) : giving(model, back);
};

/**
 * A move through the history landed on another entry of the address the
 * browser was at. Two such entries come to stand side by side when the
 * player, opened over a track's page, goes on to that track and rewrites its
 * own entry for it (`changePlayerTrack`). The page behind the player is then
 * the player itself, so a move back to it, the listener's Back or the app's
 * own by any other way of closing it, has nothing else to show, and an
 * expanded player goes on closing, onto what is behind that one (playback
 * rule 4). As with any move through the history, what was awaited is given
 * up. But while the browser is at a page still on its way, that page's
 * address is the one it is still at: the page is still to come, and the
 * player has nothing to close for.
 */
const moveInPlace =
  (landing: Landing): Step =>
  (model) => {
    const { awaiting } = model;
    const { entrance, ...around } = retraced(model, landing);
    const at = landing.at ?? FIRST_POSITION;
    if (awaiting._tag === "Arrival") {
      return done(evolve(model, { ...around, awaiting: { ...awaiting, at, entrance } }));
    }
    const moved = evolve(abandon(model), { ...around, at, entrance });
    return entrance === "Returning" && isPlayerExpanded(moved) ? closePlayer(moved) : done(moved);
  };

/**
 * An entry of the address the browser is at was added after its own, as a
 * fragment set by hand adds one: all that was ahead is gone, and the entry
 * it was at is behind, as after a link. What is on screen, and what is
 * awaited, are as they were.
 */
// NOTE: taken for a move forward, it was an entry the app did not know to be
// ahead, which made it forget what is behind too: the player, closed after
// that, went to Home with its page still there in the history.
const addInPlace =
  (at: number): Step =>
  (model) => {
    const { awaiting } = model;
    const around = { trail: [...model.trail, urlPlaceOf(model).route], ahead: [] };
    return done(
      awaiting._tag === "Arrival"
        ? evolve(model, { ...around, awaiting: { ...awaiting, at } })
        : evolve(model, { ...around, at }),
    );
  };

/** A move through the history landed on an entry. Where the app already takes the browser to be, there is nothing to do. */
const land =
  (landing: Landing): Step =>
  (model) => {
    const from = urlPlaceOf(model);
    if (!isSameRoute(landing.route, from.route)) return arriveAt(landing)(model);
    if (landing.added === true && landing.at !== null) return addInPlace(landing.at)(model);
    return landing.at === from.at ? done(model) : moveInPlace(landing)(model);
  };

/**
 * The player's sheet has gone, or goes at once: what was behind it has to be
 * the page on screen at once. With a page behind in the history, that page
 * is the one the sheet uncovers. With none, the player's page having been
 * reached directly, there was nothing under the sheet: Home takes the screen
 * without a wait, in placeholders until its answer comes, since an empty
 * screen is nothing to hold, and the focus with it: what held it left with
 * the sheet. Where the browser is already at a page on its way, that page is
 * what was behind the sheet (`showArriving`).
 */
const leavePlayer: Step = (model) => {
  if (model.awaiting._tag === "Arrival") return showArriving(model.awaiting)(model);
  const back = backFromPlayer(model);
  if (back !== undefined) return giving(model, back);
  const home = AppRoute.Home();
  return combine(abandon(model), [
    commit(home, urlPlaceOf(model)),
    loadForScreen(home),
    (shown) =>
      giving(
        shown,
        FocusElement.make({ selector: `#${pageIdOf(home)}`, orElse: null, preventScroll: false }),
      ),
  ]);
};

/**
 * What the expanded player's sheet says counts only while the player is
 * expanded: a word that comes after it closed, from a sheet on its way out
 * of the document, would otherwise close whatever page came next.
 */
const whileExpanded =
  (step: Step): Step =>
  (model) =>
    isPlayerExpanded(model) ? step(model) : done(model);

/**
 * The player that takes the screen finds its sheet as a sheet is before the
 * document has said anything of it: what was said of the last one is not
 * true of this one.
 */
// NOTE: this is done as the player opens and not as it closes: what the
// sheet said last has to outlive the close (`transitionOf`).
const withSheetAnew =
  (before: AppModel): Step =>
  (model) =>
    done(
      isPlayerExpanded(model) && !isPlayerExpanded(before)
        ? evolve(model, { playerSheet: SHEET_ENTERING })
        : model,
    );

/**
 * The page the player opens over is asked for ahead of the listener, where
 * the app knows of it and holds nothing of it: the app loaded again knows it
 * from the history alone (`initialTrail`). Held by the time the player is
 * closed, it is there under the sheet as it is swiped away, and takes the
 * screen with no wait (navigation rule 4). As with a section asked ahead,
 * nothing on screen says it is happening, a failure is said nowhere and
 * leaves the page to be asked for when it is come to, and nothing is asked
 * for a listener who is saving data (`AskAhead`).
 */
const askBehindPlayer =
  (before: AppModel): Step =>
  (model) => {
    if (!isPlayerExpanded(model) || isPlayerExpanded(before)) return done(model);
    const behind = behindPlayer(model);
    return behind === undefined ||
      isHeld(model, behind) ||
      refusalOf(model, behind) !== undefined ||
      isAwaited(model, behind)
      ? done(model)
      : giving(model, AskAhead.make({ route: behind }));
  };

/**
 * The face the next player opens on is its song's again, once this one has
 * closed: what a row asked for was asked of this one.
 */
const withFaceForgotten: Step = (model) =>
  done(
    isPlayerExpanded(model) || model.playerOpensOn === "Artwork"
      ? model
      : evolve(model, { playerOpensOn: "Artwork" }),
  );

/**
 * Whether the menu would draw back for a page going down. It draws back to
 * make room for the island, which comes down into the row it leaves: with
 * nothing played there is no island, and the menu stays whole however far
 * the page goes (navigation rule 11). The expanded player has no navigation
 * under it on a narrow screen: what is scrolled in it moves nothing, and the
 * page behind it finds its navigation as it was.
 */
const makesRoomForIsland = (model: AppModel): boolean =>
  model.playingTrackId !== null && !isPlayerExpanded(model);

/** The menu draws back, where it would (`makesRoomForIsland`). */
const drawnBack = (model: AppModel): AppModel =>
  makesRoomForIsland(model) ? evolve(model, { navigation: "Minimized" }) : model;

/** The navigation comes out whole again, at the top of a page. */
const broughtOut = (model: AppModel): AppModel =>
  isPlayerExpanded(model) ? model : evolve(model, { navigation: "Open" });

/**
 * An album chosen by a link, its tile's or any other, was not asked from a
 * row: no row speaks for it, whatever one said of it before, and its tile says
 * what becomes of it.
 */
const forgetAlbumRow = (model: AppModel, route: AppRoute): AppModel => {
  if (route._tag !== "Album" || model.albumRows[route.params.albumId] === undefined) return model;
  const { [route.params.albumId]: _forgotten, ...albumRows } = model.albumRows;
  return evolve(model, { albumRows });
};

/** Whether an answer is for the page awaited. */
const isAwaited = (model: AppModel, route: AppRoute): boolean => {
  const headedFor = maybeHeadedFor(model);
  return headedFor !== undefined && isSameRoute(headedFor, route);
};

/** The sections asked for ahead of the listener, in the order the navigation lists them. */
const SECTIONS_AHEAD: ReadonlyArray<MenuSection> = ["Home", "New", "Genres", "Radio"];

/**
 * Asks for the next section the listener may choose: one at a time, as the one
 * before it is done with, so that asking ahead never takes from the page on
 * screen more than one request's worth of the network. Whether a section is
 * worth asking for is looked at as its turn comes, since by then the listener
 * may have chosen it. One the app holds needs no asking, one on its way is
 * asked for already, and one that could not be asked says so on its page,
 * where the listener tries again.
 */
// NOTE: the queries cannot say which of them failed: the cache stores no
// failure of an entry nothing watches. So the shell chooses, which keeps
// what could not be asked, and `AskAhead` only asks.
const askNextAhead: Step = (model) => {
  const [next, ...toAskAhead] = model.toAskAhead.filter((section) => {
    const route = menuSectionRoute(section);
    return (
      !isHeld(model, route) &&
      refusalOf(model, route) === undefined &&
      !isSameRoute(route, model.route) &&
      !isAwaited(model, route)
    );
  });
  return next === undefined
    ? done(model.toAskAhead.length === 0 ? model : evolve(model, { toAskAhead: [] }))
    : giving(evolve(model, { toAskAhead }), AskAhead.make({ route: menuSectionRoute(next) }));
};

/**
 * The app is launched once the page on screen has more than placeholders to
 * show: what the catalog said of it, or that it could not be asked. That is
 * also when the other sections start being asked for ahead of the listener
 * (`AskAhead`): the first page has the screen, and what the network does
 * next no longer holds it back. A first page that could not be asked is
 * left at that: the catalog that did not answer it is not asked for three
 * more. And it is when the bar a phone draws over the app takes the ground
 * of the app's pages (`PaintSystemBar`).
 */
const launchOnceShown: Step = (model) => {
  if (model.launch === "Launched" || !canShow(model, model.route)) return done(model);
  return combine(
    evolve(model, {
      launch: "Launched",
      toAskAhead: isHeld(model, model.route) ? SECTIONS_AHEAD : [],
    }),
    [(launched) => giving(launched, PaintSystemBar.make({})), askNextAhead],
  );
};

/**
 * The connection is back: what could not be had for want of it is
 * forgotten, so that a row or a tile that said so is at rest again. The page
 * on screen that could not be reached, or brought up to date, is asked again
 * by itself, unless the listener is waiting for another.
 */
const regainConnection = (model: AppModel): Outcome => {
  const screenAddress = addressOf(model.route);
  const refused = Object.fromEntries(
    Object.entries(model.refused).filter(
      ([address, refusal]) => address === screenAddress || refusal !== "Unreachable",
    ),
  );
  const online = evolve(model, {
    connection: "Online",
    refused,
    maybeFailedTile:
      model.maybeFailedTile !== null && model.refused[model.maybeFailedTile] === "Unreachable"
        ? null
        : model.maybeFailedTile,
  });
  const notReached = staleErrorOf(online) ?? loadErrorOf(online, online.route);
  return online.awaiting._tag === "Nothing" && notReached === "Unreachable"
    ? reload(online)
    : done(online);
};

/**
 * What Search shows follows its field: the answer for the field's own term
 * once the app holds it, an earlier term's until then, and nothing with a
 * blank field. Reached from another page with a term not answered, it starts
 * from nothing.
 */
const keepFoundTerm =
  (before: AppModel): Step =>
  (model) => {
    if (model.route._tag !== "Search") return done(model);
    const term = searchedTerm(model.route);
    const kept = before.route._tag === "Search" ? model.maybeFoundTerm : null;
    const found =
      term === undefined ? null : model.held[addressOf(model.route)] === true ? term : kept;
    return found === model.maybeFoundTerm
      ? done(model)
      : done(evolve(model, { maybeFoundTerm: found }));
  };

const respond = (model: AppModel, message: AppMessage): Outcome =>
  AppMessage.match(message, {
    // NOTE: the app moved the address itself as a page took the screen, and
    // this is that change coming back, or a move through the history did,
    // and where it landed comes right behind (`Landed`), in this same task.
    // The Router is told of nothing more by it than that it was heard, and
    // without that no navigation of its own would ever end (`delivered` in
    // `effect/src/ui/Router.ts`).
    ChangedRoute: () => done(model),
    Landed: (landing) => land(landing)(model),
    ClickedLink: ({ route }) => follow(route)(forgetAlbumRow(model, route)),
    ClickedTryAgain: () =>
      combine(model, [
        reload,
        (reloaded) =>
          giving(
            reloaded,
            FocusElement.make({
              selector: `#${pageIdOf(reloaded.route)}`,
              orElse: null,
              preventScroll: false,
            }),
          ),
      ]),
    FailedPart: () => done(evolve(model, { stopped: true })),
    ClickedDismissStaleNotice: () => done(evolve(model, { staleNotice: "Dismissed" })),
    FailedPicture: () => done(startCheckingCatalog(model)),
    PlayerCouldNotSound: () => done(startCheckingCatalog(model)),
    // NOTE: what is down is news when it was not what the notice last said,
    // even to a listener who put the notice away.
    CheckedCatalog: ({ down }) =>
      done(
        down === null
          ? evolve(model, { checkingCatalog: false })
          : evolve(model, {
              lastNoticeReason: down,
              staleNotice: model.lastNoticeReason === down ? model.staleNotice : "Open",
            }),
      ),
    ClickedSkipToContent: () =>
      giving(
        model,
        FocusElement.make({
          selector: `#${pageIdOf(model.route)}`,
          orElse: null,
          preventScroll: false,
        }),
      ),
    // NOTE: on Search the circle shows a section the listener is not on, the
    // one they came from, and a press of it is taken as its item in the menu
    // would be: the menu comes out and that section is headed for, in the
    // one press. Anywhere else a press only brings the menu out, with the focus.
    ClickedShowNavigation: () => {
      const shown = evolve(model, { navigation: "Open" });
      return model.route._tag === "Search"
        ? follow(menuSectionRoute(circleSectionOf(model.route, model.trail)))(shown)
        : giving(
            shown,
            FocusElement.make({
              selector: `#${NAVIGATION_ID} a[aria-current]`,
              orElse: `#${NAVIGATION_ID} a`,
              preventScroll: true,
            }),
          );
    },
    // NOTE: what is chosen is the Model's at once, so the page is drawn in
    // it in this very frame, and the head says it on the document; it is then
    // kept on the device by a Command.
    ChoseLanguage: ({ language }) =>
      language === model.language
        ? done(model)
        : giving(evolve(model, { language }), KeepLanguage.make({ language })),
    ChoseTheme: ({ theme }) =>
      theme === model.theme
        ? done(model)
        : giving(evolve(model, { theme }), KeepTheme.make({ theme }), PaintTheme.make({ theme })),
    RequestedOpenRowMenu: ({ menuId }) => done(evolve(model, { openRowMenu: menuId })),
    RequestedCloseRowMenu: () => done(evolve(model, { openRowMenu: null })),
    ChoseRowAction: ({ from, track, action }) => chooseFromRow(model, from, track, action),
    QueuedRowTrack: ({ from, track, place }) => showQueued(model, from, track, place),
    CompletedWaitToClearQueued: () => done(evolve(model, { queued: null })),
    ChangedPlayerTrack: ({ trackId }) => changePlayerTrack(trackId)(model),
    ChoseIslandAction: ({ action, ...held }) => chooseFromIsland(model, action, held),
    ToggledQueueColumn: () => done(evolve(model, { columnOpen: !model.columnOpen })),
    // NOTE: what held the focus goes with the column, so the control that
    // opens it takes it: the listener is left where they would open it again.
    ClickedCloseQueueColumn: () =>
      giving(
        evolve(model, { columnOpen: false }),
        FocusElement.make({
          selector: `#${QUEUE_CONTROL_ID}`,
          orElse: null,
          preventScroll: true,
        }),
      ),
    RequestedPlayerAlbum: ({ albumId }) => openAlbumOfPlayer(model, albumId),
    ReachedPlayerSheet: ({ reach }) =>
      whileExpanded((expanded) =>
        done(evolve(expanded, { playerSheet: { ...expanded.playerSheet, reach } })),
      )(model),
    // NOTE: the sheet says it left once it is off the screen, whatever it
    // last said of how far it had got.
    LeftPlayerSheet: () =>
      whileExpanded((expanded) =>
        leavePlayer(evolve(expanded, { playerSheet: { ...expanded.playerSheet, reach: "Gone" } })),
      )(model),
    // NOTE: that it was Escape has to outlive the history's answer, so that
    // the keyboard dismisses the sheet with nothing set moving for it.
    RequestedClosePlayer: ({ reason }) =>
      whileExpanded((expanded) =>
        reason === "Escape"
          ? leavePlayer(
              evolve(expanded, {
                playerSheet: { ...expanded.playerSheet, dismissedByKeyboard: true },
              }),
            )
          : closePlayer(expanded),
      )(model),
    // NOTE: an answer for a page abandoned leaves no trace (navigation rule
    // 3). What it found is only noted as held, which nothing on screen says;
    // that there is none such, or that it could not be asked, would be said
    // by a row the listener had left alone.
    SucceededOpenPage: ({ route, missing }) => {
      if (isAwaited(model, route)) {
        return answerAwaited(route, false)(noteHeld(model, route, missing));
      }
      return missing && !isSameRoute(route, model.route)
        ? done(model)
        : done(noteHeld(model, route, missing));
    },
    // NOTE: a failure is the request's own. One for a page that was on screen
    // when it was asked for, and is now awaited, was not asked for by the
    // tap: the tap's ten seconds are not up.
    FailedOpenPage: ({ route, forScreen, error }) => {
      const isAnswer = forScreen ? isSameRoute(route, model.route) : isAwaited(model, route);
      if (!isAnswer) return done(model);
      const refused = noteRefused(model, route, error);
      return forScreen ? done(refused) : answerAwaited(route, true)(refused);
    },
    SucceededRefreshPage: ({ route, missing }) => done(noteHeld(model, route, missing)),
    FailedRefreshPage: ({ route, error }) =>
      isSameRoute(route, model.route) ? done(noteRefused(model, route, error)) : done(model),
    // NOTE: a section asked ahead that failed is said nowhere, and is asked
    // for when it is chosen, as it always was. One the listener chose while
    // it was on its way takes the screen with the answer that was ahead of
    // them (navigation rule 4).
    CompletedAskAhead: ({ route, held }) => {
      const noted = held ? noteHeld(model, route, false) : model;
      return combine(noted, [
        held && isAwaited(model, route) ? answerAwaited(route, false) : done,
        askNextAhead,
      ]);
    },
    ChangedScreen: ({ screen }) => done(evolve(model, { screen })),
    ChangedInputMethod: ({ method }) => done(evolve(model, { inputMethod: method })),
    RegainedConnection: () =>
      model.connection === "Online" ? done(model) : regainConnection(model),
    // NOTE: the first word of the connection is what it is as the app
    // starts, which is no news when it is there (`onConnectivity`).
    LostConnection: () =>
      model.connection === "Offline"
        ? done(model)
        : done(
            evolve(model, {
              connection: "Offline",
              staleNotice: "Open",
              lastNoticeReason: "Offline",
            }),
          ),
    ScrolledDown: () => done(drawnBack(model)),
    ScrolledToTop: () => done(broughtOut(model)),
    // NOTE: a page gone back to is found as it was left, scrolled where the
    // listener left it, and the navigation beside it the same way: drawn back
    // over a page left below its top, whole over one left at it. How it stood
    // on the pages between says nothing of this one.
    MeasuredReturnedPage: ({ top }) =>
      done(top <= TOP_WITHIN_PIXELS ? broughtOut(model) : drawnBack(model)),
    ChangedSearchText: ({ text }) => followText(text)(model),
    // NOTE: the field keeps the focus, which its control would otherwise
    // take away with it as it goes.
    ClearedSearch: () =>
      combine(model, [followText(""), (cleared) => giving(cleared, focusSearchField())]),
    // NOTE: the listener has gone from typing to reading what was found, as
    // a drag of the page says: the field gives up the focus, and with it a
    // phone's keyboard.
    DraggedSearchPage: () => giving(model, LetGoOfSearchField.make({})),
  });

// THE TRANSITION BETWEEN TWO SCREENS

/** What a transition between pages is called (`view/pageTransitions.css`). */
export const SWITCH_SECTION = "switch-section";
export const OPEN_DETAIL = "open-detail";
export const CLOSE_DETAIL = "close-detail";
export const PUSH_PAGE = "push-page";
export const POP_PAGE = "pop-page";

/** What a transition is called when the island grows into the player, and when the player closes (`player/transitions.css`). */
export const PLAYER_OPENS = "player-opens";
export const PLAYER_CLOSES = "player-closes";
/**
 * Said with `PLAYER_CLOSES` when the player was closed from its queue's face
 * or its song's details, where the cover is a thumbnail and travels as one.
 * Which face it shows is the expanded player's own, and the screen being left
 * says it, so the host adds this (`viewTransitions.ts`).
 */
export const PLAYER_FACE_CLOSES = "player-face-closes";
/**
 * Said with `PLAYER_OPENS` when the player opens on its song's details
 * (`playerOpensOn`): the cover lands on a thumbnail there, and stays.
 */
export const PLAYER_FACE_OPENS = "player-face-opens";

/** The name a route's own picture travels under, for a page that has one. */
export const routeArtwork = (route: AppRoute): string | undefined =>
  AppRoute.match(route, {
    Track: ({ params }) => coverTransitionName(params.trackId),
    Album: ({ params }) => pictureFlightName("Album", params.albumId),
    Artist: ({ params }) => pictureFlightName("Artist", params.artistId),
    Playlist: ({ params }) => pictureFlightName("Playlist", params.playlistId),
    Genre: ({ params }) => pictureFlightName("Genre", params.genreId),
    Station: ({ params }) => pictureFlightName("Station", params.stationId),
    Home: () => undefined,
    New: () => undefined,
    Genres: () => undefined,
    Radio: () => undefined,
    Search: () => undefined,
    Settings: () => undefined,
    NotFound: () => undefined,
  });

/** The queue coming in beside the page, on a desktop's screen, and going (`player/transitions.css`). */
export const QUEUE_COLUMN_OPENS = "queue-column-opens";
export const QUEUE_COLUMN_CLOSES = "queue-column-closes";

/**
 * The view transition a change of the Model is drawn with, or none. Going
 * from one section to another is a change of place; opening a page from a
 * list is a step deeper, and going back to the list a step back, with the
 * name of the picture the two share. Whether the outgoing screen has that
 * picture only the document knows, so the host decides between a flight and
 * a page that comes over the list (`viewTransitions.ts`). Read from the two
 * Models and not from the message, since several messages can share one
 * frame.
 *
 * Opening the player and closing it, by whatever way, are told apart by
 * name, since the style sheet has to know which of the two pictures is the
 * island's. An expanded player that goes on to another track changes route
 * and is the same sheet. A sheet the listener swiped off the screen has
 * already gone, and the page behind it is what they see: a transition would
 * bring it back to close it. It is read from the Model as it is now, since
 * the sheet's last word and the page change it caused can reach one frame
 * together.
 *
 * The queue's column comes in from the side it stands on, and goes back off
 * it. The page beside it changes width in the one frame, and the island goes
 * to its new place with the column.
 *
 * Settings is reached from the navigation's column on a desktop's screen, as
 * a section is, so going there and leaving it is a change of place; on a
 * compact one it is opened from Home's head, a step deeper.
 *
 * Nothing is drawn moving for the keys, nor for a window made wider or
 * narrower, nor for a change within one page.
 */
// NOTE: this is for the pages, and for the player and the queue's column
// opening and closing. A track put in the player is the player's to ask for
// (`trackTransitionOf`), and the expanded player turning to another face is
// its own (`turnTo` in `player/ExpandedPlayer.ts`): neither is a change of
// page.
export const transitionOf = (
  before: AppModel,
  after: AppModel,
): ReadonlyArray<string> | undefined => {
  const awaited = before.awaiting;
  if (
    after.inputMethod === "Keyboard" ||
    (awaited._tag !== "Nothing" && awaited.viaKeyboard && isSameRoute(awaited.route, after.route))
  ) {
    return undefined;
  }
  if (before.screen !== after.screen) return undefined;
  if (after.screen === "Desktop" && before.columnOpen !== after.columnOpen) {
    return [after.columnOpen ? QUEUE_COLUMN_OPENS : QUEUE_COLUMN_CLOSES];
  }
  const wasExpanded = isPlayerExpanded(before);
  const isExpanded = isPlayerExpanded(after);
  if (wasExpanded && isExpanded) return undefined;
  if (wasExpanded !== isExpanded) {
    const hasGone = after.playerSheet.reach === "Gone" || after.playerSheet.dismissedByKeyboard;
    if (wasExpanded && hasGone) return undefined;
    const cover = routeArtwork(isExpanded ? after.route : before.route);
    return [
      isExpanded ? PLAYER_OPENS : PLAYER_CLOSES,
      ...(cover === undefined ? [] : [cover]),
      ...(isExpanded && after.playerOpensOn !== "Artwork" ? [PLAYER_FACE_OPENS] : []),
    ];
  }
  if (isSamePage(before.route, after.route)) return undefined;
  // NOTE: a link to the page behind is a step back as well. A move over
  // several entries at once is none: the page it comes from was not opened
  // from the one it leads to.
  const behind = wayBackOn(before.trail);
  const returning =
    after.entrance === "Arriving"
      ? behind !== undefined && isSamePage(behind, after.route)
      : before.at - after.at === 1;
  const isPlace = (route: AppRoute): boolean =>
    isSection(route) || (route._tag === "Settings" && after.screen === "Desktop");
  if (isPlace(after.route) && (isPlace(before.route) || !returning)) return [SWITCH_SECTION];
  const artwork = routeArtwork(returning ? before.route : after.route);
  return [returning ? CLOSE_DETAIL : OPEN_DETAIL, ...(artwork === undefined ? [] : [artwork])];
};

// COMMANDS

/**
 * Asks for the page a route leads to, and holds its answer until the
 * pictures it opens with are ready (navigation rule 1). The latest intention
 * wins: a new one interrupts the one before (`switch`), and an answer that
 * still comes for an abandoned one is for nothing awaited. The first load of
 * the page on screen is a group of its own, so that no intention cuts it.
 *
 * The answer is waited for ten seconds from the tap, and is then a failure
 * (navigation rule 3). A call already on its way for the same page, one
 * asked ahead or one abandoned, is joined, and if its time runs out before
 * the tap's ten seconds are up the page is asked for again once: it is that
 * call's time that ran out, and the listener's has not
 * (`EFFECT_UI_MIGRATION.md`, "Other answers"). Any other failure is the
 * answer. The page on screen has a call on its way too, the one its own
 * watch has just made, and a first page whose server fails is not asked for
 * again under the mark.
 *
 * NOTE: the two waits are measured apart (`asWait`), under a span named after
 * the page's query, so they are written `AlbumDetail: catalog` and
 * `AlbumDetail: pictures` (`timing.ts`).
 */
export class OpenPage extends Command.Service<OpenPage>()("app/OpenPage", {
  args: { route: AppRoute, forScreen: Schema.Boolean },
  success: AppMessage,
  mode: "switch",
  group: ["forScreen"],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const queries = yield* Effect.context<PageQueries>();
      return ({ route, forScreen }) => {
        const entry = pageEntryOf(route);
        if (entry === undefined) {
          return Effect.succeed(AppMessage.SucceededOpenPage({ route, forScreen, missing: false }));
        }
        return Effect.gen(function* () {
          const before = yield* entry.peek;
          const asked = AsyncResult.isWaiting(before)
            ? entry.get.pipe(
                Effect.catchTag("Unreachable", (error) =>
                  error.outOfTime === true ? entry.get : Effect.fail(error),
                ),
              )
            : entry.get;
          const answer = yield* asked.pipe(
            Effect.timeoutOrElse({
              duration: REPLY_TIMEOUT,
              orElse: () => Effect.fail(new Unreachable()),
            }),
            Effect.tapCause(() => Effect.annotateCurrentSpan("reply", "Failed")),
            Effect.tap(() => Effect.annotateCurrentSpan("reply", "Succeeded")),
            asWait("catalog"),
          );
          yield* preparePictures(firstPicturesOf(answer));
          return AppMessage.SucceededOpenPage({ route, forScreen, missing: isMissing(answer) });
        }).pipe(
          Effect.catch((error: CatalogError) =>
            Effect.succeed(AppMessage.FailedOpenPage({ route, forScreen, error })),
          ),
          Effect.withSpan(entry.name),
          Effect.provideContext(queries),
        );
      };
    }),
  );
}

/**
 * Asks again for the page on screen, behind what it shows: as it takes the
 * screen again, on "Try again", and when the connection is back
 * (navigation rule 4). The page's own watch shows what comes; this says how
 * it went, so that a refresh that failed is said over the page. A page that
 * takes the screen in a view transition is drawn first (`screenHeld.ts`).
 */
export class RefreshPage extends Command.Service<RefreshPage>()("app/RefreshPage", {
  args: { route: AppRoute },
  success: AppMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const queries = yield* Effect.context<PageQueries>();
      return ({ route }) => {
        const entry = pageEntryOf(route);
        if (entry === undefined) {
          return Effect.succeed(AppMessage.SucceededRefreshPage({ route, missing: false }));
        }
        return screenDrawn.pipe(
          Effect.andThen(entry.invalidate),
          Effect.andThen(entry.get),
          Effect.map((answer) =>
            AppMessage.SucceededRefreshPage({ route, missing: isMissing(answer) }),
          ),
          Effect.catch((error: CatalogError) =>
            Effect.succeed(AppMessage.FailedRefreshPage({ route, error })),
          ),
          Effect.provideContext(queries),
        );
      };
    }),
  );
}

/**
 * Whether the listener has asked their browser to use as little data as it
 * can. Only some browsers say, and one that does not is taken to have no
 * such wish.
 */
const isSavingData = (): boolean => {
  if (typeof navigator === "undefined" || !("connection" in navigator)) return false;
  const connection: unknown = navigator.connection;
  return (
    typeof connection === "object" &&
    connection !== null &&
    "saveData" in connection &&
    connection.saveData === true
  );
};

/**
 * A page asked for ahead of the listener, so that it is held by the time
 * they come to it, with the pictures it opens with (navigation rule 4): a
 * section, of which the shell gives one at a time (`askNextAhead`), or the
 * page the player was opened over (`askBehindPlayer`). One the listener
 * chooses while it is on its way is joined by their own `OpenPage`.
 *
 * It is not asked for a listener whose browser says they are saving data:
 * nothing they did asked for it. A failure is said nowhere.
 */
export class AskAhead extends Command.Service<AskAhead>()("app/AskAhead", {
  args: { route: AppRoute },
  success: AppMessage,
  mode: "queue",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const queries = yield* Effect.context<PageQueries>();
      return ({ route }) => {
        const entry = pageEntryOf(route);
        if (entry === undefined || isSavingData()) {
          return Effect.succeed(AppMessage.CompletedAskAhead({ route, held: false }));
        }
        return entry.get.pipe(
          Effect.flatMap((answer) => preparePictures(firstPicturesOf(answer))),
          Effect.as(AppMessage.CompletedAskAhead({ route, held: true })),
          Effect.orElseSucceed(() => AppMessage.CompletedAskAhead({ route, held: false })),
          Effect.withSpan(entry.name),
          Effect.provideContext(queries),
        );
      };
    }),
  );
}

/**
 * Search's field changed, by typing or through the history: once the typing
 * has paused (`switch`, so each letter starts the pause again), the term is
 * asked for, behind what the page shows. A term asked before shows what was
 * found for it at once (`CatalogSearch`, never stale by age) and is asked
 * again now, so typing through terms already seen asks no more than typing
 * through new ones; a term never answered is asked by the page's own entry
 * after the same pause, and this joins that call. How it went is said as a
 * refresh's is, so that the shell knows which terms it holds.
 */
export class WaitForTypingPause extends Command.Service<WaitForTypingPause>()(
  "app/WaitForTypingPause",
  { args: { route: AppRoute }, success: AppMessage, mode: "switch" },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const queries = yield* Effect.context<PageQueries>();
      return ({ route }) => {
        const entry = pageEntryOf(route);
        const asked =
          entry === undefined
            ? Effect.void
            : Effect.gen(function* () {
                const before = yield* entry.peek;
                if (AsyncResult.isSuccess(before) && !before.waiting) yield* entry.invalidate;
                yield* entry.get;
              });
        return Effect.andThen(Effect.sleep(TYPING_PAUSE), asked).pipe(
          Effect.as(AppMessage.SucceededRefreshPage({ route, missing: false })),
          Effect.catch((error: CatalogError) =>
            Effect.succeed(AppMessage.FailedRefreshPage({ route, error })),
          ),
          Effect.provideContext(queries),
        );
      };
    }),
  );
}

/** Takes the focus from Search's field, so a phone puts its keyboard away and what was found is seen whole. */
export const LetGoOfSearchField = Command.make("LetGoOfSearchField", {}, () =>
  Effect.sync(() => document.getElementById(SEARCH_FIELD_ID)?.blur()).pipe(
    Effect.as(Component.noop),
  ),
);

/** How long a row's control, or a track's page's, shows that its track was queued. */
export const QUEUED_SHOWS_FOR = Duration.millis(1600);

/** A track queued after another starts the wait again (`switch`), so the moment that ends is always the last one's. */
export const WaitToClearQueued = Command.make("WaitToClearQueued", { mode: "switch" }, () =>
  Effect.as(Effect.sleep(QUEUED_SHOWS_FOR), AppMessage.CompletedWaitToClearQueued()),
);

/**
 * Gives the focus to what `selector` finds, else to what `orElse` finds:
 * the page taking the screen, the tile the listener left a list by, the
 * navigation brought out again. A page that takes the screen in a view
 * transition is drawn first (`screenHeld.ts`).
 */
// NOTE: two pages of one kind have one id, and so do the player's sheet and
// a track's page. With the drawing still held, the id finds the page that is
// about to go, which takes the focus and goes with it.
export const FocusElement = Command.make(
  "FocusElement",
  {
    args: {
      selector: Schema.String,
      orElse: Schema.NullOr(Schema.String),
      preventScroll: Schema.Boolean,
    },
  },
  ({ selector, orElse, preventScroll }) =>
    screenDrawn.pipe(
      Effect.andThen(Effect.promise(() => focusWhenShown(selector, orElse, preventScroll))),
      Effect.as(Component.noop),
    ),
);

/** How many frames the focus waits at most for what it is given to to be shown. */
const FOCUS_WAITS_FRAMES = 12;

/**
 * Gives the focus as soon as what takes it can hold it: the change that
 * shows it may be drawn after the Command starts, and a page kept behind
 * the one on screen (`inert`, `invisible`) takes no focus until it is
 * shown. A focus that does not hold is given again on the next frame.
 */
const focusWhenShown = (
  selector: string,
  orElse: string | null,
  preventScroll: boolean,
): Promise<void> =>
  new Promise((resolve) => {
    const attempt = (framesLeft: number): void => {
      const found =
        document.querySelector(selector) ??
        (orElse === null ? null : document.querySelector(orElse));
      if (found instanceof HTMLElement || found instanceof SVGElement) {
        found.focus({ preventScroll });
        if (document.activeElement === found) {
          resolve();
          return;
        }
      }
      if (framesLeft === 0) resolve();
      else requestAnimationFrame(() => attempt(framesLeft - 1));
    };
    requestAnimationFrame(() => attempt(FOCUS_WAITS_FRAMES));
  });

/** Brings a page back to its top, by its title, which is at its top. */
export const ScrollPageToTop = Command.make(
  "ScrollPageToTop",
  { args: { pageId: Schema.String } },
  ({ pageId }) =>
    Effect.sync(() => {
      document.getElementById(pageTitleIdOf(pageId))?.scrollIntoView({ block: "start" });
    }).pipe(Effect.as(Component.noop)),
);

/** The next frame: what a change drew is in the document by then. */
const nextFrame = Effect.promise(
  () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
);

/** Two frames: the page drawn and painted. */
const afterPaint = Effect.andThen(nextFrame, nextFrame);

/**
 * How far down the page gone back to stands, once it is drawn: it is the
 * document that keeps a page scrolled as the listener left it, and the
 * navigation has to stand as it stood beside it.
 */
// NOTE: after the paint, so that the page is the one on screen and the focus
// given back to what was left on it has brought that into view. A move the
// browser drew itself is held for a frame longer than this takes
// (`FRAMES_HELD` in `view/shownByBrowser.ts`).
export const MeasureReturnedPage = Command.make(
  "MeasureReturnedPage",
  { args: { pageId: Schema.String } },
  ({ pageId }) =>
    Effect.andThen(
      afterPaint,
      Effect.sync(() => {
        const page = document.getElementById(pageId);
        if (page === null) return AppMessage.MeasuredReturnedPage({ top: 0 });
        const furthest = Math.max(0, page.scrollHeight - page.clientHeight);
        return AppMessage.MeasuredReturnedPage({ top: Math.min(page.scrollTop, furthest) });
      }),
    ),
);

/**
 * Gives the bar a phone draws over the installed app the ground of the
 * app's pages, once the mark the app opened on has given way to the first
 * page ("How it looks and installs", 8).
 */
export const PaintSystemBar = Command.make("PaintSystemBar", {}, () =>
  Effect.sync(() => {
    document.querySelectorAll(`meta[name="theme-color"][${CANVAS_ATTRIBUTE}]`).forEach((colour) => {
      colour.setAttribute("content", colour.getAttribute(CANVAS_ATTRIBUTE) ?? "");
    });
  }).pipe(Effect.as(Component.noop)),
);

// THE HISTORY

/**
 * Back through the browser's history to the entry at a position, over the
 * entries between in one move (`goTo` in `services/HistoryMoves.ts`). Where
 * it lands is told as any move is (`Landed`).
 */
export class GoBackTo extends Command.Service<GoBackTo>()("app/GoBackTo", {
  args: { at: Schema.Number },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      HistoryMoves,
      (moves) =>
        ({ at }) =>
          moves.goTo(at),
    ),
  );
}

// WHAT THE LISTENER CHOSE IN SETTINGS

/** Keeps the language the listener chose on their device, so the app opens in it (`services/Preferences.ts`). */
export class KeepLanguage extends Command.Service<KeepLanguage>()("app/KeepLanguage", {
  args: { language: Language },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Preferences,
      (preferences) =>
        ({ language }) =>
          preferences.keepLanguage(language),
    ),
  );
}

/** Keeps the theme the listener chose on their device, so the app opens in it. */
export class KeepTheme extends Command.Service<KeepTheme>()("app/KeepTheme", {
  args: { theme: Theme },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Preferences,
      (preferences) =>
        ({ theme }) =>
          preferences.keepTheme(theme),
    ),
  );
}

/**
 * Says on the document which theme the app is now drawn in, which the
 * palettes' sheet reads, and gives the bar a phone draws that theme's ground
 * (`paintTheme` in `theme/themes.ts`).
 */
export const PaintTheme = Command.make("PaintTheme", { args: { theme: Theme } }, ({ theme }) =>
  Effect.sync(() => paintTheme(theme)).pipe(Effect.as(Component.noop)),
);

// MOUNTS

/** The attribute the shell says in how the navigation stands. */
const NAVIGATION_ATTRIBUTE = "data-navigation";

/**
 * Bound to the shell. The navigation drawing back to its circle, or coming out
 * of it, is one change of an attribute that sets every piece of the dock
 * moving, and the frame that works all of it out is long enough to hide the
 * start of every one of those movements (`view/seenStart.ts`). This hears that
 * change as it is made, before the browser draws it, and holds what it has set
 * off until the frame after.
 */
const HoldDockMotion = Mount.make("HoldDockMotion", {}, (element: HTMLElement) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const changes = new MutationObserver(() => startWhenSeen(transitionsJustMade(element)));
      changes.observe(element, { attributes: true, attributeFilter: [NAVIGATION_ATTRIBUTE] });
      return changes;
    }),
    (changes) => Effect.sync(() => changes.disconnect()),
  ).pipe(Effect.andThen(Effect.never)),
);

/** The presses a phone counts as a gesture that may start sound. */
const UNLOCKING_EVENTS = ["pointerdown", "pointerup", "touchend", "keydown"] as const;

/**
 * Lets the audio element sound from a later Command: on every trusted press,
 * in the press's own task, before anything else hears it (playback rule 5).
 * A Command a press starts runs in a microtask of that press
 * (`scheduler.ts`), but while a view transition is held a message to the
 * player waits for a later task, out of the gesture; so the element is
 * readied here first, whatever comes after (spike 5c).
 */
// NOTE: `unlock` does nothing once the element has held a source, so a press
// costs nothing after the first track (`player/audioEngine.ts`).
const UnlockSound = Mount.make("UnlockSound", {}, (_element: HTMLElement) =>
  Effect.gen(function* () {
    const engine = yield* AudioEngine;
    const unlock = (event: Event): void => {
      if (event.isTrusted) engine.unlock();
    };
    yield* Effect.acquireRelease(
      Effect.sync(() => {
        for (const type of UNLOCKING_EVENTS) {
          window.addEventListener(type, unlock, { capture: true, passive: true });
        }
      }),
      () =>
        Effect.sync(() => {
          for (const type of UNLOCKING_EVENTS) {
            window.removeEventListener(type, unlock, { capture: true });
          }
        }),
    );
    return yield* Effect.never;
  }),
);

// VIEW

const APP_NAME = "Bafle";

/**
 * What a page is called by the shell, in what is said of it and in the
 * document's title. A page of one thing is called by its kind here, and
 * gives the document the thing's own title once it is on screen
 * (`titleOnScreen` in `pages/detail.ts`), which the shell's template wraps.
 */
const pageName = (words: Words, route: AppRoute): string => words.pages[route._tag];

/** What is said of the page on screen: the words, and the page of one thing whose title says it instead. */
type PageStatusOf = Readonly<{ words: string; shown: AppRoute | null }>;

/**
 * The page said to be loading. A track opened from a row is left out, and so
 * is an album asked from one: the row says that it is opening, and how that
 * ended, so the two never speak of the same thing at once. A page chosen
 * from the island's menu has no row to say it.
 */
const maybeAnnouncedDestination = (model: AppModel): AppRoute | undefined => {
  const headedFor = maybeHeadedFor(model);
  return headedFor !== undefined &&
    model.awaiting._tag === "Intention" &&
    !isSaidOnPage(model.awaiting) &&
    maybeAskingRowTrack(model, headedFor) !== undefined
    ? undefined
    : headedFor;
};

/**
 * Said to assistive technology, which sees neither the record turning nor
 * the swap: that the chosen page is on its way, that a tile's page could not
 * open, and which page is on screen. A page of one thing that is shown is
 * named after the thing: the track's by the player that holds it, and any
 * other by what its query holds (`PageStatus`).
 */
const pageStatus = (model: AppModel, words: Words, { session }: Player): PageStatusOf => {
  const onScreen = model.route;
  const isPlaying = (route: AppRoute): boolean =>
    route._tag === "Track" && route.params.trackId === session?.current.id;
  const nameOf = (route: AppRoute): string =>
    session !== null && isPlaying(route) ? session.current.title : pageName(words, route);
  const says = (said: string): PageStatusOf => ({ words: said, shown: null });

  const announced = maybeAnnouncedDestination(model);
  if (announced !== undefined) return says(words.status.loading(nameOf(announced)));
  if (model.maybeFailedTile !== null) {
    const failed = AppRoute.parse(model.maybeFailedTile);
    const refusal = model.refused[model.maybeFailedTile];
    if (Option.isSome(failed) && refusal !== undefined && refusal !== "Missing") {
      const error = refusal === "Unreachable" ? new Unreachable() : new CatalogUnavailable();
      return says(words.status.couldNotOpen(nameOf(failed.value), reason(words, error)));
    }
  }
  if (!canShow(model, onScreen)) return says(words.status.loading(nameOf(onScreen)));
  const isTitledByQuery =
    !isSection(onScreen) && !isPlaying(onScreen) && loadErrorOf(model, onScreen) === undefined;
  return {
    words: words.status.showing(nameOf(onScreen)),
    shown: isTitledByQuery ? onScreen : null,
  };
};

/**
 * Why the notice over the page speaks, when it does. Without a connection it
 * says so at once, whatever the page holds, unless the page says it itself,
 * having nothing to show but that it could not be asked. With one, it says
 * that a refresh behind what is on screen failed; and failing that, what the
 * catalog said is down when it was checked (`maybeCatalogHealth`), which is
 * the catalog's and not Bafle's.
 */
const maybeNoticeReason = (
  model: AppModel,
  maybeCatalogHealth: Option.Option<CatalogHealth>,
): NoticeReason | undefined => {
  const stale = staleErrorOf(model);
  const saysItItself = loadErrorOf(model, model.route) !== undefined && stale === undefined;
  if (model.connection === "Offline" && !saysItItself) return "Offline";
  if (stale !== undefined) return stale;
  if (!model.checkingCatalog) return undefined;
  return Option.match(maybeCatalogHealth, {
    onNone: () => undefined,
    onSome: (health) => catalogDownOf(health) ?? undefined,
  });
};

const noticeOf = (model: AppModel, maybeCatalogHealth: Option.Option<CatalogHealth>): NoticeOf => {
  const maybeReason = maybeNoticeReason(model, maybeCatalogHealth);
  const reason = maybeReason ?? model.lastNoticeReason;
  // NOTE: what the catalog said is down is no page shown in place of a newer
  // one: the page is as new as it was.
  const isOfThePage = reason !== "SoundDown" && reason !== "PicturesDown";
  return {
    // NOTE: under the expanded player there is no page to speak of.
    isShown: model.staleNotice === "Open" && !isPlayerExpanded(model) && maybeReason !== undefined,
    reason,
    holdsEarlier:
      isOfThePage &&
      (staleErrorOf(model) !== undefined ||
        (pageEntryOf(model.route) !== undefined && isHeld(model, model.route))),
  };
};

/**
 * Where the way past the navigation stands: above the top of the screen, and
 * at its corner once the Tab key has brought the focus to it.
 */
// NOTE: until then it is clipped away too. A phone's screen pulled down past
// its top, to load the page again, brings down what stands above it. Clipped,
// it can be neither seen nor pressed there, and the Tab key and a screen
// reader still come to it, as they would not if it were hidden. Only the keys
// bring it, so it is there at once, as nothing the keys do is seen to move.
const SKIP_PLACE =
  "absolute top-3 left-3 z-50 -translate-y-20 [clip-path:inset(50%)] focus:translate-y-0 focus:[clip-path:none]";

const SHELL_CLASS =
  "group/shell relative flex h-dvh flex-col bg-canvas font-sans text-ink antialiased md:flex-row";

// NOTE: on a desktop's screen the navigation is narrower, as the design draws
// it: the page keeps its room when the queue opens beside it.
//
// Under the expanded player there is no navigation on a narrow screen, and
// it has no name in a view transition. It is drawn again, under the player's
// sheet, as the sheet uncovers it.
const HEADER_CLASSES: Readonly<Record<"OnPage" | "UnderPlayer" | "Uncovered", string>> = {
  OnPage:
    "pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-linear-to-t from-canvas/90 to-transparent px-5 pt-8 pb-3.5 md:pointer-events-auto md:static md:flex md:w-60 md:shrink-0 md:flex-col md:border-r md:border-line md:bg-panel md:bg-none md:px-3 md:py-6 lg:w-44 [view-transition-name:navigation]",
  UnderPlayer:
    "pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-linear-to-t from-canvas/90 to-transparent px-5 pt-8 pb-3.5 md:pointer-events-auto md:static md:flex md:w-60 md:shrink-0 md:flex-col md:border-r md:border-line md:bg-panel md:bg-none md:px-3 md:py-6 lg:w-44 max-md:hidden",
  Uncovered:
    "pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-linear-to-t from-canvas/90 to-transparent px-5 pt-8 pb-3.5 md:pointer-events-auto md:static md:flex md:w-60 md:shrink-0 md:flex-col md:border-r md:border-line md:bg-panel md:bg-none md:px-3 md:py-6 lg:w-44",
};

const headerStands = (model: AppModel): keyof typeof HEADER_CLASSES => {
  if (!isPlayerExpanded(model)) return "OnPage";
  return isSheetAway(model) ? "Uncovered" : "UnderPlayer";
};

/**
 * The place of a page, kept or on screen: every place is always in the
 * document, in the same order.
 */
// NOTE: a page kept is not seen, and its content is not worked out either
// (`content-visibility: hidden`): its style and its layout are left as they
// were, and so is where it was scrolled to, until it takes the screen again.
// Only hidden, a list of 490 songs kept behind the page on screen had its
// style worked out again on every press, and the player opened late over any
// page after it, until the app was loaded again (`components/TrackRow.ts`).
const PLACE_CLASSES: Readonly<Record<"Shown" | "Kept", string>> = {
  Shown: "absolute inset-0",
  Kept: "absolute inset-0 invisible [content-visibility:hidden]",
};

const PagePlace = <M>(h: Html.H<M>, kind: string, presence: Presence) =>
  h.div.key(kind).class(PLACE_CLASSES[presence === "Kept" ? "Kept" : "Shown"]);

/** What the tile a page is on its way for, or failed to be asked for, is: by its address. */
const tileOpening = (model: AppModel): string | null => {
  const headedFor = maybeHeadedFor(model);
  return headedFor !== undefined &&
    isChosenFromTile(model, headedFor) &&
    !isSaidOnPage(model.awaiting)
    ? addressOf(headedFor)
    : null;
};

/** What every list's rows are told of the pages they lead to. */
const rowsOf = (model: AppModel): RowsOf => {
  const headedFor = maybeHeadedFor(model);
  return {
    openMenu: model.openRowMenu,
    opening: headedFor === undefined ? null : addressOf(headedFor),
    refused: model.refused,
    albumRows: model.albumRows,
    queued: model.queued,
  };
};

// NOTE: a page kept behind the one on screen is told nothing of the moment:
// which menu is open, which page is on its way, which song was just queued.
// None of it is the kept page's own, since a press is made on the page on
// screen, and none of it is seen. Told all the same, every page kept was
// drawn again at each press of a menu and each tile chosen on another page.
// It is told again as it takes the screen.

/** What a page's rows are told, by how the page stands. */
const rowsFor = (model: AppModel, presence: Presence): RowsOf =>
  presence === "Kept"
    ? { ...rowsOf(model), openMenu: null, opening: null, queued: null }
    : rowsOf(model);

/** The tile a page is told is on its way, by how the page stands. */
const tileOpeningFor = (model: AppModel, presence: Presence): string | null =>
  presence === "Kept" ? null : tileOpening(model);

/** The tile a page is told failed, by how the page stands. */
const failedTileFor = (model: AppModel, presence: Presence): AppModel["maybeFailedTile"] =>
  presence === "Kept" ? null : model.maybeFailedTile;

/** The page of a kind that the listener comes to first going back, if there is one. */
const nearestBehind = (model: AppModel, kind: AppRoute["_tag"]): AppRoute | undefined =>
  model.trail.findLast((route) => route._tag === kind);

/**
 * Whose page of a kind is in the document: the one on screen, else the
 * nearest one behind it, else the nearest ahead. One of each kind is kept at
 * a time, and any other is drawn anew as it is come to, where it was left
 * (`visitScroll.ts`).
 */
const routeInDocument = (model: AppModel, kind: AppRoute["_tag"]): AppRoute | undefined => {
  if (model.route._tag === kind) return model.route;
  switch (kind) {
    case "Home":
    case "New":
    case "Genres":
    case "Radio":
      return menuSectionRoute(kind);
    // NOTE: Search kept shows what its field held when the listener left it.
    case "Search":
      return model.maybeSearchText === null
        ? AppRoute.Search()
        : AppRoute.Search({ search: { q: model.maybeSearchText } });
    default:
      return nearestBehind(model, kind) ?? model.ahead.find((route) => route._tag === kind);
  }
};

/**
 * How the page on screen is to stand. One chosen by a link is found as it
 * stands where it was kept behind, and else opens at its top: one that was
 * kept only because it was ahead is of a visit that is no more.
 */
const visitOf = (model: AppModel): Parameters<typeof KeepVisitScroll>[0] => {
  const { route, at, entrance } = model;
  const kept = nearestBehind(model, route._tag);
  const isKept = kept !== undefined && isSameRoute(kept, route);
  return {
    pageId: isSection(route) || isPlayerExpanded(model) ? null : pageIdOf(route),
    address: addressOf(route),
    at,
    stands: entrance !== "Arriving" ? "AsLeft" : isKept ? "AsItStands" : "AtTop",
  };
};

/**
 * What the shell gives each child of its own: one that fails stops the app,
 * and the page that says so takes the screen.
 *
 * NOTE: a child that fails goes no further than itself and is left blank
 * (`fallback` in `effect/src/ui/Component.ts`). Left at that, a page that
 * could not be drawn would be an empty screen with nothing to reload it by,
 * and the player, which everything is drawn in, an empty place with the mark
 * the page opened with standing over it for good. A `fallback` would be drawn
 * in the child's own place, with the navigation over it. What the entry
 * gives the mount is for a failure of the shell itself.
 */
const STOPS_THE_APP = { onFailure: () => AppMessage.FailedPart() };

/** What every section says to the shell, heard alike. */
const SECTION_EVENTS = {
  RequestedPage: ({ route }: { readonly route: AppRoute }) => AppMessage.ClickedLink({ route }),
  RequestedTryAgain: () => AppMessage.ClickedTryAgain(),
};

/** What every list's rows say to the shell, heard alike, by the page the list is on. */
const rowEventsFrom = (from: string) => ({
  RequestedOpenRowMenu: ({ menuId }: { readonly menuId: string }) =>
    AppMessage.RequestedOpenRowMenu({ menuId }),
  RequestedCloseRowMenu: () => AppMessage.RequestedCloseRowMenu(),
  ChoseRowAction: ({
    track,
    action,
  }: {
    readonly track: TrackSummary;
    readonly action: RowPageAction;
  }) => AppMessage.ChoseRowAction({ from, track, action }),
  QueuedTrack: ({ track, place }: { readonly track: TrackSummary; readonly place: QueuePlace }) =>
    AppMessage.QueuedRowTrack({ from, track, place }),
});

/**
 * A section's place, with the section in it while it is on screen or, once
 * held, kept. It is told how it stands, which of its tiles' pages is on its
 * way or failed, and why it could not be asked, while it could not.
 */
const SectionPlace = <R>(
  h: Html.H<AppMessage>,
  model: AppModel,
  kind: MenuSection,
  page: (props: SectionProps) => View.Content<AppMessage, R>,
) => {
  const presence = presenceOf(model, kind);
  const route = menuSectionRoute(kind);
  return PagePlace(h, kind, presence).children(
    presence === "OnScreen" || isHeld(model, route)
      ? page({
          presence,
          opening: tileOpeningFor(model, presence),
          failed: failedTileFor(model, presence),
          refusal: loadErrorOf(model, route) ?? null,
        })
      : undefined,
  );
};

/**
 * Search's place, with Search in it while it is on screen or, kept, while it
 * holds what its field asked for: shown as the listener left it, the same
 * text in the field over what was found for it. Search is one page for
 * every term, so it is not drawn anew as the field changes.
 */
const SearchPlace = (h: Html.H<AppMessage>, model: AppModel) => {
  const presence = presenceOf(model, "Search");
  const route = routeInDocument(model, "Search") ?? AppRoute.Search();
  const isInDocument =
    presence === "OnScreen" || (pageEntryOf(route) !== undefined && isHeld(model, route));
  return PagePlace(h, "Search", presence).children(
    isInDocument
      ? SearchPage(h, {
          ...STOPS_THE_APP,
          props: {
            presence,
            text: route._tag === "Search" ? (route.search?.q ?? "") : "",
            opening: tileOpeningFor(model, presence),
            failed: failedTileFor(model, presence),
            refusal:
              termKeptBehindFailure(model, route) === null
                ? (loadErrorOf(model, route) ?? null)
                : null,
            keptTerm: termKeptBehindFailure(model, route),
            rows: rowsFor(model, presence),
          },
          onEmit: {
            ...SECTION_EVENTS,
            ...rowEventsFrom("Search"),
            ChangedText: ({ text }) => AppMessage.ChangedSearchText({ text }),
            RequestedClear: () => AppMessage.ClearedSearch(),
          },
        })
      : undefined,
  );
};

/** The kinds of page of one thing that are kept behind a page reached from them. */
type KeptDetail = "Album" | "Artist" | "Playlist" | "Genre" | "Station";

/**
 * The place of a page of one thing that is a list, with the page in it while
 * it is on screen or, once held, while the listener is on a page reached
 * from it: hidden behind that page, to be found as it was left. One of each
 * kind is kept, the nearest one behind (navigation rule 9). The page is
 * keyed by its address: another album is another page.
 */
const DetailPlace = <R>(
  h: Html.H<AppMessage>,
  model: AppModel,
  kind: KeptDetail,
  page: (route: AppRoute, presence: Presence) => View.Content<AppMessage, R> | undefined,
) => {
  const presence = presenceOf(model, kind);
  const route = routeInDocument(model, kind);
  const isInDocument = route !== undefined && (presence === "OnScreen" || isHeld(model, route));
  return PagePlace(h, kind, presence).children(isInDocument ? page(route, presence) : undefined);
};

/** What every page of one thing that lists rows is told by the shell. */
const detailPropsOf = (model: AppModel, route: AppRoute, presence: Presence) => ({
  language: model.language,
  presence,
  refusal: loadErrorOf(model, route) ?? null,
  rows: rowsFor(model, presence),
});

/** What a page of one thing says to the shell, heard alike, by the page its list is on. */
const detailEventsFrom = (from: string) => ({ ...SECTION_EVENTS, ...rowEventsFrom(from) });

/** What is playing, and what the island's light does, as the player has them. */
type Player = Readonly<{ session: Session | null; light: Light }>;

/**
 * The expanded player, which is the page of the track it holds. It is not
 * keyed by the track: another track becoming the current one is the same
 * sheet with other words.
 */
const Expanded = (h: Html.H<AppMessage>, model: AppModel, session: Session) => {
  const headedFor = maybeHeadedFor(model);
  return ExpandedPlayer(h, {
    ...STOPS_THE_APP,
    props: {
      session,
      refusal: loadErrorOf(model, model.route) ?? null,
      hasPageBehind: behindPlayer(model) !== undefined,
      isAlbumOpening:
        headedFor?._tag === "Album" && headedFor.params.albumId === session.current.album.id,
      opensOn: model.playerOpensOn,
      inputMethod: model.inputMethod,
    },
    onEmit: {
      RequestedAlbum: ({ albumId }) => AppMessage.RequestedPlayerAlbum({ albumId }),
      RequestedPage: ({ route }) => AppMessage.ClickedLink({ route }),
      RequestedTryAgain: () => AppMessage.ClickedTryAgain(),
      ReachedSheet: ({ reach }) => AppMessage.ReachedPlayerSheet({ reach }),
      LeftSheet: () => AppMessage.LeftPlayerSheet(),
      RequestedClose: ({ reason }) => AppMessage.RequestedClosePlayer({ reason }),
    },
  });
};

/** A track's own page, the plain one. */
const PlainTrack = (
  h: Html.H<AppMessage>,
  model: AppModel,
  route: Extract<AppRoute, { _tag: "Track" }>,
) =>
  TrackPage(h, {
    ...STOPS_THE_APP,
    key: addressOf(route),
    props: {
      trackId: route.params.trackId,
      presence: "OnScreen",
      language: model.language,
      refusal: loadErrorOf(model, route) ?? null,
      queued: Option.getOrNull(queuedPlaceOf(rowsOf(model), "Track", route.params.trackId)),
    },
    onEmit: {
      RequestedTryAgain: () => AppMessage.ClickedTryAgain(),
      QueuedTrack: ({ track, place }) => AppMessage.QueuedRowTrack({ from: "Track", track, place }),
    },
  });

/**
 * The pages that are not kept: the expanded player, a track's and the page
 * that is not there. Each is drawn while it is on screen and gone once it
 * leaves.
 */
const PassingPlace = (
  h: Html.H<AppMessage>,
  model: AppModel,
  words: Words,
  { session }: Player,
) => {
  const route = model.route;
  const isPassing =
    route._tag === "Track" || route._tag === "Settings" || route._tag === "NotFound";
  return PagePlace(h, "Passing", isPassing ? "OnScreen" : "Kept").children(
    session !== null && isPlayerExpanded(model) ? Expanded(h, model, session) : undefined,
    route._tag === "Track" && !isPlayerExpanded(model) ? PlainTrack(h, model, route) : undefined,
    // NOTE: Settings asks nothing of the catalog and keeps nothing, so it is
    // drawn as it takes the screen: what it shows is the shell's own.
    route._tag === "Settings"
      ? SettingsPage(h, words, {
          language: model.language,
          theme: model.theme,
          onLanguage: (language) => AppMessage.ChoseLanguage({ language }),
          onTheme: (theme) => AppMessage.ChoseTheme({ theme }),
        })
      : undefined,
    route._tag === "NotFound"
      ? NotFoundPage(h, words, addressOf(route), (link) => AppMessage.ClickedLink({ route: link }))
      : undefined,
  );
};

/**
 * Every page has its place, always in the same order, and each stays in its
 * place once held, hidden behind the page on screen with its scroll and its
 * pictures as the listener left them (navigation rule 9). Going from one to
 * another changes which place is seen and rebuilds nothing.
 */
const Pages = (h: Html.H<AppMessage>, model: AppModel, words: Words, player: Player) => {
  return [
    SectionPlace(h, model, "Home", (props) =>
      HomePage(h, { ...STOPS_THE_APP, props, onEmit: SECTION_EVENTS }),
    ),
    SectionPlace(h, model, "New", (props) =>
      NewPage(h, {
        ...STOPS_THE_APP,
        props: { ...props, rows: rowsFor(model, props.presence) },
        onEmit: { ...SECTION_EVENTS, ...rowEventsFrom("New") },
      }),
    ),
    SearchPlace(h, model),
    DetailPlace(h, model, "Album", (route, presence) =>
      route._tag !== "Album"
        ? undefined
        : AlbumPage(h, {
            ...STOPS_THE_APP,
            key: addressOf(route),
            props: { albumId: route.params.albumId, ...detailPropsOf(model, route, presence) },
            onEmit: detailEventsFrom("Album"),
          }),
    ),
    DetailPlace(h, model, "Artist", (route, presence) =>
      route._tag !== "Artist"
        ? undefined
        : ArtistPage(h, {
            ...STOPS_THE_APP,
            key: addressOf(route),
            props: {
              artistId: route.params.artistId,
              ...detailPropsOf(model, route, presence),
              opening: tileOpeningFor(model, presence),
              failed: failedTileFor(model, presence),
            },
            onEmit: detailEventsFrom("Artist"),
          }),
    ),
    DetailPlace(h, model, "Playlist", (route, presence) =>
      route._tag !== "Playlist"
        ? undefined
        : PlaylistPage(h, {
            ...STOPS_THE_APP,
            key: addressOf(route),
            props: {
              playlistId: route.params.playlistId,
              ...detailPropsOf(model, route, presence),
            },
            onEmit: detailEventsFrom("Playlist"),
          }),
    ),
    SectionPlace(h, model, "Genres", (props) =>
      GenresPage(h, { ...STOPS_THE_APP, props, onEmit: SECTION_EVENTS }),
    ),
    SectionPlace(h, model, "Radio", (props) =>
      RadioPage(h, { ...STOPS_THE_APP, props, onEmit: SECTION_EVENTS }),
    ),
    DetailPlace(h, model, "Genre", (route, presence) =>
      route._tag !== "Genre"
        ? undefined
        : GenrePage(h, {
            ...STOPS_THE_APP,
            key: addressOf(route),
            props: {
              genreId: route.params.genreId,
              ...detailPropsOf(model, route, presence),
              opening: tileOpeningFor(model, presence),
              failed: failedTileFor(model, presence),
            },
            onEmit: detailEventsFrom("Genre"),
          }),
    ),
    DetailPlace(h, model, "Station", (route, presence) =>
      route._tag !== "Station"
        ? undefined
        : StationPage(h, {
            ...STOPS_THE_APP,
            key: addressOf(route),
            props: { stationId: route.params.stationId, ...detailPropsOf(model, route, presence) },
            onEmit: detailEventsFrom("Station"),
          }),
    ),
    PassingPlace(h, model, words, player),
  ];
};

/**
 * Whether a page chosen from the island's menu is on its way: the page of
 * the album the track the player holds is on, or that track's own. A row can
 * ask for either too, and then the row is the one to say so.
 */
const isIslandsPageOpening = (model: AppModel, { current }: Session): boolean => {
  const headedFor = maybeHeadedFor(model);
  if (headedFor?._tag === "Album") {
    const { albumId } = headedFor.params;
    return albumId === current.album.id && model.albumRows[albumId] === undefined;
  }
  return headedFor?._tag === "Track" && isSaidOnPage(model.awaiting);
};

/**
 * The island over the foot of the page, once something has been played.
 * Expanded, the player is the page on screen, and there is no island under
 * itself. The island is drawn again as the player's sheet uncovers the page
 * it stands on, so that a sheet swiped away leaves the screen as it will be,
 * with nothing to come in after it.
 */
const IslandPlace = (h: Html.H<AppMessage>, model: AppModel, { session, light }: Player) =>
  session === null || (isPlayerExpanded(model) && !isSheetAway(model))
    ? undefined
    : Island(h, {
        ...STOPS_THE_APP,
        props: {
          session,
          light,
          screen: model.screen,
          isQueueOpen: model.columnOpen,
          isPageOpening: model.screen === "Desktop" && isIslandsPageOpening(model, session),
          isUnderSheet: isPlayerExpanded(model),
        },
        onEmit: {
          RequestedPage: ({ route }) => AppMessage.ClickedLink({ route }),
          ToggledQueue: () => AppMessage.ToggledQueueColumn(),
          ChosePlayerAction: ({ action }) =>
            AppMessage.ChoseIslandAction({
              action,
              trackId: session.current.id,
              albumId: session.current.album.id,
            }),
        },
      });

/**
 * All that is on screen, drawn inside the player. While there is an island
 * the shell says so in `data-player`, which every page reads to leave room
 * for it: a page the player's sheet uncovers too, as it did before the
 * player was opened over it, and will once it is closed.
 */
const Shell = (
  h: Html.H<AppMessage>,
  model: AppModel,
  words: Words,
  player: Player,
  maybeCatalogHealth: Option.Option<CatalogHealth>,
) =>
  h.div
    .attrs({
      ...(player.session !== null && (!isPlayerExpanded(model) || isSheetAway(model))
        ? { "data-player": "" }
        : {}),
      "data-launching": model.launch === "Launching" ? "" : undefined,
      "data-input": model.inputMethod,
      [NAVIGATION_ATTRIBUTE]: model.navigation === "Minimized" ? "minimized" : "open",
    })
    .class(SHELL_CLASS)
    .onMount(HoldDockMotion())
    .children(
      // NOTE: the first thing the Tab key comes to, before the navigation:
      // pressed, the focus is on the page, and the next Tab is in what it
      // shows. Under the expanded player there is no page to go to.
      isPlayerExpanded(model)
        ? undefined
        : Pill(h, {
            look: "Filled",
            size: "Short",
            onPress: AppMessage.ClickedSkipToContent(),
            place: SKIP_PLACE,
          })
            .attr("id", SKIP_ID)
            .children(words.navigation.skip),
      BesideWords(h, words),
      h.header
        .class(HEADER_CLASSES[headerStands(model)])
        .onMount(UnlockSound())
        .children(
          // NOTE: the app's name heads the navigation's column, with its
          // mark before it. Narrow, there is no column, and the name is
          // only heard.
          h.p
            .class(
              "sr-only md:not-sr-only md:flex md:items-center md:gap-2 md:px-3 md:pb-6 md:text-2xl md:font-bold md:tracking-title",
            )
            .children(MarkIcon(h, "h-7 w-5 shrink-0"), APP_NAME),
          DockNavigation(h, words, {
            onScreen: model.route._tag,
            headedFor: maybeHeadedFor(model)?._tag,
            inCircle: circleSectionOf(model.route, model.trail),
            maybeSearchText: model.maybeSearchText ?? undefined,
            onShowNavigation: AppMessage.ClickedShowNavigation(),
            onLink: (route) => AppMessage.ClickedLink({ route }),
          }),
          // NOTE: the way to Settings stands at the column's foot, apart
          // from the menu: it is no section. Narrow, there is no column, and
          // every section has it at its head (`SectionPage` in `Page.ts`).
          SettingsRow(h, words, {
            isOnScreen: model.route._tag === "Settings",
            onLink: (route) => AppMessage.ClickedLink({ route }),
          }),
        ),
      h.div
        .class("relative min-h-0 min-w-0 flex-1")
        .onMount(KeepVisitScroll(visitOf(model)))
        .children(
          // NOTE: bound here for the whole document: every list that says it
          // is one stop of the Tab key is kept so, wherever it is drawn.
          h.main
            .class("absolute inset-0")
            .onMount(KeepTabStops())
            .children(Pages(h, model, words, player)),
          // NOTE: over the page and no part of it: the page does not move
          // when this comes or is put away.
          //
          // NOTE: the notice's place is always in the document, and is drawn
          // after the navigation and the pages: so it binds, for the whole
          // document, the Mount that marks every picture that fails and tells
          // the shell of it. Bound to a piece drawn before one that could not
          // be, it was left waiting for a piece that never came, and the
          // page that says the app stopped never ended (`launch.test.ts`).
          Notice(h, words, {
            notice: noticeOf(model, maybeCatalogHealth),
            onTryAgain: AppMessage.ClickedTryAgain(),
            onDismiss: AppMessage.ClickedDismissStaleNotice(),
          }).onMount(MarkFailedPictures().pipe(Mount.map(() => AppMessage.FailedPicture()))),
          IslandPlace(h, model, player),
        ),
      // NOTE: past the page, in a column of its own. The page beside it is
      // the page on screen, in reach: nothing of the route changes.
      model.screen === "Desktop" && model.columnOpen && player.session !== null
        ? QueueColumn(h, words, player.session, AppMessage.ClickedCloseQueueColumn())
        : undefined,
      PageStatus(h, { ...STOPS_THE_APP, props: pageStatus(model, words, player) }),
    );

// APP

/**
 * The shell: navigation beside the page on wide screens, floating over its
 * foot on narrow ones. It says how the navigation stands in
 * `data-navigation`, which the menu reads, and how the listener reaches the
 * app in `data-input`, which draws the ring of the focus for the keys. The
 * page drawn is `model.route`; what the app is heading for only says what is
 * loading: which navigation item breathes, which tile turns, and what is
 * said. `data-launching` is read by the mark the page opened with, which
 * stands over the app for as long as it is there (`#splash` in index.html).
 *
 * NOTE: `restore: false`, so that nothing of the shell is written into
 * `history.state` and a reload or Back starts it from `init` (playback rule
 * 9; `effect/ai-docs/src/90_ui/05_state/LLMS.md`, "What Back and forward
 * restore").
 */
export const AppNoDeps = Html.component({
  name: "App",
  props: AppProps,
  model: AppModel,
  message: AppMessage,
  // NOTE: watched only while the catalog is being checked, and asked again
  // every minute meanwhile (`CatalogCheck`). What it says is drawn from the
  // query; the shell hears only whether something is down, to know when to
  // stop and what the notice last said.
  queries: {
    catalogCheck: {
      query: CatalogCheck,
      args: ({ model }) => (model.checkingCatalog ? {} : undefined),
      onChange: (result) =>
        Option.match(AsyncResult.value(result), {
          onNone: () => undefined,
          onSome: (health) => AppMessage.CheckedCatalog({ down: catalogDownOf(health) }),
        }),
    },
  },
  restore: false,
}).make({
  init: ($) => {
    const route = $.props.route;
    const model: AppModel = {
      route,
      awaiting: Awaiting.Nothing(),
      at: $.props.initialPosition ?? FIRST_POSITION,
      entrance: "Arriving",
      trail: $.props.initialTrail ?? [],
      ahead: $.props.initialAhead ?? [],
      held: {},
      refused: {},
      stale: null,
      maybeFailedTile: null,
      maybeSearchText: route._tag === "Search" ? (route.search?.q ?? null) : null,
      maybeFoundTerm: null,
      launch: "Launching",
      toAskAhead: [],
      staleNotice: "Open",
      connection: "Online",
      lastNoticeReason: "Offline",
      checkingCatalog: false,
      screen: "Compact",
      inputMethod: "Pointer",
      navigation: "Open",
      language: $.props.initialLanguage ?? DEFAULT_LANGUAGE,
      theme: $.props.initialTheme ?? DEFAULT_THEME,
      openRowMenu: null,
      albumRows: {},
      queued: null,
      playingTrackId: null,
      playerSheet: SHEET_ENTERING,
      playerOpensOn: "Artwork",
      columnOpen: false,
      stopped: false,
    };
    // NOTE: nothing has been on screen yet, so there is no page to hold: the
    // page is shown at once, as placeholders in its shape, and asks for what
    // it shows. A page that needs nothing is launched here.
    // NOTE: Search opens with its field focused, ready to be typed into.
    const outcome = combine(model, [
      loadForScreen(route),
      (loading) => (route._tag === "Search" ? giving(loading, focusSearchField()) : done(loading)),
      launchOnceShown,
    ]);
    return $.set(outcome.model).run(...outcome.commands);
  },
  update: ($, message) => {
    // NOTE: stopped, the app does nothing more, whatever the browser goes on
    // telling it: there is only the page that says so, and reloading.
    if ($.model.stopped) return $.model;
    const outcome = combine($.model, [
      (model) => respond(model, message),
      withSheetAnew($.model),
      askBehindPlayer($.model),
      withFaceForgotten,
      keepFoundTerm($.model),
      launchOnceShown,
    ]);
    const step = $.set(outcome.model).run(...outcome.commands);
    const types = transitionOf($.model, outcome.model);
    return types === undefined ? step : step.viewTransition(types);
  },
  subscriptions: ({ model }) => [
    Router.subscription(AppRoute, model.route, (route) => AppMessage.ChangedRoute({ route })),
    Subscription.make(
      "landings",
      landings.pipe(Stream.map((landing) => AppMessage.Landed(landing))),
    ),
    HtmlSubscription.onMediaQuery(DESKTOP_QUERY, (matches) =>
      AppMessage.ChangedScreen({ screen: matches ? "Desktop" : "Compact" }),
    ),
    HtmlSubscription.onConnectivity((online) =>
      online ? AppMessage.RegainedConnection() : AppMessage.LostConnection(),
    ),
    // NOTE: only while Search is on screen: a drag of another page is no
    // word about Search's field.
    Subscription.make(
      "searchDrag",
      [model.route._tag === "Search"],
      ([isOnSearch]): Stream.Stream<AppMessage, never, DocumentGestures> =>
        isOnSearch
          ? Stream.map(searchFieldDrags, () => AppMessage.DraggedSearchPage())
          : Stream.empty,
    ),
    Subscription.make(
      "inputMethod",
      inputMethodChanges.pipe(Stream.map((method) => AppMessage.ChangedInputMethod({ method }))),
    ),
    // NOTE: what is listened for depends on how the navigation stands:
    // whole, for the page going down; drawn back, for the page reaching its
    // top. Each change of the navigation, and each change of page, starts
    // the listening anew.
    //
    // NOTE: a page going down is listened for only while the menu would draw
    // back for it (`makesRoomForIsland`). Listened for always, a page
    // scrolled with nothing played said so at every stretch of the way, to
    // an `update` that changed nothing. And the following had begun at the
    // page's top, long before the first track: from then on any scroll far
    // enough below that top drew the menu back, one going up among them. So
    // the following begins as the island comes, from where the page stands.
    Subscription.make(
      "pageScroll",
      [model.navigation, pageIdOf(model.route), makesRoomForIsland(model)],
      ([navigation, pageId, makesRoom]): Stream.Stream<AppMessage, never, DocumentGestures> => {
        if (navigation === "Minimized") {
          return Stream.map(reachedTop(pageId), () => AppMessage.ScrolledToTop());
        }
        return makesRoom
          ? Stream.map(wentDown(pageId), () => AppMessage.ScrolledDown())
          : Stream.empty;
      },
    ),
  ],
  // NOTE: the page of one thing on screen gives the document its own title,
  // the thing's, which the template wraps as it wraps the shell's. The
  // language is said on the document by the head: Effect UI owns `lang`, and
  // puts back what it found at the start whenever no head says it.
  head: ({ model }) =>
    model.stopped
      ? [HtmlHead.lang(model.language), Head.title(wordsOf(model.language).crash.title)]
      : [
          HtmlHead.lang(model.language),
          Head.titleTemplate((title) => `${title} · ${APP_NAME}`),
          Head.title(`${pageName(wordsOf(model.language), model.route)} · ${APP_NAME}`),
        ],
  view: (h, model) => {
    const words = wordsOf(model.language);
    if (model.stopped) return Crash(h, words);
    // NOTE: the language is round everything, the player among it, so that a
    // component at any depth reads it (`words/LanguageProvider.ts`); the
    // shell's own views take their words straight from the Model.
    return LanguageProvider(h, {
      ...STOPS_THE_APP,
      props: { language: model.language },
      view: () =>
        PlayerProvider(h, {
          ...STOPS_THE_APP,
          props: {
            screen: model.screen,
            inputMethod: model.inputMethod,
            pageTrackId:
              model.screen === "Compact" && model.route._tag === "Track"
                ? model.route.params.trackId
                : null,
          },
          onEmit: {
            ChangedTrack: ({ trackId }) => AppMessage.ChangedPlayerTrack({ trackId }),
            CouldNotSound: () => AppMessage.PlayerCouldNotSound(),
          },
          view: (player) =>
            Shell(h, model, words, player, AsyncResult.value(h.queries.catalogCheck)),
        }),
    });
  },
});

/** Every query of the catalog, the shell's Commands over them, and the player's. */
const AppLayers = Layer.mergeAll(
  CatalogQueries,
  OpenPage.layer.pipe(Layer.provide(CatalogQueries)),
  RefreshPage.layer.pipe(Layer.provide(CatalogQueries)),
  AskAhead.layer.pipe(Layer.provide(CatalogQueries)),
  WaitForTypingPause.layer.pipe(Layer.provide(CatalogQueries)),
  KeepLanguage.layer,
  KeepTheme.layer,
  GoBackTo.layer,
  PlayerCommands,
);

/** The shell, with the catalog's queries, the Commands that ask them, and the player's. */
export const App = AppNoDeps.pipe(Component.provide(AppLayers));
