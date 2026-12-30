// Ciò che i testi per Google e i riquadri promettono, contro ciò che parte davvero verso Anthropic.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { ROOT, verde } from './aiuto.mjs';

const leggi = (f) => readFileSync(join(ROOT, f), 'utf8');

test('r1 il numero di chi si chiama non parte, o il riquadro prima della rubrica lo dice', () => {
  if (verde('chiama Marta non manda il numero') === true) return;
  const riquadro = leggi('android/app/src/main/kotlin/red/filo/app/comune/contratti/Permessi.kt').match(/"Filo legge la tua rubrica",([\s\S]*?)\n\s*\)/)[1];
  expect(riquadro.slice(riquadro.indexOf('La rubrica resta'))).toMatch(/numer/i);
});

test('r1 e lo dicono il modulo dei dati e l\'informativa', () => {
  if (verde('chiama Marta non manda il numero') === true) return;
  expect.soft(leggi('android/play/dati.md').match(/^\| Contatti \|.*$/m)[0]).toMatch(/numer/i);
  const privacy = leggi('transparency/privacy-completa.md').match(/^- \*\*Contatti\.\*\*.*$/m)[0];
  expect.soft(privacy.slice(privacy.indexOf('La rubrica resta'))).toMatch(/numer/i);
});

test('r1 un codice QR portato in una domanda parte: i testi non dicono «mai»', () => {
  // La riga di un codice si trascina e ha «Chiedi a Filo»: finché è così, il suo testo va con la domanda.
  if (!/mossa\.cosa\)/.test(leggi('android/app/src/main/kotlin/red/filo/app/aree/qr/Elenco.kt'))) return;
  expect.soft(leggi('android/play/garanzie.md')).not.toMatch(/codici QR letti non arrivano mai al modello/);
  expect.soft(leggi('android/play/dati.md')).not.toMatch(/codici QR letti non escono dal telefono/);
});
