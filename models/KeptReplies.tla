---------------------------- MODULE KeptReplies ----------------------------
(* One list of the catalog's as one isolate keeps it: `keptRepliesOver` in
   packages/server/src/Kept/KeptReplies.ts, with visits that arrive while the
   catalog is still being asked.

   The promise (CLAUDE.md, "Where the provider is chosen"): a visit is
   answered from what is kept, and no visit waits for the provider but the
   first. Audius answers Bafle's token ten times a second, and a list with a
   question for each genre is asked two at a time to stay under that.

   Run:   everystate KeptReplies.tla                          (the code as it is)
          everystate -config KeptReplies_alone.cfg KeptReplies.tla  (before the fix: fails)
   Read against the code at ef9c2ae, with visits joining the one that asks
   (`askedOnce`). *)
EXTENDS Naturals, FiniteSets

CONSTANTS
  Visits,       \* the visits that may be under way at once
  JoinsAsking   \* TRUE: the code, where a visit that finds the catalog being asked waits for that answer. FALSE: each asks it

VARIABLES
  mine,         \* how old what the isolate remembers is: "none", "fresh", "stale" or "old"
  theirs,       \* how old what Workers KV holds is
  askedBehind,  \* `askedBehindAt` is within ASKED_AGAIN_AFTER
  visit,        \* each visit: "away", "waiting" for the catalog, or "answered"
  direct,       \* how many visits' own questions to the catalog are on their way
  behind        \* how many questions asked behind a reply are on their way

vars == <<mine, theirs, askedBehind, visit, direct, behind>>

Rank(age) == CASE age = "fresh" -> 0 [] age = "stale" -> 1 [] age = "old" -> 2 [] OTHER -> 3
Younger(a, b) == IF Rank(a) <= Rank(b) THEN a ELSE b
Older(age) == CASE age = "fresh" -> "stale" [] age = "stale" -> "old" [] OTHER -> age

Init ==
  /\ mine = "none" /\ theirs = "none" /\ askedBehind = FALSE
  /\ visit = [v \in Visits |-> "away"] /\ direct = 0 /\ behind = 0

\* The effect `keep` returns, up to where it answers or asks.
Arrives(v) ==
  /\ visit[v] = "away"
  /\ LET found == Younger(mine, theirs)
     IN /\ mine' = found
        /\ IF found = "fresh"
           THEN /\ visit' = [visit EXCEPT ![v] = "answered"]
                /\ UNCHANGED <<askedBehind, direct, behind>>
           ELSE IF found = "stale"
           THEN /\ visit' = [visit EXCEPT ![v] = "answered"]
                /\ askedBehind' = TRUE
                /\ behind' = IF askedBehind THEN behind ELSE behind + 1
                /\ UNCHANGED direct
           ELSE /\ visit' = [visit EXCEPT ![v] = "waiting"]
                /\ direct' = IF JoinsAsking /\ direct > 0 THEN direct ELSE direct + 1
                /\ UNCHANGED <<askedBehind, behind>>
  /\ UNCHANGED theirs

\* The catalog answers a visit's question, or fails it.
Answered(v, ok) ==
  /\ visit[v] = "waiting"
  /\ IF JoinsAsking
     THEN visit' = [w \in Visits |-> IF visit[w] = "waiting" THEN "answered" ELSE visit[w]] /\ direct' = 0
     ELSE visit' = [visit EXCEPT ![v] = "answered"] /\ direct' = direct - 1
  /\ IF ok THEN mine' = "fresh" /\ theirs' = "fresh" ELSE UNCHANGED <<mine, theirs>>
  /\ UNCHANGED <<askedBehind, behind>>

\* The catalog answers what was asked behind a reply, or fails it.
AnsweredBehind(ok) ==
  /\ behind > 0
  /\ behind' = behind - 1
  /\ IF ok THEN mine' = "fresh" /\ theirs' = "fresh" ELSE UNCHANGED <<mine, theirs>>
  /\ UNCHANGED <<askedBehind, visit, direct>>

Leaves(v) ==
  /\ visit[v] = "answered"
  /\ visit' = [visit EXCEPT ![v] = "away"]
  /\ UNCHANGED <<mine, theirs, askedBehind, direct, behind>>

\* Time passes, with nothing asked of the catalog on its way: a reply ages, KV
\* lets go of one too old to show, and the minute after asking behind is over.
TimePasses ==
  /\ direct = 0 /\ behind = 0
  /\ mine' = Older(mine)
  /\ theirs' = IF theirs = "old" THEN "none" ELSE Older(theirs)
  /\ askedBehind' = FALSE
  /\ UNCHANGED <<visit, direct, behind>>

Next ==
  \/ \E v \in Visits : Arrives(v) \/ Leaves(v)
  \/ \E v \in Visits, ok \in BOOLEAN : Answered(v, ok)
  \/ \E ok \in BOOLEAN : AnsweredBehind(ok)
  \/ TimePasses

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ mine \in {"none", "fresh", "stale", "old"} /\ theirs \in {"none", "fresh", "stale", "old"}
  /\ askedBehind \in BOOLEAN /\ direct \in Nat /\ behind \in Nat
  /\ \A v \in Visits : visit[v] \in {"away", "waiting", "answered"}

\* The catalog is asked for a list by one question at a time.
AskedOnceAtATime == direct + behind <= 1
=============================================================================
