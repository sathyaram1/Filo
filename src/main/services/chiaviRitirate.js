// Le chiavi di storage del motore dei crediti tolto con #3239. Le toglie dal disco handlers/segnalazioniRisolte.js,
// e l'importazione di un backup di prima non le rimette (exportData.js).
// `avvisoCreditiRimedi` non è qui apposta: dice com'erano i modelli e le funzioni prima dei rimedi dell'avviso, e
// serve a poterli rimettere (#3239.1). Buttata, non si recupera.

module.exports = Object.freeze(['credits', 'walletConsumo', 'avvisoCreditiStato', 'walletIngresso',
  'walletUsageQueue', 'walletUsageLog', 'walletOwnerAvvisiDetti', 'walletOwnerAllarmiDetti']);
