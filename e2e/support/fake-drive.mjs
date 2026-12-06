// In-memory imitation of the few Google Drive v3 endpoints OpenWorkspaces uses.
// Shared by unit/integration tests (through a fetch adapter) and the E2E web server.

const FOLDER_MIME = 'application/vnd.google-apps.folder';

/** Parses the small subset of Drive query syntax the client sends. */
function matches(file, q) {
  if (!q) return true;
  return q.split(/\s+and\s+/).every((clause) => {
    let m = clause.match(/^name\s*=\s*'([^']*)'$/);
    if (m) return file.name === m[1];
    m = clause.match(/^mimeType\s*=\s*'([^']*)'$/);
    if (m) return file.mimeType === m[1];
    m = clause.match(/^'([^']*)'\s+in\s+parents$/);
    if (m) return file.parents.includes(m[1]);
    m = clause.match(/^trashed\s*=\s*(true|false)$/);
    if (m) return file.trashed === (m[1] === 'true');
    throw new Error(`Unsupported query clause: ${clause}`);
  });
}

function pick(file, fields) {
  const meta = {
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    version: String(file.version),
    parents: file.parents,
    trashed: file.trashed,
  };
  if (!fields) return { id: meta.id, name: meta.name, mimeType: meta.mimeType };
  const names = fields
    .replace(/^files\((.*)\)$/, '$1')
    .split(',')
    .map((f) => f.trim());
  return Object.fromEntries(names.filter((n) => n in meta).map((n) => [n, meta[n]]));
}

export function createFakeDrive(options = {}) {
  const state = {
    files: new Map(),
    nextId: 1,
    tokens: new Set(options.tokens ?? ['test-token']),
    user: options.user ?? { emailAddress: 'tester@example.com', displayName: 'Tester' },
    requests: [],
  };
  const json = (status, body) => ({
    status,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const error = (status, message) => json(status, { error: { code: status, message } });

  /** Handles one request: (method, url as path+query, headers, body string) -> response. */
  function handle(method, rawUrl, headers, body) {
    const url = new URL(rawUrl, 'http://drive.local');
    let path = url.pathname.replace(/^\/drive-api/, '');
    state.requests.push(`${method} ${path}${url.search}`);
    const auth = headers.authorization ?? headers.Authorization ?? '';
    if (!state.tokens.has(auth.replace(/^Bearer /, ''))) return error(401, 'Invalid Credentials');
    const fields = url.searchParams.get('fields');

    if (method === 'GET' && path === '/drive/v3/about') return json(200, { user: state.user });

    if (method === 'GET' && path === '/drive/v3/files') {
      const files = [...state.files.values()].filter((f) => matches(f, url.searchParams.get('q')));
      return json(200, { files: files.map((f) => pick(f, fields)) });
    }

    if (method === 'POST' && path === '/drive/v3/files') {
      const meta = JSON.parse(body || '{}');
      const file = {
        id: `f${state.nextId++}`,
        name: meta.name ?? 'Untitled',
        mimeType: meta.mimeType ?? 'application/octet-stream',
        parents: meta.parents ?? ['root'],
        trashed: false,
        version: 1,
        content: '',
      };
      state.files.set(file.id, file);
      return json(200, pick(file, fields));
    }

    let m = path.match(/^\/drive\/v3\/files\/([^/]+)$/);
    if (m && method === 'GET') {
      const file = state.files.get(m[1]);
      if (!file) return error(404, 'File not found');
      if (url.searchParams.get('alt') === 'media') {
        return { status: 200, headers: { 'content-type': 'application/json' }, body: file.content };
      }
      return json(200, pick(file, fields));
    }

    m = path.match(/^\/upload\/drive\/v3\/files\/([^/]+)$/);
    if (m && method === 'PATCH') {
      const file = state.files.get(m[1]);
      if (!file) return error(404, 'File not found');
      file.content = body ?? '';
      file.version++;
      return json(200, pick(file, fields));
    }

    return error(404, `Not found: ${method} ${path}`);
  }

  return {
    state,
    handle,
    /** The JSON content of the first non-trashed file with this name, or null. */
    content(name) {
      const file = [...state.files.values()].find((f) => f.name === name && !f.trashed);
      return file && file.content ? JSON.parse(file.content) : null;
    },
    folderMime: FOLDER_MIME,
  };
}
