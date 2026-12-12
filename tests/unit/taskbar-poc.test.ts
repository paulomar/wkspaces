import { describe, expect, it } from 'vitest';
import { buildSnapshot } from '../../src/poc/taskbar';
import type { WorkspaceMap } from '../../src/domain/types';

const win = (id: number, extra: object = {}) =>
  ({
    id,
    focused: false,
    state: 'normal',
    left: -1920,
    top: 0,
    width: 800,
    height: 600,
    tabs: [
      { active: false, title: 'Other' },
      { active: true, title: `Page ${id}` },
    ],
    ...extra,
  }) as unknown as chrome.windows.Window;

const workspaces = {
  a: { id: 'a', name: 'Work', color: '#0078D4' },
  b: { id: 'b', name: 'Home', color: '#107C10', icon: 'glyph:7' },
} as unknown as WorkspaceMap;

describe('taskbar POC snapshot', () => {
  it('gives each bound window its workspace and leaves unbound windows without one', () => {
    const { windows } = buildSnapshot([win(1), win(2), win(3)], { 1: 'a', 2: 'b' }, workspaces);
    expect(windows.map((w) => w.workspace)).toEqual([
      { name: 'Work', color: '#0078D4', letter: null },
      { name: 'Home', color: '#107C10', letter: '7' },
      null,
    ]);
    expect(windows[0]).toMatchObject({
      title: 'Page 1',
      bounds: { left: -1920, top: 0, width: 800, height: 600 },
    });
  });

  it('treats a binding to a deleted workspace as unbound and tolerates missing tabs', () => {
    const { windows } = buildSnapshot([win(1, { tabs: undefined })], { 1: 'gone' }, workspaces);
    expect(windows[0]).toMatchObject({ workspace: null, title: '' });
  });
});
