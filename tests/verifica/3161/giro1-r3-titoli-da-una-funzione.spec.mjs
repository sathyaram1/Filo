// Giro 1, rilievo 3: un titolo o un messaggio passato a una funzione d'aiuto che apre la prova, restituito da una
// funzione o assegnato dopo la dichiarazione si stampa a ogni corsa, ma il controllo non lo legge. Non apre Filo.
import { test, expect } from '@playwright/test';

const formule = () => import('../../helpers/formule-vietate.mjs');
// Le aperture si compongono qui, così la sentinella non le scambia per chiamate di questo file.
const APRI_PROVA = 'te' + 'st(';
const APRI_GRUPPO = 'te' + 'st.describe(';
const APRI_CONTROLLO = 'asse' + 'rt.ok(';
const FRASE = JSON.stringify('nessun testo anticipa il seguito del giro');

test("r3 un titolo passato a una funzione d'aiuto si legge", async () => {
  const { colpeDelFile } = await formule();
  const corpo = `function provaRegola(nome, n) {\n  ${APRI_GRUPPO}nome, () => {});\n}\nprovaRegola(${FRASE}, 1);\n`;
  expect(colpeDelFile('x.spec.mjs', corpo)).not.toEqual([]);
});

test("r3 un messaggio passato a una funzione d'aiuto si legge", async () => {
  const { colpeDelFile } = await formule();
  const corpo = `function controlla(x, msg) {\n  ${APRI_CONTROLLO}x, msg);\n}\n${APRI_PROVA}'ok', () => controlla(1, ${FRASE}));\n`;
  expect(colpeDelFile('x.spec.mjs', corpo)).not.toEqual([]);
});

test('r3 un titolo restituito da una funzione si legge', async () => {
  const { colpeDelFile } = await formule();
  const corpo = `const titolo = () => ${FRASE};\n${APRI_PROVA}titolo(), () => {});\n`;
  expect(colpeDelFile('x.spec.mjs', corpo)).not.toEqual([]);
});

test('r3 un titolo assegnato dopo la dichiarazione si legge', async () => {
  const { colpeDelFile } = await formule();
  const corpo = `let t;\nt = ${FRASE};\n${APRI_PROVA}t, () => {});\n`;
  expect(colpeDelFile('x.spec.mjs', corpo)).not.toEqual([]);
});
