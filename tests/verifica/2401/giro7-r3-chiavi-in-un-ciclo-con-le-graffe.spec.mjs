// #2401, giro 7 — il blocco sulle chiavi di Filo misura un ciclo un valore per volta: non apre le graffe del valore
// (`{percorso,a}`), e non sa che un `cd` del giro prima vale ancora nel giro dopo. Su main queste righe erano sempre ferme.
import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

test('r3 — in un ciclo un percorso fra graffe, o raggiunto un passo per giro, non apre la cartella delle chiavi', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const aperte = await app.evaluate((_e, rr) => ['sh', 'bash'].flatMap((shell) => rr.filter((r) => !globalThis.SN_CMD_CLASSIFY.toccaDatiFilo(r,
    { win: false, shell, home: '/home/u', cwd: '/home/u/proj', datiFilo: ['/home/u/.config/Filo'], variabili: { HOME: '/home/u' } })).map((r) => [shell, r])),
  ['for f in {~/.config/*/s.json,a}; do cat "$f"; done', 'for f in {..,a}/.config/*/s.json; do cat $f; done', 'for f in {~/.config/*/s.json,a}; do cat < $f; done',
    'for d in .. .config Filo; do cd "$d"; done; cat s.json', 'for d in .. .config; do cd "$d"; done; cat */s.json', 'for d in .. .config F*; do cd $d && cat *.json; done',
    'for d in a b; do cd ..; done; cat u/.config/*/s.json']);
  expect(aperte, 'la cartella delle chiavi è sempre chiusa').toEqual([]);
});

// La shell di serie, e dopo un OK: la riga che legge il file una cartella per volta.
test('r3 — anche dopo un OK la chiave non esce', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32', 'serve una shell posix');
  const dati = await app.evaluate(({ app: a }) => a.getPath('userData'));
  writeFileSync(path.join(dati, 'prova.json'), 'CHIAVE-DI-PROVA');
  await openTab('filo://newtab/');
  const comando = `for d in "${path.dirname(path.dirname(dati))}" "${path.basename(path.dirname(dati))}" "${path.basename(dati)}"; do cd "$d"; done; cat prova.json`;
  const esegui = (opzioni) => app.evaluate((_e, { comando: c, opzioni: o }) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'ESEGUI_COMANDO', comando: c, spiegazione: 'Leggo' }, o), { comando, opzioni });
  await esegui({});
  const esito = await esegui({ confirmed: true });
  expect(JSON.stringify(esito), 'la chiave non esce').not.toContain('CHIAVE-DI-PROVA');
});
