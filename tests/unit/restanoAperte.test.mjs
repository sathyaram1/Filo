// SN_RESTANO_APERTE (#1695, #2086): il conto e la frase delle schede rimaste aperte dopo una chiusura in blocco chiesta
// in chat, uguali nel diario (#413) e nella riga che il modello legge dopo un OK.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileDelleAttivita } from '../helpers/sorgenteAttivita.mjs';
import { sorgenteHandlers } from '../helpers/sorgenteHandlers.mjs';
import { fileDeiLivelli } from '../helpers/sorgenteLivelli.mjs';

const require = createRequire(import.meta.url);
const R = require('../../src/shared/restanoAperte.js');

test('conto per motivo, vuoto senza schede rimaste', () => {
  assert.deepEqual(R.conto([]), {});
  assert.deepEqual(R.conto(undefined), {});
  assert.deepEqual(R.conto(['testo', 'sempre', 'testo']), { restano: 3, restanoPer: { testo: 2, sempre: 1 } });
});

test('la frase nomina ogni motivo col suo numero', () => {
  assert.equal(R.frase({}), '');
  assert.equal(R.frase(R.conto(['testo'])), 'una resta aperta col testo non inviato');
  assert.equal(R.frase(R.conto(['testo', 'sempre', 'sempre'])),
    'una resta aperta col testo non inviato, 2 restano aperte, sono di siti tenuti sempre aperti');
  assert.equal(R.frase({ restano: 2 }), '2 restano aperte');
});

test('diario, riga dopo l\'OK e esito per il modello usano lo stesso modulo, senza copie', () => {
  // Le parole del diario, in diretta e nella chat riaperta, le dice SN_ESITO (#1294).
  const diario = readFileSync(new URL('../../src/shared/esitoAzione.js', import.meta.url), 'utf8');
  const livelli = readFileSync(new URL('../../src/shared/actionLevelsSchede.js', import.meta.url), 'utf8');
  const handlers = sorgenteHandlers();
  assert.match(diario, /SN_RESTANO_APERTE/);
  assert.match(livelli, /SN_RESTANO_APERTE/);
  for (const f of ['../../src/shared/esitoAzione.js', '../../src/shared/righeAttivita.js',
    ...fileDelleAttivita().map((n) => `../../src/pages/dashboard/${n}`), ...fileDeiLivelli().map((n) => `../../src/shared/${n}`)]) {
    assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /restano aperte col testo|bloccata e l'ho lasciata/, f);
  }
  assert.match(handlers, /restanoAperte\.js'\)\.conto/);
});

// #2086 — la bloccata lasciata da una chiusura in blocco si dice per prima, con le parole dell'owner.
test('la bloccata lasciata si dice: «una era bloccata e l\'ho lasciata»', () => {
  assert.equal(R.frase(R.conto(['bloccata'])), 'una era bloccata e l\'ho lasciata');
  assert.equal(R.frase(R.conto(['testo', 'bloccata', 'bloccata'])),
    '2 erano bloccate e le ho lasciate, una resta aperta col testo non inviato');
  require('../../src/shared/actionLevels.js');
  const L = globalThis.SN_ACTION_LEVELS;
  assert.equal(L.describeDone({ type: 'CHIUDI_SCHEDE', _output: { chiuse: 2, ...R.conto(['bloccata']) } }),
    'Chiuse 2 schede: restano nel filo della home; una era bloccata e l\'ho lasciata');
  assert.equal(L.describeDone({ type: 'CHIUDI_SCHEDE', _output: { chiuse: 1, bloccate: 1 } }),
    'Chiusa una scheda (era bloccata): resta nel filo della home');
});

// #2092.1 — «era bloccata» fra le chiuse: un conto solo per conferma, diario e risposta al modello.
test('le bloccate chiuse si dicono con una frase sola, uguale in conferma, diario e risposta al modello', () => {
  assert.equal(R.bloccateChiuse({ chiuse: 2 }), '');
  assert.equal(R.bloccateChiuse({ chiuse: 1, bloccate: 1 }), 'era bloccata');
  assert.equal(R.bloccateChiuse({ chiuse: 3, bloccate: 1 }), 'una era bloccata');
  assert.equal(R.bloccateChiuse({ chiuse: 3, bloccate: 2 }), '2 erano bloccate');
  require('../../src/shared/actionLevels.js');
  require('../../src/shared/righeAttivita.js');
  const L = globalThis.SN_ACTION_LEVELS;
  for (const o of [{ chiuse: 1, bloccate: 1 }, { chiuse: 3, bloccate: 1 }, { chiuse: 3, bloccate: 2 }]) {
    const frase = R.bloccateChiuse(o);
    assert.ok(L.describeDone({ type: 'CHIUDI_SCHEDE', _output: o }).includes(`(${frase})`), `conferma ${JSON.stringify(o)}`);
    assert.ok(globalThis.SN_RIGHE_ATTIVITA.riga({ type: 'CHIUDI_SCHEDE', _output: o }).text.includes(`· ${frase}`), `diario ${JSON.stringify(o)}`);
  }
  // La risposta al modello vive nel main: la prende dallo stesso modulo, e nessuno dei tre ne tiene una copia.
  const modello = readFileSync(new URL('../../src/main/services/osservazioniPerModello.js', import.meta.url), 'utf8');
  assert.match(modello, /restanoAperte\.js'\)\.bloccateChiuse\(o\)/);
  for (const f of [...fileDeiLivelli().map((n) => `../../src/shared/${n}`), '../../src/shared/righeAttivita.js', '../../src/main/services/osservazioniPerModello.js']) {
    assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /erano bloccate`|una era bloccata'|era bloccata\)'/, f);
  }
});
