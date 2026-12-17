// La riga del nome a riposo del tasto destro (#3069.2): legge dalla pagina la cosa cliccata (il titolo del filmato, dove
// porta il collegamento, l'immagine, la selezione, il campo, la pagina). La forma la dà dettoARiposo in
// src/shared/disposizioneIcone.js; prove in tests/menu-riga-a-riposo.spec.mjs.

(function (global) {
  'use strict';

  // Come si dice l'oggetto principale del menu quando non c'è niente di meglio da dire, e quello di un audio.
  function oggettiDel(contesto) {
    const audio = contesto.media && contesto.media.tagName === 'AUDIO';
    return audio ? { media: 'l\'audio', indirizzoMedia: 'l\'indirizzo dell\'audio' } : {};
  }
  const RIPOSO = Object.freeze({
    scrivibile: 'selezione', campo: 'selezione', testo: 'selezione', immagine: 'immagine', link: 'link', media: 'media',
    cursore: 'campo', pagina: '',
  });
  const fraseARiposo = (nome, oggetti) => {
    const k = RIPOSO[nome];
    return (k && (oggetti[k] || global.SN_DISPOSIZIONE_ICONE?.OGGETTI?.[k])) || '';
  };

  const attr = (el, a) => String((el && el.getAttribute && el.getAttribute(a)) || '').trim();

  // Il filmato principale della pagina (quello di YouTube) prende il titolo della pagina; uno fra tanti no.
  function principale(media) {
    try {
      const r = media.getBoundingClientRect();
      if (r.width * r.height >= 0.25 * window.innerWidth * window.innerHeight) return true;
      return document.querySelectorAll(media.tagName === 'AUDIO' ? 'audio' : 'video').length === 1;
    } catch (_) { return false; }
  }
  function titoloDelMedia(media, link) {
    const proprio = attr(media, 'title') || attr(media, 'aria-label');
    if (proprio) return proprio;
    const dalLink = link ? global.SN_ACTIONS?.nomeDelLink?.(link) || '' : '';
    if (dalLink) return dalLink;
    if (!principale(media)) return '';
    try {
      const t = navigator.mediaSession && navigator.mediaSession.metadata && navigator.mediaSession.metadata.title;
      if (t) return String(t);
    } catch (_) {}
    return document.title || '';
  }

  function nomeDelCampo(target) {
    const el = target && target.closest ? target.closest('input, textarea, select, [contenteditable]') : null;
    if (!el) return '';
    const etichetta = attr(el, 'aria-label');
    if (etichetta) return etichetta;
    const dalLabel = el.labels && el.labels[0] ? String(el.labels[0].textContent || '').trim() : '';
    if (dalLabel) return dalLabel;
    const da = attr(el, 'aria-labelledby').split(/\s+/).filter(Boolean)
      .map((id) => String(document.getElementById(id)?.textContent || '').trim()).filter(Boolean).join(' ');
    return da || attr(el, 'placeholder') || attr(el, 'data-placeholder') || attr(el, 'title');
  }

  // Il testo della riga a riposo per il contesto scelto dal tasto destro. Una selezione in un campo coperto o segreto
  // non si ripete: vale la frase.
  function perIlContesto(contesto, { selInfo = null, target = null } = {}) {
    const nome = contesto && contesto.nome;
    const frase = fraseARiposo(nome, oggettiDel(contesto || {}));
    const D = global.SN_DISPOSIZIONE_ICONE;
    if (!D || typeof D.dettoARiposo !== 'function') return frase;
    const host = location.hostname;
    let cosa = null;
    if (nome === 'testo' || nome === 'campo' || nome === 'scrivibile') {
      cosa = selInfo && !selInfo.segreto && !selInfo.coperto ? { tipo: 'selezione', testo: selInfo.selection } : null;
    } else if (nome === 'media' && contesto.media) {
      cosa = { tipo: 'media', titolo: titoloDelMedia(contesto.media, contesto.link), durata: contesto.media.duration, frase, host };
    } else if (nome === 'immagine' && contesto.img) {
      cosa = { tipo: 'immagine', alt: attr(contesto.img, 'alt'), larghezza: contesto.img.naturalWidth, altezza: contesto.img.naturalHeight };
    } else if (nome === 'link' && contesto.link) {
      cosa = { tipo: 'link', url: global.SN_ACTIONS?.indirizzoDelLink?.(contesto.link) || contesto.link.href || '' };
    } else if (nome === 'cursore') {
      cosa = { tipo: 'campo', nome: nomeDelCampo(target) };
    } else if (nome === 'pagina') {
      cosa = { tipo: 'pagina', titolo: document.title, host, url: location.href };
    }
    try { return D.dettoARiposo(cosa) || frase; } catch (_) { return frase; }
  }

  global.SN_RIGA_A_RIPOSO = { perIlContesto, oggettiDel };
})(typeof globalThis !== 'undefined' ? globalThis : self);
