---
name: effect-ui
description: Build Bafle's app with Effect UI (`effect/ui` and `effect/ui/kit`, the Elm Architecture on Effect). Use for any work in packages/web - components, view functions, headless parts, Providers, Queries, Commands, Mounts, routing, view transitions, Story/Scene/Play tests - and before moving `effect` to another release.
---

# Effect UI

Effect UI is part of `effect`, from 4.2.0: `effect/ui`, `effect/ui/kit`,
`effect/ui/html` and the two `testing` modules. Its guides for agents are in
the package, one for each topic, beside the worked examples, and so is its
source. This skill points at those files as they are installed, so they always
match the release the app compiles against (`effect` in the catalog of
`pnpm-workspace.yaml`).

Every module of Effect UI is marked `@stability unstable`, and it changes from
release to release. Read the installed files, never an API from memory or from
the web site, which may be ahead of the release.

## Read before working

1. [references/ai-docs](references/ai-docs): Effect UI's guides, one folder
   for each topic, each with its `LLMS.md` and its examples (basics,
   composition, headless components, data, state, forms, the browser, routing,
   the server, testing, the kit, other hosts), and `fixtures/`, an app laid
   out as the composition guide says. Read `01_basics/LLMS.md` first, then the
   guide for the task at hand.
2. [references/AGENTS.md](references/AGENTS.md): Effect's own guide, which
   lists the ones above under "Building user interfaces with `effect/ui`".
3. The source, when a guide does not settle a question:
   [references/ui-src](references/ui-src) for Effect UI and
   [references/ui-kit-src](references/ui-kit-src) for the kit's modules (Menu,
   Popover, SortableList, Slider, Drawer and the rest).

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
  Foldkit, which the code names: what each spike found of Effect UI, and why
  the app does some things its own way (the host's hook for view transitions,
  the scheduler, hidden places for the pages kept behind). Its line numbers
  are of the snapshot the move was made on; "The move to effect 4.2.0" says
  what changed since. The spikes are tests, in `packages/web/test/spikes`.
- Before `effect` moves to another release, go through that file's "Open items
  to check when effect moves". The devtools (`@effect/ui-devtools`) move with
  it, to the same release.
- Effect UI requires `strict` and `exactOptionalPropertyTypes` in the
  `tsconfig.json` of the package that uses it.
