import { AlbumId } from "@bafle/domain/Catalog/Album";
import { AlbumNotFound } from "@bafle/domain/Catalog/AlbumNotFound.rejection";
import { ArtistId } from "@bafle/domain/Catalog/Artist";
import { ArtistNotFound } from "@bafle/domain/Catalog/ArtistNotFound.rejection";
import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import { GenreId } from "@bafle/domain/Catalog/Genre";
import { GenreNotFound } from "@bafle/domain/Catalog/GenreNotFound.rejection";
import { PlaylistId } from "@bafle/domain/Catalog/Playlist";
import { PlaylistNotFound } from "@bafle/domain/Catalog/PlaylistNotFound.rejection";
import { StationId } from "@bafle/domain/Catalog/Station";
import { StationNotFound } from "@bafle/domain/Catalog/StationNotFound.rejection";
import { TrackId } from "@bafle/domain/Catalog/Track";
import { TrackNotFound } from "@bafle/domain/Catalog/TrackNotFound.rejection";
import { Animation, DragAndDrop, Menu, Popover, Slider } from "@foldkit/ui";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Runtime } from "foldkit";
import { type Command, CommandDefinitionTypeId } from "foldkit/command";
import { expect } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { Catalog } from "../../src/catalog.ts";
import { init, update } from "../../src/main.ts";
import { Message } from "../../src/message.ts";
import { Model } from "../../src/model.ts";
import * as Player from "../../src/player/index.ts";
import { view } from "../../src/view.ts";
import { crashView } from "../../src/view/crash.ts";
import {
  arrived,
  changedUrl,
  choseFromPlayer,
  choseFromRow,
  clickedLink,
  url,
} from "../fixtures.ts";
import type { Piece, Scheme, ScreenName } from "./frame.ts";
import { frameDrawn, pictured } from "./picture.ts";
import type { Answer, Answers, Query, Scenario, Step } from "./scenarios.ts";

// DRAWING THE APP TO LOOK AT IT

// A picture of the app is taken of the app itself: the state a scenario
// leaves it in, reached by the app's own `update` and drawn by its own view
// into a real browser, with the style sheet the app ships. Nothing here
// knows what a page looks like.

const OF_SCREEN = { Phone: "Compact", Desktop: "Desktop" } as const;

/**
 * The Commands of the components the app is built from (a menu's fading in,
 * a popover's place by its control): what they do is done in the document,
 * needs nothing the app was given, and is part of how the app looks.
 */
const COMPONENT_COMMANDS: ReadonlySet<string> = new Set(
  [Animation, DragAndDrop, Menu, Popover, Slider].flatMap((component) =>
    Object.values(component).flatMap((value) =>
      typeof value === "function" && CommandDefinitionTypeId in value ? [value.name] : [],
    ),
  ),
);

const isOfComponent = <R>(command: Command<Message, never, R>): command is Command<Message> =>
  COMPONENT_COMMANDS.has(command.name);

// PLAYING A SCENARIO TO THE APP

type CatalogMessage = typeof Catalog.Message.Type;

type QueryFailure = (typeof Catalog.Message.FailedHomeFeed.Type)["failure"];

const REFUSED: QueryFailure = { _tag: "Rejected", rejection: new CatalogUnavailable() };

/** A query's replies as the Api client reports them, and its refusal for a thing it does not have. */
type Replies<A> = Readonly<{
  value: (requestId: string, result: A) => CatalogMessage;
  failed: (requestId: string, failure: QueryFailure) => CatalogMessage;
  missing?: (requestId: string, input: unknown) => CatalogMessage;
}>;

/** The id a query of one thing was asked for, read off the input of its Command. */
const idOf = <Field extends string, Id>(field: Field, id: Schema.Codec<Id, string>) => {
  const decode = Schema.decodeUnknownSync(Schema.Struct({ [field]: id }));
  return (input: unknown): Id => decode(input)[field];
};

const trackIdOf = idOf("trackId", TrackId);
const albumIdOf = idOf("albumId", AlbumId);
const artistIdOf = idOf("artistId", ArtistId);
const playlistIdOf = idOf("playlistId", PlaylistId);
const genreIdOf = idOf("genreId", GenreId);
const stationIdOf = idOf("stationId", StationId);

const REPLIES: { readonly [Name in Query]: Replies<Answers[Name]> } = {
  HomeFeed: {
    value: (requestId, result) => Catalog.Message.SucceededHomeFeed({ requestId, result }),
    failed: (requestId, failure) => Catalog.Message.FailedHomeFeed({ requestId, failure }),
  },
  NewMusic: {
    value: (requestId, result) => Catalog.Message.SucceededNewMusic({ requestId, result }),
    failed: (requestId, failure) => Catalog.Message.FailedNewMusic({ requestId, failure }),
  },
  GenreList: {
    value: (requestId, result) => Catalog.Message.SucceededGenreList({ requestId, result }),
    failed: (requestId, failure) => Catalog.Message.FailedGenreList({ requestId, failure }),
  },
  StationList: {
    value: (requestId, result) => Catalog.Message.SucceededStationList({ requestId, result }),
    failed: (requestId, failure) => Catalog.Message.FailedStationList({ requestId, failure }),
  },
  CatalogSearch: {
    value: (requestId, result) => Catalog.Message.SucceededCatalogSearch({ requestId, result }),
    failed: (requestId, failure) => Catalog.Message.FailedCatalogSearch({ requestId, failure }),
  },
  TrackDetail: {
    value: (requestId, result) => Catalog.Message.SucceededTrackDetail({ requestId, result }),
    failed: (requestId, failure) => Catalog.Message.FailedTrackDetail({ requestId, failure }),
    missing: (requestId, input) =>
      Catalog.Message.FailedTrackDetail({
        requestId,
        failure: {
          _tag: "Rejected",
          rejection: new TrackNotFound({ trackId: trackIdOf(input) }),
        },
      }),
  },
  AlbumDetail: {
    value: (requestId, result) => Catalog.Message.SucceededAlbumDetail({ requestId, result }),
    failed: (requestId, failure) => Catalog.Message.FailedAlbumDetail({ requestId, failure }),
    missing: (requestId, input) =>
      Catalog.Message.FailedAlbumDetail({
        requestId,
        failure: {
          _tag: "Rejected",
          rejection: new AlbumNotFound({ albumId: albumIdOf(input) }),
        },
      }),
  },
  ArtistDetail: {
    value: (requestId, result) => Catalog.Message.SucceededArtistDetail({ requestId, result }),
    failed: (requestId, failure) => Catalog.Message.FailedArtistDetail({ requestId, failure }),
    missing: (requestId, input) =>
      Catalog.Message.FailedArtistDetail({
        requestId,
        failure: {
          _tag: "Rejected",
          rejection: new ArtistNotFound({ artistId: artistIdOf(input) }),
        },
      }),
  },
  PlaylistDetail: {
    value: (requestId, result) => Catalog.Message.SucceededPlaylistDetail({ requestId, result }),
    failed: (requestId, failure) => Catalog.Message.FailedPlaylistDetail({ requestId, failure }),
    missing: (requestId, input) =>
      Catalog.Message.FailedPlaylistDetail({
        requestId,
        failure: {
          _tag: "Rejected",
          rejection: new PlaylistNotFound({ playlistId: playlistIdOf(input) }),
        },
      }),
  },
  GenreDetail: {
    value: (requestId, result) => Catalog.Message.SucceededGenreDetail({ requestId, result }),
    failed: (requestId, failure) => Catalog.Message.FailedGenreDetail({ requestId, failure }),
    missing: (requestId, input) =>
      Catalog.Message.FailedGenreDetail({
        requestId,
        failure: {
          _tag: "Rejected",
          rejection: new GenreNotFound({ genreId: genreIdOf(input) }),
        },
      }),
  },
  StationDetail: {
    value: (requestId, result) => Catalog.Message.SucceededStationDetail({ requestId, result }),
    failed: (requestId, failure) => Catalog.Message.FailedStationDetail({ requestId, failure }),
    missing: (requestId, input) =>
      Catalog.Message.FailedStationDetail({
        requestId,
        failure: {
          _tag: "Rejected",
          rejection: new StationNotFound({ stationId: stationIdOf(input) }),
        },
      }),
  },
};

const isQuery = (name: string): name is Query => name in REPLIES;

/**
 * A catalog that answers as the scenario says: each query its answers in
 * the order it is asked, the last again past the end, and nothing for a
 * query with none. What it answers is what the app is told, with the id of
 * the request it answers.
 */
const catalogOf = (scenario: Scenario) => {
  const asked = new Map<Query, number>();

  const replyTo = <Name extends Query>(
    name: Name,
    requestId: string,
    input: unknown,
  ): Option.Option<CatalogMessage> => {
    const answers: ReadonlyArray<Answer<Answers[Name]>> = scenario.catalog[name] ?? [];
    const count = asked.get(name) ?? 0;
    asked.set(name, count + 1);
    const answer = answers[Math.min(count, answers.length - 1)];
    const replies: Replies<Answers[Name]> = REPLIES[name];
    if (answer === undefined) {
      return Option.none();
    }
    return Match.value(answer).pipe(
      Match.withReturnType<Option.Option<CatalogMessage>>(),
      Match.tagsExhaustive({
        Unanswered: () => Option.none(),
        Value: ({ value }) => Option.some(replies.value(requestId, value)),
        Unavailable: () => Option.some(replies.failed(requestId, REFUSED)),
        NotFound: () => {
          if (replies.missing === undefined) {
            throw new Error(`${name} is a list: it cannot be missing`);
          }
          return Option.some(replies.missing(requestId, input));
        },
      }),
    );
  };

  /** What the app hears back for a Command it gave: a reply, or nothing. */
  return (command: Readonly<{ name: string; args?: Record<string, unknown> }>) => {
    const args = command.args ?? {};
    if (!isQuery(command.name) || typeof args["requestId"] !== "string") {
      return Option.none<CatalogMessage>();
    }
    return replyTo(command.name, args["requestId"], args["input"]);
  };
};

const toPlayer = (message: Player.Message): Message => Message.GotPlayerMessage({ message });

/** What the app hears of a step, said as the Model stands when it is taken. */
const heardOf = (step: Step, model: Model): Message => {
  switch (step.step) {
    case "PressedLink":
      return clickedLink(step.path);
    case "PlayedTrack":
      return Message.ClickedPlayTrack({ trackId: step.trackId, from: step.from });
    case "ScrolledDown":
      return Message.ScrolledDown();
    case "ChoseFromRowMenu":
      return choseFromRow(step.from, step.trackId, step.action);
    case "ChoseFromPlayerMenu":
      return choseFromPlayer(step.action);
    case "OpenedQueue":
      return toPlayer(Player.Message.ClickedQueue());
    case "OpenedQueueColumn":
      return toPlayer(
        Player.Message.GotQueueMessage({ message: Player.Queue.Message.ClickedColumnControl() }),
      );
    case "EngineSaid":
      // The engine's report is of the latest order it was given, as a real one's is.
      return toPlayer(
        Player.Message.UpdatedEngineStatus({
          report: {
            order: model.player.lastOrder,
            phase: step.said.phase,
            positionSeconds: step.said.positionSeconds,
            maybeDurationSeconds: Option.some(step.said.durationSeconds),
            bufferedSeconds: step.said.bufferedSeconds,
            isSeeking: false,
          },
        }),
      );
  }
};

/**
 * The Model the app's own `update` reaches when the scenario is played to
 * it, on a screen of the size named. The app is opened at the scenario's
 * address, as its `init` opens it, and told what the window it is in is.
 * Of the Commands it gives, the catalog's are answered by the scenario's
 * catalog, and a page that takes the screen moves the URL, which comes back
 * as the browser would say it; nothing else is run. Each step is taken
 * once everything heard before it has been heard.
 */
// NOTE: the Commands are not run, so no clock is started: a scenario
// reaches the state it names and stays there while its picture is taken,
// with nothing on its way that would change it.
export const reached = (scenario: Scenario, screen: ScreenName): Model => {
  const answer = catalogOf(scenario);
  const inbox: Array<Message> = [];
  const heard = (commands: ReadonlyArray<Command<Message, never, unknown>>) => {
    for (const command of commands) {
      if (command.name === "NavigateInternal" && typeof command.args?.["url"] === "string") {
        inbox.push(changedUrl(command.args["url"]));
        continue;
      }
      const reply = answer(command);
      if (Option.isSome(reply)) {
        inbox.push(arrived(reply.value));
      }
    }
  };

  const opened = init(url(scenario.url));
  let model = opened.model;
  inbox.push(Message.ChangedScreen({ screen: OF_SCREEN[screen] }));
  heard(opened.commands ?? []);

  const settle = () => {
    for (let message = inbox.shift(); message !== undefined; message = inbox.shift()) {
      const next = update(model, message);
      model = next.model;
      heard(next.commands ?? []);
    }
  };

  settle();
  for (const step of scenario.steps ?? []) {
    inbox.push(heardOf(step, model));
    settle();
  }

  return model;
};

// DRAWING

/**
 * What is heard of the app while its picture is taken is told to the Model,
 * and of what the Model then asks for only the components' own is done: no
 * Command of the app's runs, so no clock is started and nothing is asked of a
 * catalog that is not there. What only the document knows still reaches the
 * Model (how wide the island's title is, how much of the player's sheet is
 * on screen), since a Mount's word is a Message like any other.
 */
const hears = (model: Model, message: Message) => {
  const heard = update(model, message);

  return { model: heard.model, commands: (heard.commands ?? []).filter(isOfComponent) };
};

/** What the app drew, once it has drawn it: its first drawing comes a frame or more after it is started. */
const drawn = async (): Promise<HTMLElement> => {
  await expect.poll(() => document.querySelector(DRAWN)).not.toBeNull();
  const root = document.querySelector(DRAWN);
  if (!(root instanceof HTMLElement)) {
    throw new Error("The app drew nothing");
  }
  await frameDrawn();

  return root;
};

/** The app's shell, or the page that says the app stopped. */
const DRAWN = "[data-navigation], main";

export type Drawing = Readonly<{
  /** What happens to the app before its picture is taken (`scenarios.ts`). */
  scenario: Scenario;
  screen: ScreenName;
  scheme?: Scheme;
  /** What is done to the document once the app is in it, before its picture is taken: a page scrolled, a pointer laid on a row. */
  arrange?: ((root: HTMLElement) => Promise<void> | void) | undefined;
  /** One piece of what is drawn, alone in a frame of its own, in place of the whole screen (`frame.ts`). */
  piece?: Piece | undefined;
}>;

/**
 * Draws the app as the scenario leaves it, on a screen of the size named, and
 * compares what is seen with the picture kept under `name`. The picture is
 * of the whole screen, with what the app draws outside its own root (a
 * menu, the song being carried), or of the one piece the drawing names.
 */
export const looksAs = async (name: string, drawing: Drawing): Promise<void> => {
  const { screen, scheme = "light", arrange, piece } = drawing;
  const model = reached(drawing.scenario, screen);

  await pictured(
    name,
    { screen, scheme, arrange, piece },
    (container) =>
      Runtime.embed(
        Runtime.makeElement({
          Model,
          init: () => ({ model }),
          update: hears,
          view: (shown, h) => view(shown, h).body,
          container,
          devTools: false,
          slow: false,
        }),
      ),
    drawn,
  );
};

/**
 * The page that says the app stopped, which is drawn when the app can draw
 * nothing else and reads no Model: compared with the picture kept under
 * `name`, as the app is.
 */
export const stoppedLooksAs = (name: string, screen: ScreenName, scheme: Scheme = "light") =>
  pictured(
    name,
    { screen, scheme },
    (container) =>
      Runtime.embed(
        Runtime.makeElement({
          Model: Schema.Null,
          init: () => ({ model: null }),
          // Nothing is ever said to this page: it stands when the app has stopped hearing.
          update: (model: null, _never: never) => ({ model }),
          view: (shown, h) => crashView(shown, h).body,
          container,
          devTools: false,
          slow: false,
        }),
      ),
    drawn,
  );

/** The page under `selector` scrolled this far down, as a listener would have left it. */
export const scrolled =
  (selector: string, top: number) =>
  (root: HTMLElement): void => {
    const page = root.querySelector(selector);
    if (page === null) {
      throw new Error(`Nothing at ${selector} to scroll`);
    }
    page.scrollTop = top;
  };

/**
 * The control called `name` pressed, as a listener would press it. What it
 * opens is opened by the app as it runs, and is in the picture once it has
 * come.
 */
export const pressed = (name: string | RegExp) => async (): Promise<void> => {
  await userEvent.click(page.getByRole("button", { name }));
};
