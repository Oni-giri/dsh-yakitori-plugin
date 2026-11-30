# @yakitori/dsh-web-search-tinyfish

Routes dsh's web tools through [TinyFish](https://tinyfish.ai):

- `web_search` uses the TinyFish Search API, replacing DeepSeek-native search.
- `web_fetch` uses the TinyFish Fetch API, which renders JavaScript-heavy pages
  and reads PDFs, replacing the plain HTTP fetcher.

Ships a host bundle (the patch that pins the providers and disables the native
search row) plus the client half: a TinyFish key panel on the Plugins page that
stores the key in the credentials service under `TINYFISH_API_KEY`.

## Install

1. Make this package resolvable from the dsh profile (symlink into the
   profile's `node_modules`, add it to the profile bundle list, or install from
   the path via the plugin manager).
2. Set the TinyFish API key on the Plugins page (stored as the
   `TINYFISH_API_KEY` credential).

To fetch without TinyFish, set `fetchProvider: http` on the `web` row in
`cordis.patch.yml`.
