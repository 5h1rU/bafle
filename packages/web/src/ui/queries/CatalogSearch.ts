import { CatalogSearch as Read } from "@bafle/domain/Catalog/CatalogSearch.query";
import { SearchResults } from "@bafle/domain/Catalog/MusicCatalog.external";
import { ListenerApi } from "@bafle/domain/ListenerApi.api";
import { Query } from "@effect/ui";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { CatalogError } from "../catalog/CatalogError.ts";
import { askingList } from "./asking.ts";

/**
 * What a search found, with the term it was found for: while a newer term is
 * typed, Search still shows what the last one found, and has to tell the two
 * apart (the Foldkit app's `SearchAnswer`, `src/model.ts`).
 */
export const SearchAnswer = Schema.Struct({ term: Schema.String, results: SearchResults });
export type SearchAnswer = typeof SearchAnswer.Type;

/**
 * What the catalog finds for a term, for Search (the catalog's
 * `CatalogSearch`), one entry for each term it is asked with. Search asks it
 * with the term as the Foldkit app does, trimmed and never blank
 * (`searchedTerm` in `src/route.ts`), so that `daft` and ` daft ` are one
 * entry; the query itself takes the term as given.
 *
 * NOTE: never stale by age, and kept while nothing watches it
 * (`"Infinity"`), so that a term searched for before shows its results at
 * once, typed again or gone back to, with no wait for the typing pause
 * (`@effect/ui/src/internal/queryRun.ts:391-427`, spike 5g): the app asks
 * it again itself behind them, by invalidating it once the typing pause is
 * over (navigation rule 8).
 */
export class CatalogSearch extends Query.Service<CatalogSearch>()("catalog/CatalogSearch", {
  args: { term: Schema.String },
  success: SearchAnswer,
  error: CatalogError,
  staleTime: "Infinity",
  idleTimeToLive: "Infinity",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* ListenerApi.Client;
      return ({ term }) =>
        Effect.map(
          askingList(Read, () => client.CatalogSearch({ term })),
          (results): SearchAnswer => ({ term, results }),
        );
    }),
  );
}
