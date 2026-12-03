import { StationId } from "@bafle/domain/Catalog/Station";
import { Station } from "@bafle/domain/Catalog/FullStation";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Query } from "effect/ui";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { CatalogError } from "../catalog/CatalogError.ts";
import { asking } from "./asking.ts";

/**
 * One station in full, with the songs it plays now (the catalog's
 * `StationDetail`), or `Option.none()` when the catalog does not have it
 * (navigation rule 7).
 *
 * NOTE: never stale by age, kept while nothing watches it (`"Infinity"`),
 * and never invalidated: the catalog deals a station's songs afresh each
 * time it is asked, so a station is dealt once for as long as the app is
 * loaded (navigation rule 4), and Back finds the list the listener left
 * (rule 9).
 */
export class StationDetail extends Query.Service<StationDetail>()("catalog/StationDetail", {
  args: { stationId: StationId },
  success: Schema.OptionFromNullOr(Station),
  error: CatalogError,
  staleTime: "Infinity",
  idleTimeToLive: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenerApi.Client;
      return ({ stationId }) =>
        asking(() =>
          client.StationDetail({ stationId }).pipe(
            Effect.asSome,
            Effect.catchTag("StationNotFound", () => Effect.succeedNone),
          ),
        );
    }),
  );
}
