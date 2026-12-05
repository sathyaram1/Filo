// Verifica #1824 giro 4, esplorazione: sottocartelle, cartelle sorelle, «Solo questa volta» su cartelle e app, navigazione
// nella stessa pagina.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

const esitiDi = (page) => page.evaluate(() => window.__esiti || []);
const esterni = (app) => app.evaluate(() => globalThis.__esterni || []);

test.beforeEach(async ({ app, shell }) => {
  expect(shell).toBeTruthy();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  await app.evaluate(({ shell: s }) => {
    globalThis.__esterni = [];
    s.openExternal = async (u) => { globalThis.__esterni.push(String(u)); };
  });
});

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
    try {
      cartella = await e.dataTransfer.items[0].getAsFileSystemHandle();
      m('cartella:' + cartella.name + ':' + (await cartella.queryPermission({ mode: 'readwrite' })));
    } catch (err) { m('cartella:' + err.name); }
  });
  document.getElementById('carica').addEventListener('click', async () => {
    const x = await cartella.requestPermission({ mode: 'readwrite' }).catch((err) => err.name);
    m('scrittura:' + cartella.name + ':' + x);
    if (x !== 'granted') return;
    const f = await cartella.getFileHandle('lasciato.txt', { create: true });
    const w = await f.createWritable();
    await w.write('cifrato');
    await w.close();
    m('scritto:' + cartella.name);
  });
</script>`;

async function trascina(pagina, dir) {
  mkdirSync(dir, { recursive: true });
  const prima = (await esitiDi(pagina)).length;
  const s = await pagina.context().newCDPSession(pagina);
  const data = { items: [], files: [dir], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: 60, y: 60, data });
  await expect.poll(async () => (await esitiDi(pagina)).length, { timeout: 10_000 }).toBe(prima + 1);
}

test('sottocartella di una cartella consentita: si scrive senza domanda', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const casa = cartellaInCasa('filo-g4-');
  const madre = join(casa, 'esportazioni');
  const figlia = join(madre, 'sotto');
  mkdirSync(figlia, { recursive: true });
  const page = await openTab(testServer.html(CARTELLA));
  await trascina(page, madre);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('esportazioni', { timeout: 10_000 });
  const si = barra.getByRole('button', { name: 'Consenti', exact: true });
  await expect(si).toBeEnabled();
  await si.click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toContain('scritto:esportazioni');
  await trascina(page, figlia);
  await page.locator('#carica').click();
  await page.waitForTimeout(1500);
  const visibile = await barra.isVisible();
  console.log('SOTTO esiti', JSON.stringify(await esitiDi(page)), 'barra', visibile, visibile ? await barra.textContent() : '');
  expect(await esitiDi(page)).toContain('scritto:sotto');
});

test('cartella sorella col nome che comincia come quella consentita: chiede', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const casa = cartellaInCasa('filo-g4-');
  const a = join(casa, 'esportazioni');
  const b = join(casa, 'esportazioni-vecchie');
  const page = await openTab(testServer.html(CARTELLA));
  await trascina(page, a);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('esportazioni', { timeout: 10_000 });
  await expect(barra.getByRole('button', { name: 'Consenti', exact: true })).toBeEnabled();
  await barra.getByRole('button', { name: 'Consenti', exact: true }).click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toContain('scritto:esportazioni');
  await trascina(page, b);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('esportazioni-vecchie', { timeout: 10_000 });
  expect(existsSync(join(b, 'lasciato.txt'))).toBe(false);
});

test('Solo questa volta su una cartella: scrive, e ricaricata la pagina chiede di nuovo', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const casa = cartellaInCasa('filo-g4-');
  const a = join(casa, 'esportazioni');
  const page = await openTab(testServer.html(CARTELLA));
  await trascina(page, a);
  await page.locator('#carica').click();
  const una = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(una).toBeEnabled({ timeout: 10_000 });
  await una.click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toContain('scritto:esportazioni');
  expect(readFileSync(join(a, 'lasciato.txt'), 'utf8')).toBe('cifrato');
  await page.reload();
  await trascina(page, a);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('esportazioni', { timeout: 10_000 });
});

test('Solo questa volta sul microfono resta dopo un cambio di ancora nella stessa pagina', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(`<title>Chiamata</title><p>x</p><script>
    window.__esiti = [];
    window.chiedi = () => navigator.mediaDevices.getUserMedia({ audio: true }).then(
      (s) => { window.__esiti.push('concesso'); s.getTracks().forEach((t) => t.stop()); },
      (e) => window.__esiti.push('negato:' + e.name));
    chiedi();
  </script>`));
  const una = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(una).toBeEnabled({ timeout: 10_000 });
  await una.click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['concesso']);
  await page.evaluate(() => { location.hash = '#stanza2'; history.pushState({}, '', '?p=2'); });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.chiedi());
  await page.waitForTimeout(1500);
  console.log('ANCORA esiti', JSON.stringify(await esitiDi(page)), 'barra', await barra.isVisible());
  expect(await esitiDi(page)).toEqual(['concesso', 'concesso']);
});

test('Solo questa volta su Zoom non vale in un\'altra scheda dello stesso sito', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const ZOOM = 'zoommtg://zoom.us/join?confno=8123456789';
  const PAG = `<title>Riunione</title><style>body{margin:0}</style>
    <a href="${ZOOM}" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>`;
  const page = await openTab(testServer.html(PAG));
  await page.mouse.click(40, 30);
  const una = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(una).toBeEnabled({ timeout: 8000 });
  await una.click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  const seconda = await openTab(testServer.html(PAG));
  await seconda.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  expect(await esterni(app)).toEqual([ZOOM]);
});
