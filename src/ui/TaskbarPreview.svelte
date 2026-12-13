<script lang="ts">
  import { t } from '../shared/i18n';
  import WorkspaceIcon from './WorkspaceIcon.svelte';

  const SAMPLES = [
    {
      name: t('taskbarSampleWork'),
      page: t('taskbarSamplePage1'),
      color: '#0078D4',
      icon: 'glyph:s:work',
    },
    {
      name: t('taskbarSampleTravel'),
      page: t('taskbarSamplePage2'),
      color: '#CA5010',
      icon: 'glyph:s:plane',
    },
  ];
</script>

<!-- Two taskbar previews, with and without the app. -->
<div class="compare" role="img" aria-label={t('taskbarPreviewAlt')}>
  {#each [false, true] as named (named)}
    <div class="side" class:named aria-hidden="true">
      <span class="caption">{t(named ? 'taskbarAfter' : 'taskbarBefore')}</span>
      <div class="previews">
        {#each SAMPLES as sample (sample.name)}
          <div class="preview">
            <div class="title">
              {#if named}
                <WorkspaceIcon
                  icon={sample.icon}
                  color={sample.color}
                  name={sample.name}
                  size={14}
                />
                <span><b>{sample.name}</b> · {sample.page}</span>
              {:else}
                <span class="globe"></span>
                <span>{sample.page}</span>
              {/if}
            </div>
            <div class="sheet"><i></i><i></i><i></i></div>
          </div>
        {/each}
      </div>
    </div>
  {/each}
</div>

<style>
  .compare {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .side {
    min-width: 0;
    padding: 10px 12px 12px;
    border-radius: 10px;
    background: var(--surface-hover);
  }
  .side.named {
    background: var(--surface-active);
  }
  .caption {
    font-size: 12px;
    color: var(--text-muted);
  }
  .named .caption {
    color: var(--link);
    font-weight: 600;
  }
  .previews {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin-top: 6px;
  }
  .preview {
    min-width: 0;
    padding: 6px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg);
  }
  .title {
    display: flex;
    align-items: center;
    gap: 5px;
    height: 18px;
    font-size: 11px;
  }
  .title > span:last-child {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .globe {
    flex: none;
    width: 12px;
    height: 12px;
    border: 3px solid var(--text-muted);
    border-radius: 50%;
    opacity: 0.6;
  }
  .sheet {
    margin-top: 5px;
    padding: 7px;
    height: 44px;
    border-radius: 4px;
    background: var(--surface-hover);
  }
  .sheet i {
    display: block;
    height: 4px;
    margin-bottom: 6px;
    border-radius: 2px;
    background: var(--border);
  }
  .sheet i:nth-child(2) {
    width: 75%;
  }
  .sheet i:nth-child(3) {
    width: 50%;
  }
  @media (max-width: 560px) {
    .compare {
      grid-template-columns: 1fr;
    }
  }
</style>
