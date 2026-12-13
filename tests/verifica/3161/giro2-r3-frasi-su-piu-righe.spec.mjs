// Giro 2, rilievo 3: nei file di prova una frase che va a capo si legge unita solo nei commenti con le barre: in un
// commento a blocco, o in una stringa spezzata su due righe, le due metà si leggono separate. Non apre Filo.
import { test, expect } from '@playwright/test';

const formule = () => import('../../helpers/formule-vietate.mjs');
// I pezzi si compongono qui, così la sentinella non li trova scritti in questo file.
const SECONDA = 'passa alla corre' + 'zione dei rilievi';
const PRIMA = 'il verifica' + 'tore, a critica registrata,';

test('r3 un commento a blocco su due righe si legge unito', async () => {
  const { colpeDelFile } = await formule();
  const corpo = `/* ${PRIMA}\n   ${SECONDA} */\nconst x = 1;\n`;
  expect(colpeDelFile('x.spec.mjs', corpo)).not.toEqual([]);
});

test('r3 un commento a blocco in coda a una riga di codice si legge unito', async () => {
  const { colpeDelFile } = await formule();
  const corpo = `const x = 1; /* ${PRIMA}\n   ${SECONDA} */\n`;
  expect(colpeDelFile('x.spec.mjs', corpo)).not.toEqual([]);
});

test('r3 una stringa spezzata su due righe si legge unita', async () => {
  const { colpeDelFile } = await formule();
  const corpo = `const s = '${PRIMA} ' +\n  '${SECONDA}';\n`;
  expect(colpeDelFile('x.spec.mjs', corpo)).not.toEqual([]);
});
