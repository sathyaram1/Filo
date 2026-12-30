// I contatori del main per il banco (#3182, src/main/misure.js): spenti senza FILO_BANCO non toccano ipcMain; accesi
// contano ogni messaggio da tutte le porte (anche per tipo) e i byte di script e CSS serviti.
// Più gli argomenti dei comandi del banco.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { leggiArgomenti, nomeDellEsito } from '../../scripts/banco.mjs';
import { leggiArgomenti as argomentiConfronto } from '../../scripts/banco-confronta.mjs';
import { leggiArgomenti as argomentiStorico } from '../../scripts/banco-storico.mjs';

const require = createRequire(import.meta.url);
const PERCORSO = require.resolve('../../src/main/misure.js');

function carica(acceso) {
  delete require.cache[PERCORSO];
  const prima = process.env.FILO_BANCO;
  if (acceso) process.env.FILO_BANCO = '1'; else delete process.env.FILO_BANCO;
  try { return require(PERCORSO); } finally { if (prima === undefined) delete process.env.FILO_BANCO; else process.env.FILO_BANCO = prima; }
}

function electronFinto() {
  const ipcMain = new EventEmitter();
  const gestori = new Map();
  ipcMain.handle = (canale, fn) => gestori.set(canale, fn);
  const app = new EventEmitter();
  return { ipcMain, app, webContents: { getAllWebContents: () => [] }, gestori };
}

test('spento (senza FILO_BANCO) non tocca ipcMain e non conta niente', () => {
  const m = carica(false);
  const e = electronFinto();
  const { handle, emit } = e.ipcMain;
  m.installa(e);
  assert.equal(e.ipcMain.handle, handle);
  assert.equal(e.ipcMain.emit, emit);
  assert.equal(e.app.listenerCount('web-contents-created'), 0);
  m.richiesta('/x/a.js');
  m.messaggio('filo:message');
  assert.equal(globalThis.__filoMisure, undefined);
});

function paginaFinta() {
  const wc = new EventEmitter();
  const gestori = new Map();
  wc.ipc = new EventEmitter();
  wc.ipc.handle = (canale, fn) => gestori.set(canale, fn);
  wc.debugger = { isAttached: () => true };
  return { wc, gestori };
}

test('acceso conta messaggi per canale e per tipo da tutte le porte, richieste e byte di script e CSS', async () => {
  const m = carica(true);
  const e = electronFinto();
  m.installa(e);
  try {
    e.ipcMain.handle('filo:message', (_ev, msg) => `ok ${msg.type}`);
    assert.equal(await e.gestori.get('filo:message')({ sender: {} }, { type: 'get_history' }), 'ok get_history');
    // Le porte di una pagina: i messaggi senza risposta (anche quelli che ascolta solo lei, come lo zoom) e le
    // richieste con risposta registrate sulla sua `ipc`.
    const { wc, gestori } = paginaFinta();
    e.app.emit('web-contents-created', {}, wc);
    wc.ipc.handle('strato:barra', () => 'ok');
    assert.equal(await gestori.get('strato:barra')({ sender: wc }, {}), 'ok');
    wc.emit('ipc-message', { sender: wc }, 'filo:zoom-ciao');
    wc.emit('ipc-message', { sender: wc }, 'shell:puntatore', 1);
    wc.emit('ipc-message-sync', { sender: wc }, 'shell:puntatore', 2);
    // Un emit di ipcMain che non viene da una pagina non è un messaggio arrivato.
    e.ipcMain.emit('newListener', 'x', () => {});

    const cartella = cartellaTemporanea('filo-misure-');
    writeFileSync(join(cartella, 'a.js'), 'x'.repeat(1000));
    writeFileSync(join(cartella, 'b.css'), 'y'.repeat(300));
    writeFileSync(join(cartella, 'c.html'), '<p>');
    for (const f of ['a.js', 'b.css', 'c.html']) m.richiesta(join(cartella, f));

    const c = await globalThis.__filoMisure.leggi();
    assert.equal(c.richieste, 3);
    assert.equal(c.byteScript, 1000);
    assert.equal(c.byteCss, 300);
    assert.equal(c.messaggi, 5);
    assert.deepEqual(c.canali, { 'filo:message/get_history': 1, 'strato:barra': 1, 'filo:zoom-ciao': 1, 'shell:puntatore': 2 });
    assert.equal(globalThis.__filoMisure.battito(), 8);
    assert.ok(e.app.listenerCount('web-contents-created') === 1, 'il debugger si aggancia alle pagine nuove');
  } finally {
    delete globalThis.__filoMisure;
  }
});

test('gli argomenti del banco: scenari, ripetizioni, un commit o una cartella, il tetto', () => {
  const o = leggiArgomenti(['avvio', 'chat', '--ripetizioni', '3,6', '--registro', '--tetto-minuti', '20']);
  assert.deepEqual([o.scenari, o.ripetizioni, o.registro, o.tettoMinuti], [['avvio', 'chat'], '3,6', true, 20]);
  assert.equal(leggiArgomenti([]).tettoMinuti, 60);
  assert.match(leggiArgomenti(['--ripetizioni', 'tante']).errore, /min,max/);
  assert.match(leggiArgomenti(['--commit']).errore, /--commit vuole un valore/);
  assert.match(leggiArgomenti(['--commit', 'abc', '--app', '.']).errore, /o l'uno o l'altro/);
  assert.match(leggiArgomenti(['--boh']).errore, /Opzione non capita: --boh/);
  assert.equal(leggiArgomenti(['chat', '--contro', 'origin/main']).contro, 'origin/main');
  assert.match(leggiArgomenti(['--contro', '.', '--registro']).errore, /non va con --contro/);
  assert.equal(nomeDellEsito('abc', false), 'abc');
  assert.equal(nomeDellEsito('abc', true), 'abc-modificato');
  // Due prove diverse sullo stesso commit non si cancellano a vicenda.
  assert.equal(nomeDellEsito('abc', true, 'f00d'), 'abc-modificato-f00d');
  assert.notEqual(nomeDellEsito('abc', true, 'f00d'), nomeDellEsito('abc', true, 'beef'));
  assert.equal(nomeDellEsito('abc', false, 'f00d'), 'abc');
});

test('gli argomenti del confronto e dello storico', () => {
  assert.deepEqual(argomentiConfronto(['origin/main', 'HEAD']), { prima: 'origin/main', dopo: 'HEAD', tutte: false });
  assert.equal(argomentiConfronto(['a', 'b', '--tutte']).tutte, true);
  assert.match(argomentiConfronto(['a']).errore, /Uso: npm run banco:confronta/);
  assert.match(argomentiConfronto(['a', 'b', '--x']).errore, /Opzione non capita: --x/);
  assert.deepEqual(argomentiStorico(['--giorni', '7']), { giorni: 7, json: false });
  assert.match(argomentiStorico(['--giorni', '0']).errore, /intero sopra zero/);
});
