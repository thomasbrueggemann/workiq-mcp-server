#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createGraphAuth } from './auth.js';
import { withFallback } from './fallback.js';
import { createGraphAsk } from './graph.js';
import { createServer } from './server.js';
import { createWorkIq } from './workiq.js';

const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;
const timeoutMs = Number(process.env.WORKIQ_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
const graphAuth = createGraphAuth();

if (process.argv[2] === 'login') {
  if (!graphAuth) {
    console.error('Set WORKIQ_GRAPH_CLIENT_ID and WORKIQ_GRAPH_TENANT_ID first (see README).');
    process.exit(1);
  }
  console.error(`Signed in as ${await graphAuth.login()}.`);
  process.exit(0);
}

const workiq = createWorkIq({ timeoutMs });
const graph = graphAuth && createGraphAsk({ getToken: graphAuth.getToken, timeoutMs });
const server = createServer(withFallback(workiq.ask, graph));

// When the calling client goes away, take the Work IQ process with us.
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await workiq.close().catch(() => {});
  process.exit(0);
}
process.stdin.on('end', stop);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

await server.connect(new StdioServerTransport());
