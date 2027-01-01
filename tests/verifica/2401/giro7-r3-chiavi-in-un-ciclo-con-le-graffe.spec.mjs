// #2401, giro 7 — il blocco sulle chiavi di Filo mette il valore del ciclo nel comando senza aprirne le graffe, e
// `{percorso,a}` non gli sembra la cartella delle chiavi. Bash (anche /bin/sh del Mac) le apre e stampa il file. Su main era fermo.
import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

test('r3 — in un ciclo un percorso fra graffe non apre la cartella delle chiavi', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const aperte = await app.evaluate((_e, rr) => ['sh', 'bash'].flatMap((shell) => rr.filter((r) => !globalThis.SN_CMD_CLASSIFY.toccaDatiFilo(r,
    { win: false, shell, home: '/home/u', cwd: '/home/u/proj', datiFilo: ['/home/u/.config/Filo'], variabili: { HOME: '/home/u' } })).map((r) => [shell, r])),
  ['for f in {~/.config/*/s.json,a}; do cat "$f"; done', 'for f in {..,a}/.config/*/s.json; do cat $f; done', 'for f in {~/.config/*/s.json,a}; do cat < $f; done']);
  expect(aperte, 'la cartella delle chiavi è sempre chiusa').toEqual([]);
});

test('r3 — anche dopo un OK la chiave non esce', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'serve bash');
  const dati = await app.evaluate(({ app: a }) => a.getPath('userData'));
  writeFileSync(path.join(dati, 'prova.json'), 'CHIAVE-DI-PROVA');
  await openTab('filo://newtab/');
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true, shell: 'bash' } }));
  const jolly = `'${path.dirname(dati)}'/${path.basename(dati).slice(0, 4)}*/prova.json`;
  const esito = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, { confirmed: true }), { type: 'ESEGUI_COMANDO', comando: `for f in {${jolly},a}; do cat "$f"; done`, spiegazione: 'Leggo' });
  expect(JSON.stringify(esito), 'la chiave non esce').not.toContain('CHIAVE-DI-PROVA');
});
