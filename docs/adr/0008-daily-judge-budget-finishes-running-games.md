# A daily Judge budget blocks new Games but lets running ones finish

The game is public now, and every Snapshot is a paid call to the Judge. Nothing in the code capped that, and TypeSafe has no balance API (ADR-0007). So the server keeps a Judge budget: the estimated USD it has spent on the Judge since UTC midnight, capped by `JUDGE_DAILY_USD` (production: $1, about 175 Player-Games). The budget is checked only when a Game starts (its first Round). Once the budget is spent, the Screen shows "Santa is sleeping" and can't start a Game until the next UTC day. Games already running keep calling the Judge until they end.

We looked at two other options. A hard stop at the cap would freeze or empty a Round in the middle of someone's party: the outage path pauses the timer, which would last until midnight. Switching to the mock judge past the cap would give fake guesses, and those would have to be disclosed (ADR-0007). Overshooting by a few cents is better than either.

## Consequences

- Real spend can go over `JUDGE_DAILY_USD` by up to the cost of the Games that were running when the cap was hit.
- The counter lives in memory (ADR-0001): a restart resets the day's spend, so each restart allows up to one more day's budget. We accept that.
- Spend is an estimate (tokens × list price, ADR-0007). If TypeSafe changes its price, update `JEV_USD_PER_TOKEN` or the budget stops matching the bill.
- Rooms at once (`MAX_ROOMS`) and Rooms created per IP per hour are capped separately. They stop one script from using up everyone's budget; the budget is the cost ceiling.
