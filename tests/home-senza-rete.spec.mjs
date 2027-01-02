// #2988 — «/google.com» nella home senza connessione diceva «Non trovo, controlla se c'è un errore di battitura».
// Senza rete la home dice che manca la connessione e apre il sito da sé quando torna; «Annulla» rimette il testo.
// La rete la stacca il lettore finto del sistema (`_perProve.usaLettore`), come in dashboard-sistema.spec.mjs.

import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';

const ONLINE = { rete: { online: true, tipo: 'wifi', nome: 'Casa' } };
const OFFLINE = { rete: { online: false } };

async function sistema(app, lettura) {
  await app.evaluate(async (_, l) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
  }, lettura);
}

const ultimaDiFilo = (page) => page.locator('.dash-bubble-filo').last();

// #2988.1 — il DNS del main: 'giu' è il router senza Internet (nessun nome si risolve), 'su' è Internet tornata (si
// risolvono i nomi che esistono sempre, non quelli inventati). La connessione è diretta, come a casa: il contenitore
// delle prove passa da un proxy, e lì il DNS del computer non direbbe niente della rete.
async function dnsDelMain(app, modo) {
  await app.evaluate(async ({ session }, m) => {
    session.defaultSession.resolveProxy = async () => 'DIRECT';
    const certi = ['www.google.com', 'www.cloudflare.com', 'www.microsoft.com'];
    process.getBuiltinModule('node:dns').promises.lookup = async (h) => {
      if (m === 'su' && certi.includes(h)) return { address: '93.184.216.34', family: 4 };
      const e = new Error(`getaddrinfo ENOTFOUND ${h}`);
      e.code = 'ENOTFOUND';
      throw e;
    };
  }, modo);
}

test('senza rete «/sito» dice che manca la connessione, non che il sito non esiste', async ({ app, openTab }) => {
  await sistema(app, OFFLINE);
  const page = await openTab('filo://newtab/');
  const input = page.locator('#input');
  await expect(input).toBeVisible({ timeout: 8_000 });

  // `.invalid` non esiste mai: senza il lavoro il controllo vero dava «Non trovo» e coloriva di rosso.
  await input.fill('/sito-di-prova.invalid');
  await page.waitForTimeout(1_000);
  await expect(input).not.toHaveClass(/is-cmd-unknown/);

  const t0 = Date.now();
  await input.press('Enter');
  await expect(page.locator('.dash-bubble-filo')).not.toHaveCount(0, { timeout: 8_000 });
  const attesa = Date.now() - t0;
  await page.screenshot({ path: 'tests/.shots/2988-senza-rete.png' }).catch(() => {});
  await expect(ultimaDiFilo(page)).toContainText('Non c’è connessione a Internet: apro sito-di-prova.invalid appena torna.');
  await expect(ultimaDiFilo(page)).not.toContainText('Non trovo');
  expect(attesa, 'la risposta arriva subito').toBeLessThan(3_000);
  await expect(input).toHaveValue('');

  // Lo stesso invio ripetuto non impila due avvisi uguali.
  await input.fill('/sito-di-prova.invalid');
  await input.press('Enter');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Non c’è connessione' })).toHaveCount(1);

  // «Annulla» non apre più niente e rimette il testo nel campo.
  await ultimaDiFilo(page).getByRole('button', { name: 'Annulla' }).click();
  await expect(ultimaDiFilo(page)).toHaveText('Non apro sito-di-prova.invalid.');
  await expect(input).toHaveValue('/sito-di-prova.invalid');
});

test('quando la connessione torna il sito si apre da solo, una volta', async ({ app, openTab, testServer }) => {
  const url = testServer.html('<title>arrivato</title><p>arrivato</p>');
  const indirizzo = url.replace(/^http:\/\//, '');
  const host = new URL(url).hostname;
  const page = await openTab('filo://newtab/');
  const input = page.locator('#input');
  await expect(input).toBeVisible({ timeout: 8_000 });
  // Il main non interroga il DNS per un IP: la risposta «senza rete» la dà il controllo finto, finché la prova lo vuole.
  await page.evaluate(() => {
    window.__senzaRete = true;
    window.__chiesti = 0;
    window.filo.siteResolves = async () => { window.__chiesti++; return window.__senzaRete ? { ok: true, resolves: true, offline: true } : { ok: true, resolves: true }; };
  });

  await input.fill(`/${indirizzo}`);
  await input.press('Enter');
  await expect(ultimaDiFilo(page)).toContainText(`Non c’è connessione a Internet: apro ${host} appena torna.`, { timeout: 8_000 });
  // Riprova da sola mentre la rete manca.
  await expect.poll(() => page.evaluate(() => window.__chiesti), { timeout: 10_000 }).toBeGreaterThan(2);

  await page.evaluate(() => { window.__senzaRete = false; });
  await expect(ultimaDiFilo(page)).toHaveText(`La connessione è tornata: ho aperto ${host}.`, { timeout: 8_000 });
  const scheda = await aspettaFinestra(app, (w) => w.url().startsWith(url), 'la scheda del sito non si è aperta al ritorno della rete');
  await expect(scheda.locator('p')).toHaveText('arrivato');
  // Il controllo si ferma: niente seconda scheda.
  const chiesti = await page.evaluate(() => window.__chiesti);
  await page.waitForTimeout(4_000);
  expect(await page.evaluate(() => window.__chiesti)).toBe(chiesti);
  expect(app.windows().filter((w) => w.url().startsWith(url))).toHaveLength(1);
});

test('tornata la rete, un sito che non esiste davvero passa a «Non trovo»', async ({ app, openTab }) => {
  await sistema(app, OFFLINE);
  const page = await openTab('filo://newtab/');
  const input = page.locator('#input');
  await expect(input).toBeVisible({ timeout: 8_000 });
  await input.fill('/sito-di-prova.invalid');
  await input.press('Enter');
  await expect(ultimaDiFilo(page)).toContainText('Non c’è connessione', { timeout: 8_000 });
  // Il «non esiste» lo dà il controllo finto: il DNS del contenitore può non rispondere affatto.
  await page.evaluate(() => { window.filo.siteResolves = async () => ({ ok: true, resolves: false }); });
  await sistema(app, ONLINE);
  await expect(ultimaDiFilo(page)).toContainText('Non trovo “sito-di-prova.invalid”', { timeout: 8_000 });
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Non c’è connessione' })).toHaveCount(0);
  // Come un «Non trovo» subito: il testo torna nel campo, rosso, da correggere.
  await expect(input).toHaveValue('/sito-di-prova.invalid');
  await expect(input).toHaveClass(/is-cmd-unknown/);
});

test('Wi-Fi collegato ma Internet che non arriva: la home dice che manca la connessione, e col ritorno distingue il refuso', async ({ app, openTab }) => {
  // Il sistema dice «in rete» (Windows: «Nessun accesso a Internet»), ma nessun nome si risolve.
  await sistema(app, ONLINE);
  await dnsDelMain(app, 'giu');
  const page = await openTab('filo://newtab/');
  const input = page.locator('#input');
  await expect(input).toBeVisible({ timeout: 8_000 });

  await input.fill('/sito-di-prova.invalid');
  const t0 = Date.now();
  await input.press('Enter');
  await expect(ultimaDiFilo(page)).toContainText('Non c’è connessione a Internet: apro sito-di-prova.invalid appena torna.', { timeout: 8_000 });
  expect(Date.now() - t0, 'la risposta arriva subito').toBeLessThan(3_000);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Non trovo' })).toHaveCount(0);
  await page.screenshot({ path: 'tests/.shots/2988.1-router-senza-internet.png' }).catch(() => {});

  // Internet torna: il nome inventato adesso è un refuso, e la home lo dice.
  await dnsDelMain(app, 'su');
  await expect(ultimaDiFilo(page)).toContainText('Non trovo “sito-di-prova.invalid”', { timeout: 8_000 });
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Non c’è connessione' })).toHaveCount(0);
});

test('tornata la rete, lo stesso sito riscritto prima del controllo si apre una volta sola', async ({ app, openTab, testServer }) => {
  const url = testServer.html('<title>una volta</title><p>una volta</p>');
  const indirizzo = url.replace(/^http:\/\//, '');
  const host = new URL(url).hostname;
  const page = await openTab('filo://newtab/');
  const input = page.locator('#input');
  await expect(input).toBeVisible({ timeout: 8_000 });
  await page.evaluate(() => {
    window.__senzaRete = true;
    window.__chiesti = 0;
    window.filo.siteResolves = async () => { window.__chiesti++; return window.__senzaRete ? { ok: true, resolves: true, offline: true } : { ok: true, resolves: true }; };
  });

  await input.fill(`/${indirizzo}`);
  await input.press('Enter');
  await expect(ultimaDiFilo(page)).toContainText(`Non c’è connessione a Internet: apro ${host} appena torna.`, { timeout: 8_000 });
  // Subito dopo un controllo andato a vuoto il prossimo è a 3 s: la rete torna e l'utente riscrive l'indirizzo prima.
  const n = await page.evaluate(() => window.__chiesti);
  await page.waitForFunction((x) => window.__chiesti > x, n, { polling: 20, timeout: 10_000 });
  await page.evaluate(() => { window.__senzaRete = false; });
  await input.fill(`/${indirizzo}`);
  await input.press('Enter');

  await expect(ultimaDiFilo(page)).toHaveText(`La connessione è tornata: ho aperto ${host}.`, { timeout: 8_000 });
  await aspettaFinestra(app, (w) => w.url().startsWith(url), 'la scheda del sito non si è aperta');
  // Passato il controllo che sarebbe toccato all'avviso, la scheda resta una.
  await page.waitForTimeout(4_000);
  expect(app.windows().filter((w) => w.url().startsWith(url))).toHaveLength(1);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Non c’è connessione' })).toHaveCount(0);
});

test('una scheda che non trova il sito perché Internet non arriva lo dice, e lo riapre al ritorno della rete', async ({ app, shell }) => {
  await sistema(app, ONLINE);
  await dnsDelMain(app, 'giu');
  // http: anche nel contenitore delle prove (proxy solo per https) il nome lo cerca la scheda, e non lo trova.
  const sito = 'http://pagina-di-prova.invalid/';
  const t0 = Date.now();
  await shell.evaluate((u) => window.filoShell.tabs.open(u), sito);
  let errore = null;
  await expect.poll(() => {
    errore = app.windows().find((w) => { try { return w.url().startsWith('filo://error/'); } catch (_) { return false; } });
    return !!errore;
  }, { timeout: 20_000 }).toBe(true);
  await expect(errore.locator('#err-title')).toHaveText('Non c’è connessione a Internet', { timeout: 8_000 });
  expect(Date.now() - t0, 'la pagina d\'errore arriva subito').toBeLessThan(8_000);
  await expect(errore.locator('#err-hint')).not.toContainText('refuso');
  await expect(errore.locator('#err-host')).toContainText('pagina-di-prova.invalid');
  await errore.screenshot({ path: 'tests/.shots/2988.1-scheda-senza-internet.png' }).catch(() => {});

  // #4309 — Filo sta per passare a un'altra rete: la pagina già aperta lo dice, e smette se non cambia più.
  const cambia = (si) => app.evaluate((_e, v) => { globalThis.SN_RETE_MIGLIORE_MAIN = { regia: () => ({ staPerCambiare: () => v }) }; }, si);
  await cambia(true);
  await expect(errore.locator('#err-hint')).toContainText('Filo sta passando a un’altra', { timeout: 15_000 });
  await errore.screenshot({ path: 'tests/.shots/4309-scheda-cambia-rete.png' }).catch(() => {});
  await cambia(false);
  await expect(errore.locator('#err-hint')).toContainText('controlla il router', { timeout: 15_000 });

  // Internet torna: la scheda riprova da sola, e un nome inventato adesso è un nome che non esiste.
  await dnsDelMain(app, 'su');
  await expect(errore.locator('#err-title')).toHaveText('Impossibile trovare questo sito', { timeout: 15_000 });
  await expect(errore.locator('#err-hint')).toContainText('refuso');
  // La stessa pagina com'era prima del lavoro in questo caso: il confronto degli oggetti con quella senza Internet.
  await errore.screenshot({ path: 'tests/.shots/2988.1-scheda-refuso.png' }).catch(() => {});
});
