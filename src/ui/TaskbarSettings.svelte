<script lang="ts">
  import { onMount } from 'svelte';
  import { COMPANION_DOWNLOAD_URL } from '../shared/companion';
  import { t, type MessageKey } from '../shared/i18n';
  import type { CompanionState, CompanionStatus } from '../shared/messages';
  import type { UiApi } from './api';

  interface Props {
    api: UiApi;
    /** Time between checks while the page is open (shorter while connecting). */
    pollMs?: number;
  }

  let { api, pollMs = 3000 }: Props = $props();

  let visible = $state(false);
  let status = $state<CompanionStatus | null>(null);
  let busy = $state(false);
  let refused = $state(false);
  let error = $state('');

  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const enabled = $derived(
    status !== null && status.state !== 'off' && status.state !== 'permission',
  );
  const offersDownload = $derived(status?.state === 'not-found' || status?.state === 'update-app');

  const STATE_TEXT: Record<CompanionState, MessageKey | null> = {
    off: null,
    permission: null,
    connecting: 'taskbarConnecting',
    connected: 'taskbarConnected',
    'not-found': 'taskbarNotFound',
    'update-app': 'taskbarUpdateApp',
    'update-extension': 'taskbarUpdateExtension',
    failed: 'taskbarFailed',
  };
  const stateText = $derived.by(() => {
    const key = status && STATE_TEXT[status.state];
    return key ? t(key, status?.version ?? '') : '';
  });

  function fail(e: unknown): void {
    error = t('errorGeneric', e instanceof Error ? e.message : String(e));
  }

  async function check(retry = false): Promise<void> {
    clearTimeout(timer);
    try {
      status = await api.call('companion.check', retry ? { retry } : {});
    } catch (e) {
      fail(e);
    }
    if (closed || !enabled) return;
    timer = setTimeout(() => void check(), status?.state === 'connecting' ? pollMs / 6 : pollMs);
  }

  onMount(() => {
    void (async () => {
      visible = (await api.platform()) === 'win';
      if (visible) await check();
    })();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  });

  async function onToggle(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const value = input.checked;
    busy = true;
    error = '';
    refused = false;
    try {
      // The browser only accepts this request directly after the click.
      if (value && !(await api.requestCompanionPermission())) refused = true;
      else await api.call('settings.update', { taskbarCompanion: value });
    } catch (e) {
      fail(e);
    }
    await check();
    input.checked = enabled;
    busy = false;
  }
</script>

{#if visible}
  <section class="card" data-testid="advanced">
    <strong>{t('advancedTitle')}</strong>
    <label class="setting">
      <input
        type="checkbox"
        checked={enabled}
        disabled={status === null || busy}
        onchange={onToggle}
        data-testid="toggle-taskbar"
      />
      <span>
        <span>{t('settingTaskbar')}</span>
        <small>{t('settingTaskbarHelp')}</small>
        <small>{t('settingTaskbarPrivacy')}</small>
      </span>
    </label>
    {#if refused}<p class="error" role="alert">{t('taskbarPermissionNeeded')}</p>{/if}
    {#if stateText}
      <p role="status" data-testid="taskbar-state" data-state={status?.state}>{stateText}</p>
    {/if}
    {#if offersDownload}
      <small>{t('taskbarWindowsWarning')}</small>
      <a href={COMPANION_DOWNLOAD_URL} target="_blank" rel="noreferrer" data-testid="taskbar-get">
        {t('taskbarDownload')}
      </a>
    {/if}
    {#if status?.state === 'failed'}
      <button type="button" onclick={() => check(true)} data-testid="taskbar-retry">
        {t('taskbarRetry')}
      </button>
    {/if}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </section>
{/if}

<style>
  .card {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding: 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  .setting {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    cursor: pointer;
  }
  .setting > span {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  small {
    color: var(--text-muted);
  }
  a {
    color: var(--accent);
  }
  .error {
    color: var(--danger);
  }
</style>
