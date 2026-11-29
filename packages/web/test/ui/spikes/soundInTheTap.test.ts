import { Command, Component, UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { MicrotaskScheduler } from "../../../src/ui/scheduler.ts";

// Spike 5c, playback rule 5: a phone refuses `audio.play()` outside a
// gesture, so the Command that plays has to start inside the tap's own task.
//
// Each tap is a trusted click from Playwright (`userEvent.click`), so the
// page's user activation is real. A capture listener on `window`, the first
// listener the click reaches, marks the click and posts a `MessageChannel`
// message: a new task, queued before anything the app does with the click.
// The Command's body marks itself first of all, with whether the page has
// transient activation, and then calls `play()` on an `<audio>` holding a
// short silent WAV. The body's mark coming before the channel's means it ran
// in the click's task.
//
// NOTE: transient activation lasts for seconds after a click in Chromium
// (about five), so `navigator.userActivation.isActive` is true in the next
// task as well and does not tell the two schedulers apart: the task order
// does. WebKit on a phone is stricter about where the gesture reaches, which
// is why the order is what this test holds.

/**
 * The Scheduler `src/ui/entry.ts` provides around the mount, copied as it is
 * written there: `entry.ts` does not export it, and importing the entry
 * would mount the app.
 */

// MARKS

interface Mark {
  readonly what: string;
  readonly at: number;
  readonly active?: boolean;
}

let marks: Array<Mark> = [];
let counter = 0;

const mark = (what: string, active?: boolean): void => {
  counter += 1;
  marks.push(active === undefined ? { what, at: counter } : { what, at: counter, active });
};

const markOf = (what: string): Mark | undefined => marks.find((each) => each.what === what);

const marksAfterClick = (): ReadonlyArray<string> => {
  const click = markOf("click");
  return click === undefined
    ? []
    : marks.filter((each) => each.at >= click.at).map((each) => each.what);
};

// THE SOUND

/** A tenth of a second of silence: 8 kHz, mono, 8 bits, every sample at the midpoint. */
const SILENT_WAV = ((): string => {
  const samples = 800;
  const bytes = new Uint8Array(44 + samples);
  const data = new DataView(bytes.buffer);
  const write = (at: number, text: string) => {
    for (let index = 0; index < text.length; index++) bytes[at + index] = text.charCodeAt(index);
  };
  write(0, "RIFF");
  data.setUint32(4, 36 + samples, true);
  write(8, "WAVE");
  write(12, "fmt ");
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, 1, true);
  data.setUint32(24, 8000, true);
  data.setUint32(28, 8000, true);
  data.setUint16(32, 1, true);
  data.setUint16(34, 8, true);
  write(36, "data");
  data.setUint32(40, samples, true);
  bytes.fill(128, 44);
  return `data:audio/wav;base64,${btoa(String.fromCharCode(...bytes))}`;
})();

let audio: HTMLAudioElement | undefined;

/** What `play()` came to: `resolved`, or the name of the error it rejected with. */
let played: string | undefined;

/** The Command whose first act is to mark itself, as StartPlayback's is `engine.start`. */
const StartSound = Command.make("spike/StartSound", {}, () =>
  Effect.sync(() => {
    mark("body", navigator.userActivation.isActive);
    audio?.play().then(
      () => {
        played = "resolved";
      },
      (error: unknown) => {
        played = error instanceof DOMException ? error.name : String(error);
      },
    );
    return Component.noop;
  }),
);

// THE ROOTS

const SpikeMessage = UiSchema.TaggedEnum({ ClickedPlay: {}, ClickedOpen: {} });

const Taps = Schema.Struct({ taps: Schema.Number });

/** A root whose button plays. */
const Plays = Html.component({ name: "Plays", model: Taps, message: SpikeMessage }).make({
  init: () => ({ taps: 0 }),
  update: {
    ClickedPlay: ($) => $.evolve({ taps: $.model.taps + 1 }).run(StartSound.make()),
    ClickedOpen: ($) => $.model,
  },
  view: (h, model) =>
    h.button
      .attr("data-taps", String(model.taps))
      .on("click", SpikeMessage.ClickedPlay())
      .children("Play"),
});

/** The same root, its update also asking for the transition a first track asks for. */
const PlaysWithTransition = Html.component({
  name: "PlaysWithTransition",
  model: Taps,
  message: SpikeMessage,
}).make({
  init: () => ({ taps: 0 }),
  update: {
    ClickedPlay: ($) =>
      $.evolve({ taps: $.model.taps + 1 })
        .run(StartSound.make())
        .viewTransition(["choose-track"]),
    ClickedOpen: ($) => $.model,
  },
  view: (h, model) =>
    h.button
      .attr("data-taps", String(model.taps))
      .on("click", SpikeMessage.ClickedPlay())
      .children("Play"),
});

/** A child that plays, as the player is a child of the shell. */
const PlayerChild = Html.component({
  name: "PlayerChild",
  model: Taps,
  message: SpikeMessage,
}).make({
  init: () => ({ taps: 0 }),
  update: {
    ClickedPlay: ($) => $.evolve({ taps: $.model.taps + 1 }).run(StartSound.make()),
    ClickedOpen: ($) => $.model,
  },
  view: (h, model) =>
    h.button
      .attr("data-taps", String(model.taps))
      .on("click", SpikeMessage.ClickedPlay())
      .children("Play"),
});

/** A shell whose own button changes page with a transition, over the child that plays. */
const ShellOverPlayer = Html.component({
  name: "ShellOverPlayer",
  model: Schema.Struct({ pages: Schema.Number }),
  message: SpikeMessage,
}).make({
  init: () => ({ pages: 0 }),
  update: {
    ClickedOpen: ($) => $.evolve({ pages: $.model.pages + 1 }).viewTransition(["page"]),
    ClickedPlay: ($) => $.model,
  },
  view: (h, model) =>
    h.div(
      h.a
        .attr("href", "#")
        .attr("data-pages", String(model.pages))
        .on("click", SpikeMessage.ClickedOpen())
        .children("Open"),
      PlayerChild(h, { key: "player" }),
    ),
});

// THE PAGE

type Scheduled = "microtask" | "html";

let container: HTMLElement | undefined;
let launched: Fiber.Fiber<never, never> | undefined;
const undo: Array<() => void> = [];

/** Mounts the root `into` makes, under the given Scheduler, and keeps it mounted until the test ends. */
const mountRoot = (
  into: (element: HTMLElement) => Layer.Layer<never>,
  scheduled: Scheduled,
): HTMLElement => {
  const element = document.createElement("div");
  document.body.append(element);
  container = element;
  const mounted = into(element);
  launched = Effect.runFork(
    Layer.launch(
      scheduled === "microtask" ? mounted.pipe(Layer.provide(MicrotaskScheduler)) : mounted,
    ),
  );
  return element;
};

/** Marks the click and posts the new task's message, before any other listener hears it. */
const listenFirst = (): void => {
  const heard = (event: MouseEvent) => {
    mark(event.isTrusted ? "click" : "untrusted click");
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      mark("channel");
      channel.port1.close();
    };
    channel.port2.postMessage(null);
  };
  const dispatched = () => mark("dispatched");
  window.addEventListener("click", heard, { capture: true });
  window.addEventListener("click", dispatched);
  undo.push(() => {
    window.removeEventListener("click", heard, { capture: true });
    window.removeEventListener("click", dispatched);
  });
};

/** Marks each task `HtmlScheduler` posts with `scheduler.postTask`. */
const watchPostTask = (): void => {
  const postTask = scheduler.postTask;
  scheduler.postTask = (callback, options) => {
    mark("postTask");
    return postTask.call(scheduler, callback, options);
  };
  undo.push(() => {
    scheduler.postTask = postTask;
  });
};

/**
 * Marks a view transition as it starts and as its update runs, the update
 * held for `delay` ms first when given: a page whose old state takes that
 * long to capture.
 */
const watchTransitions = (delay = 0): void => {
  const start = document.startViewTransition;
  document.startViewTransition = (
    given?: ViewTransitionUpdateCallback | StartViewTransitionOptions,
  ): ViewTransition => {
    mark("transition starts");
    const update = typeof given === "function" ? given : given?.update;
    const held: ViewTransitionUpdateCallback = () =>
      delay === 0
        ? (mark("transition updates"), update?.())
        : new Promise<void>((resolve) =>
            setTimeout(() => {
              mark("transition updates");
              void Promise.resolve(update?.()).then(() => resolve());
            }, delay),
          );
    return start.call(
      document,
      typeof given === "function" || given === undefined ? held : { ...given, update: held },
    );
  };
  undo.push(() => {
    document.startViewTransition = start;
  });
};

const buttonIn = (element: HTMLElement, name: string): HTMLElement => {
  const found = [...element.querySelectorAll<HTMLElement>("button, a")].find(
    (each) => each.textContent === name,
  );
  if (found === undefined) throw new Error(`no ${name} control`);
  return found;
};

const tapUntilHeard = async (control: HTMLElement): Promise<void> => {
  await userEvent.click(control);
  await expect
    .poll(() => markOf("body") !== undefined && markOf("channel") !== undefined)
    .toBe(true);
};

beforeEach(() => {
  marks = [];
  counter = 0;
  played = undefined;
  audio = document.createElement("audio");
  audio.src = SILENT_WAV;
  audio.preload = "auto";
  document.body.append(audio);
  listenFirst();
});

afterEach(async () => {
  if (launched !== undefined) await Effect.runPromise(Fiber.interrupt(launched));
  launched = undefined;
  container?.remove();
  container = undefined;
  audio?.pause();
  audio?.remove();
  audio = undefined;
  for (const each of undo.splice(0).reverse()) each();
});

describe("a tap that plays", () => {
  test("under the entry's microtask Scheduler, the Command runs in the tap's own task", async () => {
    watchPostTask();
    const element = mountRoot((into) => BrowserHost.mount(Plays, {}, into), "microtask");
    await expect.poll(() => element.querySelector("button")).not.toBeNull();

    await tapUntilHeard(buttonIn(element, "Play"));

    expect(markOf("untrusted click")).toBeUndefined();
    // The body before the new task's message: inside the click's task, and
    // with no task of `HtmlScheduler`'s posted for it.
    expect(marksAfterClick()).toEqual(["click", "body", "dispatched", "channel"]);
    expect(markOf("body")?.active).toBe(true);
    await expect.poll(() => played).toBeDefined();
    // NOTE: Chromium's own autoplay policy, with the activation the click
    // gave: what a phone answers is the check on an iPhone.
    expect(played).toBe("resolved");
  });

  test("under BrowserHost's own HtmlScheduler, the Command runs in a task after the tap's", async () => {
    watchPostTask();
    const element = mountRoot((into) => BrowserHost.mount(Plays, {}, into), "html");
    await expect.poll(() => element.querySelector("button")).not.toBeNull();

    await tapUntilHeard(buttonIn(element, "Play"));

    // `HtmlScheduler` posts a task for the Command (`scheduler.postTask`,
    // `html/HtmlScheduler.ts:205-217`), and the body runs there, after the
    // message posted at the start of the click.
    expect(marksAfterClick()).toEqual(["click", "postTask", "dispatched", "channel", "body"]);
    // Still active: Chromium's transient activation outlives the task, which
    // a phone's does not count on.
    expect(markOf("body")?.active).toBe(true);
  });

  test("under the microtask Scheduler, a transition asked in the same update does not move the Command out of the tap", async () => {
    watchTransitions();
    const element = mountRoot(
      (into) => BrowserHost.mount(PlaysWithTransition, {}, into),
      "microtask",
    );
    await expect.poll(() => element.querySelector("button")).not.toBeNull();

    await tapUntilHeard(buttonIn(element, "Play"));
    await expect.poll(() => markOf("transition updates")).toBeDefined();

    // The flush starts the transition inside the tap, and the transition
    // holds it: its update, the drawing of the new state, comes in a later
    // task, after the channel's message. The Command is issued by `send`,
    // before the flush (`kernel.ts:598-645`), and its body still runs in the
    // tap, in a microtask after the transition was started.
    expect(marksAfterClick()).toEqual([
      "click",
      "transition starts",
      "body",
      "dispatched",
      "channel",
      "transition updates",
    ]);
    expect(markOf("body")?.active).toBe(true);
    expect(buttonIn(element, "Play").dataset["taps"]).toBe("1");
  });

  test("a child's key press while the shell's transition is held waits for it, out of the press", async () => {
    // The shell's own transition, its update held for 400 ms: the player's
    // control is pressed while the shell is dirty and holding.
    //
    // NOTE: with the keys, since a pointer cannot reach the control then.
    // Playwright's click waited for the transition to end before it pressed
    // (it found the point taken by something else until then), as a finger's
    // tap lands on the document's element while a transition runs.
    watchTransitions(400);
    const element = mountRoot((into) => BrowserHost.mount(ShellOverPlayer, {}, into), "microtask");
    await expect.poll(() => element.querySelector("button")).not.toBeNull();

    await userEvent.click(buttonIn(element, "Open"));
    await expect.poll(() => markOf("transition starts")).toBeDefined();
    marks = [];
    buttonIn(element, "Play").focus();
    await userEvent.keyboard("{Enter}");
    await expect
      .poll(() => markOf("body") !== undefined && markOf("channel") !== undefined)
      .toBe(true);

    const order = marksAfterClick();
    // NOTE: a message to a component under a dirty ancestor waits while a
    // transition holds (`transitionRun.ts:33-39`, `kernel.ts:603-606`), and
    // is sent again in a later task once the transition's update has run
    // (`resume`, `drain`, `defer`): the Command's body, and the sound with
    // it, comes out of the tap. The root's own messages never wait, having
    // no ancestor.
    expect(order.indexOf("channel")).toBeLessThan(order.indexOf("transition updates"));
    expect(order.indexOf("transition updates")).toBeLessThan(order.indexOf("body"));
  });
});
