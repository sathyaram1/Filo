// Verifica #1696.2 giro 1: la lettura al minuto serve a mostrare la batteria; con la voce Batteria tolta dalla home
// (rete ancora in vista) non c'è niente da mostrare e, utente fermo, si resta alla lettura ogni dieci minuti.
import { test, expect } from '../../fixtures/electron.mjs';

const NEWTAB = 'filo://newtab/';
const voce = (page, v) => page.locator(`#altro .dash-sis-voce[data-voce="${v}"]`);

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    const P = globalThis.SN_SISTEMA_MAIN._perProve;
    P.inattivita();
    P.rada();
    P.sorveglianza(false);
    P.batteriaDaFile(() => null);
  }).catch(() => {});
});

test('r1 portatile con la voce Batteria nascosta, utente fermo davanti alla home: nessuna lettura al minuto', async ({ app, openTab }) => {
  await app.evaluate(async () => {
    globalThis.__lettureFinte = 0;
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => {
      globalThis.__lettureFinte += 1;
      return { batteria: { livello: 40, inCarica: false, collegata: false }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] } };
    });
  });
  const page = await openTab(NEWTAB);
  await expect(voce(page, 'batteria')).toHaveText('40%', { timeout: 10_000 });
  await page.evaluate(() => window.filo.message({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { homeSistema: { batteria: false } } }));
  await expect(voce(page, 'batteria')).toBeHidden({ timeout: 5_000 });
  await expect(voce(page, 'rete')).toBeVisible();
  const giro = await app.evaluate(() => {
    const P = globalThis.SN_SISTEMA_MAIN._perProve;
    P.rada(2_000);
    P.sorveglianza(true, 1_000);
    P.inattivita('idle');
    return P.GIRO_MS;
  });
  await expect.poll(() => app.evaluate(() => globalThis.SN_SISTEMA_MAIN._perProve.attivo()), { timeout: giro * 3 }).toBe(false);
  const lettePrima = await app.evaluate(() => globalThis.__lettureFinte);
  await new Promise((r) => setTimeout(r, giro * 2));
  expect(await app.evaluate(() => globalThis.__lettureFinte), 'batteria nascosta: niente da mostrare, si legge ogni dieci minuti').toBe(lettePrima);
});
