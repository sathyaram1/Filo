// Una pagina riscritta da capo (document.open) ha i suoi ascolti prima di quelli di Filo, e un sito che ferma l'Esc sulla
// finestra lo vedeva per primo (#859.1). Lì l'Esc lo prende il main e lo dà prima ai pezzi di Filo; se non lo usano torna
// alla pagina, vero com'era. Prove: tests/esc-sito-che-si-tiene-il-tasto.spec.mjs.

const riscritti = new WeakMap();
// I documenti riscritti che hanno adesso un menu o un riquadro di Filo aperto: lo dicono loro (src/preload/pezziAperti.js).
const conPezzi = new WeakMap();
const attese = new WeakMap();
// Un riquadro che non risponde non si tiene il tasto.
const RISPOSTA_MS = 300;
let giri = 0;

const chiave = (f) => `${f.processId}-${f.routingId}`;

function segna(wc, frame) {
  if (!wc || !frame) return;
  let m = riscritti.get(wc);
  if (!m) { m = new Map(); riscritti.set(wc, m); }
  m.set(chiave(frame), frame);
}

function pezzi(wc, frame, aperti) {
  if (!wc || !frame) return;
  let s = conPezzi.get(wc);
  if (!s) { s = new Set(); conPezzi.set(wc, s); }
  if (aperti) s.add(chiave(frame)); else s.delete(chiave(frame));
}

// Il riquadro ha cambiato documento: quello nuovo non è riscritto, e i pezzi di Filo del vecchio non ci sono più.
function dimentica(wc, processId, routingId) {
  const m = wc && riscritti.get(wc);
  if (m) m.delete(`${processId}-${routingId}`);
  const s = wc && conPezzi.get(wc);
  if (s) s.delete(`${processId}-${routingId}`);
}

// Il documento a cui va l'Esc che Filo consegna: quello dell'ultimo gesto dell'utente, dove sta il menu che ha aperto
// (#405), anche se il fuoco è rimasto altrove (#1715.1); poi quello col fuoco.
function frameDellEsc(wc) {
  try {
    const attivo = wc._filoActiveFrame;
    return (attivo && !attivo.detached ? attivo : null) || wc.focusedFrame || wc.mainFrame || null;
  } catch (_) { return null; }
}

// I tasti tenuti insieme all'Esc, nella forma di sendInputEvent: un Maiusc+Esc rimandato resta Maiusc+Esc.
function modificatori(input) {
  return ['shift', 'control', 'alt', 'meta'].filter((k) => input[k] === true);
}

// Dal before-input-event della scheda: true se l'Esc l'ha preso il main. `nonUsato(wc, modificatori)`: cosa fa l'Esc
// che i pezzi di Filo non hanno usato; di serie torna alla pagina. `soloConPezzi`: fuori dallo schermo intero il giro dal
// main costa al sito ritardo e ordine dei tasti, e si fa solo quando c'è un pezzo di Filo che l'Esc deve chiudere (#1715.2).
function tasto(wc, input, nonUsato = allaPagina, { soloConPezzi = false } = {}) {
  if (!input || input.type !== 'keyDown' || (input.key !== 'Escape' && input.code !== 'Escape')) return false;
  if (wc._filoEscRimandato) { wc._filoEscRimandato = false; return false; }
  const m = riscritti.get(wc);
  if (!m || !m.size) return false;
  const f = frameDellEsc(wc);
  if (!f || f.detached || !m.has(chiave(f))) return false;
  if (soloConPezzi && !(conPezzi.get(wc) && conPezzi.get(wc).has(chiave(f)))) return false;
  const giro = ++giri;
  const mod = modificatori(input);
  try { f.send('filo:esc-dal-main', giro, mod); } catch (_) { return false; }
  const timer = setTimeout(() => risposta(wc, giro, false), RISPOSTA_MS);
  attese.set(wc, { giro, timer, nonUsato, mod });
  return true;
}

function risposta(wc, giro, usato) {
  const a = wc && attese.get(wc);
  if (!a || a.giro !== giro) return;
  clearTimeout(a.timer);
  attese.delete(wc);
  if (!usato && !wc.isDestroyed()) { try { a.nonUsato(wc, a.mod); } catch (_) {} }
}

// Lo stesso tasto, vero, alla pagina: questa volta passa senza fermarsi qui.
function allaPagina(wc, mod = []) {
  wc._filoEscRimandato = true;
  try { wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape', modifiers: mod }); } catch (_) { wc._filoEscRimandato = false; }
}

module.exports = { segna, pezzi, dimentica, frameDellEsc, tasto, risposta, allaPagina };
