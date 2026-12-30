// «Guarda prima» manda ad Anthropic le notifiche di ieri col filtro ancora spento: i testi non dicono che serve accenderlo.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { ROOT, verde } from './aiuto.mjs';

const leggi = (f) => readFileSync(join(ROOT, f), 'utf8');

test('r1 il riquadro delle notifiche e le carte per Google dicono anche la prova sulle notifiche di ieri', () => {
  if (verde('a filtro spento Guarda prima non manda le notifiche di ieri')) return;
  const ieri = /ieri|guarda prima/i;
  const riquadro = leggi('android/app/src/main/kotlin/red/filo/app/comune/contratti/Permessi.kt').match(/"Filo legge le tue notifiche",([\s\S]*?)\n\s*\)/)[1];
  expect.soft(riquadro).toMatch(ieri);
  expect.soft(leggi('android/play/permessi.md').match(/^> .*collects the day's notifications.*$/m)[0]).toMatch(/yesterday|day before/i);
  expect.soft(leggi('android/play/dati.md').split('Tutto il resto è **no**')[1].split('\n\n')[0]).toMatch(ieri);
});
