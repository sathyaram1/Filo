// Tabella azione → nome dell'icona, in un posto solo: chi disegna una riga chiede
// `SN_ACTION_ICONS.svg(type)` invece di tenersi una tabella di emoji sua.
// Tipo sconosciuto → logo di Filo: meglio il marchio che un buco.

(function (global) {
  'use strict';

  const AZIONI = {
    NAVIGA: 'openTab',
    APRI_FILE: 'folder',
    APRI_CARTELLA: 'folder',
    CREA_CARTELLA: 'cartellaNuova',
    SPOSTA_FILE: 'folder',
    RINOMINA_FILE: 'pencil',
    TIMER: 'timer',
    SVEGLIA: 'alarm',
    CANCELLA_SVEGLIA: 'alarmOff',
    MODIFICA_SVEGLIA: 'alarmShift',
    COMPITO_RICORRENTE: 'repeat',
    SALUTE_COMPUTER: 'broom',
    RIAVVIO_PC: 'reload',
    SALVA_APPUNTO: 'note',
    SALVA_LEZIONE: 'pin',
    INVIA_FEEDBACK: 'feedback',
    RITIRA_FEEDBACK: 'feedback',
    CERCA_WEB: 'searchWeb',
    IMMAGINI_WEB: 'image',
    GENERA_IMMAGINE: 'image',
    CERCA_FOTO: 'image',
    CAROSELLO: 'image',
    // #525 — rileggere le conversazioni di prima: l'icona è quella della
    // cronologia, che è esattamente quello che sta facendo.
    CERCA_CHAT: 'history',
    ESPANDI_FILO: 'history',
    LEGGI_ESITO: 'history',
    CERCA_SALVATE: 'saveForLater',
    APRI_SALVATA: 'openTab',
    TOGLI_SALVATA: 'saveForLater',
    SCHEDE_CHIUSE: 'history',
    RIAPRI_SCHEDA: 'restore',
    RIPRENDI_AUDIO: 'volume',
    PAUSA_AUDIO: 'volume',
    MOSTRA_SCHEDA: 'openTab',
    BLOCCA_SCHEDA: 'lock',
    SBLOCCA_SCHEDA: 'lockOpen',
    OSSERVA_SCHEDA: 'osserva',
    SALVA_PER_DOPO: 'saveForLater',
    CERCA_IMMAGINE: 'search',
    ONBOARDING: 'checklist',
    CAPACITA_DETTAGLIO: 'clipboard',
    LEGGI_FILE: 'readDocument',
    LEGGI_DOCUMENTO: 'readDocument',
    LEGGI_PAGINA: 'readPage',
    ELEMENTI_PAGINA: 'target',
    CLICCA: 'click',
    SCRIVI_NELLA_PAGINA: 'typeText',
    TRASCRIVI_MEDIA: 'transcribe',
    RITAGLIA_VIDEO: 'cut',
    COMANDA_VIDEO: 'lettore',
    CERCA_DOCUMENTI: 'search',
    LEGGI_TRASPARENZA: 'transparency',
    LEGGI_IMPOSTAZIONI: 'options',
    LEGGI_GESTIONE: 'options',
    IMPOSTA_GESTIONE: 'options',
    APP_GESTIONE: 'options',
    TOGLI_PERMESSO_SITO: 'eraser',
    EVENTO_CALENDARIO: 'calendar',
    PULISCI_TAB: 'broom',
    CHIUDI_SCHEDE: 'close',
    CANCELLA_ARCHIVIO: 'trash',
    CANCELLA_MEMORIA: 'eraser',
    DIMENTICA: 'eraser',
    TOGLI_CHAT: 'trash',
    ELIMINA_FILE: 'trash',
    RIMETTI_FILE: 'restore',
    RIMETTI_CHAT: 'restore',
    TOGLI_APPUNTI: 'trash',
    RIMETTI_APPUNTI: 'restore',
    VAI_ALLA_CHAT: 'filoLogo',
    CORREGGI_MEMORIA: 'pencil',
    LEGGI_MEMORIA: 'readDocument',
    CANCELLA_PAGINE: 'eraser',
    SVUOTA_CACHE: 'eraser',
    IMPOSTA_PREFERENZA: 'options',
    PARTENZA_PER_TUTTI: 'options',
    IMPOSTA_ESTETICA: 'palette',
    ESEGUI_COMANDO: 'run',
    PROXY_TAB: 'globe',
    RIMUOVI_PROXY: 'globeOff',
    RIMUOVI_PROXY_TUTTE: 'globeOff',
    REGOLA_PROXY_DOMINIO: 'globePinned',
    RIMUOVI_REGOLA_PROXY: 'globeOff',
    TIENI_APERTA: 'pin',
    NON_TENERE_APERTA: 'eraser',
    COMANDO_FINESTRA: 'windowFrame',
    ACCOUNT: 'user',
    SPOSTA_ICONA: 'pin',
    PANNELLO_APP: 'apps',
    INSTALLA_AGGIORNAMENTO: 'download',
    PULSANTE_PREFERENZE: 'options',
    CARTA_HOME: 'home',
    BARRA_SITI: 'pin',
    ZOOM_PAGINA: 'zoomPagina',
    TRADUCI_PAGINA: 'translate',
    VOLUME: 'volume',
    BLUETOOTH: 'bluetooth',
    WIFI: 'wifi',
    BATTERIA: 'battery',
    LEGGI_COMPUTER: 'desktopIcons',
    ORDINA_DESKTOP: 'desktopIcons',
    BLOCCA_PC: 'lock',
    PROGRAMMA_PREDEFINITO: 'options',
    REGISTRA_SCHERMO: 'record',
    STILE_PAGINA: 'brush',
    RIPRISTINA_STILE_PAGINA: 'undo',
    DIMENTICA_SITO: 'trash',
    ANNULLA_CAMBIO: 'undo',
    VEDI_SCHERMO: 'screenshot',
    USA_COMPUTER: 'click',
    POSTA_MEMORIA: 'mailOpen',
    POSTA_VECCHIE: 'mailOpen',
    POSTA_ELENCO: 'mailOpen',
    POSTA_CERCA: 'search',
    POSTA_LEGGI: 'mailOpen',
    POSTA_BOZZA: 'pencil',
    SEGNA_FIDATO: 'lock',
    TOGLI_FIDATO: 'lock',
    ELENCA_FIDATI: 'lock',
  };

  const PREVISTE = {
    INVIA_POSTA: 'mailSend',
    SCREENSHOT: 'screenshot',
    MODIFICA_FILE: 'pencil',
    CREA_FILE: 'fileNew',
    ALLEGA: 'attach',
    SCATTA_FOTO: 'camera',
    ASCOLTA: 'mic',
    LEGGI_AD_ALTA_VOCE: 'readAloud',
    RICORDA: 'memory',
    COPIA: 'copy',
    PROMEMORIA: 'bell',
    NOTIFICA: 'bell',
    AUTOMAZIONE: 'repeat',
    CHIEDI: 'question',
    TRADUCI: 'translate',
    SCARICA: 'download',
    CONDIVIDI: 'share',
    // APRI_APP: l'icona è quella dell'app aperta (vedi APP), non la griglia.
    APRI_APP: 'apps',
    CERCA_SCHEDE: 'tabs',
    CERCA_CRONOLOGIA: 'history',
    POSIZIONE: 'location',
    PIANO: 'list',
    GENERA: 'sparkles',
  };

  const STATI = {
    RAGIONAMENTO: 'reasoning',
    FATTO: 'check',
    AVVISO: 'warning',
    BLOCCATO: 'blocked',
    CHIESTO: 'question',
    FERMATA: 'blocked',
    // Righe col nome loro: il ricordo ripescato da solo, la lezione scritta dopo il turno, l'elenco letto prima di ritirare.
    RICORDO_FILO: 'history',
    ELENCO_SEGNALAZIONI: 'feedback',
    LEZIONE_IMPARATA: 'memory',
  };

  // Gli strumenti della chat dei Mazzi (chatDeiMazziStrumenti.js): stesso blocco della home, azioni di un altro motore.
  const MAZZI = {
    CERCA_CARTE: 'search',
    CARTE_DEI_MAZZI: 'decks',
    IMPOSTA_COMMANDER: 'user',
    IMPORTA_LISTA: 'clipboard',
    AGGIUNGI_CARTE: 'plus',
    IMPOSTA_BUDGET: 'credits',
    CALCOLA_PROBABILITA: 'repeat',
    TAGGA_CARTE: 'pin',
    VALUTA_CARTE: 'checklist',
    ORDINA_LISTA: 'list',
    SVUOTA_CHAT: 'broom',
    CARTE_MOSTRATE: 'history',
    APRI_RICERCA: 'openTab',
    TOGLI_CARTE: 'trash',
    SPOSTA_CARTE: 'move',
    CAMBIA_TAG: 'pin',
    ALTRO_MAZZO: 'decks',
    TOGLI_COMMANDER: 'user',
    CAMBIA_VISTA: 'eye',
    RINOMINA_MAZZO: 'pencil',
    ESPORTA_MAZZO: 'download',
    ANNULLA_MODIFICA: 'undo',
    DUPLICA_MAZZO: 'duplicate',
    ELIMINA_MAZZO: 'trash',
    APRI_CARTA: 'expand',
    APRI_MAZZO: 'decks',
  };

  // Aprire un'app mostra l'icona di QUELL'app: la griglia resta per le app non censite qui.
  // Chiavi: come l'azione nomina l'app (`app`, `id` o `nome`), in minuscolo.
  const APP = {
    mazzi: 'decks', deck: 'decks', decks: 'decks', board: 'decks',
    editor: 'editor', appunti: 'note', note: 'note',
    cronologia: 'history', history: 'history',
    crediti: 'credits', credits: 'credits',
    trasparenza: 'transparency', transparency: 'transparency',
    download: 'download', downloads: 'download', scaricati: 'download',
    feedback: 'feedback', segnalazioni: 'feedback',
    opzioni: 'options', options: 'options', preferenze: 'options', preferences: 'options',
    home: 'home', redteam: 'redteam',
  };

  const RIPIEGO = 'filoLogo';

  // `azione` è facoltativo: serve dove l'icona dipende dai parametri (oggi solo APRI_APP).
  function nome(type, azione) {
    const k = String(type || '').toUpperCase();
    if (k === 'APRI_APP' && azione && typeof azione === 'object') {
      const app = String(azione.app ?? azione.id ?? azione.nome ?? azione.name ?? '').trim().toLowerCase();
      if (Object.prototype.hasOwnProperty.call(APP, app)) return APP[app];
    }
    return AZIONI[k] || PREVISTE[k] || STATI[k] || MAZZI[k] || RIPIEGO;
  }

  // Stringa SVG pronta per innerHTML: mai input utente, quindi sicura.
  // '' se la libreria delle icone non è caricata su questa pagina.
  function svg(type, size, azione) {
    const I = global.SN_ICONS;
    const fn = I && I[nome(type, azione)];
    return typeof fn === 'function' ? fn(size || 14) : '';
  }

  global.SN_ACTION_ICONS = { AZIONI, PREVISTE, STATI, MAZZI, APP, RIPIEGO, nome, svg };
})(typeof globalThis !== 'undefined' ? globalThis : self);
