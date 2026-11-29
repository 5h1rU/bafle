import type { TrackSummary } from "@bafle/domain/Catalog/Track";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

// WHAT A TRACK'S ROW HAS TO SHOW OF THE PLAYER

// The Foldkit app's (`playableSource`, `isPlayable`, `TrackStatus` and
// `QueuePlace` in `src/player/model.ts`), with the same values. They are
// the rows' and the pages' as much as the player's (`player/session.ts`),
// so they stand here, apart from what the player holds.

/**
 * What the engine is given to sound a track: whatever the catalog offers for
 * it, or nothing. This is the one place the new app reads the catalog's
 * field; everything else speaks of a source (playback rule 8).
 */
export const playableSource = (track: TrackSummary): Option.Option<string> =>
  Option.fromNullishOr(track.previewUrl);

export const isPlayable = (track: TrackSummary): boolean => Option.isSome(playableSource(track));

/**
 * What a track's row, or its page, has to show of the player. Plain words,
 * so that a list is drawn again when one of its tracks changes state and not
 * on every second of progress.
 */
export const TrackStatus = Schema.Literals([
  "Elsewhere",
  "Chosen",
  "Starting",
  "Sounding",
  "Waiting",
  "Paused",
  "Stopped",
  "Failed",
]);
export type TrackStatus = typeof TrackStatus.Type;

/** Whether the player holds the track: chosen, sounding or not. */
export const isInPlayer = (status: TrackStatus): boolean => status !== "Elsewhere";

/** Where in the queue a track is put: right after the current one, or after all the rest. */
export const QueuePlace = Schema.Literals(["Next", "Last"]);
export type QueuePlace = typeof QueuePlace.Type;
