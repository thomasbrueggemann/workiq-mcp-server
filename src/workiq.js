import { createRequire } from 'node:module';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { VERSION } from './server.js';

// The pinned Work IQ CLI from node_modules, so no download happens at start-up.
const WORKIQ_BIN = createRequire(import.meta.url).resolve('@microsoft/workiq/bin/workiq.js');

/**
 * Asks through `workiq mcp`. The process starts on the first call and starts
 * again if it has exited.
 */
export function createWorkIq({ env = process.env, timeoutMs }) {
  let connecting;

  async function connect() {
    const args = [WORKIQ_BIN, 'mcp'];
    if (env.WORKIQ_ACCOUNT) args.push('--account', env.WORKIQ_ACCOUNT);

    const client = new Client({ name: 'workiq-local', version: VERSION });
    client.onclose = () => { connecting = undefined; };
    // stdout carries the protocol; Work IQ's diagnostics go to our stderr.
    await client.connect(
      new StdioClientTransport({ command: process.execPath, args, env, stderr: 'inherit' }),
      { timeout: timeoutMs },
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
    async ask(args, signal) {
      const result = await (await client()).callTool(
        { name: 'ask', arguments: args },
        undefined,
        { timeout: timeoutMs, signal },
      );
      const text = (result.content ?? []).map((part) => part.text).filter(Boolean).join('\n');
      // Work IQ reports its own failures as tool errors rather than throwing.
      if (result.isError) throw new Error(text || 'Work IQ returned an error without a message.');
      return { text, conversationId: result.structuredContent?.conversationId ?? undefined };
    },
    async close() {
      if (connecting) await (await connecting).close();
    },
  };
}
