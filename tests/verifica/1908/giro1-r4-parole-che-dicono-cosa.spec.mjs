// Verifica #1908 giro 1, r4: il titolo e le parole non dicono cosa si concede. Fidarsi di un sito fa scrivere «aggiungi amazon.it»
// invece di «fidati di amazon.it»; senza un'etichetta fissa le parole sono la prima del nome della preferenza («allenta
// Filo»); per un file dal nome senza lettere sono l'estensione («elimina txt»).
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const titolo = (r) => r.titolo.map((x) => (typeof x === 'string' ? x : x.dato)).join('');
const esegui = (app, a) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION(x, {}), a);
const pref = (app, chiave, valore) => esegui(app, { type: 'IMPOSTA_PREFERENZA', chiave, valore });

test('r4 fidarsi di amazon.it: il titolo e le parole dicono «fidarsi»', async ({ app }) => {
  const r = await pref(app, 'siti_di_cui_ti_fidi', 'aggiungi amazon.it');
  expect(r.needsConfirm).toBe(3);
  expect(titolo(r.riquadro)).toBe('Fidarsi di amazon.it?');
  expect(r.riquadro.parole).toBe('fidati di amazon.it');
});

test('r4 le parole di ogni protezione dicono la cosa che si concede', async ({ app }) => {
  for (const [chiave, sbagliate] of [['altre_applicazioni', 'allenta Filo'], ['lettura_pagine_accessi', 'allenta Pagine'], ['strumenti_sviluppatori', 'allenta Strumenti']]) {
    const r = await pref(app, chiave, 'si');
    expect(r.needsConfirm, chiave).toBe(3);
    expect(r.riquadro.parole, chiave).not.toBe(sbagliate);
  }
});

test('r4 un file dal nome senza lettere non si cancella scrivendo la sua estensione', async ({ app }) => {
  const f = join(cartellaInCasa('filo-v1908-r4-'), '🎉.txt');
  writeFileSync(f, 'x');
  const r = await esegui(app, { type: 'ELIMINA_FILE', percorsi: [f], per_sempre: true });
  expect(r.needsConfirm).toBe(3);
  expect(r.riquadro.parole, 'ogni file di testo avrebbe le stesse parole').not.toBe('elimina txt');
});
