import { test, expect } from '../../fixtures/electron.mjs';
import { computer } from './aiuto.mjs';

test('r6: un programma nuovo che parte da solo si dice anche se è installato per tutti gli utenti', async ({ app }) => {
  const pc = await computer(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ salute: { spazio: false } }));
  await pc.poi({ avvii: [{ id: 'a1', tipo: 'avvio', nome: 'Vecchio', mio: true, conosciuto: true }] });
  await pc.giro();
  await pc.poi({ avvii: [{ id: 'a1', tipo: 'avvio', nome: 'Vecchio', mio: true, conosciuto: true }, { id: 'a2', tipo: 'avvio', nome: 'Ottimizzatore Pro', editore: 'Ignota Srl', mio: false, conosciuto: false, ultimoUso: null }] });
  await pc.giro();
  await pc.mattina();
  await pc.controlla();
  expect((await pc.messaggi()).map((m) => m.testo).join('\n')).toContain('Ottimizzatore Pro');
});
