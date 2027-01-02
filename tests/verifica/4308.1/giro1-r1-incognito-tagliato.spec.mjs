// #4308.1, giro 1. Nell'elenco prima del riavvio l'avviso sulle finestre in incognito si deve poter leggere per intero.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { windowsFinto, finestra } from './windowsFinto.mjs';

test('r1 la coda di Chrome, Edge e Brave si legge intera, a schermo o al passaggio', async ({ app }) => {
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app, [finestra('Google Chrome', 14, 'Posta - Google Chrome', 'chrome'), finestra('Microsoft Edge', 15, 'Mappe - Microsoft Edge', 'msedge'), finestra('Brave', 16, 'Meteo - Brave', 'brave')]);
  await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.giro());
  const c = casa.locator('#accade .dash-carta', { hasText: 'Windows' });
  await c.getByRole('button', { name: 'Riavvia adesso' }).click();
  await expect(c.getByRole('button', { name: 'Chiudi e riavvia' })).toBeEnabled();
  await expect(c.locator('.dash-carta-voce')).toHaveCount(3);
  const nascoste = await c.locator('.dash-carta-voce').evaluateAll((voci) => voci.filter((v) => {
    const coda = v.querySelector('.dash-carta-voce-coda');
    return coda.scrollWidth > coda.clientWidth && ![v.title, coda.title].some((t) => t.includes(coda.textContent));
  }).map((v) => v.textContent));
  expect(nascoste, 'righe con l’avviso tagliato, e l’intero da nessuna parte').toEqual([]);
});
