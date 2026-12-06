export interface FakeDriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  trashed: boolean;
  version: number;
  content: string;
}

export interface FakeDriveResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

export interface FakeDrive {
  state: {
    files: Map<string, FakeDriveFile>;
    nextId: number;
    tokens: Set<string>;
    user: { emailAddress: string; displayName: string };
    requests: string[];
  };
  handle(
    method: string,
    url: string,
    headers: Record<string, string>,
    body: string | undefined,
  ): FakeDriveResponse;
  content(name: string): unknown;
  folderMime: string;
}

export function createFakeDrive(options?: {
  tokens?: string[];
  user?: { emailAddress: string; displayName: string };
}): FakeDrive;
