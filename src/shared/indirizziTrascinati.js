// Gli indirizzi che un trascinamento porta: `primo` il primo vero di text/uri-list (Chrome apre il primo), `immagine`
// l'immagine presa da una pagina (#1623.1), che arriva come indirizzo e HTML, senza il file.

(function (global) {
  'use strict';

  function primo(uriList, testo = '') {
    for (const riga of String(uriList || '').split(/\r?\n/)) {
      const r = riga.trim();
      if (r && !r.startsWith('#')) return r;
    }
    return String(testo || '').trim();
  }

  const DATA_IMMAGINE = /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i;

  function assoluto(src, base = '') {
    const s = String(src || '').trim();
    if (!s) return '';
    if (/^data:/i.test(s)) {
      const pulito = s.replace(/\s+/g, '');
      return DATA_IMMAGINE.test(pulito) ? pulito : '';
    }
    try {
      const u = base ? new URL(s, base) : new URL(s);
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
    } catch (_) { return ''; }
  }

  function nomeDa(url) {
    if (/^data:/i.test(url)) return 'immagine';
    try {
      return decodeURIComponent(new URL(url).pathname.split('/').pop() || '').slice(0, 200) || 'immagine';
    } catch (_) { return 'immagine'; }
  }

  // L'HTML di Chromium per un'immagine trascinata è la sua <img>, da sola o nel suo collegamento: una selezione di
  // testo con dentro un'immagine è testo, e non diventa un allegato.
  function srcDaHtml(html) {
    const h = String(html || '');
    if (!/<img\b/i.test(h) || typeof DOMParser === 'undefined') return '';
    let doc;
    try { doc = new DOMParser().parseFromString(h, 'text/html'); } catch (_) { return ''; }
    const img = doc.querySelectorAll('img');
    if (img.length !== 1 || String(doc.body ? doc.body.textContent : '').trim()) return '';
    return img[0].getAttribute('src') || '';
  }

  // `{ url, nome }` dell'immagine trascinata da una pagina, o null. Un indirizzo senza HTML vale solo se il suo nome
  // è di un'immagine: un collegamento a una pagina resta un collegamento.
  function immagine(dt) {
    if (!dt) return null;
    const leggi = (t) => { try { return dt.getData(t) || ''; } catch (_) { return ''; } };
    const lista = primo(leggi('text/uri-list'));
    const html = leggi('text/html');
    let url = assoluto(srcDaHtml(html), /^https?:/i.test(lista) ? lista : '');
    if (!url && lista && !html) {
      const candidato = assoluto(lista);
      const tipi = global.SN_TIPI_IMMAGINE;
      let percorso = '';
      try { percorso = /^data:/i.test(candidato) ? '' : new URL(candidato).pathname; } catch (_) { percorso = ''; }
      if (candidato && (/^data:/i.test(candidato) || (tipi && tipi.mimeDi(percorso)))) url = candidato;
    }
    return url ? { url, nome: nomeDa(url) } : null;
  }

  // Durante il passaggio l'HTML non si legge: basta un indirizzo che non sia un file né un trascinamento di Filo.
  function forseImmagine(dt) {
    try {
      const tipi = Array.from((dt && dt.types) || []);
      return tipi.includes('text/uri-list') && !tipi.includes('Files') && !tipi.some((t) => /^application\/x-filo-/i.test(t));
    } catch (_) { return false; }
  }

  // Preso da una pagina: Chromium mette indirizzo e HTML di ciò che si trascina, e su Windows a un'immagine aggiunge
  // anche il file (#2890). Un file preso dal sistema l'HTML non ce l'ha.
  function daUnaPagina(dt) {
    try {
      const tipi = Array.from((dt && dt.types) || []);
      return tipi.includes('text/uri-list') && tipi.includes('text/html');
    } catch (_) { return false; }
  }

  global.SN_INDIRIZZI_TRASCINATI = { primo, immagine, forseImmagine, daUnaPagina };
})(typeof globalThis !== 'undefined' ? globalThis : self);
