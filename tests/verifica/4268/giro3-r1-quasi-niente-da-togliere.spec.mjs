// #4268 giro 3, r1: col disco pieno e pochi MB da togliere, a chi chiede spazio Filo offre anche di cercare i file più grandi.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { computer, messaggio } from './computer.mjs';

test('r1 «fammi spazio» con 30 MB di cache e nient\'altro: la risposta non si ferma ai 30 MB', async ({ app }) => {
  await computer(app, { installatori: [], avvii: [], cache: 30 / 1024 });
  const casa = await home(app);
  await app.evaluate(() => globalThis.SN_SALUTE_MAIN.proponi({ chiesto: true }));
  await expect(messaggio(casa, 'proposta')).toContainText('Il disco è quasi pieno');
  await expect(messaggio(casa, 'proposta')).toContainText('file più grandi');
});
