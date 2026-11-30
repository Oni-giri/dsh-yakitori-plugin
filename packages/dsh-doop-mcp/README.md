# @yakitori/dsh-doop-mcp

Connects the Doop design studio as a stateless MCP server so the agent can
work on Doop canvases with you.

## Install

1. Make this package resolvable from the dsh profile (symlink into the
   profile's `node_modules`, add it to the profile bundle list, or install from
   the path via the plugin manager).
2. Put the agent key in `$DSH_HOME/.env`:
   `DOOP_AGENT_KEY=dpk_…` — mint the key in Doop Settings. Revoking it in Doop
   cuts the connection off immediately.
3. Default URL is the Umbrel-internal `http://yakitori-doop_web_1:4400/mcp`
   (works when dsh runs on the same Umbrel as the `yakitori-doop` app). For
   other hosts, edit `url` in `cordis.patch.yml` to Doop's public hostname.

`failOnStartupError: false` keeps a Doop outage from stopping the harness; the
tools appear once the endpoint answers.
