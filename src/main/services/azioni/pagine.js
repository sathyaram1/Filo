// MOSTRA_PAGINA (#2385): la pagina che il modello scrive nella sua bolla, salvata con lo stato del turno che l'ha scritta.
// Non la apre: la posa la home (src/main/pagineNelleBolle.js) quando la bolla è in vista.

async function azioneMostraPagina(action, { sender, contesto, fontiLette, assistente, richiesta, parole, chatId, compito }) {
  const PB = globalThis.SN_PAGINE_BOLLE;
  // L'Aiuto sopra un sito vive nel DOM del sito: le pagine stanno solo nella chat di Filo.
  if (assistente) return { executed: false, kept: false, output: { error: 'le pagine si mostrano solo nella chat di Filo nella home' } };
  const c = PB.controllaPagina(action);
  if (!c.ok) return { executed: false, kept: false, output: { error: c.errore } };
  const { fontiDelCompito } = require('../autonomiaFonti');
  const stato = PB.statoDelTurno({ fonti: fontiDelCompito(sender, contesto, fontiLette), richiesta, parole, contesto, compito });
  const p = require('../portaPagine').nuova({ html: c.html, titolo: c.titolo, stato, chatId: typeof chatId === 'string' ? chatId : '' });
  return { executed: true, kept: true, output: { pagina: { id: p.id, titolo: p.titolo }, frase: 'La pagina è nella tua bolla, sotto il testo della risposta.' } };
}

module.exports = {
  MOSTRA_PAGINA: azioneMostraPagina,
};
