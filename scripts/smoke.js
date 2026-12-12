// Live check against your tenant: uses your sign-in and costs Copilot credits.
//   npm run smoke
//   npm run smoke -- "What is on my calendar tomorrow?"
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const server = fileURLToPath(new URL('../src/index.js', import.meta.url));
const question = process.argv[2] ?? 'Reply with the single word OK. Do not search my data.';

const client = new Client({ name: 'smoke', version: '0' });
await client.connect(
  new StdioClientTransport({ command: process.execPath, args: [server], env: process.env, stderr: 'inherit' }),
);
const { tools } = await client.listTools();
console.log('tools:', tools.map((t) => t.name).join(', '));
const result = await client.callTool({ name: 'ask', arguments: { question } }, undefined, { timeout: 300_000 });
console.log(result.content.map((c) => c.text).join('\n'));
await client.close();
process.exit(result.isError ? 1 : 0);
