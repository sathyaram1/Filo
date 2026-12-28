// Le immagini di una risposta come sfondo della home (#3498): un clic su una proposta la mette; il tasto destro, su ogni
// immagine che Filo ha mostrato, la mette o la aggiunge al carosello. Copia e salva stanno nel menu di Filo sulle immagini.
// Prove: tests/sfondo-a-parole.spec.mjs.
(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const R = global.SN_IMMAGINI_RISPOSTA;
  const S = global.SN_SFONDO_HOME;
  let ingrandisci = null;

  const avvisa = (frase) => { try { global.SN_POPUP?.showToast?.(frase); } catch (_) {} };
  async function chiedi(msg, seNo) {
    let r = null;
    try { r = await chrome.runtime.sendMessage(msg); } catch (_) { r = null; }
    if (!r || !r.ok) avvisa((r && r.frase) || seNo);
    return r && r.ok ? r : null;
  }

  // Il contorno segue lo sfondo vero, anche se cambia da un'altra parte: una regola di stile, non una classe da spostare.
  let regola = null;
  // In incognito la miniatura è un dato in memoria e lo sfondo la sua copia: sono la stessa immagine.
  const gemelle = new Map();
  function segna(rif) {
    if (!regola) { regola = document.createElement('style'); document.head.appendChild(regola); }
    const src = [rif, gemelle.get(rif)].filter((x) => x && R.srcSicuro(x));
    regola.textContent = src.map((x) => `.filo-galleria-img[data-sfondo][src="${x}"] { outline-color: var(--sn-accent); }`).join('\n');
  }

  // Una foto della chat è piccola: prenderla intera può durare qualche secondo.
  const attesa = (img) => { if (!img.dataset.sfondo && !img.dataset.generata) avvisa('Prendo la foto a tutto schermo…'); };

  async function metti(img) {
    const src = img.getAttribute('src') || '';
    attesa(img);
    const r = await chiedi({ type: MSG.SFONDO_HOME_IMPOSTA, voce: R.voceDi(img) }, 'Non sono riuscito a cambiare lo sfondo: riprova.');
    if (!r || !r.rif) return;
    if (r.rif !== src) gemelle.set(r.rif, src);
    segna(r.rif);
    if (!img.dataset.sfondo) avvisa('È lo sfondo della home.');
  }

  async function aggiungi(img) {
    const voce = R.voceDi(img);
    attesa(img);
    const r = voce && await chiedi({ type: MSG.SFONDO_CAROSELLO, fai: 'aggiungi', voce }, 'Non sono riuscito ad aggiungerla al carosello: riprova.');
    if (!r) return;
    avvisa(r.inMoto
      ? `Nel carosello: ${r.immagini.length} immagini, cambia ogni ${S.nomeOgni(r.ogni)}.`
      : 'È la prima del carosello: aggiungine un\'altra e lo sfondo comincia a girare.');
  }

  function voci(target) {
    const el = target && target.nodeType === 1 ? target : target && target.parentElement;
    const img = el && el.closest ? el.closest('.filo-galleria-img') : null;
    if (!img) return [];
    const I = global.SN_ICONS || {};
    const icona = (n) => (typeof I[n] === 'function' ? I[n](16) : '');
    return [
      { type: 'item', icon: icona('image'), label: 'Metti come sfondo', onClick: () => metti(img) },
      { type: 'item', icon: icona('plus'), label: 'Aggiungi al carosello', onClick: () => aggiungi(img) },
      // Dove il clic non mette lo sfondo apre già grande. Il verbo si dà: letto dall'etichetta sarebbe «Apri», e la voce
      // finirebbe fra le varianti di «Apri la pagina».
      ...(ingrandisci && img.dataset.sfondo ? [{ type: 'item', icon: icona('maximize'), verbo: 'maximize', label: 'Apri grande', onClick: () => R.grande(img, ingrandisci) }] : []),
    ];
  }

  // `ingrandisci`: come la pagina apre un'immagine grande; dove non sa farlo la voce non c'è.
  function init({ ingrandisci: apri = null } = {}) {
    ingrandisci = apri;
    global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
    if (!global.SN_VOCI_PAGINA.includes(voci)) global.SN_VOCI_PAGINA.push(voci);
    chrome.storage.local.get('settings').then((r) => segna(S.sfondoDi(r && r.settings))).catch(() => {});
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === MSG.SETTINGS_UPDATED && msg.settings) segna(S.sfondoDi(msg.settings));
    });
  }

  global.SN_SFONDO_PROPOSTE = Object.freeze({ init, metti });
})(typeof globalThis !== 'undefined' ? globalThis : self);
