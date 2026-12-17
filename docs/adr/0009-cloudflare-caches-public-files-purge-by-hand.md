# Cloudflare caches public files: replace one, purge it by hand

Cloudflare sits in front of the server and keeps static files at its edge for 4 hours (`cache-control: max-age=14400`). Vite's built assets have a hash in their names, so a new build means new URLs. The files in `client/public/` do not: the share card (`og.jpg`), `favicon.png`, `art/` and the Word pictures keep the same URL forever. When we redeployed a new share card, the live site's HTML was right but Cloudflare kept serving the old `og.jpg`, and so did every link preview, until we purged it.

For now, whoever replaces a file in `client/public/` purges its URL after the deploy: Cloudflare → Caching → Purge Cache → Custom Purge. We did not turn off caching for those files: they are most of what a Room downloads, and they rarely change.

## Consequences

- After replacing a public file, check that it went out: `curl -sI https://xmas.hagerf.se/<file> | grep -iE "content-length|cf-cache-status"` should show the new size.
- Chat apps also cache each link's preview. To check a new share card, test with a link nobody has shared yet (`?v=N`).

## TODO

- [ ] Version the share card URL automatically: the server hashes `og.jpg` once at startup and writes `og.jpg?v=<hash>` into `og:image` and `twitter:image` (`server/src/meta.ts`, plus a test in `server/test/meta.test.ts`). Cloudflare's cache key includes the query string, so a new card becomes a new URL with every deploy and needs no purge. About 10 minutes. Then this ADR covers only the other public files.
