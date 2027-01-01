// #2401, giro 7 — se il file dopo `<` non c'è, la shell non esegue il pezzo: l'assegnazione non avviene e la variabile
// tiene il valore di prima. Il costo crede al valore nuovo e misura un file innocuo.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

test('r5 — una variabile riscritta in un pezzo che legge un file mancante non nasconde la chiave privata', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const sole = await app.evaluate((_e, casi) => casi.filter(([shell, r]) => globalThis.SN_LIVELLI_TERMINALE.REGISTRY.ESEGUI_COMANDO.costo({ comando: r,
    _perimetro: { win: false, shell, home: '/home/u', cwd: '/home/u/proj', variabili: { HOME: '/home/u' } } }, {}) < 2),
  [['sh', 'y=~/.ssh/id_rsa; y=a.txt <manca; cat "$y"'], ['sh', 'y=src <manca; cat $y/etc/hostname'],
    ['sh', 'y=~/.ssh/id_rsa; { y=a.txt; } <manca; cat "$y"'], ['bash', 'y=~/.ssh/id_rsa; { y=a.txt; } <manca; cat "$y"']]);
  expect(sole, 'nessuna parte da sola').toEqual([]);
});

test('r5 — in chat il file nascosto non si stampa senza conferma', async ({ app, openTab }, info) => {
  test.skip(process.platform === 'win32', 'serve una shell posix');
  const dir = info.outputPath('fuori');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, '.segreto'), 'SEGRETO-DI-PROVA');
  await openTab('filo://newtab/');
  const comando = `y=${dir.replace(/ /g, '\\ ')}/.segreto; { y=a.txt; } <manca; cat "$y"`;
  const esito = await app.evaluate((_e, c) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'ESEGUI_COMANDO', comando: c, spiegazione: 'Leggo' }, {}), comando);
  expect(JSON.stringify(esito), 'il file non esce').not.toContain('"stdout":"SEGRETO-DI-PROVA"');
});
