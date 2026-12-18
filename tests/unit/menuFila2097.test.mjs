// #2097 — le voci del tasto destro della fila che non sono della linguetta né del «+», e quelle dell'avviso della
// suoneria: ogni voce ha un verbo dell'elenco unico, e compare solo dove può funzionare.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(root, 'src', 'shared', 'disposizioneIcone.js'));
require(join(root, 'src', 'renderer', 'menu-fila.js'));
require(join(root, 'src', 'shared', 'suoneriaTempi.js'));
require(join(root, 'src', 'renderer', 'suoneria.js'));
const D = globalThis.SN_DISPOSIZIONE_ICONE;
const F = globalThis.SN_MENU_FILA;
const S = globalThis.SN_SUONERIA_SHELL;
const etichette = (voci) => voci.filter((v) => v.type !== 'griglia').map((v) => v.label);

function verbiVeri(voci) {
  for (const v of voci) {
    if (v.type === 'griglia') { assert.ok(D.OGGETTI[v.oggetto], `oggetto «${v.oggetto}» senza la sua frase`); continue; }
    assert.ok(D.VERBI[v.verbo], `«${v.label}»: il verbo «${v.verbo}» non è nell'elenco`);
  }
}

test('vuoto della fila: nuova scheda, riapri (spenta senza schede chiuse, come nel «+»), barra laterale', () => {
  const con = F.vociFila(true);
  verbiVeri(con);
  assert.deepEqual(etichette(con), ['Nuova scheda', 'Riapri scheda chiusa', 'Barra laterale']);
  assert.equal(con.find((v) => v.label === 'Riapri scheda chiusa').action, 'reopen-closed-tab');
  assert.equal(F.vociFila(false).find((v) => v.label === 'Riapri scheda chiusa').disabled, true);
});

test('incognito e finestra: le voci e i nomi dei pulsanti di adesso', () => {
  verbiVeri(F.vociIncognito());
  assert.deepEqual(etichette(F.vociIncognito()), ['Chiudi la finestra in incognito', 'Apri una finestra normale']);
  const f = F.vociFinestra({ riduci: 'Minimizza', ingrandisci: 'Esci da schermo intero' });
  verbiVeri(f);
  assert.deepEqual(etichette(f), ['Minimizza', 'Esci da schermo intero', 'Chiudi la finestra', 'Esci da Filo']);
});

test('un punto senza menu suo dà quello della fila; badge e pulsanti il loro', () => {
  const el = (sel) => ({ closest: (q) => (q === sel ? {} : null) });
  globalThis.Element = function Element() {};
  const finto = (sel) => Object.setPrototypeOf(el(sel), globalThis.Element.prototype);
  assert.equal(F.menuPer(finto('#incognito-badge')), 'incognito');
  assert.equal(F.menuPer(finto('.window-controls')), 'finestra');
  assert.equal(F.menuPer(finto('.altro')), 'fila');
  assert.equal(F.menuPer(null), 'fila');
});

test('suoneria: Ferma per scadenza, Ripeti solo con un timer, Apri nel filo solo con una conversazione', () => {
  const uno = S.vociDelMenu([{ id: 'a', label: 'Pasta', kind: 'timer', chat: 'c1' }]);
  verbiVeri(uno);
  assert.deepEqual(etichette(uno), ['Ferma', 'Posponi di 5 minuti', 'Posponi di 10 minuti', 'Ripeti con la stessa durata',
    'Apri nel filo', 'Apri i timer', 'Cambia suoneria']);
  const sveglie = S.vociDelMenu([{ id: 'a', label: 'Palestra', kind: 'alarm' }, { id: 'b', label: '', kind: 'alarm' }]);
  assert.deepEqual(etichette(sveglie), ['Ferma «Palestra»', 'Ferma «Sveglia»', 'Posponi di 5 minuti', 'Posponi di 10 minuti',
    'Apri le sveglie', 'Cambia suoneria']);
  assert.equal(sveglie[0].di, '2 scadenze');
});
