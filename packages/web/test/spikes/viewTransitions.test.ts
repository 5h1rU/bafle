import { Renderer, UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";

// Spike 5e (EFFECT_UI_MIGRATION.md, answer 3 and step 5e): what a step's
// `$.viewTransition(types)` comes to in the browser.
//
// - Under `BrowserHost`, the types a step asks for reach
//   `document.startViewTransition` as they were asked, and the document is
//   of that type while the transition runs, which is what
//   `view/pageTransitions.css` and `player/transitions.css` are keyed on
//   (`:active-view-transition-type(...)`).
// - A host spread from `BrowserHost.makeHost(document)` with a
//   `viewTransition(update, types)` of its own, mounted through
//   `Renderer.layer` and `Renderer.mount`, is handed every request before the
//   flush renders: it can run the update with no transition (a veto) or
//   start one of other types (a retype). That is the fallback the plan keeps
//   for a transition the Model alone cannot decide.

// A PLAYER THAT OPENS

const PlayerModel = Schema.Struct({ open: Schema.Boolean });

const PlayerMessage = UiSchema.TaggedEnum({
  ClickedIsland: {},
  ClickedQuietly: {},
});

/**
 * The island, as small as it can be: pressed, it opens and asks for
 * `player-opens`, as the app's update asks when the island grows into the
 * sheet (playback rule 10). `ClickedQuietly` opens it and asks for nothing,
 * so that a transition is seen to come from the request and not from the
 * change.
 */
const Player = Html.component({
  name: "Player",
  model: PlayerModel,
  message: PlayerMessage,
}).make({
  init: () => ({ open: false }),
  update: ($, message) =>
    PlayerMessage.match(message, {
      ClickedIsland: () => $.evolve({ open: true }).viewTransition(["player-opens"]),
      ClickedQuietly: () => $.evolve({ open: true }),
    }),
  view: (h, { open }) =>
    h.div(
      h.button
        .attr("data-control", "island")
        .on("click", PlayerMessage.ClickedIsland())
        .children("Open"),
      h.button
        .attr("data-control", "quietly")
        .on("click", PlayerMessage.ClickedQuietly())
        .children("Open quietly"),
      h.p.attr("data-open", String(open)).children(open ? "Open" : "Closed"),
    ),
});

// WHAT THE BROWSER WAS ASKED

/** One call of `document.startViewTransition`, as the page made it. */
interface Started {
  /** The types it was given, or `undefined` when it was given a callback alone. */
  readonly types: ReadonlyArray<string> | undefined;
  /** Whether the document was of each type the test asks about while the update ran. */
  readonly duringUpdate: Readonly<Record<string, boolean>>;
  readonly transition: ViewTransition;
}

const PROBED = ["player-opens", "player-closes", "island-appears"] as const;

const isOfType = (type: string): boolean =>
  document.documentElement.matches(`:active-view-transition-type(${type})`);

const probe = (): Record<string, boolean> =>
  Object.fromEntries(PROBED.map((type) => [type, isOfType(type)]));

const original = document.startViewTransition.bind(document);

/**
 * Wraps `document.startViewTransition` so that each call is noted, with the
 * types it was given and what the document said of its types while the
 * update ran, and goes on to the browser's own. Put in before the mount, as
 * the host reads the function when a flush asks for a transition.
 */
const recordTransitions = (): ReadonlyArray<Started> => {
  const started: Array<Started> = [];
  const record = (
    arg: ViewTransitionUpdateCallback | StartViewTransitionOptions | undefined,
  ): ViewTransition => {
    const given = typeof arg === "function" ? { update: arg } : (arg ?? {});
    const duringUpdate: Record<string, boolean> = {};
    const update = async (): Promise<void> => {
      Object.assign(duringUpdate, probe());
      await given.update?.();
    };
    const transition = original(typeof arg === "function" ? update : { ...given, update });
    started.push({
      types: typeof arg === "function" ? undefined : given.types ? [...given.types] : undefined,
      duringUpdate,
      transition,
    });
    return transition;
  };
  document.startViewTransition = record;
  return started;
};

afterEach(() => {
  document.startViewTransition = original;
});

// MOUNTING

/** A container in the document, removed when the test's scope closes. */
const containerIn = (scope: Scope.Closeable): HTMLElement => {
  const container = document.createElement("div");
  document.body.append(container);
  Effect.runSync(
    Scope.addFinalizer(
      scope,
      Effect.sync(() => container.remove()),
    ),
  );
  return container;
};

/** Runs `body` with a scope that is closed after it, whatever it did. */
const scoped = async (body: (scope: Scope.Closeable) => Promise<void>): Promise<void> => {
  const scope = Effect.runSync(Scope.make());
  try {
    await body(scope);
  } finally {
    await Effect.runPromise(Scope.close(scope, Exit.void));
  }
};

/** Mounts the player as the app mounts its shell, with `BrowserHost`. */
const mountWithBrowserHost = async (scope: Scope.Closeable): Promise<HTMLElement> => {
  const container = containerIn(scope);
  await Effect.runPromise(
    BrowserHost.mountEffect(Player, {}, container).pipe(Scope.provide(scope)),
  );
  return container;
};

/**
 * Mounts the player on `host` through `Renderer.mount`, providing what
 * `BrowserHost.mount` would: the Renderer and `Html.Host`, the element
 * operations behind `HtmlCommand`.
 */
const mountOn = async (
  scope: Scope.Closeable,
  host: Renderer.Host<globalThis.Node>,
): Promise<HTMLElement> => {
  const container = containerIn(scope);
  await Effect.runPromise(
    Renderer.mount(Player, {}, container).pipe(
      Effect.provide(
        Layer.merge(Renderer.layer(host), Layer.succeed(Html.Host, BrowserHost.htmlHost)),
      ),
      Scope.provide(scope),
    ),
  );
  return container;
};

/**
 * A host spread from `BrowserHost.makeHost(document)`, with a transition
 * hook of its own. The base host is disposed with the scope.
 */
const hostWith = (
  scope: Scope.Closeable,
  viewTransition: ((update: () => void, types: ReadonlyArray<string>) => void) | undefined,
): Renderer.Host<globalThis.Node> => {
  const base = BrowserHost.makeHost(document);
  Effect.runSync(
    Scope.addFinalizer(
      scope,
      Effect.sync(() => base.dispose()),
    ),
  );
  return viewTransition === undefined ? { ...base } : { ...base, viewTransition };
};

const press = (container: HTMLElement, control: "island" | "quietly"): void => {
  const button = container.querySelector<HTMLButtonElement>(`[data-control="${control}"]`);
  if (button === null) throw new Error(`No ${control} control`);
  button.click();
};

const openOf = (container: HTMLElement): string | null | undefined =>
  container.querySelector("[data-open]")?.getAttribute("data-open");

/** Waits until the update has been drawn, and every transition it started has ended. */
const settled = async (container: HTMLElement, started: ReadonlyArray<Started>): Promise<void> => {
  await vi.waitFor(() => expect(openOf(container)).toBe("true"));
  await Promise.all(started.map(({ transition }) => transition.finished.catch(() => undefined)));
};

// THE TESTS

/**
 * Presses `control` on a player mounted with `BrowserHost`, and holds that
 * one transition of `player-opens` came of it, the document of that type
 * while it ran and of none once it was over.
 */
const opensAsPlayerOpens = async (control: "island" | "quietly"): Promise<void> => {
  const started = recordTransitions();
  await scoped(async (scope) => {
    const container = await mountWithBrowserHost(scope);
    expect(started).toHaveLength(0);

    press(container, control);
    await vi.waitFor(() => expect(started).toHaveLength(1));
    const [opening] = started;
    if (opening === undefined) throw new Error("No transition");
    expect(opening.types).toEqual(["player-opens"]);

    // The pictures are taken and the animations stand: the style sheet's
    // rules keyed on the type are in force now.
    await opening.transition.ready;
    expect(isOfType("player-opens")).toBe(true);
    expect(isOfType("player-closes")).toBe(false);

    await settled(container, started);
    expect(opening.duringUpdate).toEqual({
      "player-opens": true,
      "player-closes": false,
      "island-appears": false,
    });
    // Over, the document is of no type.
    expect(isOfType("player-opens")).toBe(false);
    expect(started).toHaveLength(1);
  });
};

describe("a step's $.viewTransition under BrowserHost", () => {
  test("reaches document.startViewTransition with its types, and the document is of that type while it runs", () =>
    opensAsPlayerOpens("island"));

  // The same assertion, for an update that changes the Model as much and
  // asks for nothing: it fails, so the transition comes of the request.
  test.fails("the same assertion fails for an update that asks for nothing", () =>
    opensAsPlayerOpens("quietly"));

  test("an update that asks for nothing starts no transition", async () => {
    const started = recordTransitions();
    await scoped(async (scope) => {
      const container = await mountWithBrowserHost(scope);
      press(container, "quietly");
      await settled(container, started);
      expect(started).toHaveLength(0);
    });
  });
});

describe("a host spread from BrowserHost.makeHost, mounted with Renderer.mount", () => {
  test("is handed the request before the flush renders, and can veto it", async () => {
    const started = recordTransitions();
    const asked: Array<{ readonly types: ReadonlyArray<string>; readonly drawn: string }> = [];
    await scoped(async (scope) => {
      let container: HTMLElement | undefined;
      const host = hostWith(scope, (update, types) => {
        // What the document shows when the hook is called: the flush has not
        // drawn the update yet.
        asked.push({ types: [...types], drawn: String(container && openOf(container)) });
        update();
      });
      container = await mountOn(scope, host);

      press(container, "island");
      await settled(container, started);
      expect(asked).toEqual([{ types: ["player-opens"], drawn: "false" }]);
      expect(started).toHaveLength(0);
    });
  });

  test("can retype the transition it starts", async () => {
    const started = recordTransitions();
    await scoped(async (scope) => {
      const host = hostWith(scope, (update, types) => {
        const retyped = types.includes("player-opens") ? ["player-closes"] : [...types];
        document.startViewTransition({ update, types: retyped });
      });
      const container = await mountOn(scope, host);

      press(container, "island");
      await settled(container, started);
      expect(started.map(({ types }) => types)).toEqual([["player-closes"]]);
      expect(started[0]?.duringUpdate).toEqual({
        "player-opens": false,
        "player-closes": true,
        "island-appears": false,
      });
    });
  });

  test("without a hook of its own, drops every request", async () => {
    // The spread host misses the DOM fast path, which is keyed by the host
    // object (`BrowserHost.ts`, `domHost.doms.set(host, ...)`), so the
    // transition is the spread host's to start or to drop.
    const started = recordTransitions();
    await scoped(async (scope) => {
      const container = await mountOn(scope, hostWith(scope, undefined));
      press(container, "island");
      await settled(container, started);
      expect(started).toHaveLength(0);
    });
  });

  test("the base host itself, not spread, still starts the transition as asked", async () => {
    const started = recordTransitions();
    await scoped(async (scope) => {
      const base = BrowserHost.makeHost(document);
      Effect.runSync(
        Scope.addFinalizer(
          scope,
          Effect.sync(() => base.dispose()),
        ),
      );
      const container = await mountOn(scope, base);
      press(container, "island");
      await settled(container, started);
      expect(started.map(({ types }) => types)).toEqual([["player-opens"]]);
    });
  });
});
