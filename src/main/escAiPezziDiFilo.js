// Una pagina riscritta da capo (document.open) ha i suoi ascolti prima di quelli di Filo, e un sito che ferma l'Esc sulla
// finestra lo vedeva per primo (#859.1). Lì l'Esc lo prende il main e lo dà prima ai pezzi di Filo; se non lo usano torna
// alla pagina, vero com'era. Prove: tests/esc-sito-che-si-tiene-il-tasto.spec.mjs.

const riscritti = new WeakMap();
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

// Il riquadro ha cambiato documento: quello nuovo non è riscritto.
function dimentica(wc, processId, routingId) {
  const m = wc && riscritti.get(wc);
  if (m) m.delete(`${processId}-${routingId}`);
}

// Dal before-input-event della scheda: true se l'Esc l'ha preso il main. `nonUsato(wc)`: cosa fa l'Esc che i pezzi di
// Filo non hanno usato; di serie torna alla pagina.
function tasto(wc, input, nonUsato = allaPagina) {
  if (!input || input.type !== 'keyDown' || (input.key !== 'Escape' && input.code !== 'Escape')) return false;
  if (wc._filoEscRimandato) { wc._filoEscRimandato = false; return false; }
  const m = riscritti.get(wc);
  if (!m || !m.size) return false;
  let f = null;
  try { f = wc.focusedFrame || wc.mainFrame; } catch (_) { f = null; }
  if (!f || f.detached || !m.has(chiave(f))) return false;
  const giro = ++giri;
  try { f.send('filo:esc-dal-main', giro); } catch (_) { return false; }
  const timer = setTimeout(() => risposta(wc, giro, false), RISPOSTA_MS);
  attese.set(wc, { giro, timer, nonUsato });
  return true;
}

function risposta(wc, giro, usato) {
  const a = wc && attese.get(wc);
  if (!a || a.giro !== giro) return;
  clearTimeout(a.timer);
  attese.delete(wc);
  if (!usato && !wc.isDestroyed()) { try { a.nonUsato(wc); } catch (_) {} }
}

// Lo stesso tasto, vero, alla pagina: questa volta passa senza fermarsi qui.
function allaPagina(wc) {
  wc._filoEscRimandato = true;
  try { wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); } catch (_) { wc._filoEscRimandato = false; }
}

module.exports = { segna, dimentica, tasto, risposta, allaPagina };
