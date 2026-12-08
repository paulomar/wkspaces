<script lang="ts">
  import { onMount } from 'svelte';
  import { formatBytes, t, type MessageKey } from '../shared/i18n';
  import {
    MAX_AUTO_SNAPSHOTS,
    MAX_MANUAL_SNAPSHOTS,
    type SnapshotInfo,
    type SnapshotReason,
  } from '../shared/messages';
  import type { UiApi } from './api';

  let { api }: { api: UiApi } = $props();

  let backups = $state<SnapshotInfo[]>([]);
  let bytesInUse = $state(0);
  let confirming = $state<string | null>(null);
  let status = $state('');
  let error = $state('');

  const REASONS: Record<SnapshotReason, MessageKey> = {
    manual: 'backupReasonManual',
    sync: 'backupReasonSync',
    import: 'backupReasonImport',
    restore: 'backupReasonRestore',
    replace: 'backupReasonReplace',
    delete: 'backupReasonDelete',
  };

  async function run(task: () => Promise<void>): Promise<void> {
    try {
      await task();
      error = '';
    } catch (e) {
      status = '';
      error = t('errorGeneric', e instanceof Error ? e.message : String(e));
    }
  }

  const refresh = () =>
    run(async () => {
      const result = await api.call('snapshot.list', {});
      backups = result.snapshots;
      bytesInUse = result.bytesInUse;
    });

  onMount(() => {
    const unsubscribe = api.subscribe(() => void refresh());
    void refresh();
    return unsubscribe;
  });

  const create = () =>
    run(async () => {
      await api.call('snapshot.create', {});
      status = '';
      await refresh();
    });

  const restore = (id: string) =>
    run(async () => {
      confirming = null;
      await api.call('snapshot.restore', { id });
      status = t('backupRestored');
      await refresh();
    });
</script>

<section class="card" data-testid="backups">
  <header>
    <span>
      <strong>{t('backupsTitle')}</strong>
      <small>{t('backupsHelp')}</small>
    </span>
    <button type="button" onclick={create} data-testid="create-backup">{t('createBackup')}</button>
  </header>
  <p class="note" data-testid="backup-location">{t('backupLocation')}</p>
  <small class="muted" data-testid="backup-usage">
    {t(
      'backupUsage',
      formatBytes(bytesInUse),
      String(MAX_AUTO_SNAPSHOTS),
      String(MAX_MANUAL_SNAPSHOTS),
    )}
  </small>
  {#if backups.length === 0}
    <p class="muted" data-testid="no-backups">{t('noBackups')}</p>
  {:else}
    <ul>
      {#each backups as backup (backup.id)}
        <li data-testid="backup">
          <span class="info">
            <span>{new Date(backup.createdAt).toLocaleString()}</span>
            <small>
              {t(REASONS[backup.reason])} · {t('backupWorkspaces', String(backup.workspaceCount))}
            </small>
          </span>
          {#if confirming === backup.id}
            <span class="confirm">
              <small>{t('restoreConfirm')}</small>
              <button
                type="button"
                class="danger"
                onclick={() => restore(backup.id)}
                data-testid="confirm-restore"
              >
                {t('confirm')}
              </button>
              <button
                type="button"
                onclick={() => (confirming = null)}
                data-testid="cancel-restore"
              >
                {t('cancel')}
              </button>
            </span>
          {:else}
            <button
              type="button"
              onclick={() => (confirming = backup.id)}
              data-testid="restore-backup"
            >
              {t('restore')}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if status}<p class="ok" data-testid="backup-status">{status}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-top: 1px solid var(--border);
    padding-top: 12px;
  }
  header,
  li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }
  header span,
  .info {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  ul {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-height: 260px;
    overflow-y: auto;
  }
  .note {
    margin: 0;
    padding: 8px 10px;
    border-left: 3px solid var(--accent);
    background: var(--surface-hover);
    border-radius: 4px;
  }
  .confirm {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  small,
  .muted {
    color: var(--text-muted);
  }
  button {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--text);
    border-radius: 6px;
    padding: 4px 10px;
    cursor: pointer;
    white-space: nowrap;
  }
  .danger {
    color: var(--danger);
  }
  .ok {
    color: var(--current-text);
  }
  .error {
    color: var(--danger);
  }
</style>
