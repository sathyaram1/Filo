// Quali azioni riuscite chiudono il turno della chat senza richiamare il modello: una tabella di actionLevels.js, tenuta
// a parte perché la cambia ogni azione nuova.

(function (global) {
  'use strict';

  if (!global.SN_LIVELLI_COMUNI && typeof require === 'function') require('./actionLevelsComuni.js');
  const { traduzioneFatta } = global.SN_LIVELLI_COMUNI;

  // Azioni secche che, riuscite, parlano da sé (#1130): un giro fatto solo di loro chiude il turno senza richiamare il
  // modello. Per ognuna, quando l'esito è riuscito e non lascia niente da dire: un tetto toccato, un costo o un avviso li
  // dice il modello, e lì il giro riparte.
  const fatta = (r) => r.executed === true;
  const senza = (...campi) => (r) => fatta(r) && !campi.some((c) => r.output && r.output[c]);
  const accesaOSpenta = (r) => fatta(r) && !!r.output && typeof r.output.acceso === 'boolean' && !Array.isArray(r.output.elenco);
  const TERMINALI = Object.freeze({
    // Aperto un file dal nome quasi uguale a quello chiesto: il modello deve dire quale (#1905.2).
    // Aperta dietro, la scheda di solito è il primo passo di un lavoro (leggerla, agirci dentro, #575): il modello riparte.
    NAVIGA: senza('richiesto', 'background'),
    TIMER: fatta,
    SVEGLIA: fatta,
    CANCELLA_SVEGLIA: fatta,
    MODIFICA_SVEGLIA: senza('rifiutate'),
    ZOOM_PAGINA: senza('limitato'),
    // Già tradotta, già all'originale o già al lavoro: lo dice il modello, l'utente aveva chiesto altro. Così su una
    // scheda che non è davanti: l'utente non la vede cambiare.
    TRADUCI_PAGINA: (r) => fatta(r) && !!r.output && !r.output.dietro && traduzioneFatta(r.output.traduzione),
    // Un elenco è il primo passo: il modello deve rispondere, o scegliere il nome.
    VOLUME: senza('limitato', 'audio'),
    RIPRENDI_AUDIO: senza('nonPartita'),
    PAUSA_AUDIO: senza('nessuna'),
    MOSTRA_SCHEDA: fatta,
    BLOCCA_SCHEDA: fatta,
    SBLOCCA_SCHEDA: fatta,
    OSSERVA_SCHEDA: fatta,
    RIAPRI_SCHEDA: senza('nonRaggiungibile'),
    SALVA_PER_DOPO: fatta,
    TOGLI_SALVATA: fatta,
    CERCA_IMMAGINE: fatta,
    WIFI: accesaOSpenta,
    BLUETOOTH: accesaOSpenta,
    BATTERIA: (r) => fatta(r) && !!r.output && !r.output.gia && !r.output.letto && (!!r.output.modalita || r.output.luminosita != null || r.output.chiuso === true || !!r.output.sospesa),
    IMPOSTA_PREFERENZA: senza('costoModello', 'avviso', 'modello', 'finiteNelPiu'),
    IMPOSTA_ESTETICA: fatta,
    // Dove sta il file esportato, e che l'importazione aspetta ancora l'utente, li dice il modello (#1268); dopo le
    // password portate qui l'intervista prosegue (#4261).
    PULSANTE_PREFERENZE: senza('muto', 'spento', 'percorso', 'sceltaFile', 'porta'),
    COMANDO_FINESTRA: senza('already', 'fra', 'gia', 'scaricamenti'),
    // L'indicatore e il riquadro parlano da sé; una traccia mancante o una registrazione già in corso le dice il modello.
    REGISTRA_SCHERMO: senza('mancanti', 'giaInCorso'),
    PANNELLO_APP: fatta,
    TIENI_APERTA: fatta,
    NON_TENERE_APERTA: fatta,
    CHIUDI_SCHEDE: senza('restano'),
    STILE_PAGINA: fatta,
    RIPRISTINA_STILE_PAGINA: fatta,
    DIMENTICA_SITO: fatta,
    SALVA_APPUNTO: fatta,
    ANNULLA_CAMBIO: (r) => fatta(r) && !(r.output && Array.isArray(r.output.saltati) && r.output.saltati.length),
    APRI_FILE: fatta,
    // Una cartella dal nome quasi uguale, o più d'una, la nomina il modello.
    APRI_CARTELLA: senza('simile', 'altre'),
    CREA_CARTELLA: senza('gia'),
    // Un altro nome, un file rimasto nel cestino o un nome che ne indicava più d'uno li dice il modello.
    RIMETTI_FILE: (r) => senza('altri')(r) && !(r.output.falliti || []).length && !(r.output.rimessi || []).some((x) => x.cambiato),
    // Il bottone dell'evento lo aziona l'utente: riuscita vuol dire proposto.
    EVENTO_CALENDARIO: (r) => r.kept === true && !!(r.output && r.output.proposta),
  });
  const parlaDaSe = (type, esito) => {
    const t = String(type || '').toUpperCase();
    return !!esito && Object.prototype.hasOwnProperty.call(TERMINALI, t) && TERMINALI[t](esito);
  };

  // Fra quelle, le sole che rispondono a una domanda, perché mettono davanti la cosa cercata: «dov'è la ricevuta?».
  // Le altre cambiano qualcosa e la domanda resta aperta (#2593.1).
  const MOSTRANO = new Set(['APRI_FILE', 'APRI_CARTELLA', 'MOSTRA_SCHEDA', 'RIAPRI_SCHEDA']);
  const mostraLaCosa = (type) => MOSTRANO.has(String(type || '').toUpperCase());

  global.SN_LIVELLI_TURNO = { TERMINALI, parlaDaSe, mostraLaCosa };
})(typeof globalThis !== 'undefined' ? globalThis : self);
