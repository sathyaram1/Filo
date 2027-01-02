// Le azioni di Filo per tipo, lette da sé dai moduli di services/azioni/: un'azione nuova tocca solo il suo modulo (#3041).
// Ogni modulo esporta tipo -> esecuzione, più `primaDellUscita` e `prepara` (tipo -> preparazione) se gli servono.
// Regole: tests/unit/tabellaAzioni.test.mjs.

const fs = require('node:fs');
const path = require('node:path');

// `primaDellUscita` gira prima della porta delle uscite: scrive ciò che la porta giudica (l'indirizzo vero).
// `prepara` gira dopo la porta e prima del gate dei livelli: ciò che il popup mostra e il livello misura.
// `sePaga` gira quando è il guardiano a dire che l'azione paga, prima di chiederlo all'utente.
const FASI = Object.freeze(['primaDellUscita', 'prepara', 'sePaga']);

function carica(cartella = path.join(__dirname, 'azioni')) {
  const esegui = Object.create(null);
  const fasi = Object.fromEntries(FASI.map((f) => [f, Object.create(null)]));
  // In ordine di nome, così l'avvio non dipende da come il disco elenca i file.
  const moduli = fs.readdirSync(cartella).filter((f) => f.endsWith('.js')).sort();
  for (const nome of moduli) {
    const modulo = require(path.join(cartella, nome));
    for (const [tipo, fn] of Object.entries(modulo)) {
      if (FASI.includes(tipo)) continue;
      if (typeof fn !== 'function') throw new Error(`[azioni] ${nome}: ${tipo} non è una funzione`);
      // Due moduli con lo stesso tipo: senza questo fermo vincerebbe in silenzio l'ultimo letto.
      if (esegui[tipo]) throw new Error(`[azioni] ${tipo} è in due moduli (l'ultimo è ${nome})`);
      esegui[tipo] = fn;
    }
    for (const fase of FASI) {
      for (const [tipo, fn] of Object.entries(modulo[fase] || {})) {
        if (typeof fn !== 'function') throw new Error(`[azioni] ${nome}: ${fase}.${tipo} non è una funzione`);
        if (fasi[fase][tipo]) throw new Error(`[azioni] ${fase}.${tipo} è in due moduli (l'ultimo è ${nome})`);
        fasi[fase][tipo] = fn;
      }
    }
  }
  // Una preparazione senza esecuzione è un nome scritto male: non girerebbe mai per l'azione che voleva.
  for (const fase of FASI) {
    for (const tipo of Object.keys(fasi[fase])) {
      if (!esegui[tipo]) throw new Error(`[azioni] ${fase}.${tipo} non ha un'esecuzione`);
    }
  }
  return Object.freeze({ esegui: Object.freeze(esegui), ...Object.fromEntries(FASI.map((f) => [f, Object.freeze(fasi[f])])) });
}

// L'esito con cui eseguiAzioneFilo si ferma, o null se l'azione prosegue.
async function prepara(tabella, fase, type, action, opzioni) {
  if (!FASI.includes(fase)) throw new Error(`[azioni] fase sconosciuta: ${fase}`);
  const fn = Object.hasOwn(tabella[fase], type) ? tabella[fase][type] : null;
  if (!fn) return null;
  return (await fn(action, opzioni)) || null;
}

module.exports = { carica, prepara, FASI };
