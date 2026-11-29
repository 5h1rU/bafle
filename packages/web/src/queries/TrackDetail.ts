import { Track, TrackId } from "@bafle/domain/Catalog/Track";
import { TrackDetail as Read } from "@bafle/domain/Catalog/TrackDetail.query";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Query } from "@effect/ui";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { CatalogError } from "../catalog/CatalogError.ts";
import { askingDetail } from "./asking.ts";

/**
 * One track in full, for its page and the player (the catalog's
 * `TrackDetail`), or `Option.none()` when the catalog does not have it
 * (navigation rule 7).
 *
 * NOTE: never stale by age, and kept while nothing watches it
 * (`"Infinity"`): the app asks it again itself, by invalidating it, when the
 * page takes the screen again (navigation rule 4).
 */
export class TrackDetail extends Query.Service<TrackDetail>()("catalog/TrackDetail", {
  args: { trackId: TrackId },
  success: Schema.OptionFromNullOr(Track),
  error: CatalogError,
  staleTime: "Infinity",
  idleTimeToLive: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenerApi.Client;
      return ({ trackId }) => askingDetail(Read, () => client.TrackDetail({ trackId }));
    }),
  );
}
