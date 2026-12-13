<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { PRESET_COLORS } from '../domain/colors';
  import { filterWorkspaces, normalizeName } from '../domain/workspaces';
  import { t, tabCountLabel } from '../shared/i18n';
  import type { CreatePlacement, LauncherView, WorkspaceView } from '../shared/messages';
  import type { UiApi } from './api';
  import ManageWorkspaces from './ManageWorkspaces.svelte';
  import TabEditor from './TabEditor.svelte';
  import WorkspaceIcon from './WorkspaceIcon.svelte';

  interface Props {
    api: UiApi;
    /** `tab` = left-pinned launcher tab, `popup` = toolbar popup. */
    mode: 'tab' | 'popup';
    onClose: () => void;
    /** Called with every view loaded for this window. */
    onView?: (view: LauncherView) => void;
  }

  let { api, mode, onClose, onView }: Props = $props();

  let windowId = $state(-1);
  let view = $state<LauncherView | null>(null);
  let filter = $state('');
  let selected = $state(-1);
  let creating = $state(false);
  let newName = $state('');
  let createError = $state('');
  /** Tabs the current window would bring into the new workspace; set while asking. */
  let askImport = $state<number | null>(null);
  let error = $state('');
  let menuFor = $state<WorkspaceView | null>(null);
  let menuPos = $state({ top: 0, left: 0 });
  let colorOpen = $state(false);
  let confirmingDelete = $state(false);
  let editingId = $state<string | null>(null);
  let editValue = $state('');
  let tabsFor = $state<string | null>(null);
  let managing = $state(false);

  let root: HTMLElement | undefined = $state();
  let filterInput: HTMLInputElement | undefined = $state();
  let newNameInput: HTMLInputElement | undefined = $state();
  let importYesButton: HTMLButtonElement | undefined = $state();
  let renameInput: HTMLInputElement | undefined = $state();

  const importQuestion = (count: number): string =>
    count === 1 ? t('createImportQuestionOne') : t('createImportQuestion', String(count));

  const readOnly = $derived(view?.status === 'future-version');
  const visible = $derived(view ? filterWorkspaces(view.workspaces, filter) : []);

  async function run(task: () => Promise<unknown>): Promise<boolean> {
    try {
      await task();
      error = '';
      return true;
    } catch (e) {
      error = t('errorGeneric', e instanceof Error ? e.message : String(e));
      return false;
    }
  }

  async function refresh(): Promise<void> {
    await run(async () => {
      view = await api.call('view.get', { windowId });
    });
  }

  $effect(() => {
    if (view) onView?.(view);
  });

  export function focusFilter(): void {
    filterInput?.focus();
    filterInput?.select();
  }

  onMount(() => {
    let unsubscribe = () => {};
    void (async () => {
      windowId = await api.currentWindowId();
      unsubscribe = api.subscribe(() => void refresh());
      await refresh();
      focusFilter();
    })();
    return () => unsubscribe();
  });

  async function openWorkspace(ws: WorkspaceView): Promise<void> {
    if (editingId) return;
    closeMenu();
    const ok = await run(() =>
      api.call('workspace.open', { id: ws.id, windowId, fromLauncherTab: mode === 'tab' }),
    );
    if (ok && mode === 'popup') onClose();
  }

  function onFilterKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      selected = Math.min(selected + 1, visible.length - 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      selected = Math.max(selected - 1, 0);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = visible[selected] ?? visible[0];
      if (target) void openWorkspace(target);
    }
  }

  function toggleManage(): void {
    closeMenu();
    creating = false;
    askImport = null;
    managing = !managing;
    if (!managing) void tick().then(focusFilter);
  }

  async function toggleCreate(): Promise<void> {
    closeMenu();
    managing = false;
    creating = !creating;
    createError = '';
    askImport = null;
    if (creating) {
      await tick();
      newNameInput?.focus();
    }
  }

  async function submitCreate(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (!normalizeName(newName)) {
      createError = t('errorInvalidName');
      return;
    }
    // Read the window's tabs now: the view may be older than the last tab change.
    let count = 0;
    const fresh = await run(async () => {
      view = await api.call('view.get', { windowId });
      count = view.importableTabCount;
    });
    if (!fresh) return;
    if (count > 0) {
      askImport = count;
      await tick();
      importYesButton?.focus();
      return;
    }
    await createWorkspace('adopt');
  }

  async function createWorkspace(placement: CreatePlacement): Promise<void> {
    const ok = await run(() =>
      api.call('workspace.create', { name: newName, windowId, placement }),
    );
    if (ok) {
      creating = false;
      askImport = null;
      newName = '';
      createError = '';
    }
  }

  async function cancelImportQuestion(): Promise<void> {
    askImport = null;
    await tick();
    newNameInput?.focus();
  }

  function openMenu(event: MouseEvent, ws: WorkspaceView): void {
    event.stopPropagation();
    if (menuFor?.id === ws.id) {
      closeMenu();
      return;
    }
    const button = event.currentTarget as HTMLElement;
    const rect = button.getBoundingClientRect();
    const rootRect = root?.getBoundingClientRect() ?? { top: 0, left: 0, width: 340 };
    const menuWidth = 200;
    menuPos = {
      top: rect.bottom - rootRect.top + 4,
      left: Math.max(
        4,
        Math.min(rect.right - rootRect.left - menuWidth, rootRect.width - menuWidth - 4),
      ),
    };
    menuFor = ws;
    colorOpen = false;
    confirmingDelete = false;
  }

  function closeMenu(): void {
    menuFor = null;
    colorOpen = false;
    confirmingDelete = false;
  }

  async function startRename(): Promise<void> {
    if (!menuFor) return;
    editingId = menuFor.id;
    editValue = menuFor.name;
    closeMenu();
    await tick();
    renameInput?.focus();
    renameInput?.select();
  }

  async function commitRename(): Promise<void> {
    const id = editingId;
    if (!id) return;
    editingId = null;
    await run(() => api.call('workspace.rename', { id, name: editValue }));
  }

  function onRenameKeydown(event: KeyboardEvent): void {
    event.stopPropagation();
    if (event.key === 'Enter') void commitRename();
    if (event.key === 'Escape') {
      editingId = null;
      focusFilter();
    }
  }

  async function recolor(color: string, close = true): Promise<void> {
    if (!menuFor) return;
    const id = menuFor.id;
    await run(() => api.call('workspace.recolor', { id, color }));
    if (close) closeMenu();
  }

  async function openImporter(): Promise<void> {
    await run(() => api.call('import.open', { windowId }));
    if (mode === 'popup') onClose();
  }

  async function openSyncSettings(): Promise<void> {
    const ok = await run(() => api.call('settings.open', { windowId, section: 'sync' }));
    if (ok && mode === 'popup') onClose();
  }

  function openTabEditor(): void {
    if (!menuFor) return;
    tabsFor = menuFor.id;
    closeMenu();
  }

  async function closeWorkspace(): Promise<void> {
    if (!menuFor) return;
    const id = menuFor.id;
    closeMenu();
    await run(() => api.call('workspace.close', { id }));
  }

  function closeTabEditor(): void {
    tabsFor = null;
    void tick().then(focusFilter);
  }

  async function confirmDelete(): Promise<void> {
    if (!menuFor) return;
    const id = menuFor.id;
    closeMenu();
    await run(() => api.call('workspace.delete', { id }));
  }

  function onWindowKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    if (menuFor) closeMenu();
    else if (tabsFor) closeTabEditor();
    else if (managing) toggleManage();
    else if (askImport !== null) void cancelImportQuestion();
    else if (creating) creating = false;
    else onClose();
  }

  function onWindowClick(event: MouseEvent): void {
    if (!menuFor) return;
    // composedPath() is captured at dispatch time, so it still works when the clicked element
    // was removed from the DOM by the click itself (e.g. menu content swapped to a confirmation).
    const insideMenu = event
      .composedPath()
      .some(
        (node) =>
          node instanceof HTMLElement &&
          (node.hasAttribute('data-menu') || node.classList.contains('more')),
      );
    if (!insideMenu) closeMenu();
  }
</script>

<svelte:window onkeydown={onWindowKeydown} onclick={onWindowClick} />

<section class="launcher" bind:this={root} data-testid="launcher">
  <header>
    <h1>{t('launcherTitle')}</h1>
    <div class="header-actions">
      {#if !readOnly}
        <button
          class="ghost"
          class:active={managing}
          type="button"
          title={t('manageTitle')}
          aria-pressed={managing}
          onclick={toggleManage}
          data-testid="manage-workspaces"
        >
          {t('manage')}
        </button>
        <button
          class="ghost"
          type="button"
          title={t('importTitle')}
          onclick={openImporter}
          data-testid="import-windows"
        >
          {t('importButton')}
        </button>
        <button
          class="primary"
          type="button"
          aria-label={t('newWorkspaceAria')}
          onclick={toggleCreate}
          data-testid="new-workspace"
        >
          + {t('newWorkspace')}
        </button>
      {/if}
      {#if mode === 'tab'}
        <button
          class="ghost"
          type="button"
          aria-label={t('close')}
          title={t('close')}
          onclick={onClose}
          data-testid="close"
        >
          ✕
        </button>
      {/if}
    </div>
  </header>

  {#if readOnly}
    <p class="banner error" role="alert" data-testid="future-version">{t('errorFutureVersion')}</p>
  {/if}

  {#if view?.signInNeeded}
    <p class="banner notice" role="status" data-testid="sign-in-needed">
      <span>{t('syncPausedTitle')}</span>
      <button class="ghost" type="button" onclick={openSyncSettings} data-testid="open-sync">
        {t('syncPausedAction')}
      </button>
    </p>
  {/if}

  {#if tabsFor}
    <TabEditor {api} workspaceId={tabsFor} {windowId} onBack={closeTabEditor} />
  {:else if managing && view}
    {#if error}<p class="banner error" role="alert" data-testid="error">{error}</p>{/if}
    <ManageWorkspaces {api} {view} {run} onDone={toggleManage} />
  {:else}
    {#if creating && askImport !== null}
      <div class="import-question" role="group" data-testid="import-question">
        <p>{importQuestion(askImport)}</p>
        <div class="question-actions">
          <button
            class="primary"
            type="button"
            bind:this={importYesButton}
            onclick={() => createWorkspace('adopt')}
            data-testid="import-yes"
          >
            {t('createImportYes')}
          </button>
          <button
            class="ghost"
            type="button"
            onclick={() => createWorkspace('new-window')}
            data-testid="import-no"
          >
            {t('createImportNo')}
          </button>
          <button
            class="ghost"
            type="button"
            onclick={cancelImportQuestion}
            data-testid="import-cancel"
          >
            {t('cancel')}
          </button>
        </div>
      </div>
    {:else if creating}
      <form class="new-form" onsubmit={submitCreate}>
        <input
          bind:this={newNameInput}
          bind:value={newName}
          placeholder={t('newWorkspacePlaceholder')}
          aria-label={t('newWorkspacePlaceholder')}
          maxlength="100"
          data-testid="new-name"
        />
        <button class="primary" type="submit" data-testid="create">{t('create')}</button>
      </form>
      {#if createError}<p class="field-error" role="alert">{createError}</p>{/if}
    {/if}

    <input
      class="filter"
      bind:this={filterInput}
      bind:value={filter}
      oninput={() => (selected = -1)}
      onkeydown={onFilterKeydown}
      placeholder={t('filterPlaceholder')}
      aria-label={t('filterPlaceholder')}
      data-testid="filter"
    />

    {#if error}<p class="banner error" role="alert" data-testid="error">{error}</p>{/if}

    {#if view && view.workspaces.length === 0}
      <p class="empty" data-testid="empty">{t('emptyState')}</p>
    {:else if view && visible.length === 0}
      <p class="empty" data-testid="no-matches">{t('noMatches')}</p>
    {/if}

    <ul class="list" role="list">
      {#each visible as ws, index (ws.id)}
        <li
          class="row"
          class:current={ws.status === 'current'}
          class:selected={index === selected}
          class:menu-open={menuFor?.id === ws.id}
          data-testid="workspace-row"
          data-workspace-id={ws.id}
          data-status={ws.status}
        >
          {#if editingId === ws.id}
            <div class="main editing">
              <WorkspaceIcon name={ws.name} color={ws.color} icon={ws.icon} />
              <input
                class="rename"
                bind:this={renameInput}
                bind:value={editValue}
                onkeydown={onRenameKeydown}
                onblur={commitRename}
                maxlength="100"
                aria-label={t('rename')}
                data-testid="rename-input"
              />
            </div>
          {:else}
            <button
              class="main"
              type="button"
              onclick={() => openWorkspace(ws)}
              data-testid="open-workspace"
            >
              <WorkspaceIcon name={ws.name} color={ws.color} icon={ws.icon} />
              <span class="info">
                <span class="name" data-testid="workspace-name">{ws.name}</span>
                <span class="meta">{tabCountLabel(ws.tabCount)}</span>
              </span>
              {#if ws.status === 'current'}
                <span class="pill current" data-testid="pill-current">{t('statusCurrent')}</span>
              {:else if ws.status === 'open'}
                <span class="pill open" data-testid="pill-open">{t('statusOpen')}</span>
              {/if}
            </button>
            {#if ws.updateAvailable && !readOnly}
              <button
                class="apply"
                type="button"
                title={t('updateAvailable')}
                aria-label={`${t('updateAvailable')}: ${t('applyUpdate')}`}
                onclick={() => run(() => api.call('sync.applyPending', { id: ws.id }))}
                data-testid="apply-update"
              >
                {t('applyUpdate')}
              </button>
            {/if}
            {#if !readOnly}
              <button
                class="more"
                type="button"
                aria-label={t('moreOptions', ws.name)}
                aria-haspopup="menu"
                aria-expanded={menuFor?.id === ws.id}
                onclick={(e) => openMenu(e, ws)}
                data-testid="more"
              >
                •••
              </button>
            {/if}
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if mode === 'tab'}<p class="hint">{t('dismissHint')}</p>{/if}

  {#if menuFor}
    <div
      class="menu"
      role="menu"
      data-menu
      style:top={`${menuPos.top}px`}
      style:left={`${menuPos.left}px`}
      data-testid="menu"
    >
      {#if confirmingDelete}
        <p class="confirm-text">{t('deleteConfirm', menuFor.name)}</p>
        <div class="confirm-actions">
          <button
            class="ghost"
            type="button"
            onclick={() => (confirmingDelete = false)}
            data-testid="cancel-delete"
          >
            {t('cancel')}
          </button>
          <button
            class="danger-btn"
            type="button"
            onclick={confirmDelete}
            data-testid="confirm-delete"
          >
            {t('delete')}
          </button>
        </div>
      {:else}
        <button
          class="item"
          role="menuitem"
          type="button"
          onclick={startRename}
          data-testid="menu-rename"
        >
          {t('rename')}
        </button>
        <button
          class="item"
          role="menuitem"
          type="button"
          onclick={() => (colorOpen = !colorOpen)}
          data-testid="menu-color"
        >
          {t('selectColor')}
        </button>
        {#if colorOpen}
          <div class="colors">
            {#each PRESET_COLORS as color (color)}
              <button
                class="swatch"
                class:chosen={menuFor.color.toUpperCase() === color}
                type="button"
                style:background-color={color}
                aria-label={color}
                title={color}
                onclick={() => recolor(color)}
                data-testid="swatch"
              ></button>
            {/each}
          </div>
          <label class="custom">
            <span>{t('customColor')}</span>
            <input
              type="color"
              value={menuFor.color.toLowerCase()}
              oninput={(e) => recolor((e.currentTarget as HTMLInputElement).value, false)}
              onchange={closeMenu}
              data-testid="custom-color"
            />
          </label>
        {/if}
        <button
          class="item"
          role="menuitem"
          type="button"
          onclick={openTabEditor}
          data-testid="menu-edit-tabs"
        >
          {t('editTabs')}
        </button>
        {#if menuFor.status !== 'closed'}
          <button
            class="item"
            role="menuitem"
            type="button"
            onclick={closeWorkspace}
            data-testid="menu-close-workspace"
          >
            {t('closeWorkspace')}
          </button>
        {/if}
        <button
          class="item danger"
          role="menuitem"
          type="button"
          onclick={() => (confirmingDelete = true)}
          data-testid="menu-delete"
        >
          {t('delete')}
        </button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .launcher {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  h1 {
    font-size: 14px;
    font-weight: 600;
  }
  .header-actions {
    display: flex;
    gap: 6px;
  }
  .primary {
    background: var(--accent);
    color: var(--accent-text);
    border: none;
    border-radius: 6px;
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .ghost {
    background: transparent;
    border: 1px solid var(--border);
    color: var(--text-muted);
    border-radius: 6px;
    padding: 4px 8px;
    font-size: 12px;
    cursor: pointer;
  }
  .ghost:hover,
  .ghost.active {
    color: var(--text);
    background: var(--surface-hover);
  }
  .import-question {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  .import-question p {
    margin: 0;
  }
  .question-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .new-form {
    display: flex;
    gap: 6px;
  }
  .new-form input,
  .filter,
  .rename {
    flex: 1;
    width: 100%;
    padding: 7px 9px;
    border-radius: 6px;
    border: 1px solid var(--border);
    background: var(--bg);
    font-size: 12px;
    outline: none;
  }
  .new-form input:focus,
  .filter:focus,
  .rename:focus {
    border-color: var(--accent);
  }
  .banner.notice {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 6px;
    background: var(--danger-bg);
    color: var(--danger);
    font-size: 12px;
  }
  .banner.notice button {
    flex: none;
  }
  .field-error,
  .banner.error {
    color: var(--danger);
    font-size: 12px;
  }
  .empty {
    color: var(--text-muted);
    font-size: 12px;
    padding: 8px 4px;
  }
  .list {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 2px;
    max-height: 420px;
    overflow-y: auto;
  }
  .row {
    display: flex;
    align-items: center;
    border-radius: 8px;
  }
  .row:hover,
  .row.menu-open,
  .row.selected {
    background: var(--surface-hover);
  }
  .row.current {
    background: var(--surface-active);
  }
  .main {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 7px 8px;
    border: none;
    background: transparent;
    text-align: left;
    cursor: pointer;
    border-radius: 8px;
  }
  .main.editing {
    cursor: default;
  }
  .info {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1;
  }
  .name {
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .meta {
    font-size: 11px;
    color: var(--text-muted);
  }
  .pill {
    font-size: 10px;
    padding: 2px 7px;
    border-radius: 10px;
    font-weight: 600;
    flex-shrink: 0;
  }
  .pill.current {
    background: var(--current-bg);
    color: var(--current-text);
  }
  .pill.open {
    background: var(--open-bg);
    color: var(--accent);
  }
  .apply {
    font-size: 11px;
    font-weight: 600;
    padding: 2px 8px;
    margin-right: 4px;
    border-radius: 10px;
    border: 1px solid var(--accent);
    background: transparent;
    color: var(--accent);
    cursor: pointer;
    flex-shrink: 0;
  }
  .more {
    visibility: hidden;
    width: 26px;
    height: 26px;
    margin-right: 6px;
    border-radius: 6px;
    border: none;
    background: transparent;
    cursor: pointer;
    letter-spacing: 1px;
    flex-shrink: 0;
  }
  .row:hover .more,
  .row.menu-open .more,
  .more:focus-visible {
    visibility: visible;
  }
  .more:hover {
    background: var(--border);
  }
  .hint {
    font-size: 11px;
    color: var(--text-muted);
    text-align: center;
  }
  .menu {
    position: absolute;
    z-index: 10;
    width: 200px;
    background: var(--menu-bg);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 6px;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .item {
    width: 100%;
    padding: 7px 10px;
    border: none;
    border-radius: 6px;
    background: transparent;
    text-align: left;
    cursor: pointer;
  }
  .item:hover {
    background: var(--surface-hover);
  }
  .item.danger,
  .danger-btn {
    color: var(--danger);
  }
  .danger-btn {
    border: 1px solid var(--danger);
    background: transparent;
    border-radius: 6px;
    padding: 4px 8px;
    font-size: 12px;
    cursor: pointer;
  }
  .colors {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 6px;
    padding: 6px 8px;
  }
  .swatch {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: 2px solid transparent;
    cursor: pointer;
  }
  .swatch.chosen {
    border-color: var(--text);
  }
  .custom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11px;
    color: var(--text-muted);
    padding: 2px 8px 6px;
  }
  .custom input {
    width: 28px;
    height: 22px;
    border: none;
    background: transparent;
    cursor: pointer;
  }
  .confirm-text {
    padding: 6px 8px;
    font-size: 12px;
  }
  .confirm-actions {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
    padding: 0 6px 4px;
  }
</style>
