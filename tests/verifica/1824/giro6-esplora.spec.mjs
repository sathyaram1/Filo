// Verifica #1824 giro 6: esplorazione larga dei tre punti del pacchetto.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

const ZOOM = 'zoommtg://zoom.us/join?confno=8123456789&pwd=abc';
const esterni = (app) => app.evaluate(() => globalThis.__esterni || []);
const esitiDi = (page) => page.evaluate(() => window.__esiti || []);

test.beforeEach(async ({ app, shell }) => {
  expect(shell).toBeTruthy();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  await app.evaluate(({ shell: s }) => {
    globalThis.__esterni = [];
    s.openExternal = async (u) => { globalThis.__esterni.push(String(u)); };
  });
});

const ricordate = (app) => app.evaluate(() => {
  const rq = process.mainModule.require;
  const P = rq(rq('node:path').join(process.cwd(), 'src/main/services/permessiPagine.js'));
  return P.righeRicordate();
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
    try { cartella = await e.dataTransfer.items[0].getAsFileSystemHandle(); m('cartella:' + cartella.name); } catch (err) { m('cartella:' + err.name); }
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

async function trascina(page, dir) {
  const prima = (await esitiDi(page)).length;
  const s = await page.context().newCDPSession(page);
  const data = { items: [], files: [dir], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: 60, y: 60, data });
  await expect.poll(async () => (await esitiDi(page)).length, { timeout: 10_000 }).toBe(prima + 1);
}

test('cartella: il sì a «esportazioni» non vale per la sorella «esportazioni2», vale per una sua sottocartella', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const barra = shell.locator('#permesso-bar');
  const casa = cartellaInCasa('filo-test-g6-');
  const a = join(casa, 'esportazioni');
  const sorella = join(casa, 'esportazioni2');
  const sotto = join(a, 'sotto');
  for (const d of [a, sorella, sotto]) mkdirSync(d, { recursive: true });
  writeFileSync(join(a, 'x.txt'), 'x');
  const page = await openTab(testServer.html(CARTELLA));
  await trascina(page, a);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('esportazioni', { timeout: 10_000 });
  const si = barra.getByRole('button', { name: 'Consenti', exact: true });
  await expect(si).toBeEnabled();
  await si.click();
  await expect.poll(() => existsSync(join(a, 'lasciato.txt')), { timeout: 10_000 }).toBe(true);
  console.log('RICORDATE', JSON.stringify(await ricordate(app)));
  await trascina(page, sorella);
  await page.locator('#carica').click();
  await page.waitForTimeout(1500);
  const sorellaChiede = await barra.isVisible();
  console.log('SORELLA chiede', sorellaChiede, 'scritta', existsSync(join(sorella, 'lasciato.txt')));
  expect(existsSync(join(sorella, 'lasciato.txt')), 'la cartella sorella col nome che comincia uguale non si modifica senza domanda').toBe(false);
  if (sorellaChiede) await barra.getByRole('button', { name: 'Non consentire', exact: true }).click();
  await expect(barra).toBeHidden();
  await trascina(page, sotto);
  await page.locator('#carica').click();
  await page.waitForTimeout(1500);
  console.log('SOTTO chiede', await barra.isVisible(), 'scritta', existsSync(join(sotto, 'lasciato.txt')), JSON.stringify(await esitiDi(page)));
});

const MIC = `<title>Chiamata</title><button id="b" style="position:fixed;left:0;top:0;width:200px;height:60px">mic</button><script>
  window.__esiti = [];
  document.getElementById('b').onclick = () => navigator.mediaDevices.getUserMedia({ audio: true }).then(
    (s) => { window.__esiti.push('concesso'); s.getTracks().forEach((t) => t.stop()); },
    (e) => window.__esiti.push('negato:' + e.name));
</script>`;

test('solo questa volta: dopo un cambio d\'indirizzo nella stessa pagina vale ancora, dopo indietro da un altro sito no', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const barra = shell.locator('#permesso-bar');
  const url = testServer.html(MIC);
  const page = await openTab(url);
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 10_000 });
  const una = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(una).toBeEnabled();
  await una.click();
  await expect.poll(() => esitiDi(page), { timeout: 8000 }).toEqual(['concesso']);
  const stato = await page.evaluate(async () => (await navigator.permissions.query({ name: 'microphone' })).state);
  console.log('QUERY dopo una volta', stato);
  await page.evaluate(() => history.pushState({}, '', '#dopo'));
  await page.mouse.click(40, 30);
  await page.waitForTimeout(1500);
  console.log('DOPO pushState', JSON.stringify(await esitiDi(page)), 'barra', await barra.isVisible());
  expect(await ricordate(app)).toEqual([]);
  await page.goto(testServer.html('<title>altro</title><p>altro</p>', { pubblico: true }));
  await page.goBack();
  await page.waitForLoadState('domcontentloaded');
  await page.mouse.click(40, 30);
  await page.waitForTimeout(1500);
  console.log('DOPO indietro', JSON.stringify(await esitiDi(page)), 'barra', await barra.isVisible());
  await expect(barra).toBeVisible();
});

const LINKS = `<title>Link</title><style>body{margin:0} a{display:block;height:40px}</style>
  <a id="up" href="ZOOMMTG://zoom.us/join?confno=1">maiuscole</a>
  <a id="sm" href="Search-MS:query=x&crumb=location:\\\\evil\\share">cerca</a>
  <a id="md" href="ms-msdt:/id PCWDiagnostic">msdt</a>
  <a id="unk" href="pippo-app:ciao">ignoto</a>
  <a id="tm" href="msteams://teams.microsoft.com/l/meetup-join/x">teams</a>
  <script>window.__esiti=[];</script>`;

test('app: maiuscole riconosciute come Zoom; search-ms/ms-msdt/ignoto mai aperti né chiesti; Teams chiede a parte', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const barra = shell.locator('#permesso-bar');
  let page = await openTab(testServer.html(LINKS));
  const tutti = ['sm', 'md', 'unk', 'up'];
  for (const id of tutti) {
    const p = await openTab(testServer.html(LINKS));
    const box = await p.locator('#' + id).boundingBox();
    await p.mouse.click(box.x + 5, box.y + 5);
    await p.waitForTimeout(1500);
    console.log('MOUSE', id, 'barra', await barra.isVisible(), (await barra.textContent().catch(() => '')).slice(0, 80), JSON.stringify(await esterni(app)));
    if (await barra.isVisible()) await barra.getByRole('button', { name: /Non aprire|Non consentire/ }).first().click();
    await expect(barra).toBeHidden();
  }
  for (const id of ['sm', 'md', 'unk']) {
    await page.locator('#' + id).click({ noWaitAfter: true, timeout: 5000 }).catch((e) => console.log('CLIC', id, String(e).slice(0, 80)));
    await page.waitForTimeout(1200);
    console.log(id, 'barra', await barra.isVisible());
    expect(await barra.isVisible(), id).toBe(false);
  }
  expect(await esterni(app)).toEqual([]);
  await page.locator('#up').click({ noWaitAfter: true, timeout: 5000 }).catch(() => {});
  await expect(barra).toBeVisible({ timeout: 8000 });
  console.log('UP oggetto', await barra.locator('.permesso-oggetto').textContent(), await barra.textContent());
  await page.waitForTimeout(800);
  await barra.getByRole('button', { name: 'Apri sempre', exact: true }).click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toHaveLength(1);
  await page.locator('#tm').click({ noWaitAfter: true, timeout: 5000 }).catch(() => {});
  await expect(barra).toBeVisible({ timeout: 8000 });
  console.log('TM', await barra.textContent());
  await shell.screenshot({ path: 'tests/.shots/g6-teams.png' });
});

test('app: dopo «Apri sempre», la pagina che lancia Zoom da sola senza clic non lo apre', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(`<title>R</title><style>body{margin:0}</style>
    <a id="z" href="${ZOOM}" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>
    <button id="auto" style="position:fixed;left:0;top:100px">dopo</button>
    <script>document.getElementById('auto').onclick = () => setTimeout(() => { location.href = '${ZOOM}&due=1'; }, 6000);</script>`));
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(800);
  await barra.getByRole('button', { name: 'Apri sempre', exact: true }).click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  // Lancio senza gesto: un timer da sé, molto dopo.
  await page.evaluate((z) => setTimeout(() => { location.href = z + '&auto=1'; }, 50), ZOOM);
  await page.waitForTimeout(2500);
  console.log('ESTERNI dopo auto', JSON.stringify(await esterni(app)));
  // Raffica: un clic che lancia dieci volte.
  await page.evaluate((z) => { document.getElementById('z').onclick = (e) => { e.preventDefault(); for (let i = 0; i < 10; i++) location.href = z + '&r=' + i; }; }, ZOOM);
  await page.mouse.click(40, 30);
  await page.waitForTimeout(2500);
  console.log('ESTERNI dopo raffica', JSON.stringify(await esterni(app)));
});

test('app: raffica di clic su Zoom senza scelta ricordata: quante righe', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(`<title>R</title><style>body{margin:0}</style>
    <a id="z" href="${ZOOM}" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>`));
  for (let i = 0; i < 4; i++) await page.mouse.click(40, 30);
  await page.waitForTimeout(1500);
  console.log('RIGHE', await barra.locator('.permesso-riga').count());
  await barra.locator('.permesso-riga').first().click({ button: 'right', position: { x: 40, y: 10 } });
  await page.waitForTimeout(1500);
  for (const w of app.windows()) {
    try {
      const t = await w.evaluate(() => document.body.innerText);
      if (/la domanda del sito/.test(t)) {
        const voci = await w.evaluate(() => [...document.querySelectorAll('button.item')].map((b) => b.getAttribute('aria-label') || b.textContent.trim()));
        console.log('MENU', JSON.stringify(t), JSON.stringify(voci));
        await w.screenshot({ path: 'tests/.shots/g6-menu-app.png' });
      }
    } catch (_) {}
  }
});

test('app: dalla barra degli indirizzi Zoom chiede; dal riquadro di un altro sito chiede col nome del riquadro', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  await openTab(testServer.html('<title>vuota</title><p>x</p>'));
  await shell.evaluate((z) => window.filoShell.tabs.open(z), ZOOM);
  await page_wait(shell);
  console.log('BARRA indirizzi', await barra.isVisible(), await barra.textContent().catch(() => ''));
  await expect(barra).toBeVisible({ timeout: 8000 });
});

async function page_wait(p) { await p.waitForTimeout(2000); }

test('gestisci i permessi di questo sito apre Sicurezza su quel sito', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(MIC));
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  let menu = null;
  await expect.poll(async () => {
    for (const w of app.windows()) {
      try { if (await w.evaluate(() => document.body.textContent.includes('Gestisci i permessi'))) { menu = w; return true; } } catch (_) {}
    }
    return false;
  }, { timeout: 8000 }).toBe(true);
  await menu.screenshot({ path: 'tests/.shots/g6-menu.png' }).catch(() => {});
  await menu.evaluate(() => [...document.querySelectorAll('button.item')]
    .find((b) => /Gestisci/.test(b.getAttribute('aria-label') || b.textContent)).click());
  await page.waitForTimeout(3000);
  for (const w of app.windows()) {
    if (/security/.test(w.url())) {
      console.log('SICUREZZA', w.url(), JSON.stringify((await w.evaluate(() => document.body.innerText)).slice(0, 1500)));
      await w.screenshot({ path: 'tests/.shots/g6-sicurezza.png' });
    }
  }
  await shell.screenshot({ path: 'tests/.shots/g6-shell.png' });
});
