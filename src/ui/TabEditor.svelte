<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from '../shared/i18n';
  import type { WorkspaceTabsView } from '../shared/messages';
  import type { UiApi } from './api';
  import WorkspaceIcon from './WorkspaceIcon.svelte';

  interface Props {
    api: UiApi;
    workspaceId: string;
    windowId: number;
    onBack: () => void;
  }

  let { api, workspaceId, windowId, onBack }: Props = $props();

  let view = $state<WorkspaceTabsView | null>(null);
  let error = $state('');

  const GROUP_SWATCH: Record<string, string> = {
    grey: '#5f6368',
    blue: '#1a73e8',
    red: '#d93025',
    yellow: '#f9ab00',
    green: '#188038',
    pink: '#d01884',
    purple: '#a142f4',
    cyan: '#007b83',
    orange: '#fa903e',
  };

  function host(url: string): string {
    try {
      return new URL(url).host || url;
    } catch {
      return url;
    }
  }

  async function run(task: () => Promise<unknown>): Promise<void> {
    try {
      await task();
      error = '';
    } catch (e) {
      error = t('errorGeneric', e instanceof Error ? e.message : String(e));
    }
  }

  async function refresh(): Promise<void> {
    await run(async () => {
      view = await api.call('workspace.tabs.get', { id: workspaceId });
    });
  }

  onMount(() => {
    const unsubscribe = api.subscribe(() => void refresh());
    void refresh();
    return unsubscribe;
  });

  const remove = (tabId: string) =>
    run(() => api.call('workspace.tabs.remove', { id: workspaceId, tabId }));
  const move = (tabId: string, direction: 'up' | 'down') =>
    run(() => api.call('workspace.tabs.move', { id: workspaceId, tabId, direction }));
  const openHere = (url: string) => run(() => api.call('tab.openHere', { url, windowId }));
</script>

<div class="editor" data-testid="tab-editor">
  <header>
    <button class="ghost" type="button" onclick={onBack} data-testid="editor-back">
      ← {t('back')}
    </button>
    {#if view}
      <span class="title">
        <WorkspaceIcon name={view.name} color={view.color} icon={view.icon} />
        <strong data-testid="editor-name">{view.name}</strong>
      </span>
    {/if}
  </header>

  {#if error}<p class="error" role="alert">{error}</p>{/if}

  {#if view}
    {#if !view.editable}
      <p class="note" data-testid="editor-readonly">{t('readOnlyTabs')}</p>
    {/if}
    {#if view.tabs.length === 0}
      <p class="note" data-testid="editor-empty">{t('noTabs')}</p>
    {/if}
    <ul class="tabs">
      {#each view.tabs as tab (tab.id)}
        <li data-testid="editor-tab" data-url={tab.url}>
          {#if tab.groupColor}
            <span
              class="group-bar"
              style:background-color={GROUP_SWATCH[tab.groupColor]}
              title={tab.groupTitle ?? ''}
            ></span>
          {/if}
          <span class="info">
            <span class="tab-title">{tab.title}</span>
            <span class="meta">
              {host(tab.url)}
              {#if tab.pinned}· {t('pinnedLabel')}{/if}
              {#if tab.groupTitle}· {tab.groupTitle}{/if}
            </span>
          </span>
          {#if view.editable}
            <span class="actions">
              <button
                type="button"
                title={t('openHere')}
                aria-label={t('openHere')}
                onclick={() => openHere(tab.url)}
                data-testid="tab-open-here"
              >
                ↗
              </button>
              <button
                type="button"
                title={t('moveUp')}
                aria-label={t('moveUp')}
                disabled={!tab.canMoveUp}
                onclick={() => move(tab.id, 'up')}
                data-testid="tab-up"
              >
                ↑
              </button>
              <button
                type="button"
                title={t('moveDown')}
                aria-label={t('moveDown')}
                disabled={!tab.canMoveDown}
                onclick={() => move(tab.id, 'down')}
                data-testid="tab-down"
              >
                ↓
              </button>
              <button
                type="button"
                class="danger"
                title={t('removeTab')}
                aria-label={t('removeTab')}
                onclick={() => remove(tab.id)}
                data-testid="tab-remove"
              >
                ✕
              </button>
            </span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .title {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .title strong {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ghost {
    background: transparent;
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 4px 8px;
    font-size: 12px;
    cursor: pointer;
  }
  .note {
    font-size: 12px;
    color: var(--text-muted);
  }
  .error {
    font-size: 12px;
    color: var(--danger);
  }
  .tabs {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 420px;
    overflow-y: auto;
  }
  li {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 6px;
    border-radius: 6px;
  }
  li:hover {
    background: var(--surface-hover);
  }
  .group-bar {
    width: 3px;
    align-self: stretch;
    border-radius: 2px;
    flex-shrink: 0;
  }
  .info {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1;
  }
  .tab-title {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .meta {
    font-size: 11px;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .actions {
    display: flex;
    gap: 2px;
    flex-shrink: 0;
  }
  .actions button {
    width: 22px;
    height: 22px;
    border: none;
    border-radius: 4px;
    background: transparent;
    cursor: pointer;
  }
  .actions button:hover:not(:disabled) {
    background: var(--border);
  }
  .actions button:disabled {
    opacity: 0.3;
    cursor: default;
  }
  .actions .danger {
    color: var(--danger);
  }
</style>
