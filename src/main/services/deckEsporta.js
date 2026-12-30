// L'esportazione di un mazzo (#977): la lista nel formato che i siti accettano, e il file nei Download. Una strada sola
// per la chat (chatDeiMazziAzioni.js), il menu del mazzo e il tasto destro nella libreria (DECKS_EXPORT).
'use strict';

const fs = require('fs');
const path = require('path');

const g = () => globalThis;

/** La lista di un mazzo com'è adesso, e quello che il riquadro del file ne dice. */
async function fotografa(deck) {
  const known = await g().SN_SCRYFALL.cards(deck.carte.map((c) => c.scryfall_id)).catch(() => ({}));
  const nome = (id) => (known[id] && known[id].name) || '';
  const commander = (deck.commanderMeta && deck.commanderMeta.name) || '';
  const entries = deck.carte.map((c) => ({ name: nome(c.scryfall_id) || c.scryfall_id, qty: c.qty }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    deckId: deck.id, mazzo: deck.nome, commander,
    testo: g().SN_DECK_IMPORT_EXPORT.formatDecklist({ commanderName: commander, entries }),
    carte: g().SN_DECKS.totale(deck),
    // Senza il nome la riga porta un codice che nessun sito riconosce: chi esporta lo deve sapere.
    senzaNome: deck.carte.filter((c) => !nome(c.scryfall_id)).length,
    firma: g().SN_DECK_MODIFICHE.firma(deck),
  };
}

/** Cosa manca alla lista perché un sito o un tavolo la prendano com'è: si esporta lo stesso, ma lo si dice. */
function avvisi(foto) {
  return [
    foto.carte !== 100 ? `La lista ha ${foto.carte} carte, commander incluso: un mazzo Commander ne ha 100.` : '',
    foto.commander ? '' : 'Nella lista non c\'è il commander, perché il mazzo non ne ha uno.',
    foto.senzaNome ? `${foto.senzaNome === 1 ? 'Una carta è scritta' : `${foto.senzaNome} carte sono scritte`} col codice: Scryfall, l'archivio delle carte, non mi ha dato il nome. Esporta di nuovo tra poco.` : '',
  ].filter(Boolean);
}

/** Il file di testo nei Download, mai sopra a uno che c'è già. Torna il riquadro che la risposta mostra. */
async function salva(foto, win = null) {
  const D = require('./downloads');
  const pulito = g().SN_NOMI_FILE.pulisci(foto.mazzo, { ext: '.txt' }) || 'Mazzo.txt';
  const dest = D.uniquePath(D.downloadsDir(), pulito);
  const voce = D.beginManual({ url: '', filename: path.basename(dest), scope: D.scopeOfWindow(win) });
  try {
    await fs.promises.writeFile(dest, foto.testo, { encoding: 'utf8', flag: 'wx' });
    await voce.done(dest);
  } catch (e) {
    voce.cancel();
    throw e;
  }
  const { deckId, commander, testo, carte, firma } = foto;
  return { id: voce.id, nome: path.basename(dest), deckId, testo, carte, firma, ...(commander ? { commander } : {}) };
}

/** Perché il file non è stato scritto, detto a chi l'ha chiesto. */
function perche(e) {
  if (e && (e.code === 'ENOSPC' || e.code === 'EDQUOT')) return 'sul disco non c\'è spazio. Libera un po\' di spazio e riprova.';
  if (e && (e.code === 'EACCES' || e.code === 'EPERM' || e.code === 'EROFS')) return 'non ho il permesso di scrivere nella cartella dei download.';
  return 'la cartella dei download non risponde. Riprova.';
}

module.exports = { fotografa, avvisi, salva, perche };
