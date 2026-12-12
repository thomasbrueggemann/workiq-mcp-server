import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { withFallback } from '../src/fallback.js';
import { createGraphAsk } from '../src/graph.js';
import { createServer } from '../src/server.js';

// Fake backends throughout: no sign-in, no network, no credits.
async function connect(ask) {
  const client = new Client({ name: 'test', version: '0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(ask).connect(a);
  await client.connect(b);
  return client;
}

const fails = async () => { throw new Error('no billing plan'); };
const answers = (text, conversationId) => async () => ({ text, conversationId });

// Stands in for Graph: one reply per request, and a record of what was sent.
function fakeFetch(...replies) {
  const requests = [];
  const fetch = async (url, { body, headers }) => {
    requests.push({ url, body: JSON.parse(body), headers });
    const { status = 200, json } = replies[requests.length - 1];
    return new Response(JSON.stringify(json), { status });
  };
  return { fetch, requests };
}

const graphAsk = (fetch) => createGraphAsk({ getToken: async () => 'token', timeoutMs: 1000, fetch });

const chatReply = {
  json: {
    messages: [
      { text: 'what next?' },
      {
        text: 'ship it',
        attributions: [
          { attributionType: 'citation', providerDisplayName: 'Standup', seeMoreWebUrl: 'https://example.test/s' },
          { attributionType: 'annotation', providerDisplayName: 'A person', seeMoreWebUrl: 'https://example.test/p' },
        ],
      },
    ],
  },
};

test('exposes only ask, read-only', async () => {
  const client = await connect(answers('x'));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name), ['ask']);
  assert.equal(tools[0].annotations.readOnlyHint, true);
});

test('returns answer and conversationId', async () => {
  const client = await connect(answers('the answer', 'abc'));
  const result = await client.callTool({ name: 'ask', arguments: { question: 'q' } });
  assert.deepEqual(result.content.map((c) => c.text), ['the answer', 'conversationId: abc']);
});

test('failures reach the caller as tool errors', async () => {
  const client = await connect(withFallback(fails, undefined));
  const result = await client.callTool({ name: 'ask', arguments: { question: 'q' } });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /no billing plan/);
});

test('Graph is not called while Work IQ works', async () => {
  const ask = withFallback(answers('from work iq', 'w1'), fails);
  assert.deepEqual(await ask({ question: 'q' }), { text: 'from work iq', conversationId: 'w1' });
});

test('falls back to Graph, says so, and marks the conversation', async () => {
  const result = await withFallback(fails, answers('from graph', 'g1'))({ question: 'q' });
  assert.equal(result.text, 'from graph');
  assert.equal(result.conversationId, 'graph:g1');
  assert.match(result.note, /Graph because Work IQ failed: no billing plan/);
});

test('a Graph follow-up goes straight to Graph', async () => {
  const seen = [];
  const graph = async (args) => { seen.push(args.conversationId); return { text: 't', conversationId: 'g1' }; };
  await withFallback(fails, graph)({ question: 'q', conversationId: 'graph:g1' });
  assert.deepEqual(seen, ['g1']);
});

test('a Work IQ follow-up is not moved to Graph without its history', async () => {
  const ask = withFallback(fails, answers('wrong', 'g1'));
  await assert.rejects(ask({ question: 'q', conversationId: 'w1' }), /without conversationId/);
});

test('a cancelled call does not fall back', async () => {
  const ask = withFallback(fails, answers('wrong', 'g1'));
  await assert.rejects(ask({ question: 'q' }, AbortSignal.abort()), /no billing plan/);
});

test('reports both errors when both fail', async () => {
  const graph = async () => { throw new Error('not signed in'); };
  await assert.rejects(withFallback(fails, graph)({ question: 'q' }), /no billing plan[\s\S]*not signed in/);
});

test('Graph creates a conversation, asks with web search off, and lists citations', async () => {
  const { fetch, requests } = fakeFetch({ status: 201, json: { id: 'c1' } }, chatReply);
  const result = await graphAsk(fetch)({ question: 'what next?', fileUrls: ['https://example.test/f'] });

  assert.equal(result.conversationId, 'c1');
  assert.equal(result.text, 'ship it\n\nSources:\n- Standup: https://example.test/s');
  assert.equal(requests[0].url, 'https://graph.microsoft.com/beta/copilot/conversations');
  assert.equal(requests[1].url, 'https://graph.microsoft.com/beta/copilot/conversations/c1/chat');
  assert.equal(requests[1].headers.Authorization, 'Bearer token');
  assert.ok(requests[1].body.locationHint.timeZone);
  assert.deepEqual(requests[1].body.contextualResources, {
    webContext: { isWebEnabled: false },
    files: [{ uri: 'https://example.test/f' }],
  });
});

test('Graph reuses an existing conversation', async () => {
  const { fetch, requests } = fakeFetch(chatReply);
  await graphAsk(fetch)({ question: 'and then?', conversationId: 'c1' });
  assert.equal(requests.length, 1);
});

test('Graph errors carry the status and body', async () => {
  const { fetch } = fakeFetch({ status: 403, json: { error: { message: 'no license' } } });
  await assert.rejects(graphAsk(fetch)({ question: 'q' }), /403[\s\S]*no license/);
});
