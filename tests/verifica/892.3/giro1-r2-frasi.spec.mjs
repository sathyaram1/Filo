// Verifica #892.3, giro 1, rilievo 2: le frasi sulla modalità terminale dicono quello che succede.
// Un comando che cancella senza cestino, anche battuto a mano, vuole la parola «conferma» (tests/terminale-a-mano.spec.mjs).

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..', '..');

function paragrafoPreferenze() {
  const html = readFileSync(path.join(ROOT, 'src', 'pages', 'preferences', 'preferences.html'), 'utf8');
  const i = html.indexOf('<h2>Modalità terminale</h2>');
  const p = html.slice(i, html.indexOf('</p>', i));
  return p.replace(/<[^>]+>/g, '');
}

test('r2 Preferenze: una cancellazione battuta a mano non è detta da «un OK»', async () => {
  const p = paragrafoPreferenze();
  expect(p, 'le Preferenze devono dire che cancellare senza cestino vuole sempre la parola «conferma»')
    .toMatch(/cancell[^.]*(sempre|cestino)[^.]*«conferma»|«conferma»[^.]*(sempre|cestino)[^.]*cancell/);
});

test('r2 la domanda per accendere la modalità e le Preferenze dicono la stessa cosa sul comando che Filo non riconosce', async () => {
  const sorgente = readFileSync(path.join(ROOT, 'src', 'shared', 'preferences.js'), 'utf8');
  const i = sorgente.indexOf("scrive: ['terminal.enabled']");
  const rischio = sorgente.slice(i, sorgente.indexOf('build(', i));
  const prefDiceOk = /comando che non riconosce ti chiede un OK/.test(paragrafoPreferenze());
  const rischioDiceParola = /comando che non riconosce devi scrivere «conferma»/.test(rischio);
  expect(prefDiceOk && rischioDiceParola, 'una dice un OK, l\'altra la parola «conferma»').toBe(false);
});
