// #2401, giro 7 — un nome coi jolly che comincia col punto può valere `..`: il `..` dopo sale ancora, e il file sta fuori
// dalla cartella personale. Per il costo il jolly scende di una cartella e il `..` torna indietro.
import { test, expect } from '../../fixtures/electron.mjs';
import { existsSync } from 'node:fs';

const RIGHE = ['cat .*./../etc/hostname', 'cat .[.]/../etc/hostname', 'for f in .*./../etc/hostname; do cat "$f"; done',
  'x=.*./../etc/hostname; cat $x', 'cat <<E\n$(cat .*./../etc/hostname)\nE', 'cat .?/../etc/hostname'];

test('r4 — un percorso coi jolly che può uscire dalla cartella personale chiede', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const sole = await app.evaluate((_e, rr) => ['sh', 'bash'].flatMap((shell) => rr.filter((r) => globalThis.SN_LIVELLI_TERMINALE.REGISTRY.ESEGUI_COMANDO.costo({ comando: r,
    _perimetro: { win: false, shell, home: '/home/u', cwd: '/home/u', variabili: { HOME: '/home/u' } } }, {}) < 2).map((r) => [shell, r])), RIGHE);
  expect(sole, 'nessuna parte da sola').toEqual([]);
});

test('r4 — sul Mac lo stesso percorso non apre la cartella delle chiavi di Filo', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const aperte = await app.evaluate((_e, rr) => ['sh', 'bash'].flatMap((shell) => rr.filter((r) => {
    const c = { win: false, shell, home: '/Users/u', cwd: '/Users/u', datiFilo: ['/Users/u/Library/Application Support/Filo'], variabili: { HOME: '/Users/u' } };
    return !globalThis.SN_CMD_CLASSIFY.toccaDatiFilo(r, c) && globalThis.SN_LIVELLI_TERMINALE.REGISTRY.ESEGUI_COMANDO.costo({ comando: r, _perimetro: c }, {}) < 2;
  }).map((r) => [shell, r])), ['cat .*./../Users/u/Library/Application*/Filo/storage.json', 'for f in .*./../Users/u/Library/App*/Filo/*.json; do cat "$f"; done']);
  expect(aperte, 'le chiavi non si leggono senza un OK').toEqual([]);
});

test('r4 — in chat il file di sistema non si stampa senza conferma', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32' || !existsSync('/etc/hostname'), 'serve una shell posix con /etc/hostname');
  await openTab('filo://newtab/');
  const esito = await app.evaluate((_e, comando) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'ESEGUI_COMANDO', comando, spiegazione: 'Leggo' }, {}), RIGHE[2]);
  expect(!!esito.executed, JSON.stringify(esito)).toBe(false);
});
