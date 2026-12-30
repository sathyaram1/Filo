// #2556 — tutto ciò che il tasto destro lascia scegliere si chiede anche a parole: combinazioni di tasti, ordine
// dall'uso, attesa dell'anteprima, blocco di un'icona, conti d'uso.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
for (const m of ['i18n', 'constants', 'tasti', 'disposizioneIcone', 'combinazioni', 'preferences', 'cambi', 'pulsantiPreferenze', 'actionLevels', 'actionTools']) {
  require(join(ROOT, 'src', 'shared', `${m}.js`));
}
const P = globalThis.SN_PREF;
const L = globalThis.SN_ACTION_LEVELS;
const D = globalThis.SN_DISPOSIZIONE_ICONE;
const chiedi = (v, attuali = {}, chiave = 'combinazione_tasto_destro') => P.buildPreferencePartial(chiave, v, { attuali });

test('una combinazione detta a parole si scrive, in uno o più tasti, e si toglie', () => {
  assert.deepEqual(chiedi('Condividi: Ctrl+Shift+U').partial, { combinazioni: { share: 'Ctrl+Shift+U' } });
  assert.deepEqual(chiedi('Condividi: G poi I').partial, { combinazioni: { share: 'G I' } });
  assert.deepEqual(chiedi('Condividi: nessuna', { combinazioni: { share: 'G I' } }).partial, { combinazioni: { share: '' } });
});

test('una già presa si rifiuta dicendo da chi, un\'icona che non c\'è si rifiuta col suo nome', () => {
  assert.match(chiedi('Condividi: Alt+J', { combinazioni: { search: 'Alt+J' } }).rifiuto, /è già la combinazione di «Cerca»/);
  assert.match(chiedi('Condividi: Alt+T').rifiuto, /[Tt]rad/);
  assert.match(chiedi('Teletrasporto: Alt+J').rifiuto, /«Teletrasporto»/);
  assert.equal(chiedi('Condividi'), null);
});

test('chi la chiama scorciatoia ottiene la stessa cosa, e le quattro di Filo restano dov\'erano', () => {
  const a = P.buildPreferencePartial('scorciatoia', 'Condividi: Ctrl+Shift+U', {});
  assert.deepEqual(a.partial, { combinazioni: { share: 'Ctrl+Shift+U' } });
  const b = P.buildPreferencePartial('scorciatoia', 'Traduci: Ctrl+Shift+U', {});
  assert.deepEqual(Object.keys(b.partial), ['scorciatoie']);
});

test('ordine dall\'uso e attesa dell\'anteprima: acceso, fisso, millisecondi dentro i limiti', () => {
  assert.deepEqual(P.buildPreferencePartial('menu_icone_ordine_uso', 'false').partial, { menuIcone: { ordineUso: false } });
  assert.deepEqual(P.buildPreferencePartial('ordine delle icone', 'fisso').partial, { menuIcone: { ordineUso: false } });
  assert.deepEqual(P.buildPreferencePartial('ordine dall\'uso', 'sì').partial, { menuIcone: { ordineUso: true } });
  assert.deepEqual(P.buildPreferencePartial('menu_icone_anteprima', '400').partial, { menuIcone: { anteprimaMs: 400 } });
  const [, max] = globalThis.SN_CONST.MENU_ICONE_LIMITI.anteprimaMs;
  assert.match(P.buildPreferencePartial('menu_icone_anteprima', String(max + 1)).rifiuto, /è fuori dai limiti: da 0 a/);
});

test('l\'anteprima si spegne e si riaccende con la stessa chiave, e zero resta un\'attesa', () => {
  const chiedi = (v) => P.buildPreferencePartial('menu_icone_anteprima', v).partial;
  assert.deepEqual(chiedi('spenta'), { menuIcone: { anteprima: false } });
  assert.deepEqual(chiedi('accesa'), { menuIcone: { anteprima: true } });
  assert.deepEqual(chiedi('0'), { menuIcone: { anteprimaMs: 0 } });
  const { opzioniMenuIcone } = globalThis.SN_CONST;
  assert.equal(opzioniMenuIcone({ anteprima: false }).anteprima, false);
  assert.equal(opzioniMenuIcone({}).anteprima, true);
});

test('blocca e sblocca un\'icona: le frasi lo dicono, e non passano per uno spostamento', () => {
  const a = (dove) => ({ type: 'SPOSTA_ICONA', icona: 'copy', dove });
  assert.equal(D.bloccoDellAzione(a('Blocca')), true);
  assert.equal(D.bloccoDellAzione(a('sblocca')), false);
  assert.equal(D.bloccoDellAzione(a('barra')), null);
  assert.match(L.describeDone(a('blocca')), /l'uso non la sposta più/);
  assert.match(L.describeDone(a('sblocca')), /torna a spostarsi/);
});

test('i conti d\'uso si azzerano e si rimettono dai pulsanti delle Preferenze', () => {
  const pulsante = (p) => ({ type: 'PULSANTE_PREFERENZE', pulsante: p });
  for (const p of ['azzera_usi_icone', 'rimetti_usi_icone']) {
    assert.equal(globalThis.SN_PULSANTI_PREFERENZE.pulsanteDi(pulsante(p)), p);
    assert.match(L.describeDone(pulsante(p)), /conti d'uso delle icone del tasto destro/);
  }
});
