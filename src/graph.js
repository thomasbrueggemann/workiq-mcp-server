// Microsoft 365 Copilot Chat API. It is a Graph beta API and can change.
// https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/api/ai-services/chat/overview
const BASE_URL = 'https://graph.microsoft.com/beta/copilot/conversations';

/**
 * @param {object} options
 * @param {() => Promise<string>} options.getToken delegated Graph access token
 * @param {number} options.timeoutMs
 * @param {typeof fetch} [options.fetch]
 */
export function createGraphAsk({ getToken, timeoutMs, fetch = globalThis.fetch }) {
  return async function ask({ question, conversationId, fileUrls }, signal) {
    const token = await getToken();
    const timeout = AbortSignal.timeout(timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

    async function post(url, body) {
      const response = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: combined,
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Graph returned ${response.status}: ${detail.slice(0, 500)}`);
      }
      return response.json();
    }

    const id = conversationId ?? (await post(BASE_URL, {})).id;
    const conversation = await post(`${BASE_URL}/${encodeURIComponent(id)}/chat`, {
      message: { text: question },
      locationHint: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      // Web search is on by default. Questions about work data stay inside
      // Microsoft 365. The API wants this repeated on every message.
      contextualResources: {
        webContext: { isWebEnabled: false },
        ...(fileUrls?.length && { files: fileUrls.map((uri) => ({ uri })) }),
      },
    });

    // The first message echoes the question; the reply is the last one.
    const messages = conversation.messages ?? [];
    if (messages.length < 2) throw new Error('Graph returned no answer.');
    return { text: withSources(messages.at(-1)), conversationId: id };
  };
}

function withSources({ text, attributions = [] }) {
  const sources = new Map();
  for (const { attributionType, providerDisplayName, seeMoreWebUrl } of attributions) {
    if (attributionType === 'citation' && seeMoreWebUrl) {
      sources.set(seeMoreWebUrl, `- ${providerDisplayName || 'Source'}: ${seeMoreWebUrl}`);
    }
  }
  return sources.size ? `${text}\n\nSources:\n${[...sources.values()].join('\n')}` : text;
}
