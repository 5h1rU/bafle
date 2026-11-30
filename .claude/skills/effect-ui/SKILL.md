---
name: effect-ui
description: Build Bafle's app with Effect UI (@effect/ui and @effect/ui-kit, the Elm Architecture on Effect). Use for any work in packages/web - components, view functions, headless parts, Providers, Queries, Commands, Mounts, routing, view transitions, Story/Scene/Play tests - and before moving the Effect UI snapshot.
---

# Effect UI

Effect UI publishes no skill for app authors. What it ships for agents is its
guide, `AGENTS.md`, in the `@effect/ui` package, beside the worked examples in
`ai-docs` and the package's own source. This skill points at those files as
they are installed, so they always match the snapshot the app compiles
against (`@effect/ui` and `@effect/ui-kit` in the catalog of
`pnpm-workspace.yaml`, pinned to one commit of Effect-TS/ui).

Effect UI is in public preview and is not on npm: it changes from commit to
commit. Read the installed files, never an API from memory or from the web
site, which may be ahead of the snapshot.

## Read before working

1. [references/AGENTS.md](references/AGENTS.md): the whole guide. Its
   "Naming" section lists where Effect UI differs from Foldkit; "Who owns the
   state", "Keep-alive children", "Loading data" and "History restore" are the
   ones Bafle's navigation rules lean on.
2. [references/ai-docs/src/10_ui](references/ai-docs/src/10_ui): one file per
   topic (basics, composition, view functions, headless components, shared
   state, mounts, document events, routing, view transitions, URL state,
   testing), and `fixtures/`, a notes app laid out as the guide's
   "Organizing an app" says.
3. The source, when the guide does not settle a question:
   [references/ui-src](references/ui-src) for `@effect/ui` and
   [references/ui-kit-src](references/ui-kit-src) for the kit's 51 modules
   (Menu, Popover, SortableList, Slider, Drawer and the rest).

The links resolve once `pnpm install` has run.

## See what the app did

While `pnpm dev` runs and a page of the app is open, the `effect-ui` MCP
server (`.mcp.json`) answers from the app's message log: which instances are
mounted, what each `update` changed in its Model, what caused it and what its
Commands came of. `CLAUDE.md`, "Effect UI's devtools", says which of its tools
work on this app. Its README is in `packages/web/node_modules/@effect/ui-devtools`.

## In Bafle

- The whole app, `packages/web`, is written with Effect UI. How it is put
  together is in `CLAUDE.md`, and so are its rules (navigation, playback, how
  it looks), which are the requirements.
- `packages/web/EFFECT_UI_MIGRATION.md` is the record of the move from
  Foldkit, which the code names: what each spike found of the installed
  snapshot, with line numbers in its source, and why the app does some things
  its own way (the host's hook for view transitions, the scheduler, hidden
  places in place of `keepAlive`). The spikes are tests, in
  `packages/web/test/spikes`.
- Before the snapshot moves, go through that file's "Open items to check when
  the snapshot moves". Both packages move together, and to npm as soon as they
  are published there (`CLAUDE.md`, "Dependencies to move off as soon as they
  are released").
- `@effect/ui` has one patch, `patches/@effect__ui@0.0.0.patch`, which adds
  `feGaussianBlur` to the SVG tags. The source linked above is the patched one.
- Effect UI requires `strict` and `exactOptionalPropertyTypes` in the
  `tsconfig.json` of the package that uses it.
