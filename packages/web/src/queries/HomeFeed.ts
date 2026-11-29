import { HomeFeed as Read } from "@bafle/domain/Catalog/HomeFeed.query";
import { FeaturedMusic } from "@bafle/domain/Catalog/MusicCatalog.external";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Query } from "@effect/ui";
import * as Effect from "effect/Effect";
import { CatalogError } from "../catalog/CatalogError.ts";
import { askingList } from "./asking.ts";

/**
 * What Home recommends today: albums, playlists and artists (the catalog's
 * `HomeFeed`).
 *
 * NOTE: never stale by age, and kept while nothing watches it
 * (`"Infinity"`): the app asks it again itself, by invalidating it, when the
 * page takes the screen again (navigation rule 4).
 */
export class HomeFeed extends Query.Service<HomeFeed>()("catalog/HomeFeed", {
  success: FeaturedMusic,
  error: CatalogError,
  staleTime: "Infinity",
  idleTimeToLive: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenerApi.Client;
      return () => askingList(Read, () => client.HomeFeed({}));
    }),
  );
}
