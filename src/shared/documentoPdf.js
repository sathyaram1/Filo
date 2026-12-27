// Com'è fatto l'indirizzo interno di un PDF aperto nel lettore, e quando il nome di un file è quello di un PDF (#3490).
// Chi li riconosce o li compone lo chiede qui: una copia che cambia da sola spegne i numeri di pagina o le aperture.

(function (global) {
  'use strict';

  const PAGINA = 'filo://pdf/pdf.html';
  const DOCUMENTO = /^filo:\/\/pdf\/(?:pdf\.html)?\?d=([0-9a-f]{16})(?=$|[#&])/i;
  const PUNTO = /^#p=\d{1,6}(?:&(?:amp;)?t=([^\s"<>]*))?$/i;

  // `coda`: il punto, «#p=12&t=…» (SN_TESTO_PDF.ancora).
  const indirizzo = (id, coda = '') => `${PAGINA}?d=${id}${coda}`;
  function idDi(url) {
    const m = DOCUMENTO.exec(String(url || ''));
    return m ? m[1].toLowerCase() : '';
  }
  // L'indirizzo di un documento e basta, senza un punto.
  const eIntero = (url) => { const id = idDi(url); return !!id && String(url).length === indirizzo(id).length; };
  // Un punto di un documento: { frase }, la frase ancora scritta come nell'indirizzo; null se non lo è.
  function puntoDi(url) {
    const id = idDi(url);
    const m = id ? PUNTO.exec(String(url).slice(indirizzo(id).length)) : null;
    return m ? { frase: m[1] || '' } : null;
  }
  const eDelLettore = (url) => /^filo:\/\/pdf\//i.test(String(url || ''));

  // Ciò che si può chiedere a parole del PDF davanti: lo legge il modello (actionTools.js), lo controlla il main, e la
  // pagina ha una voce per ognuno (pdf.js).
  const COMANDI = Object.freeze(['stampa', 'copia', 'gira', 'due_pagine', 'una_pagina', 'miniature', 'indice', 'cerca']);

  // Di un indirizzo si passa il percorso, senza query né ancora: in un nome di file # e ? sono lettere come le altre.
  const eNome = (nome) => /\.pdf$/i.test(String(nome || ''));

  global.SN_DOC_PDF = Object.freeze({ PAGINA, COMANDI, indirizzo, idDi, eIntero, puntoDi, eDelLettore, eNome });
})(typeof globalThis !== 'undefined' ? globalThis : self);
