// #2388: le regole di stile delle risposte e le spiegazioni al passaggio stanno in ogni prompt delle chat di Filo,
// scritte una volta sola, e il marcatore che insegnano è quello che il renderer riconosce.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/politicaModelli.js');
require('../../src/shared/constants.js');
require('../../src/shared/filoMarkdown.js');
const P = globalThis.SN_CONST.PROMPTS;

const prompt = {
  'chat della home': P.filoChatStatic(),
  Aiuto: P.helpStatic(),
  Mazzi: P.decksChatStatic(),
  'Spiega (popup)': P.explain({ selection: 'x', sentence: 'y', fxLine: '' }),
  'Spiega a fondo (popup)': P.explainDeep({ selection: 'x', sentence: 'y', fxLine: '' }),
};

const RIGHE = [
  /perché si capisca alla prima lettura in una chat stretta/,
  /Usa un elenco quando le voci si scorrono o si spuntano \(passi, opzioni, una lista\) o quando confronti più cose sugli stessi punti/,
  /Le tabelle qui non si disegnano/,
  // #2272.2 — il tetto vale per le immagini disegnate dal modello; le foto trovate o create le regola il loro esito.
  /Al massimo un'immagine disegnata da te, quella che è la risposta/,
  /lo scrivi \{\{termine\|spiegazione\}\}/,
  /per QUESTO utente/,
  /\(profilo, preferenze, memorie\)/,
  /breve \(una o due frasi\)/,
  /Con parsimonia: mai su parole comuni/,
];

test('#2388 ogni prompt delle chat porta le regole di stile e le spiegazioni al passaggio, una volta', () => {
  for (const [dove, testo] of Object.entries(prompt)) {
    for (const r of RIGHE) assert.match(testo, r, `${dove}: manca ${r}`);
    assert.equal(testo.split('Spiegazioni al passaggio:').length - 1, 1, dove);
    assert.doesNotMatch(testo, /markdown leggero: grassetto, elenchi/, dove);
  }
});

test('#2388 il marcatore che il prompt insegna è quello che il renderer disegna', () => {
  const esempio = /lo scrivi (\{\{termine\|spiegazione\}\})/.exec(prompt['chat della home'])[1];
  assert.match(globalThis.SN_MARKDOWN.render(`Un ${esempio}.`), /<span class="filo-spiega" data-spiega="0" tabindex="0">termine<\/span>/);
});
