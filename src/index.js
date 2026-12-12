#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';
import { createWorkIqUpstream } from './upstream.js';

const upstream = createWorkIqUpstream();
const server = createServer(upstream);

// When the calling client goes away, take the Work IQ process with us.
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await upstream.close().catch(() => {});
  process.exit(0);
}
process.stdin.on('end', stop);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

await server.connect(new StdioServerTransport());
