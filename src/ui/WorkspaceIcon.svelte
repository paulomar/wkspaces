<script lang="ts">
  let { color }: { color: string } = $props();
</script>

<span class="icon" style:background-color={`${color}22`} aria-hidden="true">
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <rect x="3" y="4" width="12" height="16" rx="2.5" />
    <path d="M15 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2" />
    <path d="M19 8h1.5a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H19" />
  </svg>
</span>

<style>
  .icon {
    width: 26px;
    height: 26px;
    border-radius: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  svg {
    width: 18px;
    height: 18px;
  }
</style>
