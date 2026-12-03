import { AlbumId } from "@bafle/domain/Catalog/Album";
import { Album } from "@bafle/domain/Catalog/FullAlbum";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Query } from "effect/ui";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { CatalogError } from "../catalog/CatalogError.ts";
import { asking } from "./asking.ts";

/**
 * One album in full, with its tracks (the catalog's `AlbumDetail`), or
 * `Option.none()` when the catalog does not have it (navigation rule 7).
 *
 * NOTE: never stale by age, and kept while nothing watches it
 * (`"Infinity"`): the app asks it again itself, by invalidating it, when the
 * page takes the screen again (navigation rule 4).
 */
export class AlbumDetail extends Query.Service<AlbumDetail>()("catalog/AlbumDetail", {
  args: { albumId: AlbumId },
  success: Schema.OptionFromNullOr(Album),
  error: CatalogError,
  staleTime: "Infinity",
  idleTimeToLive: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenerApi.Client;
      return ({ albumId }) =>
        asking(() =>
          client.AlbumDetail({ albumId }).pipe(
            Effect.asSome,
            Effect.catchTag("AlbumNotFound", () => Effect.succeedNone),
          ),
        );
    }),
  );
}
