import { CatalogUnavailable } from "@bafle/domain/Catalog/CatalogUnavailable.rejection";
import * as Cause from "effect/Cause";
import { AsyncResult } from "effect/reactivity";
import * as Schema from "effect/Schema";
import { type CatalogError, Unreachable } from "../catalog/CatalogError.ts";
import type { TileState } from "../components/Tile.ts";
import { type AppRoute, addressOf } from "../routes.ts";
import { Presence } from "../view/layout.ts";

// WHAT THE SECTIONS SHARE

// Home, New, Genres and Radio are each a component that watches its own
// query entry, and each is told the same by the shell: whether it is on
// screen, which of its tiles' pages is on its way or could not be asked,
// and whether the catalog could not be asked for the section itself.

/** Why the catalog could not be asked for a section that holds nothing: the shell's word for it. */
export const Refusal = Schema.NullOr(Schema.Literals(["CatalogUnavailable", "Unreachable"]));
export type Refusal = typeof Refusal.Type;

/** What every section is told by the shell. */
export const SECTION_PROPS = {
  presence: Presence,
  /** The address of the page a tile chose that is on its way, while it is. */
  opening: Schema.NullOr(Schema.String),
  /** The address of the page a tile chose that could not be asked. */
  failed: Schema.NullOr(Schema.String),
  /** Why the catalog could not be asked for the section, while it holds nothing and is not asked again. */
  refusal: Refusal,
} as const;

/** Where the page a tile leads to stands, by its address: on its way, failed to be asked, or at rest. */
export const tileStateOf =
  (opening: string | null, failed: string | null) =>
  (route: AppRoute): TileState => {
    const address = addressOf(route);
    if (address === opening) return "Opening";
    return address === failed ? "Failed" : "Resting";
  };

/**
 * The args of a section's query: none to watch while the shell says the
 * catalog could not be asked for it.
 *
 * NOTE: a failure in the query cache is always stale, and a watch that
 * starts on one asks the catalog again (`@effect/ui/src/Query.ts:5282-5288`).
 * A section chosen from the navigation whose ask failed takes the screen
 * with its failure (navigation rule 6), and is written into the document
 * only then: watching from there would ask again behind the failure, with
 * the placeholders on screen in its place. So the query waits, and the
 * failure is the shell's, until the listener tries again.
 */
export const askedUnlessRefused = ({
  props,
}: {
  readonly props: { readonly refusal: Refusal };
}): {} | undefined => (props.refusal === null ? {} : undefined);

const errorOf = (refusal: NonNullable<Refusal>): CatalogError =>
  refusal === "Unreachable" ? new Unreachable() : new CatalogUnavailable();

/** What a section shows: what its query holds, or the failure the shell says while the query waits. */
export const shownResult = <A>(
  result: AsyncResult.AsyncResult<A, CatalogError>,
  refusal: Refusal,
): AsyncResult.AsyncResult<A, CatalogError> =>
  refusal === null ? result : AsyncResult.failure(Cause.fail(errorOf(refusal)));

/** What every section is told by the shell, as values. */
export type SectionProps = Schema.Struct.Type<typeof SECTION_PROPS>;
