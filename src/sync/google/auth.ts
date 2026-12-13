import type { IdentityPort, StorageArea } from '../../ports/browser';
import type { Clock } from '../../shared/env';
import { SESSION_KEYS } from '../../storage/schema';

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
/** Tokens are renewed this long before they expire. */
const EXPIRY_MARGIN_MS = 60_000;

/** The user must sign in again (silent renewal failed or access was revoked). */
export class AuthRequiredError extends Error {
  constructor(message = 'Sign in to Google again to continue syncing') {
    super(message);
    this.name = 'AuthRequiredError';
  }
}

export interface Token {
  accessToken: string;
  expiresAt: number;
}

/** Source of bearer tokens for Google APIs. */
export interface TokenSource {
  getToken(): Promise<string>;
  /** Renews the token without user interaction; AuthRequiredError when impossible. */
  renew(): Promise<string>;
}

export function buildAuthUrl(options: {
  clientId: string;
  redirectUrl: string;
  interactive: boolean;
  /** Account to renew: with several signed in, Google cannot choose one without asking. */
  account?: string | null;
}): string {
  const params = new URLSearchParams({
    client_id: options.clientId,
    redirect_uri: options.redirectUrl,
    response_type: 'token',
    scope: DRIVE_FILE_SCOPE,
    include_granted_scopes: 'true',
    prompt: options.interactive ? 'select_account' : 'none',
  });
  if (options.account) params.set('login_hint', options.account);
  return `${AUTH_ENDPOINT}?${params.toString()}`;
}

/** Extracts the token from the OAuth redirect (fragment parameters). */
export function parseRedirect(redirect: string, now: number): Token {
  const hash = redirect.includes('#') ? redirect.slice(redirect.indexOf('#') + 1) : '';
  const query = redirect.includes('?')
    ? redirect.slice(redirect.indexOf('?') + 1).split('#')[0]
    : '';
  const params = new URLSearchParams(hash || query);
  const error = params.get('error');
  if (error) throw new AuthRequiredError(`Google sign-in failed: ${error}`);
  const accessToken = params.get('access_token');
  if (!accessToken) throw new AuthRequiredError('Google sign-in returned no token');
  const expiresIn = Number(params.get('expires_in') ?? '3600');
  return { accessToken, expiresAt: now + (Number.isFinite(expiresIn) ? expiresIn : 3600) * 1000 };
}

export interface GoogleAuthDeps {
  identity: IdentityPort;
  session: StorageArea;
  clock: Clock;
  clientId: () => Promise<string | null>;
  /** E-mail of the connected account. */
  account?: () => Promise<string | null>;
}

/** OAuth implicit flow through `launchWebAuthFlow` (Chrome, Edge and Brave). */
export class GoogleAuth implements TokenSource {
  constructor(private readonly deps: GoogleAuthDeps) {}

  private async flow(interactive: boolean): Promise<string> {
    const clientId = await this.deps.clientId();
    if (!clientId) throw new AuthRequiredError('No Google OAuth client ID is configured');
    const account = interactive ? null : await this.deps.account?.();
    let redirect: string;
    try {
      redirect = await this.deps.identity.launchWebAuthFlow(
        buildAuthUrl({
          clientId,
          redirectUrl: this.deps.identity.redirectUrl,
          interactive,
          account,
        }),
        interactive,
      );
    } catch (error) {
      throw new AuthRequiredError(error instanceof Error ? error.message : String(error));
    }
    const token = parseRedirect(redirect, this.deps.clock.now());
    await this.deps.session.set({ [SESSION_KEYS.syncToken]: token });
    return token.accessToken;
  }

  /** Interactive sign-in (connect / sign in again). */
  signIn(): Promise<string> {
    return this.flow(true);
  }

  renew(): Promise<string> {
    return this.flow(false);
  }

  async getToken(): Promise<string> {
    const raw = await this.deps.session.get([SESSION_KEYS.syncToken]);
    const token = raw[SESSION_KEYS.syncToken] as Token | undefined;
    if (token && token.expiresAt - EXPIRY_MARGIN_MS > this.deps.clock.now())
      return token.accessToken;
    return this.renew();
  }

  async clear(): Promise<void> {
    await this.deps.session.set({ [SESSION_KEYS.syncToken]: null });
  }
}

/** Fixed token for loopback test endpoints (never used with Google). */
export class StaticTokenSource implements TokenSource {
  constructor(private readonly token = 'test-token') {}
  async getToken(): Promise<string> {
    return this.token;
  }
  async renew(): Promise<string> {
    return this.token;
  }
}
