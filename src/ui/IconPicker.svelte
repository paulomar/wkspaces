<script lang="ts">
  import { onMount, tick } from 'svelte';
  import {
    ICON_CHARS,
    ICON_SYMBOLS,
    joinIcon,
    splitIcon,
    symbolGlyph,
    type IconStyle,
    type IconSymbol,
  } from '../domain/icons';
  import { t, type MessageKey } from '../shared/i18n';
  import WorkspaceIcon from './WorkspaceIcon.svelte';

  interface Props {
    name: string;
    color: string;
    /** Stored icon value; null = the app icon. */
    icon: string | null;
    /** Saves a new icon value (null = the app icon). */
    onPick: (icon: string | null) => void;
    onClose: () => void;
  }

  let { name, color, icon, onPick, onClose }: Props = $props();

  const COLUMNS = 10;
  let grid: HTMLElement | undefined = $state();
  let root: HTMLElement | undefined = $state();

  const STYLES: { style: IconStyle; label: MessageKey; hint: MessageKey }[] = [
    { style: 'app', label: 'iconStyleApp', hint: 'iconStyleAppHint' },
    { style: 'badge', label: 'iconStyleBadge', hint: 'iconStyleBadgeHint' },
    { style: 'glyph', label: 'iconStyleGlyph', hint: 'iconStyleGlyphHint' },
  ];

  const SYMBOL_LABELS: Record<IconSymbol, MessageKey> = {
    home: 'iconSymbolHome',
    work: 'iconSymbolWork',
    star: 'iconSymbolStar',
    heart: 'iconSymbolHeart',
    code: 'iconSymbolCode',
    music: 'iconSymbolMusic',
    book: 'iconSymbolBook',
    cart: 'iconSymbolCart',
    globe: 'iconSymbolGlobe',
    chat: 'iconSymbolChat',
    money: 'iconSymbolMoney',
    game: 'iconSymbolGame',
    camera: 'iconSymbolCamera',
    flask: 'iconSymbolFlask',
    plane: 'iconSymbolPlane',
    gear: 'iconSymbolGear',
  };

  const current = $derived(splitIcon(icon ?? undefined));

  /** Grid entries for the current style: Automatic, letters and digits, then symbols. */
  const options = $derived.by(() => {
    const style = current.style;
    if (style === 'app') return [];
    const list: { glyph: string | null; label: string }[] = [
      { glyph: null, label: t('iconAutomatic') },
      ...ICON_CHARS.map((c) => ({
        glyph: c,
        label: /[0-9]/.test(c) ? t('iconDigit', c) : t('iconLetter', c),
      })),
    ];
    if (style === 'glyph') {
      for (const s of ICON_SYMBOLS)
        list.push({ glyph: symbolGlyph(s), label: t(SYMBOL_LABELS[s]) });
    }
    return list.map((o) => ({ ...o, value: joinIcon(style, o.glyph) ?? null }));
  });

  /** Style switch keeps the glyph when the new style accepts it, otherwise Automatic. */
  function pickStyle(style: IconStyle): void {
    if (style === current.style) return;
    const kept = current.glyph === null ? undefined : joinIcon(style, current.glyph);
    onPick(kept ?? joinIcon(style, null) ?? null);
  }

  function onGridKeydown(event: KeyboardEvent): void {
    const moves: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -COLUMNS,
      ArrowDown: COLUMNS,
    };
    const delta = moves[event.key];
    if (delta === undefined || !grid) return;
    const buttons = [...grid.querySelectorAll<HTMLButtonElement>('button')];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    buttons[Math.min(buttons.length - 1, Math.max(0, index + delta))]?.focus();
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
  }

  onMount(() => {
    void tick().then(() =>
      root?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus(),
    );
  });
</script>

<div
  class="picker"
  role="dialog"
  aria-label={t('iconPickerTitle')}
  tabindex="-1"
  bind:this={root}
  onkeydown={onKeydown}
  data-testid="icon-picker"
>
  <div class="head">
    <strong>{t('iconPickerTitle')}</strong>
    <button class="ghost" type="button" onclick={onClose} data-testid="icon-picker-close">
      {t('close')}
    </button>
  </div>
  <div class="styles">
    {#each STYLES as option (option.style)}
      {@const preview =
        option.style === current.style
          ? icon
          : (joinIcon(option.style, current.glyph) ?? joinIcon(option.style, null) ?? null)}
      <button
        type="button"
        class="style"
        aria-pressed={current.style === option.style}
        onclick={() => pickStyle(option.style)}
        data-testid="icon-style-{option.style}"
      >
        <WorkspaceIcon {name} {color} icon={preview} size={24} />
        <span class="text">
          <span class="label">{t(option.label)}</span>
          <span class="hint">{t(option.hint)}</span>
        </span>
      </button>
    {/each}
  </div>
  {#if options.length > 0}
    <!-- svelte-ignore a11y_no_static_element_interactions (arrow keys move between the buttons) -->
    <div class="grid" bind:this={grid} onkeydown={onGridKeydown} data-testid="icon-grid">
      {#each options as option (option.value ?? 'app')}
        <button
          type="button"
          class="option"
          aria-pressed={option.value === icon}
          aria-label={option.label}
          title={option.label}
          onclick={() => onPick(option.value)}
          data-testid="icon-option"
          data-icon={option.value}
        >
          <WorkspaceIcon {name} {color} icon={option.value} size={22} />
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .picker {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg);
  }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .styles {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .style {
    display: flex;
    align-items: center;
    gap: 8px;
    text-align: left;
  }
  .text {
    display: flex;
    flex-direction: column;
  }
  .label {
    font-weight: 600;
  }
  .hint {
    color: var(--text-muted);
    font-size: 0.85em;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(10, minmax(0, 1fr));
    gap: 4px;
  }
  .option {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 3px;
  }
  button {
    border: 1px solid var(--border);
    background: transparent;
    color: var(--text);
    border-radius: 6px;
    padding: 4px 8px;
    cursor: pointer;
  }
  button[aria-pressed='true'] {
    border-color: var(--accent);
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }
</style>
