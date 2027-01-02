// Il filo dell'attesa (#578): il filo che corre a sinistra del blocco di attività, i suoi nodi e il gomitolo.
// Disegna e intitola, non decide: cosa succede lo dice il blocco (dashboard-attivita-blocco.js). Niente DOM al caricamento.
// Regole e racconto: patterns/il-filo-dell-attesa.md; titoli provati in tests/unit/filoAttesa.test.mjs.
(function (global) {
  'use strict';

  // ===== Titoli dei nodi =====
  // Calcolati, mai generati: [una azione, più azioni dello stesso tipo, nome breve quando i tipi sono diversi].
  const NUMERI = ['zero', 'una', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove', 'dieci'];
  const n = (k) => (k < NUMERI.length ? NUMERI[k] : String(k));
  const TITOLI = {
    CERCA_WEB: ['Cercato sul web', (k) => `Fatte ${n(k)} ricerche sul web`, 'ricerca'],
    IMMAGINI_WEB: ['Cercate immagini', (k) => `Fatte ${n(k)} ricerche di immagini`, 'immagini'],
    GENERA_IMMAGINE: ['Disegnata un\'immagine', (k) => `Disegnate ${n(k)} immagini`, 'disegno'],
    CERCA_FOTO: ['Cercato fra le tue foto', (k) => `Cercato fra le tue foto ${n(k)} volte`, 'foto'],
    CAROSELLO: ['Sistemato il carosello dello sfondo', (k) => `Sistemato il carosello dello sfondo ${n(k)} volte`, 'carosello'],
    CERCA_CHAT: ['Cercato nel filo', (k) => `Fatte ${n(k)} ricerche nel filo`, 'filo'],
    ESPANDI_FILO: ['Riletto il filo', (k) => `Riletto ${n(k)} volte il filo`, 'filo'],
    LEGGI_ESITO: ['Letto il seguito di un esito', (k) => `Letti ${n(k)} seguiti di esiti lunghi`, 'filo'],
    RICORDO_FILO: ['Ricordato dal filo', (k) => `Ricordati ${n(k)} pezzi del filo`, 'ricordo'],
    LEGGI_FILE: ['Letto un file', (k) => `Letti ${n(k)} file`, 'file'],
    LEGGI_DOCUMENTO: ['Letto un documento', (k) => `Letti ${n(k)} documenti`, 'documento'],
    LEGGI_PAGINA: ['Letta una pagina', (k) => `Lette ${n(k)} pagine`, 'pagina web'],
    ELEMENTI_PAGINA: ['Guardata una pagina', (k) => `Guardata una pagina ${n(k)} volte`, 'pagina web'],
    CLICCA: ['Cliccato nella pagina', (k) => `Fatti ${n(k)} clic nella pagina`, 'clic'],
    SCRIVI_NELLA_PAGINA: ['Scritto in un campo', (k) => `Scritto in ${n(k)} campi`, 'campo'],
    TRASCRIVI_MEDIA: ['Trascritto un audio', (k) => `Trascritti ${n(k)} audio`, 'audio'],
    RITAGLIA_VIDEO: ['Tagliate delle clip', (k) => `Tagliate clip da ${n(k)} video`, 'clip'],
    COMANDA_VIDEO: ['Comandato il video', (k) => `Dati ${n(k)} comandi al video`, 'video'],
    VEDI_SCHERMO: ['Guardato lo schermo', (k) => `Guardato lo schermo ${n(k)} volte`, 'schermo'],
    LEGGI_COMPUTER: ['Letto lo stato di adesso', (k) => `Letto lo stato di adesso ${n(k)} volte`, 'stato'],
    USA_COMPUTER: ['Usata un\'altra applicazione', (k) => `Fatti ${n(k)} gesti in altre applicazioni`, 'gesto'],
    CERCA_DOCUMENTI: ['Cercato fra i documenti', (k) => `Fatte ${n(k)} ricerche fra i documenti`, 'documenti'],
    CERCA_SALVATE: ['Cercato fra le pagine salvate', (k) => `Fatte ${n(k)} ricerche fra le pagine salvate`, 'pagine salvate'],
    APRI_SALVATA: ['Aperta una pagina salvata', (k) => `Aperte ${n(k)} pagine salvate`, 'pagina salvata'],
    TOGLI_SALVATA: ['Cambiata «Aperti per dopo»', (k) => `Cambiata ${n(k)} volte «Aperti per dopo»`, 'pagina salvata'],
    SCHEDE_CHIUSE: ['Cercato fra le schede chiuse', (k) => `Fatte ${n(k)} ricerche fra le schede chiuse`, 'schede chiuse'],
    RIAPRI_SCHEDA: ['Riaperta una scheda chiusa', (k) => `Riaperte ${n(k)} schede chiuse`, 'scheda chiusa'],
    RIPRENDI_AUDIO: ['Fatta ripartire la musica', (k) => `Fatta ripartire la musica ${n(k)} volte`, 'musica'],
    PAUSA_AUDIO: ['Messa in pausa la musica', (k) => `Messa in pausa la musica ${n(k)} volte`, 'musica'],
    MOSTRA_SCHEDA: ['Portato su una scheda', (k) => `Portato su una scheda ${n(k)} volte`, 'scheda'],
    BLOCCA_SCHEDA: ['Bloccata una scheda', (k) => `Bloccate ${n(k)} schede`, 'scheda bloccata'],
    SBLOCCA_SCHEDA: ['Sbloccata una scheda', (k) => `Sbloccate ${n(k)} schede`, 'scheda sbloccata'],
    OSSERVA_SCHEDA: ['Osservazione di una scheda', (k) => `Osservazione di ${n(k)} schede`, 'osservazione'],
    SALVA_PER_DOPO: ['Salvata una pagina per dopo', (k) => `Salvate ${n(k)} pagine per dopo`, 'pagina salvata'],
    CERCA_IMMAGINE: ['Cercata un\'immagine', (k) => `Cercate ${n(k)} immagini`, 'immagine'],
    LEGGI_TRASPARENZA: ['Riletta la trasparenza', (k) => `Rilette ${n(k)} pagine di trasparenza`, 'trasparenza'],
    LEGGI_IMPOSTAZIONI: ['Lette le impostazioni', (k) => `Lette le impostazioni ${n(k)} volte`, 'impostazioni'],
    LEGGI_GESTIONE: ['Lette le impostazioni di Gestione', (k) => `Lette le impostazioni di Gestione ${n(k)} volte`, 'Gestione'],
    IMPOSTA_GESTIONE: ['Cambiata un\'impostazione di Gestione', (k) => `Cambiate ${n(k)} impostazioni di Gestione`, 'Gestione'],
    APP_GESTIONE: ['Un\'app di Gestione', (k) => `App di Gestione, ${n(k)} volte`, 'Gestione'],
    CAPACITA_DETTAGLIO: ['Verificato cosa so fare', (k) => `Verificato cosa so fare ${n(k)} volte`, 'capacità'],
    NAVIGA: ['Aperta una pagina', (k) => `Aperte ${n(k)} pagine`, 'pagina'],
    APRI_FILE: ['Mostrato un file', (k) => `Mostrati ${n(k)} file`, 'file'],
    RINOMINA_FILE: ['Dato un nome ai file', (k) => `Dato un nome ai file ${n(k)} volte`, 'nomi dei file'],
    ELIMINA_FILE: ['Tolti dei file', (k) => `Tolti dei file ${n(k)} volte`, 'file tolti'],
    RIMETTI_FILE: ['Rimessi dei file', (k) => `Rimessi dei file ${n(k)} volte`, 'file rimessi'],
    SPOSTA_FILE: ['Spostati dei file', (k) => `Spostati dei file ${n(k)} volte`, 'file spostati'],
    CREA_CARTELLA: ['Creata una cartella', (k) => `Create ${n(k)} cartelle`, 'cartelle'],
    APRI_CARTELLA: ['Aperta una cartella', (k) => `Aperte ${n(k)} cartelle`, 'cartelle'],
    TIMER: ['Avviato un timer', (k) => `Avviati ${n(k)} timer`, 'timer'],
    SVEGLIA: ['Messa una sveglia', (k) => `Messe ${n(k)} sveglie`, 'sveglia'],
    CANCELLA_SVEGLIA: ['Tolta una sveglia', (k) => `Tolte ${n(k)} sveglie`, 'sveglia'],
    MODIFICA_SVEGLIA: ['Spostata una sveglia', (k) => `Spostate ${n(k)} sveglie`, 'sveglia'],
    COMPITO_RICORRENTE: ['Un compito ricorrente', (k) => `${n(k)} compiti ricorrenti`, 'compito'],
    SALUTE_COMPUTER: ['Guardato il computer', (k) => `Guardato il computer ${n(k)} volte`, 'salute del computer'],
    RIAVVIO_PC: ['Guardato il riavvio del PC', (k) => `Guardato il riavvio del PC ${n(k)} volte`, 'riavvio'],
    EVENTO_CALENDARIO: ['Creato un evento', (k) => `Creati ${n(k)} eventi`, 'evento'],
    SALVA_APPUNTO: ['Scritto un appunto', (k) => `Scritti ${n(k)} appunti`, 'appunto'],
    SALVA_LEZIONE: ['Memorizzata una cosa', (k) => `Memorizzate ${n(k)} cose`, 'memoria'],
    DIMENTICA: ['Dimenticata una cosa', (k) => `Dimenticate ${n(k)} cose`, 'memoria'],
    TOGLI_CHAT: ['Tolta una conversazione', (k) => `Tolte ${n(k)} conversazioni`, 'conversazione'],
    RIMETTI_CHAT: ['Rimessa una conversazione', (k) => `Rimesse ${n(k)} conversazioni`, 'conversazione'],
    TOGLI_APPUNTI: ['Tolto qualcosa dagli appunti', (k) => `Tolto qualcosa dagli appunti ${n(k)} volte`, 'appunti copiati'],
    RIMETTI_APPUNTI: ['Rimesso qualcosa negli appunti', (k) => `Rimesso qualcosa negli appunti ${n(k)} volte`, 'appunti copiati'],
    VAI_ALLA_CHAT: ['Aperta una conversazione nel filo', (k) => `Aperte ${n(k)} conversazioni nel filo`, 'conversazione'],
    CORREGGI_MEMORIA: ['Corretta una cosa', (k) => `Corrette ${n(k)} cose`, 'memoria'],
    LEGGI_MEMORIA: ['Riletta la memoria', (k) => `Riletta la memoria ${n(k)} volte`, 'memoria'],
    CANCELLA_MEMORIA: ['Cancellata la memoria', (k) => `Cancellata la memoria ${n(k)} volte`, 'memoria'],
    CANCELLA_PAGINE: ['Cancellate pagine visitate', (k) => `Cancellate pagine visitate ${n(k)} volte`, 'pagine visitate'],
    SVUOTA_CACHE: ['Svuotata la cache', (k) => `Svuotata la cache ${n(k)} volte`, 'cache'],
    IMPOSTA_PREFERENZA: ['Cambiata un\'impostazione', (k) => `Cambiate ${n(k)} impostazioni`, 'impostazione'],
    PARTENZA_PER_TUTTI: ['Cambiata una partenza per tutti', (k) => `Cambiate ${n(k)} partenze per tutti`, 'impostazione'],
    IMPOSTA_ESTETICA: ['Cambiato l\'aspetto', (k) => `Cambiati ${n(k)} dettagli dell'aspetto`, 'aspetto'],
    ANNULLA_CAMBIO: ['Rimesso com\'era', (k) => `Rimessi com'erano ${n(k)} cambi`, 'annullo'],
    TOGLI_PERMESSO_SITO: ['Tolto un permesso', (k) => `Tolti ${n(k)} permessi`, 'permesso'],
    POSTA_MEMORIA: ['Guardata la memoria della posta', (k) => `Guardata la memoria della posta ${n(k)} volte`, 'posta'],
    POSTA_VECCHIE: ['Avviata la lettura delle mail più vecchie', (k) => `Avviata ${n(k)} volte la lettura delle mail più vecchie`, 'posta'],
    POSTA_ELENCO: ['Letta la posta in arrivo', (k) => `Letta la posta in arrivo ${n(k)} volte`, 'posta'],
    POSTA_CERCA: ['Cercato nella posta', (k) => `Fatte ${n(k)} ricerche nella posta`, 'posta'],
    POSTA_LEGGI: ['Letta una mail', (k) => `Lette ${n(k)} mail`, 'mail'],
    POSTA_BOZZA: ['Preparata una bozza', (k) => `Preparate ${n(k)} bozze`, 'bozza'],
    SEGNA_FIDATO: ['Segnato un fidato', (k) => `Segnati ${n(k)} fidati`, 'fidati'],
    TOGLI_FIDATO: ['Tolto un fidato', (k) => `Tolti ${n(k)} fidati`, 'fidati'],
    ELENCA_FIDATI: ['Riletti i fidati', (k) => `Riletti i fidati ${n(k)} volte`, 'fidati'],
    ESEGUI_COMANDO: ['Eseguito un comando', (k) => `Eseguiti ${n(k)} comandi`, 'comando'],
    PULISCI_TAB: ['Riordinate le schede', (k) => `Riordinate le schede ${n(k)} volte`, 'schede'],
    CHIUDI_SCHEDE: ['Chiuse delle schede', (k) => `Chiuse schede ${n(k)} volte`, 'schede'],
    CANCELLA_ARCHIVIO: ['Eliminate schede dall\'archivio', (k) => `Eliminate schede dall'archivio ${n(k)} volte`, 'archivio'],
    INVIA_FEEDBACK: ['Preparata una segnalazione', (k) => `Preparate ${n(k)} segnalazioni`, 'segnalazione'],
    RITIRA_FEEDBACK: ['Ritirata una segnalazione', (k) => `Ritirate ${n(k)} segnalazioni`, 'segnalazione ritirata'],
    ELENCO_SEGNALAZIONI: ['Guardate le tue segnalazioni', (k) => `Guardate le tue segnalazioni ${n(k)} volte`, 'segnalazioni'],
    ONBOARDING: ['Proseguita l\'accoglienza', (k) => `Proseguita l'accoglienza ${n(k)} volte`, 'accoglienza'],
    PROXY_TAB: ['Aperta la scheda da un altro paese', (k) => `Aperte ${n(k)} schede da un altro paese`, 'paese'],
    RIMUOVI_PROXY: ['Riportata la scheda in Italia', (k) => `Riportate ${n(k)} schede in Italia`, 'paese'],
    RIMUOVI_PROXY_TUTTE: ['Riportate le schede in Italia', (k) => `Riportate le schede in Italia ${n(k)} volte`, 'paese'],
    REGOLA_PROXY_DOMINIO: ['Salvata una regola sul paese', (k) => `Salvate ${n(k)} regole sul paese`, 'regola'],
    RIMUOVI_REGOLA_PROXY: ['Tolta una regola sul paese', (k) => `Tolte ${n(k)} regole sul paese`, 'regola'],
    TIENI_APERTA: ['Salvato un sito da tenere aperto', (k) => `Salvati ${n(k)} siti da tenere aperti`, 'siti aperti'],
    NON_TENERE_APERTA: ['Tolto un sito da tenere aperto', (k) => `Tolti ${n(k)} siti da tenere aperti`, 'siti aperti'],
    COMANDO_FINESTRA: ['Azionata la finestra', (k) => `Azionata la finestra ${n(k)} volte`, 'finestra'],
    ACCOUNT: ['Sistemato l\'accesso', (k) => `Sistemato l'accesso ${n(k)} volte`, 'accesso'],
    CARTA_HOME: ['Sistemata una carta della home', (k) => `Sistemate ${n(k)} carte della home`, 'carta'],
    BARRA_SITI: ['Sistemati i collegamenti della home', (k) => `Sistemati i collegamenti della home ${n(k)} volte`, 'collegamenti'],
    SPOSTA_ICONA: ['Spostata un\'icona', (k) => `Spostate ${n(k)} icone`, 'icona'],
    PANNELLO_APP: ['Sistemato il pannello degli strumenti', (k) => `Sistemato il pannello degli strumenti ${n(k)} volte`, 'pannello'],
    STILE_PAGINA: ['Cambiato l\'aspetto della pagina', (k) => `Cambiato l'aspetto della pagina ${n(k)} volte`, 'aspetto della pagina'],
    RIPRISTINA_STILE_PAGINA: ['Rimessa la pagina com\'era', (k) => `Rimesse ${n(k)} pagine com'erano`, 'aspetto della pagina'],
    DIMENTICA_SITO: ['Dimenticato un sito', (k) => `Dimenticati ${n(k)} siti`, 'cookie'],
    ZOOM_PAGINA: ['Cambiato lo zoom', (k) => `Cambiato lo zoom ${n(k)} volte`, 'zoom'],
    TRADUCI_PAGINA: ['Comandata la traduzione della pagina', (k) => `Comandata la traduzione della pagina ${n(k)} volte`, 'traduzione'],
    VOLUME: ['Cambiato il volume', (k) => `Cambiato il volume ${n(k)} volte`, 'volume'],
    BLUETOOTH: ['Comandato il Bluetooth', (k) => `Comandato il Bluetooth ${n(k)} volte`, 'Bluetooth'],
    WIFI: ['Comandato il Wi-Fi', (k) => `Comandato il Wi-Fi ${n(k)} volte`, 'Wi-Fi'],
    BATTERIA: ['Controllata la batteria', (k) => `Controllata la batteria ${n(k)} volte`, 'batteria'],
    ORDINA_DESKTOP: ['Sistemate le icone del desktop', (k) => `Sistemate le icone del desktop ${n(k)} volte`, 'desktop'],
    BLOCCA_PC: ['Bloccato il computer', (k) => `Bloccato il computer ${n(k)} volte`, 'computer'],
    PROGRAMMA_PREDEFINITO: ['Aperte le App predefinite', (k) => `Aperte le App predefinite ${n(k)} volte`, 'computer'],
    REGISTRA_SCHERMO: ['Registrato lo schermo', (k) => `Registrato lo schermo ${n(k)} volte`, 'schermo'],
    PULSANTE_PREFERENZE: ['Usato un pulsante delle Preferenze', (k) => `Usati ${n(k)} pulsanti delle Preferenze`, 'Preferenze'],
    INSTALLA_AGGIORNAMENTO: ['Avviato l\'aggiornamento', (k) => `Avviato l'aggiornamento ${n(k)} volte`, 'aggiornamento'],
    // Gli strumenti della chat dei Mazzi (#1372): src/main/services/chatDeiMazziStrumenti.js.
    CERCA_CARTE: ['Cercate carte', (k) => `Fatte ${n(k)} ricerche di carte`, 'ricerca di carte'],
    CARTE_DEI_MAZZI: ['Scelte carte dagli altri mazzi', (k) => `Scelte carte dagli altri mazzi ${n(k)} volte`, 'altri mazzi'],
    IMPOSTA_COMMANDER: ['Impostato il commander', (k) => `Impostato il commander ${n(k)} volte`, 'commander'],
    IMPORTA_LISTA: ['Riconosciuta una lista', (k) => `Riconosciute ${n(k)} liste`, 'lista'],
    AGGIUNGI_CARTE: ['Aggiunte carte al mazzo', (k) => `Aggiunte carte al mazzo ${n(k)} volte`, 'aggiunte'],
    IMPOSTA_BUDGET: ['Cambiato il budget', (k) => `Cambiato il budget ${n(k)} volte`, 'budget'],
    CALCOLA_PROBABILITA: ['Calcolata una probabilità', (k) => `Calcolate ${n(k)} probabilità`, 'probabilità'],
    TAGGA_CARTE: ['Taggate le carte', (k) => `Taggate le carte ${n(k)} volte`, 'tag'],
    VALUTA_CARTE: ['Valutate le carte', (k) => `Valutate le carte ${n(k)} volte`, 'pareri'],
    ORDINA_LISTA: ['Riordinata la lista', (k) => `Riordinata la lista ${n(k)} volte`, 'ordine'],
    SVUOTA_CHAT: ['Chiesto di svuotare la chat', (k) => `Chiesto ${n(k)} volte di svuotare la chat`, 'chat'],
    CARTE_MOSTRATE: ['Riletta una lista', (k) => `Rilette ${n(k)} liste`, 'liste'],
    APRI_RICERCA: ['Aperta una ricerca su Scryfall', (k) => `Aperte ${n(k)} ricerche su Scryfall`, 'Scryfall'],
    TOGLI_CARTE: ['Tolte carte dal mazzo', (k) => `Tolte carte dal mazzo ${n(k)} volte`, 'carte tolte'],
    SPOSTA_CARTE: ['Spostate carte di gruppo', (k) => `Spostate carte di gruppo ${n(k)} volte`, 'gruppi'],
    CAMBIA_TAG: ['Cambiati i tag', (k) => `Cambiati i tag ${n(k)} volte`, 'tag'],
    ALTRO_MAZZO: ['Portate carte in un altro mazzo', (k) => `Portate carte in un altro mazzo ${n(k)} volte`, 'altri mazzi'],
    TOGLI_COMMANDER: ['Tolto il commander', (k) => `Tolto il commander ${n(k)} volte`, 'commander'],
    CAMBIA_VISTA: ['Cambiata la vista', (k) => `Cambiata la vista ${n(k)} volte`, 'vista'],
    RINOMINA_MAZZO: ['Rinominato il mazzo', (k) => `Rinominato il mazzo ${n(k)} volte`, 'nome del mazzo'],
    ESPORTA_MAZZO: ['Esportato il mazzo', (k) => `Esportati ${n(k)} mazzi`, 'esportazione'],
    ANNULLA_MODIFICA: ['Annullata una modifica', (k) => `Annullate modifiche ${n(k)} volte`, 'annulli'],
    DUPLICA_MAZZO: ['Duplicato il mazzo', (k) => `Duplicati ${n(k)} mazzi`, 'copia del mazzo'],
    ELIMINA_MAZZO: ['Chiesto di eliminare il mazzo', (k) => `Chiesto ${n(k)} volte di eliminare un mazzo`, 'eliminazione'],
    APRI_CARTA: ['Mostrata una carta', (k) => `Mostrate ${n(k)} carte`, 'carta'],
    APRI_MAZZO: ['Aperto un mazzo', (k) => `Aperti ${n(k)} mazzi`, 'mazzo'],
  };
  const MAX_DETTAGLI = 3;

  const pulisci = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim();

  // Ogni voce è una riga a pezzi (#2648): una frase tutta di Filo è un pezzo solo, un testo non suo resta un pezzo suo
  // anche nel titolo, mai cucito nelle sue parole. Una strada sola per i due casi; la frase piatta la ricompone SN_ESITO.
  const riquadro = (p) => !!p && typeof p === 'object' && typeof p.citazione === 'string';
  const piatto = (p) => global.SN_ESITO.piatto(p);
  function pulite(parti) {
    const out = [];
    for (const p of parti) {
      if (typeof p === 'string') {
        if (typeof out[out.length - 1] === 'string') out[out.length - 1] += p; else out.push(p);
      } else if (riquadro(p) && pulisci(p.citazione)) out.push({ ...p, citazione: pulisci(p.citazione) });
    }
    const s = out.map((p) => (typeof p === 'string' ? p.replace(/\s+/g, ' ') : p));
    if (typeof s[0] === 'string') s[0] = s[0].trimStart();
    if (typeof s[s.length - 1] === 'string') s[s.length - 1] = s[s.length - 1].trimEnd();
    return s.filter((p) => p !== '');
  }
  const parti = (x) => pulite(Array.isArray(x.parti) && x.parti.some(riquadro) ? x.parti : [String(x.testo == null ? '' : x.testo)]);
  // «Timer avviato · Pasta · 5 min» → «Pasta · 5 min»; «Cerco sul web: orari» → «orari». Senza separatore, niente.
  // Il separatore lo cerca solo fra le parole di Filo prima del primo riquadro.
  function dettaglio(x) {
    if (Array.isArray(x.dettaglio)) return pulite(x.dettaglio);
    const d = pulisci(x.dettaglio);
    if (d) return [d];
    const p = parti(x);
    const m = typeof p[0] === 'string' ? p[0].match(/^[^·:]*?(?:\s·\s|:\s)([\s\S]*)$/) : null;
    return m ? pulite([m[1], ...p.slice(1)]) : [];
  }
  const dettaglioDi = (testo) => piatto(dettaglio({ testo }));
  function primoPezzoParti(d) {
    const out = [];
    for (const p of d) {
      const i = typeof p === 'string' ? p.indexOf(' · ') : -1;
      if (i >= 0) { out.push(p.slice(0, i)); break; }
      out.push(p);
    }
    return pulite(out);
  }
  function elencoParti(liste) {
    const viste = [];
    const unici = [];
    for (const l of liste) {
      const k = piatto(l);
      if (k && !viste.includes(k)) { viste.push(k); unici.push(l); }
    }
    const restano = unici.length - MAX_DETTAGLI;
    return pulite([...unici.slice(0, MAX_DETTAGLI).flatMap((l, i) => (i ? [', ', ...l] : l)), restano > 0 ? ` +${restano}` : '']);
  }
  // Una frase quando è tutta di Filo, i pezzi quando porta un riquadro.
  const titolo = (p) => (p.some(riquadro) ? p : piatto(p));

  // `voci`: [{ tipo, testo, esito: 'ok' | 'fallita' | 'chiesta', dettaglio?, parti? }]. Una fallita o in attesa di
  // conferma ha già la sua frase (la riga del diario dice cosa non è successo): il titolo non promette il contrario.
  function titoloNodo(voci) {
    const v = (Array.isArray(voci) ? voci : []).filter(Boolean);
    if (!v.length) return '';
    if (v.length === 1) {
      const x = v[0];
      const t = TITOLI[String(x.tipo || '').toUpperCase()];
      if (x.esito !== 'ok' || !t || x.conParoleSue) {
        const r = parti(x);
        return titolo(r.length ? r : [t ? t[0] : 'Azione']);
      }
      const d = dettaglio(x);
      return titolo(d.length ? [`${t[0]} · `, ...d] : [t[0]]);
    }
    const tipo = String(v[0].tipo || '').toUpperCase();
    const t = TITOLI[tipo];
    const stesso = !!t && v.every((x) => String(x.tipo || '').toUpperCase() === tipo && x.esito === 'ok');
    if (stesso) {
      const d = elencoParti(v.map((x) => primoPezzoParti(dettaglio(x))));
      return titolo(d.length ? [`${t[1](v.length)} · `, ...d] : [t[1](v.length)]);
    }
    // Tipi diversi: il nome breve di ciascuno, o le prime parole di Filo della sua riga.
    const nomi = v.map((x) => {
      const tt = TITOLI[String(x.tipo || '').toUpperCase()];
      if (tt) return [tt[2]];
      const p0 = parti(x)[0];
      return primoPezzoParti([typeof p0 === 'string' ? p0.split(/:\s/)[0].toLowerCase() : '']);
    });
    const d = elencoParti(nomi);
    const testa = v.every((x) => x.esito === 'fallita') ? `${v.length} azioni non riuscite` : `${v.length} azioni`;
    return titolo(d.length ? [`${testa} · `, ...d] : [testa]);
  }

  // ===== Il tipo del nodo (#1374) =====
  // `voci`: [{ esito, natura: 'lettura' | 'esterno' | '', cambi: bool }]. Contano le azioni successe o proposte: una
  // fallita non ha letto né cambiato niente. Verso l'esterno vince (il fiocco non riporterebbe indietro quel che è uscito).
  const NOMI_TIPO = { ricciolo: 'Lettura', fiocco: 'Si può annullare', fili: 'Verso l\'esterno' };
  function tipoNodo(voci) {
    const v = (Array.isArray(voci) ? voci : []).filter((x) => x && x.esito !== 'fallita');
    if (!v.length) return '';
    if (v.some((x) => x.natura === 'esterno')) return 'fili';
    if (v.some((x) => x.cambi)) return 'fiocco';
    if (v.every((x) => x.natura === 'lettura')) return 'ricciolo';
    return '';
  }

  // I segni della serie scelta dall'owner (D-411, serie A), disegnati attorno a (0,0) sul filo verticale; `u` è quanto
  // il fiocco è tirato (0 legato, 1 sciolto). A otto pixel un nodo vero è una piega: i segni sono stilizzati, e gli
  // incroci si fanno ripassando una guaina del colore della carta.
  const f2 = (x) => Math.round(x * 100) / 100;
  const tratto = (d) => `<path class="dash-segno-g" d="${d}"/>`;
  function piega(u) {
    if (u < 0.6) return '';
    return `<path class="dash-segno-sciolto" opacity="${f2((u - 0.6) / 0.4)}" d="M0,-2.6 C1.6,-1.6 1.6,1.6 0,2.6"/>`;
  }
  const SEGNI = {
    ricciolo: () => '<rect class="dash-segno-copri" x="-1.4" y="-5" width="2.8" height="9"/>'
      + tratto('M0,-5 C0,-1.6 1.6,1.8 4,1.6 C6.4,1.4 6.4,-3.4 3.8,-3.4 C1.6,-3.4 0,-0.6 0,1.6 L0,4'),
    fiocco: (u) => {
      const k = 1 - facile(u);
      const giu = 4 * facile(u);
      if (k <= 0.02) return piega(u);
      return tratto(`M0,0 C${f2(-2.6 * k)},-4 ${f2(-7.4 * k)},-3.6 ${f2(-6.8 * k)},-0.2 C${f2(-6.3 * k)},2.2 ${f2(-2.6 * k)},1.4 0,0`)
        + tratto(`M0,0 C${f2(2.6 * k)},-4 ${f2(7.4 * k)},-3.6 ${f2(6.8 * k)},-0.2 C${f2(6.3 * k)},2.2 ${f2(2.6 * k)},1.4 0,0`)
        + tratto(`M0,0.4 C-0.8,2.4 ${f2(-2.4 * k)},${f2(3.8 + giu)} ${f2(-3.6 * k)},${f2(6.2 + giu)}`)
        + tratto(`M0,0.4 C0.8,2.4 ${f2(2.4 * k)},${f2(3.8 + giu)} ${f2(3.6 * k)},${f2(6.2 + giu)}`)
        + `<circle class="dash-segno-p" cx="0" cy="0" r="${f2(1.7 * k)}"/>${piega(u)}`;
    },
    fili: () => '<path class="dash-segno-guaina" d="M-4.2,-5.6 C-1.6,-2.4 1.4,1.2 9.4,4.8"/>'
      + tratto('M-4.2,-5.6 C-1.6,-2.4 1.4,1.2 9.4,4.8') + '<circle class="dash-segno-p" cx="0" cy="0" r="2.1"/>',
  };

  // ===== Il disegno =====
  const X = 13; // il filo corre al centro dello spazio a sinistra del blocco
  const RIGA = 12; // metà della prima riga di una sezione: lì sta il nodo
  const R_NODO = 3.4;
  const ARIA_GOMITOLO = 8; // px fra il bordo del gomitolo e il riassunto, quanti ne ha un gomitolo piccolo
  const SVG = 'http://www.w3.org/2000/svg';
  const facile = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);
  const lerp = (a, b, t) => a + (b - a) * t;

  // La spirale si misura per lunghezza d'arco: ogni punto del filo va nel punto giusto dell'avvolgimento, e un
  // filo più lungo fa un gomitolo più grosso. Il raggio si ferma a ~11 px, quanto sta in una riga.
  const SPIRALE = (() => {
    const pts = [];
    let s = 0;
    let prev = null;
    for (let th = 0; th < 34.5; th += 0.04) {
      const r = 0.6 + 0.3 * th;
      const p = [Math.cos(th) * r, Math.sin(th) * r * 0.86];
      if (prev) s += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
      pts.push({ s, p });
      prev = p;
    }
    return pts;
  })();
  const SPIRALE_MAX = SPIRALE[SPIRALE.length - 1].s;
  function puntoSpirale(s) {
    const q = Math.max(0, Math.min(SPIRALE_MAX, s));
    let lo = 0;
    let hi = SPIRALE.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (SPIRALE[mid].s < q) lo = mid; else hi = mid;
    }
    return SPIRALE[lo].p;
  }
  // Il raggio del gomitolo per un filo lungo `l` pixel: serve ai test e a chi vuole sapere quanto è grosso.
  function raggioGomitolo(l) {
    const p = puntoSpirale(l);
    return Math.hypot(p[0], p[1] / 0.86);
  }

  // Un titolo a pezzi: le parole di Filo come testo, il testo altrui nel suo riquadro (lo stile sta in dashboard.css).
  function scriviAPezzi(el, parti) {
    el.replaceChildren();
    for (const p of parti) {
      if (typeof p === 'string') { el.append(p); continue; }
      if (!riquadro(p)) continue;
      const q = document.createElement('span');
      q.className = 'dash-altrui';
      q.textContent = p.citazione;
      if (p.intero) q.title = p.intero;
      el.append(q);
    }
  }
  // Una riga a una linea a pezzi: si accorcia prima quello che segue il primo riquadro, poi il riquadro, per ultime le
  // parole che lo precedono, ognuno coi suoi puntini (#2662.3; le misure in dashboard.css, `.dash-riga-resto`).
  function scriviInRiga(el, parti) {
    const primo = parti.findIndex(riquadro);
    if (primo < 0) { scriviAPezzi(el, parti); return; }
    const pezzo = (cls, pp) => { const s = document.createElement('span'); s.className = cls; scriviAPezzi(s, pp); return s; };
    const prima = parti.slice(0, primo).filter((p) => typeof p === 'string').join('');
    const resto = pezzo('dash-riga-resto', [parti[primo]]);
    const dopo = parti.slice(primo + 1);
    if (dopo.some((p) => (typeof p === 'string' ? p : riquadro(p)))) resto.append(pezzo('dash-riga-dopo', dopo));
    el.replaceChildren(...(prima ? [pezzo('dash-riga-prima', [prima])] : []), resto);
  }
  // Vero se un pezzo della riga non si legge intero: allora l'intero va nell'hover.
  const tagliata = (el) => [el, ...el.querySelectorAll('*')].some((x) => x.scrollWidth > x.clientWidth + 1);
  let hint = null;
  function mostraHint(el, testo) {
    if (!testo || (Array.isArray(testo) && !testo.length)) return;
    if (!hint) {
      hint = document.createElement('div');
      hint.className = 'dash-filo-hint';
      hint.setAttribute('role', 'tooltip');
      document.body.appendChild(hint);
    }
    const r = el.getBoundingClientRect();
    if (Array.isArray(testo)) scriviAPezzi(hint, testo); else hint.textContent = testo;
    // Centrato sul nodo ma dentro la vista: un titolo intero è largo, e il filo sta sul bordo sinistro della chat.
    // Sopra il nodo, o sotto se in cima alla finestra non ci sta.
    const { w, h } = global.SN_PUNTI_FINESTRA.misura(hint);
    const sopra = r.top - h * 1.25;
    global.SN_PUNTI_FINESTRA.posa(hint, r.left + r.width / 2 - w / 2, sopra >= 8 ? sopra : r.bottom + h * 0.25, 8);
    hint.classList.add('dash-filo-hint-vis');
  }
  function nascondiHint() { if (hint) hint.classList.remove('dash-filo-hint-vis'); }

  // `wrap`: il blocco (position: relative), con la riga del gomitolo in cima; `body`: le righe sotto.
  // `apri(seg)`: cosa fa un clic su un nodo. `tira(seg, 'annulla' | 'rifai')`: il fiocco tirato, con la strada del
  // tasto Annulla; risponde `{ ok }`.
  function crea({ wrap, body, apri = () => {}, tira = null }) {
    const piano = document.createElementNS(SVG, 'svg');
    piano.setAttribute('class', 'dash-activity-filo');
    piano.setAttribute('aria-hidden', 'true');
    piano.setAttribute('width', '26');
    const tratto = document.createElementNS(SVG, 'path');
    tratto.setAttribute('class', 'dash-activity-filo-tratto');
    piano.appendChild(tratto);
    wrap.appendChild(piano);

    // Ogni tempo del filo si moltiplica; con le animazioni tolte nodi e gomitolo sono istantanei.
    const motion = () => {
      const T = global.SN_THEME_TOKENS;
      return !T ? 1 : T.animazioniTolte(document) ? 0 : T.motionFactor(document);
    };
    // L'onda dice «sto lavorando»: con le animazioni tolte rallenta di 2,5 volte come le rotelle, non si ferma (#1270).
    const lentezzaOnda = (k) => k || 2.5;
    const durata = (nome, base) => {
      let v = '';
      try { v = getComputedStyle(wrap).getPropertyValue(nome); } catch (_) {}
      return global.SN_THEME_TOKENS ? global.SN_THEME_TOKENS.durataAnimazione(v, base, document) : base;
    };

    const nodi = [];
    // fase/ampiezza/velocità dell'onda; `fine`: il punto più basso fermo (l'ultimo nodo), sotto il filo è vivo.
    const onda = { fase: 0, amp: 2.4, ampA: 3.2, vel: 0.06, velA: 0.065, fine: 0, tagliato: false, coda: 8 };
    // m: 0 disteso, 1 gomitolo. `punti`/`lung`: il filo fermato nel momento in cui parte l'avvolgimento.
    const avv = { m: 0, da: 0, a: 0, t0: 0, durata: 850, punti: null, lung: null };
    let vivo = true;
    let corre = false;
    let finito = false;

    function puntiDistesi(fondo, top = 0) {
      const pts = [];
      const passi = Math.max(12, Math.round((fondo - top) / 3));
      for (let i = 0; i <= passi; i++) {
        const y = top + (i / passi) * (fondo - top);
        const giu = Math.max(0, Math.min(1, (y - onda.fine) / 34));
        const x = onda.tagliato
          ? X + giu * 3.4 * Math.min(1, (y - onda.fine) / 60)
          : X + Math.sin(y * 0.16 + onda.fase) * onda.amp * giu;
        pts.push([x, y]);
      }
      return pts;
    }
    // Il cappio: il filo gira su sé stesso attorno al nodo e il giro si stringe.
    function conCappi(pts) {
      const aperti = nodi.filter((nd) => nd.stretta < 1);
      if (!aperti.length) return pts;
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        out.push(pts[i]);
        for (const nd of aperti) {
          if (pts[i][1] <= nd.y && (i + 1 >= pts.length || pts[i + 1][1] > nd.y)) {
            const r = 6.6 * (1 - facile(nd.stretta));
            for (let a = 0; a <= 24; a++) {
              const ang = -Math.PI / 2 + (a / 24) * Math.PI * 2.15;
              out.push([X + Math.cos(ang) * r * 0.95, nd.y + Math.sin(ang) * r]);
            }
          }
        }
      }
      return out;
    }
    function fondoVivo() { return body.hidden ? 24 : body.offsetTop + Math.max(18, body.offsetHeight); }
    function lunghezze(pts) {
      const l = [0];
      for (let i = 1; i < pts.length; i++) l.push(l[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      return l;
    }
    function fermaNodiSulFilo(pts, lung) {
      for (const nd of nodi) {
        nd.y = nd.seg.offsetTop + RIGA;
        let k = 0;
        for (let j = 1; j < pts.length; j++) if (Math.abs(pts[j][1] - nd.y) < Math.abs(pts[k][1] - nd.y)) k = j;
        nd.s = lung[k];
        nd.y0 = nd.y;
      }
    }

    function quieto() {
      if (!finito) return false;
      if (avv.m !== avv.a) return false;
      if (Math.abs(onda.amp) > 0.02) return false;
      const k = motion();
      return nodi.every((nd) => nd.stretta >= 1 || (nd.riaperto && Date.now() - nd.riaperto > 400 * k)) && nodi.every((nd) => !nd.strappo)
        && nodi.every((nd) => !nd.tipo || (nd.segnoFatto && nd.u === nd.ua && !nd.tiro));
    }

    function disegna() {
      if (!vivo || !wrap.isConnected) { corre = false; return; }
      const ora = Date.now();
      const k = motion();
      onda.amp += (onda.ampA - onda.amp) * (k ? 0.06 : 1);
      onda.vel += (onda.velA - onda.vel) * 0.08;
      onda.fase += onda.vel / lentezzaOnda(k);

      if (avv.m !== avv.a) {
        const t = avv.durata > 0 ?Math.min(1, (ora - avv.t0) / avv.durata) : 1;
        avv.m = lerp(avv.da, avv.a, facile(t));
        if (t >= 1) avv.m = avv.a;
      }

      // Fermo (tagliato o chiuso) il filo resta dentro il blocco: senza righe sotto, la sua lunghezza d'attesa lo portava
      // sopra la riga che segue (#1296).
      const fondo = finito ? Math.max(0, Math.min(fondoVivo(), wrap.clientHeight - onda.coda)) : fondoVivo();
      const alto = Math.max(fondo + onda.coda + 6, 30);
      piano.setAttribute('height', String(alto));
      piano.style.height = `${alto}px`;

      let ultimo = 0;
      for (const nd of nodi) {
        if (avv.m === 0) nd.y = nd.seg.offsetTop + RIGA;
        if (nd.riaperto) {
          // Un passo fallito: il cappio si stringe e poi si riapre, e il nodo non si forma mai.
          const p = k ? Math.min(1, (ora - nd.riaperto) / (340 * k)) : 1;
          nd.stretta = 1 - 0.62 * facile(p);
        } else if (nd.stretta < 1) {
          nd.stretta = nd.durata <= 0 ? 1 : Math.min(1, (ora - nd.nato) / nd.durata);
          if (nd.stretta >= 1 && nd.dopo) { const fs = nd.dopo; nd.dopo = null; fs.forEach((f) => f()); }
        }
        let cx = X;
        let cy = nd.y;
        if (avv.m > 0 && avv.lung) {
          const sp = puntoSpirale(nd.s);
          cx = lerp(X, X + sp[0], avv.m);
          cy = lerp(nd.y0, RIGA + sp[1], avv.m);
        }
        // Il puntino compare solo nell'ultimo tratto del cappio.
        let q = Math.max(0, (nd.stretta - 0.55) / 0.45);
        if (nd.riaperto) q = 0;
        let r = R_NODO * Math.min(1, q);
        if (nd.strappo) {
          const p = k ? Math.min(1, (ora - nd.strappo) / (180 * k)) : 1;
          r *= 1 + Math.sin(Math.PI * p) / 3;
          if (p >= 1) nd.strappo = 0;
        }
        r *= 1 - avv.m * 0.5;
        if (nd.tipo && !nd.riaperto) {
          // Il segno nasce grande (2,6 volte) e si stringe nella durata del cappio: la forma si legge mentre è grande.
          const p = nd.durata <= 0 ? 1 : Math.min(1, (ora - nd.segnoNato) / nd.durata);
          nd.segnoFatto = p >= 1;
          if (nd.u !== nd.ua) {
            const q = k ? Math.min(1, (ora - nd.uT0) / (500 * k)) : 1;
            nd.u = q >= 1 ? nd.ua : lerp(nd.uDa, nd.ua, q);
          }
          const u = nd.tiro ? Math.max(nd.u, nd.tiro) : nd.u;
          const sc = lerp(2.6, 1, facile(p)) * (1 - avv.m * 0.5);
          nd.g.setAttribute('transform', `translate(${cx.toFixed(2)},${(cy + nd.tiro * 3).toFixed(2)}) scale(${sc.toFixed(3)})`);
          nd.g.setAttribute('opacity', f2(Math.min(1, p * 3)));
          const chiave = `${nd.tipo}:${f2(u)}`;
          if (nd.chiave !== chiave) { nd.chiave = chiave; nd.g.innerHTML = SEGNI[nd.tipo](u); }
          r *= 1 - Math.min(1, p * 3);
        }
        nd.c.setAttribute('cx', cx.toFixed(2));
        nd.c.setAttribute('cy', cy.toFixed(2));
        nd.c.setAttribute('r', Math.max(0, r).toFixed(2));
        nd.presa.setAttribute('cx', cx.toFixed(2));
        nd.presa.setAttribute('cy', cy.toFixed(2));
        ultimo = Math.max(ultimo, nd.y);
      }
      if (avv.m === 0) onda.fine = ultimo;

      let pts;
      if (avv.m > 0 && avv.punti) {
        pts = avv.punti.map((p0, i) => {
          const sp = puntoSpirale(avv.lung[i]);
          return [lerp(p0[0], X + sp[0], avv.m), lerp(p0[1], RIGA + sp[1], avv.m)];
        });
      } else {
        pts = conCappi(puntiDistesi(fondo + onda.coda));
      }
      let d = '';
      for (let i = 0; i < pts.length; i++) d += `${i ? 'L' : 'M'}${pts[i][0].toFixed(2)},${pts[i][1].toFixed(2)}`;
      tratto.setAttribute('d', d);

      if (quieto()) { corre = false; return; }
      requestAnimationFrame(disegna);
    }
    function sveglia() {
      if (!vivo || corre) return;
      corre = true;
      requestAnimationFrame(disegna);
    }
    let osserva = null;
    // Anche il blocco: la riga in testa che si apre sposta le righe senza cambiarne la misura.
    try { osserva = new ResizeObserver(() => sveglia()); osserva.observe(body); osserva.observe(wrap); } catch (_) {}
    sveglia();

    return {
      el: piano,
      sveglia,
      // Mentre il modello ragiona il filo ondeggia pieno; mentre uno strumento lavora si tende, il lavoro è altrove.
      pensa() { onda.ampA = 3.2; onda.velA = 0.065; sveglia(); },
      agisce() { onda.ampA = 0.3; onda.velA = 0.014; sveglia(); },
      // Fermato dall'utente: il filo si taglia e la punta si affloscia di lato.
      taglia() { onda.tagliato = true; onda.ampA = 0; onda.coda = 2; finito = true; sveglia(); },
      // Lavoro chiuso: quello che è già successo sta fermo.
      chiudi() { onda.ampA = 0; onda.velA = 0; onda.coda = 4; finito = true; sveglia(); },
      riapri() { finito = false; onda.tagliato = false; onda.coda = 8; sveglia(); },
      // Un nodo sulla riga `seg`: si annoda come un cappio che si stringe.
      nodo(seg, titolo = '') {
        const presa = document.createElementNS(SVG, 'circle');
        presa.setAttribute('class', 'dash-activity-nodo-presa');
        presa.setAttribute('r', '8');
        const c = document.createElementNS(SVG, 'circle');
        c.setAttribute('class', 'dash-activity-nodo');
        c.setAttribute('r', '0');
        const g = document.createElementNS(SVG, 'g');
        g.setAttribute('class', 'dash-activity-segno');
        piano.append(c, g, presa);
        const nd = {
          seg, c, g, presa, titolo, y: seg.offsetTop + RIGA, y0: 0, s: 0, nato: Date.now(), stretta: 0,
          durata: durata('--dash-filo-nodo', 450), riaperto: 0, strappo: 0, dopo: null,
          tipo: '', segnoNato: 0, segnoFatto: false, chiave: '', u: 0, ua: 0, uDa: 0, uT0: 0, tiro: 0, avviso: '',
        };
        const nomeTipo = () => (nd.tipo === 'fiocco' && nd.ua ? 'Annullata' : NOMI_TIPO[nd.tipo] || '');
        const hintDi = () => {
          const t = nd.avviso || nomeTipo();
          if (!t) return nd.titolo;
          if (!nd.titolo || !nd.titolo.length) return t;
          return Array.isArray(nd.titolo) ? [`${t} · `, ...nd.titolo] : `${t} · ${nd.titolo}`;
        };
        const sciogli = (v) => {
          const a = v ? 1 : 0;
          if (nd.ua === a) return;
          nd.uDa = Math.max(nd.u, nd.tiro);
          nd.ua = a;
          nd.uT0 = Date.now();
          presa.dataset.sciolto = v ? '1' : '';
          sveglia();
        };
        // Tirare il fiocco: un clic, o trascinarlo in giù oltre metà riga. Sciolto, lo stesso gesto lo rifà.
        let presoA = null;
        let mosso = false;
        async function tiraFiocco() {
          const verso = nd.ua ? 'rifai' : 'annulla';
          nd.avviso = '';
          sciogli(verso === 'annulla');
          let r = null;
          try { r = await tira(seg, verso); } catch (_) { r = null; }
          if (r && r.ok) return;
          sciogli(verso !== 'annulla');
          if (!(r && r.rinuncia)) nd.avviso = verso === 'annulla' ? 'Annullo non riuscito: riprova' : 'Non rifatto: riprova';
        }
        presa.addEventListener('pointerdown', (e) => {
          if (nd.tipo !== 'fiocco' || !tira || e.button !== 0) return;
          presoA = e.clientY;
          mosso = false;
          try { presa.setPointerCapture(e.pointerId); } catch (_) {}
        });
        presa.addEventListener('pointermove', (e) => {
          if (presoA == null || nd.ua) return;
          if (Math.abs(e.clientY - presoA) >= 3) { mosso = true; nascondiHint(); }
          nd.tiro = Math.max(0, Math.min(1, (e.clientY - presoA) / 14));
          sveglia();
        });
        presa.addEventListener('pointerup', () => {
          if (presoA == null) return;
          presoA = null;
          const tirato = nd.tiro > 0.5;
          nd.uDa = nd.tiro;
          nd.tiro = 0;
          if (mosso && tirato) tiraFiocco();
          sveglia();
        });
        presa.addEventListener('mouseenter', () => mostraHint(presa, hintDi()));
        presa.addEventListener('mouseleave', nascondiHint);
        presa.addEventListener('click', () => {
          nascondiHint();
          if (nd.tipo === 'fiocco' && tira) { if (!mosso) tiraFiocco(); mosso = false; return; }
          apri(seg);
        });
        nodi.push(nd);
        onda.fine = Math.max(onda.fine, nd.y);
        sveglia();
        const quando = (f) => { if (nd.stretta >= 1 && !nd.riaperto) f(); else if (!nd.riaperto) nd.dopo = [...(nd.dopo || []), f]; };
        return {
          titolo(t) { nd.titolo = Array.isArray(t) ? t : String(t || ''); },
          // L'esito è arrivato: un ultimo strappo, il raggio cresce di un terzo e torna.
          tiene() { quando(() => { nd.strappo = Date.now(); sveglia(); }); },
          cede() { quando(() => { nd.riaperto = Date.now(); sveglia(); }); },
          // Il segno del tipo (#1374) prende il posto del puntino quando il nodo tiene; '' resta il puntino.
          tipo(t) {
            const tt = SEGNI[t] ? t : '';
            if (tt === nd.tipo) return;
            quando(() => {
              nd.tipo = tt;
              nd.segnoNato = Date.now();
              nd.chiave = '';
              if (!tt) nd.g.replaceChildren();
              presa.dataset.tipo = tt;
              sveglia();
            });
          },
          // `cambi`: gli id dei cambi del nodo, per il tasto destro sul fiocco (le stesse voci della riga).
          cambi(ids) { if (ids && ids.length) presa.dataset.cambi = ids.join(' '); else delete presa.dataset.cambi; },
          sciolto(v) { nd.avviso = ''; sciogli(!!v); },
          get tipoAttuale() { return nd.tipo; },
        };
      },
      // Il filo si avvolge: gli stessi punti, mandati sulla spirale per lunghezza. Srotolare è il contrario.
      avvolgi(verso, { subito = false } = {}) {
        const a = verso ? 1 : 0;
        const dur = subito ? 0 : durata('--dash-filo-gomitolo', 850);
        if (a === 1) {
          const pts = puntiDistesi(fondoVivo() + onda.coda);
          const lung = lunghezze(pts);
          avv.punti = pts;
          avv.lung = lung;
          fermaNodiSulFilo(pts, lung);
          // Un gomitolo grosso sposta il riassunto quanto serve a lasciargli l'aria di uno piccolo.
          const largo = X + raggioGomitolo(lung[lung.length - 1]) + 1 + ARIA_GOMITOLO;
          wrap.style.setProperty('--dash-gomitolo-spazio', `${Math.max(0, Math.ceil(largo - 26))}px`);
        } else if (avv.m > 0) {
          // Il filo disteso di arrivo è quello delle righe già riaperte (anche se ancora chiuse dalla tendina).
          const fondo = body.offsetTop + Math.max(18, body.scrollHeight) + onda.coda;
          const salva = onda.amp;
          onda.amp = 0;
          const pts = puntiDistesi(fondo);
          onda.amp = salva;
          const lung = lunghezze(pts);
          avv.punti = pts;
          avv.lung = lung;
          fermaNodiSulFilo(pts, lung);
        }
        avv.da = avv.m;
        avv.a = a;
        avv.t0 = Date.now();
        avv.durata = dur;
        if (dur === 0) avv.m = a;
        sveglia();
        return dur;
      },
      get avvolto() { return avv.a === 1; },
      durataGomitolo() { return durata('--dash-filo-gomitolo', 850); },
      distruggi() { vivo = false; try { osserva && osserva.disconnect(); } catch (_) {} nascondiHint(); },
    };
  }

  global.SN_FILO_ATTESA = { titoloNodo, tipoNodo, NOMI_TIPO, dettaglioDi, scriviAPezzi, scriviInRiga, tagliata, TITOLI, crea, raggioGomitolo, puntoSpirale, SPIRALE_MAX };
})(typeof globalThis !== 'undefined' ? globalThis : window);
