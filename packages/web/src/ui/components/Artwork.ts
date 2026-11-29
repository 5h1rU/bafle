import type { Artwork as CatalogArtwork } from "@bafle/domain/Catalog/Artwork";
import type { TrackId } from "@bafle/domain/Catalog/Track";
import type { Html } from "@effect/ui/html";
import * as Option from "effect/Option";
import type { Presence, TileKind } from "../view/layout.ts";
import { NoteIcon } from "./Icon.ts";
import { likenessStyle } from "./Likeness.ts";

// ARTWORK

// A picture in its box, and what a kind's picture travels as: the Foldkit
// app's (`src/view/artwork.ts`), with its class lists whole.
//
// NOTE: the rule that gives a picture its name only while its flight is
// under way (`artworkFlightRules` there) is written by the host as the
// flight starts (`viewTransitions.ts`).

export type ArtworkShape = "Square" | "Round";

/** Which of a picture's renditions to load: a list row's thumbnail or a shelf's tile. */
export type ArtworkSize = keyof Pick<CatalogArtwork, "small" | "medium">;

/**
 * When a picture is asked of the network. Most wait until the listener is
 * near them: a page has far more pictures than a screen shows. The few a page
 * opens with are asked for at once and ahead of the rest, since a picture
 * that waits to learn it is on screen is the last thing of the page to arrive.
 */
// NOTE: the pictures a page opens with are ready before it is drawn: the
// reply for the page was held until they were loaded and decoded
// (`firstPicturesOf`). They are drawn in the same frame as the page, decoded
// as they are drawn, which costs nothing for a picture already decoded; drawn
// apart from it, they would come a frame or more after the page, as an empty
// box that fills.
export type PictureLoading = "AtOnce" | "WhenNear";

// NOTE: how a picture loads is written before its address, so that a lazy
// picture is never asked for before it is known to be lazy.
const PICTURE_LOADINGS: Readonly<Record<PictureLoading, Readonly<Record<string, string>>>> = {
  AtOnce: { loading: "eager", fetchpriority: "high", decoding: "sync" },
  WhenNear: { loading: "lazy", decoding: "async" },
};

const Picture = <M>(h: Html.H<M>, url: string, loading: PictureLoading) =>
  h.img
    .attrs(PICTURE_LOADINGS[loading])
    .attr("src", url)
    // The title sits beside every picture, so the picture itself says nothing new.
    .attr("alt", "")
    .class("size-full object-cover");

/** Stands where a picture would be when the catalog has none. */
export const MissingPicture = <M>(h: Html.H<M>) =>
  h.div
    .class("flex size-full items-center justify-center text-muted")
    .children(NoteIcon(h, "size-2/5"));

const ARTWORK_CLASSES: Readonly<Record<ArtworkShape, string>> = {
  Square: "aspect-square overflow-hidden bg-tile rounded-lg",
  Round: "aspect-square overflow-hidden bg-tile rounded-full",
};

/**
 * A picture in a box that has its final size before the picture arrives: a
 * fixed ratio over a neutral fill, so nothing around it moves when it loads.
 * Without a picture the box holds a placeholder mark instead.
 */
export const Artwork = <M>(
  h: Html.H<M>,
  options: Readonly<{
    maybeArtwork: Option.Option<CatalogArtwork>;
    shape: ArtworkShape;
    size: ArtworkSize;
    loading?: PictureLoading | undefined;
  }>,
) =>
  h.div
    .class(ARTWORK_CLASSES[options.shape])
    .style(likenessStyle(options.maybeArtwork))
    .children(
      Option.match(options.maybeArtwork, {
        onNone: () => MissingPicture(h),
        onSome: (artwork) => Picture(h, artwork[options.size], options.loading ?? "WhenNear"),
      }),
    );

/**
 * The veil over a picture that has words over its foot (an album's head, the
 * card of the artist a search found): a piece of its own over the picture,
 * clear at the top and the night under the words.
 */
export const VEIL_CLASS = "after:pointer-events-none after:absolute after:inset-0 after:bg-veil";

/**
 * A picture at the size of a page's head, in a box that is never empty: the
 * small rendition, which the row or the tile the listener came from has
 * already loaded, is drawn at once, with no wait for the network or for
 * decoding, and the larger one is drawn over it when it arrives.
 */
const Renditions = <M>(h: Html.H<M>, artwork: CatalogArtwork, size: "medium" | "large") => [
  h.img
    .attr("decoding", "sync")
    .attr("src", artwork.small)
    .attr("alt", "")
    .class("absolute inset-0 size-full object-cover"),
  h.img
    .attrs({ decoding: "async", fetchpriority: "high" })
    .attr("src", artwork[size])
    .attr("alt", "")
    .class("absolute inset-0 size-full object-cover"),
];

/** What a picture's box carries to travel: its name in a view transition, and the class its flight is timed by. */
export type FlightStyle = Readonly<{ viewTransitionName?: string; viewTransitionClass?: string }>;

const NO_FLIGHT: FlightStyle = {};

/** The data attribute a picture that travels is found by, during its flight only (`view/pageTransitions.css`). */
export const flightOf = (flight: FlightStyle): string | undefined => flight.viewTransitionName;

/**
 * The style of a picture's box that travels: its name in a view transition,
 * when it has one, and its likeness as its ground, in one style.
 */
const pictureBoxStyle = (
  flight: FlightStyle,
  maybeArtwork: Option.Option<CatalogArtwork>,
): Html.Style => ({
  ...(flight.viewTransitionName === undefined ? NO_FLIGHT : flight),
  ...likenessStyle(maybeArtwork),
});

/**
 * The picture at the head of a page. The page is reached from a row, which
 * has loaded the small rendition, or from a tile, which has loaded the
 * medium one. A cached thumbnail fills the box while the final picture decodes.
 */
const HeadPicture = <M>(
  h: Html.H<M>,
  options: Readonly<{
    boxClass: string;
    flight: FlightStyle;
    maybeArtwork: Option.Option<CatalogArtwork>;
    size: "medium" | "large";
  }>,
) =>
  h.div
    .class("catalog-art overflow-hidden bg-tile", options.boxClass)
    .attr("data-flight", flightOf(options.flight))
    .style(pictureBoxStyle(options.flight, options.maybeArtwork))
    .children(
      Option.match(options.maybeArtwork, {
        onNone: () => [MissingPicture(h)],
        onSome: (artwork) => Renditions(h, artwork, options.size),
      }),
    );

/**
 * The cover at the head of an album's page. It does not travel by itself:
 * the head it lies in does, with the title over it (`albumHeadFlight`).
 */
export const AlbumCover = <M>(h: Html.H<M>, maybeArtwork: Option.Option<CatalogArtwork>) =>
  HeadPicture(h, {
    boxClass: "album-cover absolute inset-0 size-full",
    flight: NO_FLIGHT,
    maybeArtwork,
    size: "large",
  });

/**
 * What makes the head of an album's page the piece that travels to and from
 * the album's tile on a shelf: the cover with the title and the facts over
 * it, as one picture. Were the cover to travel alone, it would land bare and
 * the words would appear over it afterwards, a step behind; in one picture
 * they grow out of the tile together and shrink back into it together. The
 * head carries it as its `data-flight` (`flightOf`) and its style.
 */
// NOTE: the head also carries the class `catalog-art`, which is what keeps
// the name off outside a flight (view/pageTransitions.css).
export const albumHeadFlight = (albumId: string, presence: Presence): FlightStyle =>
  pictureFlightStyle("Album", albumId, presence);

const HEAD_PICTURE_CLASSES: Readonly<Record<Exclude<TileKind, "Album">, string>> = {
  Artist: "relative aspect-square rounded-full",
  Playlist: "relative aspect-square rounded-xl",
  Genre: "relative aspect-square rounded-xl",
  Station: "relative aspect-square rounded-xl",
};

/**
 * The picture at the head of the page of one thing, which arrives from the
 * thing's tile: in the tile's shape, round for an artist and square for the
 * rest, in a box that has its size before the picture arrives. Kept behind
 * the list it was opened from, it gives its name up to the tile there: two
 * pieces by one name end a view transition before it starts. (The Foldkit
 * app's keeps it, so a thing chosen again from its tile did not travel.)
 */
export const ThingHeadPicture = <M>(
  h: Html.H<M>,
  options: Readonly<{
    kind: Exclude<TileKind, "Album">;
    id: string;
    presence: Presence;
    maybeArtwork: Option.Option<CatalogArtwork>;
  }>,
) =>
  HeadPicture(h, {
    boxClass: HEAD_PICTURE_CLASSES[options.kind],
    flight: pictureFlightStyle(options.kind, options.id, options.presence),
    maybeArtwork: options.maybeArtwork,
    size: "medium",
  });

/**
 * One of the catalog's ids as part of a CSS name. The ids are opaque, so
 * every character outside the plainest set is spelled by its code.
 */
const ident = (id: string): string =>
  id.replace(/[^A-Za-z0-9-]/g, (character) => `_${character.charCodeAt(0).toString(16)}_`);

/**
 * The name a track's cover travels under in a view transition. One element
 * carries it at a time: the player's while the track is the one it holds,
 * else the one on the page on screen.
 */
export const coverTransitionName = (trackId: TrackId): string => `track-cover-${ident(trackId)}`;

/** What a view transition is called when a track is put in the player, its cover on its way to the island. */
export const CHOOSE_TRACK = "choose-track";

/**
 * Said with `CHOOSE_TRACK` when the track is the first the listener plays:
 * until then there is no island, and it is seen to come, rising into its
 * place, where any later track finds it standing.
 */
export const ISLAND_APPEARS = "island-appears";

/**
 * What a kind's picture travels as between its tile and the head of its
 * page: what its name in a view transition starts with, and the class the
 * style sheet times its flight by.
 */
// NOTE: a genre's picture and a station's travel exactly as a playlist's
// does, a square tile to a square head, so they travel in its class: the
// style sheet times that one flight once, and the three can never drift apart.
const FLIGHTS: Readonly<Record<TileKind, Readonly<{ name: string; flightClass: string }>>> = {
  Album: { name: "album-cover", flightClass: "album-cover" },
  Artist: { name: "artist-picture", flightClass: "artist-picture" },
  Playlist: { name: "playlist-picture", flightClass: "playlist-picture" },
  Genre: { name: "genre-picture", flightClass: "playlist-picture" },
  Station: { name: "station-picture", flightClass: "playlist-picture" },
};

/**
 * The name a thing's picture travels under in a view transition: from its
 * tile on a shelf to the head of its page, and back. One element carries it
 * at a time, the one on the page on screen.
 */
export const pictureFlightName = (kind: TileKind, id: string): string =>
  `${FLIGHTS[kind].name}-${ident(id)}`;

/** What makes a thing's picture one element to a view transition, on the page on screen only. */
export const pictureFlightStyle = (kind: TileKind, id: string, presence: Presence): FlightStyle =>
  presence === "OnScreen"
    ? {
        viewTransitionName: pictureFlightName(kind, id),
        viewTransitionClass: FLIGHTS[kind].flightClass,
      }
    : NO_FLIGHT;

/** Where a track's cover is, for a page that draws it. */
export type CoverPlace = Readonly<{ presence: Presence; isInPlayer: boolean }>;

/**
 * What makes a track's cover one element to a view transition, so the
 * browser moves it between its row and its page, or its row and the player,
 * instead of fading one out and the other in. The name must be on one element
 * at a time: the page on screen gives it, pages kept behind it do not, and
 * neither does any page for the track the player holds, whose cover has
 * travelled there.
 */
export const coverTransitionStyle = (
  trackId: TrackId,
  { presence, isInPlayer }: CoverPlace,
): FlightStyle =>
  presence === "OnScreen" && !isInPlayer
    ? {
        viewTransitionName: coverTransitionName(trackId),
        viewTransitionClass: "track-cover",
      }
    : NO_FLIGHT;

/**
 * A track's cover at the size of its page. The row the listener came from
 * has already loaded the small rendition, so that one is drawn at once, with
 * no wait for the network or for decoding; the large one is drawn over it
 * when it arrives. The box never stands empty and nothing flashes in.
 */
export const Cover = <M>(
  h: Html.H<M>,
  options: Readonly<{
    trackId: TrackId;
    maybeArtwork: Option.Option<CatalogArtwork>;
    isInPlayer: boolean;
  }>,
) => {
  const flight = coverTransitionStyle(options.trackId, {
    presence: "OnScreen",
    isInPlayer: options.isInPlayer,
  });
  return h.div
    .class("catalog-art relative aspect-square overflow-hidden rounded-2xl bg-tile")
    .attr("data-flight", flightOf(flight))
    .style(pictureBoxStyle(flight, options.maybeArtwork))
    .children(
      Option.match(options.maybeArtwork, {
        onNone: () => [MissingPicture(h)],
        onSome: (artwork) => Renditions(h, artwork, "large"),
      }),
    );
};
