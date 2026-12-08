// Un riquadro dello stesso sito toccato mentre carica eredita la finestra del documento vuoto iniziale, ed Electron lì
// non rilancia il preload: dentro Filo non c'è (#1438, #1560.1). Al commit del documento il main lo dice a chi lo ospita, che
// ve lo fa partire nel mondo isolato del riquadro, con l'IPC che passa da sé. Regole: patterns/riquadri-incorporati-iframe-filo-gira-anche-li.md.

'use strict';

// Il lato main sta in src/main/services/riquadriOspitati.js.
const CANALI = Object.freeze({
  controlla: 'filo:ospitato-controlla',
  sorgente: 'filo:ospitato-sorgente',
  invia: 'filo:ospitato-invia',
  sincrono: 'filo:ospitato-sincrono',
  invoca: 'filo:ospitato-invoca',
  arriva: 'filo:ospitato-arriva',
});

// Dove il preload entra da sé in un riquadro (vie-dei-riquadri.js): solo lì può mancare a un documento che eredita la
// finestra. Uno d'altra origine (data: compreso) la finestra non la eredita.
const CON_PRELOAD = require('./vie-dei-riquadri.js').RE_CON_PRELOAD;
const MONDO = 999;

function emettitore() {
  const m = new Map();
  const off = (c, fn) => {
    const l = m.get(c);
    const i = l ? l.findIndex((x) => x.fn === fn) : -1;
    if (i >= 0) l.splice(i, 1);
  };
  const metti = (c, fn, una) => {
    if (typeof fn !== 'function') return;
    if (!m.has(c)) m.set(c, []);
    m.get(c).push({ fn, una });
  };
  return {
    metti, off,
    togliTutti(c) { if (c === undefined) m.clear(); else m.delete(c); },
    conta(c) { return (m.get(c) || []).length; },
    emetti(c, argomenti) {
      for (const x of (m.get(c) || []).slice()) {
        if (x.una) off(c, x.fn);
        try { x.fn(...argomenti); } catch (e) { console.error('[Filo CS] riquadro ospitato', c, e); }
      }
    },
  };
}

// L'ipcRenderer che il preload del riquadro riceve: ogni messaggio porta il segno del riquadro e passa dal frame che lo
// ospita, e il main lo consegna come se l'avesse mandato il riquadro.
function ipcDelRiquadro(ipcRenderer, token, clona) {
  const ascolti = emettitore();
  const ipc = {
    send: (c, ...a) => { ipcRenderer.send(CANALI.invia, token, c, a); },
    sendSync: (c, ...a) => clona(ipcRenderer.sendSync(CANALI.sincrono, token, c, a)),
    invoke: (c, ...a) => ipcRenderer.invoke(CANALI.invoca, token, c, a).then(clona),
    on(c, fn) { ascolti.metti(c, fn, false); return ipc; },
    addListener(c, fn) { ascolti.metti(c, fn, false); return ipc; },
    once(c, fn) { ascolti.metti(c, fn, true); return ipc; },
    off(c, fn) { ascolti.off(c, fn); return ipc; },
    removeListener(c, fn) { ascolti.off(c, fn); return ipc; },
    removeAllListeners(c) { ascolti.togliTutti(c); return ipc; },
    listenerCount(c) { return ascolti.conta(c); },
  };
  return { ipc, ascolti };
}

function installa({ ipcRenderer, webFrame, finestra = globalThis, processo }) {
  const ospitati = new Map();
  let sorgente = null;
  // Il riquadro si presenta da sé, dal suo mondo isolato, chiamando qui: la pagina quel mondo non lo vede.
  const chiave = `__filoOspita${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;

  ipcRenderer.on(CANALI.arriva, (_e, token, canale, argomenti) => {
    const o = ospitati.get(token);
    if (!o || o.documento() !== o.doc) { ospitati.delete(token); return; }
    const a = o.clona(argomenti);
    o.ascolti.emetti(canale, [{ sender: o.ipc, senderId: 0, ports: [] }, ...(Array.isArray(a) ? a : [])]);
  });

  async function ospita(w, token) {
    let f = null;
    try { f = webFrame.findFrameByToken(token); } catch (_) { f = null; }
    if (!f) return;
    const documento = () => { try { return w.document; } catch (_) { return null; } };
    const doc = documento();
    if (!doc || ospitati.has(token) && ospitati.get(token).doc === doc) return;
    if (sorgente === null) sorgente = await ipcRenderer.invoke(CANALI.sorgente);
    if (typeof sorgente !== 'string' || !sorgente) return;
    // Nell'attesa il riquadro può aver cambiato pagina, o il suo preload può essere arrivato.
    if (documento() !== doc || w.SN_RIQUADRI_IN_ARRIVO) return;
    // Gli oggetti che arrivano dal main nascono qui: nel mondo del riquadro un `instanceof` deve riconoscerli.
    const clona = (v) => { try { return w.structuredClone(v); } catch (_) { return v; } };
    const { ipc, ascolti } = ipcDelRiquadro(ipcRenderer, token, clona);
    ospitati.set(token, { ipc, ascolti, clona, doc, documento });
    const elettrone = Object.freeze({ ipcRenderer: ipc, webFrame: f });
    const richiedi = (s) => {
      if (s === 'electron') return elettrone;
      const e = new Error(`Cannot find module '${s}'`);
      e.code = 'MODULE_NOT_FOUND';
      throw e;
    };
    const parti = new w.Function('require', 'process', 'global', 'setImmediate', 'clearImmediate', sorgente);
    Reflect.apply(parti, w, [richiedi, processo, w, globalThis.setImmediate, globalThis.clearImmediate]);
  }

  try {
    Object.defineProperty(finestra, chiave, {
      value: (w, token) => {
        if (typeof token !== 'string') return;
        ospita(w, token).catch((e) => console.error('[Filo CS] riquadro ospitato', e));
      },
    });
  } catch (_) { return; }

  // Il main lo chiede per un figlio della stessa origine arrivato: lui ha il suo documento, e toccarlo non toglie niente.
  ipcRenderer.on(CANALI.controlla, (_e, token) => {
    let arrivato = null;
    try { arrivato = webFrame.findFrameByToken(String(token)); } catch (_) { arrivato = null; }
    try { if (!arrivato || !arrivato.parent || arrivato.parent.frameToken !== webFrame.frameToken) return; } catch (_) { return; }
    const codice = `(function () {
      if (globalThis.SN_RIQUADRI_IN_ARRIVO || !${CON_PRELOAD}.test(location.href)) return;
      try { var o = parent[${JSON.stringify(chiave)}]; if (typeof o === 'function') o(window, ${JSON.stringify(String(token))}); } catch (e) {}
    })()`;
    try { Promise.resolve(arrivato.executeJavaScriptInIsolatedWorld(MONDO, [{ code: codice }])).catch(() => {}); } catch (_) {}
  });
}

module.exports = { installa, CANALI, CON_PRELOAD };
