import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { channel } from "./streams.ts";

// MEDIA SESSION

// The system's own controls for a player, a lock screen's, a headset's or a
// keyboard's (playback rule 14), and what the system is told is playing. The
// Foldkit app reaches `navigator.mediaSession` by hand (`mediaKeys` in
// `src/player/subscription.ts`, `PublishNowPlaying` in
// `src/player/command.ts`); here it is a service, a Subscription's source
// and a Command's.

/** A key of the system's controls. */
export const MediaKey = Schema.Literals(["Play", "Pause", "Next", "Previous"]);
export type MediaKey = typeof MediaKey.Type;

/** What one of the system's controls said: a key pressed, or its bar for the sound moved to a place. */
export type MediaAction =
  | Readonly<{ _tag: "PressedMediaKey"; key: MediaKey }>
  | Readonly<{ _tag: "MovedMediaPosition"; positionSeconds: number }>;

export const MediaAction = {
  pressed: (key: MediaKey): MediaAction => ({ _tag: "PressedMediaKey", key }),
  movedTo: (positionSeconds: number): MediaAction => ({
    _tag: "MovedMediaPosition",
    positionSeconds,
  }),
};

/** What is playing, as the system shows it. */
export type NowPlaying = Readonly<{
  title: string;
  artist: string;
  album: string;
  maybeArtworkUrl: Option.Option<string>;
}>;

export class MediaSession extends Context.Service<
  MediaSession,
  {
    /**
     * What the system's controls say, for as long as the stream runs: the
     * controls are handed to the system as it starts and taken back as it
     * ends. Where the sound is, how long it is and whether it sounds are not
     * told to the system: with nothing said, a browser reads them off the
     * audio element, which is the engine's and the only thing that knows.
     */
    readonly actions: Stream.Stream<MediaAction>;
    /** Tells the system what is playing. A browser that cannot be told is told nothing, and that is no failure. */
    readonly publish: (nowPlaying: NowPlaying) => Effect.Effect<void>;
  }
>()("bafle/MediaSession") {}

/**
 * The system's own controls, and what each says. Its bar for the sound says
 * where it was moved to; a browser that hands over no place has said nothing.
 */
export const MEDIA_ACTIONS: ReadonlyArray<
  readonly [
    action: MediaSessionAction,
    said: (details: MediaSessionActionDetails) => Option.Option<MediaAction>,
  ]
> = [
  ["play", () => Option.some(MediaAction.pressed("Play"))],
  ["pause", () => Option.some(MediaAction.pressed("Pause"))],
  ["nexttrack", () => Option.some(MediaAction.pressed("Next"))],
  ["previoustrack", () => Option.some(MediaAction.pressed("Previous"))],
  ["seekto", ({ seekTime }) => Option.map(Option.fromNullishOr(seekTime), MediaAction.movedTo)],
];

// THE BROWSER

const hasMediaSession = (): boolean => "mediaSession" in navigator;

// NOTE: each control is handed over by itself. A browser that does not know
// one of them refuses it by throwing, and the others are still to be heard.
const hear = (
  action: MediaSessionAction,
  handler: MediaSessionActionHandler | null,
): Effect.Effect<void> =>
  Effect.ignore(Effect.try(() => navigator.mediaSession.setActionHandler(action, handler)));

/** The Media Session of the page's own `navigator`, looked up each time it is used. A browser without one hands over nothing and is told nothing. */
export const browser: typeof MediaSession.Service = {
  actions: Stream.callback<MediaAction>((queue) =>
    Effect.acquireRelease(
      Effect.when(
        Effect.forEach(
          MEDIA_ACTIONS,
          ([action, said]) =>
            hear(action, (details) => {
              const maybeAction = said(details);
              if (Option.isSome(maybeAction)) {
                Queue.offerUnsafe(queue, maybeAction.value);
              }
            }),
          { discard: true },
        ),
        Effect.sync(hasMediaSession),
      ),
      () =>
        Effect.when(
          Effect.forEach(MEDIA_ACTIONS, ([action]) => hear(action, null), { discard: true }),
          Effect.sync(hasMediaSession),
        ),
    ).pipe(Effect.flatMap(() => Effect.never)),
  ),
  publish: ({ title, artist, album, maybeArtworkUrl }) =>
    Effect.try(() => {
      if (hasMediaSession() && typeof MediaMetadata !== "undefined") {
        navigator.mediaSession.metadata = new MediaMetadata({
          title,
          artist,
          album,
          artwork: Option.match(maybeArtworkUrl, {
            onNone: () => [],
            onSome: (src) => [{ src }],
          }),
        });
      }
    }).pipe(Effect.ignore),
};

export const layer: Layer.Layer<MediaSession> = Layer.succeed(MediaSession, browser);

// THE FAKE

/** A system whose controls a test presses, and that remembers what it was told. */
export interface MediaSessionFake {
  readonly layer: Layer.Layer<MediaSession>;
  /** What the system was told is playing, in order. */
  readonly published: ReadonlyArray<NowPlaying>;
  /**
   * One of the system's controls is used: heard if the app is listening to
   * them (`actions` is running), and lost if not, as a browser with no
   * handler does nothing. Says whether it was heard.
   */
  readonly use: (action: MediaAction) => boolean;
  /** Whether the controls are the app's: `actions` is running. */
  readonly isListening: () => boolean;
}

export const makeFake = (): MediaSessionFake => {
  const published: Array<NowPlaying> = [];
  const actions = channel<MediaAction>();
  return {
    layer: Layer.succeed(MediaSession, {
      actions: actions.stream,
      publish: (nowPlaying) => Effect.sync(() => void published.push(nowPlaying)),
    }),
    published,
    use: actions.push,
    isListening: () => actions.listening() > 0,
  };
};
