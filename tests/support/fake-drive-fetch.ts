import type { FakeDrive } from '../../e2e/support/fake-drive.mjs';

/** A fetch implementation answering from the fake Drive (any origin). */
export function fakeDriveFetch(drive: FakeDrive): typeof fetch {
  return async (input, init = {}) => {
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    );
    const headers: Record<string, string> = {};
    new Headers(init.headers).forEach((value, key) => (headers[key] = value));
    const body = typeof init.body === 'string' ? init.body : undefined;
    const res = drive.handle(init.method ?? 'GET', url.pathname + url.search, headers, body);
    return new Response(res.body, { status: res.status, headers: res.headers });
  };
}
