// I messaggi dei file aperti dentro Filo: documenti, altre applicazioni, foto, codice, fogli ed Editor, con l'Aiuto che
// li cerca. Una parte di SN_MSG: la compone messages.js.

(function (global) {
  'use strict';
  const P = global.SN_MSG_PARTI || (global.SN_MSG_PARTI = {});

  P.documenti = {
    // #947 — l'indice dei documenti per la pagina Preferenze: quanti documenti, quali cartelle, se sta leggendo; e la
    // finestra del sistema per scegliere una cartella da aggiungere. Percorsi assoluti: solo da Filo (soloFilo).
    // {} → { ok, documenti, conTesto, scansioni, senzaTesto, cartelle: [{ nome, percorso, esiste }], aggiornato, inCorso }
    DOCUMENTI_STATO: 'documenti_stato',
    // #1313 — gli autori del cui codice l'utente si è fidato nel terminale, per Preferenze: vederli e toglierli.
    // Togliere abbassa soltanto la fiducia; aggiungerla si fa solo confermando un comando. Solo da Filo (soloFilo).
    // {} → { ok, fidati: [{ autore, file? }] } · { autore } → { ok, tolto }
    TERMINALE_FIDATI: 'terminale_fidati',
    TERMINALE_TOGLI_FIDATO: 'terminale_togli_fidato',
    // {} → { ok, percorso } | { ok:false } (annullata)
    DOCUMENTI_SCEGLI_CARTELLA: 'documenti_scegli_cartella',
    // #779 — il componente delle altre applicazioni per la pagina Preferenze. Installano un programma e aprono pannelli del
    // sistema: solo da Filo (soloFilo). Lo stato: { attiva, fase: assente|scarica|verifica|estrae|prova|pronto|errore,
    // ricevuti, totali, versione, byte, errore: { codice, frase } | null, permessi: [{ id, nome, frase, apribile }] }
    // {} → { ok, stato } (la prima volta in una sessione prova anche che il driver parta)
    ALTRE_APP_STATO: 'altre_app_stato',
    // {} → { ok, stato } | { ok:false, motivo }: riscarica e reinstalla, con l'impostazione accesa.
    ALTRE_APP_REINSTALLA: 'altre_app_reinstalla',
    // { permesso: 'accessibilita'|'schermo' } → { ok } | { ok:false, motivo }: su Mac apre il pannello del permesso.
    ALTRE_APP_PERMESSO: 'altre_app_permesso',
    // #1007 — {} → { ok, aperte: [nome] }: le applicazioni con una finestra aperta adesso, per sceglierne il confine in
    // Preferenze prima che Filo le tocchi. Senza componente pronto, elenco vuoto. Solo da Filo.
    ALTRE_APP_APERTE: 'altre_app_aperte',
    // main → pagine di Filo: { stato } a ogni passo dell'installazione (l'avanzamento al più ogni 120 ms).
    ALTRE_APP_CAMBIATO: 'altre_app_cambiato',
    // #782 — la risposta alla domanda dopo 40 passi nelle altre applicazioni, per la chat `chatId`. Solo da Filo.
    // { chatId } → { ok, tetto }: altri 40 passi; { chatId } → { ok }: il compito finisce.
    FUORI_CONTINUA: 'fuori_continua',
    FUORI_BASTA: 'fuori_basta',
    // #947.3 — toglie dall'indice una cartella cercata per l'occasione (Preferenze). Solo da Filo.
    // { percorso } → { ok, tolta, documenti }
    DOCUMENTI_DIMENTICA: 'documenti_dimentica',
    // #947.3 — l'Aiuto di una scheda cerca fra i documenti. APERTI AI SITI, perché l'Aiuto parla come la pagina: su un sito
    // la ricerca parte solo dopo il sì nella vista di Filo sopra la scheda (confermeSopraPagina), e alla pagina tornano
    // nomi, cartelle dette coi nomi di Filo e chiavi a caso, mai percorsi. Le chiavi valgono solo per la scheda che ha
    // cercato. Regole: patterns/una-conferma-su-un-sito-sta-fuori-dal-suo-documento.md
    // { cosa, cartella? } → { ok, cercato, candidati: [{ n, nome, dove, tipo, data, chiave }], indice, fermata } | { ok:false, annullata }
    AIUTO_CERCA_DOCUMENTI: 'aiuto_cerca_documenti',
    // {} → { ok }: ferma la lettura dei documenti nuovi; la ricerca risponde con quelli già letti.
    AIUTO_DOCUMENTI_FERMA: 'aiuto_documenti_ferma',
    // main → la pagina che cerca: { fatti, totali } mentre l'indice legge i documenti nuovi (niente nomi).
    AIUTO_DOCUMENTI_AVANZAMENTO: 'aiuto_documenti_avanzamento',
    // #578.1 — un AI_REQUEST dell'Aiuto con `turno` riceve il ragionamento in diretta e si può interrompere.
    // main → l'Aiuto che ha chiesto: { turno, testo } pezzo di ragionamento del modello.
    AIUTO_RAGIONAMENTO: 'aiuto_ragionamento',
    // { turno } → { ok }: interrompe la chiamata di quel turno; vale solo per chi l'ha chiesta, anche se arriva prima.
    AIUTO_FERMA: 'aiuto_ferma',
    // #3063 — tutti i commenti della pagina che chiede (l'indirizzo lo sa il main); si ferma con AIUTO_FERMA.
    // { turno, domanda } → { ok, raccolti, nota, commenti: { titolo, testo } } | { ok:false, dettaglio }
    AIUTO_COMMENTI: 'aiuto_commenti',
    // main → l'Aiuto che ha chiesto: { turno, raccolti, dichiarati, riassunto } mentre arrivano (solo numeri).
    AIUTO_COMMENTI_AVANZAMENTO: 'aiuto_commenti_avanzamento',
    // { chiave } → { ok } | { ok:false, frase }: apre il documento, lo mostra nella cartella, o ne avvia il trascinamento
    // vero (un file che la pagina riceve al rilascio, come da una cartella).
    AIUTO_APRI_FILE: 'aiuto_apri_file',
    AIUTO_MOSTRA_FILE: 'aiuto_mostra_file',
    AIUTO_TRASCINA_FILE: 'aiuto_trascina_file',
    // #3494 — «Rimanda a…»: la scheda d'origine apre l'Aiuto (spinta, vuota) e chi lo disegna chiede la copia pronta.
    AIUTO_MOSTRA_COPIA: 'aiuto_mostra_copia',
    AIUTO_COPIA_PRONTA: 'aiuto_copia_pronta',     // {} → { ok, chiave, nome, testo } | { ok: false }
    // I documenti Word e LibreOffice, solo da filo://documento/. Regole: src/main/services/documentiAperti.js.
    DOCUMENTO_LEGGI: 'documento_leggi',           // { id } → { ok, nome, bytes, hash, stato, da, cambiato, sparito } | { ok: false, motivo }
    DOCUMENTO_SALVA: 'documento_salva',           // { id, stato } → { ok }: ciò che l'utente ha fatto, mai l'originale
    DOCUMENTO_IMPRONTA: 'documento_impronta',     // { id } → { ok, hash }: per accorgersi che è cambiato fuori
    DOCUMENTO_COPIA: 'documento_copia',           // { id, nome, bytes } → { ok, nome, percorso } | { ok: false, annullata, motivo }
    DOCUMENTO_PRONTA: 'documento_pronta',         // { id, nome, bytes } → { ok, chiave }: la copia da trascinare
    DOCUMENTO_TRASCINA: 'documento_trascina',     // { chiave } → { ok }
    DOCUMENTO_PDF: 'documento_pdf',               // {} → { ok, bytes }
    DOCUMENTO_STAMPA: 'documento_stampa',         // {} → { ok }
    DOCUMENTO_DESTINAZIONE: 'documento_destinazione', // { id } → { ok, nome, titolo, aperta }
    DOCUMENTO_RIMANDA: 'documento_rimanda',       // { id, chiave, testo } → { ok }
    DOCUMENTO_APRI_FUORI: 'documento_apri_fuori', // { id, copia? } → { ok, frase?, detto? }: la copia, o l'originale, nel suo programma
    DOCUMENTO_MOSTRA: 'documento_mostra',         // { id, percorso? } → { ok }: nella sua cartella
    DOCUMENTO_FIRME: 'documento_firme',           // { firme? } → { ok, firme: [{ id, png, w, h }] }: le legge, o le riscrive
    DOCUMENTO_APRI: 'documento_apri',             // { percorsi } → { ok, errori }: un file lasciato sul foglio
    // { voci? } → { ok, voci: [{ chiave, nome, valore, volte }] }: i dati scritti nei moduli; coi `voci` li ricorda.
    DOCUMENTO_RICORDI: 'documento_ricordi',
    // Dalle Preferenze: { cosa?: 'documento'|'dato'|'firma', id? } → { ok, documenti, dati, firme }; con `cosa` prima toglie.
    DOCUMENTI_APERTI_STATO: 'documenti_aperti_stato',
    DOCUMENTO_CAMBIATO: 'documento_cambiato',    // spinta → { id }: le modifiche sono cambiate in un'altra scheda
    // Una foto da ritoccare (#2347): dal tasto destro di un'immagine, dopo la scelta nel menu, si apre nella pagina delle foto.
    FOTO_APRI: 'foto_apri',                         // { dataUrl, nome } → { ok, gettone } | { ok: false, frase }
    // Solo pagine di Filo: { gettone } → { ok, dataUrl, nome, storia }, o { id } di un file del computer → { ok, byte, tipo, nome, storia, copia, copiaStato }.
    FOTO_LEGGI: 'foto_leggi',
    // Il lettore PDF (#3490), solo dalla sua pagina: `d` è il documento del suo indirizzo.
    PDF_APRI: 'pdf_apri',                           // { d } → { ok, nome, url, locale, stato, byte, impronta, vista } | { ok: false, motivo }
    PDF_RICORDA: 'pdf_ricorda',                     // { impronta, vista: { p, y, x, zoom, giro, due, file } } → { ok }
    PDF_AVVISO: 'pdf_avviso',                       // spinta → { d, tipo: 'stato', stato, ricevuti, totale } | { d, tipo: 'vai', dove }
    PDF_SALVA_COPIA: 'pdf_salva_copia',             // { d } → { ok, nome } | { ok: false, motivo }
    PDF_CARTELLA: 'pdf_cartella',                   // { d } → { ok }: il file nella sua cartella
    PDF_PROGRAMMA: 'pdf_programma',                 // { d } → { ok }: il file col programma del computer
    PDF_RIPROVA: 'pdf_riprova',                     // { d } → { ok }: di nuovo dal web, dopo una rete caduta
    PDF_CHIEDI: 'pdf_chiedi',                       // { d, testo, riferimento? } → { ok }: la domanda va nella chat accanto
    PDF_VICINO: 'pdf_vicino',                       // { d, percorso, coda } → { ok }: un altro PDF nominato da un link relativo
    PDF_TITOLO: 'pdf_titolo',                       // { d, titolo } → { nome }: il titolo scritto in un documento senza nome
    PDF_DAL_RIQUADRO: 'pdf_dal_riquadro',           // (sito, dal visore del browser) {} → { ok }: il suo PDF nel lettore
    PDF_A_PARTE: 'pdf_a_parte',                     // { d, dove, sfondo } → { ok }: lo stesso documento al punto «#p=12&t=…», in una scheda sua
    // Solo pagine di Filo (#3489): { op, id, … } → { ok, … }. `prepara` ({ byte, nome } → { gettone }) e `trascina`
    // ({ gettone }) portano fuori la foto;
    // `anticipo` ({ byte }) → { si }: la foto può andare a un modello senza chiederlo; `limite` → { maxByte, formati, host } | null;
    // `presa` ({ gettone, esito: si|quale|niente }) risponde al comando `foto` di PANNELLO_APP_COMANDO;
    // dalla sola pagina delle foto: conserva (i passi), scrivi (la copia accanto), sostituisci, rimetti, vicina, mostra, dati,
    // mia ({ si }: nessun'altra scheda ha aperto lo stesso file dopo; se no scrivere è rifiutato con motivo 'altrove').
    FOTO_FILE: 'foto_file',
    FOTO_FINISCI: 'foto_finisci',                   // spinta: la scheda si chiude, la foto finisca di scrivere la sua copia
    // Il lettore dei file video (#3491): il video è quello della scheda che chiede, il messaggio non ne porta l'indirizzo.
    LETTORE_VIDEO: 'lettore_video',                 // { op, … } → { ok, … } (handlers/lettoreVideo.js)
    LETTORE_VIDEO_COMANDO: 'lettore_video_comando', // main → la scheda del video: { id, comando }; risponde con op «esito»
    LETTORE_VIDEO_VAI: 'lettore_video_vai',         // solo pagine di Filo: { t } → il video della finestra ci va; senza t → { ok, durata } del video davanti
    LETTORE_VIDEO_APRI: 'lettore_video_apri',       // { url, t } dal tasto destro su un video di una pagina → { ok }; con `prova` → { ok, si }: il sito lo dà anche da solo?
    LETTORE_VIDEO_APRI_FILE: 'lettore_video_apri_file', // solo pagine di Filo: { percorsi } lasciati sulla home → { ok }
    SFONDO_HOME_IMPOSTA: 'sfondo_home_imposta',     // solo pagine di Filo (#2649): { dataUrl } o { voce } (un'immagine che Filo mostra già: src e chi è) → { ok, rif } | { ok, superata } | { ok: false, frase }
    SFONDO_CAROSELLO: 'sfondo_carosello',           // solo pagine di Filo (#3498): { fai: aggiungi|togli|spegni, voce, src } → { ok, immagini, ogni, inMoto } | { ok: false, frase }
    SFONDO_A_PAROLE: 'sfondo_a_parole',             // solo pagine di Filo (#3498): { testo } o { azione } confermata → { ok, immagini, avviso } | { conferma, azione } | { ok: false, frase, immagini }
    // Il lettore audio (#3492): solo pagine di Filo, tranne APRI (dal tasto destro di un sito, dopo la scelta nel menu).
    LETTORE_AUDIO_LEGGI: 'lettore_audio_leggi',         // { id } → { ok, nome, percorso, stato, etichette, parti, impostazioni… }
    LETTORE_AUDIO_SALVA: 'lettore_audio_salva',         // { id, cambi } → { ok }; segni: { togli, metti }, il resto valori interi
    LETTORE_AUDIO_DIMENTICA: 'lettore_audio_dimentica', // { id, annulla? } → { ok, stato? }: testo, segni, ripetizione e punto
    LETTORE_AUDIO_RINOMINA: 'lettore_audio_rinomina',   // { id, nome, esatto? } → { ok, nome, prima } | { ok: false, frase }
    LETTORE_AUDIO_CARTELLA: 'lettore_audio_cartella',   // { id, scelte? } → { ok, brani, tipi, scelte }
    LETTORE_AUDIO_VAI: 'lettore_audio_vai',             // { id, nome, guarda? } → come LEGGI, per un brano della stessa cartella
    LETTORE_AUDIO_PROGRAMMA: 'lettore_audio_programma', // { id } → { ok }: lo apre il programma del computer
    LETTORE_AUDIO_TRASCRIVI: 'lettore_audio_trascrivi', // { id, ferma? } → { ok }; il testo arriva con LETTORE_AUDIO_TRASCRIZIONE
    LETTORE_AUDIO_TRASCRIZIONE: 'lettore_audio_trascrizione', // spinta → { id, fatti, totale, frasi, finito?, errore? }
    LETTORE_AUDIO_STATO: 'lettore_audio_stato',         // { id, suona, t, durata, titolo, tipo, prossimo } → { ok }
    LETTORE_AUDIO_COMANDO: 'lettore_audio_comando',     // spinta alla pagina → { comando: play|pausa|avanti|indietro3|divieto|cambiato, daAltri?, id? }
    LETTORE_AUDIO_ASCOLTO: 'lettore_audio_ascolto',     // { comando? } → { ok, ascolto }: la carta «In ascolto» della home
    LETTORE_AUDIO_ASCOLTO_CAMBIATO: 'lettore_audio_ascolto_cambiato', // spinta → { ascolto }
    LETTORE_AUDIO_APRI: 'lettore_audio_apri',           // { base64 | url | mediaId, nome, tipo } → { ok } | { ok: false, frase }
    // I file del computer nella vista codice dell'Editor (#1435), solo da filo://editor/: aprire (il primo nella scheda
    // che chiede se `qui`), leggere e riscrivere quelli dell'elenco. Regole: src/main/services/fileCodice.js.
    CODICE_SCEGLI: 'codice_scegli',               // { qui } → { ok, primo, aperti, errori: [{ motivo, nome, frase }] }
    CODICE_APRI_PERCORSI: 'codice_apri_percorsi', // { percorsi, qui } → come CODICE_SCEGLI
    CODICE_LEGGI: 'codice_leggi',                 // { id } → { ok, nome, percorso, testo, formato, mtimeMs } | { ok: false, motivo }
    // `mtimeMs`: il file com'era letto. `altra`: sul disco era cambiato, e quella è la versione che lo tiene.
    CODICE_SCRIVI: 'codice_scrivi',               // { id, testo, formato, mtimeMs } → { ok, mtimeMs, formato, altra? } | { ok: false, motivo }
    // Il file com'era prima che Filo lo scrivesse, e le versioni di mezzo (originaliFile.js).
    CODICE_ORIGINALE: 'codice_originale',         // { id } → { ok, originale: { quando, testo } | null, versioni: [{ id, quando, byte, come }] }
    CODICE_VERSIONE: 'codice_versione',           // { id, versione } → { ok, testo }
    CODICE_DIMENTICA: 'codice_dimentica',         // { id } → { ok }: via originale e versioni, il file resta
    CODICE_SALVA_COPIA: 'codice_salva_copia',     // { id, testo, formato, nome?, segui? } | { id, originale: true } → { ok, nome } | { annullato }; `segui`: anche l'`id` della copia
    CODICE_APRI_VICINO: 'codice_apri_vicino',     // { id, relativo } → { ok }: un file nominato da quello aperto, da un clic
    CODICE_APRI_FUORI: 'codice_apri_fuori',       // { id } → { ok }: col programma del sistema, mai un tipo che si esegue
    CODICE_TRASCINA: 'codice_trascina',           // { id } → { ok }: il file sotto il puntatore, verso un sito o una cartella
    SCHEDA_FILE: 'scheda_file',                   // barra → { tabId, cosa: 'cartella' | 'percorso' | 'codice' } → { ok }: il file di una scheda
    CODICE_SEGRETI_DETTI: 'codice_segreti_detti', // { parole } → { ok, segreti: [valore] }: quelli che il modello non vede
    CODICE_RISERVATI: 'codice_riservati',         // { testo } → { ok, tratti: [[inizio, fine]] }: dove il cancello dei modelli toglie
    CODICE_STATO: 'codice_stato',                // { id } → { ok, mtimeMs, byte } | { ok: false, motivo }
    CODICE_ELENCO: 'codice_elenco',               // {} → { ok, file: [{ id, nome, percorso, apertoAlle }] }
    CODICE_TOGLI: 'codice_togli',                 // { id } → { ok, voce }: esce dall'elenco, il file resta sul disco
    CODICE_RIMETTI: 'codice_rimetti',             // { voce } → { ok }: l'«Annulla» del togli
    CODICE_MOSTRA_NELLA_CARTELLA: 'codice_mostra_nella_cartella', // { id } → { ok }
    // Il lettore dei fogli di calcolo (#3495), solo da filo://foglio/ e solo per i file del suo elenco (services/fogli.js).
    FOGLIO_LEGGI: 'foglio_leggi',                 // { id } → { ok, nome, percorso, mtimeMs, vista, diTesto, dati | testo } | { ok: false, motivo }
    FOGLIO_STATO: 'foglio_stato',                 // { id } → { ok, mtimeMs } | { ok: false, motivo }
    FOGLIO_TIENI_VISTA: 'foglio_tieni_vista',     // { id, vista } → { ok }: filtri, ordine e punto, per la prossima apertura
    FOGLIO_COL_PROGRAMMA: 'foglio_col_programma', // { id } → { ok, detto? } | { ok: false, motivo, frase }
    FOGLIO_NELLA_CARTELLA: 'foglio_nella_cartella', // { id } → { ok }
    FOGLIO_COME_TESTO: 'foglio_come_testo',       // { id } → { ok }: un CSV nella vista codice dell'Editor
    // Un archivio o un file che Filo non mostra, aperto in filo://contenuto (#3496): solo da quella pagina, che nomina il
    // file col suo id. Un esito { ok: false } porta `frase`; `chiede` ({ titolo, testo, parti, okLabel }) vuole un sì, e
    // si rimanda con `confermato`: l'elenco dei `chiede` già accettati. Regole: services/archivi/contenuto.js, estrazione.js.
    CONTENUTO_STATO: 'contenuto_stato',           // { id, password? } → { ok, tipo: 'archivio' | 'password' | 'file', … }
    CONTENUTO_APRI: 'contenuto_apri',             // { id, nome, programma?, daFilo?, confermato? } → { ok, vai?, copia? }. `daFilo`: lo chiede il modello
    CONTENUTO_APRI_COSI: 'contenuto_apri_cosi',   // { id, daFilo?, confermato? } → il file della pagina col suo programma
    CONTENUTO_ESTRAI: 'contenuto_estrai',         // { id, nomi?, scegli?, dove?, confermato? } → { ok, nome, file, gettone, … }
    CONTENUTO_FERMA: 'contenuto_ferma',           // { id } → { ok }
    CONTENUTO_ANNULLA: 'contenuto_annulla',       // { id, gettone } → { ok, tolti, rimasti }
    CONTENUTO_AVANZA: 'contenuto_avanza',         // { id } → { ok, lavoro: { fatti, totale } | null, testi: { letti, totale, finito } | null, mancano, perche }
    CONTENUTO_PREPARA: 'contenuto_prepara',       // { id, nomi | intero } → { ok, gettone }: le copie per il trascinamento
    CONTENUTO_TRASCINA: 'contenuto_trascina',     // { id, gettone } → { ok }
    CONTENUTO_COPIA: 'contenuto_copia',           // { id, nomi } → { ok }: i file negli appunti
    CONTENUTO_CERCA: 'contenuto_cerca',           // { id, testo } → { ok, file: [{ nome, brano }], testi, mancano: { [motivo]: { quanti, nomi } }, perche }: dentro i testi letti
    CONTENUTO_TESTI: 'contenuto_testi',           // { id, max } → { ok, testo, letti, totale, nonLetti, finito, tagliato }: ciò che legge l'Aiuto
    CONTENUTO_POSTO: 'contenuto_posto',           // { id, posto } → { ok }: dove si era, per ritrovarlo
    CONTENUTO_MOSTRA: 'contenuto_mostra',         // { id, estratto? } → { ok }: nella cartella del sistema
    // I documenti dell'Editor dal più recente, per la sua carta nella home. Solo pagine filo://.
    EDITOR_RECENTI: 'editor_recenti',            // {} → { ok, totale, file: [{ id, titolo, modificato }] }
    EDITOR_DOCUMENTI_CAMBIATI: 'editor_documenti_cambiati', // broadcast {}: la collezione è cambiata, si rilegge
    // L'Editor che nasce dal campo della home (#2389): la bozza passa dal main, che prepara l'editor sotto la home e lo
    // porta davanti quando ha disegnato. Regia: src/main/services/editorDalCampo.js.
    EDITOR_DAL_CAMPO: 'editor_dal_campo',         // home → { testo, sfondo, velo: ms } → { ok, id }
    EDITOR_BOZZA: 'editor_bozza',                 // editor → { id } → { ok, testo } (una volta sola)
    EDITOR_BOZZA_PRONTA: 'editor_bozza_pronta',   // editor → { id, geometria }: ha disegnato il documento
    EDITOR_ARRIVO: 'editor_arrivo',               // main → home { id, geometria }: dove finisce il velo; { id, davanti }: com'è finita
    EDITOR_VELO_PRONTO: 'editor_velo_pronto',     // home → { id }: il velo è arrivato, l'editor può venire davanti
    EDITOR_BOZZA_RESA: 'editor_bozza_resa',       // main → home { id, testo }: l'editor non l'ha presa, torna nel campo
    EDITOR_RIENTRO: 'editor_rientro',             // main → home { daEditor }: la home torna davanti
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
