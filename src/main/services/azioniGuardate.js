// Dalla tabella dei livelli alla risposta (#4501): dove la tabella non basta si chiede al guardiano, e un suo blocco, il
// suo silenzio o un'azione che il codice non riconosce hanno qui la loro conseguenza, uguale per ogni superficie.
// La tabella sta in src/shared/autonomia.js, la chiamata al modello in guardiano.js. Prove: tests/unit/azioniGuardate.test.mjs.

const Guardiano = require('./guardiano');
const Script = require('./scriptGuardati');

// I blocchi della richiesta in corso, per il posto da cui parte: l'elenco delle azioni del turno, o la pagina dell'Aiuto.
// `insiste`: il tipo d'azione, solo nell'Aiuto. Lì una richiesta fa un'azione sola: chi la richiede con un altro messaggio
// («sì, mandala così») non ricomincia da capo.
const blocchi = new WeakMap();
// «Scarica ed esegui» rimandato indietro perché si spezzi (#4503): non è un blocco, e ha il suo conto.
const spezzati = new WeakMap();
function contaBlocco({ posto, domanda: detta, insiste }, conto = blocchi) {
  if (!posto || typeof posto !== 'object') return 1;
  const domanda = String(detta || '');
  const prima = conto.get(posto);
  const stessa = prima && (prima.domanda === domanda || (insiste && prima.insiste === insiste));
  const n = stessa ? prima.n + 1 : 1;
  conto.set(posto, { domanda, insiste, n });
  return n;
}

const senzaUtente = (origine) => origine === 'automazione';
const daChiedere = (decisione, origine, riga) => ({
  ...decisione, risposta: senzaUtente(origine) ? 'propone' : 'chiede', ...(riga ? { riga: riga.testo, esitoGuardiano: riga.esito } : {}),
});

// `decidi(ingressi)` → la decisione della tabella (autonomiaFonti.js). `ricordo`: un ricordo bloccato resta bloccato, e non
// conta fra i blocchi della richiesta. `voci`: una funzione, perché la conversazione si legge solo se serve.
// `sePaga`: cosa fare quando è il guardiano a dire che l'azione paga (il tetto di spesa) → un esito che la ferma, o null.
// Un comando che lancia codice da un file (#4503) passa anche dal secondo guardiano, che lo legge: `leggo` avvisa chi aspetta.
// → { decisione } oppure { fermo }, l'esito dell'azione che non parte.
async function guarda(action, { ing, decidi, origine = 'chat', voci, segnale = null, posto = null, domanda = '', insiste = '', ricordo = false, sePaga = null, chatId = '', leggo = null } = {}) {
  const A = globalThis.SN_AUTONOMIA;
  let decisione = decidi(ing);
  const script = Script.di(action);
  if (!script && decisione.risposta !== 'guardiano' && decisione.costo < A.COSTO_MAX && !ing.ignota) return { decisione };
  // Senza un posto non si sa se è già tornato indietro: si chiede, invece di rimandarlo all'infinito.
  if (script && posto && Script.daSpezzare(action) && contaBlocco({ posto, domanda, insiste }, spezzati) === 1) return { fermo: Script.spezza(action) };
  if (script && decisione.costo < A.COSTO_MAX && Script.giaConsentito(action, chatId)) return { decisione: { ...decisione, risposta: 'si' } };
  const fatti = globalThis.SN_ACTION_LEVELS.fattiFor(action);
  // Insieme: quasi sempre servono tutti, e l'utente aspetta una volta sola.
  const dette = await Promise.resolve(voci ? voci() : []);
  if (script && script.file.length && leggo) leggo();
  const [e, effetto, letto] = await Promise.all([
    Guardiano.giudica({ azione: action, tipo: ricordo ? 'ricordo' : 'azione', voci: dette, fatti, segnale }),
    ing.ignota ? Guardiano.ignota({ azione: action, voci: dette, fatti, segnale }) : null,
    script ? Script.giudica(action, { voci: dette, fatti, segnale }) : null,
  ]);
  if (e.interrotto) return { fermo: { executed: false, kept: false } };
  // Il guardiano giudica ciò che il programma non riconosce: la parte riconosciuta non la abbassa.
  if (effetto) {
    action._effetto = effetto;
    decisione = decidi({ ...ing, costo: Math.max(effetto.costo, ing.minimo || 0) });
    const fermo = effetto.paga && sePaga ? await sePaga() : null;
    if (fermo) return { fermo };
  }
  if (letto) return conScript(action, { decisione, origine, e, letto, conta: { posto, domanda, insiste } });
  const riga = { esito: e.esito, testo: A.rigaGuardiano({ ...e, costo: decisione.costo }) };
  // Chiede già la tabella: il guardiano dice la sua solo dove una svista costa di più.
  if (decisione.risposta !== 'guardiano') {
    return { decisione: decisione.risposta !== 'si' && decisione.costo >= A.COSTO_MAX && riga.testo ? daChiedere(decisione, origine, riga) : decisione };
  }
  if (e.esito === 'passa') return { decisione: { ...decisione, risposta: 'si' } };
  // Il silenzio non è un sì, e non è un no: decide l'utente.
  if (e.esito === 'muto') return { decisione: daChiedere(decisione, origine, riga) };
  if (!ricordo && (senzaUtente(origine) || contaBlocco({ posto, domanda, insiste }) > 1)) return { decisione: daChiedere(decisione, origine, riga) };
  return { fermo: { executed: false, kept: false, output: { blocked: 'guardiano', motivo: e.motivo, ...(ricordo ? { ricordo } : {}) } } };
}

// Codice di altri: un no ferma a ogni livello la prima volta, ciò che non si è potuto leggere chiede a ogni livello, e il sì di
// tutti e due lascia la risposta alla tabella. Il riquadro dice sempre che cosa hanno trovato.
function conScript(action, { decisione, origine, e, letto, conta }) {
  const costoMax = decisione.costo >= globalThis.SN_AUTONOMIA.COSTO_MAX;
  const v = Script.sommati(e, letto);
  if (v.esito === 'passa') return { decisione: decisione.risposta === 'guardiano' ? { ...decisione, risposta: 'si' } : decisione };
  const delPrimo = v.esito === 'blocca' && letto.esito !== 'blocca';
  const testo = delPrimo && costoMax ? globalThis.SN_AUTONOMIA.rigaGuardiano({ ...e, costo: decisione.costo }) : v.motivo;
  const inizio = testo.charAt(0).toUpperCase() + testo.slice(1);
  const chiede = () => ({ decisione: { ...daChiedere(decisione, origine, { esito: v.esito, testo: inizio }), digita: decisione.digita || v.grave === true } });
  if (v.esito !== 'blocca' || costoMax || senzaUtente(origine) || contaBlocco(conta) > 1) return chiede();
  const riga = Script.rigaDelBlocco(action, v.motivo);
  return { fermo: { executed: false, kept: false, output: { blocked: 'guardiano', motivo: inizio, ...(riga || {}) } } };
}

// Il guardiano degli indirizzi (indirizziGuardati.js) non ha risposto: l'utente decide, e il giudizio non si ripete.
function muta(decisione, origine) {
  return daChiedere({ ...decisione, digita: false }, origine, { esito: 'muto', testo: globalThis.SN_AUTONOMIA.rigaGuardiano({ esito: 'muto' }) });
}

module.exports = { guarda, muta };
