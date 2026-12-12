// Graph conversations carry this prefix, so a follow-up returns to the service
// that holds its history.
export const GRAPH_PREFIX = 'graph:';

/**
 * Ask Work IQ first and Microsoft Graph when Work IQ fails.
 *
 * @param {(args, signal) => Promise<{text, conversationId?}>} workiq
 * @param {((args, signal) => Promise<{text, conversationId}>) | undefined} graph
 *   undefined when the fallback is not configured
 */
export function withFallback(workiq, graph) {
  async function askGraph(args, signal) {
    const result = await graph(args, signal);
    return { ...result, conversationId: GRAPH_PREFIX + result.conversationId };
  }

  return async function ask(args, signal) {
    const { conversationId } = args;

    if (conversationId?.startsWith(GRAPH_PREFIX)) {
      if (!graph) throw new Error('This conversation belongs to Microsoft Graph, which is not configured.');
      return askGraph({ ...args, conversationId: conversationId.slice(GRAPH_PREFIX.length) }, signal);
    }

    try {
      return await workiq(args, signal);
    } catch (error) {
      if (!graph || signal?.aborted) throw error;
      // Graph does not have this history. Answering a follow-up without it
      // would look right and be wrong.
      if (conversationId) {
        throw new Error(
          `Work IQ failed: ${error.message}\nAsk again without conversationId, with the context in the question.`,
        );
      }
      try {
        const result = await askGraph(args, signal);
        return { ...result, note: `Answered by Microsoft Graph because Work IQ failed: ${short(error.message)}` };
      } catch (graphError) {
        throw new Error(`Work IQ failed: ${error.message}\nMicrosoft Graph failed too: ${graphError.message}`);
      }
    }
  };
}

function short(message) {
  return message.length > 200 ? `${message.slice(0, 200)}…` : message;
}
