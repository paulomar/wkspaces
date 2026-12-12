// POC: opens sample windows on a temporary profile and waits until the user closes the browser.
import { writeFileSync } from 'node:fs';
import { expect, test } from './support/fixtures';

test('demo', async ({ world }) => {
  test.setTimeout(0);
  const first = await world.firstWindowId();
  const options = await world.openExtensionPage('options.html', first);
  const samples: [string | null, string, string][] = [
    ['Trabalho', 'Relatorio-de-vendas', 'Planilha-de-metas'],
    ['Casa', 'Receitas', 'Lista-de-compras'],
    ['Estudos', 'Relatorio-de-vendas', 'Curso-de-SQL'],
    [null, 'Janela-sem-workspace', 'Outra-pagina'],
  ];
  for (const [i, [name, ...pages]] of samples.entries()) {
    const id = await world.sw.evaluate(
      async ([urls, n]) =>
        (await chrome.windows.create({
          url: urls,
          left: 80 + n * 60,
          top: 60 + n * 50,
          width: 1100,
          height: 750,
        }))!.id!,
      [pages.map((p) => world.url(p)), i] as const,
    );
    await expect.poll(() => world.webUrlsOf(id)).toHaveLength(2);
    if (!name) continue;
    const created = await world.command(options, 'workspace.create', { name, windowId: id });
    expect(created.ok).toBe(true);
    await world.command(options, 'workspace.setIcon', { id: created.data!.id, icon: 'glyph' });
  }
  await world.closeWindow(first);
  writeFileSync('poc/taskbar-helper/results/demo-ready', new Date().toISOString());
  await new Promise<void>((resolve) => world.context.once('close', () => resolve()));
});
