# workiq-mcp-server

A local MCP server that lets a coding agent ask Microsoft 365 Copilot questions
and use the answers. It goes through Microsoft's
[Work IQ](https://github.com/microsoft/work-iq) CLI, and can fall back to the
[Copilot Chat API on Microsoft Graph](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/chat/overview)
when Work IQ fails:

```
coding agent ──stdio──▶ workiq-mcp-server ─┬─▶ workiq mcp ─────────▶ Microsoft 365 Copilot
                                           └─▶ Microsoft Graph ────▶   (fallback, optional)
```

## Tool

| Tool | What it does |
| --- | --- |
| `ask` | Asks Copilot a question. Takes an optional `conversationId` for follow-ups and `fileUrls` (OneDrive or SharePoint) as context. |

## Why not use `workiq mcp` directly?

You can. This wrapper adds:

- **Read-only by construction.** Only `ask` exists. `workiq mcp` also offers
  `accept_eula`, and in tenants set up for it, tools that create, update and
  delete Microsoft 365 data.
- **A second route** to Copilot if you set up the Graph fallback.
- **A pinned CLI version**, installed once instead of fetched as `@latest`.
- **A five-minute timeout** for slow Copilot answers.

## Before you start

You need:

- Node 20.3 or newer, and git.
- A Microsoft 365 work account for which **Work IQ is enabled**. A tenant
  administrator has to set it up once, including a usage-based billing plan that
  you are assigned to. See
  [Enable Work IQ](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/enable-work-iq).

Accept Microsoft's license terms, then check that you can sign in and get an
answer. If it does not work for you, set up the Graph fallback below instead.

```bash
npx -y @microsoft/workiq@1.0.1 accept-eula
```

```bash
npx -y @microsoft/workiq@1.0.1 ask -q "What did I work on last week?"
```

## Install

```bash
git clone https://github.com/thomasbrueggemann/workiq-mcp-server.git
```

```bash
cd workiq-mcp-server && npm ci --omit=dev
```

Register it with Claude Code, from that folder:

```bash
claude mcp add --scope user workiq -- node "$PWD/src/index.js"
```

For other MCP clients:

```json
{
  "mcpServers": {
    "workiq": { "command": "node", "args": ["/absolute/path/to/workiq-mcp-server/src/index.js"] }
  }
}
```

To update, run `git pull && npm ci --omit=dev` in the folder.

### Without cloning

```bash
claude mcp add --scope user workiq -- npx -y github:thomasbrueggemann/workiq-mcp-server
```

The first start downloads about 170 MB and may exceed your client's start-up
timeout. If it does, reconnect once the download has finished.

## Graph fallback (optional)

With this set up, a question that Work IQ fails to answer goes to the Copilot
Chat API, and the answer says so. It needs a Microsoft 365 Copilot add-on
license, but no Work IQ billing plan. The API is in preview: Microsoft does not
support it for production use, and it can change.

**1. Register an app** (you or your administrator), in the Entra admin center
under *App registrations → New registration*, single tenant:

- *Authentication → Add a platform → Mobile and desktop applications*, redirect
  URI `http://localhost`. No client secret.
- *API permissions → Microsoft Graph → Delegated*: `Sites.Read.All`,
  `Mail.Read`, `People.Read.All`, `OnlineMeetingTranscript.Read.All`,
  `Chat.Read`, `ChannelMessage.Read.All`, `ExternalItem.Read.All`. The API
  requires all seven.
- *Grant admin consent*.

**2. Sign in once**, with the IDs from the app's overview page:

```bash
WORKIQ_GRAPH_CLIENT_ID=<client-id> WORKIQ_GRAPH_TENANT_ID=<tenant-id> node src/index.js login
```

**3. Register the server with the same two variables:**

```bash
claude mcp add --scope user workiq -e WORKIQ_GRAPH_CLIENT_ID=<client-id> -e WORKIQ_GRAPH_TENANT_ID=<tenant-id> -- node "$PWD/src/index.js"
```

If you registered it before, run `claude mcp remove --scope user workiq` first.

How it behaves:

- Work IQ is always tried first.
- A follow-up stays with the service that started the conversation. Graph
  conversation IDs start with `graph:`. If Work IQ fails on a follow-up, you get
  the error, because Graph does not have that conversation's history.
- Web search is turned off for Graph questions.
- The sign-in, including a refresh token, is cached in
  `~/.workiq-mcp-server/token-cache.json`, readable by your user only on macOS
  and Linux. Delete the file to sign out.

## Configuration

| Variable | Purpose | Default |
| --- | --- | --- |
| `WORKIQ_GRAPH_CLIENT_ID` | App registration for the Graph fallback | fallback off |
| `WORKIQ_GRAPH_TENANT_ID` | Your tenant, for the Graph fallback | fallback off |
| `WORKIQ_ACCOUNT` | Which cached account to use, if you have several | first or Work IQ's choice |
| `WORKIQ_TIMEOUT_MS` | How long to wait for an answer, per service | `300000` |

## Development

`npm test` runs against fake services. `npm run smoke` makes one real call,
which uses your sign-in and Copilot credits.

Change the CLI version with `npm install --save-exact @microsoft/workiq@<version>`,
then run both.

## Care

- Answers contain company data and land in your agent's context. Check that your
  organisation's policy allows that for the agent you use.
- Answers are built from mail and chats that others wrote, so they can carry
  prompt injection. The tool description tells the agent to treat them as data,
  which lowers the risk and does not remove it.
- The server speaks stdio only. It opens no network port.

## License

[MIT](LICENSE). This covers the code in this repository only. The Work IQ CLI it
installs is Microsoft's and has its own license terms.
