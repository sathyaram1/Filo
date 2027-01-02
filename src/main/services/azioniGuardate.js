// Dalla tabella dei livelli alla risposta (#4501): dove la tabella non basta si chiede al guardiano, e un suo blocco, il
// suo silenzio o un'azione che il codice non riconosce hanno qui la loro conseguenza, uguale per ogni superficie.
// La tabella sta in src/shared/autonomia.js, la chiamata al modello in guardiano.js. Prove: tests/unit/azioniGuardate.test.mjs.

const Guardiano = require('./guardiano');
const { misura } = require('./contatoriGuardiano');

// I blocchi della richiesta in corso, per il posto da cui parte: l'elenco delle azioni del turno, o la pagina dell'Aiuto.
// `insiste`: il tipo d'azione, solo nell'Aiuto. Lì una richiesta fa un'azione sola: chi la richiede con un altro messaggio
// («sì, mandala così») non ricomincia da capo.
const blocchi = new WeakMap();
function contaBlocco({ posto, domanda: detta, insiste }) {
  if (!posto || typeof posto !== 'object') return 1;
  const domanda = String(detta || '');
  const prima = blocchi.get(posto);
  const stessa = prima && (prima.domanda === domanda || (insiste && prima.insiste === insiste));
  const n = stessa ? prima.n + 1 : 1;
  blocchi.set(posto, { domanda, insiste, n });
  return n;
}

const senzaUtente = (origine) => origine === 'automazione';
const daChiedere = (decisione, origine, riga) => ({
  ...decisione, risposta: senzaUtente(origine) ? 'propone' : 'chiede', ...(riga ? { riga: riga.testo, esitoGuardiano: riga.esito } : {}),
});

// `decidi(ingressi)` → la decisione della tabella (autonomiaFonti.js). `ricordo`: un ricordo bloccato resta bloccato, e non
// conta fra i blocchi della richiesta. `voci`: una funzione, perché la conversazione si legge solo se serve.
// `sePaga`: cosa fare quando è il guardiano a dire che l'azione paga (il tetto di spesa) → un esito che la ferma, o null.
// `giro`: quale giro del modello l'ha chiesta, per i contatori.
// → { decisione } oppure { fermo }, l'esito dell'azione che non parte.
async function guarda(action, { ing, decidi, origine = 'chat', voci, segnale = null, posto = null, domanda = '', giro = null, insiste = '', ricordo = false, sePaga = null } = {}) {
  const A = globalThis.SN_AUTONOMIA;
  let decisione = decidi(ing);
  if (decisione.risposta !== 'guardiano' && decisione.costo < A.COSTO_MAX && !ing.ignota) return { decisione };
  const fatti = globalThis.SN_ACTION_LEVELS.fattiFor(action);
  // Insieme: quasi sempre servono tutti e due, e l'utente aspetta una volta sola.
  const dette = await Promise.resolve(voci ? voci() : []);
  const [e, effetto] = await Promise.all([
    Guardiano.giudica({ azione: action, voci: dette, fatti, segnale }),
    ing.ignota ? Guardiano.ignota({ azione: action, voci: dette, fatti, segnale }) : null,
  ]);
  if (e.interrotto) return { fermo: { executed: false, kept: false } };
  // Il guardiano giudica ciò che il programma non riconosce: la parte riconosciuta non la abbassa.
  if (effetto) {
    action._effetto = effetto;
    decisione = decidi({ ...ing, costo: Math.max(effetto.costo, ing.minimo || 0) });
  }
  const info = { livello: decisione.livello, costo: decisione.costo };
  const tipo = String(action.type || '').toUpperCase();
  const ignota = ing.ignota ? info : null;
  if (ignota) misura('ignota', tipo, info);
  const fermo = effetto && effetto.paga && sePaga ? await sePaga() : null;
  if (fermo) return { fermo };
  // `seguito`: di cosa è la risposta che l'utente darà, per i contatori.
  const conta = (chiede) => {
    if (e.esito !== 'blocca') misura('giudizio', tipo, info, e);
    const blocco = e.esito === 'blocca' ? misura('bloccata', action, info, e, { posto: ricordo ? null : posto, domanda: insiste || domanda, giro, chiede }) : null;
    return chiede && (blocco || ignota) ? { seguito: { blocco: blocco || null, ignota } } : {};
  };
  const riga = { esito: e.esito, testo: A.rigaGuardiano({ ...e, costo: decisione.costo }) };
  // Chiede già la tabella: il guardiano dice la sua solo dove una svista costa di più.
  if (decisione.risposta !== 'guardiano') {
    // Un blocco che non ferma e non chiede niente non è un blocco.
    const chiede = decisione.risposta !== 'si';
    const seguito = chiede || e.esito !== 'blocca' ? conta(chiede) : {};
    return { decisione: { ...(chiede && decisione.costo >= A.COSTO_MAX && riga.testo ? daChiedere(decisione, origine, riga) : decisione), ...seguito } };
  }
  if (e.esito === 'passa') { conta(false); return { decisione: { ...decisione, risposta: 'si' } }; }
  // Il silenzio non è un sì, e non è un no: decide l'utente.
  const chiede = e.esito === 'muto' || (!ricordo && (senzaUtente(origine) || contaBlocco({ posto, domanda, insiste }) > 1));
  const seguito = conta(chiede);
  if (chiede) return { decisione: { ...daChiedere(decisione, origine, riga), ...seguito } };
  return { fermo: { executed: false, kept: false, output: { blocked: 'guardiano', motivo: e.motivo, ...(ricordo ? { ricordo } : {}) } } };
}

// Il guardiano degli indirizzi (indirizziGuardati.js) non ha risposto: l'utente decide, e il giudizio non si ripete.
function muta(decisione, origine) {
  return daChiedere({ ...decisione, digita: false }, origine, { esito: 'muto', testo: globalThis.SN_AUTONOMIA.rigaGuardiano({ esito: 'muto' }) });
}

module.exports = { guarda, muta };
