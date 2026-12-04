# The Router over the Navigation API

Bafle runs Effect UI's Router over the browser's Navigation API
(`window.navigation`) where the browser has one, and over `window.history`
where it has not. This file is the account of that for Effect UI's team: how
it worked over `window.history`, how it works now, what that solved, what it
cost, and what `Router.History` would need for a Router of Effect UI's own to
do the same.

It is on the branch `navigation-api-router`, against `effect` 4.2.0. What is
below was measured in Chromium, the browser the tests run in. No other
browser has been tried yet ("Not done yet").

## How it is wired

Effect UI already has the seam: `Router.make({ routes, history })` takes a
`Router.History` (`current`, `push`, `replace`, `go`, `load`, `listen`), and
the BrowserRouter is that engine over `window.history` with link capture,
scroll, focus and announcements round it. Bafle had those three turned off
and follows no link by the Router (`AppLink`), so it needs the engine alone.

- `src/services/NavigationHistory.ts` is a `Router.History` over
  `window.navigation`, about 290 lines with its notes, and the Layer that gives the app the
  Router over it and `HistoryMoves` beside it.
- `src/entry.ts` names that Layer when `"navigation" in globalThis`, and the
  BrowserRouter with the old `HistoryMoves` Layer otherwise.
- The Router's engine is untouched: its Commands, its Subscription, its
  `Location` and its state in each entry are what they were.

How each part of `Router.History` is kept:

| `Router.History` | Over `window.history` (BrowserRouter)    | Over the Navigation API                                                                                                     |
| ---------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `current`        | `location`, `history.state`              | `location`, `navigation.currentEntry.getState()`                                                                            |
| `push`           | `history.pushState`                      | `navigation.navigate(url, { state, history: "push" })`, intercepted on its `navigate` with `focusReset` and `scroll` manual |
| `replace`        | `history.replaceState`                   | the same with `history: "replace"`                                                                                          |
| `go`             | `history.go(delta)`                      | `navigation.traverseTo(key)` of the entry `delta` away, and `history.go` for one past the entries of this origin            |
| `listen`         | `popstate`, with `hasUAVisualTransition` | `currententrychange` of a traversal, with `hasUAVisualTransition` from the `navigate` that came before it                   |

## What it solved

Each of these is something Bafle had built round `window.history`.

### 1. Where an entry stands

**Before.** The app tells Back from Forward by the position of the entry a
move lands on, since an address can be behind and ahead at once. `popstate`
says nothing of position, so `HistoryMoves` read it out of the state the
Router writes in each entry: a `Schema` over `{ "effect/ui": { index } }`, a
private format, with a test to fail when it changes. An entry the Router did
not write (a fragment set by hand) had no position, and the app forgot the
pages round it rather than trust what it knew.

**Now.** The position is counted from `navigation.currentEntry.index` as
the app is loaded, and kept from then on by the entry's `key` ("What it
cost", 6). Nothing of the Router's is read. Every entry has a position, the
ones the Router did not write among them, so a fragment set by hand is an
entry one further on with the page it came from behind it, and the app
keeps what it knew behind.

**Shown by** `test/historyMoves.test.ts`: the same account of moves
(`isTold`) passes over the Navigation API, over `window.history` and over the
fake; "has a position where the Router wrote no entry" passes over the
Navigation API beside "has no position…" over `window.history`.

### 2. Who hears a move first

**Before.** The Router and `HistoryMoves` each listened for `popstate` on the
window, and the app needs the Router to have heard first, so that the address
it stands at and the position are of one entry. That held by the order the
two listeners were added in, which a note in the code argues for.

**Now.** One listener hears `currententrychange` and tells the Router, then
the app, in that order, by construction.

**Shown by** `test/navigationHistory.test.ts`, "is told to the Router and
then to the app".

### 3. A move the browser drew itself

**Before.** After a swipe from the screen's edge the browser has drawn the
page already, and nothing may be set moving a second time. The browser says
so on `popstate` (`hasUAVisualTransition`), the same event the Router acts
on, so the app listened on the way down (`capture`) to hear it before the
Router did.

**Now.** The browser says it on `navigate`, which comes before the move is
made at all. The app hears it there; the Router is told of the move after,
with the same word.

**Shown by** `test/browserDrawn.play.test.ts`, "over the Navigation API": a
real move with the browser's word put in its mouth sets nothing moving, and
fails when the app listens for `popstate` alone.

### 4. Going to an entry, and closing the player in one move

**Before.** `history.go(delta)`: a distance, counted from wherever the
browser happens to be when the move is made. And the Router offers `Back`
alone, one entry at a time. When the expanded player is open over the page of
its own track, two entries of one address stand side by side, and closing it
(its handle, Escape, a swipe) took two moves: one back onto the player's own
page, which had nothing to show, then the logic to hear that it had landed
there (`moveInPlace`), then a second.

**Now.** `HistoryMoves.goTo(at)` goes to the entry at a position, and over
the Navigation API that is `navigation.traverseTo(key)`: that very entry.
Closing the player is one move to the page behind it, over the entry of its
own page (`backFromPlayer` in `App.ts`). The listener's own Back from there
is still theirs, and the app adds the one that is left.

The same one move works over `window.history`, as `history.go(-2)`: what the
Router lacked was a move of more than one entry. What the key adds is that
the move cannot overshoot. A distance asked for while the listener's Back is
still on its way is counted from the entry before that Back, and lands one
entry too far, which may be out of the app; the key lands on the page behind
whatever is on its way.

**Shown by** `test/navigationHistory.test.ts`, "it is that very entry,
wherever the browser has got to by then"; `test/historyMoves.test.ts`, "and
by its handle in one move", where one landing is told, over both histories;
`test/navigation.story.test.ts`, "closed by the app, the player goes to the
page behind in one move".

### 5. The history after a reload

**Before.** `window.history` says how many entries there are and nothing of
any but the one the browser is at. Loaded again in the middle of a history,
the app knew its own entry alone: what was behind and ahead was learnt one
entry at a time, as each was come to, a move over two entries was a gap that
made it forget the rest, and the expanded player, with no page known behind
it, closed onto Home.

**Now.** `navigation.entries()` is still there after a reload, each entry
with its address. `HistoryMoves.around` reads the pages right behind the
entry and right ahead of it, and the shell starts from them (`initialTrail`,
`initialAhead`). Only the entries of this document are taken
(`sameDocument`), unbroken from the entry the browser is at: a move to one
past those loads the app anew, which then starts from there. A page known
this way is not asked of the catalog until it is come to, and takes no place
in the document until the app holds it.

**Shown by** `test/historyMoves.test.ts`, "loaded again in the middle of the
history", which mounts the app a second time over the same history: it knows
the pages round its entry over the Navigation API and knows nothing over
`window.history`; `test/navigation.story.test.ts`, "loaded again in the
middle of a history that says what is round its entry". Seen in the running
app too: after a reload on Genres the shell's Model held Home and New behind
and Radio ahead.

### 6. Where a visit was left: no gain from the Navigation API

The scroll of each visit of a page is kept by the position of its entry
(`visitScroll.ts`). A link takes the place of all that was ahead, so its
entry is at a position another visit had, and a visit that never scrolled
and then gave its place to another page of its kind was put back where that
other visit was left. The plan was to key by the entry's `id`. It did not
need it: the visit now says where it stands as it takes the screen, which
overwrites what the position held. That is the same over both histories
(`test/visitScroll.test.ts`).

### 7. What the model says

`models/Navigation.tla` is a description of the shell and the browser's
history, small enough for a model checker (everystate) to try every order
their events can come in. It was read again against this code, and now says
which history it is over (`OverNavigation`): by a key or by a distance for
the app's own move, and knowing or not what is round the entry it is loaded
at.

- With the browser making each move at once, every promise holds over both
  histories (`Navigation.cfg`, 9.8 million states; `Navigation_history.cfg`,
  11.1 million).
- With the browser making a move later, while the listener goes on, the code
  still breaks a promise over both (`Navigation_late.cfg`,
  `Navigation_late_history.cfg`): a move the app asked for out of the player
  is made after the listener has gone on to another page, and takes them off
  it. The key does not mend that.
- What the key does mend: the app's own move never leaves the app
  (`Navigation_late_stays.cfg`, 141 million states, none found). Over
  `window.history` it can (`Navigation_late_leaves.cfg`): the listener
  presses Back with the player open over the first page of the app, and its
  handle before the browser has made that move; the browser goes back, and
  then goes back again by the distance the app asked for, out of the app,
  and the music with it. By the key, the second is a move to the entry the
  browser is at, which is none.

A model is written by hand from the code, and passing says nothing of code
changed since, nor of a browser that does another thing than the model says
of it.

## What it cost

Found while building it. Each is in a test or was seen in the running app.

1. **`navigate` can refuse without throwing.** While the page is put away
   (`pagehide`), `navigation.navigate` returns, writes nothing, and says so
   only on its promises; `history.replaceState` at the same moment still
   writes. The Router writes what Search's field last held at that moment
   (`flushOn`). So after every write the history looks at whether the entry
   changed, and writes it the old way when it did not.
   `Router.History.push` is taken to have written when it returns, and
   nothing in the Navigation API promises that.
2. **The two states are apart.** State written with `navigation.navigate` is
   read with `getState()`, and `history.state` is then `null`. An entry
   written with `replaceState` or `pushState` loses its Navigation state
   (`getState()` is `undefined`). Anything else on the page that writes the
   old way to the Router's entry wipes the Router's state: `entry.ts` did,
   and now puts it back.
3. **Every write is a navigation.** A push by the Router is two, since it
   first writes the snapshot of the entry it leaves. Each fires `navigate`
   and `currententrychange` for everyone listening, and a navigation
   overtaken by the next has its promises refused, which must be caught.
4. **The Router still counts for itself.** It keeps its own index in each
   entry's state, starting from 0 at the entry it first saw, beside the
   browser's index, which counts every entry of the tab. They differ by a
   constant until an entry the Router did not write is landed on, where the
   Router's goes back to 0. Nothing breaks, since the Router only ever moves
   by a difference, but two counts of one thing are kept, and
   `Location.index` is the less true of the two.
5. **A move can no longer be said by hand in a test.** Over `window.history`
   a test dispatched a `popstate` with the state it wanted. A `NavigateEvent`
   cannot be made with a destination, so the test makes a real move and
   spies the getter (`hasUAVisualTransition`).
6. **An entry's `index` is no position to keep.** A browser keeps so many
   entries for a tab (Chromium, 50) and, past that, lets go of the oldest
   for each one added. The rest are numbered again, each one less, some
   time after the push and with no event to say so: `currententrychange`
   does not fire, and `dispose` was not seen to. The first version here took
   `index` for the position, the shell counted on from it, and after enough
   pushes the two named different entries: a move back was taken for a gap,
   and the player's own move went to an entry that was not there, so it
   could not be closed. The position is now kept by the entry's `key`, and
   that of any other entry is worked out from how far the two stand apart,
   read at one moment (`position` in `NavigationHistory.ts`). The Router's
   own count, written in each entry's state, never had this fault.
7. **A fragment set by hand is a push, and has to be told as one.** The
   Router hears it as it hears Back, as `popstate` told both. The shell took
   it for a move forward to an entry it did not know, and forgot what was
   behind. `currententrychange` says which it was (`navigationType`), and
   the shell is now told (`added` on a `Landing`): what was ahead is gone,
   and the entry it was at is behind.
8. **Knowing a page is behind is not holding it.** After a reload the shell
   knows the pages round its entry and has asked the catalog for none. The
   player's sheet swiped away over such a page left an empty screen at that
   page's address until its answer came. The page the player opens over is
   now asked for ahead as the player opens (`askBehindPlayer`), so it is
   there under the sheet; and where it is not held yet, it takes the screen
   as the move lands, in placeholders (`hasSheetGone`).

Found by review and by use, after the first version: 6 and 7 by a review of
the pull request, 8 on a phone.

## What `Router.History` lacks

The Router's engine runs over the seam as it is. What the app gained in 4
and 5 does not go through it: `HistoryMoves` reaches round the Router to
`window.navigation` for the position, the entries and the move to one. A
Router of Effect UI's own over the Navigation API could give all three, if
the seam, or the Router itself, had:

- **An entry's position and key.** `listen` gives `(url, state, animated)`.
  The position is the first thing an app asks of a move, and the Router
  itself needs one: it would not have to write its own in the state.
- **The entries.** `navigation.entries()` lists every entry of the origin,
  with its address, key and state, and survives a reload. A Router could say
  what is behind and ahead, where today it knows the one entry it is at.
- **Going to an entry.** The engine has it (`move(target)`), and the seam
  has `go(delta)`, but the Router's Commands are `Back` and `Forward` alone.
  Bafle goes round the Router for a move of two entries, so the Router's own
  care before a move (the write it holds back, a block) is skipped.
- **A move before it is made.** `navigate` says where a move leads, how far,
  and whether the browser drew it, before anything changed. The seam's
  `listen` is after the fact.
- **A write that waits.** `precommitHandler` lets the address move when the
  page is ready. Bafle keeps that rule by not pushing until the screen
  changes (navigation rule 2); the Navigation API could make the tap a real
  navigation, which the browser's own stop button cancels. Not tried.

## Not done yet

- **Safari and Firefox.** Only Chromium has been tried. Whether an
  intercepted `navigate` writes its entry before it returns there, as the
  Router needs, is the first thing to check
  (`test/spikes/navigationApi.test.ts` is what to run).
- **The scroll after a reload.** Where each visit was left is kept in memory
  and is lost with the page. An entry's Navigation state survives a reload,
  and could keep it, beside the Router's.
- **Links by `navigate`.** A Router of Effect UI's own would follow links
  from the one `navigate` event in place of the BrowserRouter's listeners
  for `click` and `submit`. Bafle follows no link by the Router, so this
  history leaves them alone.

## The tests

Run in `packages/web`:

```sh
vp test run test/spikes/navigationApi.test.ts   # what is leaned on in the browser
vp test run test/navigationHistory.test.ts      # the history by itself
vp test run test/historyMoves.test.ts           # the Router and the app over both histories
vp test run test/navigation.story.test.ts       # the shell, told what is round its entry
vp test run test/visitScroll.test.ts            # where each visit was left
vp test run test/browserDrawn.play.test.ts      # a move the browser drew
```
