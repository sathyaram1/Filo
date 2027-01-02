// #2825: il testo della privacy sul database in Europa resta pronto e applicabile, e non è pubblicato prima del giorno.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applica, giornoValido, leggiTutto } from '../../scripts/privacy-europa.mjs';

const { cambi, testi } = leggiTutto();
const tutto = (t) => Object.values(t).join('\n');
// Dopo la migrazione la bozza è pubblicata: questa prova, la bozza e il comando si tolgono insieme (docs/trasloco-database.md).
const pubblicata = cambi.every((c) => !testi[c.file].includes(c.prima));

test('la bozza si applica ai documenti di adesso: chi cambia una di queste frasi cambia anche la bozza', { skip: pubblicata }, () => {
  const nuovi = applica(testi, cambi, '2027-01-28');
  const t = tutto(nuovi);
  assert.match(t, /Il database\*\* sta in Europa, su più regioni \(Google lo chiama eur3\)/);
  assert.match(t, /Fino al 28 gennaio 2027 stava negli Stati Uniti: la copia rimasta lì viene cancellata il 4 febbraio 2027\./);
  assert.match(t, /Gli allegati dei feedback\*\* stanno negli Stati Uniti/);
  assert.match(t, /Le identità\*\* stanno negli Stati Uniti/);
  assert.doesNotMatch(t, /nam5|per ora negli Stati Uniti|non ancora fatto\. Le identità invece|\{[A-Z_]+\}/);
  for (const f of Object.keys(nuovi)) assert.match(nuovi[f], /^updated: 2027-01-28$/m, f);
});

test('finché la migrazione non è fatta il testo pubblicato dice dove stanno i dati oggi', { skip: pubblicata }, () => {
  assert.match(tutto(testi), /Google lo chiama nam5/);
  assert.doesNotMatch(tutto(testi), /eur3/);
});

test('una frase che non c’è più, o che c’è due volte, ferma tutto', () => {
  const c = [{ file: 'a.md', prima: 'uno', dopo: 'due' }];
  assert.throws(() => applica({ 'a.md': 'zero' }, c, '2027-01-01'), /non trovo «uno/);
  assert.throws(() => applica({ 'a.md': 'uno uno' }, c, '2027-01-01'), /più volte/);
  assert.equal(applica({ 'a.md': 'uno' }, [{ ...c[0], dopo: '{GIORNO}, {FINE_COPIA}' }], '2027-01-01')['a.md'], '1º gennaio 2027, 8 gennaio 2027');
});

test('il giorno si scrive aaaa-mm-gg, ed esiste', () => {
  for (const [s, si] of [['2027-01-28', true], ['2027-02-30', false], ['28/01/2027', false], ['', false], [undefined, false]]) assert.equal(giornoValido(s), si, String(s));
});
