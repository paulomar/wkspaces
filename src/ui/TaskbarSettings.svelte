<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { COMPANION_DOWNLOAD_URL } from '../shared/companion';
  import { t, type MessageKey } from '../shared/i18n';
  import type { CompanionState, CompanionStatus } from '../shared/messages';
  import type { UiApi } from './api';
  import TaskbarPreview from './TaskbarPreview.svelte';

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
  let section = $state<HTMLElement>();

  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  type Tone = 'off' | 'busy' | 'ok' | 'problem';
  const BADGES: Record<CompanionState, [MessageKey, Tone]> = {
    off: ['taskbarBadgeOff', 'off'],
    permission: ['taskbarBadgeOff', 'off'],
    connecting: ['taskbarBadgeConnecting', 'busy'],
    connected: ['taskbarBadgeConnected', 'ok'],
    'app-off': ['taskbarBadgeAppOff', 'off'],
    'app-quit': ['taskbarBadgeAppQuit', 'off'],
    'not-found': ['taskbarBadgeWaiting', 'busy'],
    'update-app': ['taskbarBadgeProblem', 'problem'],
    'update-extension': ['taskbarBadgeProblem', 'problem'],
    failed: ['taskbarBadgeProblem', 'problem'],
  };
  const MESSAGES: Partial<Record<CompanionState, MessageKey>> = {
    connecting: 'taskbarConnecting',
    connected: 'taskbarConnected',
    'app-off': 'taskbarAppOff',
    'app-quit': 'taskbarAppQuit',
    'not-found': 'taskbarWaiting',
    'update-app': 'taskbarUpdateApp',
    'update-extension': 'taskbarUpdateExtension',
    failed: 'taskbarFailed',
  };

  const current = $derived<CompanionState>(status?.state ?? 'off');
  const enabled = $derived(current !== 'off' && current !== 'permission');
  const badge = $derived(BADGES[current]);
  const message = $derived(MESSAGES[current]);
  /** Until the app has answered once, the page guides through both steps. */
  const guides = $derived(!enabled || current === 'not-found');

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
    timer = setTimeout(() => void check(), current === 'connecting' ? pollMs / 6 : pollMs);
  }

  onMount(() => {
    void (async () => {
      visible = (await api.platform()) === 'win';
      if (!visible) return;
      await check();
      await tick();
      if (location.hash === '#taskbar') section?.scrollIntoView?.();
    })();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  });

  async function run(task: () => Promise<void>): Promise<void> {
    busy = true;
    error = '';
    refused = false;
    try {
      await task();
      await check();
    } catch (e) {
      fail(e);
    }
    busy = false;
  }

  const connect = () =>
    run(async () => {
      // The browser only accepts this request directly after the click.
      if (!(await api.requestCompanionPermission())) {
        refused = true;
        return;
      }
      const windowId = await api.currentWindowId();
      await api.call('companion.enable', { windowId });
    });

  const turnOff = () =>
    run(async () => {
      await api.call('settings.update', { taskbarCompanion: false });
    });
</script>

{#snippet download(primary: boolean)}
  <a
    class="btn"
    class:primary
    href={COMPANION_DOWNLOAD_URL}
    target="_blank"
    rel="noreferrer"
    data-testid="taskbar-get"
  >
    {t('taskbarDownload')}
  </a>
{/snippet}

{#snippet turnOffButton()}
  <button type="button" class="btn" disabled={busy} onclick={turnOff} data-testid="taskbar-off">
    {t('taskbarTurnOff')}
  </button>
{/snippet}

{#if visible}
  <section class="group" id="taskbar" data-testid="taskbar" bind:this={section}>
    <header class="line stack">
      <div>
        <h2>{t('taskbarTitle')}</h2>
        <p class="muted">{t('taskbarIntro')}</p>
      </div>
      <span class="badge {badge[1]}" data-testid="taskbar-badge">{t(badge[0])}</span>
    </header>

    {#if guides}
      <TaskbarPreview />
      <p>{t('taskbarWhy')}</p>
    {/if}

    <div class="status {badge[1]}" class:empty={!message} role="status">
      {#if message}
        <div>
          <p data-testid="taskbar-state" data-state={current}>
            {t(message, status?.version ?? '')}
          </p>
          {#if current === 'connected'}
            <p class="muted">{t('taskbarConnectedHelp')}</p>
          {:else if current === 'failed' && status?.reason}
            <p class="muted" data-testid="taskbar-reason">{t('taskbarReason', status.reason)}</p>
          {/if}
        </div>
      {/if}
    </div>

    {#if guides}
      <ol>
        <li>
          <span class="number" aria-hidden="true">1</span>
          <div class="line stack">
            <div>
              <h3>{t('taskbarStepInstall')}</h3>
              <p class="muted">{t('taskbarStepInstallHelp')}</p>
            </div>
            {@render download(true)}
          </div>
          <details>
            <summary>{t('taskbarWarningTitle')}</summary>
            <p class="note">{t('taskbarWindowsWarning')}</p>
          </details>
        </li>
        <li>
          <span class="number" class:done={enabled} aria-hidden="true">{enabled ? '✓' : '2'}</span>
          <div class="line stack">
            <div>
              <h3>{t('taskbarStepConnect')}</h3>
              <p class="muted">
                {t(enabled ? 'taskbarStepConnectDone' : 'taskbarStepConnectHelp')}
              </p>
            </div>
            {#if enabled}
              {@render turnOffButton()}
            {:else}
              <button
                type="button"
                class="btn"
                disabled={status === null || busy}
                onclick={connect}
                data-testid="taskbar-connect"
              >
                {t('taskbarConnect')}
              </button>
            {/if}
          </div>
          {#if refused}
            <p class="error" role="alert">{t('taskbarPermissionNeeded')}</p>
          {/if}
        </li>
      </ol>
    {:else}
      <div class="row">
        {#if current === 'failed'}
          <button
            type="button"
            class="btn primary"
            disabled={busy}
            onclick={() => check(true)}
            data-testid="taskbar-retry"
          >
            {t('taskbarRetry')}
          </button>
          {@render download(false)}
        {:else if current === 'update-app'}
          {@render download(true)}
        {/if}
        {@render turnOffButton()}
      </div>
    {/if}

    {#if error}<p class="error" role="alert">{error}</p>{/if}
    <details>
      <summary>{t('taskbarPrivacyTitle')}</summary>
      <div class="note">
        <p>{t('settingTaskbarPrivacy')}</p>
        <p>{t('taskbarRemoval')}</p>
      </div>
    </details>
  </section>
{/if}

<style>
  header.line {
    align-items: flex-start;
  }
  .badge {
    padding: 2px 10px;
    border-radius: 11px;
    font-size: 12px;
    font-weight: 600;
    line-height: 18px;
    background: var(--surface-hover);
    color: var(--text-muted);
  }
  .badge.busy {
    background: var(--open-bg);
    color: var(--link);
  }
  .badge.ok {
    background: var(--current-bg);
    color: var(--current-text);
  }
  .badge.problem {
    background: var(--danger-bg);
    color: var(--danger);
  }
  .status {
    padding: 10px 12px;
    border-left: 3px solid var(--accent);
    border-radius: 4px;
    background: var(--surface-hover);
  }
  .status.ok {
    border-color: var(--current-text);
  }
  .status.problem {
    border-color: var(--danger);
  }
  /* Stays in the page, so that screen readers notice the first message. */
  .status.empty {
    position: absolute;
    padding: 0;
    border: none;
  }
  ol {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  li {
    position: relative;
    padding-left: 38px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .number {
    position: absolute;
    left: 0;
    top: 0;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: 13px;
    font-weight: 600;
    background: var(--surface-active);
    color: var(--link);
  }
  .number.done {
    background: var(--current-bg);
    color: var(--current-text);
  }
  .note p + p {
    margin-top: 6px;
  }
</style>
