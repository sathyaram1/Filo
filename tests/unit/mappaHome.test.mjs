// #2363 — la mappa della home che l'assistente ha nel prompt («COM'È FATTO») segue la home vera: ogni app, carta e voce
// del computer della griglia ci sta col suo nome, e le zone che descrive esistono. Le colonne le scrive
// SN_CARTE_HOME.mappa() dal catalogo; il resto sta in src/shared/promptsChat.js (PROMPTS.filoChatStatic).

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
  for (const id of ['left', 'center', 'right', 'altro', 'tieni', 'cercaFilo', 'inputForm']) {
    assert.match(html, new RegExp(`id="${id}"`), `la home ha #${id}`);
  }
  assert.match(m, /a sinistra le carte/);
  assert.match(m, /a destra la griglia delle app .* sempre visibile o a scomparsa/);
  assert.match(m, /In basso il campo dove ti scrive/);
});

test('niente barra degli indirizzi: la mappa lo dice perché la shell la tiene nascosta', () => {
  const shell = readFileSync(join(ROOT, 'src', 'renderer', 'shell.js'), 'utf8');
  assert.match(shell, /function applyChrome\([^)]*\) \{\s*const compact = true;/);
  assert.match(mappa(), /Non c'è barra degli indirizzi/);
});

// La mappa non è una copia: clic, pastiglie e carte di sinistra le scrive il catalogo, e la home li prende da lì.
test('ogni carta e tasto della griglia ha il suo clic nel catalogo, e la mappa lo dice', () => {
  const m = mappa();
  for (const x of [...C.CARTE, ...C.TASTI]) {
    assert.ok(typeof C.CLIC[x.id] === 'string' && C.CLIC[x.id].trim(), `«${x.titolo}» non dice cosa fa il clic`);
    assert.ok(m.includes(C.CLIC[x.id].split('{')[0].trim()), `il clic di «${x.titolo}» manca nella mappa`);
  }
});

test('le pastiglie delle Impostazioni rapide e le carte di sinistra della home sono quelle che la mappa nomina', () => {
  const m = mappa();
  const carte = readFileSync(join(ROOT, 'src', 'pages', 'dashboard', 'dashboard-carte.js'), 'utf8');
  const sistema = readFileSync(join(ROOT, 'src', 'pages', 'dashboard', 'dashboard-sistema.js'), 'utf8');
  // Le pastiglie della home vengono dal catalogo: nomi e ordine non si riscrivono nella pagina.
  assert.match(carte, /C\.PASTIGLIE\.map\(/);
  assert.match(carte, /C\.INTERRUTTORI\[x\.cosa\]/);
  const perId = /const PER_ID = \{([\s\S]*?)\n {4}\};/.exec(carte);
  assert.ok(perId, 'la tabella delle pastiglie per id');
  const ids = [...perId[1].matchAll(/^\s{6}(\w+):/gm)].map((x) => x[1]);
  assert.deepEqual(ids.sort(), C.PASTIGLIE.map((p) => p.id).sort());
  for (const p of C.PASTIGLIE) assert.ok(m.toLowerCase().includes(p.etichetta.toLowerCase()), `pastiglia «${p.etichetta}» manca nella mappa`);
  const corpo = /function interruttori\(\) \{([\s\S]*?)\n {2}\}/.exec(sistema);
  assert.ok(corpo, 'gli interruttori della home in dashboard-sistema.js');
  const interruttori = [...corpo[1].matchAll(/cosa: '(\w+)'/g)].map((x) => x[1]);
  assert.ok(interruttori.length >= 3, 'gli interruttori della home');
  for (const k of interruttori) assert.ok(C.INTERRUTTORI[k] && m.includes(C.INTERRUTTORI[k]), `interruttore «${k}» senza nome o fuori dalla mappa`);
  // Ogni tipo di carta che la colonna sinistra sa disegnare ha il suo nome nella mappa.
  const tipi = /const PER_TIPO = \{([\s\S]*?)\};/.exec(carte);
  assert.ok(tipi, 'la tabella delle carte di sinistra');
  for (const [, k] of tipi[1].matchAll(/(\w+):/g)) assert.ok(C.ACCADE[k] && m.includes(C.ACCADE[k]), `la carta di sinistra «${k}» manca nella mappa`);
});

test('la mappa manda a guardare la schermata invece di ricostruirla', () => {
  assert.match(mappa(), /computer\(guarda\) \(finestra «Filo»/);
});
