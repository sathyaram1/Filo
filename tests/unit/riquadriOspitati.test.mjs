// #1438 — Il lato main dei riquadri a cui Filo l'ha portato chi li ospita: ciò che il riquadro manda arriva ai gestori
// come suo, solo da un genitore diretto della stessa origine; ciò che gli si manda passa dal genitore.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { CANALI } = require('../../src/preload/riquadri-ospitati.js');

// Una classe per prova: il modulo corregge `send` sul prototipo dei frame, come su quello di WebFrameMain.
function classeDeiFrame(registro) {
  return class FrameFinto {
    constructor(routingId, origin, url, parent = null) {
      Object.assign(this, { processId: 7, routingId, origin, url, parent, detached: false, frameToken: `t${routingId}`, inviati: [], frames: [] });
      if (parent) parent.frames.push(this);
      registro.set(this.frameToken, this);
    }
    send(canale, ...argomenti) { this.inviati.push([canale, ...argomenti]); }
  };
}

function ambiente() {
  const frames = new Map();
  const FrameFinto = classeDeiFrame(frames);
  delete require.cache[require.resolve('../../src/main/services/riquadriOspitati.js')];
  const R = require('../../src/main/services/riquadriOspitati.js');
  const ipcMain = new EventEmitter();
  ipcMain._invokeHandlers = new Map();
  ipcMain.handle = (c, fn) => ipcMain._invokeHandlers.set(c, fn);
  const app = new EventEmitter();
  const wc = new EventEmitter();
  wc.ipc = new EventEmitter();
  wc.ipc._invokeHandlers = new Map();
  const pagina = new FrameFinto(1, 'https://sito.example', 'https://sito.example/');
  const figlio = new FrameFinto(2, 'https://sito.example', 'https://sito.example/riquadro', pagina);
  const altro = new FrameFinto(3, 'https://altro.example', 'https://altro.example/', pagina);
  const webFrameMain = {
    fromFrameToken: (_pid, t) => frames.get(t) || null,
    fromId: (_pid, rid) => [...frames.values()].find((f) => f.routingId === rid) || null,
  };
  R.installa({ app, ipcMain, webFrameMain, webContents: { getAllWebContents: () => [] } });
  app.emit('web-contents-created', {}, wc);
  return { R, ipcMain, wc, pagina, figlio, altro, FrameFinto, dal: (frame) => ({ sender: wc, senderFrame: frame, processId: 7 }) };
}

test('un messaggio del riquadro arriva ai gestori della scheda e del main col riquadro come mittente', () => {
  const { ipcMain, wc, pagina, figlio, dal } = ambiente();
  const visti = [];
  ipcMain.on('filo:prova', (e, x) => visti.push(['main', e.senderFrame, x]));
  wc.ipc.on('filo:prova', (e, x) => visti.push(['scheda', e.senderFrame, x]));
  ipcMain.emit(CANALI.invia, dal(pagina), figlio.frameToken, 'filo:prova', [42]);
  assert.deepEqual(visti.map((v) => v[0]).sort(), ['main', 'scheda']);
  assert.ok(visti.every((v) => v[1] === figlio && v[2] === 42));
});

test('solo un figlio diretto della stessa origine: un altro sito, o un frame che non è suo, non parla per lui', () => {
  const { ipcMain, pagina, figlio, altro, dal } = ambiente();
  let n = 0;
  ipcMain.on('filo:prova', () => { n++; });
  ipcMain.emit(CANALI.invia, dal(pagina), altro.frameToken, 'filo:prova', []);
  ipcMain.emit(CANALI.invia, dal(figlio), figlio.frameToken, 'filo:prova', []);
  ipcMain.emit(CANALI.invia, dal(pagina), 'nessuno', 'filo:prova', []);
  assert.equal(n, 0);
});

test('la risposta sincrona torna al riquadro; un canale che nessuno ascolta non lo lascia fermo', () => {
  const { ipcMain, pagina, figlio, dal } = ambiente();
  ipcMain.on('filo:quanto', (e, x) => { e.returnValue = x * 2; });
  const e1 = dal(pagina);
  ipcMain.emit(CANALI.sincrono, e1, figlio.frameToken, 'filo:quanto', [21]);
  assert.equal(e1.returnValue, 42);
  const e2 = { ...dal(pagina), returnValue: 'mai impostato' };
  ipcMain.emit(CANALI.sincrono, e2, figlio.frameToken, 'filo:nessuno', []);
  assert.equal(e2.returnValue, undefined);
});

test('invoke: risponde il gestore registrato, quello della scheda prima di quello del main', async () => {
  const { ipcMain, wc, pagina, figlio, dal } = ambiente();
  ipcMain.handle('filo:chiedi', (e, x) => `main ${x} ${e.senderFrame.routingId}`);
  const invoca = ipcMain._invokeHandlers.get(CANALI.invoca);
  assert.equal(await invoca(dal(pagina), figlio.frameToken, 'filo:chiedi', ['a']), 'main a 2');
  wc.ipc._invokeHandlers.set('filo:chiedi', async () => 'scheda');
  assert.equal(await invoca(dal(pagina), figlio.frameToken, 'filo:chiedi', []), 'scheda');
  assert.throws(() => invoca(dal(pagina), figlio.frameToken, 'filo:manca', []), /No handler/);
});

test('ciò che si manda al riquadro ospitato passa dal genitore; cambiata pagina, il riquadro torna a ricevere da sé', () => {
  const { ipcMain, wc, pagina, figlio, dal } = ambiente();
  ipcMain.emit(CANALI.invia, dal(pagina), figlio.frameToken, 'filo:ciao', []);
  figlio.send('filo:broadcast', { type: 'x' });
  assert.deepEqual(figlio.inviati, []);
  assert.deepEqual(pagina.inviati.at(-1), [CANALI.arriva, figlio.frameToken, 'filo:broadcast', [{ type: 'x' }]]);
  wc.emit('did-frame-navigate', {}, 'https://sito.example/altra', 200, 'OK', false, 7, 2);
  figlio.send('filo:broadcast', { type: 'y' });
  assert.deepEqual(figlio.inviati, [['filo:broadcast', { type: 'y' }]]);
});

test('a caricamento finito il genitore guarda solo nei figli della sua origine, con un documento che il preload conosce', () => {
  const { wc, pagina, FrameFinto } = ambiente();
  const vuoto = new FrameFinto(4, 'https://sito.example', 'about:blank', pagina);
  const scritto = new FrameFinto(5, 'https://sito.example', 'about:srcdoc', pagina);
  const prima = pagina.inviati.length;
  for (const rid of [2, 3, 4, 5]) wc.emit('did-frame-finish-load', {}, false, 7, rid);
  assert.deepEqual(pagina.inviati.slice(prima).map((x) => x[1]), ['t2', scritto.frameToken]);
  assert.equal(vuoto.inviati.length, 0);
});

// #1726.1: un'immagine lenta, o che non arriva mai, non tiene Filo fuori dal riquadro: il genitore guarda già al commit.
test('al commit del documento il genitore guarda già nel figlio della sua origine, senza aspettare il caricamento finito', () => {
  const { wc, pagina } = ambiente();
  const prima = pagina.inviati.length;
  wc.emit('did-frame-navigate', {}, 'https://sito.example/riquadro', 200, 'OK', false, 7, 2);
  wc.emit('did-frame-navigate', {}, 'https://altro.example/', 200, 'OK', false, 7, 3);
  wc.emit('did-frame-navigate', {}, 'https://sito.example/', 200, 'OK', true, 7, 1);
  assert.deepEqual(pagina.inviati.slice(prima), [[CANALI.controlla, 't2']]);
});
