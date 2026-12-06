<script lang="ts">
  import { onMount } from 'svelte';
  import { PRESET_COLORS } from '../domain/colors';
  import { t } from '../shared/i18n';
  import type { ImportCandidate, ImportView } from '../shared/messages';
  import type { UiApi } from './api';

  interface Props {
    api: UiApi;
    /** Injected for tests; defaults to the browser's user agent. */
    userAgent?: string;
    /** How often the view refreshes while watching (watched windows settle without events). */
    pollMs?: number;
  }

  let { api, userAgent = navigator.userAgent, pollMs = 1000 }: Props = $props();

  interface Draft {
    selected: boolean;
    name: string;
    nameEdited: boolean;
    color: string;
    closeAfter: boolean;
    update: boolean;
    error: string;
  }

  let view = $state<ImportView>({ watching: null, candidates: [] });
  let drafts = $state<Record<number, Draft>>({});
  let imported = $state<string[]>([]);
  let error = $state('');
  let busy = $state(false);
  let windowId = -1;
  let colorIndex = 0;

  const isEdge = $derived(/\bEdg\//.test(userAgent));
  const watchedCandidates = $derived(view.candidates.filter((c) => c.watched));
  const otherCandidates = $derived(view.candidates.filter((c) => !c.watched));
  const selectable = (c: ImportCandidate) => c.importable && c.settled;
  const selectedCount = $derived(
    view.candidates.filter((c) => selectable(c) && drafts[c.windowId]?.selected).length,
  );

  function message(e: unknown): string {
    return e instanceof Error ? e.message : String(e);
  }

  function syncDrafts(candidates: ImportCandidate[]): void {
    const next: Record<number, Draft> = {};
    for (const c of candidates) {
      const old = drafts[c.windowId];
      next[c.windowId] = old
        ? {
            ...old,
            name: old.nameEdited ? old.name : c.suggestedName,
            update: old.update && Boolean(c.similar),
          }
        : {
            selected: false,
            name: c.suggestedName,
            nameEdited: false,
            color: PRESET_COLORS[colorIndex++ % PRESET_COLORS.length] as string,
            closeAfter: false,
            update: false,
            error: '',
          };
    }
    drafts = next;
  }

  async function refresh(): Promise<void> {
    try {
      const next = await api.call('import.view.get', { windowId });
      syncDrafts(next.candidates);
      view = next;
    } catch (e) {
      error = t('errorGeneric', message(e));
    }
  }

  onMount(() => {
    const unsubscribe = api.subscribe(() => void refresh());
    const timer = setInterval(() => {
      if (view.watching) void refresh();
    }, pollMs);
    void (async () => {
      windowId = await api.currentWindowId();
      await refresh();
    })();
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  });

  async function startWatching(): Promise<void> {
    try {
      await api.call('import.watch.start', { ownerTabId: await api.currentTabId() });
      await refresh();
    } catch (e) {
      error = t('errorGeneric', message(e));
    }
  }

  async function stopWatching(): Promise<void> {
    try {
      await api.call('import.watch.stop', {});
      await refresh();
    } catch (e) {
      error = t('errorGeneric', message(e));
    }
  }

  async function importSelected(): Promise<void> {
    busy = true;
    error = '';
    for (const c of view.candidates) {
      const draft = drafts[c.windowId];
      if (!draft || !draft.selected || !selectable(c)) continue;
      try {
        const closeAfter = draft.closeAfter && !c.isCurrentWindow;
        if (draft.update && c.similar) {
          await api.call('import.update', {
            windowId: c.windowId,
            workspaceId: c.similar.id,
            closeAfter,
          });
          imported = [...imported, c.similar.name];
        } else {
          const name = draft.name.trim();
          if (!name) throw new Error(t('errorInvalidName'));
          await api.call('import.window', {
            windowId: c.windowId,
            name,
            color: draft.color,
            closeAfter,
          });
          imported = [...imported, name];
        }
        draft.error = '';
        draft.selected = false;
      } catch (e) {
        draft.error = t('errorGeneric', message(e));
      }
    }
    busy = false;
    await refresh();
  }

  function host(url: string): string {
    try {
      return new URL(url).host;
    } catch {
      return url;
    }
  }
</script>

{#snippet candidateRow(c: ImportCandidate)}
  {@const draft = drafts[c.windowId]}
  {#if draft}
    <li
      class="candidate"
      class:disabled={!selectable(c)}
      data-testid="candidate"
      data-window-id={c.windowId}
    >
      <div class="head">
        <input
          type="checkbox"
          aria-label={draft.name}
          bind:checked={draft.selected}
          disabled={!selectable(c) || busy}
          data-testid="candidate-select"
        />
        <input
          class="name"
          type="text"
          aria-label={t('workspaceName')}
          value={draft.name}
          maxlength="100"
          disabled={!c.importable || draft.update || busy}
          oninput={(e) => {
            draft.name = (e.currentTarget as HTMLInputElement).value;
            draft.nameEdited = true;
          }}
          data-testid="candidate-name"
        />
        <input
          class="color"
          type="color"
          aria-label={t('workspaceColor')}
          bind:value={draft.color}
          disabled={!c.importable || draft.update || busy}
          data-testid="candidate-color"
        />
        {#if c.isCurrentWindow}<span class="pill">{t('thisWindow')}</span>{/if}
      </div>
      {#if !c.settled}
        <p class="note" data-testid="candidate-loading">{t('loadingTabs')}</p>
      {:else if !c.importable}
        <p class="note">{t('notImportable')}</p>
      {/if}
      {#if c.tabs.length > 0}
        <ul class="preview">
          {#each c.tabs as tab, i (i)}
            <li>
              <span class="title">{tab.title}</span> <span class="host">{host(tab.url)}</span>
            </li>
          {/each}
          {#if c.tabCount > c.tabs.length}
            <li class="note">{t('moreTabs', String(c.tabCount - c.tabs.length))}</li>
          {/if}
        </ul>
      {/if}
      {#if c.importable}
        <div class="options">
          {#if c.similar}
            <p class="similar" data-testid="candidate-similar">{t('similarTo', c.similar.name)}</p>
            <label>
              <input
                type="checkbox"
                bind:checked={draft.update}
                disabled={busy}
                data-testid="candidate-update"
              />
              {t('updateExisting', c.similar.name)}
            </label>
          {/if}
          <label>
            <input
              type="checkbox"
              bind:checked={draft.closeAfter}
              disabled={c.isCurrentWindow || busy}
              data-testid="candidate-close-after"
            />
            {t('closeAfterImport')}
          </label>
        </div>
      {/if}
      {#if draft.error}<p class="error" role="alert" data-testid="candidate-error">
          {draft.error}
        </p>{/if}
    </li>
  {/if}
{/snippet}

<main data-testid="import-page">
  <h1>{t('importTitle')}</h1>
  <p class="intro">{t('importIntro')}</p>

  <section class="guide">
    <h2>{t('importGuideTitle')}</h2>
    <p data-testid="guide-text">{isEdge ? t('importGuideEdge') : t('importGuideGeneric')}</p>
    {#if view.watching}
      <p class="status" data-testid="watching">{t('watchingStatus')}</p>
      <button type="button" onclick={stopWatching} data-testid="stop-watching">
        {t('stopWatching')}
      </button>
    {:else}
      <button type="button" class="primary" onclick={startWatching} data-testid="start-watching">
        {t('startWatching')}
      </button>
    {/if}
  </section>

  {#if view.watching || watchedCandidates.length > 0}
    <section>
      <h2>{t('newWindows')}</h2>
      {#if watchedCandidates.length === 0}
        <p class="note" data-testid="no-new-windows">{t('noNewWindows')}</p>
      {/if}
      <ul class="list" data-testid="new-windows">
        {#each watchedCandidates as c (c.windowId)}{@render candidateRow(c)}{/each}
      </ul>
    </section>
  {/if}

  <section>
    <h2>{t('openWindows')}</h2>
    {#if otherCandidates.every((c) => c.isCurrentWindow && !c.importable)}
      <p class="note" data-testid="no-candidates">{t('noCandidates')}</p>
    {/if}
    <ul class="list" data-testid="open-windows">
      {#each otherCandidates as c (c.windowId)}{@render candidateRow(c)}{/each}
    </ul>
  </section>

  <footer>
    <button
      type="button"
      class="primary"
      disabled={selectedCount === 0 || busy}
      onclick={importSelected}
      data-testid="import-selected"
    >
      {t('importSelected', String(selectedCount))}
    </button>
    {#each imported as name, i (i)}
      <p class="done" data-testid="imported">{t('importedAs', name)}</p>
    {/each}
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </footer>
</main>

<style>
  main {
    max-width: 720px;
    margin: 0 auto;
    padding: 24px 16px 48px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  h1 {
    font-size: 22px;
  }
  h2 {
    font-size: 15px;
    margin-bottom: 8px;
  }
  .intro,
  .note {
    color: var(--text-muted);
    font-size: 13px;
  }
  .guide {
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: flex-start;
  }
  .status {
    font-weight: 600;
  }
  button {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--text);
    border-radius: 6px;
    padding: 6px 12px;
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
  .list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .candidate {
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .candidate.disabled {
    opacity: 0.7;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .name {
    flex: 1;
    min-width: 0;
    padding: 4px 8px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg);
    color: var(--text);
  }
  .color {
    width: 32px;
    height: 26px;
    padding: 0;
    border: none;
    background: none;
  }
  .pill {
    font-size: 11px;
    border-radius: 999px;
    padding: 1px 8px;
    background: var(--surface-hover);
  }
  .preview {
    list-style: none;
    font-size: 12px;
    padding-left: 26px;
  }
  .preview li {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .host {
    color: var(--text-muted);
  }
  .options {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-left: 26px;
    font-size: 13px;
  }
  .similar {
    font-weight: 600;
  }
  footer {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: flex-start;
  }
  .done {
    color: var(--current-text);
    font-size: 13px;
  }
  .error {
    color: var(--danger);
    font-size: 13px;
  }
</style>
