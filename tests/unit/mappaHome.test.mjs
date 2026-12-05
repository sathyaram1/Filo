// #2363 — la mappa della home che l'assistente ha nel prompt («COM'È FATTO») segue la home vera: ogni app, carta e voce
// del computer della griglia ci sta col suo nome, e le zone che descrive esistono. Se la home cambia e la mappa no,
// questa prova diventa rossa: si aggiorna la mappa in src/shared/constants.js (PROMPTS.filoChatStatic).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['constants.js', 'sistema.js', 'carteHome.js']) require(join(ROOT, 'src', 'shared', f));
const C = globalThis.SN_CARTE_HOME;

function mappa() {
  const tutto = globalThis.SN_CONST.PROMPTS.filoChatStatic();
  const da = tutto.indexOf('═══ COM\'È FATTO ═══');
  const a = tutto.indexOf('═══', da + 20);
  assert.ok(da >= 0 && a > da, 'la sezione COM\'È FATTO c\'è');
  return tutto.slice(da, a);
}

test('ogni app, carta e voce del computer della home è nella mappa, col suo nome', () => {
  const m = mappa();
  const nomi = [...C.CARTE, ...C.TASTI, ...C.SISTEMA, C.SEGNALAZIONI].map((x) => x.titolo);
  for (const n of nomi) assert.ok(m.includes(n), `«${n}» manca nella mappa della home`);
});

test('la mappa dice la forma vera della griglia e le zone che la home ha', () => {
  const m = mappa();
  const numeri = { 3: 'tre', 20: 'venti' };
  assert.ok(numeri[C.COLONNE] && m.includes(`${numeri[C.COLONNE]} colonne`), 'colonne della griglia');
  assert.ok(numeri[C.CELLE] && m.includes(`${numeri[C.CELLE]} posti`), 'posti della griglia');
  const html = readFileSync(join(ROOT, 'src', 'pages', 'dashboard', 'dashboard.html'), 'utf8');
  for (const id of ['left', 'center', 'right', 'altro', 'tieni', 'cercaFilo', 'inputForm', 'ripiegaChat']) {
    assert.match(html, new RegExp(`id="${id}"`), `la home ha #${id}`);
  }
  assert.match(m, /a sinistra le carte/);
  assert.match(m, /a destra, sempre visibile, la griglia/);
  assert.match(m, /In basso il campo dove ti scrive/);
});

test('niente barra degli indirizzi: la mappa lo dice perché la shell la tiene nascosta', () => {
  const shell = readFileSync(join(ROOT, 'src', 'renderer', 'shell.js'), 'utf8');
  assert.match(shell, /function applyChrome\([^)]*\) \{\s*const compact = true;/);
  assert.match(mappa(), /In nessuna pagina c'è una barra degli indirizzi/);
});

test('la mappa manda a guardare la schermata invece di ricostruirla', () => {
  assert.match(mappa(), /computer\(guarda\) \(finestra «Filo»/);
});
