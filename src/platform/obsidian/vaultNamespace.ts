/** Hashes the vault path so multiple vaults do not share one IndexedDB database. */
export function createVaultDatabaseName(vaultPath: string): string {
  let hash = 2166136261;
  for (let index = 0; index < vaultPath.length; index += 1) {
    hash ^= vaultPath.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `task-workspace-${(hash >>> 0).toString(16)}`;
}
