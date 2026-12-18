// Unit test per src/shared/filoUi.js (SN_FILO_UI) — #514.
//
// Due domande diverse sullo stesso marchio, e la differenza è chi risponde.
// `is`/`inside` leggono l'attributo nel documento: lì un sito che se lo mette
// addosso al massimo si esclude dalla traduzione. `aperti()` risponde a «questo
// pezzo l'ho disegnato io?», e a quella domanda l'attributo non può rispondere:
// il documento è del sito. Un sito che si marcava un elemento invisibile e se
// lo toglieva a ogni Esc teneva l'utente dentro allo schermo intero a tempo
// indeterminato. Da qui in poi conta solo chi è passato da `mark()`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
require('../../src/shared/filoUi.js');
const UI = globalThis.SN_FILO_UI;

// Un elemento finto: quel tanto che serve al marchio e all'elenco.
function elemento(attaccato = true) {
  return {
    attrs: {},
    isConnected: attaccato,
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
  };
}

test('SN_FILO_UI espone mark/is/inside/aperti', () => {
  assert.ok(UI);
  for (const fn of ['mark', 'is', 'inside', 'aperti']) {
    assert.equal(typeof UI[fn], 'function', `manca ${fn}`);
  }
});

test('mark scrive l\'attributo e restituisce l\'elemento, così si incatena', () => {
  const el = elemento();
  assert.equal(UI.mark(el), el);
  assert.equal(el.getAttribute(UI.ATTR), '1');
  assert.equal(UI.is(el), true);
});

test('aperti() elenca quelle marcate e ancora attaccate, non le altre', () => {
  const viva = UI.mark(elemento(true));
  const chiusa = UI.mark(elemento(true));
  assert.ok(UI.aperti().includes(viva));
  assert.ok(UI.aperti().includes(chiusa));

  chiusa.isConnected = false;
  const dopo = UI.aperti();
  assert.ok(dopo.includes(viva), 'la radice ancora attaccata deve restare nell\'elenco');
  assert.ok(!dopo.includes(chiusa), 'la radice staccata è uscita di scena');
});

test('un elemento che si è messo l\'attributo da solo NON entra nell\'elenco', () => {
  // È il sito ostile: si traveste da riquadro di Filo scrivendosi l'attributo
  // addosso, senza passare da mark(). Per `is` è marcato (e va bene, si esclude
  // solo dalla traduzione), per `aperti()` non esiste.
  const finto = elemento(true);
  finto.setAttribute(UI.ATTR, '1');
  assert.equal(UI.is(finto), true, 'l\'attributo c\'è, e chi cammina lo salta');
  assert.ok(!UI.aperti().includes(finto), 'ma non l\'abbiamo disegnato noi: fuori dall\'elenco');
});

test('l\'elenco non cresce senza fine: oltre il tetto cadono le più vecchie', () => {
  const prima = UI.mark(elemento(true));
  const tante = [];
  for (let i = 0; i < 300; i++) tante.push(UI.mark(elemento(true)));
  const elenco = UI.aperti();
  assert.ok(elenco.length <= 256, `elenco cresciuto a ${elenco.length}`);
  assert.ok(!elenco.includes(prima), 'la più vecchia doveva uscire per prima');
  assert.ok(elenco.includes(tante[tante.length - 1]), 'l\'ultima marcata deve esserci');
});

test('mark() non pota: una radice marcata prima di essere attaccata sopravvive', () => {
  // Quasi tutti creano l'elemento, lo marcano e SOLO DOPO lo attaccano. Se
  // mark() buttasse via le staccate, butterebbe via proprio il riquadro che sta
  // per nascere.
  const nascente = UI.mark(elemento(false));
  UI.mark(elemento(true));
  nascente.isConnected = true;
  assert.ok(UI.aperti().includes(nascente));
});

// ── onMark: chi deve prepararsi PRIMA che l'utente prema un tasto ────────────
// Sopra lo schermo pieno di un sito l'Esc il browser se lo mangia per uscire, e
// nessun riquadro di Filo lo vede mai (#514, giro 10). Il tasto va CHIESTO nel
// momento in cui il riquadro nasce, quindi serve saperlo: `mark()` è l'unico
// punto da cui passano tutti, e da lì l'avviso arriva senza che chi scrive il
// riquadro numero otto debba ricordarsi di niente.
test('onMark avvisa chi si è iscritto, con l\'elemento appena marcato', () => {
  const visti = [];
  const stop = UI.onMark((el) => visti.push(el));
  const uno = UI.mark(elemento());
  const due = UI.mark(elemento());
  assert.deepEqual(visti, [uno, due]);
  stop();
  UI.mark(elemento());
  assert.equal(visti.length, 2, 'disiscritto: non arriva più niente');
});

test('un osservatore che esplode non ferma mark()', () => {
  const stop = UI.onMark(() => { throw new Error('rotto'); });
  const el = elemento();
  assert.equal(UI.mark(el), el, 'il marchio va messo comunque');
  assert.equal(UI.is(el), true);
  stop();
});

test('onMark ignora chi non passa una funzione e restituisce sempre un disiscrivi', () => {
  assert.equal(typeof UI.onMark(null), 'function');
  assert.equal(typeof UI.onMark('ciao'), 'function');
  UI.onMark(undefined)();
});

// #1071 — i riquadri chiusi di Filo ricevono i gesti veri e quelli che fabbrica Filo stesso (l'Incolla del menu che
// scrive nel campo), mai quelli del sito: la differenza la tiene un elenco nel mondo isolato, che il sito non tocca.
test('veroONostro: passa un evento vero o uno segnato da nostro(), non un finto qualsiasi', () => {
  assert.equal(UI.veroONostro({ isTrusted: true }), true);
  const finto = { isTrusted: false };
  assert.equal(UI.veroONostro(finto), false);
  const fatto = UI.nostro({ isTrusted: false });
  assert.equal(UI.veroONostro(fatto), true);
  assert.equal(UI.veroONostro({ isTrusted: false }), false, 'un altro oggetto uguale non è nell\'elenco');
  assert.equal(UI.veroONostro(null), false);
});

test('ombra(): radice chiusa registrata, l\'host lo dice con un attributo, ombraDi() la ritrova solo da qui', () => {
  const host = elemento(true);
  let modo = null;
  const radice = { tipo: 'radice' };
  host.attachShadow = ({ mode }) => { modo = mode; return radice; };
  assert.equal(UI.ombra(host), radice);
  assert.equal(modo, 'closed');
  assert.equal(host.getAttribute(UI.RIQUADRO), '');
  assert.equal(UI.ombraDi(host), radice);
  assert.equal(UI.ombraDi(elemento(true)), null);
});

// #2460: l'ombra dei segni del correttore sta nel documento del sito, e lì l'attributo dice «un riquadro fuori dallo strato».
test('ombra() di uno strato senza campi: registrata, ma l\'host non si dichiara riquadro', () => {
  const host = elemento(true);
  const radice = { tipo: 'radice' };
  host.attachShadow = () => radice;
  assert.equal(UI.ombra(host, { riquadro: false }), radice);
  assert.equal(host.getAttribute(UI.RIQUADRO), null);
  assert.equal(UI.ombraDi(host), radice);
});

test('bersaglio(): dall\'host scende al nodo sotto il puntatore, o al fuoco se il gesto è da tastiera', () => {
  const campo = { nome: 'campo' };
  const bottone = { nome: 'bottone' };
  const host = elemento(true);
  host.attachShadow = () => ({ elementFromPoint: (x, y) => (x === 10 && y === 20 ? bottone : null), activeElement: campo });
  UI.ombra(host);
  const evento = (extra) => ({ composedPath: () => [host], target: host, ...extra });
  assert.equal(UI.bersaglio(evento({ clientX: 10, clientY: 20, detail: 1 })), bottone);
  assert.equal(UI.bersaglio(evento({ key: 'z' })), campo, 'un tasto: il campo col fuoco');
  assert.equal(UI.bersaglio(evento({ clientX: 0, clientY: 0, detail: 0 })), campo, 'un clic da tastiera: il fuoco');
  const altro = { composedPath: () => [bottone], target: bottone };
  assert.equal(UI.bersaglio(altro), bottone, 'fuori dai riquadri resta il nodo dell\'evento');
});

// #1509: inserimenti, composizione, incolla e trascinamento nati in un riquadro chiuso portavano il testo al sito.
test('il ponte di page-preload ascolta tutti e soli gli EVENTI_DEL_RIQUADRO', () => {
  const sorgente = readFileSync(new URL('../../src/preload/page-preload.js', import.meta.url), 'utf8');
  const i = sorgente.indexOf('UI.eventoNelRiquadro(e)');
  assert.ok(i > 0, 'il ponte chiama eventoNelRiquadro');
  const ciclo = sorgente.slice(sorgente.lastIndexOf('for (const tipo of [', i), i);
  const tipi = [...ciclo.slice(0, ciclo.indexOf(']')).matchAll(/'([A-Za-z]+)'/g)].map((m) => m[1]);
  assert.deepEqual([...tipi].sort(), [...UI.EVENTI_DEL_RIQUADRO].sort());
  for (const t of ['keydown', 'beforeinput', 'input', 'compositionstart', 'compositionupdate', 'compositionend', 'paste', 'dragstart', 'drop', 'textInput']) {
    assert.ok(UI.EVENTI_DEL_RIQUADRO.includes(t), t);
  }
});

test('eventoNelRiquadro(): il vero si ferma e al campo va una copia nostra non composed; il finto si ferma e basta', () => {
  const prima = globalThis.InputEvent;
  globalThis.InputEvent = class { constructor(tipo, init) { Object.assign(this, init, { type: tipo, isTrusted: false }); } };
  try {
    const arrivate = [];
    const campo = { dispatchEvent: (ev) => { arrivate.push(ev); ev.defaultPrevented = ev.data === 'annulla'; return true; } };
    const host = elemento(true);
    host.attachShadow = () => ({ elementFromPoint: () => null, activeElement: campo });
    UI.ombra(host);
    const evento = (extra) => {
      const e = { type: 'beforeinput', composedPath: () => [host], target: host, cancelable: true, getTargetRanges: () => [], ...extra };
      e.stopImmediatePropagation = () => { e.fermato = true; };
      e.preventDefault = () => { e.annullato = true; };
      return e;
    };
    const vero = evento({ isTrusted: true, data: 'segreto', inputType: 'insertText' });
    UI.eventoNelRiquadro(vero);
    assert.equal(vero.fermato, true, 'il sito non lo vede');
    assert.equal(arrivate.length, 1);
    assert.equal(arrivate[0].data, 'segreto');
    assert.equal(arrivate[0].inputType, 'insertText');
    assert.equal(arrivate[0].composed, false, 'la copia non esce dallo shadow');
    assert.equal(UI.veroONostro(arrivate[0]), true, 'gli ascolti di Filo la accettano');
    assert.notEqual(vero.annullato, true);

    const annullato = evento({ isTrusted: true, data: 'annulla' });
    UI.eventoNelRiquadro(annullato);
    assert.equal(annullato.annullato, true, 'una copia annullata annulla l\'originale');

    const finto = evento({ isTrusted: false, data: 'dal sito' });
    UI.eventoNelRiquadro(finto);
    assert.equal(finto.fermato, true);
    assert.equal(arrivate.length, 2, 'un evento finto non diventa nostro');

    const fuori = evento({ isTrusted: true, composedPath: () => [elemento(true)], data: 'del sito' });
    UI.eventoNelRiquadro(fuori);
    assert.notEqual(fuori.fermato, true, 'fuori dai riquadri non si tocca niente');

    // La selezione trascinata fuori dalla casella: il sito non la legge, e il trascinamento resta del browser.
    const trascinata = evento({ type: 'dragstart', isTrusted: true });
    UI.eventoNelRiquadro(trascinata);
    assert.equal(trascinata.fermato, true);
    assert.equal(arrivate.length, 2, 'dragstart si ferma senza copia');
    assert.notEqual(trascinata.annullato, true);

    const esc = evento({ type: 'keyup', isTrusted: true, key: 'Escape' });
    UI.eventoNelRiquadro(esc);
    assert.notEqual(esc.fermato, true, 'l\'Esc resta di tutti');
  } finally {
    globalThis.InputEvent = prima;
  }
});

test('chiaveDiBozza(): la bozza porta l\'origine del sito; le pagine di Filo tengono la loro; senza origine niente', () => {
  const prima = globalThis.location;
  try {
    globalThis.location = { protocol: 'https:', origin: 'https://sito.example' };
    assert.equal(UI.chiaveDiBozza('sn_feedback_draft_text'), 'sn_feedback_draft_text@https://sito.example');
    globalThis.location = { protocol: 'filo:', origin: 'filo://newtab' };
    assert.equal(UI.chiaveDiBozza('sn_feedback_draft_text'), 'sn_feedback_draft_text');
    globalThis.location = { protocol: 'data:', origin: 'null' };
    assert.equal(UI.chiaveDiBozza('sn_feedback_draft_text'), null);
  } finally {
    globalThis.location = prima;
  }
});

// #2299: un foglio nominato fuori dall'elenco degli strati sui siti spariva senza avviso.
test('ogni foglio chiesto per uno strato chiuso sta nell\'elenco unico degli strati, e i riquadri non ne tengono una copia', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const radice = fileURLToPath(new URL('../../src', import.meta.url));
  const elenco = UI.FOGLI_DEGLI_STRATI;
  assert.ok(Array.isArray(elenco) && elenco.includes('popup.css'));
  for (const f of elenco) assert.ok(fs.existsSync(path.join(radice, 'styles', f)), f);
  for (const dir of ['content', 'shared']) {
    for (const nome of fs.readdirSync(path.join(radice, dir)).filter((n) => n.endsWith('.js'))) {
      const testo = fs.readFileSync(path.join(radice, dir, nome), 'utf8');
      for (const m of testo.matchAll(/fogliChiusi\(\s*\[([^\]]*)\]/g)) {
        for (const f of m[1].match(/[\w-]+\.css/g) || []) assert.ok(elenco.includes(f), `${dir}/${nome}: ${f}`);
      }
      if (nome !== 'filoUi.js') assert.ok(!/\[[^\]]*'popup\.css'[^\]]*'spellcheck\.css'/.test(testo), `${dir}/${nome} ricopia l'elenco`);
    }
  }
});
