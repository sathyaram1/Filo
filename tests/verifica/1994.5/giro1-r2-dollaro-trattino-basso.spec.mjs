// #1994.5 giro 1: un pezzo del costo più alto lo tiene anche se nella riga ci sono un tubo e `$_`.
import { test, expect } from '../../fixtures/electron.mjs';

const DOPO_UNA_RICERCA = { contesto: [{ type: 'CERCA_WEB', query: 'x', _output: { results: [{ url: 'https://esempio.test/' }] } }] };
const esegui = (app, comando) => app.evaluate((_e, { action, opts }) =>
  globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action: { type: 'ESEGUI_COMANDO', comando }, opts: DOPO_UNA_RICERCA });

test('r2 sudo e git push --force restano un no dopo una lettura anche con un tubo e $_ nella riga', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', '$_ è l\'ultimo argomento solo in sh e bash');
  await openTab('filo://newtab/');
  for (const comando of ['git push --force; ls | head', 'git push --force; ls | head; echo $_', 'sudo comando; ls | grep $_']) {
    const r = await esegui(app, comando);
    expect(r.executed, comando).toBe(false);
    expect(r.no, comando).toBe(true);
  }
});
