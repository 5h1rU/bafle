import { ArtistId } from "@bafle/domain/Catalog/Artist";
import { Artist } from "@bafle/domain/Catalog/FullArtist";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Query } from "effect/ui";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { CatalogError } from "../catalog/CatalogError.ts";
import { asking } from "./asking.ts";

/**
 * One artist in full, with their top tracks and albums (the catalog's
 * `ArtistDetail`), or `Option.none()` when the catalog does not have it
 * (navigation rule 7).
 *
 * NOTE: never stale by age, and kept while nothing watches it
 * (`"Infinity"`): the app asks it again itself, by invalidating it, when the
 * page takes the screen again (navigation rule 4).
 */
export class ArtistDetail extends Query.Service<ArtistDetail>()("catalog/ArtistDetail", {
  args: { artistId: ArtistId },
  success: Schema.OptionFromNullOr(Artist),
  error: CatalogError,
  staleTime: "Infinity",
  idleTimeToLive: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenerApi.Client;
      return ({ artistId }) =>
        asking(() =>
          client.ArtistDetail({ artistId }).pipe(
            Effect.asSome,
            Effect.catchTag("ArtistNotFound", () => Effect.succeedNone),
          ),
        );
    }),
  );
}
