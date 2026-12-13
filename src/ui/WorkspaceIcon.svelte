<script lang="ts">
  import { workspaceIconUrl } from '../shared/glyph';

  interface Props {
    name: string;
    color: string;
    /** Stored icon value (`domain/icons.ts`); null or absent = the app icon. */
    icon?: string | null;
    size?: number;
  }

  let { name, color, icon = null, size = 26 }: Props = $props();
  const src = $derived(workspaceIconUrl({ name, color, icon }));
</script>

<img
  class="icon"
  {src}
  width={size}
  height={size}
  alt=""
  aria-hidden="true"
  data-testid="workspace-icon"
/>

<style>
  .icon {
    flex-shrink: 0;
    display: inline-block;
  }
</style>
