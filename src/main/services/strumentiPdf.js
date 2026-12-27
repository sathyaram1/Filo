// Gli strumenti del lettore PDF chiesti a parole (#3490): la chat li comanda alla pagina, che li fa come dal suo pannello.
'use strict';

require('../../shared/documentoPdf.js');
const { COMANDI } = globalThis.SN_DOC_PDF;
const L = () => require('./lettorePdf');
const ATTESA_MS = 20000;

// Il PDF di cui parla chi scrive: quello davanti, o dalla home l'ultimo che ha usato.
function schedaPdf(tm) {
  const davanti = tm.tabs.find((t) => t.id === tm.activeId);
  if (davanti && L().idDellaScheda(davanti)) return davanti;
  if (davanti && L().eSito(davanti)) return null;
  return tm.tabs.filter((t) => L().idDellaScheda(t)).sort((a, b) => (b.lastActiveAt || 0) - (a.lastActiveAt || 0))[0] || null;
}

async function usa(tm, { cosa, pagina, testo, verso } = {}) {
  const c = String(cosa || '').trim().toLowerCase();
  if (!COMANDI.includes(c))return { ok: false, motivo: 'cosa' };
  const tab = tm && schedaPdf(tm);
  if (!tab) return { ok: false, motivo: 'no-pdf', cosa: c };
  // Il risultato si vede lì: dalla home ci si va.
  if (tab.id !== tm.activeId) tm.activate(tab.id);
  const dati = { pagina: String(pagina ?? '').slice(0, 40), testo: String(testo ?? '').slice(0, 500), verso: verso === 'sinistra' ? 'sinistra' : 'destra' };
  let t = 0;
  const r = await Promise.race([
    tab.view.webContents.executeJavaScript(`window.SN_PDF ? window.SN_PDF.strumento(${JSON.stringify(c)}, ${JSON.stringify(dati)}) : null`).catch(() => null),
    new Promise((ok) => { t = setTimeout(() => ok(null), ATTESA_MS); }),
  ]);
  clearTimeout(t);
  return { ...(r && typeof r === 'object' ? r : { ok: false, motivo: 'muto' }), cosa: c };
}

const FATTO = {
  stampa: 'La finestra di stampa si sta aprendo: sceglie e conferma l\'utente.',
  copia: 'Copia salvata nei Download, con ciò che l\'utente ha scritto nei campi.',
  gira: 'Vista girata.', due_pagine: 'Due pagine affiancate.', una_pagina: 'Una pagina alla volta.',
  miniature: 'Miniature aperte di fianco.', indice: 'Indice aperto di fianco.',
};
const NON_FATTO = {
  cosa: `quello strumento non esiste. Ci sono: ${COMANDI.join(', ')}.`,
  'no-pdf': 'non c\'è un PDF aperto davanti. Dillo all\'utente.',
  chiuso: 'il documento non è aperto: sta ancora scendendo, chiede la password o non si legge. Dillo all\'utente.',
  muto: 'il lettore non ha risposto. Dillo all\'utente, e non ripetere uguale.',
  testo: 'manca il testo da cercare.',
};

function esitoPerModello(o) {
  if (o.ok && o.cosa === 'cerca') {
    return `Ricerca aperta nel lettore${Number.isInteger(o.trovati) ? `: ${o.trovati} ${o.trovati === 1 ? 'risultato' : 'risultati'}` : ''}. Per sapere cosa dice il documento leggilo con web(leggi).`;
  }
  if (o.ok) return FATTO[o.cosa] || 'Fatto.';
  if (o.motivo === 'pagina') return `Non fatto: quella pagina non c'è, il documento ne ha ${o.pagine}. Dillo all'utente.`;
  return `Non fatto: ${NON_FATTO[o.motivo] || 'la copia non è riuscita, l\'utente ne ha visto il motivo nel lettore.'}`;
}

module.exports = { usa, esitoPerModello };
