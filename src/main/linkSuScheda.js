// Un collegamento lasciato sulla fila delle schede (#2393), come in Chrome: su una scheda la porta lì, fra due schede o
// sul «+» ne apre una nuova in quel posto. Chi l'ha trascinato può essere una pagina qualunque: passano gli indirizzi
// del web, e un file solo come il Ctrl+clic sulla pagina davanti (tabs.js, fileSullaFila). Barra: src/renderer/link-su-scheda.js.

'use strict';

// Il tetto di Chromium per un indirizzo: oltre, la navigazione fallirebbe comunque.
const MAX_URL = 2 * 1024 * 1024;

function indirizzo(s, schemi) {
  const t = typeof s === 'string' ? s.trim() : '';
  if (!t || t.length > MAX_URL) return '';
  try {
    const u = new URL(t);
    return schemi.includes(u.protocol) ? u.href : '';
  } catch (_) { return ''; }
}
const indirizzoDelWeb = (s) => indirizzo(s, ['http:', 'https:']);

// dati: { url, id } per una scheda, { url, indice } per una nuova in quel posto (senza indice: in fondo).
// Torna l'id della scheda che mostra il collegamento, o null se non si è aperto niente.
function ricevi(tm, dati) {
  if (!tm || !dati || typeof dati !== 'object') return null;
  const url = indirizzoDelWeb(dati.url);
  const file = url ? '' : indirizzo(dati.url, ['file:']);
  if (file && typeof tm.fileSullaFila === 'function') {
    const id = tm.fileSullaFila(file, { id: dati.id != null ? String(dati.id) : null });
    const indice = Number(dati.indice);
    if (id && dati.id == null && Number.isInteger(indice) && indice >= 0) tm.moveTab(id, indice, { trascinata: false });
    return id || null;
  }
  if (!url) return null;
  // Il rilascio è un gesto vero dell'utente su Filo (#814.12); da dove arrivi il collegamento non si sa.
  const origine = { gesto: true };
  if (dati.id != null) {
    const id = String(dati.id);
    if (!tm.tabs.some((t) => t.id === id)) return null;
    tm.navigate(id, url, { origine });
    tm.activate(id);
    return id;
  }
  const id = tm.openTab(url, { origine });
  const indice = Number(dati.indice);
  if (id && Number.isInteger(indice) && indice >= 0) tm.moveTab(id, indice, { trascinata: false });
  return id || null;
}

module.exports = { ricevi, indirizzoDelWeb, MAX_URL };
