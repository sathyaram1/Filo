// Il giudizio sui riquadri incorporati di un documento, per «Traduci la pagina»: chi si conta, chi si traduce in
// sottofondo, chi aspetta che la sua sezione si apra. Non passa parola a nessuno: lo fa translatePage.js, che lo usa.

(function (global) {
  'use strict';

  const Extract = global.SN_EXTRACT;
  const { testoDaTradurre } = global.SN_CONST;

  // Sotto queste misure non c'è un post incorporato ma un pixel di tracciamento: non si
  // traduce e non entra nel conto, o l'avviso manderebbe a cercare testo che non c'è (#407).
  const FRAME_MIN_W = 120;
  const FRAME_MIN_H = 40;

  // I riquadri di questo documento, divisi da chi li guarda come guarda il resto della pagina (#503): quelli da
  // contare e quelli che non si contano. Fra questi ultimi, a parte, quelli nascosti adesso che l'utente può aprire.
  // Chi non si conta non deve nemmeno rispondere: un "ci sono" in più coprirebbe nel conto un riquadro muto.
  // Con le sezioni nascoste da tradurre subito (D61), i nascosti vanno in `background`: tradotti, ma fuori dal conto
  // dell'avviso. `folded` resta per chi le rimanda.
  function embeddedFrames(modo) {
    const shown = [];
    const skipped = [];
    const folded = [];
    const background = [];
    try {
      for (const f of framesOf(document)) {
        const g = frameVerdict(f, modo);
        if (g === 'inline') continue;
        if (g === 'shown') shown.push(f);
        else if (g === 'background') background.push(f);
        else {
          skipped.push(f);
          if (g === 'folded') folded.push(f);
        }
      }
    } catch (_) {}
    return { shown, skipped, folded, background };
  }

  // Il giudizio su un riquadro, uno per tutte le strade (il giro, e il riquadro che arriva dopo): 'inline' riempito
  // dalla pagina, 'shown' si vede e si conta, 'background' nascosto da tradurre fuori conto, 'folded' nascosto da
  // offrire quando si apre, 'skip' niente da leggere.
  function frameVerdict(f, modo) {
    // Riquadro riempito dalla pagina stessa: lì dentro non c'è nessun Filo che possa rispondere, ma il testo lo prende
    // l'estrazione da qui. Rimandato con la sua sezione, nessun altro segna che lì c'è del testo da aprire (#1290.5).
    const dentro = Extract.inlineFrameBody(f);
    if (dentro) {
      const rimandato = modo === Extract.NASCOSTE.RIMANDA && frameHidden(f) === true
        && Extract.testoEntrato(dentro, Extract.NASCOSTE.TRADUCI);
      return rimandato ? 'folded' : 'inline';
    }
    if (global.SN_FILO_UI?.inside(f)) return 'skip';
    const nascosto = frameHidden(f);
    if (nascosto) {
      // Trasparente fuori dallo schermo: il testo accanto si traduce come visibile, e il riquadro con lui, fuori conto
      // perché l'avviso non cambi con lo scorrimento (#1290.2).
      if (modo === Extract.NASCOSTE.TRADUCI || nascosto === 'trasparente') return frameTooSmall(f, true) ? 'skip' : 'background';
      return 'folded';
    }
    // Una scheda spenta del tutto toglie al riquadro anche la misura: per la riapertura conta che sia nascosto,
    // non quanto è grande adesso (la misura la riguarda chi si chiede se si è scoperto).
    if (frameTooSmall(f)) return 'skip';
    return 'shown';
  }

  // Anche i riquadri dentro i componenti aperti del sito: un incorporato avvolto in un componente è la norma. E quelli
  // dentro un riquadro riempito dalla pagina (gli spazi pubblicitari): lì non c'è un Filo che li giudichi al posto nostro.
  function framesOf(root) {
    const out = [];
    const roots = [root];
    while (roots.length) {
      const r = roots.pop();
      let all;
      try { all = r.querySelectorAll('*'); } catch (_) { continue; }
      for (const el of all) {
        const t = el.tagName;
        if (t === 'IFRAME' || t === 'FRAME') {
          out.push(el);
          const body = Extract.inlineFrameBody(el);
          if (body && body.ownerDocument) roots.push(body.ownerDocument);
        }
        if (el.shadowRoot) roots.push(el.shadowRoot);
      }
    }
    return out;
  }

  // Il riquadro della pagina che ospita `el`, quando `el` sta dentro uno riempito dalla pagina; null al primo livello.
  function hostFrameOf(el) {
    try {
      const w = el.ownerDocument && el.ownerDocument.defaultView;
      return w && w !== window ? w.frameElement : null;
    } catch (_) { return null; }
  }

  // Un riquadro è nascosto se lo è lui o uno dei riquadri della pagina che lo contengono: true, 'trasparente' (solo da
  // una trasparenza fuori dallo schermo, vedi Extract.isHiddenFromUser) o false.
  function frameHidden(f) {
    let esito = false;
    for (let el = f, hops = 0; el && hops < 16; el = hostFrameOf(el), hops++) {
      const h = Extract.isHiddenFromUser(el);
      if (h === true) return true;
      if (h) esito = h;
    }
    return esito;
  }

  // Sotto le misure minime, lui o chi lo contiene: dentro un francobollo non c'è niente da leggere. Conta la finestra
  // da cui si vede, non il rettangolo: un riquadro grande dietro una finestrella da un pixel è un francobollo.
  // `nascosto`: spento, un riquadro non ha misura; vale quella che il sito gli scrive in pixel (il pixel di tracciamento
  // spento). Senza, è la sezione chiusa (la scheda spenta): non si sa, e si traduce.
  function frameTooSmall(f, nascosto) {
    const px = (v) => { const m = /^(\d+(?:\.\d+)?)px$/.exec(String(v || '')); return m ? Number(m[1]) : NaN; };
    for (let el = f, hops = 0; el && hops < 16; el = hostFrameOf(el), hops++) {
      const m = Extract.clippedExtent(el);
      if (nascosto && !(m.w > 0 && m.h > 0)) {
        let cs = null;
        try { cs = (el.ownerDocument.defaultView || window).getComputedStyle(el); } catch (_) {}
        if (px(cs && cs.width) < FRAME_MIN_W || px(cs && cs.height) < FRAME_MIN_H) return true;
        continue;
      }
      if (m.w < FRAME_MIN_W || m.h < FRAME_MIN_H) return true;
    }
    return false;
  }

  // Uno dei riquadri nascosti alla traduzione adesso si vede: per il menu è testo scoperto come gli altri.
  function framesRevealed(nascosti) {
    for (const f of nascosti) {
      try {
        if (!f.isConnected) continue;
        if (frameTooSmall(f)) continue;
        if (!frameHidden(f)) return true;
      } catch (_) {}
    }
    return false;
  }

  // Un rettangolo grande come un francobollo è un pixel di tracciamento: non ha testo che
  // qualcuno legga, e una richiesta al modello per lui è denaro buttato.
  function worthTranslatingHere() {
    try {
      return window.innerWidth >= FRAME_MIN_W && window.innerHeight >= FRAME_MIN_H;
    } catch (_) { return true; }
  }

  global.SN_RIQUADRI_DA_TRADURRE = { embeddedFrames, frameVerdict, framesOf, framesRevealed, worthTranslatingHere };
})(typeof globalThis !== 'undefined' ? globalThis : self);
