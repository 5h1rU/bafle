---------------------------- MODULE PlayerQueue ----------------------------
(* The player's queue: `earlier`, `current` and `later` of the Session
   (packages/web/src/player/session.ts), as the steps of
   packages/web/src/player/PlayerProvider.ts move them.

   The promise (CLAUDE.md, playback rule 12): "a track is queued only once
   something is playing and is never the current track, the queue holds a
   track once among those to come".

   Run:   everystate PlayerQueue.tla                      (the code as it is)
          everystate -config PlayerQueue_twice.cfg PlayerQueue.tla
   Read against the code at a7355d3, and `previous` again once it took the
   track gone back to out of those to come. *)
EXTENDS Naturals, Sequences

CONSTANTS
  NTracks,        \* how many tracks there are
  MaxQueued,      \* bound: how many tracks `earlier` and `later` hold together
  PreviousDrops   \* TRUE: the code, Previous takes what it moves out of `later`. FALSE: the code before

VARIABLES
  earlier,        \* session.earlier
  current,        \* session.current
  later,          \* session.later
  farIn           \* whether the position is past RESTART_AFTER_SECONDS

vars == <<earlier, current, later, farIn>>

Tracks == 1..NTracks
NoTrack == 0                          \* what `current` is before anything is played
List == [i \in 1..NTracks |-> i]      \* the list a row is pressed in: every track, none twice

Without(s, t) == SelectSeq(s, LAMBDA x : x # t)

Init ==
  /\ earlier = <<>>
  /\ current = NoTrack
  /\ later = <<>>
  /\ farIn = FALSE

\* `choose` and `queueFrom`: a row of the list is pressed.
Choose(i) ==
  /\ List[i] # current
  /\ earlier' = SubSeq(List, 1, i - 1)
  /\ current' = List[i]
  /\ later' = SubSeq(List, i + 1, Len(List))
  /\ farIn' = FALSE

\* `enqueue`: Play next, or Add to queue, from a row's menu.
Enqueue(t, next) ==
  /\ current # NoTrack
  /\ t # current
  /\ LET rest == Without(later, t)
     IN later' = IF next THEN <<t>> \o rest ELSE Append(rest, t)
  /\ UNCHANGED <<earlier, current, farIn>>

\* `next` and `advance`: Next is pressed, or the track ended.
Next ==
  /\ later # <<>>
  /\ earlier' = Append(earlier, current)
  /\ current' = Head(later)
  /\ later' = Tail(later)
  /\ farIn' = FALSE

\* `previous`, within the first seconds of the track.
Previous ==
  /\ earlier # <<>>
  /\ ~farIn
  /\ LET back == earlier[Len(earlier)]
         rest == IF PreviousDrops THEN Without(Without(later, back), current) ELSE later
     IN /\ earlier' = SubSeq(earlier, 1, Len(earlier) - 1)
        /\ current' = back
        /\ later' = <<current>> \o rest
  /\ farIn' = FALSE

\* `playFromQueue`: a song of the queue is pressed.
PlayFromQueue(i) ==
  /\ earlier' = earlier \o <<current>> \o SubSeq(later, 1, i - 1)
  /\ current' = later[i]
  /\ later' = SubSeq(later, i + 1, Len(later))
  /\ farIn' = FALSE

\* `moveInQueue`: a song of the queue is put down in another place.
Move(from, to) ==
  /\ from # to
  /\ LET others == SubSeq(later, 1, from - 1) \o SubSeq(later, from + 1, Len(later))
     IN later' = SubSeq(others, 1, to - 1) \o <<later[from]>> \o SubSeq(others, to, Len(others))
  /\ UNCHANGED <<earlier, current, farIn>>

\* The sound goes on past the first seconds.
PlayOn ==
  /\ current # NoTrack
  /\ ~farIn
  /\ farIn' = TRUE
  /\ UNCHANGED <<earlier, current, later>>

NextStep ==
  \/ \E i \in DOMAIN List : Choose(i)
  \/ \E t \in Tracks, next \in BOOLEAN : Enqueue(t, next)
  \/ Next
  \/ Previous
  \/ \E i \in DOMAIN later : PlayFromQueue(i)
  \/ \E from \in DOMAIN later, to \in DOMAIN later : Move(from, to)
  \/ PlayOn

Spec == Init /\ [][NextStep]_vars

Bounded == Len(earlier) + Len(later) <= MaxQueued

TypeOK ==
  /\ current \in Tracks \cup {NoTrack}
  /\ \A i \in DOMAIN earlier : earlier[i] \in Tracks
  /\ \A i \in DOMAIN later : later[i] \in Tracks
  /\ farIn \in BOOLEAN

\* The queue holds a track once among those to come.
QueuedOnce == \A i, j \in DOMAIN later : i # j => later[i] # later[j]

\* What is to come is never the current track.
CurrentNotQueued == \A i \in DOMAIN later : later[i] # current
=============================================================================
