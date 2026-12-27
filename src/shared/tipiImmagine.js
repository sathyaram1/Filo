// L'unico elenco dei tipi d'immagine per ogni punto di rilascio di Filo (#1623.4): pagina, Aiuto, fila delle schede,
// barra laterale, home. Il formato che il modello legge lo decide src/shared/immaginiChat.js, non questo file.
// Sentinella: tests/unit/tipiImmagine.test.mjs (nessun punto di rilascio tiene una lista sua).

(function (global) {
  'use strict';

  if (!global.SN_DOC_PDF && typeof require === 'function') { try { require('./documentoPdf.js'); } catch (_) {} }
  // Anche quelle che il browser non apre (HEIC, TIFF): entrano come le altre, e chi le legge dice perché non vanno.
  const PER_EXT = new Map(Object.entries({
    png: 'image/png', apng: 'image/apng',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', jfif: 'image/jpeg', pjpeg: 'image/jpeg', pjp: 'image/jpeg',
    gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', dib: 'image/bmp', avif: 'image/avif',
    ico: 'image/x-icon', cur: 'image/x-icon', svg: 'image/svg+xml',
    heic: 'image/heic', heif: 'image/heif', tif: 'image/tiff', tiff: 'image/tiff',
  }));

  function estensione(nome) {
    const m = /\.([a-z0-9]+)$/i.exec(String(nome || '').split(/[?#]/)[0]);
    return m ? m[1].toLowerCase() : '';
  }

  // '' se il nome non è di un'immagine.
  function mimeDi(nome) {
    return PER_EXT.get(estensione(nome)) || '';
  }

  // Lo dice il tipo, o, quando il sistema non lo sa dire (una .jfif su certe macchine), l'estensione.
  function eImmagine(file) {
    if (!file) return false;
    const tipo = String(file.type || '').toLowerCase().trim();
    return tipo.startsWith('image/') || !!mimeDi(file.name || file.nome || file.percorso || '');
  }

  // Durante il passaggio il nome non si legge: vale un file con tipo d'immagine, o senza tipo, che al rilascio si
  // riconosce dal nome. Un altro file non si accetta, come prima.
  function inArrivo(dt) {
    try {
      return Array.from((dt && dt.items) || []).some((it) => it && it.kind === 'file' && (!it.type || /^image\//i.test(it.type)));
    } catch (_) { return false; }
  }

  // Un audio in arrivo non va alla chat ma al lettore (#3492): qui basta il tipo, al rilascio lo si riconosce dal nome.
  function audioInArrivo(dt) {
    try { return Array.from((dt && dt.items) || []).some((it) => it && it.kind === 'file' && /^audio\//i.test(it.type || '')); } catch (_) { return false; }
  }

  /** Solo audio, niente altro insieme: una pagina che accoglie ogni file questi li lascia al lettore. */
  function soloAudio(dt) {
    try {
      const file = Array.from((dt && dt.items) || []).filter((it) => it && it.kind === 'file');
      return file.length > 0 && file.every((it) => /^audio\//i.test(it.type || ''));
    } catch (_) { return false; }
  }

  // I PDF lasciati da soli fuori da una casella si aprono (#3490): sta qui perché lo chiedono gli stessi punti di rilascio.
  const ePdf = (file) => !!file && !!global.SN_DOC_PDF && global.SN_DOC_PDF.eNome(file.name || file.nome || file.percorso);
  function pdfInArrivo(dt) {
    try {
      const file = Array.from((dt && dt.items) || []).filter((it) => it && it.kind === 'file');
      return file.length > 0 && file.every((it) => /^application\/(?:x-)?pdf$/i.test(it.type));
    } catch (_) { return false; }
  }

  global.SN_TIPI_IMMAGINE = Object.freeze({ PER_EXT, estensione, mimeDi, eImmagine, inArrivo, audioInArrivo, soloAudio, ePdf, pdfInArrivo });
})(typeof globalThis !== 'undefined' ? globalThis : self);
