---
name: effect-ui
description: Build or migrate Bafle's app with Effect UI (@effect/ui and @effect/ui-kit, the Elm Architecture on Effect that follows Foldkit). Use for any work on the effect-ui branch in packages/web - components, view functions, headless parts, Providers, Queries, Commands, Mounts, routing, view transitions, Story/Scene/Play tests - and when porting a Foldkit Submodel to an Effect UI Component.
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

## In Bafle

- The migration lives on the `effect-ui` branch and is not merged to main
  until Alchemy has a connector for Effect UI.
- Bafle's rules in `CLAUDE.md` (navigation, playback, how it looks) stay the
  requirements. Effect UI changes how they are written, not what they ask.
- Effect UI requires `strict` and `exactOptionalPropertyTypes` in the
  `tsconfig.json` of the package that uses it.
- Foldkit stays installed beside it until the app no longer imports it, and
  `foldkit-skills:foldkit` with `packages/web/FOLDKIT.md` still describe the
  code that has not moved.
