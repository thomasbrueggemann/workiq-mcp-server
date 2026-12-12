# workiq-mcp-server

A local MCP server that lets a coding agent ask Microsoft 365 Copilot questions
and use the answers. It sits in front of Microsoft's
[Work IQ](https://github.com/microsoft/work-iq) CLI:

```
coding agent ──stdio──▶ workiq-mcp-server ──stdio──▶ workiq mcp ──▶ Microsoft 365 Copilot
```

## Tools

| Tool | What it does |
| --- | --- |
| `ask` | Asks Copilot a question. Returns the answer and a `conversationId` for follow-ups. |
| `list_agents` | Lists agents you can pass to `ask` as `agentId`. |

## Why not use `workiq mcp` directly?

You can. This wrapper adds three things:

- **Read-only by construction.** Only the two tools above exist. `workiq mcp` also
  offers `accept_eula`, and in tenants set up for it, tools that create, update
  and delete Microsoft 365 data.
- **A pinned CLI version**, installed once instead of fetched as `@latest`.
- **A five-minute timeout** for slow Copilot answers.

## Before you start

You need:

- Node 20 or newer, and git.
- A Microsoft 365 work account for which **Work IQ is enabled**. A tenant
  administrator has to set it up once, including a usage-based billing plan that
  you are assigned to. See
  [Enable Work IQ](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/enable-work-iq).

Accept Microsoft's license terms, then check that you can sign in and get an
answer. This server cannot work until this does:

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

## Configuration

| Variable | Purpose | Default |
| --- | --- | --- |
| `WORKIQ_ACCOUNT` | Which cached account to use, if you have several | Work IQ's choice |
| `WORKIQ_TIMEOUT_MS` | How long to wait for an answer | `300000` |

## Development

`npm test` runs against a fake Work IQ. `npm run smoke` makes one real call,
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
