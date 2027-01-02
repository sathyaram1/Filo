// Il riassunto di un turno (dashboard-attivita.js): il verbo di ogni azione, la frase «Ha cercato sul web e…», la durata.

(function (global) {
  'use strict';

  // «Ha cercato sul web, impostato una sveglia e letto un documento»: il
  // riassunto delle azioni, nell'ordine in cui sono avvenute, con i doppioni
  // contati. Senza azioni resta il solo ragionamento.
  const ACTIVITY_VERBS = {
    // Un'azione fermata perché avrebbe portato fuori un segreto (#810): si vede anche a blocco chiuso.
    FERMATA: (n) => (n > 1 ? `fermato ${n} azioni` : 'fermato un\'azione'),
    CERCA_WEB: (n) => (n > 1 ? `cercato sul web ${n} volte` : 'cercato sul web'),
    IMMAGINI_WEB: (n) => (n > 1 ? `cercato immagini ${n} volte` : 'cercato immagini'),
    GENERA_IMMAGINE: (n) => (n > 1 ? `disegnato ${n} immagini` : 'disegnato un\'immagine'),
    CERCA_FOTO: () => 'cercato fra le tue foto',
    CAROSELLO: () => 'sistemato il carosello dello sfondo',
    CERCA_CHAT: (n) => (n > 1 ? `cercato nel filo ${n} volte` : 'cercato nel filo'),
    ESPANDI_FILO: (n) => (n > 1 ? `riletto il filo ${n} volte` : 'riletto il filo'),
    LEGGI_ESITO: (n) => (n > 1 ? `letto il seguito di ${n} esiti lunghi` : 'letto il seguito di un esito lungo'),
    RICORDO_FILO: () => 'ripescato un ricordo dal filo',
    LEGGI_DOCUMENTO: (n) => (n > 1 ? `letto ${n} documenti` : 'letto un documento'),
    LEGGI_PAGINA: (n) => (n > 1 ? `letto ${n} pagine` : 'letto una pagina'),
    ELEMENTI_PAGINA: (n) => (n > 1 ? `guardato una pagina ${n} volte` : 'guardato una pagina'),
    CLICCA: (n) => (n > 1 ? `fatto ${n} clic nella pagina` : 'cliccato nella pagina'),
    SCRIVI_NELLA_PAGINA: (n) => (n > 1 ? `scritto in ${n} campi` : 'scritto in un campo'),
    TRASCRIVI_MEDIA: (n) => (n > 1 ? `trascritto ${n} audio` : 'trascritto un audio'),
    RITAGLIA_VIDEO: (n) => (n > 1 ? `tagliato clip da ${n} video` : 'tagliato delle clip'),
    COMANDA_VIDEO: (n) => (n > 1 ? `dato ${n} comandi al video` : 'comandato il video'),
    VEDI_SCHERMO: (n) => (n > 1 ? `guardato lo schermo ${n} volte` : 'guardato lo schermo'),
    LEGGI_COMPUTER: () => 'letto lo stato di adesso',
    USA_COMPUTER: (n) => (n > 1 ? `fatto ${n} gesti in altre applicazioni` : 'usato un\'altra applicazione'),
    CERCA_DOCUMENTI: (n) => (n > 1 ? `cercato fra i tuoi documenti ${n} volte` : 'cercato fra i tuoi documenti'),
    CERCA_SALVATE: (n) => (n > 1 ? `cercato fra le pagine salvate ${n} volte` : 'cercato fra le pagine salvate'),
    APRI_SALVATA: (n) => (n > 1 ? `aperto ${n} pagine salvate` : 'aperto una pagina salvata'),
    TOGLI_SALVATA: (n) => (n > 1 ? `cambiato ${n} volte «Aperti per dopo»` : 'cambiato «Aperti per dopo»'),
    SCHEDE_CHIUSE: (n) => (n > 1 ? `cercato fra le schede chiuse ${n} volte` : 'cercato fra le schede chiuse'),
    RIAPRI_SCHEDA: (n) => (n > 1 ? `riaperto ${n} schede chiuse` : 'riaperto una scheda chiusa'),
    RIPRENDI_AUDIO: () => 'fatto ripartire la musica',
    PAUSA_AUDIO: () => 'messo in pausa la musica',
    MOSTRA_SCHEDA: () => 'portato su una scheda',
    BLOCCA_SCHEDA: (n) => (n > 1 ? `bloccato ${n} schede` : 'bloccato una scheda'),
    SBLOCCA_SCHEDA: (n) => (n > 1 ? `sbloccato ${n} schede` : 'sbloccato una scheda'),
    OSSERVA_SCHEDA: () => 'cambiato l\'osservazione di una scheda',
    SALVA_PER_DOPO: (n) => (n > 1 ? `salvato ${n} pagine per dopo` : 'salvato una pagina per dopo'),
    CERCA_IMMAGINE: (n) => (n > 1 ? `cercato ${n} immagini` : 'cercato un\'immagine'),
    RINOMINA_FILE: () => 'dato un nome ai file',
    ELIMINA_FILE: () => 'tolto dei file',
    RIMETTI_FILE: () => 'rimesso dei file al loro posto',
    SPOSTA_FILE: () => 'spostato dei file',
    CREA_CARTELLA: (n) => (n > 1 ? `creato ${n} cartelle` : 'creato una cartella'),
    APRI_CARTELLA: () => 'aperto una cartella',
    LEGGI_FILE: (n) => (n > 1 ? `letto ${n} file` : 'letto un file'),
    LEGGI_TRASPARENZA: () => 'riletto la trasparenza',
    CAPACITA_DETTAGLIO: () => 'verificato cosa sa fare',
    LEGGI_IMPOSTAZIONI: () => 'letto le impostazioni',
    LEGGI_GESTIONE: () => 'letto le impostazioni di Gestione',
    IMPOSTA_GESTIONE: (n) => (n > 1 ? `cambiato ${n} impostazioni di Gestione` : 'cambiato un\'impostazione di Gestione'),
    APP_GESTIONE: () => 'lavorato alle app di Gestione',
    TOGLI_PERMESSO_SITO: () => 'tolto un permesso a un sito',
    POSTA_MEMORIA: () => 'guardato la memoria della posta',
    POSTA_VECCHIE: () => 'cominciato a leggere le mail più vecchie',
    POSTA_ELENCO: () => 'letto la posta in arrivo',
    POSTA_CERCA: (n) => (n > 1 ? `cercato nella posta ${n} volte` : 'cercato nella posta'),
    POSTA_LEGGI: (n) => (n > 1 ? `letto ${n} mail` : 'letto una mail'),
    POSTA_BOZZA: (n) => (n > 1 ? `preparato ${n} bozze` : 'preparato una bozza'),
    SEGNA_FIDATO: () => 'segnato un fidato',
    TOGLI_FIDATO: () => 'tolto un fidato',
    ELENCA_FIDATI: () => 'riletto i fidati',
    TIMER: (n) => (n > 1 ? `avviato ${n} timer` : 'avviato un timer'),
    SVEGLIA: (n) => (n > 1 ? `impostato ${n} sveglie` : 'impostato una sveglia'),
    CANCELLA_SVEGLIA: () => 'cancellato una sveglia',
    MODIFICA_SVEGLIA: () => 'spostato una sveglia',
    COMPITO_RICORRENTE: () => 'lavorato sui compiti ricorrenti',
    SALUTE_COMPUTER: () => 'lavorato sulla salute del computer',
    RIAVVIO_PC: () => 'guardato il riavvio del PC',
    EVENTO_CALENDARIO: (n) => (n > 1 ? `aggiunto ${n} eventi al calendario` : 'aggiunto un evento al calendario'),
    ESEGUI_COMANDO: (n) => (n > 1 ? `eseguito ${n} comandi` : 'eseguito un comando'),
    IMPOSTA_PREFERENZA: (n) => (n > 1 ? `cambiato ${n} impostazioni` : 'cambiato un\'impostazione'),
    PARTENZA_PER_TUTTI: (n) => (n > 1 ? `cambiato ${n} partenze per tutti` : 'cambiato una partenza per tutti'),
    IMPOSTA_ESTETICA: (n) => (n > 1 ? `cambiato ${n} dettagli dell'aspetto` : 'cambiato l\'aspetto'),
    ANNULLA_CAMBIO: (n) => (n > 1 ? `rimesso com'era ${n} cambi` : 'rimesso com\'era un cambio'),
    SALVA_APPUNTO: (n) => (n > 1 ? `salvato ${n} appunti` : 'salvato un appunto'),
    SALVA_LEZIONE: (n) => (n > 1 ? `memorizzato ${n} cose` : 'memorizzato una cosa'),
    DIMENTICA: (n) => (n > 1 ? `dimenticato ${n} cose` : 'dimenticato una cosa'),
    TOGLI_CHAT: (n) => (n > 1 ? `tolto ${n} conversazioni` : 'tolto una conversazione'),
    RIMETTI_CHAT: (n) => (n > 1 ? `rimesso ${n} conversazioni nel filo` : 'rimesso una conversazione nel filo'),
    TOGLI_APPUNTI: () => 'tolto qualcosa dalla cronologia degli appunti',
    RIMETTI_APPUNTI: () => 'rimesso qualcosa nella cronologia degli appunti',
    VAI_ALLA_CHAT: (n) => (n > 1 ? `aperto ${n} conversazioni nel filo` : 'aperto una conversazione nel filo'),
    CORREGGI_MEMORIA: (n) => (n > 1 ? `corretto ${n} cose` : 'corretto una cosa'),
    LEGGI_MEMORIA: () => 'riletto la memoria',
    CANCELLA_MEMORIA: () => 'cancellato la memoria',
    NAVIGA: (n) => (n > 1 ? `aperto ${n} pagine` : 'aperto una pagina'),
    ONBOARDING: () => 'proseguito con l\'accoglienza',
    PROXY_TAB: () => 'aperto la scheda da un altro paese',
    RIMUOVI_PROXY: () => 'riportato la scheda in Italia',
    RIMUOVI_PROXY_TUTTE: () => 'riportato le schede in Italia',
    REGOLA_PROXY_DOMINIO: () => 'salvato una regola sul paese',
    RIMUOVI_REGOLA_PROXY: () => 'tolto una regola sul paese',
    TIENI_APERTA: () => 'salvato un sito da tenere aperto',
    NON_TENERE_APERTA: () => 'tolto un sito da tenere aperto',
    STILE_PAGINA: () => 'cambiato l\'aspetto della pagina',
    RIPRISTINA_STILE_PAGINA: () => 'rimesso la pagina com\'era',
    DIMENTICA_SITO: () => 'dimenticato un sito',
    COMANDO_FINESTRA: () => 'azionato un comando della finestra',
    ACCOUNT: () => 'sistemato l\'accesso',
    SPOSTA_ICONA: () => 'spostato un\'icona',
    PANNELLO_APP: () => 'sistemato il pannello degli strumenti',
    INSTALLA_AGGIORNAMENTO: () => 'chiesto la versione nuova di Filo',
    PULSANTE_PREFERENZE: () => 'usato un pulsante delle Preferenze',
    CARTA_HOME: (n) => (n > 1 ? `sistemato ${n} carte della home` : 'sistemato una carta della home'),
    BARRA_SITI: () => 'sistemato i collegamenti della home',
    CANCELLA_PAGINE: () => 'cancellato pagine visitate',
    SVUOTA_CACHE: () => 'svuotato la cache',
    ZOOM_PAGINA: () => 'cambiato lo zoom',
    TRADUCI_PAGINA: () => 'comandato la traduzione della pagina',
    VOLUME: () => 'cambiato il volume',
    BLUETOOTH: () => 'comandato il Bluetooth',
    WIFI: () => 'comandato il Wi-Fi',
    BATTERIA: () => 'controllato la batteria',
    ORDINA_DESKTOP: (n) => (n > 1 ? `sistemato le icone del desktop ${n} volte` : 'sistemato le icone del desktop'),
    BLOCCA_PC: () => 'bloccato il computer',
    PROGRAMMA_PREDEFINITO: () => 'aperto le App predefinite',
    REGISTRA_SCHERMO: (n) => (n > 1 ? `registrato lo schermo ${n} volte` : 'registrato lo schermo'),
    INVIA_FEEDBACK: () => 'preparato una segnalazione',
    RITIRA_FEEDBACK: (n) => (n > 1 ? `ritirato ${n} segnalazioni` : 'ritirato una segnalazione'),
    ELENCO_SEGNALAZIONI: () => 'guardato le tue segnalazioni',
    PULISCI_TAB: () => 'riordinato le schede',
    CHIUDI_SCHEDE: (n) => (n > 1 ? `chiuso schede ${n} volte` : 'chiuso delle schede'),
    CANCELLA_ARCHIVIO: () => 'eliminato schede dall\'archivio',
  };
  // Le azioni che Filo propone e l'utente finisce col bottone: finché il click non arriva il riassunto dice la
  // proposta; dopo (e nell'archivio, che le tiene solo fatte) vale il verbo di sempre.
  const ACTIVITY_VERBS_PROPOSTI = {
    EVENTO_CALENDARIO: (n) => (n > 1 ? `proposto ${n} eventi` : 'proposto un evento'),
  };
  // `voci`: le azioni del turno col loro esito, o i soli nomi di una chat
  // archiviata (che tiene solo ciò che è successo). Un esito che non si può
  // vantare — conferma mai data, tentativo fallito — non entra nel riassunto.
  // `hasReasoning`: il modello ha davvero ragionato. Senza, un blocco che
  // contiene solo una frase intermedia non può intitolarsi «Ragionamento».
  // `verbi`: quelli delle azioni di un'altra chat che usa questo blocco (i Mazzi, #1372), accanto a quelli di Filo.
  function summarizeActivity(voci, hasReasoning = true, verbi = null) {
    const E = global.SN_ESITO;
    const counts = new Map();
    for (const v of E.voci(voci)) {
      if (!E.conta(v.esito)) continue;
      const c = counts.get(v.type) || { proposte: 0, altre: 0 };
      if (v.esito === E.PROPOSTO && ACTIVITY_VERBS_PROPOSTI[v.type]) c.proposte += 1;
      else c.altre += 1;
      counts.set(v.type, c);
    }
    const parts = [];
    for (const [t, c] of counts) {
      if (c.proposte) parts.push(ACTIVITY_VERBS_PROPOSTI[t](c.proposte));
      const verbo = (verbi && verbi[t]) || ACTIVITY_VERBS[t];
      if (c.altre && verbo) parts.push(verbo(c.altre));
    }
    if (!parts.length) return hasReasoning ? 'Ragionamento' : 'Come ha lavorato';
    const ultima = parts[parts.length - 1];
    const e = /^e/i.test(ultima) ? 'ed' : 'e';
    const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} ${e} ${ultima}` : parts[0];
    return `Ha ${list}`;
  }
  function fmtActivityDuration(ms) {
    const s = Math.max(1, Math.round(ms / 1000));
    const m = Math.floor(s / 60);
    if (!m) return `${s} s`;
    return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
  }

  global.SN_DASH_ATT_VERBI = { summarizeActivity, fmtActivityDuration };
})(typeof globalThis !== 'undefined' ? globalThis : window);
