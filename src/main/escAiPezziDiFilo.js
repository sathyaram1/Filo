// Una pagina riscritta da capo (document.open) ha i suoi ascolti prima di quelli di Filo, e un sito che ferma l'Esc sulla
// finestra lo vedeva per primo (#859.1). Il preload di un riquadro riscritto dice se ha un pezzo di Filo aperto: l'Esc lo
// prende il main prima della pagina e lo consegna lì. Prove: tests/esc-sito-che-si-tiene-il-tasto.spec.mjs.

const riscritti = new WeakMap();

const chiave = (processId, routingId) => `${processId}-${routingId}`;

function segna(wc, frame, aperto) {
  if (!wc || !frame || typeof aperto !== 'boolean') return;
  let m = riscritti.get(wc);
  if (!m) { m = new Map(); riscritti.set(wc, m); }
  m.set(chiave(frame.processId, frame.routingId), { frame, aperto });
}

// Il riquadro ha cambiato documento: quello nuovo non ha detto niente.
function dimentica(wc, processId, routingId) {
  const m = wc && riscritti.get(wc);
  if (m) m.delete(chiave(processId, routingId));
}

// 'preso': l'Esc è andato ai pezzi di Filo aperti. 'riscritta': il riquadro col fuoco è riscritto e non ha niente di Filo
// aperto, quindi nessun ascolto nostro lo vedrà in tempo. null: la regola di sempre.
function tasto(wc, input) {
  if (!input || input.type !== 'keyDown' || (input.key !== 'Escape' && input.code !== 'Escape')) return null;
  const m = wc && riscritti.get(wc);
  if (!m || !m.size) return null;
  let preso = false;
  for (const [k, v] of m) {
    try {
      if (v.frame.detached) { m.delete(k); continue; }
      if (!v.aperto) continue;
      v.frame.send('filo:esc-dal-main');
      preso = true;
    } catch (_) { m.delete(k); }
  }
  if (preso) return 'preso';
  let fuoco = null;
  try { fuoco = wc.focusedFrame || wc.mainFrame; } catch (_) { fuoco = null; }
  return fuoco && m.has(chiave(fuoco.processId, fuoco.routingId)) ? 'riscritta' : null;
}

module.exports = { segna, dimentica, tasto };
