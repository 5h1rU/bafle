import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

// What the services' Layers build their streams from: the document's events,
// for the browser's, and a channel a test pushes into, for the fakes'.

/**
 * The dispatches of an event on a target that `filterMap` keeps, from the
 * moment the stream starts until it ends: the listener is added as it starts
 * and taken away as it ends. The target is looked up as the stream starts.
 *
 * NOTE: as the Foldkit app's `Dom.streamFromEventFilterMap`
 * (`foldkit/dist/dom/streamFromEvent.js`), which the Effect UI app does not
 * import: `filterMap` runs inside the browser's dispatch, so what it reads of
 * the document is what stood as the event was fired.
 */
export const fromEvent = <A>(
  target: () => EventTarget,
  type: string,
  options: AddEventListenerOptions,
  filterMap: (event: Event) => Option.Option<A>,
): Stream.Stream<A> =>
  Stream.callback<A>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const on = target();
        const listener = (event: Event): void => {
          const maybeValue = filterMap(event);
          if (Option.isSome(maybeValue)) {
            Queue.offerUnsafe(queue, maybeValue.value);
          }
        };
        on.addEventListener(type, listener, options);
        return () => on.removeEventListener(type, listener, options);
      }),
      (stop) => Effect.sync(stop),
    ).pipe(Effect.flatMap(() => Effect.never)),
  );

/** Values a test pushes, heard by every stream of it that is running as they are pushed. */
export interface Channel<A> {
  /** What is pushed from the moment it starts until it ends. */
  readonly stream: Stream.Stream<A>;
  /** Tells every running stream, and says whether any was running to hear it. */
  readonly push: (value: A) => boolean;
  /** How many of its streams are running. */
  readonly listening: () => number;
}

/**
 * A channel. `first`, when given, is what each stream says as it starts,
 * before anything pushed after it: where things stand.
 */
export const channel = <A>(first?: () => A): Channel<A> => {
  const listeners = new Set<(value: A) => void>();
  return {
    stream: Stream.callback<A>((queue) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          const listener = (value: A): void => {
            Queue.offerUnsafe(queue, value);
          };
          listeners.add(listener);
          if (first !== undefined) listener(first());
          return listener;
        }),
        (listener) => Effect.sync(() => listeners.delete(listener)),
      ).pipe(Effect.flatMap(() => Effect.never)),
    ),
    push: (value) => {
      listeners.forEach((listener) => listener(value));
      return listeners.size > 0;
    },
    listening: () => listeners.size,
  };
};
