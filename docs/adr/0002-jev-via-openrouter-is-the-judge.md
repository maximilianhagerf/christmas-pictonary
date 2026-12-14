# Jev via OpenRouter is the judge; Gemini is the backup

Status: superseded by ADR-0007 (production uses Jev direct from TypeSafe, no backup).

The game is "vs Jev", but no TypeSafe API key was available, so during the hackathon drawings were judged by Gemini (`google/gemini-3.1-flash-lite`) through OpenRouter. Jev is also offered on OpenRouter (`typesafe/jev-1.14`, same choice / yes-no / score questions, image sent inline as base64), so we use the real Jev with the one OpenRouter key we have. Gemini stays as a backup, switchable with the `JUDGE=gemini` env var; a TypeSafe key alone still calls Jev directly.

Players no longer see the name Jev: the opponent is presented as Santa (ADR-0005). Jev is still the Judge.

## Update 2026-12-13: production calls Jev direct from TypeSafe

A TypeSafe key arrived after the hackathon, and production now sets `JUDGE=jev-direct`: Jev straight from TypeSafe, skipping OpenRouter's long-context image mode. OpenRouter remains the code default (with only `OPENROUTER_API_KEY` set) and Gemini remains the backup. Two things in this ADR no longer hold for the live judge:

- **The model is not pinned.** Direct calls use TypeSafe's `jev-latest` unless `JEV_MODEL` is set, so a TypeSafe update can change scoring between parties. Set the `JEV_MODEL` env var before an event if that matters.
- **Cost is an estimate.** TypeSafe reports tokens but no cost and has no balance API, so the host's spend panel multiplies tokens by a list price.

## Consequences

- We switched without running the sketch test. The win bar (0.5) and text bar (0.75) in `shared/src/rules.ts` were tuned on Gemini; probabilities are not comparable between models, so re-tune them first if rounds feel too easy, too hard, or too trigger-happy on text.
- OpenRouter runs every image request to Jev in long-context mode (slower, less accurate per their docs). If calls exceed the 4 s scheduler timeout, the outage banner appears: switch to `JUDGE=gemini`.
- Via OpenRouter the model is pinned (`typesafe/jev-1.14`), not `~typesafe/jev-latest`, so a silent model update can't change scoring mid-event. Direct from TypeSafe it is not (see the update above).

## Considered options

- Pick a judge per call and fall back to Gemini when Jev fails: rejected, because two uncalibrated judges in one round make winning and naughty flags inconsistent.
