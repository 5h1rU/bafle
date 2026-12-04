import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import { Story } from "effect/ui/testing";
import * as Schema from "effect/Schema";
import { AppMessage, type AppModel, AppNoDeps } from "../src/App.ts";
import { type CatalogError, Unreachable } from "../src/catalog/CatalogError.ts";
import { AppRoute, addressOf, isSameRoute } from "../src/routes.ts";

// THE SHELL, STEP BY STEP

// The shell as the stories of the navigation drive it: a Story of `App` that
// is told one message after another, with the Commands each one gave read
// off it. What the catalog says of a page comes as a message too, as
// `OpenPage` and `RefreshPage` say it. Nothing a story does is run: a push
// is the Command that asks the Router for it.

/** One Command a step gave: its name and its args. */
export type Given = Readonly<{ name: string; args: unknown }>;

/** The names of the Commands by which the shell moves the browser's history. */
export const PUSH = "effect/ui/Router/Push";
export const REPLACE = "effect/ui/Router/Replace";
export const BACK = "effect/ui/Router/Back";
export const PATCH_SEARCH = "effect/ui/Router/PatchSearch";

export const refusals = {
  CatalogUnavailable: new CatalogUnavailable(),
  Unreachable: new Unreachable(),
} as const satisfies Record<CatalogError["_tag"], CatalogError>;

/** GoBackTo, by which the shell goes back over several entries in one move. */
export const GO_BACK_TO = "app/GoBackTo";

/** What a history says of the entry the app is loaded at, where it can: its position, and the pages round it. */
export type Around = Readonly<{
  at: number;
  trail: ReadonlyArray<AppRoute>;
  ahead: ReadonlyArray<AppRoute>;
}>;

/** Further off than any entry the app knows of. */
const FAR = 100;

/** Whether a Command is for a route. */
export const hasRoute = Schema.is(Schema.Struct({ route: AppRoute }));

const addressOfArgs = ({ route }: { readonly route: AppRoute }): string => addressOf(route);

const hasSelector = Schema.is(Schema.Struct({ selector: Schema.String }));

/** The shell, as a story drives it. Every step returns it, so steps chain. */
export class Shell {
  /** The Commands the last step gave, in order. */
  given: ReadonlyArray<Given> = [];
  private readonly story: Story.Steps<typeof AppNoDeps>;

  /** The app opened at `route`, and told what the history says is round its entry, where it says. */
  constructor(route: AppRoute, around?: Around) {
    this.story = Story.start(
      AppNoDeps,
      around === undefined
        ? { route }
        : {
            route,
            initialPosition: around.at,
            initialTrail: around.trail,
            initialAhead: around.ahead,
          },
    );
    this.given = this.story.pending.map(({ command }) => command);
  }

  get model(): AppModel {
    return this.story.model;
  }

  /** The shell is told `message`. */
  tell(message: AppMessage): this {
    const before = new Set<unknown>(this.story.pending.map(({ command }) => command));
    // NOTE: a story runs nothing, and what it has pending would hold the
    // next message back: it is meant to stay pending.
    for (const { command } of this.story.pending) this.story.keepPending(command);
    this.story.send(message);
    this.given = this.story.pending
      .map(({ command }) => command)
      .filter((command) => !before.has(command));
    return this;
  }

  /** The listener presses a link to `route`. */
  link(route: AppRoute): this {
    return this.tell(AppMessage.ClickedLink({ route }));
  }

  /**
   * The browser's URL is at `route`. Where the app takes it to be, it is a
   * push coming back. Else it is Back or Forward, to the entry beside the
   * one it was at when the app knows that one to be it, and to one too far
   * off to be placed when it does not.
   */
  url(route: AppRoute): this {
    const { awaiting, trail, ahead } = this.model;
    const from = awaiting._tag === "Arrival" ? awaiting.route : this.model.route;
    if (isSameRoute(route, from)) return this.tell(AppMessage.ChangedRoute({ route }));
    const isAt = (entry: AppRoute | undefined): boolean =>
      entry !== undefined && isSameRoute(entry, route);
    if (isAt(trail.at(-1))) return this.move(-1, route);
    return this.move(isAt(ahead[0]) ? 1 : FAR, route);
  }

  /** A move of `by` entries through the history lands on one of `route`. */
  move(by: number, route: AppRoute): this {
    const { awaiting, at } = this.model;
    const from = awaiting._tag === "Arrival" ? awaiting.at : at;
    return this.tell(AppMessage.Landed({ route, at: from + by }));
  }

  /** Whether the request for `route` that counts is the one for the page on screen. */
  private isForScreen(route: AppRoute): boolean {
    const { awaiting } = this.model;
    return awaiting._tag === "Nothing" || !isSameRoute(awaiting.route, route);
  }

  /** The catalog answers the first request for `route`: with the page, or that it has none such. */
  answer(route: AppRoute, missing = false): this {
    const forScreen = this.isForScreen(route);
    return this.tell(AppMessage.SucceededOpenPage({ route, forScreen, missing }));
  }

  /** The catalog cannot be asked for `route`, or does not answer in time (`Unreachable`). */
  refuse(route: AppRoute, why: CatalogError["_tag"] = "CatalogUnavailable"): this {
    const forScreen = this.isForScreen(route);
    return this.tell(AppMessage.FailedOpenPage({ route, forScreen, error: refusals[why] }));
  }

  /** The catalog answers the refresh of `route`, behind what it holds. */
  refresh(route: AppRoute, missing = false): this {
    return this.tell(AppMessage.SucceededRefreshPage({ route, missing }));
  }

  /** The refresh of `route`, behind what it holds, fails. */
  refuseRefresh(route: AppRoute, why: CatalogError["_tag"] = "CatalogUnavailable"): this {
    return this.tell(AppMessage.FailedRefreshPage({ route, error: refusals[why] }));
  }

  /** A section asked ahead comes, or could not be asked. */
  ahead(route: AppRoute, held = true): this {
    return this.tell(AppMessage.CompletedAskAhead({ route, held }));
  }

  /** A page is opened by a link and the catalog has it: it takes the screen. */
  open(route: AppRoute): this {
    this.link(route);
    if (this.model.awaiting._tag !== "Nothing") this.answer(route);
    return this.url(route);
  }

  /** The names of the Commands the last step gave, in order. */
  get names(): ReadonlyArray<string> {
    return this.given.map(({ name }) => name);
  }

  /** What the last step gave the Command called `name`, each time it gave one. */
  argsOf(name: string): ReadonlyArray<unknown> {
    return this.given.filter((each) => each.name === name).map(({ args }) => args);
  }

  /** The addresses the last step asked the browser for a new entry for, in order. */
  get pushed(): ReadonlyArray<string> {
    return this.argsOf(PUSH).filter(hasRoute).map(addressOfArgs);
  }

  /** What the last step gave the focus to: each selector, in order. */
  get focused(): ReadonlyArray<string> {
    return this.argsOf("FocusElement")
      .filter(hasSelector)
      .map(({ selector }) => selector);
  }

  /** What the last step asked of the catalog: the request, and the page it is for. */
  get asked(): ReadonlyArray<readonly [request: string, address: string]> {
    return this.given.flatMap(({ name, args }) =>
      name.startsWith("app/") && hasRoute(args)
        ? [[name.slice("app/".length), addressOfArgs(args)] as const]
        : [],
    );
  }
}

/** The app opened at `route`, whose page the catalog has. */
export const shownAt = (route: AppRoute): Shell => new Shell(route).answer(route);
