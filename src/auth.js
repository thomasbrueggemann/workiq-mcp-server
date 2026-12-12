import { spawn } from 'node:child_process';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { PublicClientApplication } from '@azure/msal-node';

// All of these are required by the Copilot Chat API.
const SCOPES = [
  'Sites.Read.All',
  'Mail.Read',
  'People.Read.All',
  'OnlineMeetingTranscript.Read.All',
  'Chat.Read',
  'ChannelMessage.Read.All',
  'ExternalItem.Read.All',
];

const CACHE_FILE = join(homedir(), '.workiq-mcp-server', 'token-cache.json');

// Holds a refresh token, so only the current user may read it.
const cachePlugin = {
  async beforeCacheAccess(context) {
    try {
      context.tokenCache.deserialize(await readFile(CACHE_FILE, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  },
  async afterCacheAccess(context) {
    if (!context.cacheHasChanged) return;
    await mkdir(dirname(CACHE_FILE), { recursive: true, mode: 0o700 });
    await writeFile(CACHE_FILE, context.tokenCache.serialize(), { mode: 0o600 });
    await chmod(CACHE_FILE, 0o600);
  },
};

/** Returns undefined unless both Graph variables are set. */
export function createGraphAuth(env = process.env) {
  const { WORKIQ_GRAPH_CLIENT_ID: clientId, WORKIQ_GRAPH_TENANT_ID: tenantId, WORKIQ_ACCOUNT } = env;
  if (!clientId && !tenantId) return undefined;
  if (!clientId || !tenantId) {
    throw new Error('Set both WORKIQ_GRAPH_CLIENT_ID and WORKIQ_GRAPH_TENANT_ID, or neither.');
  }

  const app = new PublicClientApplication({
    auth: { clientId, authority: `https://login.microsoftonline.com/${tenantId}` },
    cache: { cachePlugin },
  });

  return {
    /** Never opens a browser: the MCP server has nobody to show it to. */
    async getToken() {
      const accounts = await app.getTokenCache().getAllAccounts();
      const account = WORKIQ_ACCOUNT
        ? accounts.find((a) => a.username.toLowerCase() === WORKIQ_ACCOUNT.toLowerCase())
        : accounts[0];
      if (!account) throw new Error('Not signed in to Microsoft Graph. Run the login command (see README).');
      return (await app.acquireTokenSilent({ account, scopes: SCOPES })).accessToken;
    },

    async login() {
      const result = await app.acquireTokenInteractive({
        scopes: SCOPES,
        loginHint: WORKIQ_ACCOUNT,
        openBrowser,
        successTemplate: 'Signed in. You can close this tab.',
      });
      return result.account.username;
    },
  };
}

async function openBrowser(url) {
  console.error(`Sign in in your browser. If it does not open, visit:\n${url}`);
  const [command, ...args] = {
    darwin: ['open'],
    win32: ['rundll32', 'url.dll,FileProtocolHandler'],
  }[process.platform] ?? ['xdg-open'];
  // A missing opener is fine: the URL is printed above.
  spawn(command, [...args, url], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}
