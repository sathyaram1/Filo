// #1057.1, #1726.1 — La finestra Picture-in-Picture di documento è vuota e della pagina: Filo la sistema prima che la
// pagina la riceva, dalla richiesta e dalle due letture che la restituiscono. Lo spec che la apre davvero si salta su
// Linux; qui la protezione gira su una pagina finta, ovunque.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildRiquadriVuotiSource } = require('../../src/preload/riquadri-vuoti.js');

// Il minimo di DOM che il sorgente legge all'avvio, e una finestra PiP nuova a ogni via che la dà.
const PAGINA_FINTA = `
  class EventTarget { addEventListener() {} }
  class Node extends EventTarget {
    get isConnected() { return true; } get baseURI() { return 'https://esempio.it/'; } get ownerDocument() { return null; }
  }
  class Element extends Node {
    get localName() { return 'div'; } hasAttribute() { return false; } getAttribute() { return null; }
    querySelector() { return null; } querySelectorAll() { return []; }
  }
  class DocumentFragment extends Node { querySelector() { return null; } querySelectorAll() { return []; } }
  class Document extends Node {
    constructor(url, vista) { super(); this._url = url; this._vista = vista; }
    get URL() { return this._url; } get defaultView() { return this._vista; } getElementsByTagName() { return []; }
  }
  class Window extends EventTarget {}
  var date = 0;
  function nuova() {
    date++;
    var w = { Function: Function, EventTarget: EventTarget };
    w.window = w;
    w.document = new Document('about:blank', w);
    return w;
  }
  class DocumentPictureInPicture extends EventTarget {
    requestWindow() { return Promise.resolve(nuova()); }
    get window() { return nuova(); }
  }
  class DocumentPictureInPictureEvent { get window() { return nuova(); } }
  Object.assign(globalThis, { EventTarget, Node, Element, DocumentFragment, Document, Window, DocumentPictureInPicture, DocumentPictureInPictureEvent });
  globalThis.window = globalThis;
  globalThis.length = 0;
  globalThis.document = new Document('https://esempio.it/', globalThis);
  globalThis.documentPictureInPicture = new DocumentPictureInPicture();
  globalThis.quante = function () { return date; };
`;

// Il corpo di Filo, qui un segno contato su ogni finestra che sistema.
const CORPO = '(function (w) { w.sistemata = (w.sistemata || 0) + 1; })';

function pagina() {
  const ctx = vm.createContext({ URL });
  vm.runInContext(PAGINA_FINTA, ctx);
  vm.runInContext(buildRiquadriVuotiSource([CORPO]), ctx);
  return ctx;
}

test('la finestra chiesta con requestWindow arriva alla pagina già sistemata, anche al primo then', async () => {
  const ctx = pagina();
  const visto = await vm.runInContext(`documentPictureInPicture.requestWindow().then(function (w) { return w.sistemata; })`, ctx);
  assert.equal(visto, 1);
  assert.equal(vm.runInContext('quante()', ctx), 1);
});

test('la finestra letta da documentPictureInPicture.window è sistemata prima di arrivare alla pagina', () => {
  const ctx = pagina();
  assert.equal(vm.runInContext('documentPictureInPicture.window.sistemata', ctx), 1);
});

test('la finestra letta dall\'evento di apertura è sistemata prima di arrivare alla pagina', () => {
  const ctx = pagina();
  assert.equal(vm.runInContext('new DocumentPictureInPictureEvent().window.sistemata', ctx), 1);
});

test('la stessa finestra letta di nuovo non si sistema due volte', () => {
  const ctx = pagina();
  const volte = vm.runInContext(`(function () {
    var w = documentPictureInPicture.window, e = { get window() { return w; } };
    Object.setPrototypeOf(e, DocumentPictureInPictureEvent.prototype);
    var letta = Object.getOwnPropertyDescriptor(DocumentPictureInPictureEvent.prototype, 'window').get;
    DocumentPictureInPictureEvent.prototype.__w = w;
    return w.sistemata;
  })()`, ctx);
  assert.equal(volte, 1);
});
