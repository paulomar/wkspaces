// Minimal Chrome Web Store API v2 client (https://developer.chrome.com/docs/webstore/using-api).
import { createSign } from 'node:crypto';

const API = 'https://chromewebstore.googleapis.com';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/chromewebstore';

const base64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Signed assertion that Google exchanges for an access token (service account flow). */
export function serviceAccountJwt(account, nowMs) {
  const iat = Math.floor(nowMs / 1000);
  const claims = { iss: account.client_email, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 3600 };
  const body = `${base64url({ alg: 'RS256', typ: 'JWT' })}.${base64url(claims)}`;
  return `${body}.${createSign('RSA-SHA256').update(body).sign(account.private_key, 'base64url')}`;
}

async function readJson(res, what) {
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    // Not JSON: reported below through the status.
  }
  if (!res.ok) {
    const detail = data.error?.message ?? data.error_description ?? data.error ?? '';
    throw new Error(`${what} failed (${res.status})${detail ? `: ${detail}` : ''}`);
  }
  return data;
}

export class StoreApi {
  constructor({ account, publisherId, itemId, fetchFn = fetch, now = Date.now }) {
    this.account = account;
    this.item = `publishers/${publisherId}/items/${itemId}`;
    this.fetchFn = fetchFn;
    this.now = now;
    this.token = undefined;
  }

  async signIn() {
    const res = await this.fetchFn(TOKEN_URL, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: serviceAccountJwt(this.account, this.now()),
      }),
    });
    this.token = (await readJson(res, 'Sign-in of the service account')).access_token;
  }

  async request(what, method, url, body) {
    const send = () =>
      this.fetchFn(`${API}${url}`, {
        method,
        headers: { authorization: `Bearer ${this.token}` },
        ...(body === undefined ? {} : { body }),
      });
    if (!this.token) await this.signIn();
    let res = await send();
    if (res.status === 401) {
      await this.signIn();
      res = await send();
    }
    return readJson(res, what);
  }

  status() {
    return this.request('Reading the store status', 'GET', `/v2/${this.item}:fetchStatus`);
  }
  upload(zip) {
    return this.request('Upload', 'POST', `/upload/v2/${this.item}:upload`, zip);
  }
  publish() {
    return this.request('Submission', 'POST', `/v2/${this.item}:publish`);
  }
}

const versionOf = (revision) => revision?.distributionChannels?.[0]?.crxVersion;

/** One line about what the store has now. */
export function describeStatus(status) {
  const part = (label, revision) =>
    revision ? `${label} ${versionOf(revision) ?? '?'} (${revision.state})` : `${label} none`;
  return [
    part('published:', status.publishedItemRevisionStatus),
    part('submitted:', status.submittedItemRevisionStatus),
  ].join(', ');
}

/**
 * Uploads a version and submits it for review. Safe to repeat: a version that is already published or
 * waiting for review is left alone.
 */
export async function submitVersion(
  api,
  version,
  zip,
  { wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), attempts = 30 } = {},
) {
  const status = await api.status();
  if (status.takenDown) throw new Error('The store took this item down: check the dashboard');
  if (versionOf(status.publishedItemRevisionStatus) === version) {
    return `Version ${version} is already published`;
  }
  const submitted = status.submittedItemRevisionStatus;
  if (submitted?.state === 'PENDING_REVIEW') {
    if (versionOf(submitted) === version) return `Version ${version} is already in review`;
    throw new Error(
      `Version ${versionOf(submitted)} is still in review: start this job again when it is done`,
    );
  }

  const uploaded = await api.upload(zip);
  let state = uploaded.uploadState;
  for (let i = 0; state === 'IN_PROGRESS' && i < attempts; i++) {
    await wait(5000);
    state = (await api.status()).lastAsyncUploadState;
  }
  if (state !== 'SUCCEEDED') throw new Error(`The store did not accept the package (${state})`);
  if (uploaded.crxVersion && uploaded.crxVersion !== version) {
    throw new Error(`The store read version ${uploaded.crxVersion}, expected ${version}`);
  }

  const result = await api.publish();
  if (!['PENDING_REVIEW', 'PUBLISHED', 'STAGED'].includes(result.state)) {
    throw new Error(`The store did not accept the submission (${result.state})`);
  }
  return `Version ${version} submitted (${result.state})`;
}
