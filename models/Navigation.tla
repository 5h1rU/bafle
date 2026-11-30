---------------------------- MODULE Navigation ----------------------------
(* The shell and the browser's history: `route`, `awaiting` and `trail` of
   the AppModel (packages/web/src/App.ts), the entries the browser keeps, and
   the moves through them that the browser has yet to make. On a compact
   screen, with a track playing: `Player` is the page of that track, which is
   the player expanded.

   The Router tells of the app's own push in the flush that made it
   (`Router.subscription`), so a push and its word are one step here. Going
   back is not: `history.go(-1)` is answered later, by a `popstate`.

   The promises (CLAUDE.md, navigation rule 2 and playback rules 4 and 10):
   the URL and the history move only when the screen does; Back always
   closes the expanded player, onto the page it was opened over.

   Run:   everystate Navigation.tla                                 (the code, the browser moving at once)
          everystate -config Navigation_unheeding.cfg Navigation.tla   (fails: the code before)
          everystate -config Navigation_trail.cfg Navigation.tla       (fails: a move forward taken for one back)
          everystate -config Navigation_late.cfg Navigation.tla        (fails: the browser moving later)
          everystate -config Navigation_changed.cfg Navigation.tla     (a move forward told from one back)
   Read against the code at a7355d3, which shows the page arriving when the
   player is closed over it (`showArriving`). *)
EXTENDS Naturals, Sequences

CONSTANTS
  Pages,              \* the pages that are asked of the catalog
  Home,               \* one of them, held from the start
  Player,             \* the page of the track the player holds
  NoPage,
  MaxEntries,         \* bound: how many entries the history holds
  BackIsAtOnce,       \* TRUE: nothing else happens while a move through the history is on its way
  ClosingHeedsArrival,\* TRUE: the code. Closing the player with a page arriving shows that page (`showArriving`)
  ReadsDirection      \* FALSE: the code. TRUE: a move forward is never taken for one back

VARIABLES
  \* The shell's Model.
  route,      \* model.route: the page on screen
  awaiting,   \* model.awaiting
  trail,      \* model.trail
  held,       \* the pages of model.held
  asked,      \* the page the one OpenPage that is not for the screen is asking for
  \* The browser.
  entries,    \* its history
  at,         \* the entry it is at
  moves,      \* the moves through the history asked for and not yet made
  \* What went wrong, kept to be told.
  skipped,    \* a move back the app asked for was made from an entry that is not the player's
  leftApp     \* a move back the app asked for found no entry of the app's behind

vars == <<route, awaiting, trail, held, asked, entries, at, moves, skipped, leftApp>>

Nothing == [kind |-> "Nothing", route |-> NoPage]

\* `urlRouteOf`
UrlRoute == IF awaiting.kind = "Arrival" THEN awaiting.route ELSE route

\* `needsNoWait`, with something to show on screen
NeedsNoWait(r) == r \in held \/ r = Player

\* With `BackIsAtOnce`, a move through the history is made before anything else happens.
Calm == BackIsAtOnce => moves = <<>>

Init ==
  /\ route = Home /\ awaiting = Nothing /\ trail = <<>> /\ held = {Home} /\ asked = NoPage
  /\ entries = <<Home>> /\ at = 1 /\ moves = <<>>
  /\ skipped = FALSE /\ leftApp = FALSE

\* `Router.push`: the entries ahead are gone, and the new one is where the browser is.
Pushed(r) ==
  /\ entries' = Append(SubSeq(entries, 1, at), r)
  /\ at' = at + 1

\* `commit`
Commit(r, behind) ==
  /\ route' = r
  /\ trail' = Append(trail, behind)
  /\ Pushed(r)

\* `bringUrlToScreen`
BringUrlToScreen ==
  IF awaiting.kind = "Arrival"
  THEN trail' = Append(trail, awaiting.route) /\ Pushed(route)
  ELSE UNCHANGED <<trail, entries, at>>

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

--------------------------------------------------------------------------
\* WHAT THE LISTENER DOES

\* A link on a page, or the navigation. Under the expanded player there is neither.
ClickLink(r) ==
  /\ Calm /\ route # Player
  /\ Follow(r)
  /\ UNCHANGED <<held, moves, skipped, leftApp>>

\* The island is pressed: `follow` of the player's page.
PressIsland ==
  /\ Calm /\ route # Player
  /\ Follow(Player)
  /\ UNCHANGED <<held, moves, skipped, leftApp>>

\* "Go to album" in the expanded player's menu.
PlayerAlbum(r) ==
  /\ Calm /\ route = Player
  /\ Follow(r)
  /\ UNCHANGED <<held, moves, skipped, leftApp>>

\* The browser's Back or Forward.
BrowserMove(d) ==
  /\ Calm /\ Len(moves) < 2
  /\ at + d \in DOMAIN entries
  /\ moves' = Append(moves, [by |-> "listener", d |-> d])
  /\ UNCHANGED <<route, awaiting, trail, held, asked, entries, at, skipped, leftApp>>

\* `closePlayer` and `leavePlayer`: the handle, Escape, or the sheet swiped away.
Close ==
  /\ Calm /\ route = Player /\ Len(moves) < 2
  /\ IF ClosingHeedsArrival /\ awaiting.kind = "Arrival"
     THEN /\ route' = awaiting.route
          /\ awaiting' = Nothing
          /\ UNCHANGED <<trail, asked, entries, at, moves>>
     ELSE IF trail # <<>>
     THEN /\ moves' = Append(moves, [by |-> "app", d |-> 0 - 1])
          /\ UNCHANGED <<route, awaiting, trail, asked, entries, at>>
     ELSE /\ Follow(Home)
          /\ UNCHANGED moves
  /\ UNCHANGED <<held, skipped, leftApp>>

--------------------------------------------------------------------------
\* WHAT THE BROWSER AND THE CATALOG DO

\* `arriveAt` and `enterByUrl`: the Router says the URL is at `r`, reached by a move of `d`.
ArriveAt(r, d) ==
  IF r = UrlRoute
  THEN UNCHANGED <<route, awaiting, trail, asked>>
  ELSE LET isBack == /\ trail # <<>>
                     /\ trail[Len(trail)] = r
                     /\ (ReadsDirection => d < 0)
       IN /\ trail' = IF isBack THEN SubSeq(trail, 1, Len(trail) - 1) ELSE <<>>
          /\ IF r = route \/ NeedsNoWait(r)
             THEN route' = r /\ awaiting' = Nothing /\ UNCHANGED asked
             ELSE /\ awaiting' = [kind |-> "Arrival", route |-> r]
                  /\ asked' = r
                  /\ UNCHANGED route

\* The browser makes the next move asked of it, and the Router says where it is.
MoveMade ==
  /\ moves # <<>>
  /\ LET m == Head(moves)
         to == IF m.d < 0 THEN at - 1 ELSE at + 1
     IN /\ moves' = Tail(moves)
        /\ IF to \in DOMAIN entries
           THEN /\ at' = to
                /\ skipped' = (skipped \/ (m.by = "app" /\ entries[at] # Player))
                /\ ArriveAt(entries[to], m.d)
                /\ UNCHANGED <<entries, leftApp>>
           ELSE /\ leftApp' = (leftApp \/ m.by = "app")
                /\ UNCHANGED <<route, awaiting, trail, asked, entries, at, skipped>>
  /\ UNCHANGED held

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
             THEN route' = asked /\ UNCHANGED <<trail, entries, at>>
             ELSE \/ Commit(asked, route)
                  \/ ~ok /\ UNCHANGED <<route, trail, entries, at>>
     ELSE UNCHANGED <<route, awaiting, trail, entries, at>>
  /\ UNCHANGED <<moves, skipped, leftApp>>

\* The page on screen that could not be asked is asked again, and answered.
ScreenAnswers ==
  /\ Calm /\ route \in Pages \ held
  /\ held' = held \cup {route}
  /\ UNCHANGED <<route, awaiting, trail, asked, entries, at, moves, skipped, leftApp>>

Next ==
  \/ \E r \in Pages : ClickLink(r) \/ PlayerAlbum(r)
  \/ PressIsland
  \/ \E d \in {0 - 1, 1} : BrowserMove(d)
  \/ Close
  \/ MoveMade
  \/ \E ok \in BOOLEAN : Answers(ok)
  \/ ScreenAnswers

Spec == Init /\ [][Next]_vars

Bounded == Len(entries) <= MaxEntries

TypeOK ==
  /\ route \in Pages \cup {Player}
  /\ awaiting.kind \in {"Nothing", "Intention", "Arrival"}
  /\ held \subseteq Pages
  /\ asked \in Pages \cup {NoPage}
  /\ at \in DOMAIN entries
  /\ skipped \in BOOLEAN /\ leftApp \in BOOLEAN

\* The browser's URL is where the app takes it to be.
UrlAgrees == moves = <<>> => entries[at] = UrlRoute

\* The page the app takes to be behind is the one the history has behind.
TrailIsTrue == moves = <<>> /\ trail # <<>> => at > 1 /\ entries[at - 1] = trail[Len(trail)]

\* The app goes back only from the player's entry: onto the page it was opened over, and no further.
ClosingGoesBackOnce == ~skipped

\* The app's own move back never leaves the app.
StaysInApp == ~leftApp
=============================================================================
