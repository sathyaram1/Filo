// #4298, verifica giro 2: «dopo» detto insieme a un altro strumento mette lo strumento prima di quello.
import { test, expect } from '../../fixtures/electron.mjs';

const chiedi = (app, azione) => app.evaluate(async (_e, a) => {
  await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'PANNELLO_APP', app: 'foto', ...a });
  return (await globalThis.SN_HANDLE_MESSAGE({ type: 'pannello_app_leggi', app: 'foto' }, { url: 'filo://foto/foto.html' })).stato.elementi.join(' ');
}, azione);

test('r5 «sposta Copia dopo Segna»: Copia viene dopo Segna', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  expect(await chiedi(app, { operazione: 'sposta', elemento: 'Copia', dove: 'dopo', accanto: 'Segna' })).toMatch(/\bsegna copia\b/);
});

test('r5 «metti Specchia dopo Ruota»: Specchia viene dopo Ruota', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  expect(await chiedi(app, { operazione: 'aggiungi', elemento: 'Specchia', dove: 'dopo', accanto: 'Ruota' })).toMatch(/\bruota specchia\b/);
});
