// Verifica #1733, giro 1, rilievo 1: una critica arrivata su una riga sola, coi due caratteri barra-n al posto degli a
// capo, non deve perdere in silenzio un rilievo esterno: o si legge, o la critica è respinta.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

createRequire(import.meta.url)(resolve(process.cwd(), 'src/shared/verifierRound.js'));
const R = globalThis.SN_VERIFIER_ROUND;
const esito = (critica) => {
  if (R.testoRilieviNonRiconosciuti(critica)) return 'respinta';
  const n = R.parseFindings(critica).findings.length;
  return n ? `${n} rilievi` : 'perso nel riassunto';
};

const CASI = [
  ['uno spazio', 'Provato: il salvataggio funziona. \\n[e] Il contatore conta doppio.'],
  ['una virgoletta', 'Provato il pulsante "Salva"\\n[e] Il contatore conta doppio.'],
  ['un apice', "Provato l'incolla di 'testo'\\n[e] Il contatore conta doppio."],
  ['un accento grave', 'Provato: `Salva`\\n[e] Il contatore conta doppio.'],
  ['una barra', 'Provato: apri/chiudi/\\n[e] Il contatore conta doppio.'],
];

for (const [prima, critica] of CASI) {
  test(`r1 il rilievo esterno dopo la barra-n non si perde quando prima c'è ${prima}`, () => {
    expect(['1 rilievi', 'respinta']).toContain(esito(critica));
  });
}

test('r1 tre esterni di seguito non si perdono tutti per una virgoletta nel secondo', () => {
  expect(['3 rilievi', 'respinta']).toContain(esito('Provato: tutto.\\n[e] Uno.\\n[e] Il pulsante "Salva"\\n[e] Tre.'));
});
