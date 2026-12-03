import { PlaylistId } from "@bafle/domain/Catalog/Playlist";
import { Playlist } from "@bafle/domain/Catalog/FullPlaylist";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Query } from "effect/ui";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { CatalogError } from "../catalog/CatalogError.ts";
import { asking } from "./asking.ts";

/**
 * One playlist in full, with its tracks (the catalog's `PlaylistDetail`), or
 * `Option.none()` when the catalog does not have it (navigation rule 7).
 *
 * NOTE: never stale by age, and kept while nothing watches it
 * (`"Infinity"`): the app asks it again itself, by invalidating it, when the
 * page takes the screen again (navigation rule 4).
 */
export class PlaylistDetail extends Query.Service<PlaylistDetail>()("catalog/PlaylistDetail", {
  args: { playlistId: PlaylistId },
  success: Schema.OptionFromNullOr(Playlist),
  error: CatalogError,
  staleTime: "Infinity",
  idleTimeToLive: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenerApi.Client;
      return ({ playlistId }) =>
        asking(() =>
          client.PlaylistDetail({ playlistId }).pipe(
            Effect.asSome,
            Effect.catchTag("PlaylistNotFound", () => Effect.succeedNone),
          ),
        );
    }),
  );
}
