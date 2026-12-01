import type { Html } from "@effect/ui/html";
import type { CatalogError } from "../catalog/CatalogError.ts";
import type { Words } from "../words/words.ts";

// WHAT IS SAID OF WHAT WENT WRONG

/** Why the catalog could not be asked, in the listener's words. */
export const reason = (words: Words, error: CatalogError): string => words.failure[error._tag];

/**
 * Words for whoever cannot see what changed: said politely when they change,
 * without being seen and without taking the focus. The place is in the
 * document whether or not there is anything to say, so that what is said is
 * heard as a change.
 */
export const Said = <M>(h: Html.H<M>, words: string) =>
  h.p.attr("role", "status").class("sr-only").children(words);
