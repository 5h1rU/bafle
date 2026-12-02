import * as Layer from "effect/Layer";
import * as Scheduler from "effect/Scheduler";

/**
 * The scheduler Commands and Subscriptions run on: a microtask of the task
 * that issued them.
 *
 * NOTE: the snapshot of Effect UI this app was first written on ran a
 * Command's body in a new task of `BrowserHost`'s own `HtmlScheduler`, out of
 * the tap that issued it, where a phone refuses sound (playback rule 5). This
 * one, provided around the mount, ran it in a microtask of the tap's own task
 * (`EFFECT_UI_MIGRATION.md`, answer 4). Effect UI in effect 4.2.0 starts a
 * Command's body in the listener itself, whatever the Scheduler
 * (`effect/src/ui/Command.ts:40-49`; spike 5c, `test/spikes/soundInTheTap.test.ts`).
 * This one stays for what else runs on it: a Subscription's stream. Under
 * `HtmlScheduler` the shell is told where a move through the history landed
 * (`Landed`) a task after the Router, not a microtask, and
 * `test/browserDrawn.play.test.ts` fails on it now and then.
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
