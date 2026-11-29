# Moving Bafle's app from Foldkit to Effect UI

Paths in citations are short:

| Prefix     | Path                                                                                                                          |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `ui/`      | `packages/web/node_modules/@effect/ui/` (AGENTS.md, ai-docs/, src/)                                                           |
| `kit/`     | `packages/web/node_modules/@effect/ui-kit/src/`                                                                               |
| `fx/`      | `packages/web/node_modules/effect/src/`                                                                                       |
| `alchemy/` | `node_modules/.pnpm/@alchemy.run+domain@2.0.0-beta.87_1388db13613df3e5cd1e00e82c0ed5ee/node_modules/@alchemy.run/domain/src/` |
| `web/`     | `packages/web/`                                                                                                               |

Every claim about Effect UI cites the installed snapshot, commit dec1ca9 of Effect-TS/ui.

## Why and where

Effect UI follows Foldkit's architecture, The Elm Architecture on Effect, and it brings four things Bafle currently does by hand:

- Queries that hold fetched data outside the Model, keyed by their arguments (`ui/AGENTS.md:540-583`).
- Commands whose modes let the latest run win (`ui/src/Command.ts:151-177`).
- Components that report through events, with no `Got*` wrappers (`ui/AGENTS.md:270-283`).
- A Router with typed routes (`ui/src/Route.ts:1-60`).

About 1,300 of `main.ts`'s 2,192 lines exist only to keep catalog answers in the Model and to tell abandoned replies from awaited ones. Most of that goes.

The work happens on the branch `effect-ui` and nowhere else. Every commit is pushed there. The branch is not merged into `main` until Alchemy ships an Effect UI connector for `@alchemy.run/domain`. Until then, the catalog is reached through fetchers written by hand over `ListenerApi.Client`, which is the same client call Alchemy's Foldkit bridge makes (`alchemy/Foldkit.ts:264-299`). When the connector lands, those fetchers are replaced and the branch is merged.

`main` keeps shipping the Foldkit app. The branch merges `main` in regularly. Merges stay cheap because the Foldkit files stay where they are until the last step.

Every rule in the root `CLAUDE.md` stays a requirement: navigation, playback, styling, and how the app looks and installs. One mismatch has to be fixed separately. Playback rule 10 still describes `watchLettingGo` and `Leaving`, but commit a5a32f9 removed them (`web/src/sheet/mount.ts:114-120`). The port follows the code.

## What changes

The differences between Foldkit and Effect UI that matter for Bafle, each with what it does to the app:

1. **Fetched data leaves the Model.**
   - Effect UI: "The Model holds what the user did, and never a copy of fetched data" (`ui/AGENTS.md:540-562`). Results are read as `h.queries.x` and `$.queries.x`, as `AsyncResult` values (`fx/reactivity/AsyncResult.ts:290-293`).
   - For Bafle: the section `AsyncData` fields, `searched`, and the six HashMaps in `web/src/model.ts:196-264` go. The Page lenses in `web/src/main.ts:138-258` go with them.
2. **The latest run wins by interruption.**
   - Effect UI: a `switch` Command interrupts the earlier run, and a run that was cut delivers nothing (`ui/src/Command.ts:151-177`).
   - For Bafle: `requestIds`, the `requestId` on `Awaiting`, and the id checks in `main.ts:282-289` and `963-989` go.
3. **No OutMessages, no `Got*`, no InMessages.**
   - Effect UI: children emit events, and the parent maps them in `onEmit` (`ui/AGENTS.md:51-61`, `270-283`). A parent cannot send a message to a child. A request to a child becomes a prop, a different key, or the child being unmounted (`ui/AGENTS.md:53-61`, `786-800`).
   - For Bafle: the player's `choose`, `enqueue`, `collapse`, `closeMenu` and `showDetails`, and the island's `informSound` and `informTrackChanged`, all have to be restructured.
4. **Commands that report nothing send nothing.**
   - Effect UI: `Command.asNoop` and `Component.noop` (`ui/AGENTS.md:259-268`).
   - For Bafle: about 25 `Completed*` Messages go.
5. **I/O sits behind services.**
   - Effect UI: a `Command.make` body may require framework services only (`ui/src/Command.ts:1236-1259`). A Subscription's source is "a service or the clock, never a captured global" (`ui/src/Subscription.ts:11-13`).
   - For Bafle: new services `MediaSession` and `DocumentGestures`. `AudioEngine` stays as it is.
6. **The view builder chains.**
   - Effect UI: `h.div.class(...).attr(...).children(...)` (`ui/src/html/Html.ts:1226-1259`, `ui/src/View.ts:1625-1660`). `.style()` replaces the previous style instead of merging (`Html.ts:906-908`). There are no attribute arrays to spread.
   - For Bafle: the change is mechanical across about 150 view functions. Icons take `h` (`Html.ts:1808-1845`).
7. **Links are intercepted.**
   - Effect UI: BrowserRouter follows any anchor its routes parse, at once (`ui/src/html/BrowserRouter.ts:478-513`). It skips a click whose default was already prevented (`:505`).
   - For Bafle: every internal link goes through one `AppLink` that prevents the default (navigation rule 2).
8. **Only the innermost handler gets an event.**
   - Effect UI: propagation never reaches an outer handler (`ui/src/html/Html.ts:17-19`, `ui/src/View.ts:133-136`).
   - For Bafle: the sheet's overlay Escape (`web/src/sheet/view.ts:127-129`) moves to a document-level subscription.
9. **View transitions are asked for per step.**
   - Effect UI: `$.viewTransition(types)`. Types from one flush are merged and no step can veto another's (`ui/src/Component.ts:984-1046`, `1203-1217`). Nothing between the step and `startViewTransition` lets `BrowserHost.mount` read the document (`ui/src/html/BrowserHost.ts:421-449`, `ui/src/html/internal/dom.ts:746-770`).
   - For Bafle: `viewTransition(previousModel, model)` in `main.ts:2090-2192` and the document reads in `entry.ts:103-158` have to move.
10. **Commands start a task later by default.**
    - Effect UI: an ordinary Command yields first (`ui/src/internal/fork.ts:39-51`). `BrowserHost` supplies `HtmlScheduler`, which posts a new task (`BrowserHost.ts:611-617`, `ui/src/html/HtmlScheduler.ts:205-239`).
    - For Bafle: playback rule 5 is at risk, because `play()` may land outside the tap.
11. **History restore.**
    - Effect UI: the Router saves every mounted instance's Model. On a reload of a pushed entry it restores them (`ui/AGENTS.md:939-968`).
    - For Bafle: `restore: false` on the root, the player and the expanded player (playback rule 9).
12. **The kit is different.**
    - Effect UI: `@effect/ui-kit`'s Menu, Popover, Slider and Button are headless, and the consumer owns `open` (`kit/Menu.ts:1-15`, `kit/Popover.ts:1-45`). Their data attributes differ from Foldkit UI's (`kit/Menu.ts:72-109`).
    - For Bafle:
      - `data-[active]` becomes `data-highlighted`, `data-[placement=…]` becomes `data-side`, and there are new `data-starting-style` and `data-ending-style` attributes. Class lists are rewritten whole (styling rule 3).
      - SortableList's pointer drag is HTML5 drag and drop on the whole item (`kit/SortableList.ts:581-636`), and Drawer follows the pointer (`kit/Drawer.ts:1292-1293`). Bafle keeps its own drag and its own sheet.
13. **Tests.**
    - Effect UI: a Scene shows one component's own view (`ui/ai-docs/src/10_ui/50_testing.ts:280-286`). `Case.model` seeds the root instance only (`ui/src/internal/caseRun.ts:36-48`). Stories demand that every Command be acknowledged (`50_testing.ts:57-66`).
    - For Bafle: the whole-app scenes and `test/visual/models.ts` cannot carry over as they are.

## The components

All new code lives under `web/src/ui/` until the final step moves it up to `web/src/`. The layout follows the guide: `routes.ts`, `queries/`, `pages/`, `components/`, `kit/` (`ui/AGENTS.md:1024-1101`).

| Name                                                                                                                                                                                                                          | Kind                   | Owns                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Replaces                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `App` (`App.ts`, `AppNoDeps` for tests)                                                                                                                                                                                       | component              | The route on screen; `awaiting` (Nothing / Intention{route, viaKeyboard?, onPage?} / Arrival{route, entrance, viaKeyboard?}, with no requestId); `trail`; `refused` (LoadError or Missing per asked route); `albumRows`; `maybeFailedTile`; `maybeSearchText`; `sectionsInDocument`; `launch`; `staleNotice`; `connection`; `lastNoticeReason`; `screen`; `inputMethod`; `navigation`; `aboutOpen`; `openRowMenu`; `done`; `cameOver`; `playingTrackId` (written only by the player's `ChangedTrack`); `columnOpen`. Also the root `update` with the `transitionOf` wrapper, the subscriptions and the head. `restore: false` | `main.ts` init/update, `model.ts` minus the 13 data fields, `view.ts`'s `view`, `Runtime.makeApplication` in `entry.ts` |
| `routes.ts` (`AppRoute`)                                                                                                                                                                                                      | route                  | `Route.union` of Home, New, Genres, Radio, Search (`?q`), Track, Album, Artist, Playlist, Genre, Station, NotFound (`/*`), with the same printed URLs; plus `maybeMenuSection`, `circleSectionOf`, `isSamePage`, `searchedTerm`                                                                                                                                                                                                                                                                                                                                                                                               | `web/src/route.ts`                                                                                                      |
| `AppLink`                                                                                                                                                                                                                     | view function          | Every internal anchor: its href, and a click handler with `{ preventDefault: true }` that sends `ClickedLink({ route })`, or returns `undefined` for a modified click                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `routing.onUrlRequest`, `UrlRequest.Internal`                                                                           |
| `queries/` (HomeFeed, NewMusic, GenreList, StationList, CatalogSearch, TrackDetail, AlbumDetail, ArtistDetail, PlaylistDetail, GenreDetail, StationDetail)                                                                    | query                  | The catalog's answers keyed by args. Each is named `catalog/<ApiQueryName>`. Details succeed with `Schema.OptionFromNullOr(entity)`; the error is `CatalogError`. All use `staleTime: "Infinity"` and `idleTimeToLive: "Infinity"`, and Bafle invalidates explicitly                                                                                                                                                                                                                                                                                                                                                          | `catalog.ts`, the `ask*` in `command.ts`, the `*Data` schemas and the HashMaps                                          |
| `queries/asking.ts`, `catalog/CatalogError.ts`, `queries/catalogLayer.ts`                                                                                                                                                     | other                  | The shared fetcher: client call, keep the declared rejection, turn the rest into `Unreachable`, leave interrupts alone, `timeoutOrElse(REPLY_TIMEOUT → fail Unreachable)`, NotFound to `Option.none`. `CatalogQueries = Layer.mergeAll(...)`                                                                                                                                                                                                                                                                                                                                                                                  | `catalog.ts:22-190`, the classification in `alchemy/Foldkit.ts:228-314`                                                 |
| `OpenPage`                                                                                                                                                                                                                    | command                | One `switch` run per destination: `peek`; if there is no Success, `get` under `asWait("catalog")`; then `preparePictures(firstPicturesOf(route, value))` under `asWait("pictures")`. Returns `SucceededOpenPage({ route, outcome, held })` or `FailedOpenPage({ route, error })`                                                                                                                                                                                                                                                                                                                                              | `send`, `requestPage`, `load(…forIntention/forArrival)`, `receive*`, `receiveCatalogMessage`                            |
| `RefreshPage`                                                                                                                                                                                                                 | command                | Invalidates the entry of the page on screen when it takes the screen again, on Try again, and on a regained connection                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `load(route, forTheScreen)`, `Awaiting.Reply`, `reload`                                                                 |
| `AskAhead`                                                                                                                                                                                                                    | command                | `queue` mode: one section at a time, skipped under saveData, `get` then the picture wait, `SucceededAskAhead({ section })`. Failures are silent                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `Ahead`, `askNextAhead`, `receiveAhead`, `askSectionAhead`                                                              |
| `pages/` (HomePage, new/NewPage, genres/GenresPage, radio/RadioPage, search/SearchPage, track/TrackPage, album/AlbumPage, artist/ArtistPage, playlist/PlaylistPage, genre/GenrePage, station/StationPage, NotFound)           | component              | Each page's own query entry, whose args stay `undefined` until the shell has asked for that page; its view; and the `RequestedPlay({ trackId, list })` and row events it emits. Search owns its debounced entry and its field's place. Each is written inside a hidden `PagePlace`                                                                                                                                                                                                                                                                                                                                            | `page/*.ts`, `view.ts`'s place views, `listPlayedFrom`, `playOrigin.ts`                                                 |
| `WaitForTypingPause` (Search)                                                                                                                                                                                                 | command                | `switch` mode, 300 ms, then `CatalogSearch.invalidate({ term })`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `Awaiting.TypingPause`, `pauseId`, `recallAnswerFor`                                                                    |
| `PagePlace`, `PageBox`                                                                                                                                                                                                        | view function          | The always-written, keyed, hidden or inert place of each page, and the scrolling box's attributes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `view/layout.ts`                                                                                                        |
| `components/` (Icon, IconButton, Pill, Artwork, Likeness, Tile, Record, Shelf, TrackRow, TrackList, TrackSection, SectionPage, DetailPage, DetailHead, Failure, Notice, Placeholders, Turning, Crash, DockNavigation, Credit) | view function          | Markup over generic `Html.H<M>`. Messages are passed in as arguments. The look tables stay whole class lists                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `view/*.ts`, `view.ts` navigation, `view/about.ts`                                                                      |
| `RowMenu`                                                                                                                                                                                                                     | view function          | One ui-kit Menu per row, keyed by the row's menu id (step 10). `closeOnClick: false` on the page items. Its owner keeps `isOpen` and maps `onChose(action)`, `onRequestedOpen` and `onRequestedClose` to `ChoseRowAction({ rowId, action })`, `RequestedOpenRowMenu` and `RequestedCloseRowMenu`                                                                                                                                                                                                                                                                                                                              | `rows/`, `GotRowsMessage`, `rowMenuView`                                                                                |
| `About`                                                                                                                                                                                                                       | view function          | ui-kit Popover with `open = model.aboutOpen`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `about.ts`, `GotAboutMessage`                                                                                           |
| `PlayerProvider` (`PlayerProviderNoDeps` for tests)                                                                                                                                                                           | provider               | `lastOrder`, the session, the engine Commands, and the `engineReports`, `mediaKeys` and `soundPlace` subscriptions. `shares = { playingTrackId, playingStatus, canQueue }`, primitives only. `receives` RequestedTrack, RequestedEnqueue, RequestedPlay, RequestedPause, RequestedNext, RequestedPrevious, RequestedSeek, RequestedRetry, RequestedQueueTrack, RequestedMoveInQueue. `events` ChangedTrack. `restore: false`. Its Layer is provided with `Component.provide` as a plain value                                                                                                                                 | `player/model.ts`, `update.ts`, `subscription.ts`, `index.ts` helpers, the app's `soundSubscriptions`                   |
| `StartPlayback`, `ResumePlayback`, `PausePlayback`, `SeekPlayback`, `WaitBeforeShowingActivity`, `RefreshSource`, `PublishNowPlaying`                                                                                         | command                | `Command.Service`s carrying the order number. Start, Resume, Pause and Seek run `concurrent`. `RefreshSource` calls `TrackDetail.get`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `player/command.ts`                                                                                                     |
| `ExpandedPlayer`                                                                                                                                                                                                              | component              | `pane`, the menu's `open`, and the face transitions. Rendered only while expanded. `restore: false`. Emits `RequestedAlbum({ albumId })`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `collapse`, `closeMenu`, `showDetails`, `turnTo`, the expanded views                                                    |
| `Deck`, `SoundProgress`, `PlayerMenu`                                                                                                                                                                                         | view function          | The controls, the ui-kit Slider (controlled, `Moved` and `Committed`), and the ui-kit Menu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `mainControlView`, `seekBarView`, `moreMenu.ts`                                                                         |
| `Island`                                                                                                                                                                                                                      | view function          | The section, the surface, the SVG layers and two Marquees. `light` lives in the player's Model                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `player/island/*` minus `islandOutline.ts` and `light.ts`                                                               |
| `Marquee`                                                                                                                                                                                                                     | component              | `run`, `placePixels`, `maybeTravelPixels`, `phase`. Keyed `${trackId}/title` and `${trackId}/artist`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `marquee/*`, `restart`                                                                                                  |
| `DrawFigure`, `FollowPress`, `PaceLight`, `Measure`, `HoldDockMotion`, `FollowSheet`, `ShowFaceFromTop`                                                                                                                       | mount                  | Bodies unchanged, wrapped with `Mount.make` or `Mount.makeStream`. `PaceLight` merges `StartLight` and `ChangeLightPace`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | the Foldkit `Mount.define` versions, the `ChangeLightPace` Command                                                      |
| `kit/Sheet.ts`                                                                                                                                                                                                                | headless               | Scroll-snap geometry, `reach`, Escape, sliding away. Parts: overlay, backdrop, scroller, sheet, content, stops, closeControl. Prop `leaving`. Events `Reached`, `Left`, `RequestedClose({ reason })`                                                                                                                                                                                                                                                                                                                                                                                                                          | `sheet/` (`geometry.ts` and `sheet.css` unchanged)                                                                      |
| `kit/QueueReorder.ts`, `Queue`                                                                                                                                                                                                | headless and component | Handle-only pointer drag (`pointerdown` with `capturePointer`), a ghost at the finger's height as a manual popover, keyboard moves copied from SortableList, and `Reordered({ from, to })` with splice semantics. Queue emits `Picked`, `Reordered`, `RequestedOpenColumn` and `RequestedCloseColumn`                                                                                                                                                                                                                                                                                                                         | `player/queue/*`, Foldkit UI DragAndDrop                                                                                |
| `DocumentGestures`, `MediaSession`                                                                                                                                                                                            | service                | Capture scroll, touch and input-method streams and page-position reads; the Media Session actions and publishing. Each has a browser Layer and a fake                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | the `Dom.streamFromEventFilterMap` calls in `subscription.ts`, `navigator.mediaSession` globals                         |
| Subscriptions                                                                                                                                                                                                                 | subscription           | `Router.subscription(AppRoute, model.route, ChangedRoute)`, `onMediaQuery(DESKTOP_QUERY)`, `onConnectivity` (deduplicated), `inputMethod`, `pageScroll`, `searchDrag`, the sheet's Escape                                                                                                                                                                                                                                                                                                                                                                                                                                     | `routing.onUrlChange` and `subscription.ts`                                                                             |
| `PaintSystemBar`, `MeasureReturnedPage`, `ScrollPageToTop`, `Focus*`, `TurnRow`, `LetGoOfBrowserDrawing`, `WaitToClearDone`                                                                                                   | command                | DOM work after commit, ending in `asNoop`. Focus by selector stays a `Command.make`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `command.ts`                                                                                                            |
| `entry.ts` (UI)                                                                                                                                                                                                               | other                  | `Layer.launch(BrowserHost.mount(App, Router.props(AppRoute), #root, { fallback }))` with `BrowserRouter.layer({ scroll: false, focus: false, announce: false })`, the microtask Scheduler, `FetchHttpClient`, `CatalogConnection`, the Tracer, the capture `popstate` listener and the service worker                                                                                                                                                                                                                                                                                                                         | `web/src/entry.ts`                                                                                                      |
| `timing.ts`, `firstPictures.ts`, `islandOutline.ts`, `light.ts`, `turn.ts`, `time.ts`, `likeness.ts`, `geometry.ts`, `seenStart.ts`, `shownByBrowser.ts`, the CSS sheets                                                      | other                  | Imported from their current paths. `firstPicturesOf` is rekeyed by route kind and value, and `timing.ts`'s `nameOf` reads a `page` attribute                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | unchanged                                                                                                               |

## The answers to the open questions

### 1. Holding the page until its data arrives (navigation rules 1 to 4)

**Answer.**

- A plain anchor is followed at once: BrowserRouter's document listener calls `router.navigate(href)` synchronously (`ui/src/html/BrowserRouter.ts:478-482`, `504-513`, `595-616`), and `go()` writes `history.pushState` before the route is published (`ui/src/Router.ts:1829-1843`). The Options have no switch for this (`BrowserRouter.ts:128-151`).
- The handlers of the view run in a capture listener on the container (`ui/src/html/internal/dom.ts:723`), before the router's bubble listener on `document`. A handler with `{ preventDefault: true }` cancels the click when it returns a message (`ui/src/View.ts:122-149`, `dom.ts:391-410`). The router then skips it (`BrowserRouter.ts:505`). The click payload carries the modifier keys (`ui/src/html/Html.ts:287-297`).
- `update` pushes later with `Router.push(AppRoute, route).pipe(Command.asNoop)` (`Router.ts:323-343`). The route on screen is the root's Model; the URL is the Router's (`Router.ts:13-22`). Back and Forward arrive through `Router.subscription` (`Router.ts:732-736`) and cannot be blocked (`Router.ts:1958`). `Router.location()` exposes `action` (`Router.ts:118-135`, `209`).
- A Command can await `X.get(args)`, which returns a fresh value or joins a fetch (`ui/src/Query.ts:244-262`), because the query cache is a framework service in Command bodies (`ui/src/Command.ts:283-316`). `peek` reads without fetching (`Query.ts:287-297`). `Router.prefetch` never reports when it is done (`Router.ts:977-988`).

**Consequence.** Bafle's design carries over: the intention lives in the Model, `OpenPage` loads and waits for the pictures, and the push happens on commit. Back and Forward hold the screen while the same Command loads. BrowserRouter is mounted with `scroll: false, focus: false, announce: false`, because at settle it restores the window scroll, moves focus and announces the old page's `h1` (`BrowserRouter.ts:319-362`). Snapshots are dropped at settle (`Router.ts:2041-2051`), so a page mounted late starts from `init` and reads the warm cache. Spike 5f proves it (`test/ui/spikes/firstFrame.test.ts`), with one change to the design: see "What the spikes found".

### 2. Keeping pages mounted (navigation rule 9)

**Answer.**

- `h.keepAlive` keeps the same node objects but moves them into a DocumentFragment while the child is not written (`ui/src/internal/keptRun.ts:252-276`, `ui/src/html/BrowserHost.ts:220`), and nothing saves inner scroll (`dom.ts:189-217`, `906-925`).
- A child written inside a `hidden` element stays a normal child. It pairs by component and key, its props update in place, and toggling `hidden` is an attribute patch on the same node (`ui/src/internal/kernel.ts:1330-1347`, `1385-1431`, `1495-1516`). The guide names this as the way to keep a child with fresh props (`ui/AGENTS.md:97-104`).
- A different component or key at a position is replaced (`kernel.ts:1357`, `1442-1454`). View functions and `h.lazy` are no identity boundary (`ui/src/View.ts:2298-2328`).
- The Router saves window scroll only (`BrowserRouter.ts:321-343`, `415-421`).

**Consequence.** Every page in the document is written on every render in its own keyed `PagePlace`, hidden and inert while it is kept, never through `keepAlive`. The kept album, artist, playlist, genre and station places are keyed by the page's id. Subscriptions and Mounts of hidden pages keep running, so the ones that must pause are gated on the Model. Spike 5b confirms it (`test/ui/spikes/keptPages.test.ts`): a hidden place keeps the same `<img>`, still complete, and its `scrollTop`, and its child takes new props while hidden. `keepAlive` keeps the same node objects too, `<img>` included, but parks them in a DocumentFragment, so `scrollTop` comes back as 0, and a kept child shows the props it had when it was parked.

### 3. View transitions (How it looks 3 and 4, playback rules 10, 11 and 13)

This answer was refuted in part; the corrected answer is used.

**Answer.**

- (a) A step names its types with `$.viewTransition(types)` (`ui/src/Component.ts:1046`, `1203-1209`). The types of one flush are merged as a set (`Component.ts:1213-1217`, `1295`, `ui/src/internal/transitionRun.ts:19-23`). They are passed to `startViewTransition({ update, types })` only where `ViewTransition.prototype` has `types`, otherwise the transition runs untyped. Reduced motion skips it (`dom.ts:746-760`). Types asked for while the callback is pending are dropped (`Component.ts:1003-1006`).
- (b) A step cannot veto another step's request; `skipTransition` runs only on dispose (`dom.ts:989-991`). BrowserRouter passes `hasUAVisualTransition` (`BrowserRouter.ts:35-36`, `373-376`), and `publish` stills every root during the synchronous delivery of that pop (`Router.ts:1670-1696`, `transitionRun.ts:24-32`). That covers neither a page that arrives later nor CSS or script motion, and `Location` carries no flag (`Router.ts:118-125`).
- (c) Corrected: `BrowserHost.mount` offers no hook (`BrowserHost.ts:421-449`), but `BrowserHost.makeHost` is public (`BrowserHost.ts:198-202`). A host spread from it with a `viewTransition` of its own, mounted through `Renderer.layer` and `Renderer.mount` (`ui/src/Renderer.ts:431`, `776-806`), misses the DOM fast path's identity lookup (`BrowserHost.ts:273-278`, `ui/src/internal/runtime.ts:381-392`). The runtime then calls `host.viewTransition(update, types)` before the flush renders, and that hook may veto or retype (`Renderer.ts:180-188`, `runtime.ts:192-194`). The cost: it leaves `mountRoot` (hot reload, devtools, the default scheduler; `BrowserHost.ts:583-628`), and it has to redo the reduced-motion and types checks itself.
- (d) No patch is needed. Effect UI never swaps the container for a placeholder, and a failed root is replaced in place by its fallback (`kernel.ts:468-555`). The crash view becomes `MountOptions.fallback` (`BrowserHost.ts:428-433`).

**Consequence.** By default the decision moves into the Model:

- One pure `transitionOf(before, after)` in the App's update wrapper keeps every veto: keyboard input, a screen-width change, a swiped-away sheet, the same page.
- Whether the outgoing list shows a picture of the item is derived from the kind of list it was chosen from (`RowLead`, PlayOrigin). `cameOver` becomes a Model field.
- PlayerProvider asks for `choose-track` and `island-appears`, and ExpandedPlayer for the face turns. Those are the only steps of their flushes that ask, and Stories assert the merged `viewTransitionTypes` for each case.
- `canSelectCover` becomes a constant read once.

Spike 5e found transitions that cannot be derived, so Bafle mounts through the custom host and keeps `entry.ts`'s document reads at the edge: see "What the spikes found". Bafle keeps its own capture `popstate` listener and `data-shown-by-browser` either way, with `LetGoOfBrowserDrawing` running after `HtmlCommand.WaitForPaint` (`ui/src/html/HtmlCommand.ts:462-509`).

### 4. Sound inside the tap (playback rule 5)

**Answer.**

- The click runs the handler, `update`, and the issuing of Commands synchronously (`dom.ts:159`, `382-410`; `kernel.ts:598-645`, `655-664`; `ui/src/internal/commandRun.ts:544-618`).
- An ordinary Command is then forked as `Effect.andThen(Effect.yieldNow, effect)` (`ui/src/internal/fork.ts:39-51`). Under BrowserHost's default `HtmlScheduler` the body runs in a new task (`ui/src/html/HtmlScheduler.ts:40-46`, `144`, `205-239`).
- Public Command options are `args`, `stream`, `mode` and `group` only (`Command.ts:276-280`). The `onCommit` path is `@internal` (`ui/src/internal/services.ts:288-299`), and a requested view transition holds the flush it runs from (`kernel.ts:766-771`, `792-798`).
- `BrowserHost` uses `HtmlScheduler` only when the caller provides no `Scheduler` (`BrowserHost.ts:611-617`). `onScheduler` then delegates to the caller's (`runtime.ts:942-955`).
- `fork`'s `withScheduler` puts the executor's scheduler over the instance's context (`fork.ts:55-62`). So a Scheduler given through `Component.provide` loses to `HtmlScheduler`, and the override has to wrap the whole mount.
- `new Scheduler.MixedScheduler("async", setImmediateFn)` accepts a microtask function (`fx/Scheduler.ts:195-205`).
- A Mount body runs inline at commit (`ui/src/internal/mountRun.ts:76-84`), and a listener it attaches runs in the event's own task.

**Consequence.**

- The UI entry provides `Layer.succeed(Scheduler.Scheduler, new Scheduler.MixedScheduler("async", (f) => { let on = true; queueMicrotask(() => on && f()); return () => { on = false } }))` around `BrowserHost.mount`. Command bodies then start in a microtask of the tap's task, as under Foldkit. StartPlayback stays an ordinary `concurrent` Command whose first act is `engine.start`.
- `AudioEngine` gains a synchronous, idempotent `unlock` called from a shell Mount's trusted capture listener. Spike 5c made this the first line, not the second: see "What the spikes found".
- `Refused` stays visible on the island.
- Spike 5c measures in which task `play()` runs, and the check on an iPhone gates step 15.
- What this costs: Effect's own fibers no longer yield to paint between tasks, as under Foldkit. The dock's motion and the 250 ms progress are measured under it.

### 5. Coverage of the view builder

**Answer.** Everything maps, apart from the gaps listed below:

- Every HTML tag Bafle uses is a builder (`Html.ts:1354-1462`).
- Every SVG attribute Bafle uses is typed per tag (`Html.ts:1534-1690`).
- `.attr` takes any name (`View.ts:1625-1660`).
- `.key`, `.onMount` (one per element, `View.ts:1735`, `1772-1775`), `.on` with `preventDefault`, `.popover(mode, open)` (`Html.ts:1105`), and `capturePointer` on `pointerdown` (`Html.ts:667-669`).
- Two corrections were added: `createLazy` becomes `h.lazy(fn, ...args)`, keyed on its first argument with `fn` declared at module level (`View.ts:2160-2236`). `childAttributes` becomes attributes set on the builder handed to a headless part, whose layer merges token attributes (`View.ts:164-198`).

Gaps:

1. **`feGaussianBlur` and every other `fe*` tag are missing from `svgTags`** (`ui/src/html/internal/elements.ts:4-30`, checked). Other tags are created in the HTML namespace (`dom.ts:771-772`).
2. **There is no `style` element** (`Html.ts:1758-1762`), and HtmlHead has no inline style (`ui/src/html/HtmlHead.ts:263-459`).
3. **Events do not bubble to outer handlers.**
4. **There is no `pointerenter` or `pointerleave`** (`Html.ts:770-796`).
5. **There is no pointer drag with a ghost.**

**Consequence.**

1. A `pnpm patch` of `@effect/ui` adds the `fe*` tags. It replaces `patches/foldkit@0.170.0.patch` as the one patch, and the same change is proposed upstream.
2. `artworkFlightRules` moves into `view/pageTransitions.css`, keyed on `[data-flight]`, which also fits styling rule 2.
3. The sheet's Escape becomes a document subscription.
4. Mounts keep handling the pointer events they already handle.
5. The queue gets `QueueReorder`.

### Other answers that shape the plan

- **The timeout must be a failure.** A fetch that interrupts itself reverts and stores nothing (`Query.ts:5800-5808`). So the 10 s timeout is `timeoutOrElse(… → Effect.fail(new Unreachable()))` inside each fetcher, which keeps rule 3's "a request with no answer after 10 seconds is a failure".
- **The fetch's 10 s is not the tap's.** The cache makes one call per entry, a `get` that finds one on the way joins it (`Query.ts:5676`), and a `get` given up on leaves the call running for the cache (`leave`, `Query.ts:5958-5966`). So a page asked again while an abandoned call for it is unanswered, or a section chosen while `AskAhead` is asking it, fails when that older call runs out: a tile tapped at 9 s into a hung call breaks about 1 s later (pinned in `test/ui/protocol.test.ts`). The Foldkit app gives every intention a request and a 10 s of its own (`asking` in `command.ts`), and an ahead request that fails is said nowhere while the listener's own goes on. So `OpenPage` keeps the tap's wait itself: its `get` runs under its own `timeoutOrElse(REPLY_TIMEOUT → Unreachable)` from the tap, and an `Unreachable` that comes before that deadline from a call it joined (`peek` said `waiting` just before its `get`, `Query.ts:5295-5300`) is asked again once (a stored Failure is stale, so the next `get` calls the catalog). A reply ahead is then taken when it comes, and a failure is said 10 s after the tap and not before, as in the Foldkit app; a call `OpenPage` started itself fails as it fails.
- **NotFound is a Success.** A Failure is always stale and would be fetched again on every watch (`Query.ts:5282-5288`). So NotFound is `Option.none`, which keeps rule 7.
- **Defects become `Unreachable`.** A defect that escapes a fetcher fails the component that queries it (`Query.ts:5744-5767`), so `asking.ts` turns every cause other than an interrupt into `Unreachable`.
- **Explicit invalidation drives refreshes.** The cache refetches watched stale entries on visibility and connectivity edges (`Query.ts:1665-1704`). With `staleTime: "Infinity"` on every catalog query, those edges refetch only failed entries, and Bafle's own `RefreshPage` and `invalidate` drive rule 4. `StationDetail` is never invalidated, so a station is dealt once.
- **Search's debounce.** It goes through at once for a fresh or in-flight entry (`ui/src/internal/queryRun.ts:391-427`). With `Infinity`, a term searched before shows at once, and `WaitForTypingPause` asks it again behind its results (rule 8). Spike 5g confirms it.
- **The connection's first value.** `onConnectivity` sends the current value at start (`ui/src/html/HtmlSubscription.ts:1026-1092`), so `update` ignores a value equal to `model.connection`.
- **Wait spans.** Each Command runs under a root span named after it (`commandRun.ts:210-217`), and a fetch reached through `get` starts its own trace (`Query.ts:5029-5048`). So the waits are measured around `get` in `OpenPage` and `AskAhead`, and `OpenPage` annotates its span with the page kind. `timing.ts`'s `nameOf` reads that annotation, so the measures stay `AlbumDetail: pictures` as `CLAUDE.md` rule 1 cites them.

## What the spikes found

Each spike is a test under `test/ui/spikes/`, run in Chromium, with a counterpart that shows it can fail, and each was checked by a second reader against the installed source.

- **5a, links (holds).** `AppLink` as planned: an href, and a `click` handler with `{ preventDefault: true }` that sends `ClickedLink` for the primary button with no modifier key, and `undefined` otherwise. A plain click moves neither the URL nor the history; `Router.push` from `update` then adds exactly one entry; a modified click reaches the browser untouched. A plain anchor is followed at once. For tests: a harness that mounts with the Router builds its Layers for the mount's whole life (`Layer.launch`, or `Layer.buildWithScope` into the test's Scope); wrapped in `Effect.provide`, the Router's document listener is removed before the first click. On a Mac a real Control+click is a `contextmenu`, so tests dispatch it.
- **5b, kept pages (holds).** As in answer 2. Pages stay in hidden places; `keepAlive` is never used for a page.
- **5c, sound inside the tap (holds in part).** Under `MicrotaskScheduler` (`src/ui/scheduler.ts`, which the entry and the spikes share) a Command's body runs inside the click's own dispatch, before the click reaches the window, with no task in between; under `HtmlScheduler` it runs in a later task. A transition asked in the same update does not move it out. But while a view transition is held, from `startViewTransition` until its update has run, a message to a component whose ancestor is dirty waits and is sent again in a later task (`ui/src/internal/transitionRun.ts:33-39`, `kernel.ts:603-606`), out of the gesture. `PlayerProvider` is a child of `App`, which is dirty in exactly the flushes that ask for a page's transition, so a key or a system control pressed in that window starts its Command outside the gesture. So `unlock` is the first line: a shell Mount's capture listener for trusted `pointerdown` and `keydown` calls `AudioEngine.unlock` in the event's own task, whatever the kernel does after. `navigator.userActivation.isActive` tells nothing in Chromium (it stays true for seconds), so the tests rely on the order of tasks. Still to do: `pnpm dev:ui --host` on the LAN and a first tap on an iPhone that must sound, before step 15.
- **5d, SVG filters (holds).** `pnpm patch` works on the pkg.pr.new snapshot: `patches/@effect__ui@0.0.0.patch` adds `feGaussianBlur` (the one filter Bafle draws) to `svgTags` in the runtime (`dist/html/internal/elements.js`), the types (`dist/html/Html.d.ts`, with its attributes) and the source the skill reads. It is keyed `@effect/ui@0.0.0`, the version of every snapshot, so a new snapshot re-applies it, and `pnpm install` fails loudly if upstream changed those lines. It stays beside Foldkit's patch until step 20.
- **5e, view transitions (holds in part).** Under `BrowserHost`, `$.viewTransition(types)` reaches `document.startViewTransition` with those types. A host spread from `BrowserHost.makeHost(document)` with a `viewTransition(update, types)` hook, mounted with `Renderer.mount` under `Renderer.layer(host)` and `Html.Host`, is called before the flush renders and can veto (call `update()` itself) or retype. From the two Models alone `transitionOf` can derive: the keyboard and screen-width vetoes, the queue column, the face turns, the same page, section against detail, a sheet swiped away, the player opening and closing, `choose-track` and `island-appears`. Two cases need the document: `answersBrowser` (the browser drew the history move itself) and `hasPicture` (whether the outgoing screen draws a picture under the flight's name), which decides open-detail against push-page, close-detail against pop-page, `choose-track` for Next, Previous and media keys, and every move with no tap behind it (Back, Forward, a direct link). So the shell mounts through the custom host from step 11 on, and the hook keeps `entry.ts`'s reads. Leaving `mountRoot` costs what it provides: the default scheduler (Bafle provides its own), hot reload, devtools, and the document services (`GlobalEvents`, `AnimationFrames`, `MediaQueries`, `Images`, `Visibility`, `Connectivity`), each to be provided by hand or shown unneeded in step 11. The hook redoes the checks `dom.ts` makes before starting a transition (support, reduced motion, typed transitions) and catches `ready` and `finished`. The spike does not show that the update is drawn inside the transition's callback; step 11 checks it with the first real transition.
- **5f, the first frame (holds).** A page mounted on `SucceededOpenPage`, after `OpenPage` awaited `get`, never puts Initial in the document, under either scheduler, and its own watch joins the stored result without fetching again. `OpenPage` has to be a `Command.Service`: a `Command.make` body may need framework services only, and `get` needs the query's service. Its layer yields the query services it calls and provides only those to the body: capturing the whole build context with `Effect.context` would also carry the layer's Scope and span. `peek`, which needs only the cache, works in any Command and never fetches.
- **5g, Search's cache (holds).** With `staleTime` and `idleTimeToLive` at `"Infinity"`, a term searched before shows its results at once, with no debounce and no fetch, and a new term keeps the previous results, busy, while it waits. Asking a known term again behind its results is Bafle's own `WaitForTypingPause` and `invalidate`; the runtime would not do it, and a lower `staleTime` would show the previous term for the debounce first. Step 13 tests the invalidation.
- **5h, the clock (holds).** A `TestClock` provided around the mount reaches the sleeps of Commands and Subscriptions under `BrowserHost` in the real document, and wraps the app's Scheduler. The picture driver uses it: everything on Effect's Clock stands still until a scenario adjusts it (the 400 ms activity delay, `PICTURE_WAIT`, the 10 s timeout, the typing pause, the marquee, `SOUND_PLACE_EVERY`, staleness); promises, images, animation frames and timers inside Mounts still run on real time. Give `TestClock.layer` a `warningDelay` so a scene that never adjusts is quiet.

## Strategy

The spine comes from **side-by-side**: the Effect UI app is built under `web/src/ui/` with its own entry and dev server (`pnpm dev:ui`, `build:ui`), and it runs from the scaffold on. The kept pictures are the oracle for both apps through one scenario format and two drivers. A `PORTED` list of picture names grows commit by commit, and the Effect UI driver runs only those.

Two ideas come from **in-place**:

- Small Foldkit-side preparations land first and are proven by today's pictures: `artworkFlightRules` into CSS, the sheet's Escape on the document, and a round-trip test for `route.ts`.
- The queries land early with their own protocol test.

One idea is dropped from side-by-side: moving the pure helpers into `src/shared/`. The UI tree imports them where they are, so merges from `main` meet no renames.

From **islands**, only the discipline is kept: leaves take small props and report through events. Custom elements are not used. Each element root has its own query cache (`BrowserHost.ts:720`), a transition started in one runtime cannot be seen from the other, and all the glue would be thrown away at the flip.

Why this choice:

- It is the only strategy in which the new app runs, and is compared pixel for pixel, long before the switch.
- The rules a still picture cannot see get an early spike each: rule 2 (links), rule 5 (sound), rule 9 (kept pages), the transitions, and the `fe*` patch. Each spike stays as a regression test.
- The ending is one move of `src/ui/` and one deletion.

| Strategy                                    | Risk to the rules (10 = least) | Keeps the branch verifiable | Total effort (10 = least) | How cleanly it ends | Total |
| ------------------------------------------- | ------------------------------ | --------------------------- | ------------------------- | ------------------- | ----- |
| in-place                                    | 6                              | 6                           | 6                         | 7                   | 25    |
| side-by-side                                | 7                              | 9                           | 5                         | 8                   | 29    |
| islands                                     | 4                              | 6                           | 4                         | 4                   | 18    |
| chosen (side-by-side spine with the grafts) | 8                              | 9                           | 6                         | 9                   | 32    |

What the chosen strategy accepts:

- Two copies of the views live on the branch for weeks. Visual changes on the branch are frozen. Fixes merged from `main` into Foldkit files are ported into `src/ui/` by hand in the same merge commit.
- CI builds both apps and runs the ported pictures twice.
- The switch of routing and the player is still one step, step 19. By then every picture and every spike has already passed on the Effect UI side.

## Steps

Order: steps 3, 4 and 5 come before step 2. The spikes of step 5 can change the plan, and the scenario format of step 2 depends on what the Effect UI driver can do (a memory router, a fake catalog, a fake engine), which the scaffold and the spikes settle.

Rules for every step:

- Each step is one commit, pushed to `effect-ui`.
- No step runs CI's "Draw the pictures again" dispatch, except step 8, which adds pictures on purpose, in a commit of its own.
- Every step is verified by `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build` and `pnpm test` in CI, plus what the step names.
- On the Mac, the local pictures drawn at step 1 are the A/B reference.

1. **The plan and the fence.**
   - Touches:
     - this file, `web/EFFECT_UI_MIGRATION.md`;
     - an override in `web/.oxlintrc.json` for `src/ui/**` and `test/ui/**` that forbids imports of `foldkit`, `@foldkit/*` and `@alchemy.run/domain`'s Foldkit module, with Foldkit's plugin off there.
   - Locally, `pnpm draw-pictures` from this commit gives the Mac's A/B base. Nothing else changes.
   - Verified by lint and format.
   - Green: everything, unchanged.
2. **Scenarios for the visual tests, Foldkit driver.** Done.
   - Touches: `test/visual/models.ts` becomes `test/visual/scenarios.ts`. Each scenario is a URL, catalog answers per query (a value, `"waiting"` or a rejection), engine reports, and listener steps. `test/visual/draw.ts` keeps `looksAs` with `scenario:` in place of `model:`, and the four `*.visual.test.ts` files change only that key.
   - Verified by all 82 kept pictures passing in CI with no dispatch, which proves the scenarios reach the same states.
   - What was done:
     - A scenario is `{ url, catalog, steps }`. `catalog` gives each query, by the Api's own name (`HomeFeed`, `AlbumDetail` and the rest), its answers in the order it is asked, the last again past the end and none for a query left out, as `makeCatalogFake`'s script does; each answer has the shape of `Answer` in `test/ui/layers.ts` without `Later` (`value(…)`, `missing`, `unavailable`, `waiting`), so the Effect UI driver hands it to its fake as it is. `steps` are, in order, what the listener does (`PressedLink`, `PlayedTrack`, `ScrolledDown`, `ChoseFromRowMenu`, `ChoseFromPlayerMenu`, `OpenedQueue`, `OpenedQueueColumn`) and what the engine says of its latest order (`EngineSaid`). The file imports only the domain's types, `audioEngine.ts`'s phase and `playOrigin.ts`.
     - The Foldkit driver (`reached` in `draw.ts`) opens the app with its own `init` at the URL, tells it the screen first, as the window does, and folds `update` over what it hears: the catalog's Commands are answered from the scenario with their own request ids, `NavigateInternal` comes back as `ChangedUrl`, an engine report carries `lastOrder`, and no other Command runs. So a section asked for ahead is answered when the scenario answers its query: `homeStale` is now Home answered, New answered ahead, New and Home chosen again and Home refused the second time it is asked.
     - The pieces' Foldkit map (`pieces.visual.test.ts`) takes scenarios too, so no Model is written by hand in the visual tests any more.
     - All 137 pictures pass on the Mac against the local ones drawn from the commit before, and in the arm64 build of CI's image against the kept ones but the four that fail there and pass in CI (`album-phone-dark`, `island-phone-dark`, `island-docked-phone`, `home-phone-dark`).
     - Real CI passes every kept picture with no dispatch (run 46197741607, on 60ae6a3).
   - Green: everything.
3. **The address table.** Done in its own commit.
   - Touches: `test/routeTable.ts`, every address the app may be given, the place it leads to and the address the app writes back, as plain data that names no framework; and `test/route.test.ts`, which holds the Foldkit routes to it both ways. Step 4's `test/ui/routes.test.ts` holds `AppRoute` to the same table.
   - The other two preparations first planned here were dropped. `artworkFlightRules` writes one rule per id, so it cannot move into a static sheet: on the Effect UI side, where there is no `style` element, a Mount keeps those rules in a constructed sheet in `document.adoptedStyleSheets`. The sheet's Escape becomes a document subscription when the sheet is ported (step 16); doing it first on the Foldkit side proves nothing the port will not prove again.
   - Green: everything.
4. **Scaffold the UI app.**
   - Touches:
     - `web/index-ui.html`, `web/vite.ui.config.ts`, the scripts `dev:ui` (another port) and `build:ui` (to `dist-ui`), and `build:ui` added to the CI workflow;
     - `src/ui/entry.ts`: `BrowserHost.mount` with `fallback`, `BrowserRouter.layer({ routes: AppRoute, scroll: false, focus: false, announce: false })`, the microtask Scheduler, the address tidied before the Router reads it (`tidiedAddress`: an escape that does not decode is written `%25`, since `Route.resolve` gives no route for a path segment that does not decode, `Route.ts:853-857`, and the Router dies on it, `Router.ts:1467-1473`), and a failed launch logged and shown in `#root`, which `fallback` does not cover. `FetchHttpClient` and `CatalogConnection` come with the queries that use them (step 6), and the Tracer with the waits it writes (step 11);
     - `src/ui/routes.ts` (`Route.union`);
     - an `App` that draws only the shell's frame, with `restore: false`;
     - `test/ui/routes.test.ts`, which runs step 3's URL table against `AppRoute`, each given address to its place, each place to its written address, and each written address back to its place, as three tests, plus the addresses with an escape that does not decode, through `tidiedAddress`. Every given address leads to the table's place but `/track/`. Four entries are `test.fails`, each with its NOTE, and wait on a decision before step 19:
       - a search's spaces are printed `%20` by Effect UI and `+` by the table (`/search?q=daft%20punk`, `/search?q=daft+punk`, `/search?q=%20%20`): Route prints a value with `encodeURIComponent` (`Route.ts:532-543`), and a Schema on `q` cannot write `+`, which is escaped again. Both forms are read as the same term. Either the table writes `%20`, or the Router is patched.
       - `/track/` is NotFound `/track` in Effect UI and NotFound `/track/` in the table: Route strips a trailing slash before it matches (`Route.ts:849-851`), and the BrowserRouter replaces the address with the tidied one. Either the table drops the slash for NotFound as it does for the sections, or the difference is kept, since both say the page is not there.
   - Check that one copy of `effect` resolves (`pnpm why effect`) and keep the `optimizeDeps` note in `vite.config.ts` true for both configs.
   - Verified by typecheck, `build:ui` and the routes test, which runs the table with the four known differences above marked, and not with identical printed URLs.
   - Green: everything, plus the UI build.
5. **Spikes, each kept as a browser-mode test under `test/ui/spikes/`.** Done: every spike holds or holds in part, and what each found is in "What the spikes found". The iPhone half of 5c is still to do, and gates step 15.
   - a. An `AppLink` click leaves `location` and `history.length` unchanged until `Router.push`. A modified click passes through.
   - b. A page in a hidden place keeps `scrollTop` and the identity of its `<img>` across a round trip, and `keepAlive` loses the `scrollTop`.
   - c. Under the microtask Scheduler, `engine.start` runs before a `MessageChannel` marker posted in the click fires, even with `choose-track` asked in the same update. Under `HtmlScheduler` it runs after. Then `pnpm dev:ui --host` on the LAN, and a first tap on an iPhone that brings the island must sound.
   - d. `pnpm patch @effect/ui` adds the `fe*` tags to `svgTags`, and an `feGaussianBlur` built with `h` blurs.
   - e. `transitionOf` from the Model gives the right merged types for every case in `main.ts:2090-2192`. If a case cannot be derived, a custom host built with `BrowserHost.makeHost` and `Renderer.mount` vetoes it.
   - f. `OpenPage`'s `get`, followed by mounting the page, paints Success on the first frame.
   - g. A debounced `CatalogSearch` entry at a term cached with `Infinity` shows its Success at once.
   - h. A `TestClock` reaches Command bodies under BrowserHost, or the picture driver stubs those timers.
   - Green: everything. A spike that fails stops the plan at the rule it guards, and this file is revised before going on.
6. **Catalog queries.**
   - Touches: `src/ui/catalog/CatalogError.ts`, `src/ui/queries/asking.ts` and the 11 query files, `src/ui/queries/catalogLayer.ts`, `FetchHttpClient` and `CatalogConnection` in `src/ui/entry.ts` (deferred from step 4), `src/ui/view/firstPictures.ts` keyed by route kind and value (built from the current one's choices), and `test/ui/protocol.test.ts`.
   - The test runs over `WorkingCatalog`, `BrokenCatalog` and a client that throws. It covers values, `Option.none` for each NotFound, `CatalogUnavailable` and `Unreachable`, and a 10 s timeout under `TestClock`.
   - The new app asks `/api` on its own origin, as the Foldkit app does, and its Vite server answers nothing there: `vite.ui.config.ts` sends `/api` on to the app Worker `pnpm dev` runs (`BAFLE_DEV_APP`, `http://localhost:1337` unless `alchemy dev` took another port), so `pnpm dev:ui` needs `pnpm dev` running beside it, for the iPhone check of 5c too.
   - Green: everything. The Foldkit catalog stays in use.
7. **Services and fakes.**
   - Touches:
     - `src/ui/services/DocumentGestures.ts` and `MediaSession.ts`, each with a browser Layer and a fake (`makeFake`). `DocumentGestures` gives the pages' scroll, the touches, the input method, the drag under Search's field and the read of where a page stands (`MeasureReturnedPage`'s), and builds the dock's two moments (`wentDown`, `reachedTop`) from them by the rules of `src/subscription.ts`, ported; the ids it reads by are in `src/ui/view/documentIds.ts`, with the Foldkit app's values;
     - `AudioEngine` gains `unlock` in `player/audioEngine.ts` and `htmlAudioEngine.ts`, which the Foldkit app ignores: a plain function, which calls `load()` on the element while it has never held a source and does nothing once it has one, so it is never heard, changes no track and says nothing. WebKit lifts an element's gesture restrictions on a `load()` made in a media gesture, and counts `touchstart` as one; whether a touch's `pointerdown` is dispatched under one on an iPhone is not known, and the HTML standard counts a touch as user activation only on `pointerup` and `touchend`. So step 11's capture Mount calls it on trusted `pointerdown`, `pointerup`, `touchend` and `keydown` alike, which is harmless, and the iPhone check of 5c settles it;
     - `test/ui/layers.ts` with `makeCatalogFake` (answer sequences per read: a value, NotFound, `CatalogUnavailable`, no reply, or one of those later on Effect's clock), `makeEngineFake` (the Foldkit tests' recording engine, ported, with reports a test says), the two services' fakes, `makeFakes` for all of them, and `withHeldClock`. No timer is stubbed: spike 5h replaced the stubs with a `TestClock` provided around the mount, `TestClock.layer({ warningDelay })` built over the app's `MicrotaskScheduler` provided outside it, as `test/ui/spikes/clock.test.ts` does.
   - Verified by `audioEngine.test.ts`, extended for `unlock`: on a stubbed element it is idempotent, says nothing and leaves a loaded or sounding track as it was, and on a real one in Chromium a trusted press reaches it, its `load()` runs and no media event follows. That a later start sounds there is no evidence for `unlock`: Chromium lets the page sound by the document's user activation, which the press gives with `unlock` or without it, so only the iPhone check of 5c shows what `unlock` does. Also `test/ui/documentGestures.test.ts` and `mediaSession.test.ts`, over the real document in Chromium, each with a block run over the browser's Layer and the fake alike (every stream of `DocumentGestures`, the dock's two moments under the real debounce, and that each stream lets go of its listeners when it ends; the system's controls held only while listened to); and `test/ui/layers.test.ts`, which holds the catalog's and the engine's fakes to the real thing.
   - Green: everything.
8. **Piece pictures, added on purpose.**
   - Touches: `test/visual/pieces.visual.test.ts` with a small Foldkit harness for tile states (rest, opening, failed), row states (rest, sounding, failed, no audio), a row menu open, the island on phone and desktop, the sheet's head, and a queue row. Dispatch "Draw the pictures again" once, and look at the commit CI makes.
   - What both drivers share names no framework: `test/visual/pieces.ts` gives each piece's name, its state as plain values (which track or tile, opening or failed, sounding, refused, no audio, menu open, which lines of the island travel) and, per screen, its stage; `test/visual/frame.ts` says what a stage is. A stage is the picture's size, each element's box in it (where it stands and the width it is laid out at), the ground token round it, and the edges where that ground ends short of the room the piece wants (the screen's edge, or the queue column's panel). The Foldkit driver draws each piece where the app draws it, holds the document to the state and the stage, and fails if either differs.
   - Green: everything, with more pictures.
9. **Leaf views.**
   - Touches: `src/ui/components/*` as in the table, with the menu variants renamed to the kit's attributes as whole class lists, and `test/ui/pieces.visual.test.ts` mounting each piece with `BrowserCase.mount` (`ui/src/html/testing/BrowserCase.ts:20-60`) under the same picture names.
   - The Effect UI driver reads `test/visual/pieces.ts`: for each picture it builds the stage (a box of the frame's size on the screen named, painted with the ground token, the piece placed at its box and laid out at its width), gives the piece its state as props, and gives it what its variants read off the ancestors the app draws it in (the dock's and the list's attributes, the screen). Its pictures are the Foldkit driver's: `resolveScreenshotPath` in `vitest.config.ts` sends a `*.visual.test.ts` under `test/ui` to `test/visual`, so both compare with the same files, in CI and on the Mac.
   - `PORTED` += the piece names.
   - Green: everything, with both drivers on the pieces.
   - 9a, done: the pieces that have pictures of their own. `Icon`, `Artwork` (with `Cover` and the flights), `Likeness`, `Record` (with the wash and the failure over a tile), `Tile` (every kind's), `TrackRow` (with `RowMenuControl`), `Control` (`IconButton`, `Pill`, `PressButton`) and `Feedback` (`Said`), with the pure helpers in `src/ui/view/layout.ts` and `src/ui/view/track.ts`. `PORTED` holds every tile and row picture: `tile-*-rest`, `tile-album-opening`, `tile-album-failed`, `row-rest`, `row-album-rest`, `row-sounding`, `row-failed`, `row-no-audio`. What the review of 9a settled:
     - ui-kit's `Button` writes `type` and the disabled attributes but no `tabindex`, where Foldkit UI's `Button.view` writes `tabindex="0"`, which is what puts a button in Safari's order of focus. `PressButton` in `components/Control.ts` is the ui-kit `Button` with that attribute, and every control the Foldkit app draws with `Button.view` is drawn with it. A menu's trigger is not: Foldkit UI's `Menu` writes none.
     - `RowMenuControl` draws the Foldkit menu's wrapper and trigger with what Foldkit UI's `Menu` writes on them (the trigger's `id`, and while open `aria-controls`, `data-open` on both and the trigger's `position: relative; z-index: 1` over the backdrop), from the menu's id the caller passes. Step 10 replaces it with ui-kit's `Menu`, which must write the same.
     - A tile is drawn in its shelf or its grid (`Shelf`, `TileGrid`), and a row of New's chart in its list (`TrackSection`, in columns with `Turning`), laid out in the page's column, inside the region the page scrolls in, at the place on the screen where the Foldkit app draws it. So `tile-genre-rest` holds the Genres grid's width too. An album's row is still drawn alone at its box, until the album's page is ported.
     - What CI's image showed (reproduced in the arm64 build of its Playwright image): the picture of a piece goes by where it is drawn as well as by what it is. A stage with a row of tiles laid wider than the screen made the document scroll sideways, and the browser then drew the failure over a tile in a layer of its own: its words grey where the kept picture has the screen's colour-fringed type, about 630 pixels off. A piece drawn at another place on the screen, or at another place in the layer it is drawn in, came out a few levels apart at curved edges (`tile-artist-rest-desktop`, `row-failed-desktop`). So a stage says where it stands on the screen (`at`, held by `framed`), and the Effect UI driver draws each list in the page's region and column as the app does, never wider or taller than the screen. On the Mac the app's scrollers are layers of their own, so there a row of New's chart matched only once it was drawn in its own list.
     - `tile-album-failed-phone`'s kept picture caught the browser rasterising again only the part of the page the frame changed, which drew the edge of the cover's circle a few levels apart; `tile-album-failed-phone-dark`'s caught the whole drawing, and which of the two a run drew went by its timing. The browser now draws again the whole of each square of its raster that changed (`--disable-partial-raster` in `vitest.config.ts`): both drivers draw the same pixels on every run, and both fail `tile-album-failed-phone` by 7 until it is drawn again in CI.
   - 9b, done: the leaf views with no picture of their own, as plain view functions with the Foldkit originals' markup and class lists. `components/Page.ts` has `PageBox` (the page's scrolling box, `pageAttributes`), `PageTitle`, `PageData`, `Sections`, `SectionPage`, `DetailPage`, `DetailHead` and `DetailHeadPlaceholder`, drawn from a query's `AsyncResult` (Initial is nothing yet, a Failure with a success before it shows that success, a Failure with none that is asked again is nothing yet as the Foldkit app's `markPending` makes it, `aria-busy` is `waiting`); `Failure.ts`, `Notice.ts` (its `NoticeReason` its own), `Placeholders.ts` (the shelves', the grid's, the heading's, the row's and the lists'), `Crash.ts` (now the entry's `fallback`), `Credit.ts` (over `src/ui/about.ts`, the author's constants written again without Foldkit UI's Popover) and `DockNavigation.ts`, which writes what Foldkit UI's `Nav` wrote (`aria-current`, `data-current`) and is drawn from what the shell knows (the page on screen, the one on its way, the circle's section, Search's text), with plain hrefs until `AppLink` comes with the shell. `test/ui/leaves.test.ts` draws each case of `test/leaves.ts` (plain data) by both apps, the Foldkit one by `test/leavesByFoldkit.ts`, and holds the two to the same elements, attributes, classes and words; the navigation is compared at the end of six scenarios, each held to the state it reaches. `Shelf`, `TileGrid`, `TrackList`, `TrackSection` and `Turning` were ported in 9a. The pictures of these views are the pages' (steps 11 to 14), and `stopped-*` is the crash page's.
     - Left: the crash page sets no document title (`CRASH_TITLE` is exported for the shell's head), since `fallback` draws no head; and the piece stages in `test/ui/draw.ts` still draw a page's region by hand, to be replaced by `PageBox` when the pages are drawn whole.
10. **Kit and small components.** Done.
    - Touches: `RowMenu` over ui-kit Menu, `About` over Popover, and `Marquee` with its `Measure` mount and its `WaitToTravel` and `Travel` Commands. `RowMenu` replaces `RowMenuControl` and writes what it writes (9a).
    - Verified by a Story per component (`ui/src/testing/Story.ts:304`) and the row-menu piece pictures.
    - Green: everything.
    - What was done:
      - `components/Menu.ts` is what every menu looks like (the Foldkit app's `view/menu.ts`), its class lists written whole with the kit's names (`data-highlighted`, `data-[side=top]`, `data-starting-style`, `data-ending-style`), a reset of the box the kit places a menu by (a popover, which the browser gives a border, a ground and a scrollbar), `MENU_PLACE` (under the control, at its far end, 4 apart, 12 off the screen's edges) and `ACTION_LOOKS`.
      - `components/RowMenu.ts`: one ui-kit `Menu` for each row, keyed by the row's menu id, where the table above says one for each list. Foldkit UI's menu is one for each row, and what it writes is named after it (the trigger's `${menuId}-button`, the items' `${menuId}-items`, which the trigger names in `aria-controls` while open), so a menu for each row writes the same with no more than an `id`. A closed menu draws only its trigger. Not modal (a modal kit menu locks the page's scroll), with a backdrop over the whole screen; the page items have `closeOnClick: false`. It takes its owner's `isOpen` and three messages (`onChose`, `onRequestedOpen`, `onRequestedClose`); `rowActionsOf` and `rowMenuId` are the Foldkit app's. `TrackRow` exports `MoreContent`, and `RowMenuControl` is gone.
      - `components/About.ts` over ui-kit `Popover`, `md:hidden`, with Foldkit's `about-button` id; its picture is `home-about-phone`, a page's (step 11).
      - `components/Marquee.ts`, a component with `restore: false`, keyed by its owner (`${trackId}/title`), so other words are another line; the island's two looks are a table by line (`MarqueeLine`, `title` or `artist`) in place of a class name handed in. `WaitToTravel` and `Travel` are `switch`, and `update` keeps the Foldkit app's `run` checks.
      - Tests: `test/ui/marquee.story.test.ts` holds the Marquee to every case of the island's title in `test/island.story.test.ts`, from `Story.start` (a line that does not fit always ends with a wait or a pass under way). `RowMenu` and `About` are view functions over kit components, which a Story does not run, so `test/ui/kit.test.ts` draws them with a small owner in the real document and drives them as a listener would: the trigger's Foldkit attributes closed and open, the items, a page chosen leaving the menu open, queueing closing it, Escape and a press elsewhere closing it, an item on its way, About opened and closed by Escape, and a marquee's `Measure`. `row-menu-open-*` are in `PORTED` and match in the arm64 build of CI's image.
      - What the pictures asked: the kit's menu is in the top layer but written inside the row, so `neededBy` in `test/visual/frame.ts` leaves out what is `:popover-open` (the backdrop would otherwise make the row's frame the whole screen). Foldkit UI's menu is in the document's body, outside the shell's `antialiased`, so a Mac draws its words with the system's smoothing: `MENU_CLASS` says `subpixel-antialiased`, which only a Mac heeds. On the Mac the three pictures are then 4 to 7 pixels off, by one or two levels, in the menu's words (its own layer); not chased, since CI's image draws them the same.
11. **The shell and Home.** Done.
    - Touches:
      - the Tracer that writes the waits to the User Timing, named in `src/ui/entry.ts` (deferred from step 4);
      - `src/ui/App.ts` with `OpenPage`, `RefreshPage`, `AskAhead`, the hidden `PagePlace`s, `DockNavigation` (Bafle's own list, so the 48rem width stays the style sheet's), the notice, `HoldDockMotion`, the subscriptions, the `transitionOf` wrapper and `restore: false`;
      - `src/ui/pages/HomePage.ts`;
      - `src/ui/entry.ts` mounting the shell through the custom host of spike 5e, with the document services it then provides itself, and the `unlock` capture Mount of spike 5c;
      - the Effect UI whole-app driver in `draw.ts` (`BrowserHost.mountEffect` over `Router.memory`, `ui/src/Router.ts:2254`).
    - Verified by:
      - Stories for `OpenPage`'s Succeeded, Failed and held outcomes;
      - Plays on `Router.memory` with a `memoryHistory` for rule 2 (no history entry before the reply), rule 3 (the latest intention wins, a 10 s failure counted from the tap, also for a page whose call was already on its way, asked ahead or abandoned), rule 4 (ahead one at a time, nothing under saveData, a section chosen in flight), and offline and regained connection;
      - the `home*` and navigation pictures.
    - `PORTED` += those names.
    - Green: everything.
    - What was done:
      - `src/ui/App.ts` (`App`, and `AppNoDeps` for tests): the Model of the table above less the player's fields, which come with it (step 15); `held` and `refused` say, by address, what the shell learned of each page as it asked, and `stale` which refresh failed. `update` works on a plain outcome (the Model and the Commands, in order, as the Foldkit app's `Update.combine`) and turns it into a step, with `transitionOf(before, after)` asked of every one (`switch-section`, `open-detail`, `close-detail` and the picture's name; none for the keys, a window made wider, or a change within one page). `OpenPage` is a `switch` `Command.Service` in two groups (`forScreen`: the first load of the page on screen, which no intention cuts, and the awaited page), with the tap's ten seconds and one more ask of a joined call's `Unreachable`; `RefreshPage` invalidates and joins the refetch; `AskAhead` is `queue`d, one section at a time, and asks nothing under saveData. The waits are spans named after the page's query (`Effect.withSpan(entry.name)` round `asWait`), so `timing.ts` writes `AlbumDetail: pictures` unchanged and its `nameOf` reads no attribute. `src/ui/queries/pages.ts` says which entry a route's page is drawn from (`get`, `peek`, `invalidate`), and `src/ui/view/pictures.ts` is the picture wait, ported.
      - The places: every page in its keyed `PagePlace`, `invisible` while kept, as the Foldkit app's; a section is in the document while on screen or held, a page of one thing while on screen or held and the nearest of its kind behind. `DockNavigation` and the tiles link through `components/AppLink.ts`. Mounts on the shell: `HoldDockMotion`, `UnlockSound` (trusted `pointerdown`, `pointerup`, `touchend` and `keydown` in capture, calling `AudioEngine.unlock`) and `KeepFlightRules` (the flight rules in a constructed sheet). Subscriptions: the Router's, `onMediaQuery(DESKTOP_QUERY)`, `onConnectivity` (deduplicated), the input method and the dock's two moments from `DocumentGestures`. Focus goes by `FocusElement`, which gives it again each frame until what takes it is shown (a kept page is `inert` until the flush, which a view transition holds).
      - `src/ui/pages/HomePage.ts`, a component that watches `HomeFeed` with `About` at its head; every other page is `pages/PageToCome.ts`, its box and a title, asked for, waited for and kept as the real page will be.
      - `src/ui/entry.ts` mounts with `Renderer.mount` on `BrowserHost.layer()` whose `Renderer` is replaced by the browser's host spread with a `viewTransition` hook (`Layer.provideMerge`, so every document service of the browser's host stays): the hook keeps the Foldkit entry's reads (`hasPicture`, `cameOver`, `answersBrowser` by `data-shown-by-browser`, held by the capture `popstate` listener). The shell lets go of `data-shown-by-browser` with `LetGoOfBrowserDrawing`, two frames after every move of the URL it did not make, as the Foldkit entry does after the drawing in which the URL moved: so a page that is waited for after such a move is drawn moving when it comes, and a move drawn with no transition (the keys) is not held for the whole two seconds. The entry provides the Tracer, the audio engine and `DocumentGestures`. Checked in the browser on `pnpm dev:ui` against `pnpm dev`: Home, a tile's album taking the screen with one history entry, Back giving the focus to the tile, New held ahead and switched to at once, and the measures in `performance`.
      - Tests: `test/ui/app.story.test.ts` (OpenPage's Succeeded, Failed and held outcomes, an abandoned answer, a refresh that failed, and `transitionOf`); `test/ui/app.play.test.ts`, the app in the real document over `Router.memoryHistory` and the fakes under a held clock (rule 2, a move the browser drew itself let go of once drawn, rule 3 with the ten seconds from the tap for a page asked ahead and for one abandoned, rule 4 one at a time, under saveData and a section chosen in flight, offline and regained); `appLooksAs` in `test/ui/draw.ts`, the whole-app driver, which plays a scenario by pressing the links in the document, and `test/ui/sections.visual.test.ts` with its `PORTED` list: every `home-*` picture. There is no picture named for the navigation: it is in every one of these, phone and desktop. All match in the arm64 build of CI's image but `home-phone-dark`, which fails there for both drivers by the same 6 pixels.
      - Left: real CI is to be run on the commit. On the Mac `home-about-phone` is 3 pixels off in the popover's words, as the row menus are (step 10). A page of one thing is named by its kind in the title and in what is said until its page is moved (steps 12 to 14). A section chosen whose ask failed takes the screen with its failure; a real page mounted then will watch a stored Failure, which is stale, and ask again (step 12 decides whether the page shows the failure it was mounted with). Rows (a track or an album asked from a row's menu, the focus back to a row) come with step 14, Search's typing with step 13, the island (and the navigation drawing back, which only makes room for it) with step 15, where `AudioEngine` moves to `PlayerProvider`.
12. **New, Genres, Radio.** Done, in one commit for the three. Each has an HtmlScene with `s.loaded(...)` (`ui/src/testing/Steps.ts:447-485`) and its pictures. `PORTED` grows.
    - What was done:
      - `src/ui/pages/NewPage.ts`, `GenresPage.ts` and `RadioPage.ts`, each a component that watches its own query entry (`NewMusic`, `GenreList`, `StationList`) with the Foldkit page's markup and class lists, written by the shell in its section's place as Home is (`SectionPlace` in `App.ts`). What the four sections are told alike is in `src/ui/pages/section.ts`: how each stands, which tile's page is on its way or failed, and `refusal`.
      - The decision step 11 left: a section chosen whose ask failed takes the screen with the shell's failure, and its query is disabled (`askedUnlessRefused`) while the shell says it was refused, since a watch that starts on a stored Failure asks again (`Query.ts:5282-5288`) and would put the placeholders back over the failure. `reload` forgets the refusal of the page on screen (`forgetLoadError`), so Try again, a regained connection and the section chosen again show the placeholders while it is asked, as the Foldkit app's `markPending` does. Home follows the same rule.
      - New's rows are drawn at rest with their menus; whether one is open is the shell's (`openRowMenu`, closed when another page takes the screen). The page says a row pressed (`RequestedPlay`) and a choice from a menu (`ChoseRowAction`), and the shell does nothing with either yet.
      - Tests: `test/ui/sections.scene.test.ts` (each page's placeholders, what it shows once loaded, a tile pressed, the opening tile, the empty answers, the shell's failure with its query disabled, and New's row and menu events through `childEmit`); a Play in `test/ui/app.play.test.ts` for a section chosen whose ask failed (asked once, asked again only on Try again, then shown), which fails without `askedUnlessRefused`. `PORTED` holds every `new-*`, `genres-*` and `radio-*` picture: all pass on the Mac and in the arm64 build of CI's image.
      - Left: real CI on the commit. A row's press and its menu's choices are heard with the rows (step 14) and the player (step 15).
13. **Search.** Done. Debounce, kept results, the field's place derived from the answer, `Router.patchSearch` while typing, and the push during an Arrival (`Router.ts:163-174`, `379-470`), plus `ShowSearchFromTop` and `searchDrag`. Verified by a Story per rule 8 case and the Search pictures.
    - What was done:
      - `src/ui/pages/SearchPage.ts`, a component that watches `CatalogSearch` at the term its field holds, with a `debounce` of `TYPING_PAUSE` (300 ms), and the Foldkit page's markup, its conditional class lists written out whole in tables by the field's place (`FieldPlace`). The shell tells it the field's text (the route's `q`), the tiles' states, the refusal of its term and the open row menu; it says what is typed (`ChangedText`), the field emptied by its control or by Escape (`RequestedClear`), the tiles and the artist's card pressed, and its rows' events as New does. The field's place is derived from what the page holds (`hasSearchAnswer`, `data-field`), never stored. `ShowSearchFromTop` is a Mount on the page's box, with the field's place and the page's presence as its args: it brings the screen to its top when the field goes to the head with Search on screen, since the place is the page's to know.
      - `CatalogSearch` answers `{ term, results }` (`SearchAnswer`), so that the page tells the answer of the term before (shown dimmed while a new term waits, rule 8) from the field's own; `pages.ts` hands the shell the results.
      - The shell (`App.ts`): Search in its place (`SearchPlace`, one page for every term, kept while its term is held); typing (`ChangedSearchText`, `followText`) abandons what was awaited, forgets a refusal of the new term, writes the URL with `Router.patchSearch` in Search's own entry, or, while an `Arrival` is awaited, pushes Search after the arrival's page (`bringUrlToScreen`); then `WaitForTypingPause`, a `switch` `Command.Service` that sleeps the pause, invalidates the term when it already holds a Success, and joins or starts the call, answered as a refresh is (`SucceededRefreshPage`, `FailedRefreshPage`), so the shell holds each term. Back or Forward within Search is followed as typing is. `ClearedSearch` empties the field and gives it the focus back; Search taking the screen, at its address or chosen, gives its field the focus (`focusOn`, `init`). `searchDrag` (`searchFieldDrags` over `DocumentGestures`) while Search is on screen gives `LetGoOfSearchField`. `TrackSection` takes the `place` a section stands in on Search's grid.
      - The `%20` against `+` of step 4: the Effect UI app keeps `%20`, and both are read as the same term. `test/routeTable.ts` is unchanged, since `route.test.ts` holds the Foldkit app to its `+`; `test/ui/routes.test.ts` writes the table's search addresses with `%20` for the Effect UI app (`writtenByEffectUi`) and holds that both forms lead to one place, so `/track/` is the one known difference left.
      - Tests: Stories in `test/ui/app.story.test.ts` (the field focused as Search opens; typing patches Search's entry and waits for the pause; the pause answered holds the term; emptied; typing during an `Arrival` pushes after the arrival's page; Back within Search followed as typing; the text kept when Search is left); `test/ui/search.scene.test.ts` (the field's place before and after an answer, nothing found, the shell's failure with the query disabled, what the field says, the card pressed); `test/ui/search.play.test.ts` in the real document under a held clock (one history entry while typing, the previous results dimmed and busy until the pause and the answer, a term searched before shown at once and asked again after the pause, emptied, the drag taking the focus, Search left and found as it was or empty). `test/ui/search.visual.test.ts` with every `search-*` picture in `PORTED`: all pass on the Mac and in the arm64 build of CI's image. The whole-app driver lets go of the focus before its picture, since the Foldkit driver runs no Command and its pictures have nothing focused.
      - Search typing a term not yet answered still shows what the term before found, so the shell's `canShow` counts Search as having something to show once any term was answered or refused (`hasSearchedBefore`), as the Foldkit app's one `search` does: a tile chosen then holds Search until its page can take the screen (a Story in `app.story.test.ts`).
      - Real CI passed on the commit (run 46207747772). The rows' press is heard with step 15.
14. **Album, Artist, Playlist, Genre, Station, the plain Track page.** Done, in one commit for the six.
    - Album keeps its scroll timelines (`page/album.css`, unchanged).
    - Station uses `StationDetail` with no invalidation.
    - Rows emit `RequestedPlay({ trackId, list })`, and rows and tiles read failures from `refused` and `albumRows` as props.
    - Verified by the page and row-menu pictures, and Plays for rules 6 and 7 (a failure on its row, on its tile, on its page).
    - What was done:
      - `src/ui/pages/AlbumPage.ts`, `ArtistPage.ts`, `PlaylistPage.ts`, `GenrePage.ts`, `StationPage.ts` and `TrackPage.ts`, each a component that watches its own detail query at the id the shell gives it, with the Foldkit page's markup and class lists (the album's head and bar keep the classes `album.css` finds them by). What they share is `pages/detail.ts`: their props (presence, `refusal`, `rows`, and for the two with shelves the tiles' `opening` and `failed`), messages and events, their query disabled while the shell says it was refused (as the sections' are, step 12), and the document's title, which the page on screen gives after its thing and the shell's `titleTemplate` wraps. `NotFoundPage.ts` is the page at an address that leads nowhere, a view function; `PageToCome` is gone.
      - `src/ui/pages/rows.ts` is what every list's rows are told and say, New's and Search's too: the shell passes `rows` (the open menu, the page awaited, `refused` and `albumRows`), each row works out what it says of its song's page and its album's (`rowPagesOf`, the Foldkit app's), and says `RequestedPlay({ trackId, list })` and `ChoseRowAction({ track, action })`.
      - The shell (`App.ts`): the pages in their keyed places (`DetailPlace`, one of each kind kept, the nearest behind; `PassingPlace` for a track's page and NotFound). `albumRows` notes the row an album was asked from; Song details and Go to album are followed as links are (`chooseFromRow`), and an album the catalog has none of is not asked again. A track, and an album asked from a row, take the screen only with the thing itself: a failure stays on the row, and one the catalog does not have gives the focus back to the row (`answerAwaited`). An album asked from a row is no tile's (`isChosenFromTile`), until a link chooses it, its tile's or any other, which forgets the row (`forgetAlbumRow`, as the Foldkit app's `ClickedLink`). Back from a track gives the focus to its row, back from an album to its row or its tile, as the Foldkit app's `focusOn`. Queueing from a row's menu, a row pressed and Play on a track's page are heard and left until the player (step 15).
      - Tests: `test/ui/pages.visual.test.ts` with every page picture in `PORTED` (all 28 pass on the Mac, and in the arm64 build of CI's image but `album-phone-dark`, one of the four known to fail there and pass in CI); `test/ui/details.play.test.ts` for rule 6 (a song and an album asked from a row's menu that could not be asked, said on that row; an album chosen from an artist's shelf, said on its tile, and so is one chosen from its tile after a row asked for it; an album reached by its address, said on its page with Try again), rule 7 (an artist by address, an album from a tile taking the screen to say so, an album from a row's menu listed as not available) and rule 9 (an album kept behind a song opened from it, Back giving the focus to the row, and the document's titles); `test/ui/rows.test.ts` for what each row says of an album asked from another.
      - Left: real CI on the commit. The `row-album-rest` piece stage is still drawn alone at its box, and the piece stages still draw a page's region by hand (9b). A row's menu is not chosen from by the whole-app picture driver (`take` in `test/ui/draw.ts`); no page picture needs it.
15. **The player and the island.**
    - Touches: `PlayerProvider` with the engine Commands and the subscriptions, the `Island` view function, `DrawFigure`, `FollowPress` and `PaceLight` (each change of pace forked in the mount's Scope), and the `fe*` patch in use.
    - Verified by:
      - `test/ui/player.story.test.ts` mounting `PlayerProviderNoDeps` with a fake engine (numbered orders, 400 ms activity, one retry of a source);
      - the sounding and island pictures;
      - a Play that reloads after a push and finds nothing current;
      - spike 5c's check on an iPhone, repeated.
16. **The sheet and the expanded player.**
    - Touches: `kit/Sheet.ts` with `FollowSheet` and `SlideAway`, `ExpandedPlayer` with its three faces, `Deck`, the controlled `SoundProgress` slider (its Escape restores the place through a document subscription while scrubbing), `PlayerMenu`, and `ShowFaceFromTop`.
    - Verified by `sheet.test.ts`'s geometry half unchanged, a Sheet Story and Scene, the sheet and player-menu pictures, and the transitions checked on a phone (`player-opens`, `player-closes`, `sheet-goes-down`, the face turns).
17. **The queue.**
    - Touches: `kit/QueueReorder.ts`, `Queue`, the desktop column with `queue-column-opens` and `queue-column-closes`, and `FocusQueueControl` (the island's queue control is a part of the Queue instance).
    - Verified by Stories for the keyboard and pointer moves, the queue and desktop pictures, and a drag on a phone.
18. **Test parity.**
    - Port what the remaining Foldkit stories and scenes assert into per-component Stories and Scenes, plus a few Plays.
    - `invariant.test.ts` becomes `Story.check` per component (`ui/src/testing/Story.ts:514`) and a seeded Play walker over the App for the invariants that cross components, with seeds kept as the record.
    - `PORTED` now holds every kept picture.
    - Green: both full suites.
19. **The switch.**
    - `pnpm build` and the deploy build the UI entry: `index.html` and `vite.config.ts` point at `src/ui/entry.ts`, and the service worker's shell list follows.
    - `pnpm deploy` goes to the personal stage, after asking first, and the app is checked on an iPhone and a desktop:
      - sound on the first tap;
      - every view transition;
      - the swipe from the screen's edge;
      - the sheet's swipe;
      - the queue drag;
      - offline start from the installed app.
    - CI runs the Effect UI driver over every picture.
    - Green: everything, now served by Effect UI.
20. **Delete Foldkit and settle.**
    - Delete the Foldkit files in `src/`, the Foldkit tests, the Foldkit visual driver, `foldkit`, `@foldkit/ui` and `@foldkit/oxlint-plugin`, `patches/foldkit@0.170.0.patch`, `FOLDKIT.md`, and step 1's fence.
    - `git mv src/ui/* src/` and `test/ui/* test/`.
    - Rewrite the sections of `CLAUDE.md` that describe the old structure:
      - "How the app is put together";
      - the stack line and the skills to load;
      - "How the app is tested";
      - playback rule 5 (sound starts from a Command run in a microtask of the tap, with a Mount's `unlock` behind it);
      - playback rule 10 (the code's behaviour on let-go);
      - the file references in every rule (`main.ts`, `model.ts`, `entry.ts`).
    - Green: everything.
    - The branch then waits for Alchemy's connector. When it ships, the fetchers in `queries/` are replaced in one commit and the branch is merged.

## Risks

**Navigation 1 (hold until data and first pictures)**

- A page mounted after `get` paints its data in its first frame, never Initial (spike 5f).
- A background refetch writes without the 300 ms picture wait. That is accepted, because a refreshed list rarely brings new first pictures.
- The swap for a page already held is one Command hop later than today, through `OpenPage`'s `peek`. Measure it in step 11. If it costs a frame before the transition, the root declares per-kind query entries on the destination and decides from `$.queries`.

**Navigation 2 (the URL moves with the screen)**

- A raw anchor would be followed at once (`BrowserRouter.ts:478-513`). Every link goes through `AppLink`. A CI grep fails on a raw internal `href` in `src/ui`, and spike 5a stays as a test.

**Navigation 3 (the latest intention wins; 10 s is a failure)**

- A timeout written as an interruption would revert the entry and leave the page waiting. The timeout is `timeoutOrElse(fail)`, tested with `TestClock`.
- Whether interrupting a superseded fetch cancels its HTTP request is unknown. That is harmless, because only the awaited route swaps a page.

**Navigation 4 (ahead, refresh, a station dealt once)**

- Hidden pages would fetch at mount. Their args stay `undefined` until asked.
- Visibility and connectivity refetches are avoided with `staleTime: "Infinity"`.
- `StationDetail` is never invalidated.

**Navigation 6 and 7 (failures where the listener is)**

- Rows cannot read the cache without watching it. The outcomes of asking are kept in the App's `refused`, as state of what the listener did.
- A fetcher defect would fail the component. `asking.ts` makes every cause `Unreachable`.

**Navigation 8 (Search)**

- The debounce on a stale entry would delay a known term. `Infinity` plus spike 5g.
- `patchSearch` returns `"stale"` during an Arrival. In that case Search pushes its route.

**Navigation 9 (kept pages)**

- `keepAlive` moves nodes out of the document. Pages use hidden places, never `keepAlive`.
- `h.lazy` misses when places share a first argument. Each place passes its own tag first.

**Navigation 11 (the dock)**

- `onDocument` lacks scroll and touch events. They come from `DocumentGestures`.
- BrowserRouter's focus and scroll would fight Bafle's. They are turned off.

**Playback 2 (the progress bar)**

- PlayerProvider's closure re-runs about four times a second while a bar is drawn. Pages and other normal children with equal props are skipped. `shares` holds three primitives, and rows get `status` as a prop.
- Profile in step 15. If the shell shows up, the place moves into `SoundProgress`'s own Model.

**Playback 3 (numbered orders)**

- Command modes do not replace the order check, because reports arrive through a Subscription. `lastOrder` and `forLatestOrder` stay.

**Playback 4 (one audio element)**

- A keyed provide or a remounting owner would build a second engine. `AudioEngine` is provided as a plain Layer value on PlayerProvider, which never unmounts.

**Playback 5 (sound inside the tap)**

- `HtmlScheduler` posts a new task. The microtask Scheduler around the mount, plus `unlock` from a Mount.
- A message sent while a transition is pending under a dirty ancestor is held (`kernel.ts:603-605`). Measure on a phone.
- Tests cannot see this, because TestHost has its own executor. Spike 5c runs in the real browser and on an iPhone.

**Playback 9 (nothing current after a reload)**

- History restore. `restore: false` on App, PlayerProvider and ExpandedPlayer, and a Play that reloads after a push.

**Playback 10 (the sheet)**

- ui-kit Drawer follows the pointer. Bafle uses its own headless Sheet over native scroll.
- Escape inside the player's menu could reach the sheet. The sheet ignores Escape while its menu is open.

**Playback 11 (the island)**

- There is no `feGaussianBlur`. The patch from spike 5d, kept until upstream adds it.
- The light depends on its previous value. It lives in the player's Model.
- A sequential `PaceLight` would delay a change that overtakes another. Each change is forked.
- Marquees restart when the island comes back from the expanded player. That is accepted.

**Playback 12 (row menus)**

- One Menu instance per row across every kept page. One Menu per list, with a trigger per row.
- Top-layer popovers during view transitions. Menus close before a page swaps. `topLayer: false` is the fallback (`kit/Menu.ts:63-70`).

**Playback 13 (desktop)**

- Merged transition types could animate a screen-width crossing. The App's wrapper vetoes it, with a Story assertion.

**Styling 1 to 4**

- The kit's data attributes and its popover top layer move pixels. Whole class lists on the new variants, held to identical pictures.
- `.style()` replacing would drop a flight name or a likeness. One `Html.Style` object per element, and a Scene asserts both.

**How it looks 3 and 4 (transitions)**

- There are no document reads at transition time on `BrowserHost.mount`. What the Model can say is derived there (`transitionOf`), and what only the document knows (`hasPicture`, `answersBrowser`) is read in the custom host's `viewTransition` hook (spike 5e).
- The browser's own drawing is not held beyond the popstate flush. Keep `data-shown-by-browser` and `LetGoOfBrowserDrawing`.

**How it looks 8 (installs, offline)**

- The service worker's shell list must name the new entry's files. Checked in step 19 with the network off.

**How it looks 11 (the notice)**

- `onConnectivity`'s first `true` would look like a regained connection. It is deduplicated in `update`.

**How the app is tested**

- A whole-app Model can no longer be handed over. Scenarios replace it.
- Live mounts in pictures are nondeterministic. Timers are `Command.Service`s stubbed with `Effect.never`, and the driver waits on the DOM.
- A dispatch on a port commit would turn a regression into the new reference. Only step 8 dispatches.

**Merges from `main`**

- A Foldkit fix merged in is not carried into `src/ui`. Every merge commit lists the files it touched in `src/` and ports their change into `src/ui/` in the same commit.

## Open items to check when the snapshot moves

Re-run the spikes in `test/ui/spikes/` and check each item against the new source before updating the pinned commit:

- **BrowserRouter and links.** It still skips a click whose default was prevented (`BrowserRouter.ts:505`), and element handlers still run in the container's capture phase before it (`dom.ts:723`). Look for a new option to turn interception off; if one appears, `AppLink`'s handler gets simpler.
- **Router at settle.** It still honours `scroll`, `focus` and `announce: false` (`BrowserRouter.ts:137-142`). It still drops snapshots at settle (`Router.ts:2041-2051`). `Router.location()` still exposes `action`.
- **Keep-alive and hidden children.** `keepAlive` still moves nodes out of the document (`keptRun.ts:252-276`), and a child written under `hidden` still pairs in place (`kernel.ts:1330-1347`).
- **View transitions.** Look for a veto or a document hook on `BrowserHost.mount` or on a step. If one appears, the custom host and part of `transitionOf` can go. Check whether stilling now covers a page that arrives after a UA-drawn pop. The `browser-router-ua-visual-transition` changeset is absent from dec1ca9.
- **The scheduler.** `BrowserHost` still uses `HtmlScheduler` only when no Scheduler is provided (`BrowserHost.ts:611-617`), and `fork` still yields first (`fork.ts:39-51`). Watch for a public way to run a Command inside its event, which would let the Scheduler override go.
- **Escapes that do not decode.** `Route.resolve` still gives `Option.none()` for a path segment `decodeURIComponent` refuses (`Route.ts:853-857`), and a search pair it refuses still makes the address the catch-all (`Route.ts:513-521`, `:859`). If either reaches the catch-all or keeps the pair, `tidiedAddress` in `src/ui/routes.ts` can go.
- **SVG tags.** Look for `fe*` tags in `svgTags` (`elements.ts:4-30`). Drop the patch when they land.
- **Head and style.** Look for a `style` or `media` meta in HtmlHead (`HtmlHead.ts:263-459`). `PaintSystemBar` and the two `theme-color` metas in `index.html` depend on it.
- **Queries.**
  - A Failure is still always stale (`Query.ts:5282-5288`).
  - An interrupt still reverts the entry (`Query.ts:5808`).
  - The debounce's skip rule is unchanged (`queryRun.ts:391-427`).
  - The visibility and connectivity edges are unchanged (`Query.ts:1665-1704`).
  - Look for a timeout option.
- **The kit.**
  - Menu and Popover data attributes (`kit/Menu.ts:72-109`).
  - Whether SortableList gained a handle-only pointer drag (`kit/SortableList.ts:581-636`), which would let `QueueReorder` go.
  - Whether Drawer gained native scroll (`kit/Drawer.ts:1292-1293`).
  - Whether Slider gained Escape.
- **Testing.** `Case.model` still seeds the root only (`caseRun.ts:36-48`). The acknowledgement rules of Story and Scene are unchanged (`50_testing.ts:57-66`). Replay tokens from `Story.check` may not survive a release, so keep the seeds.
- **Events.** Look for `pointerenter`, `pointerleave` or touch events on elements (`Html.ts:770-796`), and for `onDocument` gaining scroll and touch, which would shrink `DocumentGestures`.
- **Alchemy.** Watch for an Effect UI connector in `@alchemy.run/domain`. It replaces `queries/asking.ts`'s classification and is the condition for merging into `main`.
- **Stability.** The whole Effect UI API is marked experimental. Keep `@effect/ui` and `@effect/ui-kit` pinned to one commit in the catalog, and move both together.
