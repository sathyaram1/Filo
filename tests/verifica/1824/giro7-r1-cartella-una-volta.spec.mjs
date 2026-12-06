// Verifica #1824 giro 7, rilievo 1: «Solo questa volta» su una cartella o un file dà il sì alla pagina che lo chiede,
// dal pulsante della striscia e dalla voce del tasto destro sulla domanda; la pagina ricaricata chiede di nuovo.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';

const esitiDi = (page) => page.evaluate(() => window.__esiti || []);

test.beforeEach(async ({ app, shell }) => {
  expect(shell).toBeTruthy();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
});

const PAGINA = `<title>Carica foto</title>
<style>body{margin:0}#zona{position:fixed;inset:0}#carica{position:fixed;top:200px;left:200px;z-index:1}</style>
<div id="zona">trascina qui</div><button id="carica">Carica</button>
<script>
  window.__esiti = [];
  const m = (x) => window.__esiti.push(x);
  let h = null;
  const zona = document.getElementById('zona');
  zona.addEventListener('dragover', (e) => e.preventDefault());
  zona.addEventListener('drop', async (e) => {
    e.preventDefault();
    try { h = await e.dataTransfer.items[0].getAsFileSystemHandle(); m('dato:' + h.name); } catch (err) { m('dato:' + err.name); }
  });
  document.getElementById('carica').addEventListener('click', async () => {
    const x = await h.requestPermission({ mode: 'readwrite' }).catch((err) => err.name);
    m('scrittura:' + h.name + ':' + x);
    if (x !== 'granted') return;
    const f = h.kind === 'directory' ? await h.getFileHandle('lasciato.txt', { create: true }) : h;
    const w = await f.createWritable(); await w.write('scritto'); await w.close();
    m('scritto:' + h.name);
  });
</script>`;

async function trascina(page, percorso) {
  const prima = (await esitiDi(page)).length;
  const s = await page.context().newCDPSession(page);
  const data = { items: [], files: [percorso], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: 60, y: 60, data });
  await expect.poll(async () => (await esitiDi(page)).slice(prima), { timeout: 10_000 }).toEqual([expect.stringMatching(/^dato:/)]);
}

async function popupCon(app, testo) {
  const fine = Date.now() + 8000;
  while (Date.now() < fine) {
    for (const w of app.windows()) {
      try { if (await w.evaluate((t) => document.body.textContent.includes(t), testo)) return w; } catch (_) {}
    }
  }
  throw new Error(`nessun menu con «${testo}»`);
}

test('r1 Solo questa volta dalla striscia su una cartella: il sito ci scrive, e ricaricata la pagina chiede di nuovo', async ({ shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const A = join(cartellaInCasa('filo-g7r1-'), 'esportazioni');
  mkdirSync(A, { recursive: true });
  const page = await openTab(testServer.html(PAGINA));
  const barra = shell.locator('#permesso-bar');
  await trascina(page, A);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('esportazioni', { timeout: 10_000 });
  const b = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(b).toBeEnabled({ timeout: 5000 });
  await b.click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['dato:esportazioni', 'scrittura:esportazioni:granted', 'scritto:esportazioni']);
  expect(readFileSync(join(A, 'lasciato.txt'), 'utf8')).toBe('scritto');
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await trascina(page, A);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('esportazioni', { timeout: 10_000 });
});

test('r1 Consenti solo questa volta dal tasto destro sulla domanda di una cartella: il sito ci scrive', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const A = join(cartellaInCasa('filo-g7r1b-'), 'esportazioni');
  mkdirSync(A, { recursive: true });
  const page = await openTab(testServer.html(PAGINA));
  const barra = shell.locator('#permesso-bar');
  await trascina(page, A);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('esportazioni', { timeout: 10_000 });
  await expect(barra.getByRole('button', { name: 'Solo questa volta', exact: true })).toBeEnabled({ timeout: 5000 });
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  const menu = await popupCon(app, 'Consenti solo questa volta');
  await menu.evaluate(() => [...document.querySelectorAll('button.item')]
    .find((x) => (x.getAttribute('aria-label') || x.textContent.trim()) === 'Consenti solo questa volta').click());
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['dato:esportazioni', 'scrittura:esportazioni:granted', 'scritto:esportazioni']);
});

test('r1 Solo questa volta su un file singolo: il sito lo modifica', async ({ shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const F = join(cartellaInCasa('filo-g7r1c-'), 'nota.txt');
  writeFileSync(F, 'prima');
  const page = await openTab(testServer.html(PAGINA));
  const barra = shell.locator('#permesso-bar');
  await trascina(page, F);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('nota.txt', { timeout: 10_000 });
  const b = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(b).toBeEnabled({ timeout: 5000 });
  await b.click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['dato:nota.txt', 'scrittura:nota.txt:granted', 'scritto:nota.txt']);
  expect(readFileSync(F, 'utf8')).toBe('scritto');
});
