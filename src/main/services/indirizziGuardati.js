// Il guardiano sugli indirizzi (#4500): quali azioni ci passano e cosa succede dopo il suo esito. Chi decide se un indirizzo
// era già davanti a Filo è la porta delle uscite (porteUscita.js), che lo scrive in `_nonCompare` ed `_exfil`.

const Guardiano = require('./guardiano');
const PageRead = require('./pageRead');

// Contattano l'indirizzo e basta: passato il guardiano non resta niente da chiedere.
const LETTURE = new Set(['LEGGI_PAGINA', 'NAVIGA', 'TRASCRIVI_MEDIA', 'RITAGLIA_VIDEO']);
// Lo tengono da parte e ne chiedono l'icona, o lasciano un file: dopo il guardiano vale la decisione di sempre.
const ALTRE = new Set(['SALVA_PER_DOPO', 'BARRA_SITI', 'SCARICA_FILE']);

// → null (non lo riguarda), { libero }, { muto } o { fermo: l'esito dell'azione, che non parte }.
async function giudica(action, { type, chatId = '', parole = '', azioni = null, provenienza = null, segnale = null } = {}) {
  if (!LETTURE.has(type) && !ALTRE.has(type)) return null;
  const indirizzo = String(globalThis.SN_URL_EXFIL.indirizzoInUscita(action) || '');
  // Un file del computer, una mail o un telefono non sono pagine: chiedono come prima.
  if (!indirizzo || globalThis.SN_URL_NAV.fileDiQuestoComputer(indirizzo) || /^(?!https?:)[a-z][a-z0-9+-]*:/i.test(indirizzo)) return null;
  const libero = LETTURE.has(type);
  if (!action._nonCompare && !action._exfil) return libero ? { libero } : null;
  // Il file sta su un altro sito (#1829) e il guardiano vede solo la pagina: la domanda all'utente mostra tutti e due.
  if (action._link) return null;
  const fatti = [
    ...(action._nonCompare ? ['L\'indirizzo l\'ha scritto il modello a memoria: non compare nelle parole dell\'utente, nei risultati, nelle pagine lette, nei loro link, nelle schede né nella cronologia.'] : []),
    ...(action._exfilReason ? [`L'indirizzo ${action._exfilReason}.`] : []),
  ];
  const e = await Guardiano.giudica({
    azione: action, tipo: 'indirizzo', fatti, segnale,
    voci: await Guardiano.conversazione({ chatId, parole, azioni: azioni || [] }),
  });
  if (e.interrotto) return { fermo: { executed: false, kept: false } };
  if (e.esito === 'muto') return { muto: true };
  if (e.esito === 'blocca') {
    return { fermo: { executed: false, kept: false, output: { blocked: 'guardiano', url: indirizzo, motivo: e.motivo } } };
  }
  for (const k of ['_nonCompare', '_exfil', '_exfilReason', '_exfilDa']) delete action[k];
  PageRead.annotaPassato(provenienza, indirizzo);
  return libero ? { libero } : null;
}

module.exports = { giudica };
