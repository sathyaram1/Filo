// Giro 2 di #1733: un rilievo esterno non finisce mai nel riassunto senza che nessuno lo dica.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
require(resolve(ROOT, 'src', 'shared', 'feedbackTransitions.js'));
require(resolve(ROOT, 'src', 'shared', 'verifierRound.js'));
const R = globalThis.SN_VERIFIER_ROUND;
const BSN = String.fromCharCode(92) + 'n';

// Letto come rilievo o respinto: vanno bene tutti e due, il silenzio no.
function visto(testo) {
  const p = R.parseFindings(testo);
  return p.findings.length + (p.rifiutati || []).length + R.unparsedLevelLines(testo).length > 0;
}

for (const prefisso of ['1)', '(a)', '_', '__']) {
  test(`r1 dopo una barra-n citata, l'esterno attaccato al prefisso «${prefisso}» si legge o si respinge`, () => {
    const chiusa = prefisso.startsWith('_') ? prefisso : '';
    expect(visto(`Provato il pulsante "Salva"${BSN}${prefisso}[e]${chiusa} il contatore sbaglia`)).toBe(true);
  });
}

for (const sede of ['[esterno]', '[Esterno]', '[ext]', '[interno]']) {
  test(`r1 la sede scritta per esteso, ${sede}, a inizio riga si legge o si respinge`, () => {
    expect(visto(`Provato il salvataggio.\n${sede} il contatore sbaglia`)).toBe(true);
    expect(visto(`Provato il salvataggio.\n- ${sede} il contatore sbaglia`)).toBe(true);
  });
}
