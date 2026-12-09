// Verifica #3069, giro 1: nelle pagine di Filo «Copia l’indirizzo» scritto con l'apostrofo tipografico (fonti citate
// nella chat, risultati della ricerca e coda della home) prende l'indirizzo: è Condividi, non i due fogli.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

test('r3 «Copia l’indirizzo» con l\'apostrofo tipografico è Condividi, come con quello dritto', () => {
  globalThis.self = globalThis;
  require('../../../src/shared/disposizioneIcone.js');
  const D = globalThis.SN_DISPOSIZIONE_ICONE;
  expect(D.verboDellEtichetta('Copia l\'indirizzo').verbo).toBe('share');
  for (const etichetta of ['Copia l’indirizzo', 'Copia l’indirizzo del sito']) {
    expect(D.verboDellEtichetta(etichetta).verbo, etichetta).toBe('share');
  }
});
