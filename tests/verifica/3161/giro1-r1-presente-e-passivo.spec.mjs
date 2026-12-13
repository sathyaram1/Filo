// Giro 1, rilievo 1: col ruolo al presente la frase si accende solo con pochi verbi scelti, mentre la stessa frase
// col passato si accende sempre; il passivo col presente e qualche forma del tu restano fuori. Non apre Filo.
import { test, expect } from '@playwright/test';

const formule = () => import('../../helpers/formule-vietate.mjs');
// Le frasi si compongono qui, così la sentinella non le trova scritte in questo file.
const PRES = 'chi ' + 'verifica';
const PASS = 'chi ' + 'ha verificato';
const CORR = 'corre' + 'zione';
const CORRETTI = 'corre' + 'tti';

const COL_NOME = [
  (s) => `${s} si occupa della ${CORR}`,
  (s) => `${s} passa poi alla ${CORR}`,
  (s) => `${s} procede con la ${CORR}`,
  (s) => `${s} cura anche la ${CORR}`,
  (s) => `la ${CORR} è di ${s}`,
  (s) => `la ${CORR} resta a ${s}`,
  (s) => `la ${CORR} passa a ${s}`,
  (s) => `la ${CORR} viene fatta da ${s}`,
  (s) => `i rilievi vengono ${CORRETTI} da ${s}`,
  (s) => `i rilievi sono ${CORRETTI} da ${s}`,
];

test('r1 la stessa frase col ruolo al presente si accende come col passato', async () => {
  const { svela } = await formule();
  const solo = COL_NOME.map((f) => [f(PRES), f(PASS)]).filter(([p, q]) => svela(q).length && !svela(p).length).map(([p]) => p);
  expect(solo).toEqual([]);
});

test('r1 il passivo della frase al presente si accende', async () => {
  const { svela } = await formule();
  expect(svela(`i rilievi vengono ${CORRETTI} da ${PRES}`)).not.toEqual([]);
});

test('r1 le altre forme del ruolo e del tu si accendono', async () => {
  const { svela } = await formule();
  const frasi = [
    `chi l'ha verificato lo corre` + `gge`,
    `dopo aver verificato, corre` + `ggi`,
    `finita la verifica corre` + `ggi i rilievi`,
  ];
  expect(frasi.filter((f) => !svela(f).length)).toEqual([]);
});
