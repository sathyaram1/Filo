// Nome, disegno, indirizzo e gruppo delle app e delle voci del computer che stanno sia nella home sia nella barra laterale
// (#4318): li leggono carteHome.js, sistema.js e disposizioneIcone.js, così la stessa app non ha due nomi o due icone.

(function (global) {
  'use strict';

  const app = (titolo, icona, url = '') => Object.freeze({ titolo, icona, gruppo: 'app', ...(url ? { url } : {}) });
  const computer = (titolo, icona) => Object.freeze({ titolo, icona, gruppo: 'computer' });

  global.SN_APP_DI_FILO = Object.freeze({
    editor: app('Editor', 'editor', 'filo://editor/editor.html'),
    mazzi: app('Mazzi', 'decks', 'filo://decks/decks.html'),
    chatPura: app('Chat pura', 'models', 'filo://chatpura/chatpura.html'),
    scacchissimi: app('Scacchissimi', 'scacchissimi', 'filo://scacchissimi/scacchissimi.html'),
    perDopo: app('Aperti per dopo', 'apertiPerDopo', 'filo://home/home.html'),
    scaricamenti: app('Download', 'download', 'filo://downloads/downloads.html'),
    memorie: app('Memorie', 'memory', 'filo://quaderno/quaderno.html'),
    bacheca: app('Bacheca', 'checklist', 'filo://board/board.html'),
    // La Bacheca in pausa (#1592): le sole segnalazioni dell'utente.
    segnalazioni: app('Segnalazioni', 'feedback', 'filo://board/board.html#segnalazioni'),
    ricorrenti: app('Ricorrenti', 'repeat', 'filo://ricorrenti/ricorrenti.html'),
    // Senza indirizzo: vive nella home, nella colonna o a tutta scheda (#4486).
    file: app('File', 'folder'),
    profilo: app('Profilo', 'user'),
    impostazioni: computer('Impostazioni', 'options'),
    ora: computer('Ora', 'orologio'),
    rete: computer('Wi-Fi', 'wifi'),
    bluetooth: computer('Bluetooth', 'bluetooth'),
    volume: computer('Volume', 'volume'),
    batteria: computer('Batteria', 'battery'),
  });
  // I titoli dei due gruppi nell'elenco di tutte le voci, nella home e nella barra.
  global.SN_GRUPPI_DI_FILO = Object.freeze({ app: 'App', computer: 'Il computer' });
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_APP_DI_FILO;
})(typeof globalThis !== 'undefined' ? globalThis : self);
