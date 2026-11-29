import { TrackId } from "@bafle/domain/Catalog/Track";
import { Component, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import * as Schema from "effect/Schema";
import { PageData } from "../components/Page.ts";
import { SongCredits } from "../components/SongCredits.ts";
import { askedUnlessRefusedAt } from "../pages/detail.ts";
import { Refusal, shownResult } from "../pages/section.ts";
import { TrackDetail } from "../queries/TrackDetail.ts";

// THE SONG'S DETAILS, IN THE EXPANDED PLAYER

// What the catalog knows of the track in the player, on a face of the sheet:
// the Foldkit app's (`expandedDetailView` in `src/page/track.ts`). The player
// never waits for it: it shows the track from what the queue holds, and this
// fills in when the catalog answers, fails in its own place with a way to try
// again, or says the catalog has no more to say.

const SongDetailsProps = Schema.Struct({
  trackId: TrackId,
  /** Why the catalog could not be asked for the track, while it holds nothing and is not asked again. */
  refusal: Refusal,
});

const SongDetailsMessage = UiSchema.TaggedEnum({ ClickedTryAgain: {} });

export const SongDetailsEvents = UiSchema.TaggedEnum({
  /** The catalog could not be asked, and the listener pressed "Try again". */
  RequestedTryAgain: {},
});

const BLOCK_CLASS = "animate-pulse bg-tile motion-reduce:animate-none";

/** Lines the size of the detail to come: an album, two artists, three facts. */
const Placeholder = <M>(h: Html.H<M>) =>
  h.div
    .attr("aria-hidden", "true")
    .children(
      h.div.class(BLOCK_CLASS, "h-5 w-2/5 rounded"),
      h.div.class(BLOCK_CLASS, "mt-6 h-10 w-3/5 rounded-full"),
      h.div.class(BLOCK_CLASS, "mt-8 h-4 w-40 rounded"),
      h.div.class(BLOCK_CLASS, "mt-3 h-4 w-52 rounded"),
    );

export const SongDetailsNoDeps = Html.component({
  name: "SongDetails",
  props: SongDetailsProps,
  model: Schema.Struct({}),
  message: SongDetailsMessage,
  events: SongDetailsEvents,
  queries: {
    track: {
      query: TrackDetail,
      args: ({ props }) => askedUnlessRefusedAt(props.refusal, { trackId: props.trackId }),
    },
  },
  restore: false,
}).make({
  init: () => ({}),
  update: {
    ClickedTryAgain: ($) => $.emit(SongDetailsEvents.RequestedTryAgain()),
  },
  view: (h) => {
    const result = shownResult(h.queries.track, h.props.refusal);
    return h.div.attr("aria-busy", AsyncResult.isWaiting(result) ? "true" : "false").children(
      PageData(h, {
        result,
        what: "The song's details",
        place: "Face",
        placeholder: () => Placeholder(h),
        content: Option.match({
          onNone: () =>
            h.p
              .class("text-sm text-muted")
              .children("The catalog has nothing more about this song."),
          onSome: (found) =>
            h.div.children(
              h.p.class("text-lg text-muted").children(found.album.title),
              SongCredits(h, found),
            ),
        }),
        onTryAgain: SongDetailsMessage.ClickedTryAgain(),
      }),
    );
  },
});

/** The song's details, with the query they watch. */
export const SongDetails = SongDetailsNoDeps.pipe(Component.provide(TrackDetail.layer));
