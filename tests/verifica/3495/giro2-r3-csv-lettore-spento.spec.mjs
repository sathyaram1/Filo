// #3495 giro 2, r3 — con «Apri i fogli di calcolo in Filo» spento un CSV si apre come testo da ogni strada, come dice la preferenza.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const CSV = 'Voce;Euro\nPane;10\nLatte;20\n';
const spegni = (app) => app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ fogli: { inFilo: false } }));
const comeTesto = (app) => expect.poll(async () => {
  for (const w of app.windows()) {
    if (/Latte;20/.test(await w.locator('body').innerText().catch(() => ''))) return true;
  }
  return false;
}, { timeout: 15000, message: 'il CSV non si è aperto come testo' }).toBe(true);

test('r3 col lettore spento un CSV dato con «Apri con» si apre come testo', async ({ app }) => {
  const file = join(cartellaInCasa('filo-foglio-'), 'spese.csv');
  writeFileSync(file, CSV);
  await home(app);
  await spegni(app);
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  await comeTesto(app);
});

test('r3 col lettore spento un CSV aperto dai Download si apre come testo', async ({ app, openTab, testServer }) => {
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="spese.csv"' });
    res.end(CSV);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    await spegni(app);
    await app.evaluate(({ shell }) => { shell.openPath = async () => ''; });
    const sito = await testServer.openReady(openTab, `<!doctype html><body style="padding:40px"><a id="a" href="http://127.0.0.1:${server.address().port}/spese.csv">Spese</a></body>`);
    await sito.locator('#a').click();
    const d = await openTab('filo://downloads/');
    await d.getByRole('button', { name: 'Apri file' }).first().click();
    await comeTesto(app);
  } finally { server.close(); }
});
