<script lang="ts">
  import { onMount } from 'svelte';
  import { t, type MessageKey } from '../shared/i18n';
  import type { FirstSyncMode, SyncStatus } from '../shared/messages';
  import type { UiApi } from './api';

  let { api }: { api: UiApi } = $props();

  let status = $state<SyncStatus | null>(null);
  let clientId = $state('');
  let busy = $state(false);
  let error = $state('');

  async function refresh(): Promise<void> {
    try {
      status = await api.call('sync.status.get', {});
      if (!clientId) clientId = status.clientId ?? '';
    } catch (e) {
      error = t('errorGeneric', e instanceof Error ? e.message : String(e));
    }
  }

  onMount(() => {
    const unsubscribe = api.subscribe(() => void refresh());
    void refresh();
    return unsubscribe;
  });

  async function run(task: () => Promise<unknown>): Promise<void> {
    busy = true;
    try {
      await task();
      error = '';
    } catch (e) {
      error = t('errorGeneric', e instanceof Error ? e.message : String(e));
    } finally {
      busy = false;
      await refresh();
    }
  }

  const saveClientId = () => run(() => api.call('sync.config.set', { clientId }));
  const connect = () => run(() => api.call('sync.connect', {}));
  const choose = (mode: FirstSyncMode) => run(() => api.call('sync.connect.complete', { mode }));
  const syncNow = () => run(() => api.call('sync.now', {}));
  const disconnect = () => run(() => api.call('sync.disconnect', {}));
  const reauthorize = () => run(() => api.call('sync.reauthorize', {}));
  const setLiveApply = (liveApply: boolean) =>
    run(() => api.call('sync.config.set', { liveApply }));

  const CHOICES: { mode: FirstSyncMode; label: MessageKey; help: MessageKey }[] = [
    { mode: 'merge', label: 'syncChoiceMerge', help: 'syncChoiceMergeHelp' },
    { mode: 'replace-local', label: 'syncChoiceRemote', help: 'syncChoiceRemoteHelp' },
    { mode: 'upload-local', label: 'syncChoiceLocal', help: 'syncChoiceLocalHelp' },
  ];
</script>

<section class="card" data-testid="sync">
  <span class="title">
    <strong>{t('syncTitle')}</strong>
    <small>{t('syncIntro')}</small>
  </span>

  {#if status}
    {#if status.awaitingChoice}
      <div class="wizard" data-testid="sync-wizard">
        <strong>{t('syncChoiceTitle')}</strong>
        <small>{t('syncChoiceIntro')}</small>
        {#each CHOICES as choice (choice.mode)}
          <button
            type="button"
            class="choice"
            disabled={busy}
            onclick={() => choose(choice.mode)}
            data-testid={`sync-choice-${choice.mode}`}
          >
            <span>{t(choice.label)}</span>
            <small>{t(choice.help)}</small>
          </button>
        {/each}
        <button type="button" disabled={busy} onclick={disconnect} data-testid="sync-cancel">
          {t('cancel')}
        </button>
      </div>
    {:else if status.connected}
      <p data-testid="sync-account">{t('syncAccount', status.account?.email ?? '')}</p>
      <small data-testid="sync-last">
        {status.lastSyncAt
          ? t('syncLast', new Date(status.lastSyncAt).toLocaleString())
          : t('syncNever')}
      </small>
      {#if status.authRequired}
        <p class="error" data-testid="sync-auth-required">
          {t('syncAuthRequired')}
          <button
            type="button"
            disabled={busy}
            onclick={reauthorize}
            data-testid="sync-reauthorize"
          >
            {t('syncSignInAgain')}
          </button>
        </p>
      {:else if status.lastError}
        <p class="error" data-testid="sync-error">{t('syncError', status.lastError)}</p>
      {/if}
      {#if status.olderDeviceSeenAt}
        <p class="error" role="alert" data-testid="sync-older-device">
          {t('syncOlderDevice', new Date(status.olderDeviceSeenAt).toLocaleString())}
        </p>
      {/if}
      <div class="row">
        <button type="button" disabled={busy} onclick={syncNow} data-testid="sync-now">
          {t('syncNow')}
        </button>
        <button type="button" disabled={busy} onclick={disconnect} data-testid="sync-disconnect">
          {t('syncDisconnect')}
        </button>
      </div>
      <label class="toggle">
        <input
          type="checkbox"
          checked={status.liveApply}
          disabled={busy}
          onchange={(e) => setLiveApply((e.currentTarget as HTMLInputElement).checked)}
          data-testid="sync-live-apply"
        />
        <span>
          {t('syncLiveApply')}
          <small>{t('syncLiveApplyHelp')}</small>
        </span>
      </label>
    {:else}
      {#if !status.clientIdAvailable}
        <small data-testid="sync-needs-client-id">{t('syncNeedsClientId')}</small>
      {/if}
      <button
        type="button"
        class="primary"
        disabled={busy || !status.clientIdAvailable}
        onclick={connect}
        data-testid="sync-connect"
      >
        {t('syncConnect')}
      </button>
      <details open={!status.clientIdAvailable}>
        <summary>{t('syncClientId')}</summary>
        <div class="row">
          <input
            type="text"
            bind:value={clientId}
            placeholder="xxxx.apps.googleusercontent.com"
            data-testid="sync-client-id"
          />
          <button
            type="button"
            disabled={busy}
            onclick={saveClientId}
            data-testid="sync-client-id-save"
          >
            {t('save')}
          </button>
        </div>
      </details>
    {/if}
  {/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-top: 1px solid var(--border);
    padding-top: 12px;
    align-items: flex-start;
  }
  .title,
  .wizard,
  .toggle span {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .wizard {
    gap: 6px;
    align-self: stretch;
  }
  .row {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .toggle {
    display: flex;
    gap: 10px;
    align-items: flex-start;
  }
  small {
    color: var(--text-muted);
  }
  button {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--text);
    border-radius: 6px;
    padding: 4px 10px;
    cursor: pointer;
  }
  button.primary {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-text);
  }
  button:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .choice {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    text-align: left;
    padding: 8px 10px;
  }
  input[type='text'] {
    min-width: 280px;
    padding: 4px 8px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg);
    color: var(--text);
  }
  .error {
    color: var(--danger);
  }
</style>
