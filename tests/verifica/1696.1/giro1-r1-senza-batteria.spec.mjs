// #1696.1 giro 1 — un computer senza batteria (un fisso), utente fermo con la home in vista: la lettura al minuto
// serve a far vedere la batteria, qui non c'è niente da mostrare e il computer non va riletto più di prima.
import { test, expect } from '../../fixtures/electron.mjs';

const NEWTAB = 'filo://newtab/';
const FISSO = { batteria: null, rete: { online: true, tipo: 'cavo' }, bluetooth: { acceso: true, dispositivi: [] } };

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    const P = globalThis.SN_SISTEMA_MAIN._perProve;
    P.inattivita();
    P.rada();
    P.sorveglianza(false);
    P.batteriaDaFile(() => null);
  }).catch(() => {});
});

test('r1 fisso senza batteria, utente fermo davanti alla home: nessuna lettura intera ogni minuto', async ({ app, openTab }) => {
  await app.evaluate(async (_, l) => {
    globalThis.__lettureFinte = 0;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => { globalThis.__lettureFinte += 1; return l; });
  }, FISSO);
  const page = await openTab(NEWTAB);
  await expect(page.locator('#altro .dash-sis-voce[data-voce="rete"]')).toBeVisible({ timeout: 10_000 });
  const giro = await app.evaluate(() => {
    const P = globalThis.SN_SISTEMA_MAIN._perProve;
    P.rada(2_000);
    P.sorveglianza(true, 1_000);
    P.inattivita('idle');
    return P.GIRO_MS;
  });
  await expect.poll(() => app.evaluate(() => globalThis.SN_SISTEMA_MAIN._perProve.attivo()), { timeout: giro * 3 }).toBe(false);
  const prima = await app.evaluate(() => globalThis.__lettureFinte);
  await new Promise((r) => setTimeout(r, 8_000));
  expect(await app.evaluate(() => globalThis.__lettureFinte), 'senza batteria la lettura al minuto non ha niente da mostrare').toBe(prima);
});
