import * as Schema from "effect/Schema";

/** Whether one part of the catalog works right now. */
export const PartHealth = Schema.Literals(["Working", "Down"]);
export type PartHealth = typeof PartHealth.Type;

/**
 * Whether the catalog works right now, part by part, in Bafle's words: a
 * provider can answer what it is asked and still have no sound to play, or
 * no pictures to draw, since each comes from a place of its own. It names no
 * provider: what is down is the catalog's, and never Bafle's.
 */
export const CatalogHealth = Schema.Struct({
  /** Whether the catalog answers what it is asked: its lists, its pages, its searches. */
  answers: PartHealth,
  /** Whether a track's sound can be played from where the catalog says it is. */
  sound: PartHealth,
  /** Whether the pictures the catalog names can be drawn. */
  pictures: PartHealth,
});
export type CatalogHealth = typeof CatalogHealth.Type;
