import { createVerify, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  describeStatus,
  serviceAccountJwt,
  StoreApi,
  submitVersion,
  type StoreStatus,
} from '../../scripts/lib/store-api.mjs';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const account = {
  client_email: 'robot@example.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
};
const zip = new Uint8Array([1, 2, 3]);
const revision = (state: string, crxVersion: string) => ({
  state,
  distributionChannels: [{ crxVersion, deployPercentage: 100 }],
});

/** Fake store: answers each kind of request and records the order. */
function fakeStore(
  options: {
    statuses?: StoreStatus[];
    upload?: { status?: number; body: unknown };
    publish?: { status?: number; body: unknown };
    expiredTokens?: number;
  } = {},
) {
  const calls: string[] = [];
  const statuses = [...(options.statuses ?? [{}])];
  let expired = options.expiredTokens ?? 0;
  let tokens = 0;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const fetchFn = (async (input: string, init: RequestInit) => {
    if (input === 'https://oauth2.googleapis.com/token') {
      calls.push('token');
      return json({ access_token: `t${++tokens}` });
    }
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer t${tokens}`);
    const action = input.slice(input.lastIndexOf(':') + 1);
    calls.push(action);
    if (expired-- > 0) return json({ error: { message: 'expired' } }, 401);
    if (action === 'fetchStatus') {
      return json(statuses.length > 1 ? statuses.shift() : statuses[0]);
    }
    if (action === 'upload') {
      expect(input).toBe(
        'https://chromewebstore.googleapis.com/upload/v2/publishers/pub/items/item:upload',
      );
      expect(init.body).toBe(zip);
      const answer = options.upload ?? { body: { uploadState: 'SUCCEEDED', crxVersion: '1.5.1' } };
      return json(answer.body, answer.status);
    }
    const answer = options.publish ?? { body: { state: 'PENDING_REVIEW' } };
    return json(answer.body, answer.status);
  }) as unknown as typeof fetch;
  const api = new StoreApi({ account, publisherId: 'pub', itemId: 'item', fetchFn });
  return { api, calls };
}
const wait = async () => {};

describe('service account sign-in', () => {
  it('signs an assertion for the store scope', () => {
    const [header, claims, signature] = serviceAccountJwt(account, 1_000_000).split('.');
    expect(JSON.parse(Buffer.from(claims as string, 'base64url').toString())).toEqual({
      iss: 'robot@example.com',
      scope: 'https://www.googleapis.com/auth/chromewebstore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: 1000,
      exp: 4600,
    });
    const verifier = createVerify('RSA-SHA256').update(`${header}.${claims}`);
    expect(verifier.verify(publicKey, signature as string, 'base64url')).toBe(true);
  });

  it('signs in again when the token expired', async () => {
    const { api, calls } = fakeStore({ expiredTokens: 1 });
    await api.status();
    expect(calls).toEqual(['token', 'fetchStatus', 'token', 'fetchStatus']);
  });
});

describe('submission', () => {
  it('uploads and submits a new version', async () => {
    const { api, calls } = fakeStore({
      statuses: [{ publishedItemRevisionStatus: revision('PUBLISHED', '1.5.0') }],
    });
    expect(await submitVersion(api, '1.5.1', zip, { wait })).toBe(
      'Version 1.5.1 submitted (PENDING_REVIEW)',
    );
    expect(calls).toEqual(['token', 'fetchStatus', 'upload', 'publish']);
  });

  it('waits while the store processes the package', async () => {
    const { api, calls } = fakeStore({
      statuses: [
        {},
        { lastAsyncUploadState: 'IN_PROGRESS' },
        { lastAsyncUploadState: 'SUCCEEDED' },
      ],
      upload: { body: { uploadState: 'IN_PROGRESS' } },
    });
    await submitVersion(api, '1.5.1', zip, { wait });
    expect(calls.filter((c) => c === 'fetchStatus')).toHaveLength(3);
    expect(calls.at(-1)).toBe('publish');
  });

  it('gives up when processing never ends', async () => {
    const { api, calls } = fakeStore({
      statuses: [{ lastAsyncUploadState: 'IN_PROGRESS' }],
      upload: { body: { uploadState: 'IN_PROGRESS' } },
    });
    await expect(submitVersion(api, '1.5.1', zip, { wait, attempts: 3 })).rejects.toThrow(
      'did not accept the package (IN_PROGRESS)',
    );
    expect(calls).not.toContain('publish');
  });

  it("fails with the store's message when the upload is rejected", async () => {
    const { api, calls } = fakeStore({
      upload: { status: 400, body: { error: { message: 'Invalid version number' } } },
    });
    await expect(submitVersion(api, '1.5.1', zip, { wait })).rejects.toThrow(
      'Upload failed (400): Invalid version number',
    );
    expect(calls).not.toContain('publish');
  });

  it('does not submit when the store read another version', async () => {
    const { api, calls } = fakeStore({
      upload: { body: { uploadState: 'SUCCEEDED', crxVersion: '1.4.0' } },
    });
    await expect(submitVersion(api, '1.5.1', zip, { wait })).rejects.toThrow('expected 1.5.1');
    expect(calls).not.toContain('publish');
  });

  it('fails when the submission is refused', async () => {
    const { api } = fakeStore({ publish: { body: { state: 'REJECTED' } } });
    await expect(submitVersion(api, '1.5.1', zip, { wait })).rejects.toThrow('REJECTED');
  });

  it.each([
    ['published', { publishedItemRevisionStatus: revision('PUBLISHED', '1.5.1') }],
    ['in review', { submittedItemRevisionStatus: revision('PENDING_REVIEW', '1.5.1') }],
  ])('leaves a version that is already %s alone', async (text, status) => {
    const { api, calls } = fakeStore({ statuses: [status] });
    expect(await submitVersion(api, '1.5.1', zip, { wait })).toContain(`already ${text}`);
    expect(calls).toEqual(['token', 'fetchStatus']);
  });

  it('reports that another version is still in review', async () => {
    const { api, calls } = fakeStore({
      statuses: [{ submittedItemRevisionStatus: revision('PENDING_REVIEW', '1.5.0') }],
    });
    await expect(submitVersion(api, '1.5.1', zip, { wait })).rejects.toThrow(
      '1.5.0 is still in review',
    );
    expect(calls).not.toContain('upload');
  });

  it('stops when the item was taken down', async () => {
    const { api } = fakeStore({ statuses: [{ takenDown: true }] });
    await expect(submitVersion(api, '1.5.1', zip, { wait })).rejects.toThrow('took this item down');
  });

  it('describes what the store has', () => {
    expect(describeStatus({ publishedItemRevisionStatus: revision('PUBLISHED', '1.5.0') })).toBe(
      'published: 1.5.0 (PUBLISHED), submitted: none',
    );
  });
});
