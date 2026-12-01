import type { EnginePhase } from "../src/player/audioEngine.ts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { afterAll, describe, expect, test } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import type { AppModel } from "../src/App.ts";
import { AppRoute, addressOf, isSamePage, isSection } from "../src/routes.ts";
import { pageIdOf } from "../src/view/documentIds.ts";
import {
  allGenres,
  allStations,
  featured,
  firstTrack,
  found,
  fullAlbum,
  fullArtist,
  fullGenre,
  fullPlaylist,
  fullStation,
  fullTrack,
  trending,
} from "./visual/catalog.ts";
import { Answer, type CatalogScript } from "./layers.ts";
import { type Played, played } from "./played.ts";
import { type Words, wordsOf } from "../src/words/words.ts";

// THE APP, WALKED AT RANDOM

// What holds between the shell, the pages, the player, the Router and the
// document, whatever happens. The whole app is walked as a listener would walk
// it: anything in reach is pressed, the browser's Back and Forward are used,
// Search is typed in, time passes, the connection is lost and had again, the
// catalog answers, refuses, does not answer, or is late, and the engine says
// what an engine may. After every step the history, the Model and the document
// have to agree by the rules (`broken`). What each component alone must keep
// is `invariant.test.ts`'s.
//
// NOTE: every walk is made from its seed, kept here: a failure names the
// seed and the steps up to it. The promises, the frames and the pictures go
// by real time, so two walks of one seed may part by a frame.

const WALKS = [
  ...[1, 2, 3, 5, 8, 13, 21, 34].map((seed) => ({ seed, screen: "Compact" as const })),
  ...[55, 89].map((seed) => ({ seed, screen: "Desktop" as const })),
];
const STEPS = 40;

/** A screen of each kind: the player expands on the one, and stays an island on the other. */
const showScreen = (screen: "Compact" | "Desktop"): Promise<void> =>
  screen === "Compact" ? page.viewport(414, 896) : page.viewport(1280, 800);

/** Real time for each step to come to rest: two frames and what they set off. */
const SETTLE = 45;

/** A number from 0 up to 1, the next of its seed's each time (mulberry32). */
const randomFrom = (seed: number): (() => number) => {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
};

const pick = <A>(values: ReadonlyArray<A>, random: () => number): A => {
  const value = values[Math.floor(random() * values.length)];
  if (value === undefined) throw new Error("There is nothing to pick from");
  return value;
};

/**
 * A catalog that answers as it happens to: most of the time with what it
 * has, at once or a second later, and else with its refusal, that it has no
 * such thing, or nothing at all.
 */
const unsteady = (random: () => number): CatalogScript => {
  const answer = <A>(value: A): Answer<A> =>
    pick<Answer<A>>(
      [
        Answer.value(value),
        Answer.value(value),
        Answer.value(value),
        Answer.later("1 second", Answer.value(value)),
        Answer.later("1 second", Answer.unavailable),
        Answer.unavailable,
        Answer.unanswered,
      ],
      random,
    );
  const thing = <A>(value: A): Answer<A> => (random() < 0.12 ? Answer.notFound : answer(value));
  return {
    HomeFeed: [() => answer(featured)],
    NewMusic: [() => answer(trending)],
    GenreList: [() => answer(allGenres)],
    // NOTE: each station is under one genre, as a catalog's is: the pictures'
    // catalog lists the same ones under each.
    StationList: [() => answer({ groups: allStations.groups.slice(0, 1) })],
    CatalogSearch: [() => answer(found)],
    // Each thing is the one that was asked for, whatever else it holds.
    TrackDetail: [({ trackId }) => thing({ ...fullTrack, id: trackId })],
    AlbumDetail: [({ albumId }) => thing({ ...fullAlbum, id: albumId })],
    ArtistDetail: [({ artistId }) => thing({ ...fullArtist, id: artistId })],
    PlaylistDetail: [({ playlistId }) => thing({ ...fullPlaylist, id: playlistId })],
    GenreDetail: [({ genreId }) => thing({ ...fullGenre, id: genreId })],
    StationDetail: [({ stationId }) => thing({ ...fullStation, id: stationId })],
  };
};

/** What the walks came to: a rule nobody walked into was not checked. */
const reached = new Set<string>();

/** One thing that can be done now, and how likely it is against the others. */
type Doable = Readonly<{
  name: string;
  weight: number;
  /** Whether it can ask anything of the engine: going from page to page cannot. */
  plays: boolean;
  act: Effect.Effect<void>;
}>;

const PHASES: ReadonlyArray<EnginePhase> = [
  "Waiting",
  "Sounding",
  "Sounding",
  "Sounding",
  "Paused",
  "Ended",
  "Failed",
];

/** Everything in reach that `selector` finds, as things to press. */
const inReach = (app: Played, selector: string): ReadonlyArray<HTMLElement> =>
  Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(
    (each) =>
      each.closest("[inert]") === null &&
      each.getAttribute("aria-disabled") !== "true" &&
      (app.container.contains(each) || each.closest('[role="menu"]') !== null),
  );

/** What the engine has said, of which order, in order. */
type Said = Array<Readonly<{ order: number; phase: EnginePhase }>>;

const doables = (app: Played, said: Said, random: () => number): ReadonlyArray<Doable> => {
  const pressing = (
    name: string,
    weight: number,
    plays: boolean,
    selector: string,
  ): ReadonlyArray<Doable> => {
    const found = inReach(app, selector);
    return found.length === 0
      ? []
      : [
          {
            name,
            weight,
            plays,
            act: Effect.suspend(() => {
              pick(found, random).click();
              return app.rest;
            }),
          },
        ];
  };
  const { engine } = app.fakes;
  const index = app.history.index();
  const moving = (by: number): Doable => ({
    name: by < 0 ? "Back" : "Forward",
    weight: by < 0 ? 4 : 2,
    plays: false,
    act: app.go(by),
  });
  return [
    ...pressing("the navigation", 4, false, 'nav a[href^="/"]'),
    ...pressing("the way to Settings", 1, false, 'a[href="/settings"]'),
    ...pressing("a choice in Settings", 12, false, '#settings-page [role="radio"]'),
    // Each kind of tile as likely as another, however many of each there are.
    ...["album", "artist", "playlist", "genre", "station"].flatMap((kind) =>
      pressing(`a tile of ${kind}`, 6, false, `main a[data-${kind}-tile]`),
    ),
    ...pressing("a link on the page", 1, false, "main a[href]"),
    ...pressing("a row's menu", 5, false, '[data-track] [aria-haspopup="menu"]'),
    ...pressing("an item of a menu", 30, true, '[role="menuitem"]'),
    ...pressing("a row", 5, true, "[data-row-play]"),
    ...pressing("the island", 4, false, '#player a[href^="/track/"]'),
    ...pressing("a control of the player", 4, true, '[aria-label="Playback"] button'),
    ...pressing("the handle of the player", 8, false, '[aria-label="Close the player"]'),
    ...pressing("Try again", 20, true, "main button:not([aria-label])"),
    ...pressing("the notice", 1, false, "[data-stale-notice] button"),
    ...(index > 0 ? [moving(-1)] : []),
    ...(index < app.history.entries().length - 1 ? [moving(1)] : []),
    ...(inReach(app, "#search-field").length === 0
      ? []
      : [
          {
            name: "typing",
            weight: 10,
            plays: false,
            act: Effect.suspend(() => app.type(pick(["", "a", "ab", "a ", " ", "b"], random))),
          },
        ]),
    ...(engine.orders.length === 0
      ? []
      : [
          {
            name: "the engine",
            weight: 8,
            plays: true,
            act: Effect.gen(function* () {
              const say = (order: number, phase: EnginePhase): void => {
                said.push({ order, phase });
                engine.say({
                  order,
                  phase,
                  positionSeconds: phase === "Waiting" ? 0 : 5,
                  maybeDurationSeconds: Option.some(30),
                });
              };
              const last = yield* engine.engine.now;
              // Now and then it is late, and speaks of an order before the
              // last. Where it stands is what it said before that.
              if (random() < 0.2) {
                say(last.order - 1, pick(PHASES, random));
                say(last.order, last.phase);
              } else {
                say(last.order, pick(PHASES, random));
              }
              yield* app.rest;
            }),
          },
        ]),
    {
      name: "time",
      weight: 5,
      plays: true,
      act: Effect.suspend(() => app.wait(pick([300, 1000, 1000, 10_000], random))),
    },
    {
      name: "the connection",
      weight: 1,
      plays: false,
      act: Effect.suspend(() => {
        window.dispatchEvent(new Event(pick(["offline", "online", "online"], random)));
        return app.rest;
      }),
    },
  ];
};

/**
 * Whether what is said is one of the three things the shell says of a page,
 * in the language the app speaks, which a walk may have changed in Settings:
 * that it is on its way, that it is on screen, or that it could not open.
 */
const saysOfPage = (said: string, words: Words): boolean => {
  const NAME = "\u0000";
  const around = (made: string): readonly [before: string, after: string] => {
    const [before = "", after = ""] = made.split(NAME);
    return [before, after.trim()];
  };
  const fits = ([before, after]: readonly [string, string]): boolean =>
    said.startsWith(before) &&
    said.length > before.length &&
    (after === "" || said.indexOf(after, before.length + 1) > 0);
  return [
    around(words.status.loading(NAME)),
    around(words.status.showing(NAME)),
    around(words.status.couldNotOpen(NAME, "")),
  ].some(fits);
};

const choose = (from: ReadonlyArray<Doable>, random: () => number): Doable => {
  let left = random() * from.reduce((sum, { weight }) => sum + weight, 0);
  for (const each of from) {
    left -= each.weight;
    if (left < 0) return each;
  }
  throw new Error("There is nothing to do");
};

/** What is compared from one step to the next. */
type Seen = Readonly<{
  model: AppModel;
  entries: ReadonlyArray<string>;
  index: number;
  orders: number;
}>;

const see = (app: Played): Seen => ({
  model: app.model(),
  entries: app.history.entries(),
  index: app.history.index(),
  orders: app.fakes.engine.orders.length,
});

const repeated = (values: ReadonlyArray<string>): ReadonlyArray<string> =>
  values.filter((value, index) => values.indexOf(value) !== index);

const attributesOf = (
  app: Played,
  attribute: string,
  scope = `[${attribute}]`,
): ReadonlyArray<string> =>
  Array.from(app.container.querySelectorAll(scope)).map(
    (each) => each.getAttribute(attribute) ?? "",
  );

/** The rules broken by the step `did`, which went from `before` to what is there now. */
const broken = (app: Played, said: Said, before: Seen, did: Doable): ReadonlyArray<string> => {
  const now = see(app);
  const { model } = now;
  const { engine } = app.fakes;
  const urlRoute = model.awaiting._tag === "Arrival" ? model.awaiting.route : model.route;
  const isExpanded =
    model.screen === "Compact" &&
    model.route._tag === "Track" &&
    model.route.params.trackId === model.playingTrackId;
  const pages = inReach(app, 'main [role="region"]');
  const player = app.container.querySelector("#player");
  const isBack = did.name === "Back" || did.name === "Forward";
  const gained = now.index - before.index;
  const rules: ReadonlyArray<readonly [rule: string, holds: boolean]> = [
    [
      "the browser's URL is where the app takes it to be",
      addressOf(Option.getOrThrow(AppRoute.parse(now.entries[now.index] ?? ""))) ===
        addressOf(urlRoute),
    ],
    [
      // Where the browser's URL was ahead of the screen, the screen's page
      // first gets the entry after that one (navigation rule 2).
      "a step adds one entry at most, for a page shown",
      isBack || gained <= (before.model.awaiting._tag === "Arrival" ? 2 : 1),
    ],
    [
      "an entry gained is for the page on screen",
      isBack ||
        gained <= 0 ||
        isSamePage(Option.getOrThrow(AppRoute.parse(now.entries[now.index] ?? "")), model.route),
    ],
    [
      "the app knows of pages behind only where the history has them",
      model.trail.length <= now.index,
    ],
    [
      "the page on screen is the one in reach, or the player expanded on its track",
      isExpanded
        ? app.container.querySelector("#player-sheet") !== null
        : pages.length === 1 && pages[0]?.id === pageIdOf(model.route),
    ],
    [
      "the navigation marks the section on screen, and nothing else",
      attributesOf(app, "href", "nav a[aria-current]")
        .map((href) => Option.getOrThrow(AppRoute.parse(href))._tag)
        .join() === (isSection(model.route) ? model.route._tag : ""),
    ],
    ["every id is one element's", repeated(attributesOf(app, "id")).length === 0],
    [
      "no two elements would travel under one name",
      repeated(attributesOf(app, "data-flight").filter((name) => name !== "")).length === 0,
    ],
    [
      "one place says what is on screen, and always says something",
      saysOfPage(app.says(), wordsOf(app.model().language)),
    ],
    ["the app stands", app.container.querySelector("[data-navigation]") !== null],
    [
      "there is a player once something was played, and it stays",
      (player !== null) === (model.playingTrackId !== null) &&
        (before.model.playingTrackId === null || model.playingTrackId !== null),
    ],
    [
      "it says there is sound only as the engine said of its last order",
      player?.getAttribute("data-playback") !== "Sounding" ||
        said.findLast(({ order }) => order === now.orders)?.phase === "Sounding",
    ],
    [
      "each order has the number after the one before",
      engine.orders.every(({ order }, index) => order === index + 1),
    ],
    [
      "going from page to page asks nothing of the engine",
      did.plays || now.orders === before.orders,
    ],
    [
      "nothing awaited is the page on screen",
      model.awaiting._tag === "Nothing" || !isSamePage(model.awaiting.route, model.route),
    ],
  ];
  return rules.filter(([, holds]) => !holds).map(([rule]) => rule);
};

/** How many times more the app is looked at, each after another moment, before a rule is said to be broken. */
const LOOKS = 60;

/**
 * The rules broken once what the step set off has come to rest. While a view
 * transition holds the new screen, the Model is ahead of the document and of
 * the history for as long as the browser takes to picture the old one, which
 * on a busy machine is longer than a step is given.
 */
const brokenAtRest = (
  app: Played,
  said: Said,
  before: Seen,
  did: Doable,
  looks = LOOKS,
): Effect.Effect<ReadonlyArray<string>> =>
  Effect.suspend(() => {
    const rules = broken(app, said, before, did);
    return rules.length === 0 || looks === 0
      ? Effect.succeed(rules)
      : Effect.andThen(app.rest, brokenAtRest(app, said, before, did, looks - 1));
  });

describe("no walk through the app breaks its rules", () => {
  afterAll(() => showScreen("Compact"));
  // NOTE: what a walk chose in Settings is said on the document itself, which
  // outlives the app it was chosen in.
  afterAll(() => {
    document.documentElement.removeAttribute("data-theme");
    document.documentElement.lang = "en";
  });

  test.each(WALKS)(
    "from the seed $seed, on a screen that is $screen",
    { timeout: 30_000 },
    async ({ seed, screen }) => {
      await showScreen(screen);
      const random = randomFrom(seed);
      const start = pick(
        ["/", "/new", "/search?q=a", `/track/${firstTrack.id}`, `/album/${fullAlbum.id}`],
        random,
      );
      await played(
        start,
        unsteady(random),
        (app) =>
          Effect.gen(function* () {
            const said: Said = [];
            const steps: Array<string> = [`opened at ${start}`];
            for (let step = 0; step < STEPS; step += 1) {
              const before = see(app);
              const did = choose(doables(app, said, random), random);
              yield* did.act;
              steps.push(`${did.name}: ${addressOf(app.model().route)}`);
              reached.add(did.name).add(app.model().route._tag).add(app.model().awaiting._tag);
              if (app.model().maybeFailedTile !== null) reached.add("Failed tile");
              if (app.container.querySelector("#player-sheet") !== null) reached.add("Expanded");
              const rules = yield* brokenAtRest(app, said, before, did);
              if (rules.length > 0) {
                throw new Error(`${rules.join("; ")}\n  after: ${steps.join("\n         ")}`);
              }
            }
          }),
        SETTLE,
      );
    },
  );

  test("and they do reach what they are to try", () => {
    const meant = [
      ...Object.keys(AppRoute.cases).filter((tag) => tag !== "NotFound"),
      ...["the navigation", "a row's menu", "an item of a menu", "a row", "the island"],
      ...["a control of the player", "the handle of the player", "Try again", "Back", "Forward"],
      ...["typing", "the engine", "time", "the connection"],
      ...["the way to Settings", "a choice in Settings"],
      ...["Intention", "Arrival", "Failed tile", "Expanded"],
    ];
    expect(meant.filter((each) => !reached.has(each))).toEqual([]);
  });
});
