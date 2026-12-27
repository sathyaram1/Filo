// Prova usa e getta: la stessa foto aperta dal computer, sul ramo e su main. Si toglie prima della consegna.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect } from './fixtures/electron.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';

test('la foto aperta dal computer', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const f = join(cartellaTemporanea('foto-'), 'razzo.jpg');
  copyFileSync(join(process.cwd(), 'tests/fixtures/marchi/foto-razzo.jpg'), f);
  const b64 = await app.evaluate(async ({ BrowserWindow }, url) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    t.openTab(url, { fileDelComputer: true });
    await new Promise((r) => setTimeout(r, 5000));
    const wc = t.tabs.find((x) => x.id === t.activeId).view.webContents;
    return (await wc.capturePage()).toPNG().toString('base64');
  }, pathToFileURL(f).href);
  expect(b64.length).toBeGreaterThan(1000);
  mkdirSync('tests/.shots', { recursive: true });
  writeFileSync('tests/.shots/confronto-foto.png', Buffer.from(b64, 'base64'));
});
