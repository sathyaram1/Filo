// #2097 — le voci del tasto destro della fila che non sono della linguetta né del «+», e quelle dell'avviso della
// suoneria: ogni voce ha un verbo dell'elenco unico, e compare solo dove può funzionare.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
require(join(root, 'src', 'shared', 'icons.js'));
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
  const el = (sel) => ({ closest: (q) => (q.split(',').some((s) => s.trim() === sel) ? {} : null) });
  globalThis.Element = function Element() {};
  const finto = (sel) => Object.setPrototypeOf(el(sel), globalThis.Element.prototype);
  assert.equal(F.menuPer(finto('#incognito-badge')), 'incognito');
  assert.equal(F.menuPer(finto('.window-controls')), 'finestra');
  // Il quadrato della fila a schermo intero, che non sta nel riquadro dei pulsanti della finestra.
  assert.equal(F.menuPer(finto('[data-menu="finestra"]')), 'finestra');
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

// Il menu raccoglie in un'icona sola le voci con lo stesso disegno: qui nessuna resta nascosta sotto un'altra.
test('ogni scelta dei menu nuovi si vede: nessuna sta sotto l\'icona di un\'altra', () => {
  const nascoste = (voci) => D.unDisegnoUnIcona(voci.filter((v) => v.type !== 'griglia' && !v.dato),
    { disegno: (v) => v.icon || v.icona || D.VERBI[v.verbo].icona }).flatMap((g) => g.altre.map((v) => v.label));
  const t = (id, kind, chat) => ({ id, label: id, kind, ...(chat ? { chat } : {}) });
  for (const [nome, voci] of Object.entries({
    fila: F.vociFila(true), incognito: F.vociIncognito(), finestra: F.vociFinestra({}),
    timer: S.vociDelMenu([t('Pasta', 'timer', 'c1')]), sveglia: S.vociDelMenu([t('Palestra', 'alarm', 'c1')]),
    tante: S.vociDelMenu([t('Pasta', 'timer', 'c1'), t('Forno', 'timer'), t('Palestra', 'alarm')]),
    carta: globalThis.SN_SUONERIA_TEMPI.scelte(),
  })) assert.deepEqual(nascoste(voci), [], nome);
  const icone = globalThis.SN_ICONS;
  for (const c of globalThis.SN_SUONERIA_TEMPI.scelte().filter((x) => x.icona)) assert.equal(typeof icone[c.icona], 'function', `${c.icona} non è disegnata`);
});

// Le scelte su chi suona stanno in un posto solo: l'avviso e la carta nella home le prendono di lì.
test('avviso e carta nella home: le stesse scelte su chi suona, scritte una volta', () => {
  const T = globalThis.SN_SUONERIA_TEMPI;
  for (const timer of [true, false]) {
    const avviso = S.vociDelMenu([{ id: 'x', label: 'X', kind: timer ? 'timer' : 'alarm' }]);
    for (const c of T.scelte({ timer })) assert.ok(avviso.some((v) => v.label === c.label && v.verbo === c.verbo), `manca «${c.label}» sull'avviso`);
  }
  const carta = readFileSync(join(root, 'src', 'pages', 'dashboard', 'dashboard-carte.js'), 'utf8');
  assert.match(carta, /SN_SUONERIA_TEMPI\.scelte\(/, 'la carta usa le stesse scelte');
  assert.doesNotMatch(carta, /'Posponi di \d+ minuti'|'Ripeti con la stessa durata'/, 'nessuna copia delle voci nella carta');
});

// Aprire e chiudere dalla fila a schermo intero passa dalla strada della fila della shell, col suo conteggio.
test('la fila a schermo intero apre e chiude dalla stessa strada della fila della shell', () => {
  const fila = readFileSync(join(root, 'src', 'main', 'filaSchermoIntero.js'), 'utf8');
  const ipc = readFileSync(join(root, 'src', 'main', 'ipc.js'), 'utf8');
  for (const [nome, testo] of [['fila a schermo intero', fila], ['ipc della shell', ipc]]) {
    assert.match(testo, /GestiFila\.apri\(|gestiFila'\)\.apri\(/, `${nome}: apre dalla strada comune`);
    assert.match(testo, /GestiFila\.chiudi\(|gestiFila'\)\.chiudi\(/, `${nome}: chiude dalla strada comune`);
  }
  assert.doesNotMatch(fila, /azioniContate|contatoriStrade/, 'nessun conteggio copiato nella fila a schermo intero');
});

// Nomi, icone, lucchetto, larghezze e gesti stanno in un modulo solo: una seconda copia resta indietro alla prima modifica.
test('le due file si disegnano dallo stesso pezzo', () => {
  const r = (f) => readFileSync(join(root, 'src', 'renderer', f), 'utf8');
  for (const f of ['shell', 'fila-schermo-intero']) {
    assert.match(r(`${f}.html`), /src="(?:filo:\/\/shell\/)?fila-schede\.js"/, `${f}.html carica il pezzo comune`);
    assert.match(r(`${f}.html`), /shell\/shell\.css/, `${f}.html usa lo stesso stile`);
    assert.match(r(`${f}.js`), /SN_FILA_SCHEDE\.crea\(/, `${f}.js disegna col pezzo comune`);
    assert.doesNotMatch(r(`${f}.js`), /'Home'|'clic_centrale'|className = 'close'|tabs-tip-close/, `${f}.js: niente copie della fila`);
  }
});
