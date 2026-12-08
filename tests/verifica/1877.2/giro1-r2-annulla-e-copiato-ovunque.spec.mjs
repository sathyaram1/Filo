// Verifica #1877.2 giro 1, rilievo 2: il tempo che le Preferenze promettono per «Annulla» e «Copiato» non vale nell'angolo della finestra né in Gestione.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const require = createRequire(import.meta.url);
require(join(ROOT, 'src/shared/avvisiTempo.js'));
const A = globalThis.SN_AVVISI;
const notif = { durationSec: 10 };
const promesso = A.esempi(notif);
// Come la pila dell'angolo calcola un avviso coi pulsanti che chiede la sua durata (durationSec di chi lo manda).
const angolo = (sec) => A.durata(sec * 1000, { sec: notif.durationSec, pulsante: true });

test('r2 gli avvisi con «Annulla» nell\'angolo restano quanto dicono le Preferenze', () => {
  expect(angolo(8), 'segnalazione automatica con «Annulla»').toBe(promesso.pulsante);
  expect(angolo(10), 'eccezione di un sito con «Annulla»').toBe(promesso.pulsante);
  expect(angolo(10), 'nome di uno scaricamento rimesso, con «Annulla»').toBe(promesso.pulsante);
});

test('r2 «Copiato» in Gestione resta quanto dicono le Preferenze', () => {
  // L'avviso di Gestione chiede almeno 4,5 s con la durata standard.
  expect(A.durata(4500, { sec: notif.durationSec }), '«Copiato» in Gestione').toBe(promesso.breve);
});
