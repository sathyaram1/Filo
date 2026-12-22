// Le chiavi di storage del motore dei crediti tolto con #3239. Le toglie dal disco handlers/segnalazioniRisolte.js,
// e l'importazione di un backup di prima non le rimette (exportData.js).

module.exports = Object.freeze(['credits', 'walletConsumo', 'avvisoCreditiStato', 'avvisoCreditiRimedi', 'walletIngresso',
  'walletUsageQueue', 'walletUsageLog', 'walletOwnerAvvisiDetti', 'walletOwnerAllarmiDetti']);
