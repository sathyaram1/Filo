// #873.1 — con l'utente fermo davanti alla home (nessun tasto né mouse da cinque minuti) la batteria si aggiorna lo
// stesso: il numero cambia e, sotto la soglia bassa, anche il colore. Il computer è finto (lettore delle prove);
// l'utente assente lo dice il finto stato d'inattività del sistema. Senza il lavoro il numero resta quello di prima.

import { test, expect } from './fixtures/electron.mjs';

const NEWTAB = 'filo://newtab/';
const voce = (page, v) => page.locator(`#altro .dash-sis-voce[data-voce="${v}"]`);
const LETTURA = (livello) => ({
  batteria: { livello, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa' },
  bluetooth: { acceso: true, dispositivi: [] },
});

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    const P = globalThis.SN_SISTEMA_MAIN._perProve;
    P.inattivita();
    P.rada();
  }).catch(() => {});
});

test('a batteria, utente fermo da minuti: il livello scende nella home senza toccare niente, e sotto la soglia cambia colore', async ({ app, openTab }) => {
  await app.evaluate(async (_, l) => {
    globalThis.__sistemaFinto = l;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__sistemaFinto);
  }, LETTURA(40));
  const page = await openTab(NEWTAB);
  await expect(voce(page, 'batteria')).toHaveText('40%', { timeout: 10_000 });
  await expect(voce(page, 'batteria')).not.toHaveAttribute('data-stato', 'bassa');

  // L'utente si ferma: il lettore si addormenta al giro dopo e resta solo l'attesa del suo ritorno.
  const giro = await app.evaluate(() => {
    const P = globalThis.SN_SISTEMA_MAIN._perProve;
    P.rada(2_000);
    P.inattivita('idle');
    return P.GIRO_MS;
  });
  await expect.poll(() => app.evaluate(() => globalThis.SN_SISTEMA_MAIN._perProve.attivo()), { timeout: giro * 3 }).toBe(false);

  const inizio = Date.now();
  await app.evaluate((_, l) => { globalThis.__sistemaFinto = l; }, LETTURA(12));
  await expect(voce(page, 'batteria')).toHaveText('12%', { timeout: giro * 4 });
  await expect(voce(page, 'batteria')).toHaveAttribute('data-stato', 'bassa');
  const attesa = Date.now() - inizio;
  console.log(`[misura] batteria aggiornata con l'utente fermo in ${attesa} ms (lettura rada ogni 2 s nella prova)`);
  // Il lettore resta addormentato: la lettura rada non lo tiene sveglio.
  expect(await app.evaluate(() => globalThis.SN_SISTEMA_MAIN._perProve.attivo())).toBe(false);
  await page.screenshot({ path: 'tests/.shots/873-batteria-utente-fermo.png' }).catch(() => {});
});

test('Linux: col livello letto dal file la home si aggiorna senza nessuna lettura del sistema', async ({ app, openTab }) => {
  await app.evaluate(async (_, l) => {
    globalThis.__sistemaFinto = l;
    globalThis.__lettureFinte = 0;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => { globalThis.__lettureFinte += 1; return globalThis.__sistemaFinto; });
  }, LETTURA(30));
  const page = await openTab(NEWTAB);
  await expect(voce(page, 'batteria')).toHaveText('30%', { timeout: 10_000 });
  const giro = await app.evaluate(() => {
    const P = globalThis.SN_SISTEMA_MAIN._perProve;
    globalThis.__batteriaFile = { livello: 30, inCarica: false, collegata: false };
    P.batteriaDaFile(() => globalThis.__batteriaFile);
    P.inattivita('idle');
    return P.GIRO_MS;
  });
  await expect.poll(() => app.evaluate(() => globalThis.SN_SISTEMA_MAIN._perProve.attivo()), { timeout: giro * 3 }).toBe(false);
  const lettePrima = await app.evaluate(() => globalThis.__lettureFinte);
  await app.evaluate(() => { globalThis.__batteriaFile = { livello: 9, inCarica: false, collegata: false }; });
  await expect(voce(page, 'batteria')).toHaveText('9%', { timeout: giro * 3 });
  await expect(voce(page, 'batteria')).toHaveAttribute('data-stato', 'bassa');
  expect(await app.evaluate(() => globalThis.__lettureFinte), 'il file basta: nessun processo').toBe(lettePrima);
  await app.evaluate(() => globalThis.SN_SISTEMA_MAIN._perProve.batteriaDaFile(() => null));
});
