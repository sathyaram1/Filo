// #873.1 — con l'utente fermo davanti alla home (nessun tasto né mouse da cinque minuti) la batteria si aggiorna lo
// stesso: il numero cambia e, sotto la soglia bassa, anche il colore; in carica il numero sale (#1696.1). Il computer è
// finto (lettore delle prove); l'utente assente lo dice il finto stato d'inattività del sistema. A leggere è la sola
// sorveglianza, qui col giro accorciato. Senza il lavoro il numero resta quello di prima.

import { test, expect } from './fixtures/electron.mjs';

const NEWTAB = 'filo://newtab/';
const voce = (page, v) => page.locator(`#altro .dash-sis-voce[data-voce="${v}"]`);
const LETTURA = (livello, collegata = false) => ({
  batteria: { livello, inCarica: collegata, collegata },
  rete: { online: true, tipo: 'wifi', nome: 'Casa' },
  bluetooth: { acceso: true, dispositivi: [] },
});

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    const P = globalThis.SN_SISTEMA_MAIN._perProve;
    P.inattivita();
    P.rada();
    P.sorveglianza(false);
    P.batteriaDaFile(() => null);
  }).catch(() => {});
});

async function computerFinto(app, lettura) {
  await app.evaluate(async (_, l) => {
    globalThis.__sistemaFinto = l;
    globalThis.__lettureFinte = 0;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => { globalThis.__lettureFinte += 1; return globalThis.__sistemaFinto; });
  }, lettura);
}

// L'utente si ferma: il lettore si addormenta al giro dopo e resta la sorveglianza, ogni secondo nella prova.
async function utenteFermo(app) {
  const giro = await app.evaluate(() => {
    const P = globalThis.SN_SISTEMA_MAIN._perProve;
    P.rada(2_000);
    P.sorveglianza(true, 1_000);
    P.inattivita('idle');
    return P.GIRO_MS;
  });
  await expect.poll(() => app.evaluate(() => globalThis.SN_SISTEMA_MAIN._perProve.attivo()), { timeout: giro * 3 }).toBe(false);
  return giro;
}

test('a batteria, utente fermo da minuti: il livello scende nella home senza toccare niente, e sotto la soglia cambia colore', async ({ app, openTab }) => {
  await computerFinto(app, LETTURA(40));
  const page = await openTab(NEWTAB);
  await expect(voce(page, 'batteria')).toHaveText('40%', { timeout: 10_000 });
  await expect(voce(page, 'batteria')).not.toHaveAttribute('data-stato', 'bassa');
  const giro = await utenteFermo(app);

  const inizio = Date.now();
  await app.evaluate((_, l) => { globalThis.__sistemaFinto = l; }, LETTURA(12));
  await expect(voce(page, 'batteria')).toHaveText('12%', { timeout: giro * 4 });
  await expect(voce(page, 'batteria')).toHaveAttribute('data-stato', 'bassa');
  console.log(`[misura] batteria aggiornata con l'utente fermo in ${Date.now() - inizio} ms (lettura ogni 2 s nella prova)`);
  // Il lettore resta addormentato: la lettura della sorveglianza non lo tiene sveglio.
  expect(await app.evaluate(() => globalThis.SN_SISTEMA_MAIN._perProve.attivo())).toBe(false);
  await page.screenshot({ path: 'tests/.shots/873-batteria-utente-fermo.png' }).catch(() => {});
});

test('in carica, utente fermo da minuti (Windows e Mac, nessun file): il livello sale nella home senza toccare niente', async ({ app, openTab }) => {
  await computerFinto(app, LETTURA(40, true));
  const page = await openTab(NEWTAB);
  await expect(voce(page, 'batteria')).toHaveText('40%', { timeout: 10_000 });
  const giro = await utenteFermo(app);
  const inizio = Date.now();
  await app.evaluate((_, l) => { globalThis.__sistemaFinto = l; }, LETTURA(75, true));
  await expect(voce(page, 'batteria')).toHaveText('75%', { timeout: giro * 4 });
  console.log(`[misura] batteria in carica aggiornata con l'utente fermo in ${Date.now() - inizio} ms (lettura ogni 2 s nella prova)`);
  expect(await app.evaluate(() => globalThis.SN_SISTEMA_MAIN._perProve.attivo())).toBe(false);
});

test('home dietro un\'altra scheda e utente fermo: nessuna lettura al minuto', async ({ app, openTab }) => {
  await computerFinto(app, LETTURA(40));
  const home = await openTab(NEWTAB);
  await expect(voce(home, 'batteria')).toHaveText('40%', { timeout: 10_000 });
  await openTab('filo://history/history.html');
  const giro = await utenteFermo(app);
  const lettePrima = await app.evaluate(() => globalThis.__lettureFinte);
  await new Promise((r) => setTimeout(r, giro * 2));
  expect(await app.evaluate(() => globalThis.__lettureFinte), 'senza una home in vista si legge ogni dieci minuti').toBe(lettePrima);
});

test('fisso senza batteria, utente fermo davanti alla home: nessuna lettura al minuto (#1696.2)', async ({ app, openTab }) => {
  await computerFinto(app, { ...LETTURA(0), batteria: null });
  const page = await openTab(NEWTAB);
  await expect(voce(page, 'rete')).toBeVisible({ timeout: 10_000 });
  await expect(voce(page, 'batteria')).toHaveCount(0);
  const giro = await utenteFermo(app);
  const lettePrima = await app.evaluate(() => globalThis.__lettureFinte);
  await new Promise((r) => setTimeout(r, giro * 2));
  expect(await app.evaluate(() => globalThis.__lettureFinte), 'senza batteria si legge ogni dieci minuti').toBe(lettePrima);
});

test('Linux: col livello letto dal file la home si aggiorna senza nessuna lettura del sistema', async ({ app, openTab }) => {
  await computerFinto(app, LETTURA(30));
  const page = await openTab(NEWTAB);
  await expect(voce(page, 'batteria')).toHaveText('30%', { timeout: 10_000 });
  await app.evaluate(() => {
    globalThis.__batteriaFile = { livello: 30, inCarica: false, collegata: false };
    globalThis.SN_SISTEMA_MAIN._perProve.batteriaDaFile(() => globalThis.__batteriaFile);
  });
  const giro = await utenteFermo(app);
  const lettePrima = await app.evaluate(() => globalThis.__lettureFinte);
  await app.evaluate(() => { globalThis.__batteriaFile = { livello: 20, inCarica: false, collegata: false }; });
  await expect(voce(page, 'batteria')).toHaveText('20%', { timeout: giro * 3 });
  expect(await app.evaluate(() => globalThis.__lettureFinte), 'il file basta: nessun processo').toBe(lettePrima);
  // Sotto la soglia bassa la lettura intera c'è (il cambio entra nel filo), e il colore cambia.
  await app.evaluate((_, l) => {
    globalThis.__sistemaFinto = l;
    globalThis.__batteriaFile = { livello: 12, inCarica: false, collegata: false };
  }, LETTURA(12));
  await expect(voce(page, 'batteria')).toHaveText('12%', { timeout: giro * 3 });
  await expect(voce(page, 'batteria')).toHaveAttribute('data-stato', 'bassa');
});
