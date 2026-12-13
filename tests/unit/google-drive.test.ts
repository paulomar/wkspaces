import { describe, expect, it } from 'vitest';
import { createFakeDrive } from '../../e2e/support/fake-drive.mjs';
import { SyncConflictError } from '../../src/background/sync-engine';
import { emptyDoc } from '../../src/domain/sync/document';
import { AuthRequiredError, StaticTokenSource, type TokenSource } from '../../src/sync/google/auth';
import {
  DriveClient,
  DriveError,
  FILE_NAME,
  FOLDER_NAME,
  ICONS_FILE_NAME,
  GoogleDriveProvider,
  type DriveLocation,
} from '../../src/sync/google/drive';
import { fakeDriveFetch } from '../support/fake-drive-fetch';

function setup(tokens: TokenSource = new StaticTokenSource()) {
  const drive = createFakeDrive();
  const client = new DriveClient(fakeDriveFetch(drive), tokens, 'https://drive.test');
  const saved: DriveLocation[] = [];
  const provider = new GoogleDriveProvider(client, {}, async (l) => {
    saved.push(l);
  });
  return { drive, client, provider, saved };
}

const docWith = (name: string) => ({
  ...emptyDoc(),
  workspaces: {
    w1: {
      id: 'w1',
      name,
      color: '#000000',
      order: 0,
      createdAt: 1,
      updatedAt: 1,
      tabs: [],
      groups: [],
      removedTabs: {},
    },
  },
});

describe('GoogleDriveProvider', () => {
  it('keeps the icons in a second file of the same folder', async () => {
    const { drive, client, provider, saved } = setup();
    expect(await provider.readIcons()).toEqual({});
    await provider.write(docWith('Alpha') as never, null);
    await provider.writeIcons({ w1: 'badge:B' });
    await provider.writeIcons({ w1: 'badge:C' });
    expect(drive.content(ICONS_FILE_NAME)).toEqual({ format: 1, icons: { w1: 'badge:C' } });
    expect([...drive.state.files.values()].map((f) => f.name)).toEqual([
      FOLDER_NAME,
      FILE_NAME,
      ICONS_FILE_NAME,
    ]);
    expect(Object.keys(saved.at(-1)!).sort()).toEqual(['fileId', 'folderId', 'iconsFileId']);

    // Another device finds the file by its name and ignores values it cannot use.
    const file = [...drive.state.files.values()].find((f) => f.name === ICONS_FILE_NAME)!;
    file.content = JSON.stringify({ icons: { w1: 'badge:C', w2: 7 } });
    expect(await new GoogleDriveProvider(client).readIcons()).toEqual({ w1: 'badge:C' });
    file.content = '{}';
    expect(await provider.readIcons()).toEqual({});
  });

  it('reads nothing from an empty Drive, then creates the folder and file on first write', async () => {
    const { drive, provider, saved } = setup();
    expect(await provider.read()).toEqual({ doc: null, revision: null });
    const doc = docWith('Alpha');
    const { revision } = await provider.write(doc as never, null);
    const files = [...drive.state.files.values()];
    expect(files.map((f) => [f.name, f.mimeType])).toEqual([
      [FOLDER_NAME, 'application/vnd.google-apps.folder'],
      [FILE_NAME, 'application/json'],
    ]);
    expect(files[1]!.parents).toEqual([files[0]!.id]);
    expect(drive.content(FILE_NAME)).toEqual(doc);
    expect(await provider.read()).toEqual({ doc, revision });
    expect(await provider.revision()).toBe(revision);
    expect(saved.at(-1)).toEqual({ folderId: files[0]!.id, fileId: files[1]!.id });
  });

  it('detects concurrent writes through the file version', async () => {
    const { drive, client, provider } = setup();
    await provider.write(docWith('A') as never, null);
    const { revision } = await provider.read();
    const other = new GoogleDriveProvider(client);
    await other.write(docWith('B') as never, revision);
    await expect(provider.write(docWith('C') as never, revision)).rejects.toBeInstanceOf(
      SyncConflictError,
    );
    await expect(provider.write(docWith('C') as never, null)).rejects.toBeInstanceOf(
      SyncConflictError,
    );
    expect(
      (drive.content(FILE_NAME) as { workspaces: { w1: { name: string } } }).workspaces.w1.name,
    ).toBe('B');
  });

  it('finds existing files from another device and recovers when cached ids are gone', async () => {
    const { drive, client, provider } = setup();
    await provider.write(docWith('A') as never, null);
    const second = new GoogleDriveProvider(client, { folderId: 'missing', fileId: 'missing' });
    expect((await second.read()).doc).toEqual(docWith('A'));
    const file = [...drive.state.files.values()].find((f) => f.name === FILE_NAME)!;
    file.trashed = true;
    expect(await provider.read()).toEqual({ doc: null, revision: null });
    const cached = drive.state.requests.length;
    await provider.revision();
    expect(drive.state.requests.length - cached).toBeGreaterThan(0);
  });

  it('treats an empty file as no document', async () => {
    const { drive, client, provider } = setup();
    const folder = await client.create({ name: FOLDER_NAME, mimeType: drive.folderMime });
    const file = await client.create({
      name: FILE_NAME,
      mimeType: 'application/json',
      parents: [folder.id],
    });
    expect(await provider.read()).toEqual({ doc: null, revision: file.version });
    await provider.write(docWith('A') as never, file.version);
    expect(drive.content(FILE_NAME)).toEqual(docWith('A'));
  });
});

describe('DriveClient', () => {
  it('reads the account', async () => {
    const { client } = setup();
    expect(await client.account()).toEqual({ email: 'tester@example.com', name: 'Tester' });
  });

  it('renews the token once on 401 and asks for sign-in when that fails', async () => {
    let renewed = 0;
    const tokens: TokenSource = {
      getToken: async () => 'expired',
      renew: async () => (++renewed === 1 ? 'test-token' : 'still-bad'),
    };
    const { client } = setup(tokens);
    expect((await client.account()).email).toBe('tester@example.com');
    await expect(client.account()).rejects.toBeInstanceOf(AuthRequiredError);
  });

  it('reports Drive errors with their message', async () => {
    const { client } = setup();
    await expect(client.download('nope')).rejects.toMatchObject({
      status: 404,
      message: /File not found/,
    });
    const broken = new DriveClient(
      async () => new Response('oops', { status: 500 }),
      new StaticTokenSource(),
    );
    await expect(broken.account()).rejects.toBeInstanceOf(DriveError);
    await expect(broken.account()).rejects.toThrow('Google Drive request failed (500)');
  });
});
