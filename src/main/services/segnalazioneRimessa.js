// Il testo di una segnalazione che la coda butta (cifratura impossibile, o un giorno di tentativi) torna al riquadro dei
// feedback del sito dove era stato scritto, che lo rimette nel campo alla prossima apertura (#602.1). Niente rete.
// Chiave per sito come le bozze (BOZZE_PER_SITO, #1071); regole in tests/unit/segnalazioneRimessa.test.mjs.

const CHIAVE = 'sn_feedback_rimessa';

// La bozza del riquadro (src/content/feedback.js, DRAFT_KEY).
const BOZZA = 'sn_feedback_draft_text';

/** La chiave del riquadro aperto su `url`, la stessa che SN_FILO_UI.chiaveDiBozza calcola nella pagina; null senza sito. PURA. */
function chiaveRimessa(url, nome = CHIAVE) {
  let u;
  try { u = new URL(String(url || '')); } catch (_) { return null; }
  if (u.protocol === 'filo:') return nome;
  // Per l'URL di Node un file del computer non ha origine, per la pagina sì.
  if (u.protocol === 'file:') return `${nome}@file://`;
  // Una pagina «blob:» ha l'origine del sito che l'ha creata.
  if (!['http:', 'https:', 'blob:'].includes(u.protocol) || u.origin === 'null') return null;
  return `${nome}@${u.origin}`;
}

/** Quello che il main dice al posto di un riquadro sparito fra «Invia» e la partenza (#1664.2): '' se non manca niente. PURA. */
function fraseSenzaRiquadro(d) {
  const intero = (v) => Math.min(99, Math.max(0, Math.floor(Number(v)) || 0));
  const mancano = intero(d && d.mancano);
  if (!mancano) return '';
  const totale = Math.max(mancano, intero(d.totale));
  const uno = mancano === 1;
  const cosa = mancano === totale ? (uno ? 'l’allegato' : 'gli allegati') : `${uno ? 'un allegato' : `${mancano} allegati`} su ${totale}`;
  return `Hai lasciato la pagina mentre preparavo gli allegati: il tuo feedback parte senza ${cosa}. `
    + (uno ? 'Se serve, mandalo con un altro feedback.' : 'Se servono, mandali con un altro feedback.');
}

/** Toglie la bozza partita, se è ancora quella: intanto un altro riquadro può averne scritta una nuova. */
async function togliBozza(payload, storage = require('../shim/storage')) {
  const chiave = chiaveRimessa(payload && payload.url, BOZZA);
  if (!chiave) return;
  const letto = await storage.get([chiave]);
  if (String((letto && letto[chiave]) || '').trim() === String(payload.text || '').trim()) await storage.remove([chiave]);
}

/** I riquadri che leggono la stessa bozza di `url`: il testo scritto in un sito non si manda a un altro. PURA. */
function stessaBozza(url) {
  const chiave = chiaveRimessa(url);
  return (altro) => !!chiave && chiaveRimessa(altro) === chiave;
}

// La stessa regola del riquadro che lo rimette nel campo: una sola, in SN_FEEDBACK.
function accoda(prima, testo) {
  if (!globalThis.SN_FEEDBACK) require('../../shared/feedback.js');
  return globalThis.SN_FEEDBACK.accodaTesto(prima, testo);
}

/** La frase che dice dove ritrovare il testo; '' se non c'è niente da rimettere. PURA. */
function fraseRimessa(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  if (!String(p.text || '').trim() || !chiaveRimessa(p.url)) return '';
  const u = new URL(String(p.url));
  const dove = u.protocol === 'filo:' ? '' : u.protocol === 'file:' ? ' sulla pagina del tuo computer' : ` su ${new URL(u.origin).hostname}`;
  const allegati = (Array.isArray(p.images) ? p.images.length : 0) + (Array.isArray(p.files) ? p.files.length : 0);
  return `Quello che avevi scritto è di nuovo nel riquadro dei feedback${dove}, pronto da rimandare.`
    + `${allegati ? ' Gli allegati vanno rimessi.' : ''}`;
}

/** L'avviso di una segnalazione che la coda butta dopo un giorno di tentativi, con dove ritrovare il testo. PURA. */
function fraseScaduta(payload) {
  const dove = fraseRimessa(payload);
  return `La tua segnalazione non è partita: per un giorno Filo non è riuscito a mandarla.${dove ? ` ${dove}` : ''}`;
}

/** Mette il testo della segnalazione dove il riquadro di quel sito lo ritrova. Ritorna true se l'ha messo. */
async function rimetti(payload, storage = require('../shim/storage')) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const chiave = chiaveRimessa(p.url);
  const testo = String(p.text || '');
  if (!chiave || !testo.trim()) return false;
  const letto = await storage.get([chiave]);
  const prima = letto && typeof letto[chiave] === 'string' ? letto[chiave] : '';
  const dopo = accoda(prima, testo);
  if (dopo !== prima) await storage.set({ [chiave]: dopo });
  return true;
}

module.exports = { CHIAVE, BOZZA, chiaveRimessa, fraseSenzaRiquadro, togliBozza, stessaBozza, accoda, fraseRimessa, fraseScaduta, rimetti };
