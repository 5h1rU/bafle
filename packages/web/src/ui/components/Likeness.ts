import type { Artwork } from "@bafle/domain/Catalog/Artwork";
import type { Html } from "@effect/ui/html";
import type * as Option from "effect/Option";
import { likenessStyle as likenessOf } from "../../view/likeness.ts";

// A PICTURE'S LIKENESS

// The ThumbHash the catalog sent with a picture, drawn as a small blurred
// image that the picture's box shows as its ground until the picture covers
// it (navigation rule 10). How it is drawn is the Foldkit app's own pure
// module (`src/view/likeness.ts`, which imports no Foldkit), used where it
// stands; what is here is that ground as a style a builder takes.

/**
 * What a picture's box takes from its likeness: the blurred image as its
 * ground, if there is one. `.style()` replaces the style a builder had, so a
 * box that also travels takes this merged into its flight's style.
 */
export const likenessStyle = (maybeArtwork: Option.Option<Artwork>): Html.Style => {
  const { backgroundImage, backgroundSize, backgroundPosition } = likenessOf(maybeArtwork);
  return { backgroundImage, backgroundSize, backgroundPosition };
};
