// Verifica #1824 giro 4, r1: «Solo questa volta» su una cartella deve lasciar scrivere il sito in quella cartella, dalla
// striscia e dal tasto destro sulla domanda.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';

const CARTELLA = `<!doctype html><meta charset="utf-8"><title>Carica</title>
<style>body{margin:0}#zona{position:fixed;inset:0}#carica{position:fixed;top:200px;left:200px;z-index:1}</style>
<div id="zona">qui</div><button id="carica">Carica</button>
<script>
  window.__esiti = [];
  const m = (x) => window.__esiti.push(x);
  let cartella = null;
  const zona = document.getElementById('zona');
  zona.addEventListener('dragover', (e) => e.preventDefault());
  zona.addEventListener('drop', async (e) => {
    e.preventDefault();
    cartella = await e.dataTransfer.items[0].getAsFileSystemHandle();
    m('cartella');
  });
  document.getElementById('carica').addEventListener('click', async () => {
    const x = await cartella.requestPermission({ mode: 'readwrite' }).catch((err) => err.name);
    m('scrittura:' + x);
    if (x !== 'granted') return;
    const f = await cartella.getFileHandle('lasciato.txt', { create: true });
    const w = await f.createWritable();
    await w.write('cifrato');
    await w.close();
    m('scritto');
  });
</script>`;

const esitiDi = (page) => page.evaluate(() => window.__esiti || []);

test.beforeEach(async ({ app, shell }) => {
  expect(shell).toBeTruthy();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
});

// Il sito ha la cartella da leggere (trascinata, come col selettore) e chiede di scriverci: la striscia compare.
async function chiedeLaCartella(shell, openTab, testServer) {
  const dir = join(cartellaInCasa('filo-g4-'), 'esportazioni');
  mkdirSync(dir, { recursive: true });
  const page = await openTab(testServer.html(CARTELLA));
  const s = await page.context().newCDPSession(page);
  const data = { items: [], files: [dir], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: 60, y: 60, data });
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['cartella']);
  await page.locator('#carica').click();
  const barra = shell.locator('#permesso-bar');
  await expect(barra.locator('.permesso-oggetto')).toHaveText('esportazioni', { timeout: 10_000 });
  await expect(barra.getByRole('button', { name: 'Solo questa volta', exact: true })).toBeEnabled();
  return { page, dir, barra };
}

test('r1 «Solo questa volta» sulla striscia: il sito scrive nella cartella', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const { page, dir, barra } = await chiedeLaCartella(shell, openTab, testServer);
  await barra.getByRole('button', { name: 'Solo questa volta', exact: true }).click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['cartella', 'scrittura:granted', 'scritto']);
  expect(readFileSync(join(dir, 'lasciato.txt'), 'utf8')).toBe('cifrato');
});

test('r1 «Consenti solo questa volta» dal tasto destro sulla domanda: il sito scrive nella cartella', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const { page, dir, barra } = await chiedeLaCartella(shell, openTab, testServer);
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  let menu = null;
  await expect.poll(async () => {
    for (const w of app.windows()) {
      try { if (await w.evaluate(() => [...document.querySelectorAll('button.item')].some((b) => (b.getAttribute('aria-label') || '') === 'Consenti solo questa volta'))) { menu = w; return true; } } catch (_) {}
    }
    return false;
  }, { timeout: 8000 }).toBe(true);
  await menu.evaluate(() => [...document.querySelectorAll('button.item')].find((b) => b.getAttribute('aria-label') === 'Consenti solo questa volta').click());
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['cartella', 'scrittura:granted', 'scritto']);
  expect(readFileSync(join(dir, 'lasciato.txt'), 'utf8')).toBe('cifrato');
});
