// I nomi dei permessi di un sito e la riga «Microfono: consentito», uguali nel tasto destro della scheda, nella pagina
// Sicurezza e in chat (#2092.1): logica pura, l'unico posto dove si scrivono. Regole: tests/unit/nomiPermessi.test.mjs.

(function (global) {
  'use strict';

  // Le parti come le scrive src/main/services/permessiPagine.js: icona del segno sulla linguetta, nome, genere e numero
  // per accordare «consentito» e «negato». Il nome di `scaricamenti` è la domanda della striscia («più file senza un tuo clic»).
  const PARTI = Object.freeze({
    schermo: { icona: 'windowFrame', nome: 'Schermo', g: 'ms' },
    video: { icona: 'camera', nome: 'Fotocamera', g: 'fs' },
    audio: { icona: 'mic', nome: 'Microfono', g: 'ms' },
    posizione: { icona: 'location', nome: 'Posizione', g: 'fs' },
    notifiche: { icona: 'bell', nome: 'Notifiche', g: 'fp' },
    appunti: { icona: 'clipboard', nome: 'Appunti', g: 'mp' },
    schermi: { icona: 'windowFrame', nome: 'Schermi', g: 'mp' },
    presenza: { icona: 'user', nome: 'Presenza al computer', g: 'fs' },
    strumenti: { icona: 'readAloud', nome: 'Strumenti musicali', g: 'mp' },
    rete: { icona: 'wifi', nome: 'Rete locale', g: 'fs' },
    file: { icona: 'pencil', nome: 'Modifica dei file', g: 'fs' },
    scaricamenti: { icona: 'download', nome: 'Più file senza un tuo clic', g: 'mp' },
    app: { icona: 'openTab', nome: 'Apertura di app', g: 'fs' },
  });
  const FINE = { ms: 'o', fs: 'a', mp: 'i', fp: 'e' };

  // Le scelte che valgono per un oggetto solo: `file:<percorso codificato>` (#1069.2) e `app:<id>` (#482.1). Le scrive e
  // le rilegge solo questo modulo, per i permessi delle pagine e per i nomi: tests/unit/nomiPermessi.test.mjs.
  const COMPOSTA = /^(file|app):(.+)$/;
  const parteFile = (percorso) => `file:${encodeURIComponent(String(percorso))}`;
  const parteApp = (id) => `app:${id}`;
  function base(parte) {
    const m = COMPOSTA.exec(String(parte || ''));
    return m ? m[1] : parte;
  }
  // Il percorso intero di una parte `file:`; '' per le altre.
  function percorso(parte) {
    const m = COMPOSTA.exec(String(parte || ''));
    if (!m || m[1] !== 'file') return '';
    try { return decodeURIComponent(m[2]); } catch (_) { return ''; }
  }
  // Il percorso intero della cartella o del file, o il nome dell'app; '' per una parte semplice.
  function dettaglio(parte) {
    const m = COMPOSTA.exec(String(parte || ''));
    if (!m) return '';
    if (m[1] === 'app') {
      const A = global.SN_APP_ESTERNE || (typeof require === 'function' ? require('./appEsterne.js') : null);
      return (A && A.nome(m[2])) || m[2];
    }
    return percorso(parte) || m[2];
  }

  // Il nome, o null per una parte che Filo non conosce.
  function nome(parte) {
    const b = base(parte);
    const p = PARTI[b];
    if (!p) return null;
    const d = dettaglio(parte);
    if (!d) return p.nome;
    if (b === 'app') return `Apertura di ${d}`;
    const ultimo = d.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
    return `Modifica di ${ultimo || d}`;
  }

  // «consentito», «negate»…; una parte sconosciuta si dice al maschile singolare.
  function esito(parte, si) {
    const p = PARTI[base(parte)];
    return (si ? 'consentit' : 'negat') + FINE[(p && p.g) || 'ms'];
  }

  // «Microfono: consentito»; una parte sconosciuta col suo codice, così una scelta ricordata non sparisce dall'elenco.
  function etichetta(scelta) {
    const parte = scelta && scelta.parte;
    return `${nome(parte) || String(parte || '')}: ${esito(parte, !!(scelta && scelta.si === true))}`;
  }

  // A cosa serve il permesso: la riga del tasto destro sulla domanda (#586.1).
  const SERVE = Object.freeze({
    schermo: 'Il sito vede quello che scegli di mostrare, di solito per presentare in una chiamata.',
    video: 'La fotocamera serve per videochiamate, foto e documenti da inquadrare.',
    audio: 'Il microfono serve per chiamate, messaggi vocali e dettatura.',
    posizione: 'La posizione serve per mappe, consegne e quello che c\'è vicino a te.',
    notifiche: 'Con le notifiche il sito ti avvisa anche quando la sua scheda non è davanti.',
    appunti: 'Il sito legge quello che hai copiato, per incollarlo da sé.',
    schermi: 'Il sito sa quanti schermi hai, per aprire finestre su ognuno (presentazioni).',
    presenza: 'Il sito sa quando usi il computer, per esempio per segnarti assente in una chat.',
    strumenti: 'Il sito comanda tastiere e strumenti musicali collegati, per suonare o registrare.',
    rete: 'Il sito parla con stampanti, telecamere e altri apparecchi della tua rete di casa.',
    file: 'Il sito potrà creare, cambiare e cancellare file qui dentro, senza chiedere ogni volta.',
    scaricamenti: 'Il sito scarica più file uno dopo l\'altro senza aspettare un tuo clic.',
    app: 'Il collegamento apre un programma fuori da Filo, per esempio per entrare in una riunione.',
  });
  // `file`: con `cartella` falso la domanda nomina un file solo.
  function aCosaServe(parte, { cartella = true } = {}) {
    const b = base(parte);
    if (b === 'app' && dettaglio(parte)) return `Il collegamento apre ${dettaglio(parte)}, un programma fuori da Filo.`;
    if (b === 'file' && !cartella) return 'Il sito potrà cambiare questo file senza chiedere ogni volta.';
    return SERVE[b] || '';
  }

  const api = Object.freeze({ PARTI, nome, esito, etichetta, base, dettaglio, percorso, parteFile, parteApp, aCosaServe });
  global.SN_NOMI_PERMESSI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
