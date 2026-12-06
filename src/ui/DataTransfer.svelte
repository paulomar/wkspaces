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

<section class="card" data-testid="data-transfer">
  <span class="title">
    <strong>{t('exportImportTitle')}</strong>
    <small>{t('exportHelp')}</small>
  </span>
  <div class="row">
    <button type="button" onclick={exportAll} data-testid="export">{t('exportButton')}</button>
    <label class="file">
      <span>{t('importFile')}</span>
      <input
        bind:this={input}
        type="file"
        accept="application/json,.json"
        onchange={onFile}
        data-testid="import-file"
      />
    </label>
  </div>
  <fieldset>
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
    <p class="confirm">
      <small>{t('importReplaceConfirm')}</small>
      <button
        type="button"
        class="danger"
        onclick={() => importJson(pending as string, 'replace')}
        data-testid="confirm-import"
      >
        {t('confirm')}
      </button>
      <button type="button" onclick={() => (pending = null)} data-testid="cancel-import">
        {t('cancel')}
      </button>
    </p>
  {/if}
  {#if status}<p class="ok" data-testid="import-status">{status}</p>{/if}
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
  .title {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .row,
  .confirm {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  fieldset {
    border: none;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .file input {
    margin-left: 6px;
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
