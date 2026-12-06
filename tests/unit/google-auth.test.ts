import { describe, expect, it } from 'vitest';
import {
  AuthRequiredError,
  DRIVE_FILE_SCOPE,
  GoogleAuth,
  StaticTokenSource,
  buildAuthUrl,
  parseRedirect,
} from '../../src/sync/google/auth';
import { FakeBrowser } from '../support/fake-browser';
import { manualClock } from '../support/harness';

describe('OAuth helpers', () => {
  it('builds interactive and silent authorization URLs', () => {
    const url = new URL(
      buildAuthUrl({
        clientId: 'cid',
        redirectUrl: 'https://x.chromiumapp.org/',
        interactive: true,
      }),
    );
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: 'cid',
      redirect_uri: 'https://x.chromiumapp.org/',
      response_type: 'token',
      scope: DRIVE_FILE_SCOPE,
      prompt: 'select_account',
    });
    expect(
      new URL(
        buildAuthUrl({ clientId: 'c', redirectUrl: 'r', interactive: false }),
      ).searchParams.get('prompt'),
    ).toBe('none');
  });

  it('parses tokens and errors from the redirect', () => {
    expect(
      parseRedirect('https://x/#access_token=abc&expires_in=100&token_type=Bearer', 1000),
    ).toEqual({
      accessToken: 'abc',
      expiresAt: 101_000,
    });
    expect(parseRedirect('https://x/#access_token=abc', 0).expiresAt).toBe(3_600_000);
    expect(parseRedirect('https://x/#access_token=abc&expires_in=oops', 0).expiresAt).toBe(
      3_600_000,
    );
    expect(() => parseRedirect('https://x/?error=access_denied', 0)).toThrow(/access_denied/);
    expect(() => parseRedirect('https://x/#state=1', 0)).toThrow(AuthRequiredError);
  });
});

describe('GoogleAuth', () => {
  function setup(clientId: string | null = 'cid') {
    const browser = new FakeBrowser();
    const clock = manualClock(0);
    let issued = 0;
    browser.authHandler = (_url, interactive) =>
      `https://r/#access_token=t${++issued}${interactive ? 'i' : 's'}&expires_in=3600`;
    const auth = new GoogleAuth({
      identity: browser.identity,
      session: browser.session,
      clock,
      clientId: async () => clientId,
    });
    return { browser, clock, auth };
  }

  it('signs in interactively, caches the token and renews it silently near expiry', async () => {
    const { browser, clock, auth } = setup();
    expect(await auth.signIn()).toBe('t1i');
    expect(await auth.getToken()).toBe('t1i');
    clock.advance(3600_000 - 30_000);
    expect(await auth.getToken()).toBe('t2s');
    expect(browser.authRequests.map((r) => r.interactive)).toEqual([true, false]);
    await auth.clear();
    expect(await auth.getToken()).toBe('t3s');
  });

  it('requires sign-in when silent renewal fails or no client id is configured', async () => {
    const { browser, auth } = setup();
    browser.authHandler = () => {
      throw new Error('User interaction required.');
    };
    await expect(auth.getToken()).rejects.toThrow(AuthRequiredError);
    await expect(setup(null).auth.signIn()).rejects.toThrow(/client ID/);
  });

  it('static tokens for test endpoints', async () => {
    const source = new StaticTokenSource();
    expect(await source.getToken()).toBe('test-token');
    expect(await source.renew()).toBe('test-token');
  });
});
