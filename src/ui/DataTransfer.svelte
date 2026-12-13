<script lang="ts">
  import { t } from '../shared/i18n';
  import type { UiApi } from './api';

  interface Props {
    api: UiApi;
    /** Saves a file; injectable for tests. */
    download?: (fileName: string, content: string) => void;
  }

  function browserDownload(fileName: string, content: string): void {
    const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  let { api, download = browserDownload }: Props = $props();

  let mode = $state<'merge' | 'replace'>('merge');
  let pending = $state<string | null>(null);
  let status = $state('');
  let error = $state('');
  let input: HTMLInputElement | undefined = $state();

  async function run(task: () => Promise<void>): Promise<void> {
    try {
      await task();
      error = '';
    } catch (e) {
      status = '';
      error = t('errorGeneric', e instanceof Error ? e.message : String(e));
    }
  }

  const exportAll = () =>
    run(async () => {
      const { fileName, json } = await api.call('data.export', {});
      download(fileName, json);
    });

  const importJson = (json: string, importMode: 'merge' | 'replace') =>
    run(async () => {
      pending = null;
      const result = await api.call('data.import', { json, mode: importMode });
      status = result.changed
        ? t('importDone', String(result.workspaceCount))
        : t('importNoChanges');
    });

  async function onFile(event: Event): Promise<void> {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    const json = await file.text();
    if (input) input.value = '';
    status = '';
    if (mode === 'replace') pending = json;
    else await importJson(json, 'merge');
  }
</script>

<section class="group" data-testid="data-transfer">
  <h2>{t('exportImportTitle')}</h2>
  <div class="line stack">
    <div>
      <h3>{t('exportTitle')}</h3>
      <p class="muted">{t('exportHelp')}</p>
    </div>
    <button type="button" class="btn" onclick={exportAll} data-testid="export">
      {t('exportButton')}
    </button>
  </div>
  <div class="line stack import">
    <div>
      <h3>{t('importFile')}</h3>
      <p class="muted">{t('importFileHelp')}</p>
    </div>
    <label class="btn file">
      {t('chooseFile')}
      <input
        bind:this={input}
        class="hidden-input"
        type="file"
        accept="application/json,.json"
        onchange={onFile}
        data-testid="import-file"
      />
    </label>
  </div>
  <fieldset>
    <legend class="hidden-input">{t('importFile')}</legend>
    <label>
      <input
        type="radio"
        name="import-mode"
        value="merge"
        bind:group={mode}
        data-testid="mode-merge"
      />
      {t('importModeMerge')}
    </label>
    <label>
      <input
        type="radio"
        name="import-mode"
        value="replace"
        bind:group={mode}
        data-testid="mode-replace"
      />
      {t('importModeReplace')}
    </label>
  </fieldset>
  {#if pending}
    <p class="row">
      <small>{t('importReplaceConfirm')}</small>
      <button
        type="button"
        class="btn danger"
        onclick={() => importJson(pending as string, 'replace')}
        data-testid="confirm-import"
      >
        {t('confirm')}
      </button>
      <button
        type="button"
        class="btn"
        onclick={() => (pending = null)}
        data-testid="cancel-import"
      >
        {t('cancel')}
      </button>
    </p>
  {/if}
  {#if status}<p class="ok" data-testid="import-status">{status}</p>{/if}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
</section>

<style>
  fieldset {
    border: none;
    display: flex;
    flex-wrap: wrap;
    gap: 6px 20px;
  }
  .import {
    border-top: 1px solid var(--border);
    padding-top: 14px;
  }
  .file {
    position: relative;
  }
  .file:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
