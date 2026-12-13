// Gli strumenti per sviluppatori sui siti (#981): il filtro del protocollo che tiene la console nel mondo della pagina,
// i tasti, il costo del cambio dalla chat e l'unica porta che li apre. Logica pura, senza Electron.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
require(join(ROOT, 'src', 'shared', 'tabColor.js'));
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'preferences.js'));
require(join(ROOT, 'src', 'shared', 'tasti.js'));
const { creaFiltro } = require(join(ROOT, 'src', 'preload', 'strumenti-sviluppo.js'));
const T = globalThis.SN_TASTI;

const ISOLATO = (id, name = 'Electron Isolated Context') => ({ method: 'Runtime.executionContextCreated',
  params: { context: { id, name, uniqueId: `u${id}`, origin: 'https://x.test', auxData: { isDefault: false, type: 'isolated', frameId: 'F' } } } });
const PAGINA = (id) => ({ method: 'Runtime.executionContextCreated',
  params: { context: { id, name: '', uniqueId: `u${id}`, origin: 'https://x.test', auxData: { isDefault: true, type: 'default', frameId: 'F' } } } });

function avviato() {
  const f = creaFiltro();
  assert.ok(f.entrata(ISOLATO(2)).aStrumenti === null, 'il mondo di Filo non arriva agli strumenti');
  assert.ok(f.entrata(PAGINA(1)).aStrumenti, 'il mondo della pagina sì');
  return f;
}

test('la console e i comandi raggiungono solo il mondo della pagina', () => {
  const f = avviato();
  assert.ok(f.uscita({ id: 1, method: 'Runtime.evaluate', params: { expression: '1+1' } }).aPagina, 'senza contesto: la pagina');
  assert.ok(f.uscita({ id: 2, method: 'Runtime.evaluate', params: { expression: 'x', contextId: 1 } }).aPagina);
  const no = f.uscita({ id: 3, method: 'Runtime.evaluate', params: { expression: 'chrome.runtime', contextId: 2 } });
  assert.equal(no.aPagina, null, 'il mondo di Filo non si raggiunge per numero');
  assert.equal(no.aStrumenti[0].id, 3);
  assert.match(no.aStrumenti[0].error.message, /mondo della pagina/);
  assert.equal(f.uscita({ id: 4, method: 'Runtime.evaluate', params: { uniqueContextId: 'u2', expression: 'x' } }).aPagina, null);
  assert.equal(f.uscita({ id: 5, method: 'Runtime.evaluate', params: { contextId: 99, expression: 'x' } }).aPagina, null, 'un contesto mai visto è chiuso');
  // Un oggetto del mondo di Filo, anche indovinato a partire da uno della pagina, non si usa.
  assert.ok(f.uscita({ id: 6, method: 'Runtime.getProperties', params: { objectId: '5422387059241313983.1.2' } }).aPagina);
  assert.equal(f.uscita({ id: 7, method: 'Runtime.callFunctionOn', params: { objectId: '5422387059241313983.2.1', functionDeclaration: 'function(){}' } }).aPagina, null);
  assert.equal(f.uscita({ id: 8, method: 'Runtime.callFunctionOn', params: { executionContextId: 2, functionDeclaration: 'function(){}' } }).aPagina, null);
  assert.equal(f.uscita({ id: 9, method: 'Runtime.callFunctionOn', params: { objectId: 'strano', functionDeclaration: 'f' } }).aPagina, null);
  assert.equal(f.uscita({ id: 10, method: 'DOM.resolveNode', params: { nodeId: 3, executionContextId: 2 } }).aPagina, null);
});

test('nessun aggancio ad altre viste di Filo: solo la pagina, i suoi riquadri e i suoi worker', () => {
  const f = avviato();
  for (const method of ['Target.attachToTarget', 'Target.attachToBrowserTarget', 'Target.createTarget', 'Target.exposeDevToolsProtocol',
    'Target.sendMessageToTarget', 'Target.getTargets']) {
    assert.equal(f.uscita({ id: 1, method, params: { targetId: 'SHELL', flatten: true } }).aPagina, null, method);
  }
  assert.ok(f.uscita({ id: 2, method: 'Target.setAutoAttach', params: { autoAttach: true, flatten: true } }).aPagina);
  f.entrata({ method: 'Target.attachedToTarget', params: { sessionId: 'S1', targetInfo: { targetId: 'IFRAME' } } });
  assert.ok(f.uscita({ id: 3, method: 'Runtime.enable', sessionId: 'S1' }).aPagina, 'il riquadro agganciato da sé');
  assert.equal(f.uscita({ id: 4, method: 'Runtime.evaluate', sessionId: 'S9', params: { expression: 'x' } }).aPagina, null, 'sessione sconosciuta');
  assert.ok(f.uscita({ id: 5, method: 'Target.attachToTarget', params: { targetId: 'IFRAME', flatten: true } }).aPagina);
});

test('i mondi di Filo e il loro codice non arrivano: script, log, errori, pause', () => {
  const f = avviato();
  assert.equal(f.entrata({ method: 'Debugger.scriptParsed', params: { scriptId: '50', url: '', executionContextId: 2 } }).aStrumenti, null);
  assert.ok(f.entrata({ method: 'Debugger.scriptParsed', params: { scriptId: '60', url: 'https://x.test/a.js', executionContextId: 1 } }).aStrumenti);
  assert.equal(f.entrata({ method: 'Runtime.consoleAPICalled', params: { type: 'log', args: [], executionContextId: 2 } }).aStrumenti, null);
  assert.ok(f.entrata({ method: 'Runtime.consoleAPICalled', params: { type: 'log', args: [], executionContextId: 1 } }).aStrumenti);
  assert.equal(f.entrata({ method: 'Runtime.exceptionThrown', params: { exceptionDetails: { executionContextId: 2 } } }).aStrumenti, null);
  // Una pausa dentro il codice di Filo riparte da sola e la risposta non torna agli strumenti.
  const pausa = f.entrata({ method: 'Debugger.paused', params: { reason: 'exception', callFrames: [
    { callFrameId: '1.2.0', location: { scriptId: '50' } }, { callFrameId: '1.1.1', location: { scriptId: '60' } }] } });
  assert.equal(pausa.aStrumenti, null);
  assert.equal(pausa.aPagina[0].method, 'Debugger.resume');
  assert.equal(f.entrata({ id: pausa.aPagina[0].id, result: {} }).aStrumenti, null);
  // Una pausa nella pagina arriva, senza le cornici di Filo.
  const mista = f.entrata({ method: 'Debugger.paused', params: { reason: 'other', callFrames: [
    { callFrameId: '1.1.0', location: { scriptId: '60' } }, { callFrameId: '1.2.1', location: { scriptId: '50' } }] } });
  assert.deepEqual(mista.aStrumenti.params.callFrames.map((c) => c.callFrameId), ['1.1.0']);
  assert.equal(f.uscita({ id: 11, method: 'Debugger.evaluateOnCallFrame', params: { callFrameId: '1.2.1', expression: 'x' } }).aPagina, null);
  assert.ok(f.uscita({ id: 12, method: 'Debugger.evaluateOnCallFrame', params: { callFrameId: '1.1.0', expression: 'x' } }).aPagina);
  // Niente punti di interruzione con condizione nel codice di Filo: la condizione girerebbe nel suo mondo.
  assert.equal(f.uscita({ id: 13, method: 'Debugger.setBreakpoint', params: { location: { scriptId: '50' }, condition: 'x' } }).aPagina, null);
  assert.equal(f.uscita({ id: 14, method: 'Debugger.setBreakpointByUrl', params: { urlRegex: '.*', lineNumber: 0, condition: 'x' } }).aPagina, null);
  assert.ok(f.uscita({ id: 15, method: 'Debugger.setBreakpointByUrl', params: { url: 'https://x.test/a.js', lineNumber: 0, condition: 'x' } }).aPagina);
  assert.ok(f.uscita({ id: 16, method: 'Debugger.getScriptSource', params: { scriptId: '60' } }).aPagina);
  assert.equal(f.uscita({ id: 17, method: 'Debugger.getScriptSource', params: { scriptId: '50' } }).aPagina, null);
  // Gli ascoltatori di Filo spariscono dall'elenco di un elemento.
  assert.ok(f.uscita({ id: 18, method: 'DOMDebugger.getEventListeners', params: { objectId: '7.1.3' } }).aPagina);
  const l = f.entrata({ id: 18, result: { listeners: [{ type: 'click', scriptId: '50' }, { type: 'click', scriptId: '60' }] } });
  assert.deepEqual(l.aStrumenti.result.listeners.map((x) => x.scriptId), ['60']);
});

test('un mondo chiesto dagli strumenti stessi arriva, uno di Filo con lo stesso nome no', () => {
  const f = avviato();
  assert.ok(f.uscita({ id: 20, method: 'Page.createIsolatedWorld', params: { frameId: 'F', worldName: 'Electron Isolated Context' } }).aPagina);
  assert.equal(f.entrata(ISOLATO(7)).aStrumenti, null, 'l\'evento da solo non basta');
  const r = f.entrata({ id: 20, result: { executionContextId: 7 } });
  assert.equal(r.prima[0].params.context.id, 7, 'arriva prima della risposta');
  assert.ok(f.uscita({ id: 21, method: 'Runtime.evaluate', params: { contextId: 7, expression: 'x' } }).aPagina);
  assert.equal(f.uscita({ id: 22, method: 'Runtime.evaluate', params: { contextId: 2, expression: 'x' } }).aPagina, null, 'quello di Filo resta chiuso');
});

test('tasti: F12 e la scorciatoia dei browser di ogni sistema, non presi da Filo né assegnabili', () => {
  for (const p of ['win32', 'linux', 'darwin']) {
    const [f, sc] = T.etichetteStrumentiSviluppo(p);
    assert.equal(f, 'F12');
    assert.equal(sc, p === 'darwin' ? 'Cmd+Alt+I' : 'Ctrl+Shift+I', p);
    assert.equal(T.riservato(T.accelStrumentiSviluppo(p), p), false, `${p}: Filo non se lo prende prima della pagina`);
    assert.equal(T.riservato('F12', p), false);
    assert.equal(T.rifiutoScritta(T.accelStrumentiSviluppo(p), p)?.tipo, 'browser', `${p}: non diventa una scorciatoia di Filo`);
  }
  // Premuta nel campo che registra il tasto di un modulo, rifiutata come scritta (#981.1).
  const premuta = (p) => (p === 'darwin'
    ? { key: 'ˆ', code: 'KeyI', metaKey: true, altKey: true, ctrlKey: false, shiftKey: false }
    : { key: 'I', code: 'KeyI', ctrlKey: true, shiftKey: true, altKey: false, metaKey: false });
  for (const p of ['win32', 'linux', 'darwin']) {
    const r = T.tastoFisicoDaEvento(premuta(p), null, p);
    assert.ok(r && r.tasto, `${p}: la pressione si legge`);
    const no = T.rifiutoFisico(r.tasto, null, p, { car: r.car });
    assert.equal(no?.tipo, 'browser', `${p}: premuta non diventa una scorciatoia di Filo`);
    assert.equal(no.cosa, 'apre gli strumenti per sviluppatori', p);
    assert.equal(T.rifiutoFisico(T.tastoFisicoDaEvento({ key: 'F12', code: 'F12' }, null, p).tasto, null, p)?.tipo, 'browser', p);
  }
  const k = (o) => ({ type: 'keyDown', ...o });
  assert.ok(T.comandoStrumentiSviluppo(k({ key: 'F12', code: 'F12' }), 'win32'));
  assert.ok(!T.comandoStrumentiSviluppo(k({ key: 'F12', code: 'F12', shift: true }), 'win32'));
  assert.ok(T.comandoStrumentiSviluppo(k({ key: 'I', code: 'KeyI', control: true, shift: true }), 'linux'));
  assert.ok(!T.comandoStrumentiSviluppo(k({ key: 'i', code: 'KeyI', control: true }), 'linux'));
  assert.ok(T.comandoStrumentiSviluppo(k({ key: 'ˆ', code: 'KeyI', meta: true, alt: true }), 'darwin'), 'su Mac Opzione cambia il carattere');
  assert.ok(!T.comandoStrumentiSviluppo(k({ key: 'I', code: 'KeyI', control: true, shift: true }), 'darwin'));
});

test('dalla chat: accenderli costa 4 con la parola scritta e il rischio, spegnerli 1', () => {
  const su = globalThis.SN_PREF.buildPreferencePartial('strumenti per sviluppatori', 'sì');
  assert.deepEqual(su.partial, { strumentiSviluppo: { enabled: true } });
  assert.equal(su.costo, 4);
  assert.match(su.risk, /incollare un comando nella console/);
  const giu = globalThis.SN_PREF.buildPreferencePartial('devtools', 'no');
  assert.deepEqual(giu.partial, { strumentiSviluppo: { enabled: false } });
  assert.equal(giu.costo, 1);
  assert.equal(globalThis.SN_CONST.DEFAULT_SETTINGS.strumentiSviluppo.enabled, false, 'spenti di serie');
});

test('sentinella: gli strumenti per sviluppatori si aprono da una porta sola', () => {
  const fuori = [];
  const giro = (d) => {
    for (const e of readdirSync(d)) {
      const p = join(d, e);
      if (statSync(p).isDirectory()) giro(p);
      else if (e.endsWith('.js') && /\b(openDevTools|toggleDevTools|inspectElement|setDevToolsWebContents)\s*\(/.test(readFileSync(p, 'utf8'))) {
        fuori.push(relative(ROOT, p).split('\\').join('/'));
      }
    }
  };
  giro(join(ROOT, 'src'));
  assert.deepEqual(fuori, ['src/main/strumentiSviluppo.js']);
});
