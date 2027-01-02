/* Copia di src/shared/icons.js, scritta da scripts/build-approvazioni.mjs: si cambia la sorgente, non questa. */
// Libreria di icone SVG (guida: src/styles/ICONS.md): viewBox 24×24, disegno entro ~20×20,
// tratto 1.75 round, outline puro su `currentColor`. Ritorna una stringa <svg> che i
// consumer iniettano via innerHTML: non contiene input utente, quindi è sicuro.

(function (global) {
  'use strict';

  // `ic`, la chiave dell'icona, è tutto quello che il motore del movimento (iconeMoto.js) legge dal disegno.
  function wrap(inner, opts = {}) {
    const size = opts.size || 20;
    return (
      `<svg viewBox="0 0 24 24" width="${size}" height="${size}" ${opts.ic ? `data-ic="${opts.ic}" ` : ''}` +
      `fill="none" stroke="currentColor" stroke-width="1.75" ` +
      `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
      `${inner}` +
      `</svg>`
    );
  }

  // Logo Filo: una «f» corsiva a tratto unico, pensata per evocare un filo che si annoda.
  const filoLogo =
    `<path d="M14.6 5.4c-1.2-1-3-.6-3.6 1.3L7.4 18c-.5 1.7-1.9 2.2-2.9 1.4"/>` +
    `<path d="M6.2 11.6h7.3"/>`;

  // Zoom: espandi a tutto schermo.
  const zoom =
    `<path d="M9 4H4v5"/>` +
    `<path d="M4 4l5 5"/>` +
    `<path d="M15 4h5v5"/>` +
    `<path d="M20 4l-5 5"/>` +
    `<path d="M9 20H4v-5"/>` +
    `<path d="M4 20l5-5"/>` +
    `<path d="M15 20h5v-5"/>` +
    `<path d="M20 20l-5-5"/>`;

  // Shrink: esci da schermo intero.
  const shrink =
    `<path d="M4 9h5V4"/>` +
    `<path d="M9 9l-5-5"/>` +
    `<path d="M20 9h-5V4"/>` +
    `<path d="M15 9l5-5"/>` +
    `<path d="M4 15h5v5"/>` +
    `<path d="M9 15l-5 5"/>` +
    `<path d="M20 15h-5v5"/>` +
    `<path d="M15 15l5 5"/>`;

  // Screenshot: mirino a quattro angoli con cerchio centrale.
  const screenshot =
    `<circle cx="12" cy="12" r="3.2"/>` +
    `<path d="M4 8V6a2 2 0 0 1 2-2h2"/>` +
    `<path d="M16 4h2a2 2 0 0 1 2 2v2"/>` +
    `<path d="M20 16v2a2 2 0 0 1-2 2h-2"/>` +
    `<path d="M8 20H6a2 2 0 0 1-2-2v-2"/>`;

  // Registra schermo: lo schermo col punto della registrazione al centro.
  const record =
    `<rect x="3" y="4.5" width="18" height="12.5" rx="2"/>` +
    `<circle cx="12" cy="10.75" r="2.6"/>` +
    `<path d="M12 17v3"/>` +
    `<path d="M8.5 20h7"/>`;

  // Screenshot parziale: lo stesso mirino con un rettangolo tratteggiato (selezione).
  const screenshotCrop =
    `<path d="M4 8V6a2 2 0 0 1 2-2h2"/>` +
    `<path d="M16 4h2a2 2 0 0 1 2 2v2"/>` +
    `<path d="M20 16v2a2 2 0 0 1-2 2h-2"/>` +
    `<path d="M8 20H6a2 2 0 0 1-2-2v-2"/>` +
    `<rect x="8" y="9" width="8" height="6" rx="0.5" stroke-dasharray="1.4 1.4"/>`;

  // Trascrivi: tre barre del suono che diventano tre righe di testo (#3131).
  const transcribe =
    `<path d="M4 9.5v5"/>` +
    `<path d="M7.5 6v12"/>` +
    `<path d="M11 9v6"/>` +
    `<path d="M15 8h5.5"/>` +
    `<path d="M15 12h5.5"/>` +
    `<path d="M15 16h3.5"/>`;

  // Immagine: cornice, sole in alto a sinistra e due montagne in un unico polyline da bordo
  // a bordo (niente segmenti scollegati).
  const image =
    `<rect x="3.5" y="5" width="17" height="14" rx="2"/>` +
    `<circle cx="7" cy="9" r="1.3"/>` +
    `<path d="M3.5 17L8 12.5L11 15.5L15 10L20.5 17"/>`;

  // --- Salva per dopo (bookmark)
  const saveForLater =
    `<path d="M7 4h10a1 1 0 0 1 1 1v15.2l-6-3.8-6 3.8V5a1 1 0 0 1 1-1z"/>`;
  // Aperti per dopo: il segnalibro già dentro un libro aperto. Uguale a «Salva per dopo» non si distinguerebbe (#4318).
  const apertiPerDopo =
    `<path d="M12 6.5C10 5 7 4.5 3 4.5v14c4 0 7 .5 9 2 2-1.500 5-2 9-2v-14c-4 0-7 .5-9 2z"/>` +
    `<path d="M15.500 5v7l2-1.500 2 1.500V4.600"/>`;
  // Nuova scheda: una scheda col più, perché il «+» da solo apre l'elenco delle voci.
  const nuovaScheda =
    `<path d="M2.5 19.500h19"/>` +
    `<path d="M5 19.500V7a2.500 2.500 0 0 1 2.500-2.500h9A2.500 2.500 0 0 1 19 7v12.500"/>` +
    `<path d="M12 8.500v7"/><path d="M8.500 12h7"/>`;
  const orologio =
    `<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.2 2"/>`;

  // --- Download: freccia verso il basso che entra in un vassoio.
  const download =
    `<path d="M12 3v11"/>` +
    `<path d="M8 10.5l4 4 4-4"/>` +
    `<path d="M4 19h16"/>`;

  // --- Condividi (aeroplanino di carta)
  const share =
    `<path d="M21 3L3 11l7 2.5L13 21l8-18z"/>` +
    `<path d="M10 13.5L21 3"/>`;

  // Traduzione: «文» in alto a sinistra e «A» in basso a destra, entrambi come path.
  // Niente freccia: la sola disposizione comunica la trasformazione.
  const translate =
    `<path d="M6 2.5l-1.5 1.7"/>` +
    `<path d="M1 6h9"/>` +
    `<path d="M5 7C4 8.7 2.7 10.3 1 11.5"/>` +
    `<path d="M5 7L10 11.5"/>` +
    `<path d="M13 21.5l4.5-9.5 4.5 9.5"/>` +
    `<path d="M14.7 18h5.6"/>`;

  // Variante «mostra originale»: A in alto a sinistra, 文 in basso a destra.
  const showOriginal =
    `<path d="M1.5 12l4.5-9.5 4.5 9.5"/>` +
    `<path d="M3.2 8.5h5.6"/>` +
    `<path d="M18 12.5l-1.5 1.7"/>` +
    `<path d="M13 16h9"/>` +
    `<path d="M17 17C16 18.7 14.7 20.3 13 21.5"/>` +
    `<path d="M17 17L22 21.5"/>`;

  // --- Navigazione: indietro, avanti, ricarica, chiudi
  const back =
    `<path d="M19 12H5"/>` +
    `<path d="M11 6l-6 6 6 6"/>`;

  const forward =
    `<path d="M5 12h14"/>` +
    `<path d="M13 6l6 6-6 6"/>`;

  const reload =
    `<path d="M20 8.5A8 8 0 1 0 20 15.5"/>` +
    `<path d="M20 4v5h-5"/>`;

  const close =
    `<path d="M6 6l12 12"/>` +
    `<path d="M18 6L6 18"/>`;

  // Opzioni: ingranaggio a 6 denti, raggi 9 (tip) e 6.5 (base), half-angle 12.5°/17.5°.
  const options =
    `<path d="M18.20 13.96L20.79 13.95L20.79 10.05L18.20 10.04` +
    `A6.5 6.5 0 0 0 16.79 7.61` +
    `L18.08 5.36L14.71 3.42L13.41 5.65` +
    `A6.5 6.5 0 0 0 10.59 5.65` +
    `L9.29 3.42L5.92 5.36L7.21 7.61` +
    `A6.5 6.5 0 0 0 5.80 10.04` +
    `L3.21 10.05L3.21 13.95L5.80 13.96` +
    `A6.5 6.5 0 0 0 7.21 16.39` +
    `L5.92 18.64L9.29 20.58L10.59 18.35` +
    `A6.5 6.5 0 0 0 13.41 18.35` +
    `L14.71 20.58L18.08 18.64L16.79 16.39` +
    `A6.5 6.5 0 0 0 18.20 13.96Z"/>` +
    `<circle cx="12" cy="12" r="2.5"/>`;

  // Contagocce: pompetta in alto a destra, ghiera, cannuccia fino alla punta in basso (#3131).
  const colorPicker =
    `<path d="M12 6l6 6"/>` +
    `<path d="M13.8 7.8l3-3a1.7 1.7 0 0 1 2.4 2.4l-3 3"/>` +
    `<path d="M14 8L6.2 15.8 5 19l3.2-1.2L16 10"/>`;

  // Lucchetto: voce «Sicurezza» del menu Impostazioni, e il pannello di destra bloccato aperto (#1433).
  const lock =
    `<rect x="5" y="11" width="14" height="9" rx="1.5"/>` +
    `<path d="M8 11V8a4 4 0 0 1 8 0v3"/>`;
  // Lucchetto aperto: il pannello di destra si apre sopra la pagina e si richiude da sé.
  const lockOpen =
    `<rect x="5" y="11" width="14" height="9" rx="1.5"/>` +
    `<path d="M8 11V8a4 4 0 0 1 7.6-1.7"/>`;

  // Trasparenza: libro APERTO — «sta scritto e lo puoi leggere».
  // Copia gemella in src/main/popup-menu.js (BrowserWindow a parte): cambiala insieme.
  const transparency =
    `<path d="M12 6.6C10.4 5.1 8.3 4.6 4 4.6v12.6c4.3 0 6.4.5 8 2 1.6-1.5 3.7-2 8-2V4.6c-4.3 0-6.4.5-8 2z"/>` +
    `<path d="M12 6.6v14.6"/>`;

  // Novità: un giornale piegato (un pacchetto col fiocco faceva pensare a un regalo, #4296). Copia gemella in
  // src/main/popup-menu.js.
  const novita =
    `<path d="M7 4.5h13.5V18a2 2 0 0 1-2 2H5"/>` +
    `<path d="M7 4.5V18a2 2 0 0 1-4 0V9h4"/>` +
    `<path d="M11 8.5h5.5"/><path d="M11 12h5.5"/><path d="M11 15.5h3"/>`;

  // Incognito: cappello in alto e occhiali staccati sotto. Menu Impostazioni e menu secondario.
  const incognito =
    `<path d="M3 10.5h18"/>` +
    `<path d="M6 10.5l1.4-4.3A2.2 2.2 0 0 1 9.5 4.7h5a2.2 2.2 0 0 1 2.1 1.5L18 10.5"/>` +
    `<circle cx="7.8" cy="17" r="2.6"/>` +
    `<circle cx="16.2" cy="17" r="2.6"/>` +
    `<path d="M10.4 16.6q1.6-1 3.2 0"/>`;

  // --- User: testa + spalle (avatar segnaposto per "Accedi"/account).
  const user =
    `<circle cx="12" cy="8" r="4"/>` +
    `<path d="M5 20a7 7 0 0 1 14 0"/>`;

  // --- Plus: croce simmetrica (usata per "nuova scheda" nella tab bar).
  const plus =
    `<path d="M12 5v14"/>` +
    `<path d="M5 12h14"/>`;

  // Aggiungi al dizionario: un libro chiuso col «+» sulla copertina, diverso dal «+» che apre le icone rare (#2782).
  const dizionario =
    `<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/>` +
    `<path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/>` +
    `<path d="M12 7v7"/>` +
    `<path d="M8.5 10.5h7"/>`;

  // --- Minimize: una sola linea orizzontale in basso (Windows-like).
  const minimize =
    `<path d="M5 18h14"/>`;

  // --- Maximize: quadrato vuoto (finestra non massimizzata).
  const maximize =
    `<rect x="5" y="5" width="14" height="14" rx="1"/>`;

  // --- Restore: due quadrati sovrapposti (toggle quando già massimizzata).
  const restore =
    `<rect x="5" y="8" width="11" height="11" rx="1"/>` +
    `<path d="M8 8V6a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-2"/>`;

  // --- Home: tetto + corpo casa (per il bottone "nuova scheda" in addr bar).
  const home =
    `<path d="M4 11l8-7 8 7"/>` +
    `<path d="M6 10v9a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-9"/>`;

  // --- App launcher: griglia 3x3 di puntini/quadratini (stile "tutte le app").
  const apps =
    `<rect x="4" y="4" width="4" height="4" rx="1"/>` +
    `<rect x="10" y="4" width="4" height="4" rx="1"/>` +
    `<rect x="16" y="4" width="4" height="4" rx="1"/>` +
    `<rect x="4" y="10" width="4" height="4" rx="1"/>` +
    `<rect x="10" y="10" width="4" height="4" rx="1"/>` +
    `<rect x="16" y="10" width="4" height="4" rx="1"/>` +
    `<rect x="4" y="16" width="4" height="4" rx="1"/>` +
    `<rect x="10" y="16" width="4" height="4" rx="1"/>` +
    `<rect x="16" y="16" width="4" height="4" rx="1"/>`;

  // --- Caret giù: piccola freccetta per i menu a tendina.
  const caretDown =
    `<path d="M6 9l6 6 6-6"/>`;

  // --- Tre punti: il menu di una riga (#2396), le stesse voci del suo tasto destro.
  const puntini =
    `<path stroke-width="3" d="M5.5 12h.01"/><path stroke-width="3" d="M12 12h.01"/><path stroke-width="3" d="M18.5 12h.01"/>`;

  // Modelli AI: tre nodi connessi (rete neurale), da distinguere a occhio dall'ingranaggio.
  const models =
    `<circle cx="12" cy="5" r="2"/>` +
    `<circle cx="5.5" cy="18" r="2"/>` +
    `<circle cx="18.5" cy="18" r="2"/>` +
    `<path d="M11 6.7L6.5 16.3"/>` +
    `<path d="M13 6.7L17.5 16.3"/>` +
    `<path d="M7.5 18L16.5 18"/>`;

  // QR code: i tre occhi agli angoli più qualche modulo, senza disegnarlo per intero.
  const qrCode =
    `<rect x="3.5" y="3.5" width="6" height="6" rx="1"/>` +
    `<rect x="5.75" y="5.75" width="1.5" height="1.5" fill="currentColor" stroke="none"/>` +
    `<rect x="14.5" y="3.5" width="6" height="6" rx="1"/>` +
    `<rect x="16.75" y="5.75" width="1.5" height="1.5" fill="currentColor" stroke="none"/>` +
    `<rect x="3.5" y="14.5" width="6" height="6" rx="1"/>` +
    `<rect x="5.75" y="16.75" width="1.5" height="1.5" fill="currentColor" stroke="none"/>` +
    `<path d="M14.5 14.5h2"/>` +
    `<path d="M20 14.5v2"/>` +
    `<path d="M14.5 20h2.5"/>` +
    `<path d="M20 19.5v.5"/>` +
    `<path d="M17.5 17h0.01"/>`;

  const openForLater = filoLogo;

  // --- Feedback: fumetto/balloon di chat con tre puntini (un messaggio).
  const feedback =
    `<path d="M4 5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9l-4 4v-4H5a1 1 0 0 1-1-1z"/>` +
    `<path d="M8.5 9.5h.01"/>` +
    `<path d="M12 9.5h.01"/>` +
    `<path d="M15.5 9.5h.01"/>`;

  // Leggi ad alta voce: una «A» con le onde della voce; l'altoparlante resta al volume (#3131).
  const readAloud =
    `<path d="M3.5 18L8 6l4.5 12"/>` +
    `<path d="M5.2 14h5.6"/>` +
    `<path d="M16 9.5a4 4 0 0 1 0 5"/>` +
    `<path d="M18.8 7a7.5 7.5 0 0 1 0 10"/>`;

  // Ferma lettura: la stessa «A» con la croce al posto delle onde.
  const stopReading =
    `<path d="M3.5 18L8 6l4.5 12"/>` +
    `<path d="M5.2 14h5.6"/>` +
    `<path d="M16 10l4 4"/>` +
    `<path d="M20 10l-4 4"/>`;

  // --- Cronologia: orologio con freccia antioraria (il classico "indietro nel
  //     tempo") + lancette. Usata dall'icona Cronologia della barra laterale.
  const history =
    `<path d="M3.5 12a8.5 8.5 0 1 1 2.6 6.1"/>` +
    `<path d="M3.5 18v-4h4"/>` +
    `<path d="M12 7.5V12l3 2"/>`;

  // Crediti: due monete, la prima con l'«1» (#3131). Copia in ICON_PATHS (src/main/popup-menu.js).
  const credits =
    `<circle cx="9" cy="9" r="6"/>` +
    `<path d="M17.6 10.3A6 6 0 1 1 10.3 17.6"/>` +
    `<path d="M8 6.8h1.2v4.4"/>`;

  // --- Red-team: scudo (sicurezza) con un mirino/bersaglio al centro (l'attacco
  //     che prova a forare le difese). Usata dall'icona Red-team della barra
  //     laterale e dalla voce "Invia attacco" del menu tasto destro.
  const redteam =
    `<path d="M12 3.5l6.5 2.5v5c0 4.2-2.8 7.2-6.5 8.5-3.7-1.3-6.5-4.3-6.5-8.5v-5z"/>` +
    `<circle cx="12" cy="11" r="2.4"/>` +
    `<path d="M12 6.8v1.4"/>` +
    `<path d="M12 13.8v1.4"/>` +
    `<path d="M7.8 11h1.4"/>` +
    `<path d="M14.8 11h1.4"/>`;

  // Mazzi: due carte a ventaglio, il gesto di sventagliare una mano.
  const decks =
    `<rect x="8" y="5" width="10" height="14" rx="1.5"/>` +
    `<path d="M6.5 7.2l-2.9.8 3.1 11 3.4-.9"/>`;

  // Scacchissimi (#1378): un pedone con le antenne, gli scacchi con gli insetti.
  const scacchissimi =
    `<circle cx="12" cy="8" r="2.6"/>` +
    `<path d="M10.7 5.8L9 3.2M13.3 5.8L15 3.2"/>` +
    `<path d="M9.8 10.6c0 2.8-1.3 5-2.8 7.2h10c-1.5-2.2-2.8-4.4-2.8-7.2"/>` +
    `<path d="M6 20.5h12"/>`;

  // Appunti: foglio con l'angolo piegato e due righe di testo.
  const note =
    `<path d="M6 3.5h8l4 4v13H6z"/>` +
    `<path d="M14 3.5v4h4"/>` +
    `<path d="M9 12.5h6"/>` +
    `<path d="M9 15.8h4"/>`;

  // --- Ricerca: la classica lente d'ingrandimento (cerchio + manico).
  const search =
    `<circle cx="11" cy="11" r="6"/>` +
    `<path d="M20 20l-4.3-4.3"/>`;

  // --- Zoom della pagina: la lente col più dentro. Distinta da `zoom`, che
  // sono le quattro frecce dello schermo intero: due cose diverse non possono
  // avere lo stesso disegno.
  const zoomPagina =
    `<circle cx="11" cy="11" r="6"/>` +
    `<path d="M20 20l-4.3-4.3"/>` +
    `<path d="M8.4 11h5.2"/>` +
    `<path d="M11 8.4v5.2"/>`;

  // ======================================================================
  // Icone delle AZIONI dell'agente Filo (righe del blocco di attività in
  // chat, #521). La corrispondenza azione → icona sta in
  // src/shared/actionIcons.js: qui c'è solo il disegno. Stessa famiglia
  // delle altre: outline, 24×24, tratto 1.75. Le PREVISTE (posta, pagina,
  // voce…) sono già disegnate perché l'agente le avrà a breve.
  // ======================================================================

  // --- Apri una scheda: finestra con freccia che esce dall'angolo in alto a destra.
  const openTab =
    `<path d="M13 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-7"/>` +
    `<path d="M14 4h6v6"/>` +
    `<path d="M20 4l-9 9"/>`;

  // --- Apri un file: cartella con la linguetta.
  const folder =
    `<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>`;

  // --- Timer: cronometro (quadrante, pulsante in alto, lancetta).
  const timer =
    `<circle cx="12" cy="13.5" r="7"/>` +
    `<path d="M12 10v3.5l2.5 1.5"/>` +
    `<path d="M10 3.5h4"/>` +
    `<path d="M12 3.5v3"/>` +
    `<path d="M18 7l1.5-1.5"/>`;

  // --- Sveglia: orologio con le due campanelle e i piedini.
  const alarm =
    `<circle cx="12" cy="13" r="7"/>` +
    `<path d="M12 13V9"/><path d="M12 13l2.5 1.5"/>` +
    `<path d="M4 7l3-3"/>` +
    `<path d="M20 7l-3-3"/>` +
    `<path d="M7.5 19l-1.5 2"/>` +
    `<path d="M16.5 19l1.5 2"/>`;

  // Sveglia tolta: quadrante vuoto con una X al posto delle lancette, perché una sbarra
  // diagonale si confonde con lancette, campanelle e piedini.
  const alarmOff =
    `<circle cx="12" cy="13" r="7"/>` +
    `<path d="M9.5 10.5l5 5"/>` +
    `<path d="M14.5 10.5l-5 5"/>` +
    `<path d="M4 7l3-3"/>` +
    `<path d="M20 7l-3-3"/>` +
    `<path d="M7.5 19l-1.5 2"/>` +
    `<path d="M16.5 19l1.5 2"/>`;

  // --- Sveglia spostata: orologio con una freccia ad arco sopra (riprogramma).
  const alarmShift =
    `<circle cx="12" cy="14" r="6.5"/>` +
    `<path d="M12 10.5V14l2.5 1.5"/>` +
    `<path d="M6 6.5a8 8 0 0 1 12 0"/>` +
    `<path d="M18 3v3.5h-3.5"/>`;

  // --- Posponi di 5 o di 10 minuti: il giro in avanti coi minuti dentro. Il numero sta nel disegno perché nel tasto
  //     destro due voci disegnate uguali diventano un'icona sola, e la seconda non si vede (#2097).
  const giroAvanti = `<path d="M20 13a8 8 0 1 1-8-8h1.5"/><path d="M11 2.2L13.8 5 11 7.8"/>`;
  const posponi5 = giroAvanti +
    `<path d="M14 10.2h-3.4l-.4 2.9c.5-.4 1.1-.6 1.7-.6a2.1 2.1 0 1 1-1.9 3"/>`;
  const posponi10 = giroAvanti +
    `<path d="M7.8 11.4l1.6-1.2v6.4"/><rect x="12" y="10.2" width="3.8" height="6.4" rx="1.9"/>`;

  // --- Lezione fissata nella memoria: puntina da disegno.
  const pin =
    `<path d="M9 4h6l-1 5 3 3v1.5H7V12l3-3z"/>` +
    `<path d="M12 13.5V21"/>`;

  // --- Cerca sul web: lente con un globo dentro (meridiano ed equatore).
  const searchWeb =
    `<circle cx="10.5" cy="10.5" r="6.5"/>` +
    `<path d="M4 10.5h13"/>` +
    `<path d="M10.5 4c-3 3-3 10 0 13"/>` +
    `<path d="M10.5 4c3 3 3 10 0 13"/>` +
    `<path d="M20.5 20.5l-5.3-5.3"/>`;

  // --- Intervista di benvenuto: lista di spunte.
  const checklist =
    `<path d="M4.5 6.5l1.5 1.5 3-3"/>` +
    `<path d="M12 7h8"/>` +
    `<path d="M4.5 12.5l1.5 1.5 3-3"/>` +
    `<path d="M12 13h8"/>` +
    `<path d="M4.5 18.5l1.5 1.5 3-3"/>` +
    `<path d="M12 19h8"/>`;

  // --- Manifesto delle capacità: cartellina con la molletta e le righe.
  const clipboard =
    `<rect x="5" y="5" width="14" height="16" rx="2"/>` +
    `<path d="M9 3.5h6v3H9z"/>` +
    `<path d="M9 12h6"/>` +
    `<path d="M9 15.5h4"/>`;

  // --- Leggi un documento: foglio con l'angolo piegato e una lente in basso a destra.
  const readDocument =
    `<path d="M14 3.5H6v17h6"/>` +
    `<path d="M14 3.5v4h4v4.5"/>` +
    `<path d="M9 11h5"/>` +
    `<path d="M9 14.5h3"/>` +
    `<circle cx="16.5" cy="16.5" r="3"/>` +
    `<path d="M18.7 18.7L21 21"/>`;

  // --- Evento in calendario: calendario con i due anelli e un "+" nel foglio.
  const calendar =
    `<rect x="4" y="5" width="16" height="15" rx="2"/>` +
    `<path d="M4 10h16"/>` +
    `<path d="M8 3v4"/>` +
    `<path d="M16 3v4"/>` +
    `<path d="M12 13v4"/>` +
    `<path d="M10 15h4"/>`;

  // --- Pulisci le schede: scopa (manico diagonale + blocco di setole).
  const broom =
    `<path d="M20 4l-8.5 8.5"/>` +
    `<path d="M9.7 10.7l3.6 3.6-3.8 6.2L3.5 14.5z"/>` +
    `<path d="M7.5 12.9l2.4 2.4"/>` +
    `<path d="M5.5 14.9l2.4 2.4"/>`;

  // Archivia: la scatola d'archivio col coperchio e la maniglia (#3131); la scopa resta a «pulisci».
  const archive =
    `<rect x="3" y="4" width="18" height="4.5" rx="1"/>` +
    `<path d="M5 8.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5"/>` +
    `<path d="M10 12.5h4"/>`;

  // --- Elimina definitivamente: cestino con coperchio.
  const trash =
    `<path d="M4 7h16"/>` +
    `<path d="M9 7V4.5h6V7"/>` +
    `<path d="M6 7l1 13h10l1-13"/>` +
    `<path d="M10 11v6"/>` +
    `<path d="M14 11v6"/>`;

  // --- Cancella la memoria: gomma da cancellare.
  const eraser =
    `<path d="M4.5 15l9.5-9.5a2 2 0 0 1 2.8 0l3.7 3.7a2 2 0 0 1 0 2.8L13.5 19H8.5z"/>` +
    `<path d="M9.5 10l5.5 5.5"/>` +
    `<path d="M13.5 19H20"/>`;

  // Estetica: un rullo da imbianchino (#3131: la tavolozza coi puntini era uguale ai cookie).
  const palette =
    `<rect x="3.5" y="4" width="14" height="5.5" rx="1.5"/>` +
    `<path d="M17.5 6.75h2a1 1 0 0 1 1 1v3.5a1 1 0 0 1-1 1H13a1 1 0 0 0-1 1v1.25"/>` +
    `<rect x="10.25" y="14.5" width="3.5" height="6" rx="1"/>`;

  // Ispeziona: un riquadro col puntatore sopra (#3131). Il prompt «>_» è `run`, «Esegui».
  const terminal =
    `<path d="M11 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5"/>` +
    `<path d="M13 13l7.5 2.6-3.2 1.3-1.3 3.2z"/>`;

  // --- Da un altro paese: globo (equatore + meridiano).
  const globe =
    `<circle cx="12" cy="12" r="8.5"/>` +
    `<path d="M3.5 12h17"/>` +
    `<path d="M12 3.5c-3.5 3-3.5 14 0 17"/>` +
    `<path d="M12 3.5c3.5 3 3.5 14 0 17"/>`;

  // --- Connessione diretta: globo barrato.
  const globeOff =
    globe +
    `<path d="M4 4l16 16"/>`;

  // --- Nascondi (#1295): l'occhio barrato, una conversazione tolta dalla vista ma non buttata.
  const eyeOff =
    `<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/>` +
    `<circle cx="12" cy="12" r="2.8"/>` +
    `<path d="M4 4l16 16"/>`;

  // --- Le eccezioni per sito (#1813): il riquadro tolto (cornice barrata), la pubblicità (il megafono), consentire
  //     (lo scudo col segno di spunta).
  const boxOff =
    `<rect x="3.5" y="5.5" width="17" height="13" rx="2"/>` +
    `<path d="M4 4l16 16"/>`;
  const megaphone =
    `<path d="M4 10v4h3l8 4.5v-13L7 10z"/>` +
    `<path d="M18.5 9.5a3.5 3.5 0 0 1 0 5"/>` +
    `<path d="M7 14l1.2 4.5"/>`;
  const allow =
    `<path d="M12 3.5l7 2.8v5.2c0 4.2-3 7.4-7 9-4-1.6-7-4.8-7-9V6.3z"/>` +
    `<path d="M9 12l2.2 2.2L15.5 10"/>`;

  // --- Il sistema (#873): batteria, rete, Bluetooth. La batteria è un corpo con il polo a destra;
  //     la carica la dice una barra dentro, il fulmine quando è in carica.
  const batteryBody =
    `<rect x="2" y="7" width="17" height="10" rx="2.5"/>` +
    `<path d="M21.5 10.5v3"/>`;
  // Il livello è una riga spessa dentro il corpo: da 6.5 a 14.5 per 0-100%, niente sotto l'1%.
  function batteryLevel(livello) {
    const n = Number(livello);
    if (!Number.isFinite(n) || n < 1) return '';
    const fine = 6.5 + 8 * Math.min(100, n) / 100;
    return `<path d="M6.5 12H${fine.toFixed(2)}" stroke-width="4.25"/>`;
  }
  const batteryCharging =
    batteryBody +
    `<path d="M11.6 8.6l-2.4 3.6h3.2l-2.4 3.6"/>`;
  // Alla corrente ma ferma (piena, o al limite di carica): una spina dentro, così staccarla si vede.
  const batteryPlugged =
    batteryBody +
    `<path d="M9.5 9.75h2.25a2.25 2.25 0 0 1 0 4.5H9.5z"/>` +
    `<path d="M6.75 10.9H9.5"/><path d="M6.75 13.1H9.5"/><path d="M14 12h2.25"/>`;

  // --- Wi-Fi: tre archi e un punto, il segnale che arriva.
  const wifi =
    `<path d="M2.5 9a14 14 0 0 1 19 0"/>` +
    `<path d="M5.5 12.5a9.5 9.5 0 0 1 13 0"/>` +
    `<path d="M8.75 15.75a4.75 4.75 0 0 1 6.5 0"/>` +
    `<path d="M12 19.25h.01"/>`;
  // --- Nessuna rete: gli stessi archi barrati.
  const wifiOff =
    wifi +
    `<path d="M4 4l16 16"/>`;
  // --- Rete via cavo: la presa di rete vista di fronte.
  const ethernet =
    `<path d="M4 5h16a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 16h-3v2.5H7V16H4a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 4 5z"/>` +
    `<path d="M7 9v2"/><path d="M10.33 9v2"/><path d="M13.67 9v2"/><path d="M17 9v2"/>`;
  // --- Bluetooth: la runa, e barrata quando è spento.
  const bluetooth =
    `<path d="M7 7.5l10 9-5 4.5V3l5 4.5-10 9"/>`;
  const bluetoothOff =
    bluetooth +
    `<path d="M4 4l16 16"/>`;

  // --- Il volume (#874): l'altoparlante a cono con le onde che escono; muto, le onde diventano una croce.
  const speaker =
    `<path d="M4 9.5h3l4.5-4v13L7 14.5H4z"/>`;
  const volume =
    speaker +
    `<path d="M15.5 9a4.5 4.5 0 0 1 0 6"/>` +
    `<path d="M18.25 6.5a8 8 0 0 1 0 11"/>`;
  const volumeMute =
    speaker +
    `<path d="M15.5 10l4.5 4"/><path d="M20 10l-4.5 4"/>`;
  // Un volume preciso (0-100): una colonna piena fin lì. Accanto al muto e fra loro i valori pronti si distinguono.
  function volumeLivello(livello) {
    const n = Math.max(0, Math.min(100, Number(livello) || 0));
    return speaker + `<path opacity=".25" stroke-width="4" d="M18 6v12"/>`
      + (n ? `<path stroke-width="4" d="M18 18V${(18 - 12 * n / 100).toFixed(2)}"/>` : '');
  }

  // --- I dispositivi Bluetooth (#2395): una serie sola, gli oggetti come si tengono in mano. Il modello sceglie fra
  // queste (dispositiviVicini.js ICONE), mai un disegno suo.
  const DISPOSITIVI = {
    inEar: `<circle cx="7.5" cy="7.5" r="3"/><path d="M9.6 9.6v8.9"/><circle cx="16.5" cy="7.5" r="3"/><path d="M14.4 9.6v8.9"/>`,
    cuffie: `<path d="M4.9 14.5V12a7.1 7.1 0 0 1 14.2 0v2.5"/><rect x="3" y="13" width="4.6" height="7.6" rx="2.2" fill="currentColor"/><rect x="16.4" y="13" width="4.6" height="7.6" rx="2.2" fill="currentColor"/>`,
    cassaPiccola: `<rect x="2.5" y="7.5" width="19" height="10" rx="5"/><circle cx="8.5" cy="12.5" r="2.25"/><circle cx="15.5" cy="12.5" r="2.25"/>`,
    cassaGrande: `<rect x="6" y="2.5" width="12" height="19" rx="2"/><circle cx="12" cy="15" r="3.5"/><circle cx="12" cy="7" r="1.75"/>`,
    hifi: `<rect x="2.5" y="7" width="5" height="12" rx="1"/><rect x="16.5" y="7" width="5" height="12" rx="1"/><rect x="9.5" y="11" width="5" height="8" rx="1"/>`
      + `<circle cx="5" cy="15" r="1.5"/><circle cx="19" cy="15" r="1.5"/><path d="M11 14h2"/>`,
    telefono: `<rect x="7" y="2.5" width="10" height="19" rx="2.25"/><path d="M11 18.5h2"/>`,
    tablet: `<rect x="4" y="3" width="16" height="18" rx="2.25"/><path d="M11 18h2"/>`,
    computer: `<path d="M5 15.5v-9A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5v9"/><path d="M2.5 15.5h19l-1 3h-17z"/>`,
    auto: `<path d="M5.5 16h-2v-3.5l2-4.3A2 2 0 0 1 7.3 7h8.4a2 2 0 0 1 1.6.8l2.7 3.4.6.4a1 1 0 0 1 .4.8V16h-2.5"/>`
      + `<path d="M9.5 16h5"/><path d="M5.5 11.5h14"/><circle cx="7.5" cy="16" r="2"/><circle cx="16.5" cy="16" r="2"/>`,
    orologio: `<rect x="6.5" y="6.5" width="11" height="11" rx="3"/><path d="M9 6.5l.6-4h4.8l.6 4"/><path d="M9 17.5l.6 4h4.8l.6-4"/><path d="M12 9.5V12l1.5 1.5"/>`,
    tastiera: `<rect x="2.5" y="6.5" width="19" height="11" rx="2"/><path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M6 13.5h.01M18 13.5h.01M9 14h6"/>`,
    mouse: `<rect x="6.5" y="3" width="11" height="18" rx="5.5"/><path d="M12 7v2.5"/>`,
    controller: `<path d="M7 7h10a4.5 4.5 0 0 1 4.4 3.6l.9 4.8a2.6 2.6 0 0 1-4.6 2.1L16 15.5H8l-1.7 2a2.6 2.6 0 0 1-4.6-2.1l.9-4.8A4.5 4.5 0 0 1 7 7z"/>`
      + `<path d="M7.5 9.75v3M6 11.25h3"/><path d="M15.5 10.5h.01M17.5 12h.01"/>`,
    altro: bluetooth,
  };

  // --- Le uscite audio che non sono Bluetooth (#2406), nella stessa mano: queste le sceglie audioSistema.js.
  const USCITE = {
    casse: `<rect x="3.5" y="5" width="7" height="14" rx="1.5"/><rect x="13.5" y="5" width="7" height="14" rx="1.5"/><circle cx="7" cy="14.5" r="2"/><circle cx="17" cy="14.5" r="2"/>`
      + `<path d="M7 8.5h.01M17 8.5h.01"/>`,
    schermo: `<rect x="2.5" y="4" width="19" height="12.5" rx="1.75"/><path d="M12 16.5V20"/><path d="M8 20h8"/>`,
  };

  // --- Le reti Wi-Fi (#2400): dove sta la rete, come la serie dei dispositivi. Il modello sceglie fra queste
  // (retiWifi.js ICONE); «altro» sono gli archi del Wi-Fi.
  const RETI = {
    casa: `<path d="M3.5 11L12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/>`,
    ufficio: `<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M9 7h.01M12 7h.01M15 7h.01M9 10.5h.01M12 10.5h.01M15 10.5h.01M9 14h.01M15 14h.01"/><path d="M10.5 21v-4h3v4"/>`,
    hotspot: `<rect x="8" y="8" width="8" height="13" rx="1.75"/><path d="M11 18h2"/><path d="M9 5.25a4.5 4.5 0 0 1 6 0"/><path d="M6.75 3a7.75 7.75 0 0 1 10.5 0"/>`,
    pubblico: `<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M7.5 3.5v2.5M11 3.5v2.5"/>`,
    viaggio: `<rect x="5.5" y="3" width="13" height="14" rx="3"/><path d="M5.5 10h13"/><path d="M9 13.5h.01M15 13.5h.01"/><path d="M8 17l-2 4M16 17l2 4"/>`,
    altro: wifi,
  };
  // La forza del segnale: gli archi del Wi-Fi, quelli che non arrivano velati (1 tacca: solo il punto).
  const ARCHI_WIFI = [`<path d="M12 19.25h.01"/>`, `<path d="M8.75 15.75a4.75 4.75 0 0 1 6.5 0"/>`,
    `<path d="M5.5 12.5a9.5 9.5 0 0 1 13 0"/>`, `<path d="M2.5 9a14 14 0 0 1 19 0"/>`];
  const segnale = (tacche) => ARCHI_WIFI.map((a, i) => (i < tacche ? a : a.replace('<path ', '<path opacity=".25" '))).join('');

  // --- Regola "sempre da un altro paese": globo con un segnalibro nell'angolo.
  const globePinned =
    `<circle cx="11" cy="13" r="7.5"/>` +
    `<path d="M3.5 13h15"/>` +
    `<path d="M11 5.5c-3 2.7-3 12.3 0 15"/>` +
    `<path d="M11 5.5c3 2.7 3 12.3 0 15"/>` +
    `<path d="M15.5 3h5v7l-2.5-2-2.5 2z"/>`;

  // --- Comando della finestra: cornice con barra del titolo e due pallini.
  const windowFrame =
    `<rect x="3" y="4.5" width="18" height="15" rx="2"/>` +
    `<path d="M3 9h18"/>` +
    `<path d="M6 6.75h.01"/>` +
    `<path d="M8.5 6.75h.01"/>`;

  // --- Icone del desktop in ordine: schermo col piede e le icone in fila, la seconda riga ancora a metà.
  const desktopIcons =
    `<rect x="3" y="3.5" width="18" height="12.5" rx="2"/>` +
    `<path d="M12 16v4"/>` +
    `<path d="M8.5 20h7"/>` +
    `<path d="M7.5 7.75h.01"/>` +
    `<path d="M12 7.75h.01"/>` +
    `<path d="M16.5 7.75h.01"/>` +
    `<path d="M7.5 11.75h.01"/>` +
    `<path d="M12 11.75h.01"/>`;

  // --- Stile della pagina: pennello (manico diagonale + ciuffo).
  const brush =
    `<path d="M20 4c-3.5 1-8 5.5-10 9l1.5 1.5c3.5-2 8-7 8.5-10.5z"/>` +
    `<path d="M9.5 13.5c-1.5 0-2.8.6-3.3 2S5.2 19 3.5 20c2.5.6 5 .4 6.5-1.1s1.5-3 1-4z"/>`;

  // --- Ripristina: freccia che torna indietro.
  const undo =
    `<path d="M4 10h11a5 5 0 0 1 0 10h-4"/>` +
    `<path d="M8 6l-4 4 4 4"/>`;

  // PREVISTE: posta letta (busta aperta), posta inviata (busta + freccia).
  const mailOpen =
    `<path d="M4 9.5l8-5.5 8 5.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z"/>` +
    `<path d="M4 9.5l8 5.5 8-5.5"/>`;
  const mailSend =
    `<rect x="3" y="5.5" width="15" height="11" rx="1.5"/>` +
    `<path d="M3 7l7.5 5 7.5-5"/>` +
    `<path d="M15 19.5h6"/>` +
    `<path d="M18.5 17l2.5 2.5-2.5 2.5"/>`;

  // PREVISTE: leggi la pagina (finestra con righe).
  const readPage =
    `<rect x="3" y="4.5" width="18" height="15" rx="2"/>` +
    `<path d="M3 8.5h18"/>` +
    `<path d="M7 12.5h10"/>` +
    `<path d="M7 16h6"/>`;

  // PREVISTE: clicca nella pagina (freccia del puntatore).
  const click =
    `<path d="M5 3.5l6 14.5 2-6 6-2z"/>` +
    `<path d="M13.5 12.5l5.5 5.5"/>`;

  // PREVISTE: scrivi in un campo (casella col cursore).
  const typeText =
    `<rect x="3" y="7.5" width="18" height="9" rx="2"/>` +
    `<path d="M7 10.5v3"/>`;

  // Il testo com'è scritto nel file: le due parentesi angolari di ogni sorgente.
  const testoGrezzo =
    `<path d="M9 7l-5 5 5 5"/>` +
    `<path d="M15 7l5 5-5 5"/>`;

  // PREVISTE: modifica un file (matita).
  const pencil =
    `<path d="M4 20l4.5-1L19 8.5a2 2 0 0 0-3-3L5.5 15.5z"/>` +
    `<path d="M14 7.5l3 3"/>`;

  // Firma: lo svolazzo di un nome sopra la riga dove si firma.
  const firma =
    `<path d="M3.5 15c3-1.5 6.5-9 5-10.5S5 8 6.5 12.5s3 3.500 5-.5c.6 2 1.500 2.500 3 .5.6 1.500 2 1.700 5.500.5"/>` +
    `<path d="M3.500 19.500h17"/>`;

  // Stampa: la stampante col foglio che entra e quello che esce.
  const stampa =
    `<path d="M7 9V3.500h10V9"/>` +
    `<path d="M7 17H4.500A1.500 1.500 0 0 1 3 15.500v-5A1.500 1.500 0 0 1 4.500 9h15a1.500 1.500 0 0 1 1.500 1.500v5a1.500 1.500 0 0 1-1.500 1.500H17"/>` +
    `<path d="M7 14h10v6.500H7z"/>`;

  // PREVISTE: crea un file (foglio con «+»).
  const fileNew =
    `<path d="M14 3.5H6v17h12V7.5z"/>` +
    `<path d="M14 3.5v4h4"/>` +
    `<path d="M12 11v6"/>` +
    `<path d="M9 14h6"/>`;

  // PREVISTE: allega (graffetta).
  const attach =
    `<path d="M20.5 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.9-8.9a3.7 3.7 0 0 1 5.2 5.2l-8.9 8.9a1.8 1.8 0 0 1-2.6-2.6l8.2-8.2"/>`;

  // PREVISTE: foto (corpo con obiettivo).
  const camera =
    `<rect x="3" y="8" width="18" height="12" rx="2"/>` +
    `<path d="M8 8l1.5-2.5h5L16 8"/>` +
    `<circle cx="12" cy="14" r="3.2"/>`;

  // PREVISTE: ascolta (microfono).
  const mic =
    `<rect x="9" y="3.5" width="6" height="10" rx="3"/>` +
    `<path d="M6 11.5a6 6 0 0 0 12 0"/>` +
    `<path d="M12 17.5v3"/>` +
    `<path d="M9 20.5h6"/>`;

  // PREVISTE: memoria di Filo (cervello).
  const memory =
    `<path d="M9.5 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 1.5 5A3 3 0 0 0 9.5 20c1.3 0 2.5-.8 2.5-2V6a2.5 2.5 0 0 0-2.5-2z"/>` +
    `<path d="M14.5 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-1.5 5A3 3 0 0 1 14.5 20c-1.3 0-2.5-.8-2.5-2V6a2.5 2.5 0 0 1 2.5-2z"/>`;

  // --- Rispondi a un messaggio: la freccia che torna indietro piegata, come nelle app di messaggi.
  const reply =
    `<path d="M9 17l-5-5 5-5"/>` +
    `<path d="M20 18v-2a4 4 0 0 0-4-4H4"/>`;

  // --- La fila del tasto destro sul testo (#1434): formattazione, collegamento, evidenziatore, forbici.
  const bold =
    `<path d="M7 5h5.5a3.5 3.5 0 0 1 0 7H7z"/>` +
    `<path d="M7 12h6.5a3.5 3.5 0 0 1 0 7H7z"/>`;
  const italic =
    `<path d="M10 5h8"/>` +
    `<path d="M6 19h8"/>` +
    `<path d="M14 5l-4 14"/>`;
  const underline =
    `<path d="M7 4v7a5 5 0 0 0 10 0V4"/>` +
    `<path d="M5 20h14"/>`;
  const strike =
    `<path d="M16.5 7.5c-.6-1.8-2.3-3-4.5-3-2.6 0-4.5 1.5-4.5 3.5 0 1.2.6 2.1 1.6 2.8"/>` +
    `<path d="M14.5 13c1.2.7 2 1.6 2 3 0 2-2 3.5-4.5 3.5-2.4 0-4.2-1.2-4.8-3"/>` +
    `<path d="M4 12h16"/>`;
  const link =
    `<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/>` +
    `<path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>`;
  // Evidenziatore: il pennarello inclinato con la punta a scalpello, e sotto la riga che lascia.
  const highlight =
    `<path d="M16.5 2.5l4.5 4.5-7.5 7.5-4.5-4.5z"/>` +
    `<path d="M9 10l-3 5.5 2 2 5.5-3"/>` +
    `<path d="M3.5 21h9"/>`;
  // Forbici coi manici a sinistra e le lame a circa 70 gradi verso destra (#3131).
  const cut =
    `<circle cx="6.8" cy="7.6" r="2.8"/>` +
    `<path d="M9.1 9.25L20.4 17.2"/>` +
    `<circle cx="6.8" cy="16.4" r="2.8"/>` +
    `<path d="M9.1 14.75L20.4 6.8"/>`;
  // La fila su un filmato: il triangolo che parte, le due sbarre che fermano, lo schermo con la finestrella nell'angolo.
  const play =
    `<path d="M8 5.5v13l10.5-6.5z"/>`;
  const pause =
    `<path d="M8.5 5.5v13"/>` +
    `<path d="M15.5 5.5v13"/>`;
  const pip =
    `<rect x="3" y="5" width="18" height="14" rx="2"/>` +
    `<rect x="12" y="12" width="6" height="4.5" rx="1"/>`;
  // Il lettore video di Filo: lo stesso schermo, col triangolo dentro.
  const lettore =
    `<rect x="3" y="5" width="18" height="14" rx="2"/>` +
    `<path d="M10 9v6l5-3z"/>`;

  // PREVISTE: copia (due fogli sovrapposti).
  const copy =
    `<rect x="9" y="9" width="11" height="11" rx="2"/>` +
    `<path d="M6 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1"/>`;

  // PREVISTE: promemoria (campanella).
  const bell =
    `<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/>` +
    `<path d="M10 20.5a2 2 0 0 0 4 0"/>`;

  // PREVISTE: automazione ricorrente (frecce a ciclo).
  const repeat =
    `<path d="M17 3l3 3-3 3"/>` +
    `<path d="M20 6H8a4 4 0 0 0-4 4v1"/>` +
    `<path d="M7 21l-3-3 3-3"/>` +
    `<path d="M4 18h12a4 4 0 0 0 4-4v-1"/>`;

  // Specchia: la stessa sagoma di qua e di là da un asse.
  const specchia =
    `<path d="M9 6.5v11H3z"/>` +
    `<path d="M15 6.5v11h6z"/>` +
    `<path d="M12 3.5v2.5M12 10.75v2.5M12 18v2.5"/>`;

  // Ruota: il riquadro in piedi e la freccia che lo gira di un quarto.
  const ruota =
    `<rect x="3.5" y="9" width="9" height="11.5" rx="1.5"/>` +
    `<path d="M11 4.5h2.5a6 6 0 0 1 6 6V14"/>` +
    `<path d="M16.3 11.2l3.2 3.2 2.5-3.2"/>`;

  // --- Aiuto (punto di domanda in un fumetto): la conversazione con Filo sulla pagina. Copia in ICON_PATHS.help
  //     (src/main/popup-menu.js), lo stesso disegno della voce «Aiuto» sulla scheda.
  const help =
    `<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>` +
    `<path d="M9.2 9.3a2.8 2.8 0 0 1 5.4 1c0 1.8-2.6 2.4-2.6 2.4"/>` +
    `<path d="M12 15.2h.01"/>`;

  // --- PREVISTE: chiede all'utente (cerchio con "?").
  const question =
    `<circle cx="12" cy="12" r="8.5"/>` +
    `<path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7"/>` +
    `<path d="M12 17h.01"/>`;

  // PREVISTE: schede aperte (finestra con linguetta).
  const tabs =
    `<path d="M3 7.5h18v10.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>` +
    `<path d="M3 7.5V5.5A1.5 1.5 0 0 1 4.5 4h5A1.5 1.5 0 0 1 11 5.5v2"/>` +
    `<path d="M3 11.5h18"/>`;

  // PREVISTE: posizione (goccia del segnaposto).
  const location =
    `<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/>` +
    `<circle cx="12" cy="10" r="2.5"/>`;

  // PREVISTE: piano di lavoro (elenco puntato).
  const list =
    `<path d="M5 6.5h.01"/>` +
    `<path d="M9 6.5h11"/>` +
    `<path d="M5 12h.01"/>` +
    `<path d="M9 12h11"/>` +
    `<path d="M5 17.5h.01"/>` +
    `<path d="M9 17.5h11"/>`;

  // PREVISTE: genera (due scintille).
  const sparkles =
    `<path d="M11 3.5l1.8 5.2 5.2 1.8-5.2 1.8L11 17.5l-1.8-5.2L4 10.5l5.2-1.8z"/>` +
    `<path d="M18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>`;

  // STATI del lavoro: ragionamento, fatto, avviso, bloccato.
  const reasoning =
    `<path d="M7.5 16.5h9a3.5 3.5 0 0 0 .5-7A5 5 0 0 0 7.3 8.6 4 4 0 0 0 7.5 16.5z"/>` +
    `<path d="M6 18.5h.01"/>` +
    `<path d="M3.5 21h.01"/>`;
  const check =
    `<path d="M4.5 12.5l5 5 10-11"/>`;
  const warning =
    `<path d="M12 3.5l9 16h-18z"/>` +
    `<path d="M12 10v4"/>` +
    `<path d="M12 17h.01"/>`;
  const blocked =
    `<circle cx="12" cy="12" r="8.5"/>` +
    `<path d="M6 6l12 12"/>`;

  // --- Il tasto destro a icone (#2555): i verbi che prima erano solo scritti.
  const eye =
    `<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/>` +
    `<circle cx="12" cy="12" r="2.8"/>`;
  // #2876 — la scheda osservata: l'occhio con i raggi sopra, Filo che sta di guardia.
  const osserva =
    `<path d="M3 14s3.2-5.5 9-5.5 9 5.5 9 5.5-3.2 5.5-9 5.5S3 14 3 14z"/>` +
    `<circle cx="12" cy="14" r="2.5"/>` +
    `<path d="M12 3v2.5M5.5 5.5l1.5 2M18.5 5.5l-1.5 2"/>`;
  const redo =
    `<path d="M20 10H9a5 5 0 0 0 0 10h4"/>` +
    `<path d="M16 6l4 4-4 4"/>`;
  const duplicate =
    `<rect x="8" y="8" width="12" height="12" rx="2"/>` +
    `<path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>` +
    `<path d="M14 11v6"/>` +
    `<path d="M11 14h6"/>`;
  const move =
    `<path d="M12 3v18"/>` +
    `<path d="M3 12h18"/>` +
    `<path d="M9 6l3-3 3 3"/>` +
    `<path d="M9 18l3 3 3-3"/>` +
    `<path d="M6 9l-3 3 3 3"/>` +
    `<path d="M18 9l3 3-3 3"/>`;
  const exportIcon =
    `<path d="M12 15V3.5"/>` +
    `<path d="M8 7.5l4-4 4 4"/>` +
    `<path d="M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13"/>`;
  const rename =
    `<rect x="3" y="7" width="18" height="10" rx="2"/>` +
    `<path d="M7 10v4"/>` +
    `<path d="M15 5h-2.5"/>` +
    `<path d="M15 19h-2.5"/>` +
    `<path d="M13.75 5v14"/>`;
  const quote =
    `<path d="M5 17c2.5 0 4-1.6 4-4.5V8H5v4.5h3"/>` +
    `<path d="M14 17c2.5 0 4-1.6 4-4.5V8h-4v4.5h3"/>`;
  const stop =
    `<rect x="6" y="6" width="12" height="12" rx="2"/>`;
  const sliders =
    `<path d="M4 7h9"/>` +
    `<path d="M17 7h3"/>` +
    `<circle cx="15" cy="7" r="2"/>` +
    `<path d="M4 17h3"/>` +
    `<path d="M11 17h9"/>` +
    `<circle cx="9" cy="17" r="2"/>`;
  const power =
    `<path d="M12 3.5v8"/>` +
    `<path d="M7 6.5a7.5 7.5 0 1 0 10 0"/>`;
  // Esci da Filo (#2097): la porta socchiusa e la freccia che ne esce.
  const esci =
    `<path d="M13 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H13"/>` +
    `<path d="M10 12h10"/>` +
    `<path d="M16.5 8.5L20 12l-3.5 3.5"/>`;
  const remove =
    `<circle cx="12" cy="12" r="8.5"/>` +
    `<path d="M8 12h8"/>`;
  const putBack =
    `<path d="M9 14l-5-5 5-5"/>` +
    `<path d="M4 9h10a6 6 0 0 1 0 12h-3"/>` +
    `<path d="M14 15h.01"/>`;
  const cookie =
    `<path d="M20.5 12.5A8.5 8.5 0 1 1 11.5 3.5a3 3 0 0 0 4 3.5 3 3 0 0 0 5 5.5z"/>` +
    `<path d="M8.5 10h.01"/>` +
    `<path d="M10 15h.01"/>` +
    `<path d="M15 15.5h.01"/>`;
  const gift =
    `<rect x="4" y="9" width="16" height="11" rx="1.5"/>` +
    `<path d="M3 9h18"/>` +
    `<path d="M12 9v11"/>` +
    `<path d="M12 9c-1.5-3.5-5.5-4-5.5-1.5S10 9 12 9c2 0 5.5 0 5.5-1.5S13.5 5.5 12 9"/>`;
  const run =
    `<path d="M4 5h16v14H4z"/>` +
    `<path d="M8 10l2.5 2L8 14"/>` +
    `<path d="M12.5 14.5H16"/>`;
  const expand =
    `<path d="M6 9l6 6 6-6"/>`;
  const collapse =
    `<path d="M6 15l6-6 6 6"/>`;
  const target =
    `<circle cx="12" cy="12" r="8.5"/>` +
    `<circle cx="12" cy="12" r="3"/>`;
  // Le azioni del tasto destro hanno un disegno ciascuna (#2555.2): queste separano verbi che ne condividevano uno.
  const cancel =
    `<circle cx="12" cy="12" r="8.5"/>` +
    `<path d="M9 9l6 6"/><path d="M15 9l-6 6"/>`;
  // Riapri: una finestra con la freccia che torna (#3131: la freccia che usciva dal vassoio era Esporta).
  const reopen =
    `<rect x="3" y="4.5" width="18" height="15" rx="2"/>` +
    `<path d="M10.5 9L8 11.5l2.5 2.5"/>` +
    `<path d="M8 11.5h5.5a2.5 2.5 0 0 1 0 5H11"/>`;
  const toggleOn =
    `<rect x="2.5" y="7" width="19" height="10" rx="5"/>` +
    `<circle cx="16.5" cy="12" r="2.5"/>`;
  const toggleOff =
    `<rect x="2.5" y="7" width="19" height="10" rx="5"/>` +
    `<circle cx="7.5" cy="12" r="2.5"/>`;
  const install =
    `<path d="M4 14v4.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V14"/>` +
    `<path d="M12 3.5v11"/>` +
    `<path d="M8 10.5l4 4 4-4"/>` +
    `<path d="M8 17h8"/>`;
  const keycap =
    `<rect x="3.5" y="3.5" width="17" height="17" rx="3"/>` +
    `<path d="M9 8v8"/><path d="M9 12l5-4"/><path d="M11 10.5L15 16"/>`;
  const key =
    `<circle cx="8" cy="15" r="4"/>` +
    `<path d="M10.8 12.2L20 3"/><path d="M16.5 6.5l2.5 2.5"/><path d="M14 9l2 2"/>`;
  // Un campo coi puntini e la freccia che ci scende dentro: scrivere qui una voce salvata (#1762).
  const fillField =
    `<rect x="3" y="11" width="18" height="9" rx="2"/>` +
    `<path d="M7 15.5h.01"/><path d="M10.5 15.5h.01"/><path d="M14 15.5h.01"/>` +
    `<path d="M12 2.5v5.5"/><path d="M9.5 5.8L12 8.3l2.5-2.5"/>`;
  const resume =
    `<path d="M6 5.5v13"/>` +
    `<path d="M10 5.5v13l9-6.5z"/>`;
  const retry =
    `<path d="M4 8.5A8 8 0 1 1 4 15.5"/>` +
    `<path d="M4 4v5h5"/>` +
    `<path d="M12 9v3.5"/><path d="M12 15.5h.01"/>`;
  const redownload =
    `<path d="M12 3v9"/>` +
    `<path d="M8.5 8.5l3.5 3.5 3.5-3.5"/>` +
    `<path d="M5 15a7 7 0 0 0 13.5 2.5"/>` +
    `<path d="M19 21v-3.5h-3.5"/>`;
  const hourglass =
    `<path d="M6.5 3.5h11"/><path d="M6.5 20.5h11"/>` +
    `<path d="M7.5 3.5c0 4.5 4.5 5.5 4.5 8.5s-4.5 4-4.5 8.5"/>` +
    `<path d="M16.5 3.5c0 4.5-4.5 5.5-4.5 8.5s4.5 4 4.5 8.5"/>`;
  const discuss =
    `<path d="M14.5 10.5a1.5 1.5 0 0 1-1.5 1.5H7l-3.5 3V5A1.5 1.5 0 0 1 5 3.5h8A1.5 1.5 0 0 1 14.5 5z"/>` +
    `<path d="M17.5 8.5H19A1.5 1.5 0 0 1 20.5 10v10l-3.5-3H11a1.5 1.5 0 0 1-1.5-1.5V15"/>`;
  const ticket =
    `<path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h14a1.5 1.5 0 0 1 1.5 1.5V10a2 2 0 0 0 0 4v2.5A1.5 1.5 0 0 1 19 18H5a1.5 1.5 0 0 1-1.5-1.5V14a2 2 0 0 0 0-4z"/>` +
    `<path d="M14 6v2"/><path d="M14 11v2"/><path d="M14 16v2"/>`;
  const binOpen =
    `<path d="M6 9l1 11h10l1-11"/>` +
    `<path d="M3.5 6.5l15-3"/>` +
    `<path d="M9.5 5.2l-.4-1.7 4.9-1 .4 1.7"/>` +
    `<path d="M12 18v-5"/><path d="M9.8 15l2.2-2.2 2.2 2.2"/>`;
  const checkAll =
    `<path d="M2.5 12.5l4.5 4.5 9-10"/>` +
    `<path d="M12 16l1 1 9-10"/>`;
  const sidebar =
    `<rect x="3.5" y="4.5" width="17" height="15" rx="2"/>` +
    `<path d="M9 4.5v15"/><path d="M5.75 8h1"/><path d="M5.75 11h1"/>`;
  const sidebarOpen =
    `<rect x="3.5" y="4.5" width="17" height="15" rx="2"/>` +
    `<path d="M9 4.5v15"/><path d="M12.5 12h5"/><path d="M15.5 9.5l2.5 2.5-2.5 2.5"/>`;
  const closeAll =
    `<rect x="7.5" y="7.5" width="13" height="13" rx="2"/>` +
    `<path d="M4 15.5V5.5A1.5 1.5 0 0 1 5.5 4h10"/>` +
    `<path d="M11.5 11.5l5 5"/><path d="M16.5 11.5l-5 5"/>`;
  // Imbuto: tenere solo una parte («Solo …» nei filtri).
  const filter =
    `<path d="M4 5h16l-6.25 7.5v5.25L10.25 19.5v-7z"/>`;
  // Due frecce che si danno il cambio: una cosa al posto di un'altra («Sostituisci con …»).
  const replace =
    `<path d="M4.5 8.5h13"/><path d="M14.5 5.5l3 3-3 3"/>` +
    `<path d="M19.5 15.5h-13"/><path d="M9.5 12.5l-3 3 3 3"/>`;
  // Scatola aperta da cui esce una cosa: prendere i file da un archivio.
  const extract =
    `<path d="M5 12v6.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V12"/>` +
    `<path d="M5 12L2.5 8.5"/><path d="M19 12l2.5-3.5"/>` +
    `<path d="M12 16V4"/><path d="M8.5 7.5L12 4l3.5 3.5"/>`;
  const sort =
    `<path d="M4 6.5h9"/><path d="M4 12h7"/><path d="M4 17.5h4.5"/>` +
    `<path d="M17 5v14"/><path d="M13.8 15.8L17 19l3.2-3.2"/>`;
  const undoCorrection =
    `<path d="M4 9h10a4.5 4.5 0 0 1 0 9h-3"/>` +
    `<path d="M7.5 5.5L4 9l3.5 3.5"/>` +
    `<path d="M3.5 21l2-1.5 2 1.5 2-1.5 2 1.5"/>`;

  // Le pagine e i file che si vedono solo sulla loro scheda (#4472, chi le sceglie: aspettoSchede.js).
  const diScheda = {
    chip: `<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>` +
      `<path d="M9.75 3v3.5"/><path d="M14.25 3v3.5"/><path d="M9.75 17.5V21"/><path d="M14.25 17.5V21"/>` +
      `<path d="M3 9.75h3.5"/><path d="M3 14.25h3.5"/><path d="M17.5 9.75H21"/><path d="M17.5 14.25H21"/>`,
    colonne: `<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="9.5" y="4" width="5" height="8" rx="1.5"/>` +
      `<rect x="16" y="4" width="5" height="12" rx="1.5"/>`,
    correttore: `<path d="M3.5 13.5L7.75 4 12 13.5"/><path d="M5 10.25h5.5"/><path d="M11 17l3.5 3.5L21 12.5"/>`,
    righeTesto: `<path d="M4 5.5h16"/><path d="M4 10h16"/><path d="M4 14.5h16"/><path d="M4 19h9"/>`,
    tabella: `<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M3 9.5h18"/><path d="M3 14.5h18"/><path d="M9.5 4.5v15"/>`,
    musica: `<circle cx="6.5" cy="17.5" r="3"/><circle cx="17.5" cy="15.5" r="3"/><path d="M9.5 17.5V6l11-2v11.5"/>`,
    codice: `<path d="M7.5 7L2.5 12l5 5"/><path d="M16.5 7l5 5-5 5"/><path d="M13.75 5l-3.5 14"/>`,
    pdf: `<path d="M12 3.5c-2 0-2 3-1 6 1.5 4.5 5 8 8 8 2 0 2-2.5-.5-3-4-.7-9.5.5-13 3-2 1.5-1.5 3.5.5 2.5C9.5 18.5 13.5 10.5 13.5 6c0-1.5-.5-2.5-1.5-2.5z"/>`,
    filmato: `<rect x="3" y="10" width="18" height="10.5" rx="2"/><path d="M3.5 9.75L2.75 6.5 19.75 3l.75 3.25z"/>` +
      `<path d="M8 5.5l2.25 2.75"/><path d="M13.5 4.25l2.25 2.75"/>`,
    foglioVuoto: `<path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4"/>`,
  };

  // ── Il movimento, dichiarato accanto al disegno (regole: ICONS.md § Movimento; lo esegue iconeMoto.js) ──
  // `parti`: una parola per ogni elemento del disegno, nell'ordine, che dice quale parte del gesto fa («.» sta fermo,
  // «a+b» ne fa due, «*» = tutti la parte p). Un'icona senza movimento sta in `ferme`: nessuna nasce senza dichiararsi.
  const corso = (gesto, parti) => ({ corso: { gesto, parti } });
  const clic = (gesto, parti) => ({ clic: { gesto, parti } });
  const stato = (coppia) => ({ stato: coppia });
  const FERMA = 'ferma';
  const ferme = (disegni) => Object.fromEntries(Object.entries(disegni).map(([k, d]) => [k, [d, FERMA]]));
  const serie = (nome, disegni, moto) => Object.fromEntries(Object.entries(disegni).map(([k, d]) => [`${nome}${k[0].toUpperCase()}${k.slice(1)}`, [d, moto(k)]]));

  // Le coppie di stati: dal primo stato (`a`) al secondo (`b`). `centro` è il perno del cambio, dove non è il mezzo.
  const COPPIE = {
    bluetooth: { a: ['bluetooth'], b: ['bluetoothOff'], tipo: 'barra' },
    wifi: { a: ['wifi'], b: ['wifiOff'], tipo: 'barra' },
    sito: { a: ['globe'], b: ['globeOff'], tipo: 'barra' },
    vista: { a: ['eye'], b: ['eyeOff'], tipo: 'barra' },
    carica: { a: ['battery'], b: ['batteryCharging'], tipo: 'barra' },
    acceso: { a: ['toggleOn'], b: ['toggleOff'], tipo: 'pomo' },
    riproduci: { a: ['play'], b: ['pause'], tipo: 'scambio' },
    audio: { a: ['volume'], b: ['volumeMute'], tipo: 'scambio', centro: '17.5px 12px' },
    lucchetto: { a: ['lockOpen'], b: ['lock'], tipo: 'scambio', centro: '12px 8px' },
    finestra: { a: ['maximize'], b: ['restore'], tipo: 'scambio' },
    schermo: { a: ['zoom'], b: ['shrink'], tipo: 'scambio' },
    sveglia: { a: ['alarm'], b: ['alarmOff'], tipo: 'scambio', centro: '12px 13px' },
    lettura: { a: ['readAloud'], b: ['stopReading'], tipo: 'scambio', centro: '18px 12px' },
    freccia: { a: ['expand', 'caretDown'], b: ['collapse'], tipo: 'volta' },
    lingue: { a: ['translate'], b: ['showOriginal'], tipo: 'lingue' },
    // La colonna non ha un secondo disegno: il movimento è deciso, ma oggi nessun posto la mostra aperta e chiusa.
    colonna: { a: ['sidebar'], b: [], tipo: 'pannello' },
  };

  const TUTTE = {
    ...ferme({
      apertiPerDopo, nuovaScheda, orologio, filoLogo, image, close, colorPicker, transparency, novita, incognito, user, dizionario, minimize, home, models,
      openForLater, qrCode, feedback, credits, redteam, decks, scacchissimi, note, folder, alarmShift, posponi5, posponi10, calendar, archive,
      esci, terminal, boxOff, megaphone, globePinned, batteryPlugged, ethernet, windowFrame, desktopIcons, brush, mailOpen,
      readPage, typeText, testoGrezzo, fileNew, attach, memory, bold, italic, link, question, help, tabs, list, sparkles, warning,
      blocked, rename, quote, sliders, power, remove, cookie, gift, run, cancel, reopen, resume, discuss, ticket, closeAll, filter, fillField, firma, stampa, sort,
      // L'editor usa l'SVG degli appunti: l'editor È anche il posto degli appunti.
      // Copia dei path in `ICON_PATHS` (src/main/popup-menu.js): cambiando un'icona, aggiorna là.
      editor: note,
      // Un'app della griglia un passo più grande o più piccola.
      piuGrande: '<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>',
      piuPiccola: '<path d="M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7"/>',
      // L'app File (#4486); i tipi di file hanno i disegni delle loro schede.
      disco: '<rect x="3.5" y="8" width="17" height="8" rx="2"/><path d="M16.5 12h.01"/>',
      miniature: '<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>',
      cartellaNuova: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM12 10.800v5.400M9.300 13.500h5.400"/>',
      info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 7.800h.01"/>',
      daFuori: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.500"/><path d="M3.500 9h17M9 16l5-4M10.500 12H14v3.500"/>',
      soloNelCloud: '<path d="M7 18h10a3.700 3.700 0 0 0 .6-7.350A5.500 5.500 0 0 0 7.100 9.700 4.200 4.200 0 0 0 7 18z"/>',
      freccetta: '<path d="M12 5v14M6.500 10.500L12 5l5.500 5.500"/>',
      ...diScheda,
    }),

    // In corso: finché la cosa dura, anche ore.
    reload: [reload, corso('gira', '*')],
    download: [download, corso('scende', 'p p .')],
    install: [install, corso('scende', '. p p .')],
    redownload: [redownload, corso('scende', 'p p . .')],
    export: [exportIcon, corso('sale', 'p p .')],
    extract: [extract, corso('sale', '. . . p p')],
    retry: [retry, corso('giraInv', 'p p . .')],
    mic: [mic, corso('pulsa', 'p . . .')],
    transcribe: [transcribe, corso('barre', 'p1 p2 p3 r1 r2 r3')],
    record: [record, corso('lampo', '. p . .')],
    hourglass: [hourglass, corso('clessidra', '*')],
    search: [search, corso('cerca', '*')],
    searchWeb: [searchWeb, corso('cerca', '*')],
    readDocument: [readDocument, corso('scorre', '. . . . p p')],
    reasoning: [reasoning, corso('archi', 'p3 p2 p1')],
    palette: [palette, corso('rullo', '*')],
    // `dispInEar`, `dispCuffie`…: la serie dei dispositivi Bluetooth.
    ...serie('disp', DISPOSITIVI, () => corso('respira', '*')),
    // `uscitaCasse`, `uscitaSchermo`: le uscite audio che non sono Bluetooth.
    ...serie('uscita', USCITE, () => FERMA),
    volumeLivello: [volumeLivello, FERMA],
    // `reteCasa`, `reteUfficio`…: la serie delle reti Wi-Fi; «altro» sono gli archi, e si muovono come loro.
    ...serie('rete', RETI, (k) => (k === 'altro' ? corso('archi', 'p3 p2 p1 .') : FERMA)),
    // `reteSegnale(size, tacche)`: la forza, da 1 a 4.
    reteSegnale: [(tacche) => segnale(Math.max(1, Math.min(4, Number(tacche) || 1))), corso('archi', '. p1 p2 p3')],

    // Due stati, e i loro «in corso» e «al clic» dove ci sono.
    bluetooth: [bluetooth, { ...stato('bluetooth'), ...corso('respira', '*') }],
    bluetoothOff: [bluetoothOff, stato('bluetooth')],
    wifi: [wifi, { ...stato('wifi'), ...corso('archi', 'p3 p2 p1 .') }],
    wifiOff: [wifiOff, stato('wifi')],
    globe: [globe, stato('sito')],
    globeOff: [globeOff, stato('sito')],
    eye: [eye, stato('vista')],
    eyeOff: [eyeOff, stato('vista')],
    // `livello` (0-100) disegna la carica dentro il corpo; senza, la batteria è vuota.
    battery: [(livello) => batteryBody + batteryLevel(livello), stato('carica')],
    batteryCharging: [batteryCharging, stato('carica')],
    toggleOn: [toggleOn, stato('acceso')],
    toggleOff: [toggleOff, stato('acceso')],
    play: [play, stato('riproduci')],
    pause: [pause, stato('riproduci')],
    volume: [volume, stato('audio')],
    volumeMute: [volumeMute, stato('audio')],
    lockOpen: [lockOpen, stato('lucchetto')],
    lock: [lock, stato('lucchetto')],
    maximize: [maximize, stato('finestra')],
    restore: [restore, stato('finestra')],
    zoom: [zoom, stato('schermo')],
    shrink: [shrink, stato('schermo')],
    alarm: [alarm, { ...stato('sveglia'), ...clic('lancette', '. p . . . . .') }],
    alarmOff: [alarmOff, stato('sveglia')],
    readAloud: [readAloud, { ...stato('lettura'), ...corso('onde', '. . p1 p2') }],
    stopReading: [stopReading, stato('lettura')],
    expand: [expand, stato('freccia')],
    caretDown: [caretDown, stato('freccia')],
    collapse: [collapse, stato('freccia')],
    // Mentre la pagina si traduce il clic la rimette com'era: l'icona è già «Originale», e i simboli girano da lì.
    translate: [translate, { ...stato('lingue'), ...corso('posto', 'p1 p1 p1 p1 p2 p2') }],
    showOriginal: [showOriginal, { ...stato('lingue'), ...corso('posto', 'p1 p1 p2 p2 p2 p2') }],
    sidebar: [sidebar, stato('colonna')],

    // Al clic: un movimento solo.
    copy: [copy, clic('copia', 'p1 p1')],
    share: [share, clic('vola', '*')],
    saveForLater: [saveForLater, clic('cala', '*')],
    location: [location, clic('cala', '*')],
    trash: [trash, clic('coperchio', 'p p . . .')],
    cut: [cut, clic('taglia', 'p1 p1 p2 p2')],
    clipboard: [clipboard, clic('incolla', '. . p p')],
    screenshot: [screenshot, clic('scatto', 'p2 p1 p1 p1 p1')],
    screenshotCrop: [screenshotCrop, clic('scatto', 'p1 p1 p1 p1 p2')],
    camera: [camera, clic('otturatore', '. . p')],
    pin: [pin, clic('pianta', '*')],
    bell: [bell, clic('suona', '*')],
    back: [back, clic('spinta', '*')],
    undo: [undo, clic('spinta', '*')],
    undoCorrection: [undoCorrection, clic('spinta', '*')],
    reply: [reply, clic('spinta', '*')],
    putBack: [putBack, clic('spinta', '*')],
    forward: [forward, clic('spintaD', '*')],
    redo: [redo, clic('spintaD', '*')],
    sidebarOpen: [sidebarOpen, clic('spintaD', '. . p p')],
    mailSend: [mailSend, clic('spintaD', '. . p p')],
    openTab: [openTab, clic('diag', '. p p')],
    binOpen: [binOpen, clic('su', '. . . p p')],
    plus: [plus, clic('espande', '*')],
    move: [move, clic('espande', '*')],
    options: [options, clic('sesto', '*')],
    repeat: [repeat, clic('striscia', '')],
    specchia: [specchia, clic('opposti', 'p1 p2 .')],
    ruota: [ruota, clic('sesto', 'p . .')],
    timer: [timer, clic('lancetteTimer', '. p . . .')],
    history: [history, clic('lancetteInv', '. . p')],
    pencil: [pencil, clic('scrittura', '*')],
    stop: [stop, clic('preme', '*')],
    target: [target, clic('centro', '. p')],
    duplicate: [duplicate, clic('due', 'p2 p1 p2+p3 p2+p3')],
    replace: [replace, clic('opposti', 'p1 p1 p2 p2')],
    check: [check, clic('traccia', '*')],
    allow: [allow, clic('traccia', '. p')],
    highlight: [highlight, clic('traccia', '. . p')],
    underline: [underline, clic('traccia', '. p')],
    strike: [strike, clic('traccia', '. . p')],
    checkAll: [checkAll, clic('traccia2', 'p1 p2')],
    checklist: [checklist, clic('traccia3', 'p1 . p2 . p3 .')],
    pip: [pip, clic('fuori', '. p')],
    lettore: [lettore, clic('fuori', '. p')],
    apps: [apps, clic('griglia', 'd0 d1 d2 d1 d2 d3 d2 d3 d4')],
    puntini: [puntini, clic('punti', 'd0 d1 d2')],
    zoomPagina: [zoomPagina, clic('piu', '. . p p')],
    eraser: [eraser, clic('gomma', 'p p .')],
    broom: [broom, clic('scopa', '*')],
    key: [key, clic('chiave', '*')],
    keycap: [keycap, clic('tasto', '*')],
    click: [click, clic('tocco', '*')],
    osserva: [osserva, clic('batte', 'p p .')],
  };

  // Ogni icona è una FUNZIONE (size) => stringa SVG: i consumer chiedono taglie diverse
  // (16 per la riga, 20 per la griglia) senza rifare il wrapper a mano.
  const ICONS = Object.fromEntries(Object.entries(TUTTE).map(([ic, [d]]) => [ic,
    typeof d === 'function' ? (size, v) => wrap(d(v), { size, ic }) : (size) => wrap(d, { size, ic })]));

  // Quello che un'icona dichiara: 'ferma', o i suoi { corso, clic, stato }; null per una chiave che non c'è.
  const moto = (chiave) => (Object.prototype.hasOwnProperty.call(TUTTE, chiave) ? TUTTE[chiave][1] : null);

  // Un'«icona» può anche essere un glifo testuale (emoji): qui si distingue dall'SVG.
  function isSvgIcon(s) {
    return typeof s === 'string' && s.charCodeAt(0) === 60 /* '<' */ && s.startsWith('<svg');
  }

  global.SN_ICONS = ICONS;
  global.SN_ICONS_UTIL = { isSvgIcon, wrap, moto, COPPIE };
})(typeof globalThis !== 'undefined' ? globalThis : self);
