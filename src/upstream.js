import { createRequire } from 'node:module';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

// The pinned Work IQ CLI from node_modules, so no download happens at start-up.
const WORKIQ_BIN = createRequire(import.meta.url).resolve('@microsoft/workiq/bin/workiq.js');
const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * A lazily started connection to `workiq mcp`. It starts on the first call and
 * starts again if the process has exited.
 */
export function createWorkIqUpstream(env = process.env) {
  const timeout = Number(env.WORKIQ_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS;
  let connecting;

  async function connect() {
    const args = [WORKIQ_BIN, 'mcp'];
    if (env.WORKIQ_ACCOUNT) args.push('--account', env.WORKIQ_ACCOUNT);

    const client = new Client({ name: 'workiq-local', version: '0.1.0' });
    client.onclose = () => { connecting = undefined; };
    // stdout carries the protocol; Work IQ's diagnostics go to our stderr.
    await client.connect(
      new StdioClientTransport({ command: process.execPath, args, env, stderr: 'inherit' }),
      { timeout },
    );
    return client;
  }

  function client() {
    connecting ??= connect().catch((error) => {
      connecting = undefined;
      throw error;
    });
    return connecting;
  }

  return {
    async callTool(name, args, signal) {
      return (await client()).callTool({ name, arguments: args }, undefined, { timeout, signal });
    },
    async close() {
      if (connecting) await (await connecting).close();
    },
  };
}
