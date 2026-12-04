// Verifica #1804 giro 1, rilievo 2: un sito che si chiama come una proprietà di ogni oggetto JavaScript («constructor»,
// un nome di rete interna) rompe la frase dello zoom, e con lei l'elenco intero dei cambi recenti.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const m of ['constants', 'contenutoEsterno', 'timeFormat', 'nomiSito', 'storage', 'themeTokens', 'tabColor', 'ttsVoices', 'filoMemory', 'preferences', 'cambi']) {
  require(`../../../src/shared/${m}.js`);
}
const K = globalThis.SN_CAMBI;

test('r2 lo zoom di un sito di nome «constructor» si racconta col suo nome, e i cambi recenti restano leggibili', () => {
  const zoom = { id: 'c1', ts: new Date().toISOString(), tipo: 'zoom', via: 'interfaccia', cambi: [{ chiave: 'zoom:constructor', prima: 100, dopo: 125 }] };
  expect(K.frase(zoom)).toBe('zoom di constructor: 100% → 125%');
  const tema = { id: 'c2', ts: new Date().toISOString(), tipo: 'impostazioni', via: 'chat', cambi: [{ chiave: 'theme', prima: 'light', dopo: 'dark' }] };
  const { righe } = K.righePerModello([zoom, tema]);
  expect(righe.join('\n')).toContain('tema');
});
