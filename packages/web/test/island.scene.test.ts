import { describe, expect, it } from "@effect/vitest";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { NewPageNoDeps } from "../src/pages/NewPage.ts";
import { ROWS_AT_REST } from "../src/pages/rows.ts";
import { Island, IslandEvents } from "../src/player/Island.ts";
import { PlayerProvider, PlayerProviderMessage } from "../src/player/PlayerProvider.ts";
import {
  type Light,
  Playback,
  Seek,
  type Session,
  queueFrom,
  statusOf,
} from "../src/player/session.ts";
import { DrawFigure, FollowPress, PaceLight } from "../src/player/islandMounts.ts";
import { PullOnPress } from "../src/player/controls.ts";
import type { Screen } from "../src/screen.ts";
import { AppRoute } from "../src/routes.ts";
import { explicitTrack, silentTrack, track, trending } from "./catalogFixtures.ts";

// THE ISLAND AND ITS ROW, AS SCENES

// What the island and the row of its track show of each state of playing
// (playback rules 2 and 6), what the island's controls say to the player, and
// what its light does (11). The desktop's island, and the island among the
// pages, are played (`player.play.test.ts`).

const session = (playback: Playback, trackId = track.id): Session => ({
  ...Option.getOrThrow(queueFrom([track, explicitTrack], trackId)),
  playback,
  maybeDurationSeconds: Option.some(30),
});

type IslandProps = Readonly<{
  session: Session;
  light: Light;
  screen: Screen;
  isQueueOpen: boolean;
  isPageOpening: boolean;
  isUnderSheet: boolean;
}>;

const islandProps = (held: Session, light: Light = "Travelling"): IslandProps => ({
  session: held,
  light,
  screen: "Compact",
  isQueueOpen: false,
  isPageOpening: false,
  isUnderSheet: false,
});

/**
 * The island drawn, with what measures and draws its figure, hears its presses
 * and paces its light started, and each step that is drawn ready to pull its glyph.
 */
const drawn = (props: IslandProps) =>
  Effect.map(HtmlScene.make(Island, props), (s) => {
    const placed = s
      .expectMount(DrawFigure())
      .expectMount(FollowPress())
      .expectMount(PaceLight({ light: props.light }));
    return (
      props.screen === "Desktop" ? placed.expectMount(PullOnPress({ way: "Previous" })) : placed
    ).expectMount(PullOnPress({ way: "Next" }));
  });

const main = Locator.inside(Locator.tag("section"), Locator.attr("data-glyph"));
const said = HtmlLocator.role("status");

/** Each state of playing: what the main control offers and draws, what is said aloud, and the few words it shows. */
const STATES: ReadonlyArray<{
  playback: Playback;
  control: string;
  glyph: string;
  busy?: true;
  said: string;
  notice?: string;
}> = [
  // Asked for, with nothing claimed of the sound: not a word is said.
  { playback: Playback.Acknowledged(), control: "Pause", glyph: "pause-wished", said: "" },
  {
    playback: Playback.Starting(),
    control: "Pause",
    glyph: "pause-wished",
    busy: true,
    said: `Loading ${track.title}`,
  },
  {
    playback: Playback.Recovering(),
    control: "Pause",
    glyph: "pause-wished",
    busy: true,
    said: `Loading ${track.title}`,
  },
  {
    playback: Playback.Sounding(),
    control: "Pause",
    glyph: "pause",
    said: `Now playing: ${track.title} by Daft Punk`,
  },
  {
    playback: Playback.Waiting(),
    control: "Pause",
    glyph: "pause",
    said: `Waiting for more of ${track.title}`,
  },
  {
    playback: Playback.Paused(),
    control: "Play",
    glyph: "play",
    said: `Paused: ${track.title}`,
  },
  {
    playback: Playback.Stopped({ cause: "Refused" }),
    control: "Play",
    glyph: "play",
    said: `Your browser did not let ${track.title} start. Press play.`,
    notice: "Press play to start",
  },
  {
    playback: Playback.Stopped({ cause: "Interrupted" }),
    control: "Play",
    glyph: "play",
    said: `${track.title} was stopped. Press play to go on.`,
    notice: "Stopped. Press play",
  },
  {
    playback: Playback.Failed(),
    control: "Try again",
    glyph: "retry",
    said: `${track.title} could not be played.`,
    notice: "Could not be played",
  },
];

describe("the island says what the engine has said, and each way of not sounding differently", () => {
  it.effect.each(STATES)(
    "$playback._tag: $control",
    ({ busy, control, glyph, notice, playback, said: aloud }) =>
      Effect.gen(function* () {
        const s = yield* drawn(islandProps(session(playback)));
        s.expect(HtmlLocator.role("button", { name: new RegExp(`^${control}`) }))
          .toHaveAttributes({
            "data-playback": playback._tag,
            "aria-busy": busy === true ? "true" : "false",
          })
          .expect(main)
          .toHaveAttributes({ "data-glyph": glyph })
          .expect(said)
          .toHaveText(aloud);
        // What shows that it is loading is drawn in the control's own button, round its disc, and nowhere else.
        if (busy === true) {
          s.expect(
            Locator.inside(
              HtmlLocator.role("button", { name: new RegExp(`^${control}`) }),
              Locator.attr("data-activity"),
            ),
          ).toHaveAttributes({ "data-activity": "starting" });
        }
        // A few words stand where the artist was only when a control alone cannot explain it.
        if (notice === undefined) s.expect(Locator.attr("data-notice")).toBeAbsent();
        else s.expect(Locator.attr("data-notice")).toHaveText(notice);
      }),
  );

  it.effect("a second of progress is said no more than once", () =>
    Effect.gen(function* () {
      const held = session(Playback.Sounding());
      const s = yield* drawn(islandProps(held));
      const before = Locator.textOf(s.get(said));
      s.props(islandProps({ ...held, positionSeconds: 13 }));
      expect(Locator.textOf(s.get(said))).toBe(before);
    }),
  );
});

describe("the island's row, on the list its track was played from", () => {
  it.effect.each(STATES)("$playback._tag", ({ playback }) =>
    Effect.gen(function* () {
      const status = statusOf(playback);
      const s = yield* HtmlScene.make(NewPageNoDeps, {
        presence: "OnScreen",
        opening: null,
        failed: null,
        refusal: null,
        rows: ROWS_AT_REST,
      });
      const play = (trackId: string) =>
        Locator.inside(Locator.attr("data-track", trackId), Locator.attr("data-row-play"));
      s.shared(PlayerProvider, {
        playingTrackId: track.id,
        playingStatus: status,
        canQueue: true,
      }).loaded("trending", { ...trending, tracks: [track, explicitTrack, silentTrack] });

      // The row is the way to stop the track once it has sounded.
      const stops = status === "Sounding" || status === "Waiting";
      s.expect(play(track.id))
        .toHaveAttributes({
          "aria-current": "true",
          "aria-busy": status === "Starting" ? "true" : "false",
        })
        .expect(play(track.id))
        .toHaveAccessibleName(`${stops ? "Pause" : "Play"}: ${track.title} by Daft Punk, 3:44`)
        // Only its own row is marked, and it is no taller for what it says.
        .expect(play(explicitTrack.id))
        .toHaveAttribute("aria-current", false)
        .expect(play(explicitTrack.id))
        .toHaveAccessibleName("Play: Technologic, explicit, by Daft Punk, 4:05");
      const mark = Locator.inside(
        Locator.attr("data-track", track.id),
        Locator.attr("data-now-playing"),
      );
      if (status === "Chosen") s.expect(mark).toBeAbsent();
      else s.expect(mark).toHaveAttributes({ "data-now-playing": status });
      if (status === "Failed") {
        s.expect(Locator.text("This song could not be played.")).toHaveAttributes({
          role: "status",
        });
      }
      // A song with nothing to play says so where its length would be, and is no control.
      s.expect(play(silentTrack.id))
        .toBeAbsent()
        .expect(
          Locator.inside(Locator.attr("data-track", silentTrack.id), Locator.attr("data-silent")),
        )
        .toHaveText("No audio");
    }),
  );
});

describe("the island's controls", () => {
  it.effect("are a labelled region's, name their track, and tell the player", () =>
    Effect.gen(function* () {
      const s = yield* drawn(islandProps(session(Playback.Sounding())));
      s.expect(Locator.tag("section"))
        .toHaveAccessibleName("Player")
        // Previous and the progress are the expanded player's on a compact screen.
        .expect(HtmlLocator.role("button", { name: /^Previous track/ }))
        .toBeAbsent()
        .expect(HtmlLocator.role("slider"))
        .toBeAbsent()
        // Next stands in the tail, the piece the figure measures.
        .click(
          Locator.inside(
            Locator.attr("data-island-tail"),
            HtmlLocator.role("button", { name: "Next track: Technologic" }),
          ),
        )
        .sent(PlayerProvider, PlayerProviderMessage.RequestedNext())
        .click(HtmlLocator.role("button", { name: /^Pause/ }))
        .sent(PlayerProvider, PlayerProviderMessage.RequestedPause())
        .click(HtmlLocator.role("link", { name: `Open the player: ${track.title} by Daft Punk` }))
        .emitted(
          IslandEvents.RequestedPage({
            route: AppRoute.Track({ params: { trackId: track.id } }),
          }),
        );
    }),
  );

  it.effect("Next is not to be pressed after the last track, nor Previous before the first", () =>
    Effect.gen(function* () {
      const last = yield* drawn(islandProps(session(Playback.Sounding(), explicitTrack.id)));
      last
        .expect(HtmlLocator.role("button", { name: "Next track" }))
        .toHaveAttributes({ "aria-disabled": "true" });

      const first = yield* drawn({
        ...islandProps(session(Playback.Sounding())),
        screen: "Desktop",
      });
      first
        .expect(HtmlLocator.role("button", { name: "Previous track" }))
        .toHaveAttributes({ "aria-disabled": "true" });
    }),
  );
});

describe("the island's light", () => {
  it.effect.each<Light>(["Dark", "Travelling", "Resting"])("says %s on the one figure", (light) =>
    Effect.gen(function* () {
      const s = yield* drawn(islandProps(session(Playback.Acknowledged()), light));
      s.expect(Locator.attr("data-island-lights"))
        .toHaveCount(1)
        .expect(Locator.attr("data-light"))
        .toHaveAttributes({ "data-light": light });
      // Every path of the figure and of the light is one the outline is written to.
      const paths = s.all(Locator.inside(Locator.attr("data-island-layer"), Locator.tag("path")));
      const outlined = s.all(
        Locator.inside(Locator.attr("data-island-layer"), Locator.attr("data-island-outline")),
      );
      expect(paths.length).toBeGreaterThan(0);
      expect(outlined.length).toBe(paths.length);
    }),
  );
});

describe("the progress of the sound, on a desktop's island (playback rule 2)", () => {
  const bar = HtmlLocator.role("slider");
  const played = Locator.attr("data-played");
  const thumb = Locator.attr("data-index", "0");

  const at = (fields: Partial<Session>) =>
    drawn({
      ...islandProps({
        ...session(Playback.Sounding()),
        positionSeconds: 13.5,
        bufferedSeconds: 20,
        ...fields,
      }),
      screen: "Desktop",
    });

  it.effect(
    "is drawn where the engine says, to the fraction, and told in whole seconds of its length",
    () =>
      Effect.gen(function* () {
        const s = yield* at({});
        s.expect(played)
          .toHaveStyle({ transform: `scaleX(${13.5 / 30})` })
          .expect(Locator.attr("data-buffered"))
          .toHaveStyle({ transform: `scaleX(${20 / 30})` })
          .expect(bar)
          // The length is the engine's, and no other.
          .toHaveAttributes({
            "aria-valuenow": "13",
            max: "30",
            "aria-valuetext": "0:13 of 0:30",
          })
          .expect(Locator.attr("data-elapsed"))
          .toHaveText("0:13")
          // Both times are counted from the same second.
          .expect(Locator.attr("data-remaining"))
          .toHaveText("−0:17");
        // It travels to each place in a little longer than the places are
        // apart, and its thumb with it.
        for (const piece of [played, thumb]) {
          expect(s.get(piece)).toHaveProperty(
            "attrs.class",
            expect.stringContaining("motion-safe:duration-[350ms]"),
          );
        }

        const ended = yield* at({ positionSeconds: 30 });
        ended
          .expect(played)
          .toHaveStyle({ transform: "scaleX(1)" })
          .expect(bar)
          .toHaveAttributes({ "aria-valuenow": "30" });
      }),
  );

  it.effect("stands at once where the listener wants it, said as a wish", () =>
    Effect.gen(function* () {
      const s = yield* at({ seek: Seek.Seeking({ targetSeconds: 21 }) });
      s.expect(Locator.attr("data-seek"))
        .toHaveAttributes({ "data-seek": "Seeking" })
        .expect(played)
        .toHaveStyle({ transform: `scaleX(${21 / 30})` })
        .expect(Locator.attr("data-elapsed"))
        .toHaveAttributes({ "data-elapsed": "wish" });
      for (const piece of [played, thumb]) {
        expect(s.get(piece)).toHaveProperty(
          "attrs.class",
          expect.stringContaining("transition-none"),
        );
      }
    }),
  );

  it.effect(
    "has no bar to move before the engine has read the length, and an empty one in its place",
    () =>
      Effect.gen(function* () {
        const s = yield* at({ maybeDurationSeconds: Option.none(), positionSeconds: 0 });
        s.expect(bar).toBeAbsent().expect(Locator.text("0:00")).toExist();
      }),
  );
});
