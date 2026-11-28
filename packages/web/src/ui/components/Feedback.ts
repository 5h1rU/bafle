import type { Html } from "@effect/ui/html";
import * as Match from "effect/Match";
import type { CatalogError } from "../catalog/CatalogError.ts";

// WHAT IS SAID OF WHAT WENT WRONG

// The Foldkit app's (`reason` and `saidView` in `src/view/feedback.ts`),
// with the same words.

/** Why the catalog could not be asked, in the listener's words. */
export const reason = (error: CatalogError): string =>
  Match.value(error).pipe(
    Match.tag("CatalogUnavailable", () => "The music catalog is not answering right now."),
    Match.tag("Unreachable", () => "Bafle could not be reached. Check your connection."),
    Match.exhaustive,
  );

/**
 * Words for whoever cannot see what changed: said politely when they change,
 * without being seen and without taking the focus. The place is in the
 * document whether or not there is anything to say, so that what is said is
 * heard as a change.
 */
export const Said = <M>(h: Html.H<M>, words: string) =>
  h.p.attr("role", "status").class("sr-only").children(words);
