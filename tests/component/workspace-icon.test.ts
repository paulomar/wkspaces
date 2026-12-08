import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import WorkspaceIcon from '../../src/ui/WorkspaceIcon.svelte';

const svgOf = () =>
  decodeURIComponent(screen.getByTestId('workspace-icon').getAttribute('src') ?? '');

describe('WorkspaceIcon', () => {
  it('renders the app icon by default', () => {
    render(WorkspaceIcon, { props: { name: 'Work', color: '#107C10' } });
    expect(svgOf()).toContain('#107C10');
    expect(svgOf()).not.toContain('<text');
    expect(screen.getByTestId('workspace-icon').getAttribute('width')).toBe('26');
  });

  it('renders a badge, a replacement letter and a symbol', () => {
    render(WorkspaceIcon, { props: { name: 'Música', color: '#881798', icon: 'badge', size: 16 } });
    expect(svgOf()).toContain('<circle');
    expect(svgOf()).toContain('>M</text>');
  });

  it('renders a replacement symbol', () => {
    render(WorkspaceIcon, { props: { name: 'Travel', color: '#008272', icon: 'glyph:s:plane' } });
    expect(svgOf()).toContain('<path');
    expect(svgOf()).not.toContain('<text');
  });
});
