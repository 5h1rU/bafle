import { AlbumId } from "@bafle/domain/Catalog/Album";
import { TrackId } from "@bafle/domain/Catalog/Track";
import { Component } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Story } from "@effect/ui/testing";
import * as Arbitrary from "effect/Arbitrary";
import * as Array from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { describe, expect, test } from "vite-plus/test";
import {
  AppMessage,
  type AppModel,
  AppNoDeps,
  AskAhead,
  FocusElement,
  KeepLanguage,
  KeepTheme,
  LetGoOfBrowserDrawing,
  LetGoOfSearchField,
  MeasureReturnedPage,
  OpenPage,
  PaintSystemBar,
  PaintTheme,
  RefreshPage,
  SayLanguage,
  ScrollPageToTop,
  WaitForTypingPause,
  WaitToClearQueued,
} from "../src/App.ts";
import { Marquee, MarqueeMessage, Travel, WaitToTravel } from "../src/components/Marquee.ts";
import {
  PausePlayback,
  PlayerProviderEvents,
  PlayerProviderMessage,
  PlayerProviderModel,
  PlayerProviderProps,
  PublishNowPlaying,
  RefreshSource,
  ResumePlayback,
  SeekPlayback,
  StartPlayback,
  WaitBeforeShowingActivity,
  playerLogic,
} from "../src/player/PlayerProvider.ts";
import { AppRoute, addressOf, isSamePage, searchedTerm } from "../src/routes.ts";
import { isPlayable } from "../src/view/track.ts";
import {
  album,
  albumOpener,
  artist,
  explicitTrack,
  fullTrack,
  genre,
  playlist,
  silentTrack,
  station,
  track,
} from "./catalogFixtures.ts";
import { refusals } from "./shell.ts";

// WHAT MUST HOLD WHATEVER HAPPENS

// The stories pin each rule on a sequence chosen by hand. Here each component
// that keeps a state of its own is told thousands of sequences nobody chose
// (`Story.check`): what the listener, the document and the engine say at
// random, while what its Commands come to arrives late, early or after it was
// abandoned. After every step its Model must still be one the rules allow.
// What holds between the components, and against the browser's history and the
// document, is walked through the whole app (`walker.play.test.ts`).
//
// Each run is made from a seed, so a failure is one that happens again, and
// `Story.check` reports the shortest sequence it found that still fails.

const SEED = "bafle";

/** One of `values`, any of them as likely as another: one listed twice is twice as likely. */
const oneOf = <A>(values: ReadonlyArray<A>): Arbitrary.Arbitrary<A> =>
  Arbitrary.flatMap(
    Arbitrary.schema(
      Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: values.length - 1 })),
    ),
    (index) => Arbitrary.Constant(Array.getUnsafe(values, index)),
  );

/** What a Command was given, where it is one of these. */
const isOpening = Schema.is(Schema.Struct({ route: AppRoute, forScreen: Schema.Boolean }));
const hasOrder = Schema.is(Schema.Struct({ order: Schema.Number }));
const hasRun = Schema.is(Schema.Struct({ run: Schema.Number }));

const noop = Arbitrary.Constant(Component.noop);

/**
 * What the sequences came to, as they came to it. A rule nobody walked into
 * was not checked, so each check ends by saying what it must have reached.
 */
const reached = new Set<string>();

const expectReached = (...states: ReadonlyArray<string>): void =>
  expect(states.filter((state) => !reached.has(state))).toEqual([]);

// THE SHELL

const missingAlbum = AppRoute.Album({ params: { albumId: AlbumId.make("al-404") } });
const trackRoutes = [track.id, explicitTrack.id, TrackId.make("tr-404")].map((trackId) =>
  AppRoute.Track({ params: { trackId } }),
);
const routes: ReadonlyArray<AppRoute> = [
  AppRoute.Home(),
  AppRoute.New(),
  AppRoute.Genres(),
  AppRoute.Radio(),
  AppRoute.Search(),
  AppRoute.Search({ search: { q: "a" } }),
  AppRoute.Search({ search: { q: "a " } }),
  AppRoute.NotFound({ params: { "*": "nowhere" } }),
  AppRoute.Settings(),
  ...trackRoutes,
  AppRoute.Album({ params: { albumId: album.id } }),
  missingAlbum,
  AppRoute.Artist({ params: { artistId: artist.id } }),
  AppRoute.Playlist({ params: { playlistId: playlist.id } }),
  AppRoute.Genre({ params: { genreId: genre.id } }),
  AppRoute.Station({ params: { stationId: station.id } }),
];

/** What the catalog does not have, whenever it is asked. */
const isMissing = (route: AppRoute): boolean =>
  addressOf(route) === addressOf(missingAlbum) || addressOf(route) === "/track/tr-404";

/** What the listener, the browser and the player may say to the shell as it stands. */
const happenings = (model: AppModel): ReadonlyArray<AppMessage> => {
  const { awaiting } = model;
  const from = awaiting._tag === "Arrival" ? awaiting.at : model.at;
  const landed = (route: AppRoute | undefined, by: number): ReadonlyArray<AppMessage> =>
    route === undefined ? [] : Array.makeBy(6, () => AppMessage.Landed({ route, at: from + by }));
  // NOTE: on Search no link leads to another search: the navigation's leads
  // to what its field holds, and what is typed goes another way.
  const links = routes
    .filter((route) => route._tag !== "Search" || model.route._tag !== "Search")
    .map((route) => AppMessage.ClickedLink({ route }));
  return [
    ...links,
    ...links,
    // Entries the app knows of, each where it is; and any page at all where
    // another is known to be, too far off to be placed, or nowhere.
    ...landed(model.trail.at(-1), -1),
    ...landed(model.trail.at(-1), -1),
    ...landed(model.trail.at(-2), -2),
    ...landed(model.ahead[0], 1),
    ...landed(model.ahead[1], 2),
    ...routes.flatMap((route) =>
      [from - 1, from + 1, from + 9, null].map((at) => AppMessage.Landed({ route, at })),
    ),
    ...[track, explicitTrack, { ...silentTrack, album: { ...album, id: AlbumId.make("al-404") } }]
      .flatMap((of) => [
        AppMessage.ChoseRowAction({ from: "New", track: of, action: "OpenSong" }),
        AppMessage.ChoseRowAction({ from: "New", track: of, action: "OpenAlbum" }),
        AppMessage.ChoseRowAction({ from: "Search", track: of, action: "OpenAlbum" }),
      ])
      .flatMap((chosen) => [chosen, chosen]),
    ...(model.route._tag === "Search"
      ? ["", "a", "ab", "a ", " ", "b"].map((text) => AppMessage.ChangedSearchText({ text }))
      : []),
    AppMessage.ClearedSearch(),
    AppMessage.ClickedTryAgain(),
    AppMessage.ClickedTryAgain(),
    AppMessage.ClickedTryAgain(),
    AppMessage.ClickedDismissStaleNotice(),
    AppMessage.ClickedShowNavigation(),
    AppMessage.ChoseLanguage({ language: "es" }),
    AppMessage.ChoseTheme({ theme: "DeepOcean" }),
    AppMessage.RequestedOpenRowMenu({ menuId: "New-tr-1" }),
    AppMessage.RequestedCloseRowMenu(),
    AppMessage.QueuedRowTrack({ from: "New", track, place: "Next" }),
    ...[track.id, explicitTrack.id].flatMap((trackId) => [
      AppMessage.ChangedPlayerTrack({ trackId }),
      AppMessage.ChangedPlayerTrack({ trackId }),
    ]),
    AppMessage.ChoseIslandAction({ action: "SongDetails", trackId: track.id, albumId: album.id }),
    AppMessage.ChoseIslandAction({ action: "OpenAlbum", trackId: track.id, albumId: album.id }),
    AppMessage.RequestedPlayerAlbum({ albumId: album.id }),
    AppMessage.ReachedPlayerSheet({ reach: "Partly" }),
    AppMessage.ReachedPlayerSheet({ reach: "Gone" }),
    AppMessage.LeftPlayerSheet(),
    AppMessage.RequestedClosePlayer({ reason: "Escape" }),
    AppMessage.RequestedClosePlayer({ reason: "CloseControl" }),
    AppMessage.ToggledQueueColumn(),
    AppMessage.ChangedScreen({ screen: "Desktop" }),
    AppMessage.ChangedScreen({ screen: "Compact" }),
    AppMessage.ChangedInputMethod({ method: "Keyboard" }),
    AppMessage.ChangedInputMethod({ method: "Pointer" }),
    AppMessage.LostConnection(),
    AppMessage.RegainedConnection(),
    AppMessage.ScrolledDown(),
    AppMessage.ScrolledDown(),
    AppMessage.ScrolledToTop(),
  ];
};

const isPlayersTrack = (model: AppModel, route: AppRoute): boolean =>
  route._tag === "Track" && route.params.trackId === model.playingTrackId;

const isExpanded = (model: AppModel): boolean =>
  model.screen === "Compact" && isPlayersTrack(model, model.route);

/** Whether a page needs nothing of the catalog. */
const needsNothing = (route: AppRoute): boolean =>
  route._tag === "NotFound" ||
  route._tag === "Settings" ||
  (route._tag === "Search" && searchedTerm(route) === undefined);

const holds = (model: AppModel, route: AppRoute): boolean =>
  needsNothing(route) || model.held[addressOf(route)] === true;

const hasSomethingToShow = (model: AppModel): boolean =>
  holds(model, model.route) ||
  model.refused[addressOf(model.route)] !== undefined ||
  (model.route._tag === "Search" && model.maybeFoundTerm !== null) ||
  isPlayersTrack(model, model.route);

/** What a page awaited, or on screen, must be, whatever came before: the rules it breaks. */
const brokenByShell = (
  model: AppModel,
  running: ReadonlyArray<string>,
): ReadonlyArray<readonly [rule: string, holds: boolean]> => {
  const awaited = model.awaiting._tag === "Nothing" ? undefined : model.awaiting.route;
  const refusalOfAwaited = awaited === undefined ? undefined : model.refused[addressOf(awaited)];
  return [
    [
      "a page is never awaited while it is on screen",
      awaited === undefined || !isSamePage(awaited, model.route),
    ],
    [
      "a page is awaited only while the screen has something to show and the page has nothing",
      // NOTE: a track's page awaited when the player goes on to its track
      // goes on being awaited, and a search's term can be answered by the
      // typing that came before the link.
      awaited === undefined ||
        isPlayersTrack(model, awaited) ||
        awaited._tag === "Search" ||
        (hasSomethingToShow(model) && !holds(model, awaited)),
    ],
    [
      "a page awaited is one being asked for",
      awaited === undefined || running.includes(`app/OpenPage ${addressOf(awaited)} false`),
    ],
    [
      "a page awaited is no longer said to have failed",
      refusalOfAwaited === undefined || refusalOfAwaited === "Missing",
    ],
    [
      "the catalog answered what it does not have, and nothing of what could not be asked",
      Object.entries(model.refused).every(
        ([address, refusal]) => (refusal === "Missing") === (model.held[address] === true),
      ),
    ],
    [
      "a tile speaks only of a page that could not be asked, and while nothing else is awaited",
      model.maybeFailedTile === null ||
        (awaited === undefined &&
          ["CatalogUnavailable", "Unreachable"].includes(
            model.refused[model.maybeFailedTile] ?? "",
          )),
    ],
    [
      "no section is asked ahead before the first page has the screen",
      model.launch === "Launched" || !running.some((name) => name.startsWith("app/AskAhead")),
    ],
    [
      "the app is launched once its page has something to show",
      model.launch === "Launched" || !hasSomethingToShow(model),
    ],
    [
      "the navigation draws back only for an island",
      model.navigation === "Open" || model.playingTrackId !== null,
    ],
    [
      "Search keeps what it found only for a field with something in it",
      model.maybeFoundTerm === null ||
        model.route._tag !== "Search" ||
        searchedTerm(model.route) !== undefined,
    ],
    [
      "what could not be refreshed is held",
      model.stale === null || model.held[model.stale.address] === true,
    ],
  ];
};

/** What one step may do to the shell: the rules it breaks. */
const oversteppedByShell = (
  before: AppModel,
  message: AppMessage,
  after: AppModel,
): ReadonlyArray<readonly [rule: string, holds: boolean]> => {
  const hasMoved = !isSamePage(before.route, after.route);
  return [
    [
      "a menu goes with its page",
      !hasMoved || (isExpanded(before) && isExpanded(after)) || after.openRowMenu === null,
    ],
    [
      "playing moves the screen only to keep an expanded player on the track it holds",
      message._tag !== "ChangedPlayerTrack" ||
        (after.trail === before.trail &&
          (after.route === before.route || (isExpanded(before) && isExpanded(after)))),
    ],
    [
      "what is known missing stays so, and what is held stays held",
      Object.keys(before.held).every((address) => after.held[address] === true) &&
        Object.entries(before.refused).every(
          ([address, refusal]) => refusal !== "Missing" || after.refused[address] === "Missing",
        ),
    ],
    [
      "a link to the player's track on a compact screen expands it at once",
      message._tag !== "ClickedLink" ||
        before.screen !== "Compact" ||
        !isPlayersTrack(before, message.route) ||
        isExpanded(after),
    ],
    ["launched is for good", before.launch === "Launching" || after.launch === "Launched"],
  ];
};

const check = (rules: ReadonlyArray<readonly [rule: string, holds: boolean]>): void => {
  const broken = rules.filter(([, isKept]) => !isKept).map(([rule]) => rule);
  if (broken.length > 0) throw new Error(broken.join("; "));
};

describe("the shell", () => {
  /** How a first request ends: about one in three fails, half of those by never being answered. */
  const opened = ({ route, forScreen }: { route: AppRoute; forScreen: boolean }) =>
    oneOf([
      ...Array.makeBy(4, () =>
        AppMessage.SucceededOpenPage({ route, forScreen, missing: isMissing(route) }),
      ),
      AppMessage.FailedOpenPage({ route, forScreen, error: refusals.CatalogUnavailable }),
      AppMessage.FailedOpenPage({ route, forScreen, error: refusals.Unreachable }),
    ]);
  const refreshed = ({ route }: { route: AppRoute }) =>
    oneOf([
      AppMessage.SucceededRefreshPage({ route, missing: isMissing(route) }),
      AppMessage.SucceededRefreshPage({ route, missing: isMissing(route) }),
      AppMessage.FailedRefreshPage({ route, error: refusals.Unreachable }),
    ]);

  test.each([
    AppRoute.Home(),
    AppRoute.New(),
    AppRoute.Search({ search: { q: "a" } }),
    AppRoute.Search(),
    ...trackRoutes.slice(0, 1),
    missingAlbum,
  ])("opened at $_tag, no sequence of what happens to it breaks its rules", (route) =>
    Story.check(
      AppNoDeps,
      { route },
      {
        seed: SEED,
        runs: 300,
        size: 60,
        messages: (model) => oneOf(happenings(model)),
        commands: [
          [OpenPage, { success: opened }],
          [RefreshPage, { success: refreshed }],
          [WaitForTypingPause, { success: refreshed }],
          [
            AskAhead,
            {
              success: ({ route: section }) =>
                oneOf([
                  AppMessage.CompletedAskAhead({ route: section, held: true }),
                  AppMessage.CompletedAskAhead({ route: section, held: false }),
                ]),
            },
          ],
          [
            MeasureReturnedPage,
            {
              success: () =>
                oneOf([
                  AppMessage.MeasuredReturnedPage({ top: 0 }),
                  AppMessage.MeasuredReturnedPage({ top: 900 }),
                ]),
            },
          ],
          [
            WaitToClearQueued,
            { success: Arbitrary.Constant(AppMessage.CompletedWaitToClearQueued()) },
          ],
          [FocusElement, { success: noop }],
          [ScrollPageToTop, { success: noop }],
          [PaintSystemBar, { success: noop }],
          [LetGoOfBrowserDrawing, { success: noop }],
          [LetGoOfSearchField, { success: noop }],
          [KeepLanguage, {}],
          [KeepTheme, {}],
          [SayLanguage, { success: noop }],
          [PaintTheme, { success: noop }],
        ],
        invariant: ({ model, pending }) => {
          reached.add(model.route._tag).add(model.awaiting._tag);
          if (isExpanded(model)) reached.add("Expanded");
          if (model.maybeFailedTile !== null) reached.add("Failed tile");
          if (model.stale !== null) reached.add("Not refreshed");
          if (model.navigation === "Minimized") reached.add("Minimized");
          if (model.maybeFoundTerm !== null) reached.add("Found");
          for (const refusal of Object.values(model.refused)) reached.add(refusal);
          check(
            brokenByShell(
              model,
              pending.map(({ command: { args, name } }) =>
                isOpening(args) ? `${name} ${addressOf(args.route)} ${args.forScreen}` : name,
              ),
            ),
          );
        },
        transition: ({ before, message, after }) =>
          check(oversteppedByShell(before, message, after)),
      },
    ).pipe(Effect.runPromise),
  );

  test("and they reach every page, every way of waiting for one and every way of not having it", () =>
    expectReached(
      ...Object.keys(AppRoute.cases),
      "Nothing",
      "Intention",
      "Arrival",
      "Expanded",
      "Failed tile",
      "Not refreshed",
      "Minimized",
      "Found",
      "Missing",
      "CatalogUnavailable",
      "Unreachable",
    ));
});

// THE PLAYER

/** What the player does, as a component a Story can be told of: a Story runs no headless component. */
const Player = Html.component({
  name: "Player",
  props: PlayerProviderProps,
  model: PlayerProviderModel,
  message: PlayerProviderMessage,
  events: PlayerProviderEvents,
  restore: false,
}).make({ ...playerLogic, view: (h) => h.div });

const queue = [albumOpener, track, silentTrack, explicitTrack];

/** What the engine may say, in answer to the last order, to one before it, or to none yet given. */
const reports = ({
  lastOrder,
  session,
}: PlayerProviderModel): ReadonlyArray<PlayerProviderMessage> =>
  [lastOrder, lastOrder, lastOrder, lastOrder - 1].flatMap((order) =>
    (["Waiting", "Sounding", "Sounding", "Paused", "Ended", "Failed"] as const).map((phase) =>
      PlayerProviderMessage.UpdatedEngineStatus({
        report: {
          order,
          phase,
          positionSeconds: phase === "Waiting" ? 0 : 5,
          // The length is read with the first data: an engine waiting at the
          // very start has none yet, and one that has read it keeps it.
          maybeDurationSeconds:
            phase === "Waiting"
              ? (session?.maybeDurationSeconds ?? Option.none())
              : Option.some(30),
          bufferedSeconds: 10,
          isSeeking: false,
        },
      }),
    ),
  );

const asked = (model: PlayerProviderModel): ReadonlyArray<PlayerProviderMessage> => [
  ...queue.flatMap(({ id }) => [
    PlayerProviderMessage.RequestedTrack({ trackId: id, list: queue }),
    PlayerProviderMessage.RequestedTrack({ trackId: id, list: queue }),
  ]),
  ...queue.flatMap((each) => [
    PlayerProviderMessage.RequestedEnqueue({ track: each, place: "Next" }),
    PlayerProviderMessage.RequestedEnqueue({ track: each, place: "Last" }),
  ]),
  PlayerProviderMessage.RequestedPlay(),
  PlayerProviderMessage.RequestedPlay(),
  PlayerProviderMessage.RequestedPause(),
  PlayerProviderMessage.RequestedPause(),
  PlayerProviderMessage.RequestedNext(),
  PlayerProviderMessage.RequestedPrevious(),
  PlayerProviderMessage.RequestedRetry(),
  // NOTE: the bar is there to be moved only once the engine has read the length.
  ...(model.session !== null && Option.isSome(model.session.maybeDurationSeconds)
    ? [
        PlayerProviderMessage.RequestedScrub({ positionSeconds: 12 }),
        PlayerProviderMessage.RequestedSeek({ positionSeconds: 12 }),
        PlayerProviderMessage.PressedEscapeWhileScrubbing(),
      ]
    : []),
  PlayerProviderMessage.MovedMediaPosition({ positionSeconds: 90 }),
  ...(["Play", "Pause", "Next", "Previous"] as const).map((key) =>
    PlayerProviderMessage.PressedMediaKey({ key }),
  ),
  ...(model.session?.later ?? []).map(({ id }, index) =>
    PlayerProviderMessage.RequestedQueueTrack({ index, trackId: id }),
  ),
  PlayerProviderMessage.RequestedMoveInQueue({ from: 0, to: 1 }),
  ...reports(model),
];

const brokenByPlayer = ({
  lastOrder,
  session,
}: PlayerProviderModel): ReadonlyArray<readonly [rule: string, holds: boolean]> => {
  if (session === null) return [["orders are given only with something to play", lastOrder === 0]];
  const others = [...session.earlier, ...session.later];
  return [
    [
      "everything in the queue has something to play",
      [session.current, ...others].every(isPlayable),
    ],
    [
      "the listener seeks only once the engine has read the length",
      session.seek._tag === "Settled" || Option.isSome(session.maybeDurationSeconds),
    ],
  ];
};

/** What may put another track in the player: the listener, or the one before it ending. */
const mayChangeTrack = (before: PlayerProviderModel, message: PlayerProviderMessage): boolean =>
  [
    "RequestedTrack",
    "RequestedNext",
    "RequestedPrevious",
    "RequestedQueueTrack",
    "PressedMediaKey",
  ].includes(message._tag) ||
  (message._tag === "UpdatedEngineStatus" &&
    message.report.phase === "Ended" &&
    message.report.order === before.lastOrder);

const oversteppedByPlayer = (
  before: PlayerProviderModel,
  message: PlayerProviderMessage,
  after: PlayerProviderModel,
): ReadonlyArray<readonly [rule: string, holds: boolean]> => {
  const sounds = after.session?.playback._tag === "Sounding";
  const saidSo =
    message._tag === "UpdatedEngineStatus" &&
    message.report.phase === "Sounding" &&
    message.report.order === after.lastOrder;
  return [
    [
      "it says there is sound only once the engine has said so of the last order",
      !sounds ||
        saidSo ||
        (before.session?.playback._tag === "Sounding" && before.lastOrder === after.lastOrder),
    ],
    [
      "what the engine says of an earlier order changes nothing",
      message._tag !== "UpdatedEngineStatus" ||
        message.report.order === before.lastOrder ||
        after === before,
    ],
    [
      "one step gives one order at most",
      after.lastOrder === before.lastOrder || after.lastOrder === before.lastOrder + 1,
    ],
    [
      // A failure, a refusal and a stall move nothing: the queue never skips by itself.
      "the track changes only by the listener's choice, or as the one before it ends",
      after.session?.current.id === before.session?.current.id || mayChangeTrack(before, message),
    ],
    [
      // NOTE: one played before can be queued again, and Previous then finds
      // it behind and to come: a queued track is once among those to come as
      // it is queued.
      "a track queued is never the current one, is once among those to come, and changes nothing that sounds",
      message._tag !== "RequestedEnqueue" ||
        after === before ||
        (after.session?.current === before.session?.current &&
          after.session?.playback === before.session?.playback &&
          after.session?.current.id !== message.track.id &&
          after.session?.later.filter(({ id }) => id === message.track.id).length === 1),
    ],
    [
      "the player, once there, is never taken away",
      before.session === null || after.session !== null,
    ],
    [
      "the light travels while there is sound, and never goes dark again",
      (!sounds || after.light === "Travelling") &&
        (before.light === "Dark" || after.light !== "Dark"),
    ],
  ];
};

test("no sequence of what the listener asks and the engine says breaks the player's rules", () => {
  const started = ({ order }: { order: number }) =>
    oneOf([
      PlayerProviderMessage.CompletedStartPlayback({ order, outcome: "Sounding" }),
      PlayerProviderMessage.CompletedStartPlayback({ order, outcome: "Refused" }),
      PlayerProviderMessage.CompletedStartPlayback({ order, outcome: "Superseded" }),
    ]);
  return Story.check(
    Player,
    {},
    {
      seed: SEED,
      runs: 1000,
      size: 60,
      messages: (model) => oneOf(asked(model)),
      commands: [
        [StartPlayback, { success: started }],
        [ResumePlayback, { success: started }],
        [PausePlayback, {}],
        [SeekPlayback, {}],
        [PublishNowPlaying, {}],
        [
          WaitBeforeShowingActivity,
          {
            success: ({ order }) =>
              Arbitrary.Constant(
                PlayerProviderMessage.CompletedWaitBeforeShowingActivity({ order }),
              ),
          },
        ],
        [
          RefreshSource,
          {
            success: ({ order, trackId }) =>
              oneOf([
                PlayerProviderMessage.FailedRefreshSource({ order }),
                PlayerProviderMessage.SucceededRefreshSource({
                  order,
                  track: { ...fullTrack, id: trackId },
                }),
              ]),
          },
        ],
      ],
      invariant: ({ model, pending }) => {
        if (model.session !== null) {
          reached.add(model.session.playback._tag).add(model.session.seek._tag);
        }
        check(brokenByPlayer(model));
        check([
          [
            "every order on its way is one that was given",
            pending.every(
              ({ command: { args } }) => !hasOrder(args) || args.order <= model.lastOrder,
            ),
          ],
        ]);
      },
      transition: ({ before, message, after }) =>
        check(oversteppedByPlayer(before, message, after)),
    },
  )
    .pipe(Effect.runPromise)
    .then(() =>
      expectReached(
        ...["Acknowledged", "Starting", "Sounding", "Waiting", "Paused", "Stopped"],
        ...["Recovering", "Failed", "Scrubbing", "Seeking"],
      ),
    );
});

// A LINE OF WORDS

test("whatever is measured of a line and whenever, one that does not fit has a wait or a pass under way", () =>
  Story.check(
    Marquee,
    { line: "title", words: track.title },
    {
      seed: SEED,
      runs: 500,
      messages: oneOf(
        [180, 300].flatMap((placePixels) =>
          [Option.none<number>(), Option.some(270), Option.some(400)].map((maybeTravelPixels) =>
            MarqueeMessage.Measured({ placePixels, maybeTravelPixels }),
          ),
        ),
      ),
      commands: [
        [
          WaitToTravel,
          {
            success: ({ run }) => Arbitrary.Constant(MarqueeMessage.CompletedWaitToTravel({ run })),
          },
        ],
        [
          Travel,
          { success: ({ run }) => Arbitrary.Constant(MarqueeMessage.CompletedTravel({ run })) },
        ],
      ],
      invariant: ({ model, pending }) => {
        const underWay = pending
          .filter(({ command: { args } }) => hasRun(args) && args.run === model.run)
          .map(({ command }) => command.name);
        const expected =
          model.phase !== "Standing"
            ? ["Travel"]
            : Option.isSome(model.maybeTravelPixels)
              ? ["WaitToTravel"]
              : [];
        expect(underWay).toEqual(expected);
      },
    },
  ).pipe(Effect.runPromise));
