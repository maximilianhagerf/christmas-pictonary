# Jev direct from TypeSafe is the only live judge, with no backup

Supersedes ADR-0002. Production judges every Snapshot with Jev straight from TypeSafe (`JUDGE=jev-direct`, `TYPESAFE_API_KEY` set in Dokploy, ADR-0001). There is no backup judge configured: no OpenRouter key in production, so no Gemini fallback. We stick with Jev because a second, uncalibrated judge would make winning and naughty flags feel different from one party to the next, and the win and text bars are tuned for Jev alone.

## Consequences

- If TypeSafe is down, Santa can't guess: after 3 failed calls the outage banner shows and the timer pauses, until calls succeed again. Mock mode (`JEV_MOCK=1`) is the only switch left, and must be disclosed to Players.
- The model is not pinned: direct calls use `jev-latest` unless `JEV_MODEL` is set, so a TypeSafe update can change scoring between parties.
- Cost is an estimate: TypeSafe reports tokens but no cost and has no balance API, so the spend panel multiplies tokens by a list price.
- The win bar was raised from 0.5 to 0.7 by feel (simple drawings won too easily), not by a sketch test.
- The code still supports Jev via OpenRouter and Gemini (`JUDGE=gemini`); they are unused in production.
