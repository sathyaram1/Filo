// Lo sfondo della home scelto da una pagina di Filo (#2649, #3498): un'immagine, il carosello, una descrizione a parole.
// Dai siti no: il loro tasto destro non ha queste voci, e un sito non cambia la home di nessuno.

const { soloFilo } = require('./origine');

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  // Caricato all'avvio: la pulizia delle copie orfane deve già sapere che le immagini della home sono in uso.
  const Sfondo = require('../sfondoHome');
  const Carosello = require('../caroselloSfondo');
  on(MSG.SFONDO_HOME_IMPOSTA, soloFilo(async (msg) => (msg && msg.rif ? Sfondo.metti(String(msg.rif)) : Sfondo.imposta(msg && msg.dataUrl))));

  const GIRO = {
    aggiungi: (m) => Carosello.aggiungi([m.voce]),
    togli: (m) => Carosello.togli(String(m.src || '')),
    ogni: (m) => Carosello.ogni(m.ogni),
    spegni: () => Carosello.spegni(),
  };
  on(MSG.SFONDO_CAROSELLO, soloFilo(async (msg) => {
    const fai = msg && Object.prototype.hasOwnProperty.call(GIRO, msg.fai) ? GIRO[msg.fai] : null;
    if (!fai) return { ok: false, frase: 'Il carosello non sa fare questa cosa.' };
    const r = await fai(msg);
    return r.ok ? r : { ...r, frase: `${r.frase[0].toUpperCase()}${r.frase.slice(1)}.` };
  }));

  on(MSG.SFONDO_A_PAROLE, soloFilo(async (msg, sender) => {
    const P = require('../sfondoAParole');
    return msg && msg.azione ? P.esegui({ ...msg, sender }, ctx.executeFiloAction) : P.scegli(msg && msg.testo);
  }));
};
