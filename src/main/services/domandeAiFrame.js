// Una domanda del main a Filo dentro un solo frame, e la sua risposta: vale solo dal frame interrogato, una volta.
// Passa dal mondo di Filo e mai dalla pagina, che non deve sapere né che è stata fatta né cosa è stato risposto.
'use strict';

const domande = new Map();

/** La risposta del frame (il messaggio com'è arrivato: chi chiede ne controlla la forma), o null se non risponde. */
function chiediAlFrame(wc, frame, messaggio, ms) {
  return new Promise((risolvi) => {
    const id = require('node:crypto').randomBytes(16).toString('hex');
    let timer = null;
    const fine = (r) => { clearTimeout(timer); domande.delete(id); risolvi(r); };
    timer = setTimeout(() => fine(null), ms);
    domande.set(id, { wc, ftn: frame.frameTreeNodeId, fine });
    try { frame.send('filo:broadcast', { ...messaggio, id }); } catch (_) { fine(null); }
  });
}

/** Una risposta arrivata da `sender`: true se era attesa da lui. */
function rispostaDalFrame(sender, msg) {
  const d = msg && typeof msg.id === 'string' ? domande.get(msg.id) : null;
  if (!d || !sender || sender.wc !== d.wc) return false;
  try { if (sender.frame.frameTreeNodeId !== d.ftn) return false; } catch (_) { return false; }
  d.fine(msg);
  return true;
}

module.exports = { chiediAlFrame, rispostaDalFrame };
