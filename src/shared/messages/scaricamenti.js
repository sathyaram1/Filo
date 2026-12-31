// I messaggi di immagini, media, scaricamenti e nomi dei file. Una parte di SN_MSG: la compone messages.js.

(function (global) {
  'use strict';
  const P = global.SN_MSG_PARTI || (global.SN_MSG_PARTI = {});

  P.scaricamenti = {
    // Le due foto (pagina e barra) vanno solo alla pagina in vista, che inquadra sé stessa: services/fotoDellaPagina.js.
    // { leggera? } → { ok, dataUrl? } (leggera: JPEG ai pixel che si vedono); { perModello } → JPEG leggero coperto, o
    // { code: 'coperture', motivo }; { copiaPerModello } → { dataUrl, perModello: PNG coperta o null }; { perSegnalazione }
    // (feedback, #2116.3) → PNG coi soli password e carta coperti, anche dentro i riquadri di altri siti, o lo stesso `code`.
    CAPTURE_VISIBLE_TAB: 'capture_visible_tab',
    // Main→un solo riquadro: cosa copriresti qui dentro? Risponde extractContext.js, che ricorda le password rese visibili.
    RIQUADRO_SEGRETI: 'riquadro_segreti',           // { id }
    RIQUADRO_SEGRETI_QUI: 'riquadro_segreti_qui',   // { id, campi, ripetuti } (rettangoli nel riquadro, mai un valore) → { ok }
    // Il contagocce su tutto lo schermo, o sulla pagina che chiede quando lo schermo non si fotografa (src/main/contagocce.js).
    // → { ok, hex ('' = rinuncia), nota? } | { ok: false, code }.
    CONTAGOCCE: 'contagocce',
    // "Salva immagine come…" dal menu contestuale. Instradato dal main
    // (session download + will-download) perché l'attributo `download` di un
    // <a> lato pagina è onorato da Chromium SOLO per URL same-origin/blob:/
    // data:: per un'immagine su un altro dominio (la stragrande maggioranza)
    // veniva ignorato e la scheda NAVIGAVA sull'immagine senza scaricare nulla
    // (#274). { url } → { ok, path?, filename? } | { ok:false, cancelled?, error? }
    // (la risposta arriva a download concluso/annullato).
    DOWNLOAD_IMAGE: 'download_image',
    // #711 — che cosa DICHIARA un'immagine sulla propria origine (credenziali
    // C2PA firmate, etichetta IPTC/XMP, parametri di generazione nei PNG).
    // Letto in locale, niente modelli; la sola rete è l'elenco ufficiale dei
    // firmatari, che il main rinfresca per conto suo. Aperto anche ai content
    // script: la risposta parla SOLO dei byte che la pagina ha appena mandato.
    // { dataUrl } → { ok, frase, forte, origine, prova, dichiarante, firmatario, avvisi }
    IMAGE_PROVENANCE: 'image_provenance',
    // #946 — i byte originali di un'immagine di un'altra origine (le foto stanno quasi
    // sempre su un CDN), che lo script di pagina non può leggere. Scaricati nel main
    // come «Salva immagine come…», con Referer e cookie della scheda. Restituisce solo immagini.
    // { url } → { ok, dataUrl } | { ok:false, error, tooBig?, notImage? }
    IMAGE_BYTES: 'image_bytes',
    // #1623.1 — un'immagine presa da una pagina e lasciata in una chat di Filo, per conto della scheda da cui è partita.
    // { url } → { ok, dataUrl } | { ok:false, motivo }
    IMMAGINE_TRASCINATA: 'immagine_trascinata',
    // #1307 — se Filo non contatterebbe il sito di un link (sospetto, o in lista), senza contattarlo.
    // { url } → { bloccato?: 'blacklist'|'lists', host?, sospetto? } | {}
    LINK_FERMATO: 'link_fermato',
    // #1816 — l'avviso del tasto destro su un link: lo calcola il main, che ha i marchi e i siti più visitati.
    // { url } → { codici: string[], grave: boolean, avviso: string }
    LINK_ESAME: 'link_esame',
    // #946 — «Copia immagine» appena scritta negli appunti: gli appunti la ricodificano
    // e ne perdono le etichette, quindi il main ricorda l'esito letto sull'originale
    // per i pixel della copia, e la chat lo ritrova quando la si incolla.
    // { originale, copia } (data URL) → { ok, ricordata }
    IMAGE_COPIED: 'image_copied',
    // "Salva video/audio come…" dal menu contestuale su <video>/<audio>.
    // Stesso identico cammino di DOWNLOAD_IMAGE (il download avviene nel main
    // con Referer + cookie della scheda): cambia solo il tipo di file, che
    // decide il nome di ripiego e l'header Accept.
    // { url, kind:'video'|'audio' } → { ok, path?, filename? } | { ok:false, cancelled?, error? }
    DOWNLOAD_MEDIA: 'download_media',
    // #1660 — la sorgente di «Trascrivi», tenuta dal main per il riquadro: { base64?, url?, politiche? } → { ok, id }
    TRASCRIVI_MEDIA_PREPARA: 'trascrivi_media_prepara',
    // #1488 — «Salva video come…» su un video in streaming: lo scarica yt-dlp dall'indirizzo del riquadro che chiede, o
    // da `indirizzo` (quello del video cliccato) se è dello stesso sito.
    // { kind:'video'|'audio', titolo, indirizzo? } → { ok, path, filename } | { ok:false, cancelled? , motivo?, frase?, spento? }
    SAVE_STREAMING_VIDEO: 'save_streaming_video',
    // "Salva file" dal menu contestuale su un link a un file (#410.2). NON
    // scarica byte a mano come DOWNLOAD_IMAGE/MEDIA: fa partire il download
    // NATIVO della scheda (webContents.downloadURL), così passa per
    // l'intercettazione will-download di #410.1 e ottiene ESATTAMENTE lo stesso
    // trattamento del clic sul link — avanzamento in barra, salvataggio in
    // cartella Download, avviso finale, voce in cronologia (parità dei cammini).
    // { url, diFilo, parole } → { ok } | { ok:false, error, frase }. `diFilo`: il collegamento l'ha scritto un modello
    // di Filo, e lo scaricamento passa dalla porta delle uscite (#810).
    DOWNLOAD_LINK: 'download_link',
    // Download nativi della navigazione, RISERVATI alle superfici interne: la cronologia espone
    // i percorsi assoluti e i comandi aprono file, quindi da http(s) l'handler dice 'forbidden'.
    DOWNLOADS_LIST: 'downloads_list',
    // Svuota la cronologia dei download CONCLUSI (gli attivi restano). → { ok, items }
    DOWNLOADS_CLEAR: 'downloads_clear',
    // Rimuove UNA voce dalla cronologia. { id } → { ok, items }
    DOWNLOAD_REMOVE: 'download_remove',
    DOWNLOAD_RIMETTI: 'download_rimetti',
    // Apre il file scaricato col programma di sistema. Su un PROGRAMMA (#588)
    // risponde { ok:false, needsConfirm:true, text } finché non arriva
    // { id, confirmed:true }: aprirlo lo esegue, e chi lo fa deve saperlo.
    // { id, confirmed? } → { ok } | { ok:false, error }
    DOWNLOAD_OPEN_FILE: 'download_open_file',
    // #588 — risposta alla conferma di uno scaricamento in attesa (un programma
    // fermo fuori dalla cartella Download). { id, allow } → { ok, items }
    DOWNLOAD_CONFIRM: 'download_confirm',
    // Mostra il file nella cartella (evidenziato). { id } → { ok } | { ok:false, error }
    DOWNLOAD_OPEN_FOLDER: 'download_open_folder',
    // Comandi sul download in corso. { id } → { ok }
    DOWNLOAD_CANCEL: 'download_cancel',
    DOWNLOAD_PAUSE: 'download_pause',
    DOWNLOAD_RESUME: 'download_resume',
    // #1287 — rifà uno scaricamento fallito nella stessa voce. { id } → { ok, items } | { ok:false, error, items }
    DOWNLOAD_RIPROVA: 'download_riprova',
    // «Ri-scarica»: una copia nuova dallo stesso indirizzo, nella sessione del file. { id } → { ok, items } | { ok:false, error, items }
    DOWNLOAD_RISCARICA: 'download_riscarica',
    // #588.8 — fa partire il trascinamento di sistema del file scaricato dalla superficie che lo chiede. { id } → { ok }
    DOWNLOAD_TRASCINA: 'download_trascina',
    // #1287 — la risposta della finestra in incognito che si chiude con scaricamenti in corso: solo dalla sua barra.
    // { scelta: 'finire' | 'annulla' } → { ok }
    DOWNLOAD_CHIUSURA: 'download_chiusura',
    // #950 — rimette il nome con cui lo scaricamento era arrivato. { id } → { ok, nome } | { ok:false, frase }
    DOWNLOAD_RIMETTI_NOME: 'download_rimetti_nome',
    // #950 — nome sensato a un file dell'utente. Toccano il disco e rispondono con percorsi assoluti: solo dalle
    // superfici di Filo (soloFilo), mai da un sito. Il percorso arriva intero, o come { downloadId }.
    // {} → { disponibile } (c'è un modello: la voce del menu compare solo allora)
    FILE_NOME_STATO: 'file_nome_stato',
    // { percorso | downloadId } → { ok, percorso, nome, base, ext, proposta } | { ok:false, errore, frase, nome, base, ext }
    FILE_NOME_PROPONI: 'file_nome_proponi',
    // { percorso | downloadId, nome } → { ok, da, a, nome, prima } | { ok:false, errore, frase }
    FILE_RINOMINA: 'file_rinomina',
    // { coppie: [{ attuale, prima }] } → { ok, esiti }
    FILE_RIMETTI_NOMI: 'file_rimetti_nomi',
    // #1909.2 — dal cestino al posto di prima: { file: [{ percorso, ino, quando }], chat } → { ok, esiti }
    FILE_RIMETTI_DAL_CESTINO: 'file_rimetti_dal_cestino',
    // #947 — il bottone di un file in chat: aprirlo col programma del sistema (solo documenti e immagini: un programma
    // aperto è un programma eseguito) e mostrarlo nella sua cartella. Toccano il sistema: solo da Filo (soloFilo).
    // { percorso } → { ok } | { ok:false, errore, frase }
    FILE_APRI: 'file_apri',
    FILE_MOSTRA_CARTELLA: 'file_mostra_cartella',
    // Segnale BROADCAST main→superfici: "la cronologia scaricamenti è cambiata"
    // (parte/avanza/finisce un download). VOLUTAMENTE contentless (nessun nome
    // file né percorso): la pagina filo://downloads lo riceve e ri-legge la
    // lista dal canale DOWNLOADS_LIST (che è gated alle sole superfici interne).
    // Il broadcast raggiunge anche le schede di siti esterni: mandarci i dati
    // esporrebbe i percorsi ASSOLUTI su disco, quindi qui viaggia solo il tipo.
    DOWNLOADS_UPDATED: 'downloads_updated',
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
