import { CatalogCheck as Read } from "@bafle/domain/Catalog/CatalogCheck.query";
import { CatalogHealth } from "@bafle/domain/Catalog/CatalogHealth";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Query } from "effect/ui";
import * as Effect from "effect/Effect";
import { CatalogError } from "../catalog/CatalogError.ts";
import { askingList } from "./asking.ts";

/** How often the catalog is checked again while something of it is down, until it all works. */
export const CHECKED_EVERY = "1 minute";

/**
 * Whether the catalog works right now, part by part (the catalog's
 * `CatalogCheck`). The shell watches it only once something the catalog
 * gives has failed, and only until it all works again.
 *
 * NOTE: stale at once, so that a watch that starts again asks again; asked
 * again every minute while it is watched (`refetchInterval`), so the notice
 * goes by itself when the catalog is back.
 */
export class CatalogCheck extends Query.Service<CatalogCheck>()("catalog/CatalogCheck", {
  success: CatalogHealth,
  error: CatalogError,
  staleTime: 0,
  refetchInterval: CHECKED_EVERY,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenerApi.Client;
      return () => askingList(Read, () => client.CatalogCheck({}));
    }),
  );
}
