# Jev via OpenRouter is the judge; Gemini is the backup

The game is "vs Jev", but no TypeSafe API key was available, so during the hackathon drawings were judged by Gemini (`google/gemini-3.1-flash-lite`) through OpenRouter. Jev is also offered on OpenRouter (`typesafe/jev-1.14`, same choice / yes-no / score questions, image sent inline as base64), so we use the real Jev with the one OpenRouter key we have. Gemini stays as a backup, switchable live with `fly secrets set JUDGE=gemini`; a TypeSafe key alone still calls Jev directly.

Players no longer see the name Jev: the opponent is presented as Santa (ADR-0005). Jev is still the Judge.

## Consequences

- We switched without running the sketch test. The win bar (0.5) and text bar (0.75) in `shared/src/rules.ts` were tuned on Gemini; probabilities are not comparable between models, so re-tune them first if rounds feel too easy, too hard, or too trigger-happy on cheating.
- OpenRouter runs every image request to Jev in long-context mode (slower, less accurate per their docs). If calls exceed the 4 s scheduler timeout, the outage banner appears: switch to `JUDGE=gemini`.
- The model is pinned, not `~typesafe/jev-latest`, so a silent model update can't change scoring mid-event. Bump `JEV_MODEL` on purpose.

## Considered options

- Pick a judge per call and fall back to Gemini when Jev fails: rejected, because two uncalibrated judges in one round make winning and cheating inconsistent.
