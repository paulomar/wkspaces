<script lang="ts">
  import { onMount } from 'svelte';
  import type { UiApi } from './api';
  import Launcher from './Launcher.svelte';
  import { applyTabIdentity } from './tab-identity';

  let { api }: { api: UiApi } = $props();
  let launcher: ReturnType<typeof Launcher> | undefined = $state();

  async function dismiss(): Promise<void> {
    const windowId = await api.currentWindowId();
    await api.call('launcher.dismiss', { windowId });
  }

  function onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) void dismiss();
  }

  onMount(() => {
    const onVisible = () => {
      if (!document.hidden) launcher?.focusFilter();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  });
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (Escape is handled by the launcher) -->
<div class="backdrop" onclick={onBackdropClick} data-testid="backdrop">
  <div class="card">
    <Launcher
      bind:this={launcher}
      {api}
      mode="tab"
      onClose={dismiss}
      onView={(view) => applyTabIdentity(document, view)}
    />
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    background: var(--backdrop);
    backdrop-filter: blur(2px);
    padding: 12px 0 0 12px;
  }
  .card {
    width: 350px;
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 14px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.4);
    animation: pop-in 0.12s ease-out;
  }
  @keyframes pop-in {
    from {
      opacity: 0;
      transform: translateY(-6px) scale(0.98);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
</style>
