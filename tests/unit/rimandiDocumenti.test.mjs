// Un rimando a un file che non c'è manda chi legge nel vuoto (#1105, #1676): gli script di package.json e l'indice dei
// documenti di lavoro puntano a file veri, e i due attrezzi dell'owner rari ma vitali hanno un comando col nome.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { descriviEsitoServer, COME_SI_RIFA_LA_PAROLA } from '../../scripts/bake-default-config.mjs';

const radice = fileURLToPath(new URL('../../', import.meta.url));
const pacchetto = JSON.parse(readFileSync(join(radice, 'package.json'), 'utf8'));

test('ogni script «node <file>» di package.json punta a un file che c\'è', () => {
  const lanci = Object.entries(pacchetto.scripts)
    .map(([nome, cmd]) => [nome, (String(cmd).match(/^node (\S+)/) || [])[1]])
    .filter(([, file]) => file);
  assert.ok(lanci.length > 10, `trovati solo ${lanci.length} script: la lettura non funziona più`);
  for (const [nome, file] of lanci) assert.ok(existsSync(join(radice, file)), `${nome} lancia ${file}, che non c'è`);
});

test('le parole d\'ordine delle routine e le regole Consent-O-Matic hanno il loro comando', () => {
  assert.equal(pacchetto.scripts['routine:chiavi'], 'node scripts/routine-keys.mjs');
  assert.equal(pacchetto.scripts['vendor:consent'], 'node scripts/aggiorna-consent-o-matic.mjs');
  assert.match(readFileSync(join(radice, 'docs', 'ROUTINE-AUTH-SPEC.md'), 'utf8'), /npm run routine:chiavi -- revoca/);
  assert.match(readFileSync(join(radice, 'src', 'main', 'services', 'consentRules.js'), 'utf8'), /npm run vendor:consent/);
});

test('la costruzione senza parola d\'ordine, o con una rifiutata, dice come se ne fa una nuova', () => {
  assert.match(COME_SI_RIFA_LA_PAROLA, /npm run routine:chiavi -- crea .* build/);
  for (const stato of ['passphrase-assente', 'rifiutato']) {
    assert.ok(descriviEsitoServer({ stato }).includes(COME_SI_RIFA_LA_PAROLA), stato);
  }
});

test('l\'indice dei documenti di lavoro rimanda solo a file che ci sono', () => {
  const indice = readFileSync(join(radice, 'docs', 'README.md'), 'utf8');
  const link = [...indice.matchAll(/\]\(([^)\s#]+)\)/g)].map((m) => m[1]).filter((l) => !/^[a-z]+:/.test(l));
  assert.ok(link.length > 3, `trovati solo ${link.length} rimandi`);
  for (const l of link) assert.ok(existsSync(join(radice, 'docs', l)), `docs/README.md rimanda a ${l}, che non c'è`);
});
