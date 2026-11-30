--------------------------- MODULE PlayerOrders ---------------------------
(* The player and the audio engine: the numbered orders of
   packages/web/src/player/PlayerProvider.ts and the element behind
   packages/web/src/player/htmlAudioEngine.ts, with everything that passes
   between them late: orders the engine has yet to take, reports the player
   has yet to hear, the catalog's answer to being asked again.

   The promises (CLAUDE.md, playback rules 2, 3 and 7): the island says only
   what the engine has said; a report for an earlier order is dropped; a
   source that fails is asked of the catalog once more, and then it is said.

   Run:   everystate PlayerOrders.tla                               (the code as it is)
          everystate -config PlayerOrders_unsilenced.cfg PlayerOrders.tla   (fails: the code before)
          everystate -config PlayerOrders_noguard.cfg PlayerOrders.tla      (fails: a mistake, to see it caught)
   Read against the code at a7355d3, which silences the engine for a track
   with nothing to play (`startCurrent`, `play`). *)
EXTENDS Naturals, Sequences

CONSTANTS
  NTracks,                    \* the tracks of the queue, 1..NTracks, in order
  MaxOrder,                   \* bound: how many orders are given
  MaxUnheard,                 \* bound: how many reports wait to be heard
  SeekWaitsWhileRecovering,   \* TRUE: the code (the NOTE on `seekTo`)
  SilencesEngineWithoutSource \* TRUE: the code. A track with nothing to play has the engine paused, and
                              \* Play asks the catalog for it again. FALSE: the code before that change

VARIABLES
  \* The player's Model.
  lastOrder,   \* model.lastOrder
  cur,         \* session.current, 0 before anything is played
  playback,    \* session.playback
  refresh,     \* session.sourceRefresh
  nosrc,       \* the tracks held with nothing to play (`playableSource` is none)
  \* What is on its way to the player, for its last order. What is on its way
  \* for an earlier one changes nothing (`forLatestOrder`), so it is left out.
  timer,       \* WaitBeforeShowingActivity is running
  refused,     \* the engine refused the start, and the player has not heard
  asked,       \* RefreshSource is running
  \* The engine.
  toEngine,    \* orders given and not yet taken, in order
  eOrder,      \* state.order
  ePhase,      \* phaseOf(element)
  eTrack,      \* the track whose source the element holds
  reports      \* reports made and not yet heard, in order

player == <<lastOrder, cur, playback, refresh, nosrc, timer, asked>>
engine == <<eOrder, ePhase, eTrack, reports>>
vars == <<lastOrder, cur, playback, refresh, nosrc, timer, refused, asked,
          toEngine, eOrder, ePhase, eTrack, reports>>

Tracks == 1..NTracks

Init ==
  /\ lastOrder = 0 /\ cur = 0 /\ playback = "None" /\ refresh = "Untried" /\ nosrc = {}
  /\ timer = FALSE /\ refused = FALSE /\ asked = FALSE
  /\ toEngine = <<>> /\ eOrder = 0 /\ ePhase = "Idle" /\ eTrack = 0 /\ reports = <<>>

--------------------------------------------------------------------------
\* THE PLAYER'S STEPS

\* `giveOrder` with a Command for the engine. What was on its way for the
\* order before is for an earlier order now.
Order(kind, track) ==
  /\ lastOrder' = lastOrder + 1
  /\ toEngine' = Append(toEngine, [n |-> lastOrder + 1, kind |-> kind, track |-> track])
  /\ refused' = FALSE

\* `startCurrent`. `without` is `nosrc` as this step leaves it.
StartCurrent(track, pb, tried, without) ==
  IF track \in without
  THEN IF tried = "Untried"
       THEN \* `onNone`: an order number is taken, and only the catalog is asked.
            /\ lastOrder' = lastOrder + 1
            /\ playback' = "Recovering"
            /\ asked' = TRUE
            /\ timer' = FALSE
            /\ refused' = FALSE
            /\ toEngine' = IF SilencesEngineWithoutSource
                           THEN Append(toEngine, [n |-> lastOrder + 1, kind |-> "Pause", track |-> track])
                           ELSE toEngine
       ELSE /\ playback' = "Failed"
            /\ asked' = FALSE
            /\ UNCHANGED <<lastOrder, timer, refused, toEngine>>
  ELSE /\ Order("Start", track)
       /\ playback' = pb
       /\ timer' = TRUE
       /\ asked' = FALSE

\* `startTrack`
StartTrack(track) ==
  /\ cur' = track
  /\ refresh' = "Untried"
  /\ nosrc' = nosrc
  /\ StartCurrent(track, "Acknowledged", "Untried", nosrc)

\* `acrossAnOrder`
Across(pb) == CASE pb = "Sounding" -> "Waiting" [] pb = "Acknowledged" -> "Starting" [] OTHER -> pb

--------------------------------------------------------------------------
\* WHAT THE LISTENER DOES

\* Another track becomes the current one: a row, Next, Previous, a song of the queue.
Choose(t) ==
  /\ playback = "None" \/ t # cur
  /\ StartTrack(t)
  /\ UNCHANGED engine

\* `play`, where the track is silent: `resume`, which sounds again what the
\* element holds, whichever track that is, so a track with nothing to play is started over.
Play ==
  /\ playback \in {"Paused", "Stopped"}
  /\ IF SilencesEngineWithoutSource /\ cur \in nosrc
     THEN StartTrack(cur)
     ELSE /\ Order("Resume", cur)
          /\ playback' = "Acknowledged"
          /\ timer' = TRUE
          /\ UNCHANGED <<cur, refresh, nosrc, asked>>
  /\ UNCHANGED engine

\* `play` on a track that failed ("Try again"), and `restart`.
StartAgain ==
  /\ playback \in {"Stopped", "Recovering", "Failed"}
  /\ StartTrack(cur)
  /\ UNCHANGED engine

\* `silence`
Pause ==
  /\ playback \in {"Acknowledged", "Starting", "Sounding", "Waiting", "Recovering"}
  /\ Order("Pause", cur)
  /\ playback' = "Paused"
  /\ timer' = FALSE
  /\ asked' = FALSE
  /\ UNCHANGED <<cur, refresh, nosrc, engine>>

\* `seekTo`
Seek ==
  /\ playback # "None"
  /\ ~(SeekWaitsWhileRecovering /\ playback \in {"Recovering", "Failed"})
  /\ Order("Seek", cur)
  /\ playback' = Across(playback)
  /\ timer' = FALSE
  /\ asked' = FALSE
  /\ UNCHANGED <<cur, refresh, nosrc, engine>>

--------------------------------------------------------------------------
\* WHAT THE PLAYER HEARS

Same == UNCHANGED <<lastOrder, cur, playback, refresh, nosrc, timer, refused, asked, toEngine>>

Says(pb) ==
  /\ playback' = pb
  /\ UNCHANGED <<lastOrder, cur, refresh, nosrc, timer, refused, asked, toEngine>>

\* `withSounding`
Sounds ==
  /\ playback' = "Sounding"
  /\ refresh' = "Untried"
  /\ UNCHANGED <<lastOrder, cur, nosrc, timer, refused, asked, toEngine>>

\* `ended`
Ended ==
  IF cur < NTracks
  THEN StartTrack(cur + 1)
  ELSE /\ Order("Seek", cur)
       /\ playback' = "Paused"
       /\ timer' = FALSE
       /\ UNCHANGED <<cur, refresh, nosrc, asked>>

\* `sourceFailed`: the catalog is asked under the order there is.
SourceFailed ==
  /\ IF refresh = "Untried"
     THEN playback' = "Recovering" /\ asked' = TRUE
     ELSE playback' = "Failed" /\ asked' = asked
  /\ UNCHANGED <<lastOrder, cur, refresh, nosrc, timer, refused, toEngine>>

\* `heed`
Heed(phase) ==
  CASE playback \in {"Acknowledged", "Starting"} ->
         CASE phase = "Sounding" -> Sounds
           [] phase = "Paused" -> Says("Stopped")
           [] phase = "Ended" -> Ended
           [] phase = "Failed" -> SourceFailed
           [] OTHER -> Same
    [] playback \in {"Sounding", "Waiting"} ->
         CASE phase = "Sounding" -> Sounds
           [] phase = "Waiting" -> Says("Waiting")
           [] phase = "Paused" -> Says("Stopped")
           [] phase = "Ended" -> Ended
           [] phase = "Failed" -> SourceFailed
           [] OTHER -> Same
    [] playback \in {"Paused", "Stopped"} ->
         IF phase = "Sounding" THEN Sounds ELSE Same
    [] OTHER -> Same

\* UpdatedEngineStatus
HearReport ==
  /\ reports # <<>>
  /\ reports' = Tail(reports)
  /\ IF Head(reports).order = lastOrder THEN Heed(Head(reports).phase) ELSE Same
  /\ UNCHANGED <<eOrder, ePhase, eTrack>>

\* CompletedWaitBeforeShowingActivity
TimerEnds ==
  /\ timer
  /\ timer' = FALSE
  /\ playback' = IF playback = "Acknowledged" THEN "Starting" ELSE playback
  /\ UNCHANGED <<lastOrder, cur, refresh, nosrc, refused, asked, toEngine, engine>>

\* CompletedStartPlayback and CompletedResumePlayback, when refused
HearRefused ==
  /\ refused
  /\ refused' = FALSE
  /\ playback' = IF playback \in {"Acknowledged", "Starting"} THEN "Stopped" ELSE playback
  /\ UNCHANGED <<lastOrder, cur, refresh, nosrc, timer, asked, toEngine, engine>>

\* SucceededRefreshSource, with a source or with none, and FailedRefreshSource
CatalogAnswers(answer) ==
  /\ asked
  /\ IF playback = "Recovering"
     THEN CASE answer = "Source" ->
                 /\ cur' = cur /\ refresh' = "Tried" /\ nosrc' = nosrc \ {cur}
                 /\ StartCurrent(cur, "Starting", "Tried", nosrc \ {cur})
            [] answer = "NoSource" ->
                 /\ cur' = cur /\ refresh' = "Tried" /\ nosrc' = nosrc \cup {cur}
                 /\ StartCurrent(cur, "Starting", "Tried", nosrc \cup {cur})
            [] OTHER ->
                 /\ playback' = "Failed" /\ asked' = FALSE
                 /\ UNCHANGED <<lastOrder, cur, refresh, nosrc, timer, refused, toEngine>>
     ELSE asked' = FALSE /\ UNCHANGED <<lastOrder, cur, playback, refresh, nosrc, timer, refused, toEngine>>
  /\ UNCHANGED engine

--------------------------------------------------------------------------
\* THE ENGINE

Said(order, phase) == reports' = Append(reports, [order |-> order, phase |-> phase])

\* `sound` and `obey`: the next order is taken, and what the element is then is said under its number.
Take ==
  /\ toEngine # <<>>
  /\ LET o == Head(toEngine)
         Refuses == refused' = (o.n = lastOrder)
     IN /\ toEngine' = Tail(toEngine)
        /\ eOrder' = o.n
        /\ \/ /\ o.kind = "Start"
              /\ eTrack' = o.track
              /\ \/ ePhase' = "Waiting" /\ UNCHANGED refused
                 \/ ePhase' = "Paused" /\ Refuses
           \/ /\ o.kind = "Resume"
              /\ UNCHANGED eTrack
              /\ \/ /\ ePhase' = IF ePhase \in {"Paused", "Ended"} THEN "Waiting" ELSE ePhase
                    /\ UNCHANGED refused
                 \/ ePhase \in {"Paused", "Ended"} /\ ePhase' = ePhase /\ Refuses
           \/ /\ o.kind = "Pause"
              /\ ePhase' = IF ePhase \in {"Waiting", "Sounding"} THEN "Paused" ELSE ePhase
              /\ UNCHANGED <<eTrack, refused>>
           \/ /\ o.kind = "Seek"
              /\ ePhase' = CASE ePhase = "Sounding" -> "Waiting" [] ePhase = "Ended" -> "Paused" [] OTHER -> ePhase
              /\ UNCHANGED <<eTrack, refused>>
        /\ Said(o.n, ePhase')
  /\ UNCHANGED <<lastOrder, cur, playback, refresh, nosrc, timer, asked>>

\* The element goes on by itself: data comes, runs out, ends, fails, or the system stops the sound.
ElementMoves ==
  /\ \E p \in {"Waiting", "Sounding", "Paused", "Ended", "Failed"} :
       /\ \/ ePhase = "Waiting" /\ p \in {"Sounding", "Failed", "Paused"}
          \/ ePhase = "Sounding" /\ p \in {"Waiting", "Ended", "Failed", "Paused"}
       /\ ePhase' = p
       /\ Said(eOrder, p)
  /\ UNCHANGED <<lastOrder, cur, playback, refresh, nosrc, timer, refused, asked, toEngine, eOrder, eTrack>>

--------------------------------------------------------------------------

Next ==
  \/ \E t \in Tracks : Choose(t)
  \/ Play \/ StartAgain \/ Pause \/ Seek
  \/ HearReport \/ TimerEnds \/ HearRefused
  \/ \E answer \in {"Source", "NoSource", "Failed"} : CatalogAnswers(answer)
  \/ Take \/ ElementMoves

Spec == Init /\ [][Next]_vars

Bounded == lastOrder <= MaxOrder /\ Len(reports) <= MaxUnheard

TypeOK ==
  /\ lastOrder \in Nat /\ cur \in 0..NTracks
  /\ playback \in {"None", "Acknowledged", "Starting", "Sounding", "Waiting",
                   "Paused", "Stopped", "Recovering", "Failed"}
  /\ refresh \in {"Untried", "Tried"} /\ nosrc \subseteq Tracks
  /\ timer \in BOOLEAN /\ refused \in BOOLEAN /\ asked \in BOOLEAN
  /\ eOrder \in Nat /\ eTrack \in 0..NTracks
  /\ ePhase \in {"Idle", "Waiting", "Sounding", "Paused", "Ended", "Failed"}

\* The player never waits for an answer that is not coming (the NOTE on `seekTo`).
NeverOrphaned == playback = "Recovering" => asked

\* A tap just heard is on its way to being shown as slow (`acrossAnOrder`).
AcknowledgedHasTimer == playback = "Acknowledged" => timer

\* Nothing is on its way between the player and the engine.
Quiet == toEngine = <<>> /\ reports = <<>> /\ ~refused /\ ~asked

\* What is heard is the track the player holds.
HeardIsHeld == Quiet /\ ePhase \in {"Sounding", "Waiting"} => eTrack = cur

\* Where the island says there is no sound, there is none.
SilentIsSilent == Quiet /\ playback \in {"Paused", "Stopped", "Failed"} => ePhase # "Sounding"

\* Where the island says there is sound, there is, and it is that track's.
SoundingIsSounding == Quiet /\ playback = "Sounding" => ePhase = "Sounding" /\ eTrack = cur
=============================================================================
