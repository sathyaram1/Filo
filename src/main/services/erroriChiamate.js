// Gli errori delle callable dell'owner (segno, domande, crediti, compiti) detti all'owner in una frase. Non chiama
// il server. Un errore d'accesso (rinnovo della sessione) ha la sua frase prima dello stato HTTP (#1352): prove in
// tests/unit/erroriChiamate.test.mjs.
'use strict';

const { fraseAccesso } = require('../auth/guastiAccesso');

// Su frase o stato sbagliati la spiegazione è del server.
const ERRORI_SEGNO = {
  PERMISSION_DENIED: 'Il server dice che questo account non può toccare il segno: serve quello del proprietario.',
  NOT_FOUND: 'Il server non trova questo feedback o il suo mittente.',
  UNAUTHENTICATED: 'Sessione scaduta: rifai l\'accesso.',
};
function erroreSegno(e) {
  const accesso = fraseAccesso(e);
  if (accesso) return accesso;
  const code = String(e?.code || '').toUpperCase();
  const detail = String(e?.detail || '').trim();
  if (code === 'INVALID_ARGUMENT' || code === 'FAILED_PRECONDITION') return detail || 'Il server ha rifiutato la richiesta.';
  if (ERRORI_SEGNO[code]) return detail ? `${ERRORI_SEGNO[code]} (${detail})` : ERRORI_SEGNO[code];
  if (e?.httpStatus) return `Il server ha risposto con un errore ${e.httpStatus}${detail ? `: ${detail}` : ''}.`;
  // `fetch` fallisce con un TypeError quando il server non si raggiunge; il resto ha già la sua frase.
  if (e?.name === 'TypeError') return 'Il server non risponde: controlla la connessione e riprova.';
  return e?.message || 'Non riuscito.';
}

// Prima del deploy la callable non esiste (404 senza codice del protocollo): lo si dice, non «riprova». Un 404 col
// codice è una domanda che non c'è, e la frase è del server.
function erroreDomande(e, nonAncora) {
  const accesso = fraseAccesso(e);
  if (accesso) return accesso;
  const code = String(e?.code || '').toUpperCase();
  const detail = String(e?.detail || '').trim();
  if (e?.httpStatus === 404 && !code) return 'Le domande non sono ancora pubblicate sul server: arrivano col prossimo aggiornamento del server.';
  if (nonAncora && e?.reason === 'operazione_sconosciuta') return nonAncora;
  if (code === 'PERMISSION_DENIED') return 'Il server dice che questo account non può vedere le domande: serve quello del proprietario.';
  if (code === 'UNAUTHENTICATED') return 'Sessione scaduta: rifai l\'accesso.';
  if (detail) return detail;
  if (e?.httpStatus) return `Il server ha risposto con un errore ${e.httpStatus}.`;
  if (e?.name === 'TypeError') return 'Il server non risponde: controlla la connessione e riprova.';
  return e?.message || 'Non riuscito.';
}

// Su un numero fuori misura la spiegazione è del server.
function erroreCrediti(e) {
  const accesso = fraseAccesso(e);
  if (accesso) return accesso;
  const code = String(e?.code || '').toUpperCase();
  const detail = String(e?.detail || '').trim();
  if (e?.httpStatus === 404 && !code) return 'I crediti delle routine non sono ancora pubblicati sul server.';
  if (code === 'PERMISSION_DENIED') return 'Il server dice che questo account non può toccare i crediti: serve quello del proprietario.';
  if (code === 'UNAUTHENTICATED') return 'Sessione scaduta: rifai l\'accesso.';
  if (detail) return detail;
  if (e?.httpStatus) return `Il server ha risposto con un errore ${e.httpStatus}.`;
  if (e?.name === 'TypeError') return 'Il server non risponde: controlla la connessione e riprova.';
  return e?.message || 'Non riuscito.';
}

// Prima del deploy la callable non esiste (404 senza codice), e un server più vecchio dell'app non conosce l'op
// (`op_sconosciuta`): lo si dice, con `nonAncora` per le op nuove.
function erroreCompiti(e, nonAncora) {
  const accesso = fraseAccesso(e);
  if (accesso) return accesso;
  const code = String(e?.code || '').toUpperCase();
  const detail = String(e?.detail || '').trim();
  if (e?.httpStatus === 404 && !code) return 'I compiti non sono ancora pubblicati sul server: arrivano col prossimo aggiornamento del server.';
  if (nonAncora && e?.reason === 'op_sconosciuta') return nonAncora;
  if (code === 'PERMISSION_DENIED') return 'Il server dice che questo account non può vedere i compiti: serve quello del proprietario.';
  if (code === 'UNAUTHENTICATED') return 'Sessione scaduta: rifai l\'accesso.';
  if (detail) return detail;
  if (e?.httpStatus) return `Il server ha risposto con un errore ${e.httpStatus}.`;
  if (e?.name === 'TypeError') return 'Il server non risponde: controlla la connessione e riprova.';
  return e?.message || 'Non riuscito.';
}

// Le callable riservate all'owner (#1926). Un'op sconosciuta un server vecchio la dice in tre modi: col motivo, con la
// frase, o (ownerManutentore) con l'elenco delle op che conosce, «op: a, b, c».
// `nonRiuscito` prende il posto della spiegazione del server, dove può essere il testo di un guasto (#3431).
function erroreOwner(e, { cosa = 'questa', nonAncora = '', nonRiuscito = '' } = {}) {
  const accesso = fraseAccesso(e);
  if (accesso) return accesso;
  const code = String(e?.code || '').toUpperCase();
  const detail = String(e?.detail || '').trim();
  if (e?.httpStatus === 404 && !code) return `Il server non offre ancora questa funzione (${cosa}): arriva col prossimo aggiornamento del server.`;
  if (nonAncora && (/sconosciut/i.test(String(e?.reason || '')) || /operazione sconosciuta|unknown op/i.test(detail)
    || (e?.reason === 'malformed' && /^op: /.test(detail)))) return nonAncora;
  if (code === 'PERMISSION_DENIED') return 'Il server dice che questo account non può farlo: serve quello del proprietario.';
  if (code === 'UNAUTHENTICATED') return 'Sessione scaduta: rifai l\'accesso.';
  if (nonRiuscito && (detail || e?.httpStatus)) return nonRiuscito;
  if (detail) return detail;
  if (e?.httpStatus) return `Il server ha risposto con un errore ${e.httpStatus}.`;
  if (e?.name === 'TypeError') return 'Il server non risponde: controlla la connessione e riprova.';
  return e?.message || 'Non riuscito.';
}

module.exports = { erroreSegno, erroreDomande, erroreCrediti, erroreCompiti, erroreOwner, fraseAccesso };
