import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import * as Schema from "effect/Schema";

/**
 * Everything on the way to the catalog that kept it from answering: no
 * connection, a server that answered with something that is no reply, a
 * reply that never came (`REPLY_TIMEOUT` in `queries/asking.ts`), a refusal
 * the catalog does not declare, or a client that broke.
 */
export class Unreachable extends Schema.TaggedError<Unreachable>()("Unreachable", {
  /** Set when the reply never came: whoever joined the call late may have time left (`OpenPage`). */
  outOfTime: Schema.optionalKey(Schema.Boolean),
}) {}

/**
 * What a catalog read fails with: the catalog's own refusal
 * (`CatalogUnavailable`, which every read declares), kept as the catalog sent
 * it, or `Unreachable` for everything else. Asking again can work in both
 * cases, so the app treats them alike and only words them apart.
 *
 * NOTE: that the catalog has no such track, album, artist, playlist, genre
 * or station is no failure: a detail read answers it as `Option.none()`
 * (each detail query's `Effect.catchTag`, as
 * `queries/asking.ts` says). A Failure in the query cache is
 * always stale and would be asked again on every watch
 * (`effect/src/ui/Query.ts:5387-5393`), and that a thing is missing is a
 * final answer (navigation rule 7).
 */
export const CatalogError = Schema.Union([CatalogUnavailable, Unreachable]);
export type CatalogError = typeof CatalogError.Type;
