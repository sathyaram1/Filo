import { test } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';

test('sonda', async ({ app, openTab }) => {
  await homeIntera(app);
  const v = async (x) => console.log(x, JSON.stringify(await app.evaluate(async () => (await globalThis.SN_COMPITI_RICORRENTI_MAIN.tutti()).map((c) => [c.id, c.titolo, c.tolto]))));
  await app.evaluate(() => globalThis.SN_COMPITI_RICORRENTI_MAIN.crea({ titolo: 'Concerti', testo: 'x', cadenza: 'settimana' }));
  await v('creato');
  const page = await openTab('filo://ricorrenti/ricorrenti.html');
  await page.waitForTimeout(800);
  await v('pagina');
  const casa = await home(app).catch(() => null) || (await openTab('filo://newtab/'), await home(app));
  await modelloFinto(app, [{ text: 'Letto.' }]);
  await v('modello');
  await chiedi(casa, 'ciao');
  await casa.waitForTimeout(1500);
  await v('chat');
  const id = (await app.evaluate(async () => (await globalThis.SN_COMPITI_RICORRENTI_MAIN.tutti()).find((c) => c.tipo === 'utente')?.id));
  console.log(JSON.stringify(await page.evaluate((id) => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.COMPITI_RICORRENTI, cosa: 'stato', id, stato: 'elimina' }), id)));
  await v('eliminato');
});
