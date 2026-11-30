# dsh-yakitori-plugin

Yakitori's own DeepSeek Harness (dsh) bundles — the plugins written for our
own installs, kept here so they can be reused on other machines.

Every package is a dsh profile bundle (`dsh.bundle.patch` in its package.json)
that a profile mounts directly; no npm publish is needed. Clone this repo and
point the consuming dsh profile at the package folder (symlink it into the
profile's `node_modules`, add it to the profile's bundle list, or install it
through dsh's plugin manager from the path).

## Packages

| Package | What it does | Needs |
|---|---|---|
| [`packages/dsh-web-search-tinyfish`](packages/dsh-web-search-tinyfish) | Routes `web_search` and `web_fetch` through TinyFish (Search API + Fetch API, which renders JS-heavy pages and reads PDFs), replacing DeepSeek-native search and the plain HTTP fetcher. Ships a client key panel on the Plugins page. | `TINYFISH_API_KEY` credential — set on the Plugins page after install |
| [`packages/dsh-doop-mcp`](packages/dsh-doop-mcp) | Connects the Doop design studio as an MCP server so the agent can work on Doop canvases. Defaults to the Umbrel-internal URL `http://yakitori-doop_web_1:4400/mcp`; edit `url` in its `cordis.patch.yml` for other hosts. | `DOOP_AGENT_KEY=dpk_…` in `$DSH_HOME/.env` — mint the key in Doop Settings |

Both packages are declared `private` (no accidental `npm publish`); drop the
`private` field if you ever want to publish them under the `@yakitori` scope.

## History

These were originally built as `@local/web-search-tinyfish` (as
`tinyfish-search`) and `@local/doop-mcp` in the workspace of the Umbrel
DeepSeek Harness app, then ported here under the `@yakitori` scope. The Doop
agent key that used to sit in the patch file was replaced with the
`DOOP_AGENT_KEY` environment read at the same time.

## License

MIT
