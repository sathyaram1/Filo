// Il lato main dei riquadri a cui Filo l'ha fatto partire chi li ospita (src/preload/riquadri-ospitati.js, #1438): ciò
// che il riquadro manda passando dal suo genitore arriva ai gestori come se l'avesse mandato lui, e ciò che gli si
// manda passa dal genitore. Vale solo per un figlio diretto della stessa origine di chi scrive.

'use strict';

const fs = require('node:fs');
const { CANALI, CON_PRELOAD } = require('../../preload/riquadri-ospitati.js');

// "processo:routing" del riquadro → il frame che lo ospita.
const ospiti = new Map();
const seguite = new WeakSet();
let sorgente = null;

const chiave = (f) => `${f.processId}:${f.routingId}`;
function stesso(a, b) {
  try { return !!a && !!b && a.processId === b.processId && a.routingId === b.routingId; } catch (_) { return false; }
}

function ospiteDi(f) {
  try {
    const h = ospiti.get(chiave(f));
    if (h && !h.detached) return h;
  } catch (_) {}
  return null;
}

// Il riquadro torna a parlare da sé appena cambia documento: quello nuovo ha il suo preload, o un altro che lo ospita.
function segui(wc) {
  if (!wc || seguite.has(wc)) return;
  seguite.add(wc);
  const mie = new Set();
  wc._filoRiquadriOspitati = mie;
  wc.on('did-frame-navigate', (_e, _u, _c, _t, principale, pid, rid) => {
    const k = `${pid}:${rid}`;
    if (principale) { for (const x of mie) ospiti.delete(x); mie.clear(); return; }
    ospiti.delete(k);
    mie.delete(k);
  });
  wc.once('destroyed', () => { for (const x of mie) ospiti.delete(x); mie.clear(); });
}

let invioCorretto = false;
// Chi manda al riquadro (frame.send, anche da framesInSubtree) passa dal genitore: lì il riquadro ascolta.
function correggiInvio(f) {
  if (invioCorretto) return;
  const P = Object.getPrototypeOf(f);
  const prima = P && P.send;
  if (typeof prima !== 'function') return;
  invioCorretto = true;
  P.send = function send(canale, ...argomenti) {
    const h = ospiteDi(this);
    if (h) { h.send(CANALI.arriva, this.frameToken, canale, argomenti); return; }
    return Reflect.apply(prima, this, [canale, ...argomenti]);
  };
}

// Solo un riquadro della stessa origine di chi lo contiene eredita la finestra vuota iniziale, e con lei il preload perso.
function daControllare(f) {
  try {
    const su = f && f.parent;
    return !!su && !f.detached && f.origin === su.origin && CON_PRELOAD.test(String(f.url || ''));
  } catch (_) { return false; }
}

// Chi lo contiene guarda se dentro c'è Filo, e se manca ve lo porta.
function controlla(f) {
  try { f.parent.send(CANALI.controlla, f.frameToken); } catch (_) {}
}

/** Il riquadro di cui il genitore che scrive (`e.senderFrame`) porta il segno, o null. */
function riquadroDi(webFrameMain, e, token) {
  const su = e && e.senderFrame;
  if (!su || typeof token !== 'string' || !token) return null;
  let f = null;
  try { f = webFrameMain.fromFrameToken(su.processId, token); } catch (_) { f = null; }
  try {
    if (!f || f.detached || !stesso(f.parent, su) || f.origin !== su.origin) return null;
  } catch (_) { return null; }
  correggiInvio(f);
  const k = chiave(f);
  if (!stesso(ospiti.get(k), su)) {
    ospiti.set(k, su);
    segui(e.sender);
    try { e.sender._filoRiquadriOspitati.add(k); } catch (_) {}
    // I suoi riquadri finiti prima che Filo ci fosse: il loro arrivo non l'ha sentito nessuno.
    setImmediate(() => { try { for (const c of f.frames) if (daControllare(c)) controlla(c); } catch (_) {} });
  }
  return f;
}

// L'evento che i gestori ricevono: quello del riquadro, nella scheda di chi l'ha portato.
function eventoDel(e, f, alValore) {
  let valore;
  const ev = {
    type: 'frame', sender: e.sender, senderFrame: f, frameId: f.routingId, processId: f.processId, ports: [],
    defaultPrevented: false,
    preventDefault() { ev.defaultPrevented = true; },
    reply: (c, ...a) => { try { f.send(c, ...a); } catch (_) {} },
  };
  Object.defineProperty(ev, 'returnValue', {
    enumerable: true,
    get: () => valore,
    set: (v) => { valore = v; if (alValore) alValore(v); },
  });
  return ev;
}

function leggiSorgente() {
  if (sorgente === null) {
    const { percorsoDelPreload, pezziDelResto, INGRESSO } = require('../preloadPacchetto');
    // Intero: qui dentro non c'è un webFrame del riquadro che esegua il resto quando arriva.
    sorgente = [...pezziDelResto(INGRESSO), fs.readFileSync(percorsoDelPreload(), 'utf8')].join(';\n');
  }
  return sorgente;
}

function installa({ app, ipcMain, webFrameMain, webContents }) {
  const guarda = (principale, pid, rid) => {
    if (principale) return;
    let f = null;
    try { f = webFrameMain.fromId(pid, rid); } catch (_) { f = null; }
    if (daControllare(f)) controlla(f);
  };
  // Al commit il documento c'è già, e il suo preload è partito o non partirà più: aspettare il load lascerebbe il
  // riquadro senza Filo finché arriva l'ultima immagine, o per sempre (#1726.1). Il load resta per chi lo ospita, che al
  // commit poteva non avere ancora Filo.
  const ascolta = (wc) => {
    wc.on('did-frame-navigate', (_ev, _u, _c, _t, principale, pid, rid) => guarda(principale, pid, rid));
    wc.on('did-frame-finish-load', (_ev, principale, pid, rid) => guarda(principale, pid, rid));
  };
  app.on('web-contents-created', (_e, wc) => ascolta(wc));
  try { for (const wc of webContents.getAllWebContents()) ascolta(wc); } catch (_) {}
  // Come Electron: chi ascolta sul frame, poi sulla scheda, poi ovunque.
  const ascoltatori = (e, f) => [f.ipc, e.sender && e.sender.ipc, ipcMain].filter((x) => x && typeof x.emit === 'function');
  const lista = (a) => (Array.isArray(a) ? a : []);
  ipcMain.handle(CANALI.sorgente, () => leggiSorgente());
  ipcMain.on(CANALI.invia, (e, token, canale, argomenti) => {
    const f = riquadroDi(webFrameMain, e, token);
    if (!f || typeof canale !== 'string') return;
    const ev = eventoDel(e, f);
    for (const x of ascoltatori(e, f)) x.emit(canale, ev, ...lista(argomenti));
  });
  ipcMain.on(CANALI.sincrono, (e, token, canale, argomenti) => {
    const f = riquadroDi(webFrameMain, e, token);
    const chi = f && typeof canale === 'string' ? ascoltatori(e, f).filter((x) => x.listenerCount(canale)) : [];
    // Senza risposta il riquadro resterebbe fermo per sempre: come Electron, un canale che nessuno ascolta dà undefined.
    if (!chi.length) { e.returnValue = undefined; return; }
    const ev = eventoDel(e, f, (v) => { e.returnValue = v; });
    for (const x of chi) x.emit(canale, ev, ...lista(argomenti));
  });
  ipcMain.handle(CANALI.invoca, (e, token, canale, argomenti) => {
    const f = riquadroDi(webFrameMain, e, token);
    if (!f) throw new Error('riquadro non trovato');
    const gestore = ascoltatori(e, f).map((x) => x._invokeHandlers && x._invokeHandlers.get(canale)).find((g) => typeof g === 'function');
    if (typeof gestore !== 'function') throw new Error(`No handler registered for '${canale}'`);
    // Il gestore è quello registrato; se una versione di Electron lo tiene avvolto, risponde con `_reply` o `_throw`.
    return new Promise((ok, ko) => {
      const ev = eventoDel(e, f);
      ev._reply = ok;
      ev._throw = ko;
      Promise.resolve().then(() => gestore(ev, ...lista(argomenti))).then(ok, ko);
    });
  });
}

module.exports = { installa, riquadroDi, ospiteDi };
