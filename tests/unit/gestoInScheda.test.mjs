// #2890.3 — il gesto partito nella scheda (src/preload/rilascio-file.js): quando finisce, e cosa vale al rilascio se il
// segno arriva da un altro frame in ritardo. Nell'app quel ritardo non si provoca: prima del drop Chromium rifà un
// dragover, e il segno arrivato prima lo ferma già lì. Qui una finestra finta con cattura e bolla.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const radice = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
require(join(radice, 'src/shared/tipiImmagine.js'));
const osserva = require(join(radice, 'src/preload/rilascio-file.js'));

function bersaglio() {
  const ascolti = [];
  return {
    nodeType: 1, localName: 'div', ascolti,
    addEventListener(type, fn, opt) {
      ascolti.push({ type, fn, capture: opt === true || !!(opt && opt.capture), once: !!(opt && opt.once) });
    },
    removeEventListener(type, fn) {
      const i = ascolti.findIndex((a) => a.type === type && a.fn === fn);
      if (i >= 0) ascolti.splice(i, 1);
    },
  };
}

// Cattura poi bolla: un ascolto aggiunto durante la cattura arriva in bolla, come nel browser.
function lancia(t, e) {
  for (const capture of [true, false]) {
    for (const a of t.ascolti.filter((x) => x.type === e.type && x.capture === capture)) {
      if (e.fermato) return e;
      if (a.once) t.removeEventListener(a.type, a.fn);
      a.fn(e);
    }
  }
  return e;
}

function evento(type, extra = {}) {
  const e = {
    type, isTrusted: true, defaultPrevented: false, fermato: false, target: { nodeType: 1, localName: 'div' },
    dataTransfer: { types: ['Files'], files: [{ name: 'foto.png' }], items: [{ kind: 'file', type: 'image/png' }] },
    ...extra,
  };
  e.preventDefault = () => { e.defaultPrevented = true; };
  e.stopImmediatePropagation = () => { e.fermato = true; };
  return e;
}

function scheda() {
  const win = bersaglio();
  const inviati = [];
  const canali = {};
  const consegnati = [];
  const ipc = { send: (c, v) => inviati.push([c, v]), on: (c, fn) => { canali[c] = fn; } };
  osserva(win, { pronta: () => true, consegna: (f) => consegnati.push(f), ipc });
  const dalMain = (si) => canali['filo:gesto-in-scheda']({}, si);
  return { win, inviati, consegnati, dalMain };
}

test('il segno del via arrivato da un altro frame dopo il passaggio vale al rilascio: il file resta alla pagina', () => {
  // 'dopo': la pagina ha accettato il passaggio ma il drop non lo prende.
  const a = scheda();
  a.win.addEventListener('dragover', (e) => e.preventDefault());
  lancia(a.win, evento('dragover'));
  a.dalMain(true);
  const drop = lancia(a.win, evento('drop'));
  assert.deepEqual(a.consegnati, [], 'il file della pagina è finito alla chat');
  assert.equal(drop.defaultPrevented, true);

  // 'subito': nessuno ha accettato il passaggio, lo aveva preso Filo.
  const b = scheda();
  const sopra = evento('dragover');
  lancia(b.win, sopra);
  b.dalMain(true);
  lancia(b.win, evento('drop'));
  assert.deepEqual(b.consegnati, [], 'il file della pagina è finito alla chat');

  // Senza segno lo stesso rilascio va alla chat: la prova sopra non passa per caso.
  const c = scheda();
  lancia(c.win, evento('dragover'));
  lancia(c.win, evento('drop'));
  assert.equal(c.consegnati.length, 1);
});

test('una pedina tolta dalla pagina: il suo dragend, che la finestra non sente, chiude il gesto per tutta la scheda', () => {
  const s = scheda();
  const pedina = bersaglio();
  lancia(s.win, evento('dragstart', { composedPath: () => [pedina, s.win] }));
  assert.deepEqual(s.inviati, [['filo:gesto-trascinamento', true]]);
  lancia(pedina, evento('dragend'));
  assert.deepEqual(s.inviati.at(-1), ['filo:gesto-trascinamento', false]);
  // Una foto da un altro programma, subito dopo, va alla chat.
  lancia(s.win, evento('dragover'));
  lancia(s.win, evento('drop'));
  assert.equal(s.consegnati.length, 1);
});

test('il documento da cui parte il gesto se ne va: chiude il gesto; uno che il via l’ha solo saputo no', () => {
  const fonte = scheda();
  lancia(fonte.win, evento('dragstart', { composedPath: () => [bersaglio()] }));
  lancia(fonte.win, evento('pagehide'));
  assert.deepEqual(fonte.inviati.at(-1), ['filo:gesto-trascinamento', false]);

  const altro = scheda();
  altro.dalMain(true);
  lancia(altro.win, evento('pagehide'));
  assert.deepEqual(altro.inviati, [], 'un riquadro che se ne va ha chiuso il gesto partito dalla pagina');
});
