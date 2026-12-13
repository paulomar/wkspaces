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

<section class="group" data-testid="backups">
  <header class="line stack">
    <div>
      <h2>{t('backupsTitle')}</h2>
      <p class="muted">{t('backupsHelp')}</p>
    </div>
    <button type="button" class="btn" onclick={create} data-testid="create-backup">
      {t('createBackup')}
    </button>
  </header>
  <p class="note" data-testid="backup-location">{t('backupLocation')}</p>
  <p class="muted" data-testid="backup-usage">
    {t(
      'backupUsage',
      formatBytes(bytesInUse),
      String(MAX_AUTO_SNAPSHOTS),
      String(MAX_MANUAL_SNAPSHOTS),
    )}
  </p>
  {#if backups.length === 0}
    <p class="muted" data-testid="no-backups">{t('noBackups')}</p>
  {:else}
    <ul>
      {#each backups as backup (backup.id)}
        <li class="line" data-testid="backup">
          <span>
            <span>{new Date(backup.createdAt).toLocaleString()}</span>
            <span class="muted info">
              {t(REASONS[backup.reason])} · {t('backupWorkspaces', String(backup.workspaceCount))}
            </span>
          </span>
          {#if confirming === backup.id}
            <span class="row">
              <small>{t('restoreConfirm')}</small>
              <button
                type="button"
                class="btn danger"
                onclick={() => restore(backup.id)}
                data-testid="confirm-restore"
              >
                {t('confirm')}
              </button>
              <button
                type="button"
                class="btn"
                onclick={() => (confirming = null)}
                data-testid="cancel-restore"
              >
                {t('cancel')}
              </button>
            </span>
          {:else}
            <button
              type="button"
              class="btn"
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
  ul {
    list-style: none;
    max-height: 300px;
    overflow-y: auto;
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  li {
    padding: 8px 12px;
    flex-wrap: wrap;
  }
  li + li {
    border-top: 1px solid var(--border);
  }
  .info {
    display: block;
  }
</style>
