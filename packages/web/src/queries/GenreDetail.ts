import { GenreId } from "@bafle/domain/Catalog/Genre";
import { Genre } from "@bafle/domain/Catalog/FullGenre";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Query } from "effect/ui";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { CatalogError } from "../catalog/CatalogError.ts";
import { asking } from "./asking.ts";

/**
 * One genre in full, with what is played most in it (the catalog's
 * `GenreDetail`), or `Option.none()` when the catalog does not have it
 * (navigation rule 7).
 *
 * NOTE: never stale by age, and kept while nothing watches it
 * (`"Infinity"`): the app asks it again itself, by invalidating it, when the
 * page takes the screen again (navigation rule 4).
 */
export class GenreDetail extends Query.Service<GenreDetail>()("catalog/GenreDetail", {
  args: { genreId: GenreId },
  success: Schema.OptionFromNullOr(Genre),
  error: CatalogError,
  staleTime: "Infinity",
  idleTimeToLive: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenerApi.Client;
      return ({ genreId }) =>
        asking(() =>
          client.GenreDetail({ genreId }).pipe(
            Effect.asSome,
            Effect.catchTag("GenreNotFound", () => Effect.succeedNone),
          ),
        );
    }),
  );
}
