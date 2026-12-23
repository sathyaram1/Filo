// #482.1 (decisione owner D-22) — un collegamento a un'app dell'elenco (Zoom, Teams…) cliccato su una pagina chiede
// «<sito> vuole aprire Zoom» nella striscia dei permessi, e al sì Filo lo dà al sistema. I gestori di sistema usati negli
// attacchi restano fermati con l'avviso; la pagina che lancia l'app da sola resta muta. Regole: src/shared/appEsterne.js.

import { test, expect } from './fixtures/electron.mjs';
import { tastoDestro, aspettaMenu, aspettaGriglia, scegli, fotoDelMenu } from './helpers/menuLinguetta.mjs';

const esterni = (app) => app.evaluate(() => globalThis.__esterni || []);
const intercettaEsterni = (app) => app.evaluate(({ shell }) => {
  globalThis.__esterni = [];
  shell.openExternal = async (u) => { globalThis.__esterni.push(String(u)); };
});
const nelModello = (shell, testo) => shell.evaluate((t) => [...document.querySelectorAll('#shell-notifs > .shell-notif')]
  .filter((c) => c.dataset.closing !== '1' && c.textContent.includes(t)).length, testo);

// Il testo al passaggio di una voce del menu in vista ('' se la voce si legge intera).
const titoloDellaVoce = (app, testo) => app.evaluate(({ BrowserWindow }, t) => {
  const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
  return m ? m.webContents.executeJavaScript(`(() => { const e = [...document.querySelectorAll('.item')].find((x) => x.textContent.includes(${JSON.stringify(t)})); return e ? e.title : null; })()`) : null;
}, testo);

const ZOOM = 'zoommtg://zoom.us/join?confno=8123456789&pwd=abc';
const PAGINA = `<title>Riunione</title><style>body{margin:0}</style>
  <a id="z" href="${ZOOM}" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>
  <a id="s" href="SEARCH-MS:query=fattura" style="position:fixed;left:0;top:100px;width:300px;height:60px;display:block">Cerca</a>`;

test.beforeEach(async ({ app, shell }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  await intercettaEsterni(app);
  expect(shell).toBeTruthy();
});

test('un clic su «Partecipa» a Zoom chiede col nome dell\'app; Solo questa volta lo apre e vale per la pagina, Non aprire no', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(PAGINA));
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await expect(barra.locator('.permesso-cosa')).toHaveText('vuole aprire');
  await expect(barra.locator('.permesso-oggetto')).toHaveText('Zoom');
  await expect(barra).toContainText('127.0.0.1');
  const unaVolta = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(barra.getByRole('button', { name: 'Apri sempre', exact: true })).toBeVisible();
  await expect(barra.getByRole('button', { name: 'Non aprire', exact: true })).toBeVisible();
  expect(await esterni(app), 'niente si apre prima della risposta').toEqual([]);
  await shell.screenshot({ path: 'tests/.shots/app-esterne-domanda.png' });
  await expect(unaVolta).toBeEnabled();
  await unaVolta.click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  await expect(barra).toBeHidden();

  // La stessa pagina: il sì di questa volta vale ancora.
  await page.mouse.click(40, 30);
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM, ZOOM]);
  await expect(barra).toBeHidden();

  // Ricaricata, la pagina chiede di nuovo; Non aprire non apre, e il no ricordato lo dice al clic dopo.
  await page.reload();
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await barra.getByRole('button', { name: 'Non aprire', exact: true }).click();
  await expect(barra).toBeHidden();
  await page.mouse.click(40, 30);
  await expect.poll(() => nelModello(shell, 'Hai scelto di non aprire Zoom'), { timeout: 6000 }).toBe(1);
  await expect(barra).toBeHidden();
  expect(await esterni(app)).toEqual([ZOOM, ZOOM]);
});

test('Apri sempre: Zoom si apre e da quel sito non si chiede più', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(PAGINA));
  await page.mouse.click(40, 30);
  const sempre = barra.getByRole('button', { name: 'Apri sempre', exact: true });
  await expect(sempre).toBeEnabled({ timeout: 8000 });
  await sempre.click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  await page.reload();
  await page.mouse.click(40, 30);
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM, ZOOM]);
  await expect(barra).toBeHidden();
});

// #2097 — le stesse due risposte dal tasto destro sulla domanda.
test('dal tasto destro sulla domanda: «Non aprire» non apre e lo ricorda, «Apri sempre» apre e non chiede più', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const domanda = async (page) => {
    await page.mouse.click(40, 30);
    await expect(barra.getByRole('button', { name: 'Apri sempre', exact: true })).toBeEnabled({ timeout: 8000 });
    await barra.locator('.permesso-riga').click({ button: 'right', position: { x: 40, y: 10 } });
    await aspettaMenu(app, (v) => ['Apri solo questa volta', 'Non aprire'].every((n) => v.some((x) => x.testo === n)));
  };
  // «Apri sempre» ha lo stesso disegno di «Apri solo questa volta»: sta fra le sue varianti, col tasto destro sull'icona.
  const sempre = async () => {
    const js = (codice) => app.evaluate(({ BrowserWindow }, codice) => Promise.all(BrowserWindow.getAllWindows()
      .filter((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'))
      .map((w) => w.webContents.executeJavaScript(codice))).then((r) => r.some(Boolean)), codice);
    await js(`(() => { const b = document.querySelector('[aria-label="Apri solo questa volta"]');
      return !!b && !!b.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true })); })()`);
    await expect.poll(() => js(`(() => { const b = [...document.querySelectorAll('button.item')].find((x) => x.textContent.trim() === 'Apri sempre');
      if (b) b.click(); return !!b; })()`), { timeout: 8000, message: 'le varianti hanno «Apri sempre»' }).toBe(true);
  };
  const no = await openTab(testServer.html(PAGINA));
  await domanda(no);
  await scegli(app, 'Non aprire');
  await expect(barra).toBeHidden({ timeout: 6000 });
  await no.mouse.click(40, 30);
  await expect.poll(() => nelModello(shell, 'Hai scelto di non aprire Zoom'), { timeout: 6000 }).toBe(1);
  expect(await esterni(app)).toEqual([]);

  // Tolto il no ricordato dal tasto destro sulla scheda, si risponde l'altra cosa.
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Apertura di Zoom: negata'));
  await scegli(app, 'Apertura di Zoom: negata');
  await expect.poll(() => nelModello(shell, 'Apertura di Zoom: scelta tolta'), { timeout: 6000 }).toBe(1);
  await domanda(no);
  await sempre();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  await no.reload();
  await no.mouse.click(40, 30);
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM, ZOOM]);
  await expect(barra).toBeHidden();
});

// Mac e Linux senza l'app rifiutano l'indirizzo in silenzio: chi ha detto sì lo viene a sapere, anche dalla scelta ricordata.
test('Zoom non installato: dopo il sì Filo dice che non si è aperto, invece di restare muto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await app.evaluate(({ shell: s }) => {
    s.openExternal = async (u) => { globalThis.__esterni.push(String(u)); throw new Error('No application in the Launch Services database matches the input criteria.'); };
  });
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(PAGINA));
  await page.mouse.click(40, 30);
  const sempre = barra.getByRole('button', { name: 'Apri sempre', exact: true });
  await expect(sempre).toBeEnabled({ timeout: 8000 });
  await sempre.click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  await expect.poll(() => nelModello(shell, 'Zoom non si è aperto'), { timeout: 6000 }).toBe(1);
  await page.reload();
  await page.mouse.click(40, 30);
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM, ZOOM]);
  await expect.poll(() => nelModello(shell, 'Zoom non si è aperto'), { timeout: 6000 }).toBe(1);
});

test('un gestore di sistema travestito (SEARCH-MS:) resta fermato con l\'avviso, senza domanda e senza aprire niente', async ({ app, shell, openTab, testServer }) => {
  const page = await openTab(testServer.html(PAGINA));
  await page.mouse.click(40, 130);
  await expect.poll(() => nelModello(shell, 'Indirizzo «search-ms:» bloccato per sicurezza'), { timeout: 6000 }).toBe(1);
  await expect(shell.locator('#permesso-bar')).toBeHidden();
  expect(await esterni(app)).toEqual([]);
});

test('la pagina che lancia Zoom da sola, senza un clic, non fa domande e non apre niente', async ({ app, shell, openTab, testServer }) => {
  const page = await openTab(testServer.html(`<title>Sola</title><p>x</p>
    <script>setTimeout(function () { location.href = ${JSON.stringify(ZOOM)}; }, 300);</script>`));
  await page.waitForTimeout(1800);
  await expect(shell.locator('#permesso-bar')).toBeHidden();
  expect(await esterni(app)).toEqual([]);
  expect(await nelModello(shell, 'zoommtg')).toBe(0);
});

// #1824.1 — Come in Chrome chiede il riquadro, non chi lo ospita: la striscia lo nomina e «Apri sempre» resta suo.
test('un «Partecipa» dentro il riquadro di un altro sito (il widget di un calendario) chiede col nome del widget; Apri sempre vale per lui, non per la pagina', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const barra = shell.locator('#permesso-bar');
  const dentro = testServer.html(PAGINA, { pubblico: true });
  const page = await openTab(testServer.html(`<title>Calendario</title><style>body{margin:0}</style>
    <iframe src="${dentro}" style="position:fixed;left:0;top:0;width:400px;height:200px;border:0"></iframe>
    <a id="z" href="${ZOOM}" style="position:fixed;left:0;top:300px;width:300px;height:60px;display:block">Partecipa dalla pagina</a>`));
  await expect.poll(() => page.frames().some((f) => f.url().includes('sito-pubblico.test')), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(500);
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await expect(barra.locator('.permesso-oggetto')).toHaveText('Zoom');
  await expect(barra).toContainText('sito-pubblico.test');
  await expect(barra).not.toContainText('127.0.0.1');
  await shell.screenshot({ path: 'tests/.shots/app-esterne-riquadro.png' });
  const sempre = barra.getByRole('button', { name: 'Apri sempre', exact: true });
  await expect(sempre).toBeEnabled();
  await sempre.click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  await expect(barra).toBeHidden();
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  const ricordate = await shell.evaluate(async (i) => (await window.filoShell.tabs.permessi(i)).scelte, id);
  expect(ricordate, 'il sì è del widget, nessuna riga per la pagina').toEqual([
    { parte: 'app:zoom', si: true, riquadro: expect.stringContaining('sito-pubblico.test'), sito: expect.stringMatching(/^sito-pubblico\.test(?::\d+)?$/) },
  ]);
  // Il server di prova risponde su una porta, e il nome la porta con sé come nella striscia.
  const riga = `${ricordate[0].sito} · Apertura di Zoom: consentita`;

  // Il widget apre al clic dopo, senza domanda; la pagina che lo ospita chiede ancora col suo nome.
  await page.mouse.click(40, 30);
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM, ZOOM]);
  await page.mouse.click(40, 330);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await expect(barra).toContainText('127.0.0.1');
  await barra.getByRole('button', { name: 'Non aprire', exact: true }).click();
  await expect(barra).toBeHidden();
  expect(await esterni(app)).toEqual([ZOOM, ZOOM]);

  // Il tasto destro sulla scheda mostra le due scelte, quella del widget col suo nome, e toglie quella sola.
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  const voci = await aspettaMenu(app, (v) => v.some((x) => x.testo === riga));
  expect(voci.map((x) => x.testo)).toContain('Apertura di Zoom: negata');
  await fotoDelMenu(app, 'tests/.shots/menu-scheda-app-riquadro.png');
  expect(await titoloDellaVoce(app, riga), 'la riga tagliata dal bordo si legge intera al passaggio').toBe(riga);
  await scegli(app, riga);
  await expect.poll(() => nelModello(shell, 'Apertura di Zoom: scelta tolta'), { timeout: 6000 }).toBe(1);
  const scelte = await shell.evaluate(async (i) => (await window.filoShell.tabs.permessi(i)).scelte, id);
  expect(scelte).toEqual([{ parte: 'app:zoom', si: false }]);
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await expect(barra).toContainText('sito-pubblico.test');
});

// #1824.1 — L'avviso dopo «Non aprire» manda al tasto destro sulla scheda: la riga c'è, e toglierla fa richiedere.
test('dopo Non aprire la scelta su Zoom sta nel tasto destro sulla scheda; toglierla lo conferma col nome, e il clic dopo chiede', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(PAGINA));
  await page.mouse.click(40, 30);
  const no = barra.getByRole('button', { name: 'Non aprire', exact: true });
  await expect(no).toBeEnabled({ timeout: 8000 });
  await no.click();
  await page.mouse.click(40, 30);
  await expect.poll(() => nelModello(shell, 'Lo cambi dal tasto destro sulla scheda'), { timeout: 6000 }).toBe(1);
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Apertura di Zoom: negata' && x.hover === 'Togli'));
  await scegli(app, 'Apertura di Zoom: negata');
  await expect.poll(() => nelModello(shell, 'Apertura di Zoom: scelta tolta, alla prossima richiesta Filo ti chiede di nuovo.'), { timeout: 6000 }).toBe(1);
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  await expect(barra.locator('.permesso-oggetto')).toHaveText('Zoom');
  expect(await esterni(app)).toEqual([]);
});

// #1824.1 — Un indirizzo di Zoom che Filo apre per conto suo (la scheda nuova di barra, chat e trascinamento, o la scheda
// rinavigata): nessun sito a cui legare il sì, quindi l'avviso lo chiede ogni volta, e Zoom parte dal suo pulsante.
test('Zoom aperto da Filo in una scheda nuova o rinavigando una scheda chiede dall\'avviso, e «Apri Zoom» lo apre', async ({ app, shell, avvisi, openTab, testServer }) => {
  test.setTimeout(60_000);
  const carta = async () => (await avvisi()).locator('.shell-notif.show', { hasText: 'Vuoi aprire Zoom?' });
  const t0 = Date.now();
  const r = await shell.evaluate((u) => window.filoShell.tabs.open(u), ZOOM);
  expect(r && r.id, 'nessuna scheda per un indirizzo di un\'app').toBeFalsy();
  await expect(await carta()).toBeVisible({ timeout: 8000 });
  test.info().annotations.push({ type: 'tempo', description: `avviso dopo l'apertura: ${Date.now() - t0} ms` });
  expect(await esterni(app), 'niente si apre prima del sì').toEqual([]);
  expect(await nelModello(shell, 'bloccato per sicurezza')).toBe(0);
  await (await avvisi()).screenshot({ path: 'tests/.shots/app-esterne-da-filo.png' });
  await (await carta()).locator('.shell-notif-action', { hasText: 'Apri Zoom' }).click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);

  const page = await openTab(testServer.html('<title>Partenza</title><p>x</p>'));
  const partenza = page.url();
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate(([i, u]) => window.filoShell.tabs.navigate(i, u), [id, ZOOM]);
  await expect(await carta()).toBeVisible({ timeout: 8000 });
  expect(await esterni(app)).toEqual([ZOOM]);
  await (await carta()).locator('.shell-notif-action', { hasText: 'Apri Zoom' }).click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM, ZOOM]);
  expect(page.url(), 'la scheda resta dov\'era').toBe(partenza);
  expect(await nelModello(shell, 'bloccato per sicurezza')).toBe(0);

  // Il pulsante vale per il suo avviso: un numero inventato dalla cornice non apre niente.
  expect(await shell.evaluate(() => window.filoShell.tabs.apriApp('inventato'))).toEqual({ ok: false });
  expect(await esterni(app)).toEqual([ZOOM, ZOOM]);
});

test('un gestore di sistema travestito aperto da Filo resta fermato con l\'avviso, senza pulsante', async ({ app, shell, avvisi }) => {
  await shell.evaluate(() => window.filoShell.tabs.open('SEARCH-MS:query=fattura'));
  const c = (await avvisi()).locator('.shell-notif.show', { hasText: 'Indirizzo «search-ms:» bloccato per sicurezza' });
  await expect(c).toBeVisible({ timeout: 8000 });
  await expect(c.locator('.shell-notif-action')).toHaveCount(0);
  expect(await esterni(app)).toEqual([]);
});

test('«Apri il collegamento» dal menu su un «Partecipa» chiede come il clic, invece di fermarlo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(PAGINA));
  // Il menu di riserva e quello di Filo aprono il collegamento per conto della pagina, con il clic dell'utente.
  await app.evaluate(({ BrowserWindow }, { url, da }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const tab = tm.tabs.find((t) => t.view && t.view.webContents.getURL() === da);
    tm.apriDaCollegamento(url, { daScheda: tab, fromUrl: da, gesto: true });
  }, { url: ZOOM, da: page.url() });
  await expect(barra).toBeVisible({ timeout: 8000 });
  await expect(barra.locator('.permesso-oggetto')).toHaveText('Zoom');
  expect(await nelModello(shell, 'bloccato per sicurezza')).toBe(0);
  await barra.getByRole('button', { name: 'Non aprire', exact: true }).click();
  await expect(barra).toBeHidden();
  expect(await esterni(app)).toEqual([]);
});
