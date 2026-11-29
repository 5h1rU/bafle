import { UiSchema } from "@effect/ui";
import { BrowserHost, Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import { afterEach, describe, expect, test } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { About } from "../../src/ui/components/About.ts";
import { Marquee } from "../../src/ui/components/Marquee.ts";
import { RowMenu, rowMenuId } from "../../src/ui/components/RowMenu.ts";
import { AT_REST, type RowSays } from "../../src/ui/components/TrackRow.ts";
import { firstTrack } from "../visual/catalog.ts";

import "../../src/styles.css";

// THE KIT'S PIECES, IN THE DOCUMENT

// The row's menu and Home's About are view functions over ui-kit's `Menu`
// and `Popover`, which own what the keys and the pointer do and leave
// whether they are open to their owner; a marquee measures itself in the
// document. Each is drawn here by a small owner of its own, in the real
// document, and driven as a listener would: what the owner hears, and what
// the document says, are held to what the Foldkit app's pieces do.

const HostMessage = UiSchema.TaggedEnum({
  RequestedOpenRowMenu: {},
  RequestedCloseRowMenu: {},
  ChoseRowAction: { action: Schema.String },
  RequestedOpenAbout: {},
  RequestedCloseAbout: {},
});

const HostModel = Schema.Struct({
  rowMenuOpen: Schema.Boolean,
  aboutOpen: Schema.Boolean,
  chosen: Schema.Array(Schema.String),
});

const SAYS: RowSays = {
  status: "Elsewhere",
  presence: "OnScreen",
  pages: AT_REST,
  maybeQueued: Option.none(),
};

const OPENING_SONG: RowSays = { ...SAYS, pages: { ...AT_REST, song: { _tag: "Opening" } } };

const HostProps = Schema.Struct({ songOpening: Schema.Boolean });

/** An owner of a row's menu, of Home's About and of a marquee too narrow for its words, as the app is. */
const Host = Html.component({
  name: "Host",
  props: HostProps,
  model: HostModel,
  message: HostMessage,
  restore: false,
}).make({
  init: () => ({ rowMenuOpen: false, aboutOpen: false, chosen: [] }),
  update: {
    RequestedOpenRowMenu: ($) => $.evolve({ rowMenuOpen: true }),
    RequestedCloseRowMenu: ($) => $.evolve({ rowMenuOpen: false }),
    ChoseRowAction: ($, { action }) => $.evolve({ chosen: (chosen) => [...chosen, action] }),
    RequestedOpenAbout: ($) => $.evolve({ aboutOpen: true }),
    RequestedCloseAbout: ($) => $.evolve({ aboutOpen: false }),
  },
  view: (h, model) =>
    h.div.class("font-sans text-ink").children(
      h.div.class("flex w-80 items-center").children(
        h.span.class("flex-1").children(firstTrack.title),
        RowMenu(h, {
          track: firstTrack,
          says: h.props.songOpening ? OPENING_SONG : SAYS,
          from: "New",
          isPlayerHolding: true,
          isOpen: model.rowMenuOpen,
          onChose: (action) => HostMessage.ChoseRowAction({ action }),
          onRequestedOpen: HostMessage.RequestedOpenRowMenu(),
          onRequestedClose: HostMessage.RequestedCloseRowMenu(),
        }),
      ),
      About(h, {
        isOpen: model.aboutOpen,
        onRequestedOpen: HostMessage.RequestedOpenAbout(),
        onRequestedClose: HostMessage.RequestedCloseAbout(),
      }),
      h.div
        .class("w-24")
        .children(
          Marquee(h, { key: "long", props: { line: "title", words: "Harder, Better, Faster" } }),
          Marquee(h, { key: "short", props: { line: "artist", words: "Daft" } }),
        ),
    ),
});

type HostModel = typeof HostModel.Type;

let close: (() => Promise<void>) | undefined;

afterEach(async () => {
  await close?.();
  close = undefined;
  document.body.replaceChildren();
});

/** The owner, drawn in the document on a phone's screen, and a way to read its Model. */
const drawn = async (songOpening = false): Promise<() => HostModel> => {
  await page.viewport(390, 844);
  const into = document.createElement("div");
  document.body.append(into);
  const scope = Effect.runSync(Scope.make());
  const root = await Effect.runPromise(
    BrowserHost.mountEffect(Host, { songOpening }, into, { head: false }).pipe(
      Scope.provide(scope),
    ),
  );
  close = () => Effect.runPromise(Scope.close(scope, Exit.void));
  return () => {
    const model = root.model();
    if (model === undefined) throw new Error("The owner has no Model.");
    return model;
  };
};

const menuId = rowMenuId("New", firstTrack.id);
const trigger = () => document.getElementById(`${menuId}-button`);
const menu = () => document.querySelector(`#${menuId}-items[role="menu"]`);

describe("a row's menu", () => {
  test("its control is drawn as the Foldkit app's, with nothing of the menu while it is closed", async () => {
    await drawn();
    const control = trigger();
    expect(control?.getAttribute("aria-label")).toBe(`More: ${firstTrack.title}`);
    expect(control?.getAttribute("aria-haspopup")).toBe("menu");
    expect(control?.getAttribute("aria-expanded")).toBe("false");
    expect(control?.getAttribute("data-track-row")).toBe(firstTrack.id);
    expect(control?.hasAttribute("aria-controls")).toBe(false);
    expect(control?.hasAttribute("tabindex")).toBe(false);
    expect(control?.parentElement?.hasAttribute("data-open")).toBe(false);
    expect(menu()).toBeNull();
  });

  test("pressed, it asks to open, and open it says so as Foldkit UI's menu does", async () => {
    const model = await drawn();
    await userEvent.click(page.getByRole("button", { name: `More: ${firstTrack.title}` }));
    await expect.poll(() => model().rowMenuOpen).toBe(true);
    await expect.poll(menu).not.toBeNull();

    const control = trigger();
    expect(control?.getAttribute("aria-expanded")).toBe("true");
    expect(control?.getAttribute("aria-controls")).toBe(`${menuId}-items`);
    expect(control?.hasAttribute("data-open")).toBe(true);
    expect(control?.parentElement?.hasAttribute("data-open")).toBe(true);
    expect(menu()?.getAttribute("aria-labelledby")).toBe(`${menuId}-button`);
    expect(
      [...(menu()?.querySelectorAll('[role="menuitem"]') ?? [])].map((item) => item.textContent),
    ).toEqual(["Play next", "Add to queue", "Go to album", "Song details"]);
  });

  test("a page chosen from it leaves it open; queueing closes it", async () => {
    const model = await drawn();
    await userEvent.click(page.getByRole("button", { name: `More: ${firstTrack.title}` }));
    await expect.poll(menu).not.toBeNull();

    await userEvent.click(page.getByRole("menuitem", { name: "Song details" }));
    await expect.poll(() => model().chosen).toEqual(["OpenSong"]);
    expect(model().rowMenuOpen).toBe(true);

    await userEvent.click(page.getByRole("menuitem", { name: "Add to queue" }));
    await expect.poll(() => model().chosen).toEqual(["OpenSong", "AddToQueue"]);
    await expect.poll(() => model().rowMenuOpen).toBe(false);
  });

  test("Escape closes it, and so does a press anywhere else", async () => {
    const model = await drawn();
    await userEvent.click(page.getByRole("button", { name: `More: ${firstTrack.title}` }));
    await expect.poll(() => model().rowMenuOpen).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.poll(() => model().rowMenuOpen).toBe(false);

    await userEvent.click(page.getByRole("button", { name: `More: ${firstTrack.title}` }));
    await expect.poll(() => model().rowMenuOpen).toBe(true);
    await userEvent.click(document.body, { position: { x: 300, y: 600 } });
    await expect.poll(() => model().rowMenuOpen).toBe(false);
    expect(model().chosen).toEqual([]);
  });

  test("the item whose page is on its way turns its mark, and the control says it is busy", async () => {
    const model = await drawn(true);
    expect(trigger()?.getAttribute("aria-busy")).toBe("true");
    await userEvent.click(page.getByRole("button", { name: `More: ${firstTrack.title}` }));
    await expect.poll(() => model().rowMenuOpen).toBe(true);
    await expect.poll(() => document.querySelector('[data-item-state="opening"]')).not.toBeNull();
  });
});

describe("who made the app, from Home's head", () => {
  test("its control opens the words, and Escape closes them", async () => {
    const model = await drawn();
    await userEvent.click(page.getByRole("button", { name: "About Bafle" }));
    await expect.poll(() => model().aboutOpen).toBe(true);
    await expect
      .poll(() => document.querySelector("dialog:popover-open")?.textContent)
      .toContain("Made byFelipe Janer");
    expect(document.getElementById("about-button")?.hasAttribute("data-open")).toBe(true);

    await userEvent.keyboard("{Escape}");
    await expect.poll(() => model().aboutOpen).toBe(false);
  });
});

describe("a marquee", () => {
  test("measures its place: words too long for it overflow, and words that fit stand", async () => {
    await drawn();
    const line = (name: string) => document.querySelector(`[data-marquee="${name}"]`);
    await expect.poll(() => line("title")?.hasAttribute("data-overflowing")).toBe(true);
    expect(line("title")?.getAttribute("data-phase")).toBe("Standing");
    expect(line("title")?.querySelectorAll("span").length).toBe(2);
    expect(line("artist")?.hasAttribute("data-overflowing")).toBe(false);
  });
});
