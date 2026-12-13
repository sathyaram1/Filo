// #3131 — regole del disegno delle icone (src/styles/ICONS.md § Regole del disegno): due chiavi di SN_ICONS non hanno lo
// stesso disegno, nemmeno spostato di un'unità, salvo le coppie volute qui sotto col motivo; la barra obliqua che
// attraversa l'icona vuol dire spento, bloccato o nascosto, e nient'altro.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { forma, interno, stessoDisegno, puntiDelPercorso } from '../helpers/geometriaIcone.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
require(join(ROOT, 'src', 'shared', 'icons.js'));
const ICONS = globalThis.SN_ICONS;

// Distanza (in unità della griglia 24×24) entro cui due disegni sono lo stesso: prende il tratto spostato o
// ridimensionato di poco (readAloud e volume, export e reopen erano a 0,6 e 1,1; terminal e run a 1,6).
const SOGLIA = 1.6;

// Coppie volute: la stessa cosa sotto due nomi, o due stati che si disegnano uguali per scelta.
const chiave = (a, b) => [a, b].sort().join('|');
const VOLUTE = new Map([
  ['filoLogo|openForLater', '«Salvati per dopo» mostra il logo: è Filo che li tiene'],
  ['editor|note', 'l\'editor è anche il posto degli appunti: stessa cosa'],
  ['caretDown|expand', 'la freccetta di una tendina è lo stesso «apri sotto»'],
  ['wifi|reteAltro', 'una rete Wi-Fi senza categoria è il Wi-Fi e basta'],
  ['wifi|reteSegnale', 'la forza del segnale sono gli archi del Wi-Fi, velati oltre la tacca'],
  ['reteAltro|reteSegnale', 'tutte e due sono gli archi del Wi-Fi'],
  ['bluetooth|dispAltro', 'un dispositivo Bluetooth senza categoria è la runa e basta'],
].map(([k, perche]) => [chiave(...k.split('|')), perche]));

const nomi = Object.keys(ICONS).filter((k) => typeof ICONS[k] === 'function');
const forme = new Map(nomi.map((k) => [k, forma(interno(ICONS[k](24)))]));

test('due icone diverse non hanno lo stesso disegno, salvo le coppie volute', () => {
  const uguali = [];
  for (let i = 0; i < nomi.length; i++) {
    for (let j = i + 1; j < nomi.length; j++) {
      const [a, b] = [nomi[i], nomi[j]];
      if (stessoDisegno(forme.get(a), forme.get(b), SOGLIA) && !VOLUTE.has(chiave(a, b))) uguali.push(chiave(a, b));
    }
  }
  assert.deepEqual(uguali, [], 'disegni uguali per due icone: ridisegnane una, o scrivi la coppia in VOLUTE col motivo');
});

test('ogni coppia voluta è ancora uguale (una che non lo è più si toglie dall\'elenco)', () => {
  for (const [k, perche] of VOLUTE) {
    const [a, b] = k.split('|');
    assert.ok(forme.has(a) && forme.has(b), `${k}: una delle due icone non c'è più`);
    assert.ok(stessoDisegno(forme.get(a), forme.get(b), SOGLIA), `${k} non è più lo stesso disegno (${perche})`);
  }
});

// La barra: un tratto dritto lungo almeno 16 unità a 45°, che nessun altro tratto lungo incrocia (la X di Chiudi no).
function barre(svg) {
  const tratti = [];
  for (const m of interno(svg).matchAll(/<path\b[^>]*\sd="([^"]*)"/g)) {
    const p = puntiDelPercorso(m[1]);
    if (p.length < 2) continue;
    const [x0, y0] = p[0];
    const [x1, y1] = p[p.length - 1];
    const dx = x1 - x0, dy = y1 - y0;
    const dritto = p.every(([x, y]) => Math.abs((x - x0) * dy - (y - y0) * dx) / (Math.hypot(dx, dy) || 1) < 0.2);
    if (dritto && Math.hypot(dx, dy) >= 16 && Math.abs(Math.abs(dx) - Math.abs(dy)) < 2) tratti.push(Math.sign(dx * dy));
  }
  return tratti.length === 1 ? 1 : 0;
}

// Le icone di uno stato spento, bloccato o nascosto: solo queste portano la barra.
const SPENTE = /Off$|^blocked$/;

test('la barra obliqua sta solo sulle icone di spento, bloccato o nascosto', () => {
  const conBarra = nomi.filter((k) => barre(ICONS[k](24)));
  for (const k of ['wifiOff', 'bluetoothOff', 'globeOff', 'eyeOff', 'blocked']) assert.ok(conBarra.includes(k), `${k}: la barra non si riconosce`);
  assert.deepEqual(conBarra.filter((k) => !SPENTE.test(k)), [], 'una barra obliqua su un\'icona che non dice spento, bloccato o nascosto');
});
