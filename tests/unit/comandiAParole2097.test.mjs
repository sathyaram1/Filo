// #2097 — le voci del tasto destro sulla finestra e sugli scaricamenti si chiedono anche a parole: quali comandi conosce
// la chat, quali chiedono conferma, quale scaricamento toccano; e il nome dei tasti che resta dentro la finestra.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = (...p) => join(root, 'src', ...p);
globalThis.chrome = { storage: { local: { async get() { return {}; }, async set() {} } } };
require(src('main', 'services', 'loader.js'));
const O = require(src('main', 'services', 'osservazioniPerModello.js'));
const { COMANDI_CHAT, BarraLaterale } = require(src('main', 'barraLaterale.js'));
const Finestra = require(src('main', 'services', 'comandiFinestra.js'));
const Scaricamenti = require(src('main', 'services', 'scaricamentiAParole.js'));
const AL = globalThis.SN_ACTION_LEVELS;
const azione = (comando, output) => ({ type: 'COMANDO_FINESTRA', comando, ...(output ? { _output: output } : {}) });

test('la chat conosce ogni comando della finestra e degli scaricamenti, e ognuno ha la sua frase', () => {
  const chat = globalThis.SN_ACTION_TOOLS.TOOLS.COMANDO_FINESTRA.properties.comando.enum;
  const muto = AL.describe(azione('inventato'));
  for (const c of [...Finestra.COMANDI, ...Object.keys(Scaricamenti.COMANDI)]) {
    assert.ok(chat.includes(c), `la chat non conosce «${c}»`);
    assert.notEqual(AL.describe(azione(c)), muto, `«${c}» senza la sua frase`);
  }
});

test('chiudere la finestra e uscire chiedono conferma, il resto no', () => {
  for (const c of ['close', 'quit', ' QUIT ']) assert.equal(AL.costoFor(azione(c)), 2, c);
  for (const c of ['maximize', 'restore', 'normal_window', 'minimize', ...Object.keys(Scaricamenti.COMANDI)]) {
    assert.equal(AL.costoFor(azione(c)), 1, c);
  }
});

function finestra({ grande = false, intero = false } = {}) {
  const fatto = [];
  return {
    fatto,
    isDestroyed: () => false,
    isMaximized: () => grande,
    maximize: () => { grande = true; fatto.push('maximize'); },
    unmaximize: () => { grande = false; fatto.push('unmaximize'); },
    close: () => fatto.push('close'),
    _filoTabs: { contentFullscreen: intero, setContentFullscreen(v) { this.contentFullscreen = v; fatto.push(`intero:${v}`); } },
  };
}

test('ingrandisci e rimpicciolisci: fanno, dicono quando era già così, e il quadrato alterna fra i due', () => {
  const w = finestra();
  assert.deepEqual(Finestra.esegui(w, 'restore'), { ok: true, gia: true });
  assert.deepEqual(Finestra.esegui(w, 'maximize'), { ok: true });
  assert.deepEqual(Finestra.esegui(w, 'maximize'), { ok: true, gia: true });
  assert.deepEqual(Finestra.esegui(w, 'restore'), { ok: true });
  Finestra.alterna(w);
  Finestra.alterna(w);
  assert.deepEqual(w.fatto, ['maximize', 'unmaximize', 'maximize', 'unmaximize']);
  // A schermo intero il quadrato ne esce, senza toccare la misura della finestra.
  const i = finestra({ intero: true });
  Finestra.alterna(i);
  assert.deepEqual(i.fatto, ['intero:false']);
  assert.deepEqual(Finestra.esegui(null, 'close'), { ok: false });
  assert.deepEqual(Finestra.esegui(w, 'inventato'), { ok: false });
});

test('chiesto quando è già così: la riga in chat e il testo per il modello lo dicono, e il turno non si chiude muto', () => {
  const RA = globalThis.SN_RIGHE_ATTIVITA;
  const E = globalThis.SN_ESITO;
  // Il cartellino si rivede ogni volta che lo si chiede: non è mai «già così».
  const comandi = ['maximize', 'restore', ...Object.keys(COMANDI_CHAT).filter((c) => c !== 'sidebar_tag'),'tastiera', 'tastiera_chiudi'];
  for (const c of comandi) {
    const res = { executed: true, kept: false, output: { window: c, gia: true } };
    const fatta = { ...azione(c, res.output), _executed: true };
    const detta = RA.riga(fatta).text;
    assert.match(detta, /era(no)? già|non era/, c);
    assert.notEqual(detta, RA.riga({ ...fatta, _output: { window: c } }).text, c);
    assert.equal(E.esitoAzione(fatta), E.FALLITO, `«${c}» non si racconta come fatta`);
    assert.equal(AL.TERMINALI.COMANDO_FINESTRA(res), false, c);
    const modello = O.toolResultText({ action: azione(c), res, rendered: null });
    assert.ok(modello.includes(detta), `${c}: ${modello}`);
    assert.match(modello, /non è cambiato niente/, c);
    // Cambiato davvero: la frase di sempre, e il turno si chiude.
    const vero = { ...res, output: { window: c } };
    assert.equal(AL.TERMINALI.COMANDO_FINESTRA(vero), true, c);
    assert.doesNotMatch(O.toolResultText({ action: azione(c), res: vero, rendered: null }), /non è cambiato niente/, c);
  }
});

test('la barra bloccata ma chiusa col tasto, chiesta bloccata, si riapre: non è «era già così»', async () => {
  const barra = (aperta) => ({
    aperta, opzioni: { bloccata: true }, _tiene: () => true, async blocca() {}, apri() { this.aperta = true; },
  });
  const chiedi = (b) => BarraLaterale.prototype.comandoChat.call(b, 'sidebar_lock');
  assert.equal((await chiedi(barra(true))).gia, true);
  assert.equal((await chiedi(barra(false))).gia, false);
});

const riga = (id, state, altro = {}) => ({ id, state, filename: `${id}.pdf`, url: `https://esempio.test/${id}.pdf`, ...altro });
const ids = (righe, cmd, cerca) => Scaricamenti.scelti(righe, cmd, cerca).map((r) => r.id);

test('quale scaricamento: solo quelli su cui il comando vale, dal più recente, o quello nominato', () => {
  const righe = [riga('mano', 'progressing', { canPause: false }), riga('nuovo', 'progressing'), riga('fermo', 'paused'),
    riga('vecchio', 'progressing'), riga('finito', 'completed')];
  assert.deepEqual(ids(righe, 'download_pause'), ['nuovo', 'vecchio']);
  assert.deepEqual(ids(righe, 'download_resume'), ['fermo']);
  assert.deepEqual(ids(righe, 'download_cancel'), ['mano', 'nuovo', 'fermo', 'vecchio']);
  assert.deepEqual(ids(righe, 'download_pause', ' VECCHIO '), ['vecchio']);
  assert.deepEqual(ids(righe, 'download_pause', 'altro'), []);
  assert.deepEqual(ids(righe, 'inventato'), []);
  // «Riprendi» senza niente in pausa: quello che aspetta, e solo dopo uno fermo (#4307).
  const attese = [riga('caduto', 'interrupted'), riga('finito', 'completed'), riga('aspetta', 'waiting')];
  assert.deepEqual(ids(attese, 'download_resume'), ['aspetta']);
  assert.deepEqual(ids(attese.slice(0, 2), 'download_resume'), ['caduto']);
});

test('il collegamento: prima di uno in corso, poi di uno finito, mai un indirizzo che non è del web', () => {
  assert.deepEqual(ids([riga('finito', 'completed'), riga('scende', 'progressing')], 'download_link'), ['scende']);
  assert.deepEqual(ids([riga('finito', 'completed')], 'download_link'), ['finito']);
  assert.deepEqual(ids([riga('clip', 'progressing', { url: 'file:///tmp/a.mp4' })], 'download_link'), []);
});

test('con più scaricamenti possibili la frase dice che vale l\'ultimo partito, e il modello riparte per dirlo', () => {
  assert.match(AL.describeDone(azione('download_pause', { fra: 3 })), /ultimo partito dei 3/);
  assert.doesNotMatch(AL.describeDone(azione('download_pause', {})), /ultimo partito/);
  assert.equal(AL.TERMINALI.COMANDO_FINESTRA({ executed: true, output: { window: 'download_pause' } }), true);
  assert.equal(AL.TERMINALI.COMANDO_FINESTRA({ executed: true, output: { window: 'download_pause', fra: 2 } }), false);
});

test('il nome di un tasto sta dentro la finestra: a destra si sposta, a sinistra non esce, in mezzo resta dov\'è', () => {
  const { xDentro } = require(src('main', 'popup-tooltip.js'));
  const madre = { x: 100, y: 0, width: 1000, height: 700 };
  assert.equal(xDentro(1050, 152, madre), 948);
  assert.equal(xDentro(400, 152, madre), 400);
  assert.equal(xDentro(60, 152, madre), 100);
  assert.equal(xDentro(500, 1200, madre), 100, 'più largo della finestra: vince l\'inizio della frase');
});

// Attesa, posto e uscita del nome dei tasti stanno in nomi-tasti.js: una seconda copia resta indietro (#2097).
test('la barra e la fila a schermo intero prendono il nome dei tasti dallo stesso pezzo', () => {
  for (const f of ['shell', 'fila-schermo-intero']) {
    const js = readFileSync(src('renderer', `${f}.js`), 'utf8');
    assert.match(readFileSync(src('renderer', `${f}.html`), 'utf8'), /nomi-tasti\.js"/, `${f}.html carica il pezzo comune`);
    assert.match(js, /SN_NOMI_TASTI\.collega\(/, `${f}.js usa il pezzo comune`);
    assert.doesNotMatch(js, /fumetto\.ritardo|tooltipShow\(/, `${f}.js: niente copia di attesa e posto`);
  }
});

test('i pulsanti della finestra passano dagli stessi comandi delle parole', () => {
  const ipc = readFileSync(src('main', 'ipc.js'), 'utf8');
  assert.doesNotMatch(ipc, /\.unmaximize\(|\bapp\.quit\(/, 'nessuna copia dei comandi della finestra');
});
