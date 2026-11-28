import { StationList as Read } from "@bafle/domain/Catalog/StationList.query";
import { RadioStations } from "@bafle/domain/Catalog/MusicCatalog.external";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Query } from "@effect/ui";
import * as Effect from "effect/Effect";
import { CatalogError } from "../catalog/CatalogError.ts";
import { askingList } from "./asking.ts";

/**
 * The catalog's stations under their genres, for Radio (the catalog's
 * `StationList`).
 *
 * NOTE: never stale by age, and kept while nothing watches it
 * (`"Infinity"`): the app asks it again itself, by invalidating it, when the
 * page takes the screen again (navigation rule 4).
 */
export class StationList extends Query.Service<StationList>()("catalog/StationList", {
  success: RadioStations,
  error: CatalogError,
  staleTime: "Infinity",
  idleTimeToLive: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenerApi.Client;
      return () => askingList(Read, () => client.StationList({}));
    }),
  );
}
