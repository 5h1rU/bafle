import * as Layer from "effect/Layer";
import * as Scheduler from "effect/Scheduler";

/**
 * The scheduler Commands and Subscriptions run on: a microtask of the task
 * that issued them.
 *
 * NOTE: an ordinary Command yields before its body runs
 * (`@effect/ui/src/internal/fork.ts:39-51`), and `BrowserHost`'s own
 * `HtmlScheduler` runs it in a new task (`html/HtmlScheduler.ts:202-239`),
 * out of the tap that issued it, where a phone refuses sound (playback rule
 * 5). `BrowserHost` takes the caller's Scheduler when there is one in the
 * mount's context (`html/BrowserHost.ts:611-617`, a raw lookup), so this one,
 * provided around the mount, runs the body in a microtask of the tap's own
 * task (`EFFECT_UI_MIGRATION.md`, answer 4).
 */
export const MicrotaskScheduler = Layer.succeed(
  Scheduler.Scheduler,
  new Scheduler.MixedScheduler("async", (run) => {
    let pending = true;
    queueMicrotask(() => {
      if (pending) run();
    });
    return () => {
      pending = false;
    };
  }),
);
