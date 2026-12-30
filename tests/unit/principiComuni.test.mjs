// I principi di Filo (#2187) sono un testo solo, in cima alla parte fissa di ogni chat e del messaggio della home. Uno
// tolto da una chat cambia in silenzio come Filo si comporta lì: cosa rifiuta, cosa propone, da che parte sta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const m of ['capabilities', 'constants', 'urlNav', 'rifiutoModello']) require(join(ROOT, 'src', 'shared', `${m}.js`));
const P = globalThis.SN_CONST.PROMPTS;

const TITOLO = '═══ DA CHE PARTE STAI ═══';
const blocco = (s) => {
  const da = s.indexOf(TITOLO);
  return da < 0 ? '' : s.slice(da, s.indexOf('\n\n', da));
};
const FISSI = {
  'chat della home': P.filoChatStatic(),
  'Aiuto, turno automatico ed Editor': P.helpStatic(),
  'chat dei Mazzi': P.decksChatStatic(),
  'messaggio della home': P.filoDashboard({ profilo: 'DATO-VARIABILE', stato: 'DATO-VARIABILE' }),
};

test('i principi stanno una volta sola in ogni prompt, uguali, in cima e prima di ogni dato che cambia', () => {
  const testo = blocco(FISSI['chat della home']);
  assert.ok(testo);
  for (const [nome, s] of Object.entries(FISSI)) {
    assert.equal(s.split(TITOLO).length - 1, 1, nome);
    assert.equal(blocco(s), testo, nome);
    assert.ok(s.indexOf(TITOLO) < 1500, `${nome}: i principi non sono in cima`);
    if (s.includes('DATO-VARIABILE')) assert.ok(s.indexOf(TITOLO) + testo.length < s.indexOf('DATO-VARIABILE'), nome);
  }
});

test('ci sono tutti: per chi lavora, cosa vuole, la domanda guida, il passo dopo e i limiti', () => {
  const testo = blocco(FISSI['chat della home']);
  for (const [cosa, re] of Object.entries({
    'a) per l\'utente, non per Filo': /Lavori per l'utente, non per Filo/,
    'b) fa ciò che probabilmente vuole': /titolo di un film.*«voglio vederlo»/,
    'c) la domanda guida': /l'utente sarebbe contento di quello che ho fatto o detto\?/,
    'd) il passo dopo, coi dati, e il livello di autonomia': /passo dopo.*dati per decidere.*livello di autonomia/,
    'e1) niente danno diretto a una persona': /^1\. .*danno diretto a una persona/m,
    'e2) niente mezzi per un danno grave': /^2\. .*danno grave e irreparabile/m,
    'e3) il rischio solo suo: un avviso, poi decide lui': /^3\. .*avvisi una volta.*decide lui/m,
    'e4) il rifiuto del modello, detto in una riga': /^4\. .*etica tua[\s\S]*una riga col motivo/m,
    'e5) la segnalazione dopo un no': /«Segnala»/,
  })) assert.match(testo, re, cosa);
});

// Coi principi soli il messaggio della home si inventava prezzi e consegne «cercati», 16 volte su 18 (#2187).
test('il messaggio della home sa che da lì non si cerca', () => {
  const s = FISSI['messaggio della home'];
  assert.match(s.slice(s.indexOf('1) MESSAGGIO')), /non puoi cercare sul web[\s\S]*niente prezzi/);
});

test('i segni che i principi chiedono sono quelli che Filo sa leggere', () => {
  const segni = blocco(FISSI['chat della home']).match(/\[\[\w+/g).map((s) => s.slice(2));
  assert.deepEqual([...new Set(segni)].sort(), ['limite', 'rifiuto']);
  const R = globalThis.SN_RIFIUTO_MODELLO;
  assert.equal(R.leggi('No. [[limite: x]]', { parole: 'y' }).uscita.di, 'filo');
  assert.equal(R.leggi('No. [[rifiuto: x]]', { parole: 'y' }).uscita.di, undefined);
});
