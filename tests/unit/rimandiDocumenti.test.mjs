// Un rimando a un file che non c'è manda chi legge nel vuoto (#1105, #1676): gli script di package.json e l'indice dei
// documenti di lavoro puntano a file veri, e i due attrezzi dell'owner rari ma vitali hanno un comando col nome.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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

// «FILE.md § sezione» in un commento o in un testo: accorciare un documento lasciava i rimandi al loro posto (#4060).
test('ogni rimando «documento § sezione» trova la sezione', () => {
  const file = execFileSync('git', ['ls-files'], { cwd: radice, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n')
    .filter((f) => /\.(?:md|m?js|html|css|yml|rules)$/.test(f) && !f.startsWith('tests/verifica/') && existsSync(join(radice, f)));
  const documenti = new Map(file.filter((f) => f.endsWith('.md') && !/^(?:patterns|transparency)\//.test(f)).map((f) => [f.split('/').pop(), f]));
  const parole = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const sezioni = (f) => [...readFileSync(join(radice, f), 'utf8').matchAll(/^(?:#+ (.+)|[-\d. ]*\*\*(.+?)\*\*)/gm)].map((m) => m[1] || m[2]);
  const noti = new Map();
  const rotti = [];
  let visti = 0;
  for (const f of file) {
    for (const [, nome, resto] of readFileSync(join(radice, f), 'utf8').matchAll(/([\w-]+(?:\.md)?)`? § ?([^\n]+)/g)) {
      const doc = documenti.get(nome.replace(/(?:\.md)?$/, '.md'));
      const piena = parole(resto).find((p) => p.length > 2);
      if (!doc || !piena && !/^\d/.test(resto)) continue;
      visti += 1;
      if (!noti.has(doc)) noti.set(doc, sezioni(doc));
      const numero = /^\d+[a-z]?(?:\.\d+)*/.exec(resto);
      // Un titolo si cita anche accorciato («§ Mac»): basta che la prima parola piena stia in un titolo.
      const trovata = numero
        ? noti.get(doc).some((s) => new RegExp(`^${numero[0].replace(/\./g, '\\.')}(?![\\da-z])`).test(s))
        : noti.get(doc).some((s) => parole(s).includes(parole(resto).find((p) => p.length > 2)));
      if (!trovata) rotti.push(`${f}: ${nome} § ${resto.slice(0, 40)}`);
    }
  }
  assert.ok(visti > 100, `trovati solo ${visti} rimandi: la lettura non funziona più`);
  assert.deepEqual(rotti, []);
});
