// Una pagina riscritta da capo (document.open) ha i suoi ascolti prima di quelli di Filo, e un sito che ferma l'Esc sulla
// finestra lo vedeva per primo (#859.1). Lì il preload dice quando ha un pezzo di Filo aperto, e l'Esc lo prende il main
// prima della pagina e lo consegna a quel riquadro. Prove: tests/esc-sito-che-si-tiene-il-tasto.spec.mjs.

const aperti = new WeakMap();

const chiave = (processId, routingId) => `${processId}-${routingId}`;

function segna(wc, frame, si) {
  if (!wc || !frame || typeof si !== 'boolean') return;
  let m = aperti.get(wc);
  if (!m) { m = new Map(); aperti.set(wc, m); }
  const k = chiave(frame.processId, frame.routingId);
  if (si) m.set(k, frame);
  else m.delete(k);
}

// Il riquadro ha cambiato documento: quello nuovo non ha detto niente.
function dimentica(wc, processId, routingId) {
  const m = wc && aperti.get(wc);
  if (m) m.delete(chiave(processId, routingId));
}

function tasto(wc, input) {
  if (!input || input.type !== 'keyDown' || (input.key !== 'Escape' && input.code !== 'Escape')) return false;
  const m = wc && aperti.get(wc);
  if (!m || !m.size) return false;
  let dato = false;
  for (const [k, f] of m) {
    try {
      if (f.detached) { m.delete(k); continue; }
      f.send('filo:esc-dal-main');
      dato = true;
    } catch (_) { m.delete(k); }
  }
  return dato;
}

module.exports = { segna, dimentica, tasto };
