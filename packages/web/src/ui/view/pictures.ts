import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import { pipe } from "effect/Function";
import { asWait } from "../../timing.ts";

// THE PICTURES A PAGE OPENS WITH

// The wait for them (navigation rule 1): the Foldkit app's (`PICTURE_WAIT`
// and `preparePictures` in `src/command.ts`), written again since that module
// is the Foldkit app's Commands.

/**
 * How long a reply is held back for the pictures its page opens with. A
 * picture that takes longer is drawn when it comes, as any other picture.
 */
export const PICTURE_WAIT = Duration.millis(300);

/** How the wait for a page's first pictures ended: with all of them ready, or with its time up. */
type PicturesWait = "Ready" | "RanOut";

/** One picture, loaded and decoded, so that drawing it is only painting it. */
const decodePicture = (url: string): Promise<void> => {
  const image = new Image();
  image.src = url;
  // NOTE: a picture that fails to load is no reason to hold the page: it
  // will be drawn as a failed picture is, wherever the page puts it.
  return typeof image.decode === "function"
    ? image.decode().catch(() => undefined)
    : Promise.resolve();
};

/**
 * The pictures are ready, or the wait is over. The page then takes the
 * screen with them already painted: a picture newly put in the document is
 * otherwise drawn as an empty box for a frame or more while it decodes, even
 * when its bytes are already here.
 */
// NOTE: the wait is measured (`asWait`), with how it ended: `PICTURE_WAIT`
// is a guess at what a phone needs, and how often it runs out is what says
// whether the guess is a good one.
export const preparePictures = (urls: ReadonlyArray<string>): Effect.Effect<void> =>
  urls.length === 0
    ? Effect.void
    : pipe(
        Effect.promise(() => Promise.all(urls.map(decodePicture))),
        Effect.as<PicturesWait>("Ready"),
        Effect.timeoutOrElse({
          duration: PICTURE_WAIT,
          orElse: () => Effect.succeed<PicturesWait>("RanOut"),
        }),
        Effect.flatMap((ended) => Effect.annotateCurrentSpan({ pictures: urls.length, ended })),
        asWait("pictures"),
      );
