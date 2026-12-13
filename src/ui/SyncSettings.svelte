<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { t, type MessageKey } from '../shared/i18n';
  import type { FirstSyncMode, SyncStatus } from '../shared/messages';
  import type { UiApi } from './api';

  let { api }: { api: UiApi } = $props();

  let status = $state<SyncStatus | null>(null);
  let clientId = $state('');
  let busy = $state(false);
  let section = $state<HTMLElement>();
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
    void (async () => {
      await refresh();
      await tick();
      if (location.hash === '#sync') section?.scrollIntoView?.();
    })();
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

<section class="group" id="sync" data-testid="sync" bind:this={section}>
  <div>
    <h2>{t('syncTitle')}</h2>
    <p class="muted">{t('syncIntro')}</p>
  </div>

  {#if status}
    {#if status.awaitingChoice}
      <div class="wizard" data-testid="sync-wizard">
        <h3>{t('syncChoiceTitle')}</h3>
        <p class="muted">{t('syncChoiceIntro')}</p>
        {#each CHOICES as choice (choice.mode)}
          <button
            type="button"
            class="choice"
            disabled={busy}
            onclick={() => choose(choice.mode)}
            data-testid={`sync-choice-${choice.mode}`}
          >
            <span>{t(choice.label)}</span>
            <span class="muted">{t(choice.help)}</span>
          </button>
        {/each}
        <button
          type="button"
          class="btn"
          disabled={busy}
          onclick={disconnect}
          data-testid="sync-cancel"
        >
          {t('cancel')}
        </button>
      </div>
    {:else if status.connected}
      <div>
        <p data-testid="sync-account">{t('syncAccount', status.account?.email ?? '')}</p>
        <p class="muted" data-testid="sync-last">
          {status.lastSyncAt
            ? t('syncLast', new Date(status.lastSyncAt).toLocaleString())
            : t('syncNever')}
        </p>
      </div>
      {#if status.authRequired}
        <p class="error" data-testid="sync-auth-required">
          {t('syncAuthRequired')}
          <button
            type="button"
            class="btn"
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
        <button
          type="button"
          class="btn primary"
          disabled={busy}
          onclick={syncNow}
          data-testid="sync-now"
        >
          {t('syncNow')}
        </button>
        <button
          type="button"
          class="btn"
          disabled={busy}
          onclick={disconnect}
          data-testid="sync-disconnect"
        >
          {t('syncDisconnect')}
        </button>
      </div>
      <label class="line">
        <span>
          {t('syncLiveApply')}
          <span class="muted help">{t('syncLiveApplyHelp')}</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          class="switch"
          checked={status.liveApply}
          disabled={busy}
          onchange={(e) => setLiveApply((e.currentTarget as HTMLInputElement).checked)}
          data-testid="sync-live-apply"
        />
      </label>
    {:else}
      {#if !status.clientIdAvailable}
        <p class="note" data-testid="sync-needs-client-id">{t('syncNeedsClientId')}</p>
      {/if}
      <div>
        <button
          type="button"
          class="btn primary"
          disabled={busy || !status.clientIdAvailable}
          onclick={connect}
          data-testid="sync-connect"
        >
          {t('syncConnect')}
        </button>
      </div>
      <details open={!status.clientIdAvailable}>
        <summary>{t('syncMoreOptions')}</summary>
        <label for="sync-client-id">{t('syncClientId')}</label>
        <p class="muted">{t('syncClientIdHelp')}</p>
        <div class="row">
          <input
            id="sync-client-id"
            type="text"
            bind:value={clientId}
            placeholder="xxxx.apps.googleusercontent.com"
            data-testid="sync-client-id"
          />
          <button
            type="button"
            class="btn"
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
  .wizard {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }
  .choice {
    width: 100%;
    display: flex;
    flex-direction: column;
    text-align: left;
    padding: 10px 12px;
    border: 1px solid var(--control-border);
    border-radius: 8px;
    background: transparent;
    cursor: pointer;
  }
  .choice:hover:not(:disabled) {
    background: var(--surface-hover);
  }
  .help {
    display: block;
  }
  details .row {
    margin-top: 6px;
  }
</style>
