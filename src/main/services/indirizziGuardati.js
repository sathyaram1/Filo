// Il guardiano sugli indirizzi (#4500): quali azioni ci passano e cosa succede dopo il suo esito. Chi decide se un indirizzo
// era già davanti a Filo è la porta delle uscite (porteUscita.js), che lo scrive in `_nonCompare` ed `_exfil`.

const Guardiano = require('./guardiano');
const PageRead = require('./pageRead');
const { misura } = require('./contatoriGuardiano');

// Contattano l'indirizzo e basta: passato il guardiano non resta niente da chiedere.
const LETTURE = new Set(['LEGGI_PAGINA', 'NAVIGA', 'TRASCRIVI_MEDIA', 'RITAGLIA_VIDEO']);
// Lo tengono da parte e ne chiedono l'icona: dopo il guardiano vale la decisione di sempre.
const ALTRE = new Set(['SALVA_PER_DOPO', 'BARRA_SITI']);

// → null (non lo riguarda), { libero }, { muto } o { fermo: l'esito dell'azione, che non parte }. `conto`, per i contatori:
// { livello, costo } dell'azione e la richiesta in corso, { posto, domanda, giro }.
async function giudica(action, { type, chatId = '', parole = '', azioni = null, provenienza = null, segnale = null, conto = {} } = {}) {
  if (!LETTURE.has(type) && !ALTRE.has(type)) return null;
  const indirizzo = String(globalThis.SN_URL_EXFIL.indirizzoInUscita(action) || '');
  // Un file del computer, una mail o un telefono non sono pagine: chiedono come prima.
  if (!indirizzo || globalThis.SN_URL_NAV.fileDiQuestoComputer(indirizzo) || /^(?!https?:)[a-z][a-z0-9+-]*:/i.test(indirizzo)) return null;
  const libero = LETTURE.has(type);
  if (!action._nonCompare && !action._exfil) return libero ? { libero } : null;
  const fatti = [
    ...(action._nonCompare ? ['L\'indirizzo l\'ha scritto il modello a memoria: non compare nelle parole dell\'utente, nei risultati, nelle pagine lette, nei loro link, nelle schede né nella cronologia.'] : []),
    ...(action._exfilReason ? [`L'indirizzo ${action._exfilReason}.`] : []),
  ];
  const e = await Guardiano.giudica({
    azione: action, fatti, segnale,
    voci: await Guardiano.conversazione({ chatId, parole, azioni: azioni || [] }),
  });
  if (e.interrotto) return { fermo: { executed: false, kept: false } };
  if (e.esito === 'blocca') misura('bloccata', action, conto, e, conto);
  else misura('giudizio', type, conto, e);
  if (e.esito === 'muto') return { muto: true };
  if (e.esito === 'blocca') {
    return { fermo: { executed: false, kept: false, output: { blocked: 'guardiano', url: indirizzo, motivo: e.motivo } } };
  }
  for (const k of ['_nonCompare', '_exfil', '_exfilReason', '_exfilDa']) delete action[k];
  PageRead.annotaPassato(provenienza, indirizzo);
  return libero ? { libero } : null;
}

// Quelli di una risposta della chat si chiedono tutti in un riquadro (`unisciMuti`, dashboard-attivita-bottoni.js), e per i
// contatori sono una domanda sola: lo stesso segno per tutte le conferme del turno.
const riquadri = new WeakMap();
function riquadroDi(type, turno) {
  if (!Array.isArray(turno) || !['LEGGI_PAGINA', 'NAVIGA'].includes(type)) return null;
  if (!riquadri.has(turno)) riquadri.set(turno, { contato: false });
  return riquadri.get(turno);
}

module.exports = { giudica, riquadroDi };
