// Verifica #1824 giro 7: esplorazione di Solo questa volta, cartelle e app esterne.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

const ZOOM = 'zoommtg://zoom.us/join?confno=8123456789&pwd=abc';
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

const MIC = `<title>Chiamata</title><style>body{margin:0}</style>
<button id="b" style="position:fixed;left:0;top:0;width:300px;height:60px">Chiama</button><script>
  window.__esiti = [];
  window.chiedi = () => navigator.mediaDevices.getUserMedia({ audio: true }).then(
    (s) => { window.__esiti.push('concesso'); s.getTracks().forEach((t) => t.stop()); },
    (e) => window.__esiti.push('negato:' + e.name));
  document.getElementById('b').onclick = () => window.chiedi();
</script>`;

async function unaVolta(shell) {
  const barra = shell.locator('#permesso-bar');
  await expect(barra).toBeVisible({ timeout: 10_000 });
  const b = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(b).toBeEnabled({ timeout: 5000 });
  await b.click();
}

test('SPA: dopo Solo questa volta, un cambio di indirizzo nella stessa pagina (pushState) non richiede', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await openTab(testServer.html(MIC));
  await page.mouse.click(40, 30);
  await unaVolta(shell);
  await expect.poll(() => esitiDi(page), { timeout: 8000 }).toEqual(['concesso']);
  await page.evaluate(() => { history.pushState({}, '', location.pathname + '/stanza-42'); location.hash = 'x'; });
  await page.waitForTimeout(800);
  await page.mouse.click(40, 30);
  await page.waitForTimeout(2500);
  expect(await shell.locator('#permesso-bar').isVisible(), 'nessuna domanda nuova').toBe(false);
  expect(await esitiDi(page)).toEqual(['concesso', 'concesso']);
  const stato = await page.evaluate(() => navigator.permissions.query({ name: 'microphone' }).then((s) => s.state));
  expect(stato).toBe('granted');
});

test('dopo Solo questa volta un riquadro della pagina che cambia documento non azzera il sì della pagina', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const altro = testServer.html('<p>widget</p>');
  const page = await openTab(testServer.html(MIC + `<iframe id="f" src="${altro}" style="position:fixed;top:200px"></iframe>`));
  await page.mouse.click(40, 30);
  await unaVolta(shell);
  await expect.poll(() => esitiDi(page), { timeout: 8000 }).toEqual(['concesso']);
  await page.evaluate((u) => { document.getElementById('f').src = u + '?2'; }, altro);
  await page.waitForTimeout(1000);
  await page.mouse.click(40, 30);
  await page.waitForTimeout(2500);
  expect(await shell.locator('#permesso-bar').isVisible(), 'nessuna domanda nuova').toBe(false);
  expect(await esitiDi(page)).toEqual(['concesso', 'concesso']);
});

test('notifiche: Solo questa volta le dà alla pagina aperta', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await openTab(testServer.html(`<title>Posta</title><style>body{margin:0}</style>
<button id="b" style="position:fixed;left:0;top:0;width:300px;height:60px">Avvisami</button><script>
  window.__esiti = [];
  document.getElementById('b').onclick = () => Notification.requestPermission().then((x) => window.__esiti.push(x + '/' + Notification.permission));
</script>`));
  await page.mouse.click(40, 30);
  await unaVolta(shell);
  await expect.poll(() => esitiDi(page), { timeout: 8000 }).toEqual(['granted/granted']);
});

test('posizione: Solo questa volta la dà alla pagina aperta', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await openTab(testServer.html(`<title>Mappa</title><style>body{margin:0}</style>
<button id="b" style="position:fixed;left:0;top:0;width:300px;height:60px">Dove sono</button><script>
  window.__esiti = [];
  document.getElementById('b').onclick = () => navigator.geolocation.getCurrentPosition(() => window.__esiti.push('ok'), (e) => window.__esiti.push('err:' + e.code), { timeout: 4000 });
</script>`));
  await page.mouse.click(40, 30);
  await unaVolta(shell);
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).not.toEqual([]);
  const r = await esitiDi(page);
  expect(r[0], 'non negato (codice 1)').not.toBe('err:1');
  expect(await page.evaluate(() => navigator.permissions.query({ name: 'geolocation' }).then((s) => s.state))).toBe('granted');
});

test('tre clic veloci su «Partecipa» fanno una domanda sola', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await openTab(testServer.html(`<title>Riunione</title><style>body{margin:0}</style>
  <a id="z" href="${ZOOM}" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>`));
  await page.mouse.click(40, 30);
  await page.waitForTimeout(150);
  await page.mouse.click(40, 30);
  await page.waitForTimeout(150);
  await page.mouse.click(40, 30);
  await page.waitForTimeout(1500);
  await shell.screenshot({ path: 'tests/.shots/giro7-tre-clic.png' });
  await expect(shell.locator('#permesso-bar .permesso-riga')).toHaveCount(1);
  expect(await esterni(app)).toEqual([]);
});

test('Zoom non installato: Apri non resta muto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await app.evaluate(({ shell: s }) => { s.openExternal = async () => { throw new Error('Failed to open: nessuna applicazione'); }; });
  const page = await openTab(testServer.html(`<title>Riunione</title><style>body{margin:0}</style>
  <a id="z" href="${ZOOM}" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>`));
  await page.mouse.click(40, 30);
  await unaVolta(shell);
  await page.waitForTimeout(2500);
  await shell.screenshot({ path: 'tests/.shots/giro7-zoom-assente.png' });
  const finestre = [];
  for (const w of app.windows()) { try { finestre.push(await w.evaluate(() => document.body.innerText.slice(0, 400))); } catch (_) {} }
  expect(finestre.join('\n')).toMatch(/Zoom/);
});

test('Zoom aperto da Filo in una scheda nuova: chi chiede e cosa dice la striscia', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await shell.evaluate((u) => window.filoShell.tabs.open(u), ZOOM);
  await shell.waitForTimeout(2500);
  await shell.screenshot({ path: 'tests/.shots/giro7-zoom-da-filo.png' });
  const testo = await shell.locator('#permesso-bar').innerText().catch(() => '');
  console.log('STRISCIA:', JSON.stringify(testo));
  await expect(shell.locator('#permesso-bar')).toBeVisible();
});

async function trascina(page, dir) {
  const prima = (await esitiDi(page)).length;
  const s = await page.context().newCDPSession(page);
  const data = { items: [], files: [dir], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: 60, y: 60, data });
  await expect.poll(async () => (await esitiDi(page)).slice(prima), { timeout: 10_000 }).toEqual([expect.stringMatching(/^cartella:/)]);
  return (await esitiDi(page)).slice(prima)[0];
}

const CARTELLA = `<title>Carica foto</title>
<style>body{margin:0}#zona{position:fixed;inset:0}#carica{position:fixed;top:200px;left:200px;z-index:1}</style>
<div id="zona">trascina qui</div><button id="carica">Carica</button>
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
    const w = await f.createWritable(); await w.write('x'); await w.close();
    m('scritto:' + cartella.name);
  });
</script>`;

test('cartelle: il sì a una cartella copre una sua sottocartella data dopo, non la cartella che la contiene né una sorella col nome simile', async ({ shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const base = cartellaInCasa('filo-g7-');
  const A = join(base, 'foto');
  const sotto = join(A, 'estate');
  const simile = join(base, 'foto-vecchie');
  for (const d of [sotto, simile]) mkdirSync(d, { recursive: true });
  writeFileSync(join(sotto, 'a.jpg'), 'a');
  writeFileSync(join(simile, 'b.jpg'), 'b');
  const page = await openTab(testServer.html(CARTELLA));
  const barra = shell.locator('#permesso-bar');
  await trascina(page, A);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('foto', { timeout: 10_000 });
  const consenti = barra.getByRole('button', { name: 'Consenti', exact: true });
  await expect(consenti).toBeEnabled();
  await consenti.click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toContain('scritto:foto');
  // Sottocartella: già coperta.
  const q = await trascina(page, sotto);
  console.log('SOTTO query:', q);
  await page.locator('#carica').click();
  await page.waitForTimeout(2000);
  const domandaSotto = await barra.isVisible();
  console.log('SOTTO domanda:', domandaSotto, await esitiDi(page));
  if (domandaSotto) await barra.getByRole('button', { name: 'Non consentire', exact: true }).click();
  // Sorella col nome che comincia uguale: chiede.
  await trascina(page, simile);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('foto-vecchie', { timeout: 10_000 });
  expect(existsSync(join(simile, 'lasciato.txt'))).toBe(false);
  await barra.getByRole('button', { name: 'Non consentire', exact: true }).click();
  // La cartella che contiene la consentita: chiede.
  await trascina(page, base);
  await page.locator('#carica').click();
  await expect(barra).toBeVisible({ timeout: 10_000 });
  expect(existsSync(join(base, 'lasciato.txt'))).toBe(false);
  expect(domandaSotto, 'la sottocartella di una cartella consentita non chiede').toBe(false);
  expect(existsSync(join(sotto, 'lasciato.txt'))).toBe(true);
});

test('cartelle: Solo questa volta su una cartella, poi la pagina ricaricata chiede di nuovo', async ({ shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const A = join(cartellaInCasa('filo-g7b-'), 'esportazioni');
  mkdirSync(A, { recursive: true });
  const page = await openTab(testServer.html(CARTELLA));
  const barra = shell.locator('#permesso-bar');
  await trascina(page, A);
  await page.locator('#carica').click();
  await unaVolta(shell);
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toContain('scritto:esportazioni');
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await trascina(page, A);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('esportazioni', { timeout: 10_000 });
});
