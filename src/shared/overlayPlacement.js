// Geometria degli overlay posati sopra la pagina (menu del tasto destro, riquadro di Filo).
// CRESCONO dopo essere stati posati, e misurarli solo all'apertura taglia la roba in coda.

(function (global) {
  'use strict';

  // Margine minimo fra l'overlay e i bordi della finestra.
  const GAP = 8;

  // `null` = ci sta tutto: nessun tetto, nessuna barra di scorrimento. `scale` è la
  // compensazione zoom: l'overlay occupa `h * scale`, quindi il tetto si riporta dividendo.
  function computeCap({ h, vh, scale, gap = GAP, min = 96 }) {
    const s = (Number.isFinite(scale) && scale > 0) ? scale : 1;
    if (h * s + 2 * gap <= vh) return null;
    return Math.max(min, vh - 2 * gap) / s;
  }

  // `visW`/`visH`: quanto occupa DAVVERO sullo schermo. `from` è la posa attuale, passata solo
  // se l'overlay è già a schermo: lì non si ribalta sotto il cursore, si scivola in su.
  function computeOffset({ x, y, visW, visH, vw, vh, from, gap = GAP, bias = 0 }) {
    let left = from ? from.left : x;
    let top = from ? from.top : y + bias;
    if (left + visW + gap > vw) left = vw - visW - gap;
    // Prima posa: se sotto il punto d'ancoraggio non ci sta, si apre in alto.
    if (!from && top + visH + gap > vh) top = Math.max(gap, y - visH - bias);
    // Ricrescita (e ultima rete della prima posa): scivola in su quanto basta.
    if (top + visH + gap > vh) top = vh - visH - gap;
    if (left < 4) left = 4;
    if (top < 4) top = 4;
    return { left, top };
  }

  // Lo scarto fra il testo selezionato e il menu accanto; sotto `MINIMO_ACCANTO` px liberi un lato non regge il menu.
  const SCARTO_SELEZIONE = 4;
  const MINIMO_ACCANTO = 96;

  // Il menu su un testo selezionato (#1450): sotto la selezione all'altezza orizzontale del punto, sopra se sotto non ci
  // sta, mai sopra il testo; `null` (il menu al punto) se il lato libero è più lontano dal punto di `distanza`. `lato`
  // già scelto si tiene mentre il menu cresce; `limite` è l'altezza oltre la quale scorre dentro. `sopraIlMenu`: il posto
  // della riga del nome che compare sopra il menu. `serve`: l'altezza minima che un lato deve avere per essere scelto.
  function accantoAllaSelezione({ x, y, visW, visH, vw, vh, sel, distanza, lato = null, sopraIlMenu = 0, serve = 0, gap = GAP }) {
    if (!sel || ![x, y, sel.x, sel.y, sel.w, sel.h].every(Number.isFinite) || !(distanza > 0)) return null;
    const fondoSopra = sel.y - SCARTO_SELEZIONE;
    const cimaSotto = sel.y + sel.h + SCARTO_SELEZIONE;
    const spazio = { sotto: vh - gap - cimaSotto - sopraIlMenu, sopra: fondoSopra - Math.max(gap, sopraIlMenu + 8) };
    const vicino = { sotto: Math.abs(cimaSotto - y) <= distanza, sopra: Math.abs(y - fondoSopra) <= distanza };
    const minimo = Math.min(visH, MINIMO_ACCANTO);
    const regge = (k) => vicino[k] && spazio[k] >= Math.max(minimo, serve);
    let l = lato;
    if (l !== 'sotto' && l !== 'sopra') {
      if (regge('sotto') && spazio.sotto >= visH) l = 'sotto';
      else if (regge('sopra') && spazio.sopra >= visH) l = 'sopra';
      else if (regge('sotto') || regge('sopra')) l = regge('sotto') && (!regge('sopra') || spazio.sotto >= spazio.sopra) ? 'sotto' : 'sopra';
      else return null;
    } else if (spazio[l] < minimo) return null;
    const left = Math.max(4, Math.min(x, vw - visW - gap));
    const top = l === 'sotto' ? cimaSotto + sopraIlMenu : fondoSopra - Math.min(visH, spazio[l]);
    return { left, top, lato: l, limite: spazio[l] };
  }

  function readScale(el) {
    const m = /scale\(\s*([0-9.]+)\s*\)/.exec((el && el.style && el.style.transform) || '');
    const v = m ? parseFloat(m[1]) : 1;
    return (Number.isFinite(v) && v > 0) ? v : 1;
  }

  // Si toglie il tetto, si misura l'altezza naturale e si rimette solo se serve ancora:
  // quello del giro prima falserebbe la misura. Tutto sincrono, quindi niente sfarfallio.
  function applyCap(root, opts) {
    const o = opts || {};
    const gap = o.gap == null ? GAP : o.gap;
    const min = o.min == null ? 96 : o.min;
    root.style.maxHeight = '';
    root.style.overflowY = '';
    root.style.overscrollBehavior = '';
    const scale = readScale(root);
    const vh = window.innerHeight;
    let cap = computeCap({ h: root.offsetHeight, vh, scale, gap, min });
    if (o.limit != null && root.offsetHeight > o.limit) {
      cap = cap == null ? o.limit : Math.min(cap, o.limit);
    }
    if (cap != null) {
      root.style.maxHeight = `${cap}px`;
      root.style.overflowY = 'auto';
      // Lo scorrimento si ferma DENTRO l'overlay: in fondo alla spiegazione la rotella passerebbe
      // alla pagina, e uno scroll di pagina chiude il menu — col trackpad quasi sempre.
      root.style.overscrollBehavior = 'contain';
      // `max-height` morde il box scelto dal CSS: con `content-box` bordo e imbottitura restano
      // FUORI dal conto e l'overlay sfora comunque. La differenza si misura e si toglie.
      const extra = root.offsetHeight - cap;
      if (extra > 0) root.style.maxHeight = `${Math.max(48, cap - extra)}px`;
    }
    return { scale, cap };
  }

  // Tetto per un overlay che NON si può spostare perché l'utente l'ha messo lì: cresce fino
  // al bordo, poi scorre. Sotto il minimo scivolare è il male minore: ci pensa computeOffset.
  function computePinnedLimit({ top, vh, scale, gap = GAP, min = 96 }) {
    const s = (Number.isFinite(scale) && scale > 0) ? scale : 1;
    return Math.max(min, (vh - top - gap) / s);
  }

  // Il confronto è con la misura dell'ULTIMA posa: senza, l'overlay si riposerebbe
  // all'infinito rispondendo al proprio stesso tetto. Ritorna la funzione per staccarsi.
  function observeGrowth(root, riposa) {
    if (typeof ResizeObserver !== 'function') return () => {};
    const misura = () => `${root.offsetWidth}x${root.offsetHeight}`;
    let posato = misura();
    const ro = new ResizeObserver(() => {
      if (misura() === posato) return;
      riposa();
      posato = misura();
    });
    ro.observe(root);
    return () => { try { ro.disconnect(); } catch (_) {} };
  }

  // Un riquadro centrato dal foglio di stile, spostato dalla maniglia. Il limite sta nella posa: vale anche quando la
  // finestra si stringe dopo, e riallargata il riquadro torna dov'era stato lasciato.
  const BORDO_TRASCINA = 4;
  function trascinaPerManiglia(box, maniglia) {
    let presa = null;
    const metti = (x, y) => {
      // `v` e `misura` sono punti della finestra: col testo ingrandito in px dello stile valgono `z` volte meno.
      const z = global.SN_PUNTI_FINESTRA.zoom(box);
      const fino = (v, misura) => `max(${BORDO_TRASCINA / z}px, min(${Math.round(v) / z}px, 100% - ${(Math.ceil(misura) + BORDO_TRASCINA) / z}px))`;
      box.style.bottom = 'auto';
      box.style.left = fino(x, presa.w);
      box.style.top = fino(y, presa.h);
    };
    maniglia.addEventListener('pointerdown', (e) => {
      const r = box.getBoundingClientRect();
      presa = { dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height };
      metti(r.left, r.top);
      try { maniglia.setPointerCapture(e.pointerId); } catch (_) {}
      e.preventDefault();
    });
    maniglia.addEventListener('pointermove', (e) => { if (presa) metti(e.clientX - presa.dx, e.clientY - presa.dy); });
    const lascia = (e) => {
      if (!presa) return;
      presa = null;
      try { maniglia.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    maniglia.addEventListener('pointerup', lascia);
    maniglia.addEventListener('pointercancel', lascia);
  }

  global.SN_PLACE = {
    GAP, computeCap, computeOffset, accantoAllaSelezione, computePinnedLimit, readScale, applyCap, observeGrowth, trascinaPerManiglia,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
