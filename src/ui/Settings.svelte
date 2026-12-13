<script lang="ts">
  import { onMount } from 'svelte';
  import { PROJECT_URL } from '../shared/companion';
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

<main class="page">
  <header>
    <img src="/icon/48.png" alt="" width="32" height="32" />
    <h1>
      {t('settingsTitle')}
      <span class="version" data-testid="settings-version">v{api.extensionVersion()}</span>
    </h1>
  </header>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <section class="group" data-testid="general">
    <h2>{t('generalTitle')}</h2>
    <label class="line">
      <span>
        {t('settingShowLauncherTab')}
        <span class="muted help">{t('settingShowLauncherTabHelp')}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        class="switch"
        checked={showLauncherTab}
        disabled={!loaded}
        onchange={onToggle}
        data-testid="toggle-launcher-tab"
      />
    </label>
  </section>
  <TaskbarSettings {api} />
  <SyncSettings {api} />
  <section class="group">
    <div class="line stack">
      <div>
        <h2>{t('importTitle')}</h2>
        <p class="muted">{t('importIntro')}</p>
      </div>
      <button type="button" class="btn" onclick={openImporter} data-testid="open-importer">
        {t('importOpenGuide')}
      </button>
    </div>
  </section>
  <Backups {api} />
  <DataTransfer {api} />
  <footer>
    <a href={t('privacyPolicyUrl')} target="_blank" rel="noreferrer" data-testid="privacy-policy">
      {t('privacyPolicy')}
    </a>
    <a href={PROJECT_URL} target="_blank" rel="noreferrer">{t('projectPage')}</a>
  </footer>
</main>

<style>
  header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 4px 4px;
  }
  h1 {
    font-size: 20px;
    font-weight: 600;
  }
  .version {
    margin-left: 6px;
    font-size: 13px;
    font-weight: normal;
    color: var(--text-muted);
  }
  .help {
    display: block;
  }
  footer {
    display: flex;
    gap: 20px;
    padding: 4px;
    font-size: 13px;
  }
</style>
