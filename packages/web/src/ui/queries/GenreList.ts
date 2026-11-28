import { GenreList as Read } from "@bafle/domain/Catalog/GenreList.query";
import { MusicGenres } from "@bafle/domain/Catalog/MusicCatalog.external";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Query } from "@effect/ui";
import * as Effect from "effect/Effect";
import { CatalogError } from "../catalog/CatalogError.ts";
import { askingList } from "./asking.ts";

/**
 * Every genre the catalog files music under, for Genres (the catalog's
 * `GenreList`).
 *
 * NOTE: never stale by age, and kept while nothing watches it
 * (`"Infinity"`): the app asks it again itself, by invalidating it, when the
 * page takes the screen again (navigation rule 4).
 */
export class GenreList extends Query.Service<GenreList>()("catalog/GenreList", {
  success: MusicGenres,
  error: CatalogError,
  staleTime: "Infinity",
  idleTimeToLive: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenerApi.Client;
      return () => askingList(Read, () => client.GenreList({}));
    }),
  );
}
