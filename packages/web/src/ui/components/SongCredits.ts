import type { ArtistSummary } from "@bafle/domain/Catalog/Artist";
import type { Track } from "@bafle/domain/Catalog/Track";
import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import * as Array from "effect/Array";
import * as DateTime from "effect/DateTime";
import { pipe } from "effect/Function";
import * as Option from "effect/Option";
import { formatDuration } from "../../view/time.ts";
import { Artwork } from "./Artwork.ts";

// WHAT THE CATALOG KNOWS OF A SONG

// Who is credited on a song, and the facts the catalog has of it: on the
// song's own page, and on the face of its details in the expanded player.
// The Foldkit app's (`creditsView` in `src/page/track.ts`).

const ArtistLine = <M>(h: Html.H<M>, artist: ArtistSummary) =>
  h.li
    .key(artist.id)
    .class("flex items-center gap-3")
    .children(
      h.div.class("w-10 shrink-0").children(
        Artwork(h, {
          maybeArtwork: Option.fromNullishOr(artist.picture),
          shape: "Round",
          size: "small",
        }),
      ),
      h.span.class("min-w-0 truncate font-medium").children(artist.name),
    );

/** One thing the catalog knows about a track, under the word that says what it is. */
type Fact<M> = Readonly<{ term: string; detail: View.Content<M> | string }>;

/** A release date as people write it: `March 12, 2001`. Nothing for a date the catalog garbled. */
const releaseDay = <M>(h: Html.H<M>, releaseDate: string): Option.Option<View.Content<M>> =>
  pipe(
    DateTime.make(releaseDate),
    Option.map(DateTime.formatUtc({ locale: "en-US", dateStyle: "long" })),
    Option.map((written) => h.time.attr("datetime", releaseDate).children(written)),
  );

/** Only what the catalog knows: a fact it lacks is left out, not shown as a blank. */
const factsOf = <M>(h: Html.H<M>, track: Track): ReadonlyArray<Fact<M>> =>
  Array.getSomes([
    Option.some<Fact<M>>({ term: "Length", detail: formatDuration(track.durationSeconds) }),
    pipe(
      Option.fromNullishOr(track.releaseDate),
      Option.flatMap((releaseDate) => releaseDay(h, releaseDate)),
      Option.map((day): Fact<M> => ({ term: "Released", detail: day })),
    ),
    pipe(
      Option.fromNullishOr(track.trackNumber),
      Option.map((trackNumber): Fact<M> => ({
        term: "On the album",
        detail: `Track ${trackNumber}`,
      })),
    ),
  ]);

const FactLine = <M>(h: Html.H<M>, fact: Fact<M>) =>
  h.div
    .key(fact.term)
    .class("flex gap-4")
    .children(
      h.dt.class("w-28 shrink-0 text-muted").children(fact.term),
      h.dd.class("tabular-nums").children(fact.detail),
    );

/** Who is credited on the track, and what the catalog knows of it. */
export const SongCredits = <M>(h: Html.H<M>, track: Track) => [
  h.ul
    .attrs({ role: "list", "aria-label": "Artists" })
    .class("mt-6 flex flex-col gap-3")
    .children(track.artists.map((artist) => ArtistLine(h, artist))),
  h.dl
    .class("mt-8 flex flex-col gap-2 text-sm")
    .children(factsOf(h, track).map((fact) => FactLine(h, fact))),
];
