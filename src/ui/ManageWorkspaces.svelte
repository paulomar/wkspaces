<script lang="ts">
  import { tick } from 'svelte';
  import type { WorkspaceSort } from '../domain/types';
  import { normalizeName } from '../domain/workspaces';
  import { t, type MessageKey } from '../shared/i18n';
  import type { LauncherView, WorkspaceView } from '../shared/messages';
  import type { UiApi } from './api';
  import IconPicker from './IconPicker.svelte';
  import WorkspaceIcon from './WorkspaceIcon.svelte';

  interface Props {
    api: UiApi;
    view: LauncherView;
    onDone: () => void;
    /** Runs a command, reporting failures in the launcher's error banner. */
    run: (task: () => Promise<unknown>) => Promise<boolean>;
  }

  let { api, view, onDone, run }: Props = $props();

  /** Select mode: checkboxes and bulk delete are shown only after clicking Select. */
  let selecting = $state(false);
  let selectedIds = $state<string[]>([]);
  let confirming = $state(false);
  let dragId = $state<string | null>(null);
  let dropId = $state<string | null>(null);
  /** Workspace whose icon picker is open (one at a time). */
  let pickerFor = $state<string | null>(null);
  let root: HTMLElement | undefined = $state();

  const SORTS: { value: WorkspaceSort; label: MessageKey }[] = [
    { value: 'manual', label: 'sortManual' },
    { value: 'name-asc', label: 'sortNameAsc' },
    { value: 'name-desc', label: 'sortNameDesc' },
  ];

  const items = $derived(view.workspaces);
  const sort = $derived(view.settings.workspaceSort);
  const manual = $derived(sort === 'manual');
  const selection = $derived(selectedIds.filter((id) => items.some((w) => w.id === id)));

  function toggle(id: string, checked: boolean): void {
    selectedIds = checked ? [...selectedIds, id] : selectedIds.filter((x) => x !== id);
    confirming = false;
  }

  async function move(id: string, beforeId: string | null, keepFocus = false): Promise<void> {
    const ok = await run(() => api.call('workspace.move', { id, beforeId }));
    if (ok && keepFocus) {
      // The list re-renders after the storage change: focus the moved row again.
      for (let i = 0; i < 20; i++) {
        await tick();
        await new Promise((resolve) => setTimeout(resolve, 10));
        const rowEl = root?.querySelector<HTMLElement>(`[data-manage-id="${id}"]`);
        if (rowEl) {
          rowEl.focus();
          if (document.activeElement === rowEl) return;
        }
      }
    }
  }

  function moveBy(index: number, delta: -1 | 1, keepFocus = false): void {
    const ws = items[index];
    if (!manual || !ws) return;
    if (delta === -1) {
      const before = items[index - 1];
      if (before) void move(ws.id, before.id, keepFocus);
    } else if (index < items.length - 1) {
      void move(ws.id, items[index + 2]?.id ?? null, keepFocus);
    }
  }

  function onRowKeydown(event: KeyboardEvent, index: number): void {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    moveBy(index, event.key === 'ArrowUp' ? -1 : 1, true);
  }

  function onDragStart(event: DragEvent, id: string): void {
    if (!manual) return;
    dragId = id;
    event.dataTransfer?.setData('text/plain', id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  function onDragOver(event: DragEvent, id: string): void {
    if (!dragId || dragId === id) return;
    event.preventDefault();
    dropId = id;
  }

  function onDrop(event: DragEvent, targetId: string): void {
    event.preventDefault();
    const id = dragId;
    dragId = null;
    dropId = null;
    if (!id || id === targetId) return;
    void move(id, dropBeforeId(id, targetId));
  }

  /** Dropping on a row takes its place: below it when dragging down, above it when dragging up. */
  function dropBeforeId(id: string, targetId: string): string | null {
    const from = items.findIndex((w) => w.id === id);
    const to = items.findIndex((w) => w.id === targetId);
    return from < to ? (items[to + 1]?.id ?? null) : targetId;
  }

  async function rename(ws: WorkspaceView, input: HTMLInputElement): Promise<void> {
    const name = normalizeName(input.value);
    if (!name) {
      input.value = ws.name;
      return;
    }
    if (name !== ws.name) await run(() => api.call('workspace.rename', { id: ws.id, name }));
  }

  function onNameKeydown(event: KeyboardEvent, ws: WorkspaceView): void {
    const input = event.currentTarget as HTMLInputElement;
    if (event.key === 'Enter') {
      event.preventDefault();
      input.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      input.value = ws.name;
      input.blur();
    }
  }

  function setIcon(id: string, icon: string | null): void {
    void run(() => api.call('workspace.setIcon', { id, icon }));
  }

  function closePicker(id: string): void {
    pickerFor = null;
    void tick().then(() =>
      root
        ?.querySelector<HTMLElement>(`[data-manage-id="${id}"] [data-testid="manage-icon"]`)
        ?.focus(),
    );
  }

  async function setSort(value: WorkspaceSort): Promise<void> {
    await run(() => api.call('settings.update', { workspaceSort: value }));
  }

  function startSelecting(): void {
    selecting = true;
    selectedIds = [];
    confirming = false;
  }

  function stopSelecting(): void {
    selecting = false;
    selectedIds = [];
    confirming = false;
  }

  /** Escape leaves select mode first (capture phase: before the launcher leaves Manage). */
  function onWindowKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !selecting || pickerFor) return;
    event.stopPropagation();
    stopSelecting();
  }

  async function deleteSelected(): Promise<void> {
    const ids = selection;
    confirming = false;
    const ok = await run(() => api.call('workspace.deleteMany', { ids }));
    if (ok) stopSelecting();
  }
</script>

<svelte:window onkeydowncapture={onWindowKeydown} />

<div class="manage" bind:this={root} data-testid="manage">
  <div class="toolbar">
    <label class="sort">
      <span>{t('sortLabel')}</span>
      <select
        value={sort}
        onchange={(e) => setSort((e.currentTarget as HTMLSelectElement).value as WorkspaceSort)}
        data-testid="manage-sort"
      >
        {#each SORTS as option (option.value)}
          <option value={option.value}>{t(option.label)}</option>
        {/each}
      </select>
    </label>
    {#if selecting}
      <button
        class="danger-btn"
        type="button"
        disabled={selection.length === 0}
        onclick={() => (confirming = true)}
        data-testid="manage-delete"
      >
        {t('deleteSelected', String(selection.length))}
      </button>
      <button type="button" onclick={stopSelecting} data-testid="manage-select-cancel">
        {t('manageSelectCancel')}
      </button>
    {:else}
      <button type="button" onclick={startSelecting} data-testid="manage-select-mode">
        {t('manageSelect')}
      </button>
    {/if}
    <button class="primary" type="button" onclick={onDone} data-testid="manage-done">
      {t('manageDone')}
    </button>
  </div>

  {#if !manual}<p class="hint" data-testid="manage-sorted-hint">{t('sortedHint')}</p>{/if}

  {#if confirming}
    <div class="confirm" role="alertdialog" data-testid="manage-confirm">
      <p>
        {selection.length === 1
          ? t('deleteManyConfirmOne')
          : t('deleteManyConfirm', String(selection.length))}
      </p>
      <div class="actions">
        <button
          class="ghost"
          type="button"
          onclick={() => (confirming = false)}
          data-testid="manage-confirm-cancel"
        >
          {t('cancel')}
        </button>
        <button
          class="danger-btn"
          type="button"
          onclick={deleteSelected}
          data-testid="manage-confirm-delete"
        >
          {t('delete')}
        </button>
      </div>
    </div>
  {/if}

  {#if items.length === 0}
    <p class="empty" data-testid="empty">{t('emptyState')}</p>
  {/if}

  <ul class="list" role="list">
    {#each items as ws, index (ws.id)}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <li
        class="row"
        class:drop-target={dropId === ws.id}
        class:dragging={dragId === ws.id}
        tabindex="0"
        aria-label={ws.name}
        onkeydown={(e) => onRowKeydown(e, index)}
        ondragover={(e) => onDragOver(e, ws.id)}
        ondragleave={() => dropId === ws.id && (dropId = null)}
        ondrop={(e) => onDrop(e, ws.id)}
        data-testid="manage-row"
        data-manage-id={ws.id}
        data-name={ws.name}
      >
        {#if selecting}
          <input
            type="checkbox"
            checked={selection.includes(ws.id)}
            onchange={(e) => toggle(ws.id, (e.currentTarget as HTMLInputElement).checked)}
            aria-label={t('selectWorkspace', ws.name)}
            data-testid="manage-select"
          />
        {/if}
        <span
          class="handle"
          class:disabled={!manual}
          draggable={manual}
          role="button"
          tabindex="-1"
          aria-label={t('dragHandle')}
          title={manual ? t('dragHandle') : t('sortedHint')}
          ondragstart={(e) => onDragStart(e, ws.id)}
          ondragend={() => ((dragId = null), (dropId = null))}
          data-testid="manage-handle"
        >
          ⋮⋮
        </span>
        <button
          class="icon-btn"
          type="button"
          aria-expanded={pickerFor === ws.id}
          aria-label={t('changeIcon', ws.name)}
          title={t('changeIcon', ws.name)}
          onclick={() => (pickerFor = pickerFor === ws.id ? null : ws.id)}
          data-testid="manage-icon"
        >
          <WorkspaceIcon name={ws.name} color={ws.color} icon={ws.icon} size={22} />
        </button>
        <input
          class="color"
          type="color"
          value={ws.color.toLowerCase()}
          onchange={(e) =>
            run(() =>
              api.call('workspace.recolor', {
                id: ws.id,
                color: (e.currentTarget as HTMLInputElement).value,
              }),
            )}
          aria-label={t('selectColor')}
          data-testid="manage-color"
        />
        <input
          class="name"
          value={ws.name}
          maxlength="100"
          onkeydown={(e) => onNameKeydown(e, ws)}
          onblur={(e) => rename(ws, e.currentTarget as HTMLInputElement)}
          aria-label={t('rename')}
          data-testid="manage-name"
        />
        <button
          class="arrow"
          type="button"
          disabled={!manual || index === 0}
          onclick={() => moveBy(index, -1)}
          aria-label={t('moveUp')}
          title={t('moveUp')}
          data-testid="manage-up"
        >
          ↑
        </button>
        <button
          class="arrow"
          type="button"
          disabled={!manual || index === items.length - 1}
          onclick={() => moveBy(index, 1)}
          aria-label={t('moveDown')}
          title={t('moveDown')}
          data-testid="manage-down"
        >
          ↓
        </button>
      </li>
      {#if pickerFor === ws.id}
        <li class="picker-row">
          <IconPicker
            name={ws.name}
            color={ws.color}
            icon={ws.icon}
            onPick={(icon) => setIcon(ws.id, icon)}
            onClose={() => closePicker(ws.id)}
          />
        </li>
      {/if}
    {/each}
  </ul>
</div>

<style>
  .manage {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .toolbar {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .sort {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-right: auto;
  }
  select,
  .name {
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg);
    color: var(--text);
    padding: 3px 6px;
  }
  .hint,
  .empty {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.85em;
  }
  .confirm {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px;
    border: 1px solid var(--danger);
    border-radius: 8px;
  }
  .confirm p {
    margin: 0;
  }
  .actions {
    display: flex;
    gap: 8px;
    justify-content: flex-end;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 6px;
    border-radius: 6px;
    border: 1px solid transparent;
  }
  .row:focus-visible {
    outline: 2px solid var(--accent);
  }
  .row.drop-target {
    border-color: var(--accent);
  }
  .row.dragging {
    opacity: 0.5;
  }
  .handle {
    cursor: grab;
    color: var(--text-muted);
    user-select: none;
    letter-spacing: -2px;
  }
  .handle.disabled {
    cursor: default;
    opacity: 0.3;
  }
  .color {
    width: 22px;
    height: 22px;
    padding: 0;
    border: none;
    background: none;
    cursor: pointer;
  }
  .name {
    flex: 1;
    min-width: 0;
  }
  button {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--text);
    border-radius: 6px;
    padding: 3px 8px;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .primary {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-text);
  }
  .danger-btn {
    border-color: var(--danger);
    color: var(--danger);
  }
  .arrow {
    padding: 2px 6px;
  }
  .icon-btn {
    padding: 1px;
    display: flex;
    align-items: center;
  }
  .picker-row {
    padding: 0 6px 6px;
  }
</style>
