// Le righe con cui Filo dice al modello com'è andata la lettura di una pagina: non letta, letta in parte, presa da una
// copia. Solo frasi: la lettura è di pageRead.js, il blocco intero di osservazioniPerModello.js (pageReadsForPrompt).

'use strict';

// Cosa fare di una pagina che non si è lasciata leggere: il motivo decide se riprovare, passare dalla scheda o cambiare fonte.
function consiglioPaginaNonLetta(out) {
  const stato = Number(out.stato) || 0;
  switch (out.errore) {
    case 'solo-avviso':
      return `Filo ha aperto la pagina e ha provato a chiudere l'avviso, ma della pagina si vede solo quello: non rispondere su quel testo. Di' all'utente che hai visto solo ${out.avviso === 'cookie' ? 'l\'avviso sui cookie' : 'un avviso'}, non la pagina, e se il dato serve prova un'altra fonte.`;
    case 'rete-locale':
      return 'È un indirizzo della rete di casa o dell\'ufficio: Filo non lo scarica. Se l\'utente l\'ha aperto in una scheda, richiamando web(leggi) con lo stesso indirizzo lo leggi da lì.';
    case 'pericoloso':
      return 'Il rilevatore di siti pericolosi di Filo l\'ha segnalato: non leggerlo, non proporlo all\'utente come fonte e cercane un\'altra.';
    case 'schema':
    case 'indirizzo':
      return 'Serve un indirizzo http o https preso dai risultati, dall\'utente o da una pagina letta, oppure il numero di una scheda web in TAB APERTE. Le pagine di Filo non si leggono così.';
    case 'scheda':
      return 'Controlla il numero nell\'elenco TAB APERTE dello STATO.';
    case 'spenta':
      return 'Dillo all\'utente e proponi di riaccenderla con impostazioni(imposta), leggere_schede true; se la pagina è pubblica puoi leggerla dal suo indirizzo.';
    case 'vietata':
      return 'Dillo all\'utente in una riga, senza cercare un\'altra strada.';
    case 'spento':
      return 'Senza commenti: true leggi la pagina coi commenti che ha già caricato: di\' che sono solo quelli, e che per averli tutti l\'utente riaccende «Tutti i commenti, quando li chiedo» nelle Preferenze.';
    case 'commenti':
      return 'Dillo all\'utente così com\'è, senza inventare commenti; per il resto della pagina usa web(leggi) senza commenti: true.';
    case 'file':
      return 'Un file del computer si legge così solo se è aperto in una scheda (il suo numero in TAB APERTE); altrimenti leggilo con file(leggi).';
    case 'http':
      if (stato === 404 || stato === 410) return 'Prova un altro risultato. Non inventare il contenuto.';
      if (stato === 401 || stato === 403 || stato === 429 || stato === 503) {
        return 'Il sito non si lascia leggere dai programmi: se il dato serve davvero, aprilo con scheda(apri) con background: true e poi rileggilo con web(leggi), che lo legge dalla scheda; altrimenti prova un\'altra fonte. Non inventare il contenuto.';
      }
      return 'Prova un\'altra fonte, o riprova una volta. Non inventare il contenuto.';
    case 'tempo':
    case 'rete':
      return 'Riprova una volta o prova un\'altra fonte. Non inventare il contenuto.';
    default:
      return 'Prova un\'altra fonte. Non inventare il contenuto.';
  }
}

const COPIA = 'una copia della pagina scaricata a parte senza l\'accesso dell\'utente, che può essere diversa da quello che vede lui';
const SE_MANCA = 'dillo all\'utente invece di concludere che la pagina non lo contiene.';
const MANCATO = {
  rete: 'la copia non è arrivata',
  diversa: 'la copia è un\'altra pagina, forse quella di accesso',
  finita: 'nemmeno la copia ha altro testo',
};
const quale = (out) => (out.fonte === 'resa' ? 'la pagina' : 'la scheda aperta');

// Una lettura fermata prima della fine della pagina lo dice in ogni pezzo, anche in quello vuoto oltre l'ultimo o in una
// prima parte senza testo: se no il modello crede di avere la pagina intera e risponde che il dato non c'è (#1307.3).
function avvisoLettaInParte(out, { indirizzo = '', oltre = false, vuota = false } = {}) {
  const perche = out.lettaInParte ? `${quale(out)} è troppo grande per leggerla tutta` : 'la pagina supera i 5 MB';
  if (out.seguitoInArrivo) {
    return `[Della pagina Filo ha per ora solo la prima parte, perché ${perche}. Il seguito lo sta prendendo da ${COPIA}, e arriva `
      + 'dopo l\'ultimo pezzo di questa parte: se il dato non è qui sopra, continua a leggere.]';
  }
  const fine = Number(out.totale) || 0;
  const dove = oltre ? `finisce al carattere ${fine} e oltre non c'è altro da leggere, ma la pagina continua`
    : vuota ? 'non contiene testo, ma la pagina continua'
      : (out.troncata ? `finisce al carattere ${fine}` : 'finisce qui sopra');
  const provato = MANCATO[out.seguitoMancato]
    ? `Filo ha provato a prendere il resto da una copia scaricata a parte, ma ${MANCATO[out.seguitoMancato]}. ` : '';
  return `[Della pagina${indirizzo ? ` "${indirizzo}"` : ''} Filo ha solo la prima parte, perché ${perche}: la parte letta ${dove}. ${provato}`
    + `Se il dato non c'è${out.troncata && !oltre ? ' nemmeno nei pezzi che seguono' : ''}, ${SE_MANCA}]`;
}

// #1307.5 — il seguito di una lettura fermata a metà viene da una copia scaricata: il modello sa da che punto. `dove`:
// `poi` in un pezzo che finisce prima, `qui` dove la copia comincia (o continua), `oltre` finita anche lei.
function avvisoSeguito(out, { indirizzo = '', dove }) {
  const da = Number(out.seguitoDa) || 0;
  const letta = da > 0 ? `solo fino al carattere ${da}` : 'senza trovarci testo';
  const ancora = out.scaricataInParte ? ' Anche la copia è troppo lunga, oltre i 5 MB: la pagina continua oltre la parte letta.' : '';
  if (dove === 'poi') return `[Filo ha letto ${quale(out)} ${letta}, perché è troppo grande: da lì in poi il testo viene da ${COPIA}.]`;
  if (dove === 'oltre') {
    return `[Il testo della pagina "${indirizzo}", compreso il seguito preso da ${COPIA}, finisce al carattere ${Number(out.totale) || 0}: `
      + `non c'è altro da leggere.${ancora} Se il dato non c'è, ${SE_MANCA}]`;
  }
  return `[Da qui il testo viene da ${COPIA}: Filo ha letto ${quale(out)} ${letta}, perché è troppo grande. Se usi un dato preso `
    + `da qui, di' all'utente che viene dalla copia.${out.troncata ? '' : `${ancora} Se il dato non c'è, ${SE_MANCA}`}]`;
}

// La copia scaricata al posto della scheda aperta (#1307.6) lo dice sempre, qualunque sia il motivo, e una scheda letta
// solo in parte resta detta: se no il modello risponde sulla pagina di chi non ha fatto l'accesso come se fosse la sua.
function avvisoCopiaScaricata(out) {
  const copia = `[Il testo qui sopra non viene dalla scheda aperta dell'utente: ${out.fonte === 'resa' ? 'viene da una copia aperta a parte' : 'è stato scaricato a parte'}, `
    + 'forse senza il suo accesso, e può non essere quello che vede l\'utente, per esempio una pagina di accesso al posto dei suoi dati.';
  // La prima parte vuota della scheda la dice l'avviso di sempre (#1702.1), che chiude già con cosa fare se il dato manca.
  if (out.schedaInParte && !out.schedaNonRisponde) return `${avvisoLettaInParte({ lettaInParte: true }, { vuota: true })}\n${copia}]`;
  const scheda = out.schedaNonRisponde
    ? '[La scheda aperta su questa pagina non ha risposto in tempo (forse è troppo grande, o è ancora occupata).]\n' : '';
  return `${scheda}${copia} Se il dato non c'è, ${SE_MANCA}]`;
}

module.exports = { consiglioPaginaNonLetta, avvisoLettaInParte, avvisoSeguito, avvisoCopiaScaricata };
