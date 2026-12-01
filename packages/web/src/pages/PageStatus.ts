import { Component } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import { Said } from "../components/Feedback.ts";
import { AlbumDetail } from "../queries/AlbumDetail.ts";
import { ArtistDetail } from "../queries/ArtistDetail.ts";
import { GenreDetail } from "../queries/GenreDetail.ts";
import { PlaylistDetail } from "../queries/PlaylistDetail.ts";
import { StationDetail } from "../queries/StationDetail.ts";
import { TrackDetail } from "../queries/TrackDetail.ts";
import { AppRoute } from "../routes.ts";
import * as Album from "./AlbumPage.ts";
import * as Artist from "./ArtistPage.ts";
import * as Genre from "./GenrePage.ts";
import * as Playlist from "./PlaylistPage.ts";
import * as Station from "./StationPage.ts";
import * as Track from "./TrackPage.ts";
import { SPOKEN } from "../words/LanguageProvider.ts";
import { wordsOf } from "../words/words.ts";

// WHAT IS SAID OF THE PAGE ON SCREEN

// Said to assistive technology, which sees neither the record turning nor
// the swap. The shell says what there is to say (`pageStatus` in `App.ts`),
// but that a page of one thing is on screen: it is said by the thing's own
// title, as the document is titled (`titleOnScreen` in `detail.ts`), and the
// shell keeps nothing of what the catalog said. So this watches that page's
// query beside the page itself.
//
// NOTE: one place for all of it, whatever it says: it is in the document
// before there is anything to say, so that what it says is heard as a change.

const PageStatusProps = Schema.Struct({
  /** What is said, but for a page of one thing that is shown: the page's kind is named here. */
  words: Schema.String,
  /** The page of one thing that is shown and held, if it is one: it is named after the thing. */
  shown: Schema.NullOr(AppRoute),
});

const PageStatusNoDeps = Html.component({
  name: "PageStatus",
  props: PageStatusProps,
  model: Schema.Struct({}),
  message: Schema.Never,
  // NOTE: the entry of the page shown, and none for any other kind.
  queries: {
    track: {
      query: TrackDetail,
      args: ({ props: { shown } }) => (shown?._tag === "Track" ? shown.params : undefined),
    },
    album: {
      query: AlbumDetail,
      args: ({ props: { shown } }) => (shown?._tag === "Album" ? shown.params : undefined),
    },
    artist: {
      query: ArtistDetail,
      args: ({ props: { shown } }) => (shown?._tag === "Artist" ? shown.params : undefined),
    },
    playlist: {
      query: PlaylistDetail,
      args: ({ props: { shown } }) => (shown?._tag === "Playlist" ? shown.params : undefined),
    },
    genre: {
      query: GenreDetail,
      args: ({ props: { shown } }) => (shown?._tag === "Genre" ? shown.params : undefined),
    },
    station: {
      query: StationDetail,
      args: ({ props: { shown } }) => (shown?._tag === "Station" ? shown.params : undefined),
    },
  },
  reads: { language: SPOKEN },
  restore: false,
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) => {
    const { queries } = h;
    const { shown, words: said } = h.props;
    const words = wordsOf(h.reads.language);
    if (shown === null) return Said(h, said);
    const title = AppRoute.matchOrElse(
      shown,
      {
        Track: () => Track.titleOf(words, queries.track),
        Album: () => Album.titleOf(words, queries.album),
        Artist: () => Artist.titleOf(words, queries.artist),
        Playlist: () => Playlist.titleOf(words, queries.playlist),
        Genre: () => Genre.titleOf(words, queries.genre),
        Station: () => Station.titleOf(words, queries.station),
      },
      () => undefined,
    );
    return Said(h, title === undefined ? said : words.status.showing(title));
  },
});

/** What is said of the page on screen, with the queries its title is read from. */
export const PageStatus = PageStatusNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      TrackDetail.layer,
      AlbumDetail.layer,
      ArtistDetail.layer,
      PlaylistDetail.layer,
      GenreDetail.layer,
      StationDetail.layer,
    ),
  ),
);
