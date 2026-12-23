// Chi scrive negli appunti per una voce di Filo passa da qui (#2557): tutte le forme insieme, e la guardia sa che la
// copia è nostra. Le forme e la loro regola stanno in src/shared/formeAppunti.js. Prove: tests/unit/copiaUnica.test.mjs.
'use strict';

require('../../shared/formeAppunti.js');

const forme = () => globalThis.SN_FORME;

// Il segno dei gestori di password, per la parola che Filo scrive e che nessuna cronologia deve tenere.
function segnoRiservato(piattaforma = process.platform) {
  const nome = piattaforma === 'darwin' ? 'org.nspasteboard.ConcealedType'
    : piattaforma === 'win32' ? 'ExcludeClipboardContentFromMonitorProcessing' : 'x-kde-passwordManagerHint';
  return `electron application/osclipboard;format="${nome}"`;
}

const blob = (dati, type) => new Blob([dati], { type });

/** `testo` è la forma semplice; `html` quella formattata; `immagine` i byte di un PNG. true se gli appunti l'hanno presa. */
async function scrivi({ testo = '', html = '', immagine = null, riservata = false } = {}) {
  const { clipboard, ClipboardItem } = require('electron');
  if (!testo && !html && !immagine) return false;
  return require('./guardiaAppunti').mentreScrivo(async () => {
    try {
      if (testo && !html && !immagine && !riservata) { await clipboard.writeText(testo); return true; }
      const parti = {};
      if (testo) parti['text/plain'] = blob(testo, 'text/plain');
      if (html) parti['text/html'] = blob(html, 'text/html');
      if (immagine) parti['image/png'] = blob(immagine, 'image/png');
      if (riservata) { const s = segnoRiservato(); parti[s] = blob('secret', s); }
      await clipboard.write([new ClipboardItem(parti)]);
      return true;
    } catch (e) {
      console.warn('[appunti] copia non scritta:', e?.message || e);
      if (!riservata || !testo) return false;
      try { await clipboard.writeText(testo); return true; } catch (_) { return false; }
    }
  });
}

/** Un collegamento copiato puntandolo: l'indirizzo, e la forma formattata con le sue parole. */
function link(url, nome = '') {
  const testo = String(url || '').trim();
  return { testo, html: forme().diLink(testo, nome) };
}

/** Un'immagine: i pixel, il suo indirizzo se ne ha uno, e la forma formattata che porta anche il collegamento attorno. */
function immagine(png, { src = '', alt = '', dentro = '' } = {}) {
  const html = forme().diImmagine(src, alt, dentro);
  return { testo: html ? String(src).trim() : '', html, immagine: png };
}

module.exports = { scrivi, link, immagine, segnoRiservato };
