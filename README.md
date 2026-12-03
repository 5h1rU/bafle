# Bafle

A music player for the web, built to show loading done well.

**[bafle.app](https://bafle.app)**

![Bafle: an album's page and the player, under the words "Music in motion."](packages/web/public/og-image.png)

Bafle plays the [Audius](https://audius.co) catalog: what is played most, genres, stations, albums, artists, playlists and search. It installs to a home screen, and looks at home on a phone and on a desktop.

Bafle is open source, under the GNU Affero General Public License. A commercial license is available for anyone who cannot work under its terms: see [License](#license).

## What it is about

Most of the work in Bafle went into what happens between a tap and the screen that answers it.

- **A page takes the screen when it is ready.** Choosing a page holds the current one and marks what was chosen as loading. The new page comes with its data and its first pictures already painted, so nothing is seen filling in.
- **The address moves when the screen does.** A tap is an intention. A history entry is a visit, written when the destination takes the screen. The latest intention wins, and an abandoned one leaves no trace.
- **Back restores a list exactly.** Same scroll position, same pictures, nothing waiting on the network.
- **A failure is said where the listener is.** On the row, on the tile or on the page, with the way to try again right there.
- **The player says only what the audio engine has said.** A tap is a wish. Sound, waiting, paused, stopped by the system and failed are different states and look different.
- **The keyboard and assistive technology are first-class.** The Tab key stops once at each list and the arrows go through it. Every state that is shown is also said.
- **The music provider is swappable.** The app and the model know nothing of Audius. One adapter does.

The full set of rules the app keeps, and why each one is there, is in [CLAUDE.md](CLAUDE.md).

## Stack

| Part           | Built with                                                                                      | Where             |
| -------------- | ----------------------------------------------------------------------------------------------- | ----------------- |
| Model          | [`@alchemy.run/domain`](https://github.com/alchemy-run/alchemy), domain-driven design on Effect | `packages/domain` |
| Server         | A Cloudflare Worker that hosts the model and holds the provider adapters                        | `packages/server` |
| App            | [Effect UI](https://github.com/Effect-TS/ui), The Elm Architecture on Effect, with Tailwind     | `packages/web`    |
| Infrastructure | [Alchemy](https://github.com/alchemy-run/alchemy), one stack deployed to Cloudflare             | `alchemy.run.ts`  |
| Toolchain      | [Vite+](https://viteplus.dev): Oxlint, Oxfmt, Vitest and Vite behind one command, `vp`          | `vite.config.ts`  |
| Models         | TLA+ descriptions of the logic that passes late between two parts, checked with everystate      | `models`          |

Everything is TypeScript on [Effect](https://effect.website) v4.

> [!NOTE]
> Two of these are early. Effect UI is experimental and not on npm yet, so the app pins snapshots of one commit from pkg.pr.new, one of them with a patch (`patches/`). Alchemy is on a v2 beta. Expect both to move.

## Bafle Quest

Open [the game](quest/index.html) in a browser to explore the architecture in English or Spanish. Walk the coast, visit its residents and follow a missing radio transmission through six chapters and a final encounter. Arrow keys or WASD move your character. Hold Shift to run, press E to interact, or tap the ground to walk. Visit the Assembly Hall through the station’s back door to see how the recovered parts connect. Open its blueprint with C anywhere to follow a request through Bafle. The journal (J) links each area of the architecture to its implementation. The campaign saves your progress locally.

Run `node quest/portable.mjs` to create a single offline HTML file in `quest/dist/`. Run `node --test quest/campaign.test.cjs` to play through the campaign with Playwright.

## Getting started

You need:

- Node 24 (`.node-version`) and pnpm 12.
- A bearer token from Audius. Create an app at [audius.co/settings](https://audius.co/settings) and copy its token.

Put the token in a `.env` file at the root of the repository:

```sh
AUDIUS_BEARER_TOKEN=your-token
```

Then:

```sh
pnpm install
pnpm dev
```

`pnpm dev` runs the Workers in local workerd and the app on Vite, and prints the address to open.

## Commands

```sh
pnpm check         # formatted, linted and typed in one pass
pnpm test          # every package's tests
pnpm typecheck     # tsc -b over the whole monorepo
pnpm lint          # Oxlint
pnpm format        # lays the code out
pnpm build         # the app, built as the deploy builds it
pnpm dev           # the Workers in local workerd, the app on Vite
pnpm deploy        # publishes to the Cloudflare account of the active Alchemy profile
                   # (CI deploys the stages: "Releases and deploys")
```

`pnpm deploy` creates resources in a Cloudflare account: two Workers, a KV namespace and an Images binding. The stack names `bafle.app` as the production domain (`--stage prod`), so change it in `alchemy.run.ts` before deploying a production stage of your own.

## Releases and deploys

A version is a git tag (`v1.4.0`) and nothing else. Every deploy names what it ships with `git describe`, the version itself on a released commit and the last version with the commits since on any other (`v1.4.0-3-g1a2b3c4`), and each Worker carries that name on the version Cloudflare keeps of the upload, as its tag, with a message beside it (`packages/server/src/Release.ts`). That is how a Worker's versions are told apart in the dashboard and in `wrangler versions list`.

The stages are deployed from GitHub Actions:

- **staging**: each push to main, once CI's checks pass (`.github/workflows/ci.yml`).
- **prod**: the Release workflow, run by hand from main with `minor`, `patch` or `major`. It checks the commit, tags the next version, deploys it and publishes a GitHub release of it (`release.yml`). Production ships nothing but a version.
- **Rolling back**: the Deploy workflow, run by hand with `prod` and an earlier version's tag. Its code goes live again as a new version of each Worker (`deploy.yml`).
- **The blog**: each push to main that changes `blog/` (`blog.yml`).

The stacks keep their state in Alchemy's state store in the Cloudflare account (`Cloudflare.state()`), which CI and a laptop share.

### Deploying from CI

Once, from a laptop whose Alchemy profile reaches the account:

1. Make the state store and move the stages this machine kept (`.alchemy/state`) into it, the app's and the blog's. Before this, a deploy that reads the store finds no stage and makes every resource again, empty:

   ```sh
   pnpm exec alchemy state bootstrap
   node scripts/move-state.ts          # says what it would copy
   node scripts/move-state.ts --yes    # copies it
   ```

2. Make an account API token (Manage Account, Account API Tokens) with, on the account, Workers Scripts Write, Workers KV Storage Write, Secrets Store Write, Account Settings Write and Workers Tail Read, and on the zone `bafle.app`, Zone Read, DNS Write, Workers Routes Write and Dynamic URL Redirects Write. Secrets Store Write is the state store's: CI reads the store's token from the account's Secrets Store.

3. Give the repository its secrets and variables, and turn the deploys on:

   ```sh
   gh secret set CLOUDFLARE_API_TOKEN
   gh secret set CLOUDFLARE_ACCOUNT_ID
   gh secret set AXIOM_TOKEN          # for the stages AXIOM_TELEMETRY names
   gh secret set AXIOM_ORG_ID
   gh secret set AUDIUS_BEARER_TOKEN  # while the catalog is read from Audius
   gh variable set AXIOM_TELEMETRY --body prod
   gh variable set DEPLOY_FROM_CI --body true
   ```

`AXIOM_TELEMETRY` says the same as in `.env`, or `none`: a deploy of the app refuses to run without it, since a deploy that names no stage deletes production's datasets on Axiom.

## Tests

The app's tests run in a real browser, Vitest's browser mode on Playwright's Chromium. A machine that has never run them needs the browser once:

```sh
pnpm --filter @bafle/web exec playwright install chromium
```

They are under `packages/web/test`:

- **Stories** drive a component's `update`.
- **Scenes** draw one component's view and press what is on it.
- **Plays** mount the whole app over fakes of the catalog, the audio engine and the browser, with a clock that stands still until the test moves it.
- **Invariants** check what must hold whatever happens, on sequences made from a seed.
- **Visual tests** compare every page, on a phone's screen and a desktop's, with a picture kept beside the test.

The pictures the visual tests keep are drawn in CI. Anywhere else the tests compare with pictures of that machine's own, so the first run on a machine draws them and fails every visual test: run `pnpm draw-pictures` first.

What passes late between two parts (the player and the audio engine, the shell and the browser's history, the queue, a list the server keeps) is also model-checked:

```sh
npm install -g everystate
everystate models/PlayerOrders.tla
```

## Changing the music provider

`packages/domain/src/Catalog/MusicCatalog.external.ts` declares what Bafle asks of a catalog, in its own words. An adapter is the only code that knows its provider:

- `packages/server/src/Audius/`, the one in use.
- `packages/server/src/Deezer/`, kept: it plays a preview of 30 seconds of each track, and stood in for Audius on 2026-12-02, while Audius's content nodes refused its audio and its pictures.

To use another provider, write a `MusicCatalog.toLayer(...)` for it and name it in `packages/server/src/BafleWorker.ts`. What a provider lacks, its adapter makes out of what it has, so the app never knows.

## Contributing

Issues and pull requests are welcome. Before opening a pull request:

- Run `pnpm check` and `pnpm test`. A change is not done while the linter has anything to say.
- Read the part of [CLAUDE.md](CLAUDE.md) that covers what you are changing. The navigation, playback and styling rules there are requirements.
- A change that is meant to be seen changes the visual tests' pictures. Say so in the pull request, since those are drawn again in CI.

By contributing you agree that your contribution is licensed under the same terms as the project, and that the copyright holder may also offer it under other terms, commercial licenses included.

## License

Copyright (C) 2026 Felipe Janer

Bafle is free software: you can redistribute it and/or modify it under the terms of the [GNU Affero General Public License, version 3](LICENSE), as published by the Free Software Foundation.

Bafle is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the license for more details.

In short:

- **You can use, change and share Bafle, commercially too,** as long as what you make of it stays under the same license.
- **Running a changed Bafle as a service counts.** Whoever uses it over a network has to be offered the source of the version they are using.
- **A commercial license is available** for a product or a service that cannot be released under these terms. Ask for one by [opening an issue](https://github.com/5h1rU/bafle/issues/new).

The license covers Bafle's code. The app is set in [Allo](https://allo.joshpuckett.me), by Josh Puckett, whose file here is cut down from the published one and is under the [SIL Open Font License 1.1](packages/web/src/assets/allo-OFL.txt). The music and the pictures the app shows belong to their artists, and Audius serves them under its own terms.

The blog at [blog.bafle.app](https://blog.bafle.app) is published from `blog/`, and what is under which terms there goes by what it is:

- **The code an article runs,** its script and its style sheet, is under the same license as the rest.
- **What an article says** is copyright Felipe Janer, all rights reserved. Link to it and quote from it freely; ask before republishing it.
- **The album covers an article shows** belong to their authors, who released them under a Creative Commons Attribution-ShareAlike license. Each article credits them at its foot, with the license of each. The card an article is shared with shows some of them, and is under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) for that reason.
