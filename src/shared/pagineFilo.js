// Le pagine di Filo per host, col nome che l'utente conosce e il suo articolo: «dalla home», «zoom della home» (#867.3),
// la pagina da cui è partita una segnalazione (#3071). Un indirizzo filo:// non arriva mai in una frase.

(function (global) {
  'use strict';

  const NOMI = {
    newtab: 'la home', dashboard: 'la home', preferences: 'le Preferenze', options: 'la pagina Modelli', altro: 'la pagina Altro',
    security: 'la pagina Sicurezza', credits: 'la pagina Uso di Filo', history: 'la Cronologia', downloads: 'i Download',
    editor: 'l\'Editor', decks: 'il Deck builder', board: 'le tue segnalazioni', foto: 'la pagina delle foto', pdf: 'il lettore PDF', foglio: 'il foglio di calcolo', documento: 'la pagina dei documenti',
    audio: 'il lettore audio',
    manage: 'la Gestione', novita: 'le Novità', home: 'gli Aperti per dopo', archive: 'il Quaderno delle memorie',
    quaderno: 'il Quaderno delle memorie', spellcheck: 'il Correttore', transparency: 'la pagina Trasparenza',
    password: 'la pagina Password', redteam: 'la pagina Red Team', riquadri: 'i Riquadri', menu: 'il Menu', error: 'la pagina d\'errore',
    ricorrenti: 'la pagina Ricorrenti', registra: 'la Registrazione', chatpura: 'la Chat pura', scacchissimi: 'Scacchissimi', tastiera: 'la Tastiera su schermo',
    contenuto: 'la pagina degli archivi',
  };
  // Solo le chiavi proprie: un sito di rete interna di nome «constructor» non è una pagina di Filo.
  const nome = (host) => (Object.prototype.hasOwnProperty.call(NOMI, host) ? NOMI[host] : '');

  const ARTICOLI = [['l\'', 'll\''], ['lo ', 'llo '], ['la ', 'lla '], ['le ', 'lle '], ['gli ', 'gli '], ['il ', 'l '], ['i ', 'i ']];
  // «da»/«di» + «la home» → «dalla home»/«della home».
  function articolata(prep, n) {
    const a = ARTICOLI.find(([art]) => n.startsWith(art));
    return a ? `${prep.charAt(0)}${prep === 'di' ? 'e' : 'a'}${a[1]}${n.slice(a[0].length)}` : `${prep} ${n}`;
  }

  global.SN_PAGINE_FILO = { nome, articolata };
})(typeof globalThis !== 'undefined' ? globalThis : self);
