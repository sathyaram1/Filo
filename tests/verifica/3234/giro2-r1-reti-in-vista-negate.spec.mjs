// #3234, giro 2, rilievo 1: Windows dà le reti salvate ma nega quelle in vista (posizione spenta). Sullo schermo risulta
// letto tutto, e il tasto che apre il permesso, che c'è quando Windows nega l'elenco intero, manca.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    if (globalThis.__cercaVera) globalThis.SN_WEB_SEARCH.search = globalThis.__cercaVera;
    delete globalThis.__cercaVera;
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

async function dopoOk(app) {
  await livelloAutonomia(app, 'conservativo');
  await app.evaluate(async () => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async wifiElenco() { return { ok: true, acceso: null, reti: [{ nome: 'Casa', attiva: false }], attuale: null, nonViste: 'posizione' }; },
    });
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(null);
    globalThis.__cercaVera = globalThis.SN_WEB_SEARCH.search;
    globalThis.SN_WEB_SEARCH.search = async () => ({ provider: 'finto', results: [{ title: 'Lag', url: 'https://esempio.test/', content: 'la banda conta' }] });
  });
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'CERCA_WEB', arguments: JSON.stringify({ query: 'lag wifi' }) }] },
    { toolCalls: [{ id: 'w1', name: 'WIFI', arguments: JSON.stringify({ elenca: true }) }] },
    { text: 'Ti chiedo conferma.' },
    { text: 'Risposta dopo.' },
  ]);
  await chiedi(page, 'il Wi-Fi va a scatti, ho una rete a 5 GHz?');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Leggere le reti Wi-Fi');
  await expect.poll(async () => (await chiamateAlModello(app)).length).toBe(3);
  await clickConfirm(page, 'ok');
  await expect(page.locator('.dash-bubble', { hasText: 'Risposta dopo.' }).first()).toBeVisible({ timeout: 15_000 });
  return page;
}

test('r1 con le reti in vista negate la ricevuta e il diario non dicono di averle lette', async ({ app }) => {
  const page = await dopoOk(app);
  await expect(page.locator('.dash-activity-row', { hasText: 'reti Wi-Fi' }).first()).toBeAttached();
  await page.screenshot({ path: 'tests/.shots/3234-r1.png' });
  await expect(page.getByText('Lette le reti Wi-Fi conosciute e quelle in vista')).toHaveCount(0);
});

test('r1 con le reti in vista negate c\'è il tasto che apre il permesso, come quando è negato tutto l\'elenco', async ({ app }) => {
  const page = await dopoOk(app);
  await expect(page.getByRole('button', { name: 'Apri le impostazioni' }).first()).toBeVisible({ timeout: 5_000 });
});
