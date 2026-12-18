// #586.1 (decisione owner D102) — la domanda di permesso ha tre risposte: Consenti, Solo questa volta, Non consentire.
// «Solo questa volta» vale per la pagina aperta in quella scheda; il tasto destro sulla domanda apre il suo riquadro.
// Regole: src/main/services/permessiPagine.js. Dispositivi finti: nessuna periferica vera coinvolta.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import { cartellaInCasa } from './helpers/percorsi.mjs';
import { tastoDestro, aspettaMenu, scegli, fotoDelMenu } from './helpers/menuLinguetta.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

const chiama = (vincoli) => `<title>Chiamata</title><p>chiamata</p><script>
  window.__esiti = [];
  navigator.mediaDevices.getUserMedia(${JSON.stringify(vincoli)}).then(
    (s) => { window.__esiti.push('concesso'); s.getTracks().forEach((t) => t.stop()); },
    (e) => window.__esiti.push('negato:' + e.name));
</script>`;
const MICROFONO = chiama({ audio: true });
const FOTOCAMERA = chiama({ video: true });

const esitiDi = (page) => page.evaluate(() => window.__esiti || []);
const statoPermesso = (page, nome) => page.evaluate((n) => navigator.permissions.query({ name: n }).then((s) => s.state), nome);
const attiva = (shell) => shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
const scelteDi = (shell, id) => shell.evaluate(async (i) => (await window.filoShell.tabs.permessi(i)).scelte, id);

// Il menu a comparsa è una finestra a sé: la si trova dal testo.
async function popupCon(app, testo) {
  let trovata = null;
  await expect.poll(async () => {
    for (const w of app.windows()) {
      try { if (await w.evaluate((t) => document.body.textContent.includes(t), testo)) { trovata = w; return true; } } catch (_) {}
    }
    return false;
  }, { timeout: 8000 }).toBe(true);
  return trovata;
}
const premi = (menu, nome) => menu.evaluate((n) => [...document.querySelectorAll('button.item')].find((b) => b.getAttribute('aria-label') === n || b.textContent.trim() === n).click(), nome);

// `shell` c'è perché la finestra esista già.
test.beforeEach(async ({ app, shell }) => {
  expect(shell).toBeTruthy();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
});

test('Solo questa volta dà il microfono alla pagina aperta, non si ricorda, e la pagina ricaricata o un\'altra scheda chiedono di nuovo', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const url = testServer.html(MICROFONO);
  const page = await openTab(url);
  await expect(barra).toBeVisible({ timeout: 10_000 });
  const unaVolta = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(barra.getByRole('button', { name: 'Consenti', exact: true })).toBeVisible();
  await expect(barra.getByRole('button', { name: 'Non consentire', exact: true })).toBeVisible();
  // Si arma come Consenti: un clic arrivato con la domanda appena comparsa non concede.
  await expect(unaVolta).toBeDisabled();
  await shell.screenshot({ path: 'tests/.shots/permesso-solo-questa-volta.png' });
  await expect(unaVolta).toBeEnabled();
  expect(await esitiDi(page), 'la pagina aspetta la risposta').toEqual([]);
  expect(await statoPermesso(page, 'microphone'), 'prima della risposta è da chiedere').toBe('prompt');
  await unaVolta.click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['concesso']);
  await expect(barra).toBeHidden();
  // #1824.1 — la pagina che chiede se ha già il microfono si sente dire sì, come in Chrome.
  expect(await statoPermesso(page, 'microphone')).toBe('granted');
  const id = await attiva(shell);
  expect(await scelteDi(shell, id), 'niente fra le scelte del sito').toEqual([]);

  await page.reload();
  await expect(barra).toBeVisible({ timeout: 10_000 });
  expect(await esitiDi(page), 'la pagina ricaricata aspetta di nuovo').toEqual([]);
  await barra.getByRole('button', { name: 'Non consentire', exact: true }).click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['negato:NotAllowedError']);

  // Il no ricordato vale per il sito; un «solo questa volta» dato in un'altra scheda non passa qui.
  const seconda = await openTab(testServer.html(FOTOCAMERA));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await expect(barra).toContainText('vuole usare la fotocamera');
  await expect(unaVolta).toBeEnabled();
  await unaVolta.click();
  await expect.poll(() => esitiDi(seconda), { timeout: 10_000 }).toEqual(['concesso']);
  expect(await statoPermesso(seconda, 'camera'), 'la fotocamera di questa volta si legge concessa').toBe('granted');
  const terza = await openTab(testServer.html(FOTOCAMERA));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  expect(await esitiDi(terza), 'un\'altra scheda dello stesso sito chiede').toEqual([]);
  expect(await statoPermesso(terza, 'camera'), 'nell\'altra scheda resta da chiedere').toBe('prompt');
});

test('il tasto destro sulla domanda apre il suo riquadro: Consenti solo questa volta, i permessi del sito, a cosa serve', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(MICROFONO));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await expect(barra.getByRole('button', { name: 'Solo questa volta', exact: true })).toBeEnabled();
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  const menu = await popupCon(app, 'Il microfono serve per');
  const voci = await menu.evaluate(() => [...document.querySelectorAll('button.item')].map((b) => b.getAttribute('aria-label') || b.textContent.trim()));
  expect(voci).toEqual(expect.arrayContaining(['Consenti solo questa volta', 'Gestisci i permessi di questo sito']));
  expect(await rigaIntera(menu, 'Il microfono serve per'), 'la spiegazione non resta tagliata sotto il bordo').toBe('intera');
  await menu.screenshot({ path: 'tests/.shots/permesso-tasto-destro.png' });
  await premi(menu, 'Consenti solo questa volta');
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['concesso']);
  await expect(barra).toBeHidden();
  expect(await scelteDi(shell, await attiva(shell))).toEqual([]);
});

// #2097 — dal tasto destro tutte le risposte dei pulsanti: anche il no, e il sì che si ricorda.
test('il tasto destro sulla domanda ha anche Non consentire e Consenti sempre, come i pulsanti', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(MICROFONO));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await expect(barra.getByRole('button', { name: 'Solo questa volta', exact: true })).toBeEnabled();
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  const menu = await popupCon(app, 'Il microfono serve per');
  const voci = await menu.evaluate(() => [...document.querySelectorAll('button.item')].map((b) => b.getAttribute('aria-label') || b.textContent.trim()));
  expect(voci).toEqual(expect.arrayContaining(['Consenti solo questa volta', 'Non consentire', 'Gestisci i permessi di questo sito']));
  await premi(menu, 'Non consentire');
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['negato:NotAllowedError']);
  await expect(barra).toBeHidden();
});

test('«Consenti sempre» dal tasto destro concede e si ricorda: la pagina ricaricata non chiede più', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(MICROFONO));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await expect(barra.getByRole('button', { name: 'Solo questa volta', exact: true })).toBeEnabled();
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  const menu = await popupCon(app, 'Il microfono serve per');
  // «Consenti sempre» ha lo stesso disegno di «Consenti solo questa volta»: sta fra le sue varianti, col tasto destro.
  await menu.evaluate(() => document.querySelector('[aria-label="Consenti solo questa volta"]')
    .dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
  let sub = null;
  await expect.poll(async () => {
    for (const w of app.windows()) {
      try {
        if (await w.evaluate(() => [...document.querySelectorAll('button.item')].some((b) => (b.getAttribute('aria-label') || b.textContent.trim()) === 'Consenti sempre'))) { sub = w; return true; }
      } catch (_) {}
    }
    return false;
  }, { timeout: 8000, message: 'le varianti hanno «Consenti sempre»' }).toBe(true);
  await premi(sub, 'Consenti sempre');
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['concesso']);
  await expect(barra).toBeHidden();
  await expect.poll(async () => (await scelteDi(shell, await attiva(shell))).length, { message: 'il sì sta fra le scelte del sito' }).toBeGreaterThan(0);
  await page.reload();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['concesso']);
  await expect(barra).toBeHidden();
});

test('la voce del tasto destro non concede mentre i pulsanti della striscia sono spenti dall\'armamento', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(MICROFONO));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  const menu = await popupCon(app, 'Il microfono serve per');
  // Un clic sulla striscia (una raffica) rispegne i sì per un secondo: la voce del menu in quel secondo non vale.
  const spento = await shell.evaluate(() => {
    const b = document.getElementById('permesso-bar');
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    return b.querySelector('.permesso-una-volta').disabled;
  });
  expect(spento).toBe(true);
  await premi(menu, 'Consenti solo questa volta');
  await page.waitForTimeout(2000);
  expect(await esitiDi(page)).toEqual([]);
  await expect(barra).toBeVisible();
  await barra.getByRole('button', { name: 'Solo questa volta', exact: true }).click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['concesso']);
});

test('due schede dello stesso sito chiedono insieme: Solo questa volta in una non risponde all\'altra', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const prima = await openTab(testServer.html(FOTOCAMERA));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  const idPrima = await attiva(shell);
  const seconda = await openTab(testServer.html(FOTOCAMERA));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  const unaVolta = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(unaVolta).toBeEnabled();
  await unaVolta.click();
  await expect.poll(() => esitiDi(seconda), { timeout: 10_000 }).toEqual(['concesso']);
  await prima.waitForTimeout(1500);
  expect(await esitiDi(prima), 'la prima scheda aspetta ancora la sua risposta').toEqual([]);
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), idPrima);
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await expect(barra).toContainText('vuole usare la fotocamera');
});

// File e cartelle (#1069.2 con #586.1): il sì di una volta vale per quell'oggetto e quella pagina. Il controllo di Chromium
// su file e cartelle arriva senza la scheda: queste prove aprono Filo per davvero, un controllo di logica non lo vede.
const CARICA = `<title>Carica foto</title>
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

// Il trascinamento vero del sistema, via DevTools; nella cartella personale perché Chromium nasconde ai siti le temporanee.
async function dai(page, percorso) {
  const prima = (await esitiDi(page)).length;
  const s = await page.context().newCDPSession(page);
  const data = { items: [], files: [percorso], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: 60, y: 60, data });
  await expect.poll(async () => (await esitiDi(page)).slice(prima), { timeout: 10_000 }).toEqual([`dato:${basename(percorso)}`]);
}

// La riga che dice a cosa serve il permesso sta tutta dentro il riquadro: niente tagliato sotto il bordo.
const rigaIntera = (menu, testo) => menu.evaluate((t) => {
  const el = [...document.querySelectorAll('body *')].find((e) => e.textContent.includes(t) && ![...e.children].some((c) => c.textContent.includes(t)));
  if (!el) return 'manca';
  const r = el.getBoundingClientRect();
  if (r.bottom > window.innerHeight + 0.5) return 'fuori dalla finestra';
  for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
    const s = getComputedStyle(a);
    if ((s.overflowY !== 'visible' || s.overflow !== 'visible') && r.bottom > a.getBoundingClientRect().bottom + 0.5) return 'tagliata';
  }
  return 'intera';
}, testo);

test('Solo questa volta su una cartella: il sito ci scrive, e la pagina ricaricata chiede di nuovo', async ({ shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const A = join(cartellaInCasa('filo-una-volta-'), 'esportazioni');
  mkdirSync(A, { recursive: true });
  const page = await openTab(testServer.html(CARICA));
  const barra = shell.locator('#permesso-bar');
  await dai(page, A);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('esportazioni', { timeout: 10_000 });
  const b = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(b).toBeEnabled();
  await b.click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['dato:esportazioni', 'scrittura:esportazioni:granted', 'scritto:esportazioni']);
  expect(readFileSync(join(A, 'lasciato.txt'), 'utf8')).toBe('scritto');
  expect(await scelteDi(shell, await attiva(shell)), 'niente fra le scelte del sito').toEqual([]);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await dai(page, A);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('esportazioni', { timeout: 10_000 });
});

test('Consenti solo questa volta dal tasto destro sulla domanda di una cartella: la spiegazione si legge intera, e il sito ci scrive', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const A = join(cartellaInCasa('filo-una-volta-'), 'esportazioni');
  mkdirSync(A, { recursive: true });
  const page = await openTab(testServer.html(CARICA));
  const barra = shell.locator('#permesso-bar');
  await dai(page, A);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('esportazioni', { timeout: 10_000 });
  await expect(barra.getByRole('button', { name: 'Solo questa volta', exact: true })).toBeEnabled();
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  const spiegazione = 'Il sito potrà creare, cambiare e cancellare file qui dentro';
  const menu = await popupCon(app, spiegazione);
  expect(await rigaIntera(menu, spiegazione)).toBe('intera');
  await premi(menu, 'Consenti solo questa volta');
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['dato:esportazioni', 'scrittura:esportazioni:granted', 'scritto:esportazioni']);
});

// #1824.1 — L'avviso dopo un no manda al tasto destro sulla scheda: lì la scelta su una cartella si vede e si toglie.
test('il sì su una cartella si vede nel tasto destro sulla scheda col suo nome, e toglierlo lo conferma e la fa richiedere', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const A = join(cartellaInCasa('filo-menu-scheda-'), 'esportazioni');
  mkdirSync(A, { recursive: true });
  const page = await openTab(testServer.html(CARICA));
  const barra = shell.locator('#permesso-bar');
  await dai(page, A);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('esportazioni', { timeout: 10_000 });
  const consenti = barra.getByRole('button', { name: 'Consenti', exact: true });
  await expect(consenti).toBeEnabled();
  await consenti.click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['dato:esportazioni', 'scrittura:esportazioni:granted', 'scritto:esportazioni']);
  const id = await attiva(shell);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Modifica di esportazioni: consentita' && x.hover === 'Togli'));
  await fotoDelMenu(app, 'tests/.shots/menu-scheda-cartella.png');
  await scegli(app, 'Modifica di esportazioni: consentita');
  await expect.poll(() => shell.evaluate(() => [...document.querySelectorAll('#shell-notifs > .shell-notif')]
    .filter((c) => c.dataset.closing !== '1' && c.textContent.includes('Modifica di esportazioni: scelta tolta')).length), { timeout: 6000 }).toBe(1);
  expect(await scelteDi(shell, id)).toEqual([]);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await dai(page, A);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto'), 'tolta, la cartella si richiede').toHaveText('esportazioni', { timeout: 10_000 });
});

test('Solo questa volta su un file singolo: il sito lo modifica', async ({ shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const F = join(cartellaInCasa('filo-una-volta-'), 'nota.txt');
  writeFileSync(F, 'prima');
  const page = await openTab(testServer.html(CARICA));
  const barra = shell.locator('#permesso-bar');
  await dai(page, F);
  await page.locator('#carica').click();
  await expect(barra.locator('.permesso-oggetto')).toHaveText('nota.txt', { timeout: 10_000 });
  const b = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(b).toBeEnabled();
  await b.click();
  await expect.poll(() => esitiDi(page), { timeout: 10_000 }).toEqual(['dato:nota.txt', 'scrittura:nota.txt:granted', 'scritto:nota.txt']);
  expect(readFileSync(F, 'utf8')).toBe('scritto');
});

test('«Gestisci i permessi di questo sito» apre Sicurezza sulle scelte di quel sito', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const prima = await openTab(testServer.html(MICROFONO));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await barra.getByRole('button', { name: 'Non consentire', exact: true }).click();
  await expect.poll(() => esitiDi(prima), { timeout: 10_000 }).toEqual(['negato:NotAllowedError']);

  await openTab(testServer.html(FOTOCAMERA));
  await expect(barra).toBeVisible({ timeout: 10_000 });
  await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
  const menu = await popupCon(app, 'La fotocamera serve per');
  await premi(menu, 'Gestisci i permessi di questo sito');
  let sicurezza = null;
  await expect.poll(() => {
    sicurezza = app.windows().find((w) => w.url().startsWith('filo://security/security.html'));
    return Boolean(sicurezza);
  }, { timeout: 10_000 }).toBe(true);
  const sue = sicurezza.locator('#sec-perm-list li.sec-perm-sito');
  await expect(sue).toHaveCount(1, { timeout: 10_000 });
  await expect(sue).toContainText('Microfono: negato');
  await expect(sue).toBeInViewport();
});
