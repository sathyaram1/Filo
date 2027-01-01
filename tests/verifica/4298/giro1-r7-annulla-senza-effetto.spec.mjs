// #4298, verifica giro 1: la riga in chat racconta come fatta una mossa della barra che non ha cambiato niente.
import { test, expect } from '../../fixtures/electron.mjs';

async function riga(app, page, azione) {
  const esito = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a), azione);
  const testo = await page.evaluate(([a, o]) => (window.SN_RIGHE_ATTIVITA.riga({ ...a, _output: o }) || {}).text || '', [azione, esito && esito.output]);
  return { testo, giaCosi: esito?.output?.giaCosi };
}

test('r7 annullare quando non c\'è niente da annullare non dice che la barra è tornata com\'era', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  const r = await riga(app, page, { type: 'PANNELLO_APP', app: 'foto', operazione: 'annulla' });
  expect(r.giaCosi).toBe(true);
  expect(r.testo).not.toBe('Pannello degli strumenti com\'era prima');
});

test('r7 spostare in cima ciò che è già in cima non dice che è stato spostato', async ({ app, openTab }) => {
  const page = await openTab('filo://newtab/');
  const r = await riga(app, page, { type: 'PANNELLO_APP', app: 'foto', operazione: 'sposta', elemento: 'Copri', dove: 'cima' });
  expect(r.giaCosi).toBe(true);
  expect(r.testo).not.toMatch(/^Spostato/);
});
