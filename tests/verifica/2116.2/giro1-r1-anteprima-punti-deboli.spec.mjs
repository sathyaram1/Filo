// Prova del giro 1 su #2116.2: il riquadro del feedback non mostra la foto prima dell'invio, quindi nessuna
// frase della privacy sullo screenshot del feedback rimanda a un'anteprima. Non apre Filo: legge i tre testi
// che l'utente vede (documento, pagina del sito, copia dentro l'app).

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const FONTI = [
  'transparency/privacy-completa.md',
  'site/transparency/privacy-completa.html',
  'src/shared/transparency.js',
];

test('r1 nessuna frase della privacy sullo screenshot del feedback rimanda a un\'anteprima', () => {
  for (const f of FONTI) {
    const righe = readFileSync(resolve(ROOT, f), 'utf8').split('\n')
      .filter((r) => /screenshot del feedback/i.test(r) && /anteprima/i.test(r));
    expect(righe.map((r) => r.trim().slice(0, 200)), `${f} promette ancora un'anteprima della foto`).toEqual([]);
  }
});
