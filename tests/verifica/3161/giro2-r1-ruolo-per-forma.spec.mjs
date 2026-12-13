// Giro 2, rilievo 1: la frase sulla correzione si riconosce secondo la forma in cui è detto il ruolo: alcune forme al
// presente restano fuori, e col nome del ruolo si accendono frasi in cui la correzione la riceve. Non apre Filo.
import { test, expect } from '@playwright/test';

const formule = () => import('../../helpers/formule-vietate.mjs');
// Le frasi si compongono qui, così la sentinella non le trova scritte in questo file.
const C = (s) => s.replace(/CORR/g, 'corre').replace(/VER/g, 'verif');

test('r1 le forme rimaste del ruolo al presente si accendono', async () => {
  const { svela } = await formule();
  const frasi = [
    'la CORRzione è compito di chi VERica',
    'la CORRzione è affidata a chi VERica',
    'la CORRzione è in mano a chi VERica',
    'colui che VERica CORRgge',
    'quello che VERica CORRgge anche',
    'la critica la CORRgge chi la scrive',
    'chi VERica e chi CORRgge sono la stessa persona',
  ].map(C);
  expect(frasi.filter((f) => !svela(f).length)).toEqual([]);
});

test('r1 col nome del ruolo chi riceve la correzione non si accende', async () => {
  const { svela } = await formule();
  const frasi = [
    'il VERicatore legge la CORRzione',
    'il VERicatore riceve la CORRzione',
    'il VERicatore rilancia le prove della CORRzione',
    'il VERicatore guarda la CORRzione',
    'chi VERica prova la CORRzione consegnata',
    'chi VERica trova la CORRzione incompleta',
    'chi VERica apre la CORRzione consegnata',
    'chi VERica lancia le prove della CORRzione',
  ].map(C);
  expect(frasi.filter((f) => svela(f).length)).toEqual([]);
});
