import { NewMusic as Read } from "@bafle/domain/Catalog/NewMusic.query";
import { TrendingMusic } from "@bafle/domain/Catalog/MusicCatalog.external";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Query } from "@effect/ui";
import * as Effect from "effect/Effect";
import { CatalogError } from "../catalog/CatalogError.ts";
import { askingList } from "./asking.ts";

/**
 * What New lists: the tracks and albums played most right now (the catalog's
 * `NewMusic`).
 *
 * NOTE: never stale by age, and kept while nothing watches it
 * (`"Infinity"`): the app asks it again itself, by invalidating it, when the
 * page takes the screen again (navigation rule 4).
 */
export class NewMusic extends Query.Service<NewMusic>()("catalog/NewMusic", {
  success: TrendingMusic,
  error: CatalogError,
  staleTime: "Infinity",
  idleTimeToLive: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenerApi.Client;
      return () => askingList(Read, () => client.NewMusic({}));
    }),
  );
}
