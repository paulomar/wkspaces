export interface ServiceAccount {
  client_email: string;
  private_key: string;
}
export interface StoreStatus {
  publishedItemRevisionStatus?: RevisionStatus;
  submittedItemRevisionStatus?: RevisionStatus;
  lastAsyncUploadState?: string;
  takenDown?: boolean;
}
export interface RevisionStatus {
  state: string;
  distributionChannels?: { crxVersion?: string; deployPercentage?: number }[];
}
export function serviceAccountJwt(account: ServiceAccount, nowMs: number): string;
export class StoreApi {
  constructor(options: {
    account: ServiceAccount;
    publisherId: string;
    itemId: string;
    fetchFn?: typeof fetch;
    now?: () => number;
  });
  status(): Promise<StoreStatus>;
  upload(zip: Uint8Array): Promise<{ uploadState?: string; crxVersion?: string }>;
  publish(): Promise<{ state?: string }>;
}
export function describeStatus(status: StoreStatus): string;
export function submitVersion(
  api: Pick<StoreApi, 'status' | 'upload' | 'publish'>,
  version: string,
  zip: Uint8Array,
  options?: { wait?: (ms: number) => Promise<void>; attempts?: number },
): Promise<string>;
