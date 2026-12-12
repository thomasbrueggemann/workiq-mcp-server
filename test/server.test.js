import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server.js';

// Runs the server against a fake Work IQ: no sign-in, no network, no credits.
async function connect(reply) {
  const calls = [];
  const upstream = {
    async callTool(name, args) {
      calls.push({ name, args });
      return reply(name, args);
    },
  };
  const client = new Client({ name: 'test', version: '0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(upstream).connect(a);
  await client.connect(b);
  return { client, calls };
}

test('exposes only ask and list_agents, both read-only', async () => {
  const { client } = await connect(() => ({ content: [] }));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ['ask', 'list_agents']);
  assert.ok(tools.every((t) => t.annotations.readOnlyHint));
});

test('ask forwards arguments and returns answer with conversationId', async () => {
  const { client, calls } = await connect(() => ({
    content: [{ type: 'text', text: 'the answer' }],
    structuredContent: { conversationId: 'abc' },
  }));
  const args = { question: 'what next?', conversationId: 'abc' };
  const result = await client.callTool({ name: 'ask', arguments: args });
  assert.deepEqual(calls, [{ name: 'ask', args }]);
  assert.deepEqual(result.content.map((c) => c.text), ['the answer', 'conversationId: abc']);
  assert.equal(result.isError, false);
});

test('upstream failures reach the caller as tool errors', async () => {
  const { client } = await connect(() => { throw new Error('sign-in required'); });
  const result = await client.callTool({ name: 'ask', arguments: { question: 'hi' } });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /sign-in required/);
});

test('a tool we do not expose is never forwarded', async () => {
  const { client, calls } = await connect(() => ({ content: [] }));
  const result = await client.callTool({ name: 'delete_entity', arguments: {} });
  assert.equal(result.isError, true);
  assert.equal(calls.length, 0);
});
