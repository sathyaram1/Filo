// #3494: con «Aprili in Filo» spento, un documento raggiunto da un collegamento va al programma del computer.
import { pathToFileURL } from 'node:url';
import { test, expect, docx, riga, lancia, join, writeFileSync, cartellaTemporanea } from './comune.mjs';
import { aspettaFinestra } from '../../fixtures/electron.mjs';

test('r9 spento, un collegamento a un Word lo apre col suo programma', async ({ app }) => {
  const dir = cartellaTemporanea('filo-documento-');
  const word = join(dir, 'contratto.docx');
  writeFileSync(word, docx(riga('Contratto')));
  writeFileSync(join(dir, 'indice.html'), '<!doctype html><title>Indice</title><a id="a" href="contratto.docx">Il contratto</a>');
  await app.evaluate(async ({ shell }) => {
    globalThis.__fuori = [];
    shell.openPath = async (p) => { globalThis.__fuori.push(p); return ''; };
    await globalThis.SN_STORAGE.updateSettings({ documenti: { apriQui: false } });
  });
  await lancia(app, join(dir, 'indice.html'));
  const pagina = await aspettaFinestra(app, (w) => w.url().startsWith(pathToFileURL(dir).href), 'la pagina non si è aperta');
  await pagina.locator('#a').click();
  await expect.poll(() => app.evaluate(() => globalThis.__fuori.length)).toBe(1);
  expect(app.windows().filter((w) => w.url().startsWith('filo://documento/'))).toHaveLength(0);
});
