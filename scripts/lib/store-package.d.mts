export function listFiles(dir: string): string[];
export function packageProblems(dir: string, expectedVersion: string): string[];
export function prepareStorePackage(
  buildDir: string,
  outDir: string,
  expectedVersion: string,
): void;
export function addFirstUploadKey(
  packageDir: string,
  privateKeyPem: string,
  expectedPublicKey: string,
): void;
