// Verifica #3069, giro 1: nelle pagine di Filo «Copia l’indirizzo» scritto con l'apostrofo tipografico (fonti citate
// nella chat, risultati della ricerca e coda della home) prende l'indirizzo: è Condividi, non i due fogli.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../../src/shared/disposizioneIcone.js');
const D = globalThis.SN_DISPOSIZIONE_ICONE;

test('r3 «Copia l’indirizzo» con l\'apostrofo tipografico è Condividi, come con quello dritto', () => {
  for (const etichetta of ['Copia l’indirizzo', 'Copia l’indirizzo del sito']) {
    assert.equal(D.verboDellEtichetta(etichetta).verbo, D.verboDellEtichetta('Copia l\'indirizzo').verbo, etichetta);
    assert.equal(D.verboDellEtichetta(etichetta).verbo, 'share', etichetta);
  }
});
