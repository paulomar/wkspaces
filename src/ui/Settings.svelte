<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../shared/i18n';
  import type { UiApi } from './api';
  import Backups from './Backups.svelte';
  import DataTransfer from './DataTransfer.svelte';
  import SyncSettings from './SyncSettings.svelte';
  import TaskbarSettings from './TaskbarSettings.svelte';

  let { api }: { api: UiApi } = $props();

  let showLauncherTab = $state(true);
  let loaded = $state(false);
  let error = $state('');

  onMount(() => {
    void (async () => {
      try {
        const windowId = await api.currentWindowId();
        const view = await api.call('view.get', { windowId });
        showLauncherTab = view.settings.showLauncherTab;
        loaded = true;
      } catch (e) {
        error = t('errorGeneric', e instanceof Error ? e.message : String(e));
      }
    })();
  });

  async function openImporter(): Promise<void> {
    try {
      await api.call('import.open', { windowId: await api.currentWindowId() });
      error = '';
    } catch (e) {
      error = t('errorGeneric', e instanceof Error ? e.message : String(e));
    }
  }

  async function onToggle(event: Event): Promise<void> {
    const value = (event.currentTarget as HTMLInputElement).checked;
    showLauncherTab = value;
    try {
      const settings = await api.call('settings.update', { showLauncherTab: value });
      showLauncherTab = settings.showLauncherTab;
      error = '';
    } catch (e) {
      showLauncherTab = !value;
      error = t('errorGeneric', e instanceof Error ? e.message : String(e));
    }
  }
</script>

<main>
  <h1>
    {t('settingsTitle')}
    <span class="version" data-testid="settings-version">v{api.extensionVersion()}</span>
  </h1>
  <label class="setting">
    <input
      type="checkbox"
      checked={showLauncherTab}
      disabled={!loaded}
      onchange={onToggle}
      data-testid="toggle-launcher-tab"
    />
    <span>
      <strong>{t('settingShowLauncherTab')}</strong>
      <small>{t('settingShowLauncherTabHelp')}</small>
    </span>
  </label>
  <section class="setting">
    <span>
      <strong>{t('importTitle')}</strong>
      <small>{t('importIntro')}</small>
    </span>
    <button type="button" onclick={openImporter} data-testid="open-importer">
      {t('importButton')}
    </button>
  </section>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <SyncSettings {api} />
  <Backups {api} />
  <DataTransfer {api} />
  <TaskbarSettings {api} />
  <a href={t('privacyPolicyUrl')} target="_blank" rel="noreferrer" data-testid="privacy-policy">
    {t('privacyPolicy')}
  </a>
</main>

<style>
  .version {
    margin-left: 8px;
    font-size: 0.6em;
    font-weight: normal;
    color: var(--text-muted);
  }
  main {
    padding: 16px;
    max-width: 560px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  h1 {
    font-size: 16px;
  }
  .setting {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    cursor: pointer;
  }
  .setting span {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  small {
    color: var(--text-muted);
  }
  a {
    align-self: flex-start;
    color: var(--accent);
  }
  .error {
    color: var(--danger);
  }
</style>
