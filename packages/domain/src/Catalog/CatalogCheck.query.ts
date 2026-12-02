import * as Domain from "@alchemy.run/domain";
import * as Effect from "effect/Effect";
import { CatalogHealth } from "./CatalogHealth.ts";
import { MusicCatalog } from "./MusicCatalog.external.ts";

/**
 * Whether the catalog works right now, part by part. It never fails: a
 * catalog that cannot be asked is a catalog that does not answer, and says so.
 */
export class CatalogCheck extends Domain.Query(
  "CatalogCheck",
  { success: CatalogHealth },
  {
    description:
      "Whether the music catalog works right now: whether it answers, whether its sound plays, whether its pictures come.",
  },
) {}

/** Asks the catalog. Anyone may read it. */
export const CatalogCheckLive = CatalogCheck.toLayer(
  Effect.gen(function* () {
    const catalog = yield* MusicCatalog;
    return () => catalog.health();
  }),
);
