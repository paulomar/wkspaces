import { SyncConflictError, type SyncProvider } from '../../background/sync-engine';
import type { SyncDoc } from '../../domain/sync/document';
import { AuthRequiredError, type TokenSource } from './auth';

export const DRIVE_API = 'https://www.googleapis.com';
export const FOLDER_NAME = 'OpenWorkspaces';
export const FILE_NAME = 'openworkspaces-sync.json';
/** Copy of the workspace icons. Versions before icons rewrite the sync file, but not this one. */
export const ICONS_FILE_NAME = 'openworkspaces-icons.json';
const FOLDER_MIME = 'application/vnd.google-apps.folder';

export class DriveError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'DriveError';
  }
}

export interface DriveFile {
  id: string;
  version: string;
}

/** Minimal Google Drive v3 REST client. */
export class DriveClient {
  constructor(
    private readonly fetchFn: typeof fetch,
    private readonly tokens: TokenSource,
    private readonly baseUrl = DRIVE_API,
  ) {}

  private async request(
    method: string,
    path: string,
    body?: string,
    contentType?: string,
  ): Promise<Response> {
    const send = async (token: string) =>
      this.fetchFn(`${this.baseUrl}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(contentType ? { 'content-type': contentType } : {}),
        },
        body,
      });
    let res = await send(await this.tokens.getToken());
    if (res.status === 401) res = await send(await this.tokens.renew());
    if (res.status === 401) throw new AuthRequiredError();
    if (!res.ok) {
      let message = `Google Drive request failed (${res.status})`;
      try {
        const data = (await res.json()) as { error?: { message?: string } };
        if (data.error?.message) message = `${message}: ${data.error.message}`;
      } catch {
        // keep the generic message
      }
      throw new DriveError(res.status, message);
    }
    return res;
  }

  private async json<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await this.request(
      method,
      path,
      body === undefined ? undefined : JSON.stringify(body),
      body === undefined ? undefined : 'application/json',
    );
    return (await res.json()) as T;
  }

  async account(): Promise<{ email: string; name: string }> {
    const data = await this.json<{ user: { emailAddress: string; displayName: string } }>(
      'GET',
      '/drive/v3/about?fields=user(emailAddress,displayName)',
    );
    return { email: data.user.emailAddress, name: data.user.displayName };
  }

  async find(query: string): Promise<DriveFile | null> {
    const q = encodeURIComponent(query);
    const data = await this.json<{ files: DriveFile[] }>(
      'GET',
      `/drive/v3/files?q=${q}&spaces=drive&fields=files(id,version)`,
    );
    return data.files[0] ?? null;
  }

  create(meta: { name: string; mimeType: string; parents?: string[] }): Promise<DriveFile> {
    return this.json<DriveFile>('POST', '/drive/v3/files?fields=id,version', meta);
  }

  /** Metadata of a file, or null when it no longer exists (deleted or trashed). */
  async metadata(id: string): Promise<DriveFile | null> {
    try {
      const file = await this.json<DriveFile & { trashed: boolean }>(
        'GET',
        `/drive/v3/files/${id}?fields=id,version,trashed`,
      );
      return file.trashed ? null : { id: file.id, version: file.version };
    } catch (error) {
      if (error instanceof DriveError && error.status === 404) return null;
      throw error;
    }
  }

  async download(id: string): Promise<string> {
    return (await this.request('GET', `/drive/v3/files/${id}?alt=media`)).text();
  }

  upload(id: string, content: string): Promise<DriveFile> {
    return this.request(
      'PATCH',
      `/upload/drive/v3/files/${id}?uploadType=media&fields=id,version`,
      content,
      'application/json',
    ).then((res) => res.json() as Promise<DriveFile>);
  }
}

export interface DriveLocation {
  folderId?: string | undefined;
  fileId?: string | undefined;
  iconsFileId?: string | undefined;
}

type FileKey = 'fileId' | 'iconsFileId';
const NAMES: Record<FileKey, string> = { fileId: FILE_NAME, iconsFileId: ICONS_FILE_NAME };

/** SyncProvider storing the shared document as one JSON file in a visible Drive folder. */
export class GoogleDriveProvider implements SyncProvider {
  readonly id = 'google-drive';

  constructor(
    readonly client: DriveClient,
    private location: DriveLocation = {},
    /** Persists folder/file ids so later runs skip the lookups. */
    private readonly remember: (location: DriveLocation) => Promise<void> = async () => {},
  ) {}

  private async folder(): Promise<string> {
    if (this.location.folderId && (await this.client.metadata(this.location.folderId))) {
      return this.location.folderId;
    }
    const found =
      (await this.client.find(
        `name = '${FOLDER_NAME}' and mimeType = '${FOLDER_MIME}' and trashed = false`,
      )) ?? (await this.client.create({ name: FOLDER_NAME, mimeType: FOLDER_MIME }));
    this.location = { folderId: found.id };
    await this.remember(this.location);
    return found.id;
  }

  /** One of the two files, or null when it does not exist yet. */
  private async file(key: FileKey = 'fileId'): Promise<DriveFile | null> {
    const known = this.location[key];
    if (known) {
      const meta = await this.client.metadata(known);
      if (meta) return meta;
    }
    const folderId = await this.folder();
    const found = await this.client.find(
      `name = '${NAMES[key]}' and '${folderId}' in parents and trashed = false`,
    );
    if (found) await this.locate(key, found.id);
    return found;
  }

  private async create(key: FileKey): Promise<DriveFile> {
    const folderId = await this.folder();
    const file = await this.client.create({
      name: NAMES[key],
      mimeType: 'application/json',
      parents: [folderId],
    });
    await this.locate(key, file.id);
    return file;
  }

  private async locate(key: FileKey, id: string): Promise<void> {
    this.location = { ...this.location, [key]: id };
    await this.remember(this.location);
  }

  async readIcons(): Promise<Record<string, string>> {
    const file = await this.file('iconsFileId');
    const text = file ? await this.client.download(file.id) : '';
    if (!text.trim()) return {};
    const { icons } = JSON.parse(text) as { icons?: Record<string, unknown> };
    return Object.fromEntries(
      Object.entries(icons ?? {}).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string',
      ),
    );
  }

  async writeIcons(icons: Record<string, string>): Promise<void> {
    const file = (await this.file('iconsFileId')) ?? (await this.create('iconsFileId'));
    await this.client.upload(file.id, JSON.stringify({ format: 1, icons }));
  }

  /** Current remote revision (one metadata request when the file id is known). */
  async revision(): Promise<string | null> {
    return (await this.file())?.version ?? null;
  }

  async read(): Promise<{ doc: SyncDoc | null; revision: string | null }> {
    const file = await this.file();
    if (!file) return { doc: null, revision: null };
    const text = await this.client.download(file.id);
    if (!text.trim()) return { doc: null, revision: file.version };
    return { doc: JSON.parse(text) as SyncDoc, revision: file.version };
  }

  async write(doc: SyncDoc, expectedRevision: string | null): Promise<{ revision: string }> {
    let file = await this.file();
    if ((file?.version ?? null) !== expectedRevision) throw new SyncConflictError();
    file ??= await this.create('fileId');
    const written = await this.client.upload(file.id, JSON.stringify(doc));
    return { revision: written.version };
  }
}
