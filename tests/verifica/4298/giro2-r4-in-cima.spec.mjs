// #4298, verifica giro 2: «in cima» manda in fondo chi era primo, mentre «accanto a» fa scorrere.
import { test, expect } from '../../fixtures/electron.mjs';

const chiedi = (app, azione) => app.evaluate(async (_e, a) => {
  await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'PANNELLO_APP', app: 'foto', ...a });
  return (await globalThis.SN_HANDLE_MESSAGE({ type: 'pannello_app_leggi', app: 'foto' }, { url: 'filo://foto/foto.html' })).stato.elementi.join(' ');
}, azione);

test('r4 «metti Testo in cima»: Copri resta fra i primi', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  expect(await chiedi(app, { operazione: 'aggiungi', elemento: 'Testo', dove: 'cima' })).toMatch(/^testo copri /);
});

test('r4 «sposta Copia in cima»: Copri resta fra i primi', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  expect(await chiedi(app, { operazione: 'sposta', elemento: 'Copia', dove: 'cima' })).toMatch(/^copia copri /);
});
