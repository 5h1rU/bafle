---------------------------- MODULE Navigation ----------------------------
(* The shell and the browser's history: `route`, `awaiting`, `trail` and
   `ahead` of the AppModel (packages/web/src/App.ts), the entry it takes the
   browser to be at (`urlPlaceOf`), the entries the browser keeps, and the
   moves through them that the browser has yet to make, of one entry or two.
   On a compact screen, with a track playing, which another follows at any
   moment: `Player` is the page of that track, which is the player expanded,
   and the page of any other is a page like the rest. The app is opened anew,
   or loaded again between two entries: it starts knowing their pages where
   the browser has the Navigation API, which lists them (`around` in
   packages/web/src/services/HistoryMoves.ts), and knowing nothing of them
   over `window.history`.

   The Router tells of the app's own push in the flush that made it, so a
   push and its word are one step here. Going back is not: the browser makes
   the move later, and then says where it landed, the page and its position
   (`HistoryMoves`, `Landed`). The app's own move back is asked for by the
   entry's key over the Navigation API (`traverseTo`), which is that very
   entry whatever the browser does before it gets to it, and by a distance
   over `window.history` (`history.go`), counted from where the browser is
   when it makes the move. Out of the expanded player it is one move to the
   page behind, over the entries of the player's own page that stand between
   (`backFromPlayer`, `GoBackTo`). Every entry has a position here: over
   `window.history` one the Router did not write has none, and is left out,
   and so is where each visit of a page was scrolled to (`visitScroll.ts`).
   Left out too: the entries a browser lets go of once it keeps too many,
   which number the rest again (`position` in `NavigationHistory.ts`), and
   whether the player's sheet has gone when a move lands, which decides
   whether the page behind waits for its answer (`hasSheetGone`): the page
   waits here, as it does behind the handle.

   The promises (CLAUDE.md, navigation rules 2 and 9 and playback rules 4 and
   10): the URL and the history move only when the screen does; what the app
   takes to be behind and ahead is what there is; Back always closes the
   expanded player, onto the page it was opened over, or the one behind that
   when the player has gone on to the track of that page.

   Run:   everystate Navigation.tla                                 (the code over the Navigation API, the browser moving at once)
          everystate -config Navigation_history.cfg Navigation.tla     (the code over `window.history`, the same)
          everystate -config Navigation_late.cfg Navigation.tla        (fails: the browser moving later, over the Navigation API)
          everystate -config Navigation_late_history.cfg Navigation.tla (fails: the same over `window.history`)
          everystate -workers auto -config Navigation_late_stays.cfg Navigation.tla (the browser moving later, over the Navigation API: the app's own move never leaves the app. 141 million states, some minutes)
          everystate -config Navigation_late_leaves.cfg Navigation.tla (fails: over `window.history` it can)
          everystate -config Navigation_twomoves.cfg Navigation.tla    (the code before the player closed in one move)
          everystate -config Navigation_unheeding.cfg Navigation.tla   (fails: the code before `showArriving`)
          everystate -config Navigation_unheard.cfg Navigation.tla     (fails: the code before `moveInPlace`)
          everystate -config Navigation_trail.cfg Navigation.tla       (fails: the code before `retraced`)
          everystate -config Navigation_forgotten.cfg Navigation.tla   (fails: the same, for the player)
   Read against the code at a93996f, which brought `NavigationHistory`,
   `around`, `goTo` and `backFromPlayer`, and the commit after it, where a
   position is kept by its entry's key and a fragment set by hand is told
   as an entry added. *)
EXTENDS Integers, Sequences

CONSTANTS
  Pages,              \* the pages that are asked of the catalog
  Home,               \* one of them, held from the start
  Tracks,             \* the tracks the player may hold, each by its page
  NoPage,
  MaxEntries,         \* bound: how many entries the history holds
  BackIsAtOnce,       \* TRUE: nothing else happens while a move through the history is on its way
  ClosingHeedsArrival,\* TRUE: the code. Closing the player with a page arriving shows that page (`showArriving`)
  KnowsEntries,       \* TRUE: the code. A move is placed by its position, and what is ahead is remembered (`retraced`)
  HearsMovesInPlace,  \* TRUE: the code. A move that lands on the address it left is heard (`moveInPlace`)
  ClosesInOneMove,    \* TRUE: the code. The player closes onto the page behind in one move, over the entries of its own page (`backFromPlayer`)
  OverNavigation      \* TRUE: the browser has the Navigation API. The app's own move is to an entry by its key, and the app loaded again knows the pages round its entry

VARIABLES
  \* The shell's Model.
  route,      \* model.route: the page on screen
  awaiting,   \* model.awaiting
  trail,      \* model.trail
  ahead,      \* model.ahead
  place,      \* the position of the entry the app takes the browser to be at: `urlPlaceOf`
  held,       \* the pages of model.held
  asked,      \* the page the one OpenPage that is not for the screen is asking for
  playing,    \* model.playingTrackId, as the page of that track
  \* The browser.
  entries,    \* its history
  at,         \* the entry it is at
  moves,      \* the moves through the history asked for and not yet made
  \* What went wrong, kept to be told.
  skipped,    \* a move back the app asked for was made from an entry that is not the player's
  leftApp,    \* a move back the app asked for found no entry of the app's behind
  unclosed    \* a move back from the expanded player left it open, with nothing to come: what the app knew of behind it

vars == <<route, awaiting, trail, ahead, place, held, asked, playing, entries, at, moves, skipped, leftApp, unclosed>>

Player == playing

Nothing == [kind |-> "Nothing", route |-> NoPage]

\* `urlRouteOf`
UrlRoute == IF awaiting.kind = "Arrival" THEN awaiting.route ELSE route

\* `needsNoWait`, with something to show on screen
NeedsNoWait(r) == r \in held \/ r = Player

\* With `BackIsAtOnce`, a move through the history is made before anything else happens.
Calm == BackIsAtOnce => moves = <<>>

Others == (Pages \cup Tracks) \ {Home}

\* The app opened, or loaded again between two entries: it knows their pages
\* where the history lists them (`around`, `initialTrail` and `initialAhead`),
\* and nothing of them where it does not.
Init ==
  /\ route = Home /\ awaiting = Nothing /\ held = {Home} /\ asked = NoPage
  /\ \/ entries = <<Home>> /\ at = 1 /\ trail = <<>> /\ ahead = <<>>
     \/ \E r \in Others, n \in Others :
          /\ entries = <<r, Home, n>> /\ at = 2
          /\ trail = (IF OverNavigation THEN <<r>> ELSE <<>>)
          /\ ahead = (IF OverNavigation THEN <<n>> ELSE <<>>)
  /\ place = at /\ moves = <<>>
  /\ playing \in Tracks
  /\ skipped = FALSE /\ leftApp = FALSE /\ unclosed = {}

\* `Router.push`: the entries ahead are gone, and the new one is where the browser is.
Pushed(r) ==
  /\ entries' = Append(SubSeq(entries, 1, at), r)
  /\ at' = at + 1

\* The app's own side of a push, from the entry it takes the browser to be at, whose page is `behind`.
Added(behind) ==
  /\ trail' = Append(trail, behind)
  /\ ahead' = <<>>
  /\ place' = place + 1

\* `commit`
Commit(r, behind) ==
  /\ route' = r
  /\ IF r = behind
     THEN UNCHANGED <<trail, ahead, place, entries, at>>
     ELSE Added(behind) /\ Pushed(r)

\* `bringUrlToScreen`
BringUrlToScreen ==
  IF awaiting.kind = "Arrival"
  THEN Added(awaiting.route) /\ Pushed(route)
  ELSE UNCHANGED <<trail, ahead, place, entries, at>>

\* `follow`
Follow(r) ==
  IF r = route
  THEN /\ awaiting' = Nothing
       /\ BringUrlToScreen
       /\ UNCHANGED <<route, asked>>
  ELSE IF NeedsNoWait(r)
  THEN /\ awaiting' = Nothing
       /\ Commit(r, UrlRoute)
       /\ UNCHANGED asked
  ELSE /\ awaiting' = [kind |-> "Intention", route |-> r]
       /\ asked' = r
       /\ BringUrlToScreen
       /\ UNCHANGED route

\* An entry's key is its own, and goes with it. A push takes the place of
\* every entry ahead of the one the browser was at, `last`: a move asked for
\* by the key of one of those has nowhere to go, though another entry now
\* stands at that position (`traverseTo` is refused, and nothing moves).
Gone == 0 - 1
Cut(ms, last) ==
  [i \in DOMAIN ms |-> IF ms[i].key > last THEN [ms[i] EXCEPT !.key = Gone] ELSE ms[i]]

\* The moves still to be made, after a step of the app's that may have pushed.
Living == IF at' = at + 1 THEN Cut(moves, at) ELSE moves

--------------------------------------------------------------------------
\* WHAT THE LISTENER DOES

\* A link on a page, or the navigation. Under the expanded player there is neither.
ClickLink(r) ==
  /\ Calm /\ route # Player
  /\ Follow(r)
  /\ moves' = Living
  /\ UNCHANGED <<held, playing, skipped, leftApp, unclosed>>

\* The island is pressed: `follow` of the player's page.
PressIsland ==
  /\ Calm /\ route # Player
  /\ Follow(Player)
  /\ moves' = Living
  /\ UNCHANGED <<held, playing, skipped, leftApp, unclosed>>

\* "Go to album" in the expanded player's menu.
PlayerAlbum(r) ==
  /\ Calm /\ route = Player
  /\ Follow(r)
  /\ moves' = Living
  /\ UNCHANGED <<held, playing, skipped, leftApp, unclosed>>

\* The browser's Back or Forward.
BrowserMove(d) ==
  /\ Calm /\ Len(moves) < 2
  /\ at + d \in DOMAIN entries
  /\ moves' = Append(moves, [by |-> "listener", d |-> d, key |-> 0])
  /\ UNCHANGED <<route, awaiting, trail, ahead, place, held, asked, playing, entries, at, skipped, leftApp, unclosed>>

\* `behindPlayer`: whether the app knows of a page the player is over. Its own is none.
KnowsBehind(known) ==
  IF HearsMovesInPlace THEN \E i \in DOMAIN known : known[i] # Player ELSE known # <<>>

\* `backFromPlayer`: how many entries behind the player the page it is over
\* stands, in what the app knows. The code before went one entry back, and on
\* from there when that one was the player's own (`MoveInPlace`).
LastOther(known) ==
  CHOOSE i \in DOMAIN known :
    known[i] # Player /\ \A j \in DOMAIN known : j > i => known[j] = Player
EntriesBack(known) ==
  IF ClosesInOneMove /\ HearsMovesInPlace THEN Len(known) - LastOther(known) + 1 ELSE 1

\* The app's own move back, over `n` entries from the one at `from`, which it
\* takes the browser to be at, asked for while the browser is at `now`. One
\* entry is `Router.Back`, and more are `GoBackTo`. Over the Navigation API
\* either is to an entry by its key (`traverseTo` in `NavigationHistory.ts`):
\* the one behind where the browser is now, or the one at the position the
\* app worked out. A `Router.Back` with no entry of the app's behind has no
\* key to go by, and goes by its distance. Over `window.history` either is a
\* distance: one entry, or what there is from where the browser is now to
\* that position (`goTo` in `HistoryMoves.ts`).
AppBack(n, from, now) ==
  IF n = 1
  THEN IF OverNavigation /\ now - 1 \in DOMAIN entries
       THEN [by |-> "app", d |-> 0, key |-> now - 1]
       ELSE [by |-> "app", d |-> 0 - 1, key |-> 0]
  ELSE IF OverNavigation
       THEN [by |-> "app", d |-> 0, key |-> from - n]
       ELSE [by |-> "app", d |-> (from - n) - now, key |-> 0]

\* `closePlayer` and `leavePlayer`: the handle, Escape, or the sheet swiped away.
Close ==
  /\ Calm /\ route = Player /\ Len(moves) < 2
  /\ IF ClosingHeedsArrival /\ awaiting.kind = "Arrival"
     THEN /\ route' = awaiting.route
          /\ awaiting' = Nothing
          /\ UNCHANGED <<trail, ahead, place, asked, entries, at, moves>>
     ELSE IF KnowsBehind(trail)
     THEN /\ moves' = Append(moves, AppBack(EntriesBack(trail), place, at))
          /\ UNCHANGED <<route, awaiting, trail, ahead, place, asked, entries, at>>
     ELSE /\ Follow(Home)
          /\ moves' = Living
  /\ UNCHANGED <<held, playing, skipped, leftApp, unclosed>>

--------------------------------------------------------------------------
\* WHAT THE PLAYER DOES

\* `changePlayerTrack`: Next or Previous is pressed, or the track ends. An
\* expanded player rewrites its own entry (`Router.replace`).
ChangeTrack(t) ==
  /\ Calm /\ t # playing
  /\ playing' = t
  /\ IF route = Player
     THEN /\ route' = t
          /\ awaiting' = IF awaiting.route = t THEN Nothing ELSE awaiting
          /\ entries' = IF awaiting.kind = "Arrival" THEN entries ELSE [entries EXCEPT ![at] = t]
     ELSE UNCHANGED <<route, awaiting, entries>>
  /\ UNCHANGED <<trail, ahead, place, held, asked, at, moves, skipped, leftApp, unclosed>>

--------------------------------------------------------------------------
\* WHAT THE BROWSER AND THE CATALOG DO

\* Whether the pages the app takes to be behind, and ahead, are those the history has, as far as they go.
BehindIsTrue ==
  /\ Len(trail) < at
  /\ SubSeq(entries, at - Len(trail), at - 1) = trail
AheadIsTrue ==
  /\ at + Len(ahead) <= Len(entries)
  /\ SubSeq(entries, at + 1, at + Len(ahead)) = ahead

\* The code before: a move that landed on the nearest page behind, by its address, was one back.
TakenForBack(r) == trail # <<>> /\ trail[Len(trail)] = r

\* `retraced`, for a move that landed on `r` at position `to`.
Known == Append(trail, UrlRoute) \o ahead
IndexOf(to) == Len(trail) + 1 + to - place
Placed(r, to) ==
  IF IndexOf(to) \in DOMAIN Known
  THEN Known[IndexOf(to)] = r
  ELSE IndexOf(to) \in {0, Len(Known) + 1}
TrailAt(r, to) ==
  IF KnowsEntries
  THEN IF Placed(r, to) THEN SubSeq(Known, 1, IndexOf(to) - 1) ELSE <<>>
  ELSE IF TakenForBack(r) THEN SubSeq(trail, 1, Len(trail) - 1) ELSE <<>>
AheadAt(r, to) ==
  IF KnowsEntries /\ Placed(r, to) THEN SubSeq(Known, IndexOf(to) + 1, Len(Known)) ELSE <<>>
IsBack(r, to) == IF KnowsEntries THEN to < place ELSE TakenForBack(r)

\* `arriveAt` and `enterByUrl`: a move landed on `r`, another address, at position `to`.
ArriveAt(r, to) ==
  /\ trail' = TrailAt(r, to) /\ ahead' = AheadAt(r, to) /\ place' = to
  /\ IF r = route \/ NeedsNoWait(r)
     THEN route' = r /\ awaiting' = Nothing /\ UNCHANGED asked
     ELSE /\ awaiting' = [kind |-> "Arrival", route |-> r]
          /\ asked' = r
          /\ UNCHANGED route
  /\ moves' = Tail(moves)
  /\ UNCHANGED entries
  /\ at' = to

\* `moveInPlace`: a move landed at position `to`, an entry of the address the
\* browser was at, of which the Router says nothing. Closing with no page
\* known behind is `follow` of Home, which is held.
MoveInPlace(to) ==
  LET retraced == TrailAt(UrlRoute, to)
  IN IF ~HearsMovesInPlace
     THEN /\ moves' = Tail(moves) /\ at' = to /\ place' = to
          /\ UNCHANGED <<route, awaiting, trail, ahead, asked, entries>>
     ELSE IF awaiting.kind = "Arrival" \/ route # Player \/ ~IsBack(UrlRoute, to)
     THEN /\ moves' = Tail(moves) /\ at' = to /\ place' = to
          /\ trail' = retraced /\ ahead' = AheadAt(UrlRoute, to)
          /\ awaiting' = IF awaiting.kind = "Arrival" THEN awaiting ELSE Nothing
          /\ UNCHANGED <<route, asked, entries>>
     ELSE /\ awaiting' = Nothing
          /\ UNCHANGED asked
          /\ IF KnowsBehind(retraced)
             THEN /\ moves' = Append(Tail(moves), AppBack(EntriesBack(retraced), to, to))
                  /\ at' = to /\ place' = to
                  /\ trail' = retraced /\ ahead' = AheadAt(UrlRoute, to)
                  /\ UNCHANGED <<route, entries>>
             ELSE /\ moves' = Cut(Tail(moves), to)
                  /\ route' = Home
                  /\ trail' = Append(retraced, route) /\ ahead' = <<>>
                  /\ entries' = Append(SubSeq(entries, 1, to), Home)
                  /\ at' = to + 1 /\ place' = to + 1

\* The browser makes the next move asked of it, and says where it landed
\* (`land`). A move by a key is to that entry, and one by a distance is
\* counted from where the browser now is. A move to the entry it is at, or by
\* a key that is no entry's, is no move, and nothing is said of it.
MoveMade ==
  /\ moves # <<>>
  /\ LET m == Head(moves)
         to == IF m.key # 0 THEN m.key ELSE at + m.d
     IN IF to = at \/ (m.key # 0 /\ to \notin DOMAIN entries)
        THEN /\ moves' = Tail(moves)
             /\ UNCHANGED <<route, awaiting, trail, ahead, place, asked, entries, at, skipped, leftApp, unclosed>>
        ELSE IF to \in DOMAIN entries
        THEN /\ skipped' = (skipped \/ (m.by = "app" /\ entries[at] # Player))
             /\ IF entries[to] = UrlRoute THEN MoveInPlace(to) ELSE ArriveAt(entries[to], to)
             /\ unclosed' = IF /\ to < at /\ route = Player /\ awaiting.kind # "Arrival"
                               /\ route' = Player /\ awaiting'.kind # "Arrival" /\ moves' = <<>>
                            THEN unclosed \cup {IF BehindIsTrue /\ trail # <<>> THEN "Known" ELSE "NotKnown"}
                            ELSE unclosed
             /\ UNCHANGED leftApp
        ELSE /\ moves' = Tail(moves)
             /\ leftApp' = (leftApp \/ m.by = "app")
             /\ UNCHANGED <<route, awaiting, trail, ahead, place, asked, entries, at, skipped, unclosed>>
  /\ UNCHANGED <<held, playing>>

\* SucceededOpenPage and FailedOpenPage, and `answerAwaited`. A page that
\* could not be asked takes the screen when it was arrived at, when it is a
\* section or was chosen from the island's menu; chosen from a row or a tile,
\* it stays behind it.
Answers(ok) ==
  /\ Calm /\ asked # NoPage
  /\ asked' = NoPage
  /\ held' = IF ok THEN held \cup {asked} ELSE held
  /\ IF awaiting.kind # "Nothing" /\ awaiting.route = asked
     THEN /\ awaiting' = Nothing
          /\ IF awaiting.kind = "Arrival"
             THEN route' = asked /\ UNCHANGED <<trail, ahead, place, entries, at>>
             ELSE \/ Commit(asked, route)
                  \/ ~ok /\ UNCHANGED <<route, trail, ahead, place, entries, at>>
     ELSE UNCHANGED <<route, awaiting, trail, ahead, place, entries, at>>
  /\ moves' = Living
  /\ UNCHANGED <<playing, skipped, leftApp, unclosed>>

\* The page on screen that could not be asked is asked again, and answered.
ScreenAnswers ==
  /\ Calm /\ route \notin held
  /\ held' = held \cup {route}
  /\ UNCHANGED <<route, awaiting, trail, ahead, place, asked, playing, entries, at, moves, skipped, leftApp, unclosed>>

Next ==
  \/ \E r \in Pages : ClickLink(r) \/ PlayerAlbum(r)
  \/ \E t \in Tracks : ClickLink(t) \/ ChangeTrack(t)
  \/ PressIsland
  \/ \E d \in {0 - 2, 0 - 1, 1, 2} : BrowserMove(d)
  \/ Close
  \/ MoveMade
  \/ \E ok \in BOOLEAN : Answers(ok)
  \/ ScreenAnswers

Spec == Init /\ [][Next]_vars

Bounded == Len(entries) <= MaxEntries

TypeOK ==
  /\ route \in Pages \cup Tracks
  /\ awaiting.kind \in {"Nothing", "Intention", "Arrival"}
  /\ held \subseteq Pages \cup Tracks
  /\ asked \in Pages \cup Tracks \cup {NoPage}
  /\ playing \in Tracks
  /\ at \in DOMAIN entries
  /\ skipped \in BOOLEAN /\ leftApp \in BOOLEAN /\ unclosed \subseteq {"Known", "NotKnown"}

\* The browser's URL is where the app takes it to be.
UrlAgrees == moves = <<>> => entries[at] = UrlRoute

\* And it knows which entry that is.
PlaceAgrees == moves = <<>> => place = at

\* What the app takes to be behind is what the history has behind, and so with what is ahead.
TrailIsTrue == moves = <<>> => BehindIsTrue
AheadIsRight == moves = <<>> => AheadIsTrue

\* The app goes back only from the player's entry: onto the page it was opened over, and no further.
ClosingGoesBackOnce == ~skipped

\* The app's own move back never leaves the app.
StaysInApp == ~leftApp

\* Back, and the app's own move back, close the expanded player wherever the app knows what is behind it.
BackCloses == "Known" \notin unclosed

\* And where it knows nothing of what is behind it: onto Home.
BackAlwaysCloses == unclosed = {}
=============================================================================
