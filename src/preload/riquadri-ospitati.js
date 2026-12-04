// Un riquadro dello stesso sito toccato mentre carica eredita la finestra del documento vuoto iniziale, ed Electron lì
// non rilancia il preload: dentro Filo non c'è (#1438, #1560.1). Al suo load chi lo ospita se ne accorge e ve lo fa
// partire, nel mondo isolato del riquadro, con l'IPC che passa da sé. Regole: patterns/riquadri-incorporati-iframe-filo-gira-anche-li.md.

'use strict';

// Il lato main sta in src/main/services/riquadriOspitati.js.
const CANALI = Object.freeze({
  sorgente: 'filo:ospitato-sorgente',
  invia: 'filo:ospitato-invia',
  sincrono: 'filo:ospitato-sincrono',
  invoca: 'filo:ospitato-invoca',
  arriva: 'filo:ospitato-arriva',
});

// Dove il preload entra da sé in un riquadro: un documento a about:blank Filo non l'ha mai, e d'altra origine (data:
// compreso) il riquadro non eredita la finestra.
const CON_PRELOAD = /^(https?|blob):|^about:srcdoc$/i;
const RIQUADRO = /^i?frame$/;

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

// Il WebFrame del riquadro la cui finestra è `w`: lo si chiama per un istante con un nome che solo Filo conosce, e lo si
// rimette com'era nella stessa riga di codice, prima che la pagina possa leggerlo.
function webFrameDi(webFrame, w) {
  let nome = '';
  try { nome = w.name; } catch (_) { return null; }
  const segno = `filo-ospitato-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  let f = null;
  try { w.name = segno; f = webFrame.findFrameByName(segno); } catch (_) { f = null; } finally { try { w.name = nome; } catch (_) {} }
  try { return f && f.parent && f.parent.frameToken === webFrame.frameToken ? f : null; } catch (_) { return null; }
}

function installa({ ipcRenderer, webFrame, finestra = globalThis, processo }) {
  const ospitati = new Map();
  let sorgente = null;
  ipcRenderer.on(CANALI.arriva, (_e, token, canale, argomenti) => {
    const o = ospitati.get(token);
    if (!o || o.doc !== o.documento()) { ospitati.delete(token); return; }
    const a = o.clona(argomenti);
    o.ascolti.emetti(canale, [{ sender: o.ipc, senderId: 0, ports: [] }, ...(Array.isArray(a) ? a : [])]);
  });

  async function ospita(el, w, doc) {
    const f = webFrameDi(webFrame, w);
    if (!f) return;
    if (sorgente === null) sorgente = await ipcRenderer.invoke(CANALI.sorgente);
    if (typeof sorgente !== 'string' || !sorgente) return;
    const documento = () => { try { return el.contentWindow === w ? w.document : null; } catch (_) { return null; } };
    // Nell'attesa il riquadro può essere ripartito, o aver trovato il suo preload.
    if (documento() !== doc || w.SN_RIQUADRI_IN_ARRIVO) return;
    const token = f.frameToken;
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

  const inCorso = new WeakSet();
  function controlla(el) {
    let w = null;
    let doc = null;
    let href = '';
    // Arrivato, toccarlo non gli toglie più niente; d'altra origine non si apre, e lì il preload parte da sé.
    try { w = el.contentWindow; doc = w && w.document; href = doc ? String(w.location.href) : ''; } catch (_) { return; }
    if (!doc || !CON_PRELOAD.test(href) || inCorso.has(doc)) return;
    try { if (w.SN_RIQUADRI_IN_ARRIVO) return; } catch (_) { return; }
    inCorso.add(doc);
    ospita(el, w, doc).catch((e) => console.error('[Filo CS] riquadro ospitato', e));
  }
  try {
    finestra.document.addEventListener('load', (e) => {
      const el = e && e.target;
      if (el && RIQUADRO.test(String(el.localName || ''))) controlla(el);
    }, true);
  } catch (_) {}
}

module.exports = { installa, CANALI, CON_PRELOAD };
