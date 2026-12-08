<script lang="ts">
  import { t, type MessageKey } from '../shared/i18n';

  let { onClose }: { onClose: () => void } = $props();

  const STEPS: MessageKey[] = [
    'importGuideStep1',
    'importGuideStep2',
    'importGuideStep3',
    'importGuideStep4',
    'importGuideStep5',
  ];
</script>

<main class="guide" data-testid="import-guide">
  <h1>{t('importGuideTitle')}</h1>
  <p>{t('importGuideIntro')}</p>
  <ol>
    {#each STEPS as step (step)}
      <li data-testid="import-guide-step">{t(step)}</li>
    {/each}
  </ol>
  <p class="note">{t('importGuideAnyWindow')}</p>
  <button class="primary" type="button" onclick={onClose} data-testid="import-guide-close">
    {t('importGuideDone')}
  </button>
</main>

<style>
  .guide {
    max-width: 640px;
    margin: 32px auto;
    padding: 0 20px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    align-items: flex-start;
  }
  h1 {
    font-size: 1.4rem;
    margin: 0;
  }
  p {
    margin: 0;
  }
  ol {
    margin: 0;
    padding-left: 22px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .note {
    color: var(--text-muted);
  }
  button {
    border: 1px solid var(--accent);
    background: var(--accent);
    color: var(--accent-text);
    border-radius: 6px;
    padding: 6px 14px;
    cursor: pointer;
  }
</style>
