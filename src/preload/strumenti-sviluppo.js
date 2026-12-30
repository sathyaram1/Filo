// Il preload della finestra degli strumenti per sviluppatori sui siti (#981): filtra il protocollo fra gli strumenti e la
// pagina, così console, sorgenti e debugger raggiungono solo il mondo della pagina, mai i mondi di Filo né altre viste.
// `corpo` gira nel mondo degli strumenti, messo lì prima che partano. Regole: tests/unit/strumentiSviluppo.test.mjs.

(function () {
  'use strict';

  function corpo(soloFiltro) {
  'use strict';

  // Le parti di un id remoto di V8, «isolato.contesto.numero»: il contesto decide in quale mondo agisce.
  function contestoDiId(id) {
    const m = /^-?\d+\.(\d+)\.\d+$/.exec(String(id == null ? '' : id));
    return m ? Number(m[1]) : null;
  }

  const DOMINI_TARGET_AMMESSI = new Set([
    'Target.setAutoAttach', 'Target.setDiscoverTargets', 'Target.setRemoteLocations', 'Target.getTargetInfo',
    'Target.detachFromTarget',
  ]);
  // Comandi su un bersaglio: valgono solo per la pagina ispezionata e per i suoi riquadri e worker.
  const SU_UN_BERSAGLIO = new Set(['Target.attachToTarget', 'Target.activateTarget', 'Target.closeTarget', 'Target.autoAttachRelated']);
  const ERRORE = 'Filo: gli strumenti per sviluppatori raggiungono solo il mondo della pagina';

  function creaFiltro() {
    const sessioni = new Set(['']);
    const permessi = new Set(); // `${sessione}|${contesto}`
    const unici = new Set();
    const scartati = new Map(); // `${sessione}|${contesto}` → descrizione del contesto tenuto fuori
    const scriptPermessi = new Set(); // `${sessione}|${scriptId}`
    const urlBloccati = new Set();
    const bersagli = new Set();
    const richieste = new Map(); // `${sessione}|${id}` → { method, params }
    const nostri = new Set();
    let prossimo = 2000000000;

    const chiave = (s, x) => `${s || ''}|${x}`;
    const permesso = (s, ctx) => permessi.has(chiave(s, ctx));
    const busta = (o, s) => (s ? Object.assign(o, { sessionId: s }) : o);

    function permetti(s, c) {
      permessi.add(chiave(s, c.id));
      if (c.uniqueId) unici.add(c.uniqueId);
    }

    // Dalla pagina agli strumenti. Torna { aStrumenti: oggetto|null, aPagina: [oggetti] }.
    function entrata(o) {
      const s = o && o.sessionId ? o.sessionId : '';
      const fuori = { aStrumenti: null, aPagina: [] };
      if (!o || typeof o !== 'object') return fuori;
      if (o.id != null && !o.method) {
        if (nostri.delete(chiave(s, o.id))) return fuori;
        const r = richieste.get(chiave(s, o.id));
        richieste.delete(chiave(s, o.id));
        const prima = [];
        if (r && o.result) {
          if (r.method === 'Target.attachToTarget' && o.result.sessionId) sessioni.add(o.result.sessionId);
          if (r.method === 'Target.getTargetInfo' && s === '' && !(r.params && r.params.targetId) && o.result.targetInfo) {
            bersagli.add(o.result.targetInfo.targetId);
          }
          // Un mondo chiesto dagli strumenti stessi (metriche, registratore): nasce vuoto, senza Filo dentro.
          if (r.method === 'Page.createIsolatedWorld' && o.result.executionContextId != null) {
            const k = chiave(s, o.result.executionContextId);
            const c = scartati.get(k);
            if (c) {
              scartati.delete(k);
              permetti(s, c);
              prima.push(busta({ method: 'Runtime.executionContextCreated', params: { context: c } }, s));
            } else permessi.add(k);
          }
          if (r.method === 'DOMDebugger.getEventListeners' && Array.isArray(o.result.listeners)) {
            o.result.listeners = o.result.listeners.filter((l) => !l.scriptId || scriptPermessi.has(chiave(s, l.scriptId)));
          }
        }
        fuori.aStrumenti = o;
        if (prima.length) fuori.prima = prima;
        return fuori;
      }
      const p = o.params || {};
      switch (o.method) {
        case 'Runtime.executionContextCreated': {
          const c = p.context || {};
          if (c.auxData && c.auxData.type === 'isolated') { scartati.set(chiave(s, c.id), c); return fuori; }
          permetti(s, c);
          break;
        }
        case 'Runtime.executionContextDestroyed': {
          scartati.delete(chiave(s, p.executionContextId));
          const noto = p.executionContextId != null ? permesso(s, p.executionContextId) : unici.has(p.executionContextUniqueId);
          if (!noto) return fuori;
          break;
        }
        case 'Runtime.executionContextsCleared':
          for (const k of [...permessi]) if (k.startsWith(`${s}|`)) permessi.delete(k);
          for (const k of [...scartati.keys()]) if (k.startsWith(`${s}|`)) scartati.delete(k);
          break;
        case 'Debugger.scriptParsed':
        case 'Debugger.scriptFailedToParse':
          if (!permesso(s, p.executionContextId)) {
            if (p.url) urlBloccati.add(p.url);
            return fuori;
          }
          scriptPermessi.add(chiave(s, p.scriptId));
          break;
        case 'Runtime.consoleAPICalled':
        case 'Runtime.inspectRequested':
          if (p.executionContextId != null && !permesso(s, p.executionContextId)) return fuori;
          break;
        case 'Runtime.exceptionThrown': {
          const d = p.exceptionDetails || {};
          if (d.executionContextId != null && !permesso(s, d.executionContextId)) return fuori;
          break;
        }
        case 'Debugger.paused': {
          const frames = Array.isArray(p.callFrames) ? p.callFrames : [];
          const dellaPagina = (f) => f && f.location && scriptPermessi.has(chiave(s, f.location.scriptId));
          // Fermo dentro il codice di Filo: si riparte da soli, la pausa non arriva agli strumenti.
          if (frames.length && !dellaPagina(frames[0])) {
            const id = prossimo++;
            nostri.add(chiave(s, id));
            fuori.aPagina.push(busta({ id, method: 'Debugger.resume', params: {} }, s));
            return fuori;
          }
          p.callFrames = frames.filter(dellaPagina);
          break;
        }
        case 'Target.attachedToTarget':
          if (p.sessionId) sessioni.add(p.sessionId);
          if (p.targetInfo && p.targetInfo.targetId) bersagli.add(p.targetInfo.targetId);
          break;
        case 'Target.detachedFromTarget':
          if (p.sessionId) sessioni.delete(p.sessionId);
          break;
        default:
      }
      fuori.aStrumenti = o;
      return fuori;
    }

    // Il motivo per cui un comando non parte, o ''.
    function rifiuto(o) {
      const s = o.sessionId || '';
      const m = String(o.method || '');
      const p = o.params || {};
      if (!sessioni.has(s)) return 'sessione sconosciuta';
      if (m.startsWith('Target.')) {
        if (SU_UN_BERSAGLIO.has(m)) { if (!bersagli.has(p.targetId)) return 'un\'altra vista'; } else if (!DOMINI_TARGET_AMMESSI.has(m)) return 'un\'altra vista';
      }
      if (m === 'Debugger.setBreakpointByUrl' && p.condition && String(p.condition).trim()
        && (p.urlRegex != null || p.scriptHash != null || !p.url || urlBloccati.has(p.url))) return 'condizione fuori dalla pagina';
      let motivo = '';
      const visita = (v, profondita) => {
        if (motivo || profondita > 8 || !v || typeof v !== 'object') return;
        for (const [k, x] of Object.entries(v)) {
          if ((k === 'contextId' || k === 'executionContextId') && typeof x === 'number' && !permesso(s, x)) motivo = 'contesto';
          else if (k === 'uniqueContextId' && typeof x === 'string' && !unici.has(x)) motivo = 'contesto';
          else if ((k === 'objectId' || k === 'callFrameId' || k === 'prototypeObjectId') && typeof x === 'string') {
            const c = contestoDiId(x);
            if (c == null || !permesso(s, c)) motivo = 'oggetto';
          } else if (k === 'scriptId' && typeof x === 'string' && !scriptPermessi.has(chiave(s, x))) motivo = 'script';
          else if (x && typeof x === 'object') visita(x, profondita + 1);
          if (motivo) return;
        }
      };
      visita(p, 0);
      return motivo;
    }

    // Dagli strumenti alla pagina. Torna { aPagina: oggetto|null, aStrumenti: [oggetti] }.
    function uscita(o) {
      if (!o || typeof o !== 'object' || o.id == null) return { aPagina: null, aStrumenti: [] };
      const no = rifiuto(o);
      if (no) {
        return { aPagina: null, aStrumenti: [busta({ id: o.id, error: { code: -32000, message: `${ERRORE} (${no})` } }, o.sessionId || '')] };
      }
      richieste.set(chiave(o.sessionId || '', o.id), { method: String(o.method || ''), params: o.params || {} });
      return { aPagina: o, aStrumenti: [] };
    }

    return { entrata, uscita, contestoDiId };
  }

  // Dentro la finestra degli strumenti: si mette fra l'ospite (Electron) e gli strumenti prima che questi partano.
  function installa(win) {
    const filtro = creaFiltro();
    let api = null;
    const testo = (x) => JSON.stringify(x);
    function avvolgi(v) {
      if (!v || v.__filoFiltro) return;
      v.__filoFiltro = true;
      const consegna = v.dispatchMessage.bind(v);
      const manda = v.sendMessageToEmbedder.bind(v);
      const allaPagina = (o) => manda('dispatchProtocolMessage', [testo(o)], null);
      const arriva = (m) => {
        let o;
        try { o = JSON.parse(typeof m === 'string' ? m : testo(m)); } catch (_) { return; }
        const r = filtro.entrata(o);
        for (const x of r.prima || []) consegna(testo(x));
        if (r.aStrumenti) consegna(testo(r.aStrumenti));
        for (const x of r.aPagina) allaPagina(x);
      };
      v.dispatchMessage = arriva;
      let pezzi = '';
      let attesi = 0;
      v.dispatchMessageChunk = (pezzo, totale) => {
        if (totale) { pezzi = ''; attesi = totale; }
        pezzi += pezzo;
        if (pezzi.length >= attesi) { const m = pezzi; pezzi = ''; attesi = 0; arriva(m); }
      };
      v.sendMessageToEmbedder = (metodo, argomenti, richiamo) => {
        if (metodo !== 'dispatchProtocolMessage') return manda(metodo, argomenti, richiamo);
        let o;
        try { o = JSON.parse(argomenti && argomenti[0]); } catch (_) { return undefined; }
        const r = filtro.uscita(o);
        for (const x of r.aStrumenti) consegna(testo(x));
        if (r.aPagina) return manda(metodo, [testo(r.aPagina)], richiamo);
        return undefined;
      };
    }
    Object.defineProperty(win, 'DevToolsAPI', {
      configurable: false,
      get() { return api; },
      set(v) { api = v; try { avvolgi(v); } catch (e) { console.error('[Filo] strumenti per sviluppatori', e); } },
    });
  }

  if (soloFiltro) return { creaFiltro };
  installa(window);
  return null;
  }

  const inFinestra = typeof window !== 'undefined' && window.location && /^devtools:/i.test(String(window.location.href));
  // Il preload sta nel suo mondo isolato: il filtro va nel mondo degli strumenti, prima dei loro script.
  if (inFinestra) {
    try { require('electron').webFrame.executeJavaScript(`(${corpo})(false)`).catch(() => {}); } catch (e) { console.error('[Filo] strumenti per sviluppatori', e); }
  } else if (typeof module === 'object' && module) module.exports = corpo(true);
})();
