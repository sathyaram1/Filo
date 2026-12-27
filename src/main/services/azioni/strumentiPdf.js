// L'azione che comanda a parole gli strumenti del lettore PDF (#3490).
// Esporta la tabella tipo -> funzione che eseguiAzioneFilo consulta dopo il preambolo.

const { winOf } = require('../handlersComuni');

async function azioneStrumentoPdf(action, { sender }) {
  const r = await require('../strumentiPdf').usa(winOf(sender)?._filoTabs, action);
  return { executed: r.ok === true, kept: false, output: r };
}

module.exports = {
  STRUMENTO_PDF: azioneStrumentoPdf,
};
