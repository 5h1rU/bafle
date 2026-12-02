import * as Layer from "effect/Layer";
import { AlbumDetail } from "./AlbumDetail.ts";
import { ArtistDetail } from "./ArtistDetail.ts";
import { CatalogCheck } from "./CatalogCheck.ts";
import { CatalogSearch } from "./CatalogSearch.ts";
import { GenreDetail } from "./GenreDetail.ts";
import { GenreList } from "./GenreList.ts";
import { HomeFeed } from "./HomeFeed.ts";
import { NewMusic } from "./NewMusic.ts";
import { PlaylistDetail } from "./PlaylistDetail.ts";
import { StationDetail } from "./StationDetail.ts";
import { StationList } from "./StationList.ts";
import { TrackDetail } from "./TrackDetail.ts";

/**
 * Every read of the catalog, one query each, over the Api's client
 * (`ListenerApi.Client`), which is all they need.
 *
 * NOTE: a domain Layer, so it is provided by the component that owns its
 * lifetime, with `Component.provide` (the shell, step 11), and never by the
 * entry, which provides the client (`CatalogConnection` in `entry.ts`):
 * `effect/ai-docs/src/90_ui/02_composition/LLMS.md`, "Organizing an Effect UI
 * app". Provided around a mount's Effect instead, its fetchers would be
 * closed as soon as the mount returns (spike 5g).
 */
export const CatalogQueries = Layer.mergeAll(
  HomeFeed.layer,
  NewMusic.layer,
  GenreList.layer,
  StationList.layer,
  CatalogSearch.layer,
  TrackDetail.layer,
  AlbumDetail.layer,
  ArtistDetail.layer,
  PlaylistDetail.layer,
  GenreDetail.layer,
  StationDetail.layer,
  CatalogCheck.layer,
);
