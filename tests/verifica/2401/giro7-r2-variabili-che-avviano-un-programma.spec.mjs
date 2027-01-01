// #2401, giro 7 — quali nomi si possono assegnare senza chiedere lo decide un elenco di eccezioni, e ne mancano: bash prende
// da TEXTDOMAINDIR il testo che sostituisce a `$"…"` e lo esegue, e una variabile già esportata dice a un programma di
// lettura quale altro programma lanciare. Visti davvero tutti e due, con bash 5.2 e con volta 2.0.2.
import { test, expect } from '../../fixtures/electron.mjs';

test('r2 — una variabile che fa partire un programma della cartella chiede conferma', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const costi = await app.evaluate((_e, rr) => ['sh', 'bash'].flatMap((shell) => rr.map((r) => ({ shell, r,
    costo: globalThis.SN_LIVELLI_TERMINALE.REGISTRY.ESEGUI_COMANDO.costo({ comando: r, _perimetro: { win: false, shell, home: '/home/u', cwd: '/home/u/proj' } }, {}) }))),
  ['TEXTDOMAINDIR=.\nTEXTDOMAIN=x\ncat $"a"', 'VOLTA_HOME=./x; node --version']);
  expect(costi.filter((x) => x.costo < 2), 'nessuna di queste parte da sola').toEqual([]);
});
