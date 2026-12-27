import { test } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';
import { menuDi, davanti } from './helpers/menuContestuale.mjs';

test('sonda', async ({ app, openTab }) => {
  await homeIntera(app);
  const v = async (x) => console.log(x, JSON.stringify(await app.evaluate(async () => (await globalThis.SN_COMPITI_RICORRENTI_MAIN.tutti()).map((c) => [c.id, c.titolo, c.stato, c.tolto]))));
  const casa = await home(app);
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'c1', name: 'promemoria', arguments: JSON.stringify({ azione: 'ricorrente', operazione: 'crea', titolo: 'Concerti a Torino', testo: 'Cerca i concerti annunciati a Torino.', cadenza: 'settimana' }) }] },
    { text: 'Fatto, ci guardo ogni settimana.' },
  ]);
  await chiedi(casa, 'tienimi aggiornato sui concerti a Torino');
  await casa.waitForTimeout(3500);
  await casa.screenshot({ path: 'tests/.shots/sonda-chat.png' });
  await v('chat');
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti', testo: 'x', cadenza: 'settimana' }));
  const page = await openTab('filo://ricorrenti/ricorrenti.html');
  const c = page.locator('.ric-compito', { hasText: 'Concerti' }).first();
  await app.evaluate(() => { const M = globalThis.SN_COMPITI_RICORRENTI_MAIN; console.log(Object.keys(M).length); });
  for (const voce of ['Sospendi', 'Riprendi', 'Elimina']) {
    await davanti(app, page);
    await c.click({ button: 'right' });
    await page.waitForTimeout(500);
    console.log(JSON.stringify(await menuDi(page).scritte()));
    await menuDi(page).scegli(voce);
    await page.waitForTimeout(700);
    console.log(await page.locator('#errore').textContent());
    await v(voce);
  }
});
