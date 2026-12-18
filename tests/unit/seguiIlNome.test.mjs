// #3069.1: la riga del nome dei menu a icone ha una regola sola (seguiIlNome), usata dai menu delle pagine e da quelli
// della finestra; uscito il puntatore dalle icone, «solo al passaggio» si richiude e «sempre» torna a riposo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src/shared/disposizioneIcone.js'));
const D = globalThis.SN_DISPOSIZIONE_ICONE;

function riga(alPassaggio) {
  const fatti = [];
  const segui = D.seguiIlNome(alPassaggio, {
    apri: () => fatti.push('apri'), chiudi: () => fatti.push('chiudi'),
    scrivi: (d) => fatti.push(`scrivi ${d}`), riposo: () => fatti.push('riposo'),
  });
  return { segui, fatti };
}
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));

test('«sempre»: un\'icona scrive il suo nome, l\'uscita dalle icone torna a riposo subito', () => {
  const { segui, fatti } = riga(false);
  segui('Blocca');
  segui(null);
  assert.deepEqual(fatti, ['scrivi Blocca', 'riposo']);
});

test('«solo al passaggio»: l\'uscita richiude dopo l\'attesa, col nome di prima', async () => {
  const { segui, fatti } = riga(true);
  segui('Blocca');
  segui(null);
  assert.deepEqual(fatti, ['apri', 'scrivi Blocca']);
  await attendi(200);
  assert.deepEqual(fatti, ['apri', 'scrivi Blocca', 'chiudi']);
});

test('«solo al passaggio»: passando da un\'icona all\'altra la riga non si richiude', async () => {
  const { segui, fatti } = riga(true);
  segui('Blocca');
  segui(null);
  await attendi(30);
  segui('Chiudi');
  await attendi(200);
  assert.ok(!fatti.includes('chiudi'), fatti.join(', '));
  assert.equal(fatti.at(-1), 'scrivi Chiudi');
});

test('la regola è una sola: i menu delle pagine la chiamano e quelli della finestra ne portano il sorgente', () => {
  const menu = readFileSync(join(ROOT, 'src/content/menu.js'), 'utf8');
  assert.match(menu, /\.seguiIlNome\(/);
  const { buildHTML } = require(join(ROOT, 'src/main/popup-menu.js'));
  const html = buildHTML([{ type: 'griglia' }, { label: 'Chiudi', action: 'chiudi' }], false);
  assert.ok(html.includes(D.seguiIlNome.toString()), 'la finestra non porta la regola di disposizioneIcone.js');
  // Nessuna delle due tiene un'attesa sua per richiudere la riga.
  for (const testo of [menu, readFileSync(join(ROOT, 'src/main/popup-menu.js'), 'utf8')]) {
    assert.doesNotMatch(testo, /setTimeout\([^)]*(con-nome|spostaPerIlNome)/);
  }
});
