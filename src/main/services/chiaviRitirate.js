// Le chiavi di storage di funzioni tolte: il motore dei crediti (#3239) e il registro «Cosa poteva fare Filo» (#4501).
// Le toglie dal disco handlers/segnalazioniRisolte.js, e un backup di prima non le rimette (exportData.js).
// `avvisoCreditiRimedi` non è qui apposta: dice com'erano i modelli e le funzioni prima dei rimedi dell'avviso, e
// serve a poterli rimettere (#3239.1). Buttata, non si recupera.

module.exports = Object.freeze(['credits', 'walletConsumo', 'avvisoCreditiStato', 'walletIngresso',
  'walletUsageQueue', 'walletUsageLog', 'walletOwnerAvvisiDetti', 'walletOwnerAllarmiDetti', 'filo_compiti']);
