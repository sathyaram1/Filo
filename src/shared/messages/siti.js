// I messaggi di ciò che Filo fa dentro i siti: ricerca web, siti pericolosi, cookie, precarico, pubblicità, campi e
// password, eccezioni per sito, traduzione dei riquadri. Una parte di SN_MSG: la compone messages.js.

(function (global) {
  'use strict';
  const P = global.SN_MSG_PARTI || (global.SN_MSG_PARTI = {});

  P.siti = {
    WEB_SEARCH: 'web_search',                      // { query } → { ok, results: [{title,url,snippet}], provider }

    // === Rilevamento siti pericolosi (src/main/services/safebrowse/) ===
    // Il content script manda la URL corrente e gli indizi (campo password/pagamento); il main mostra l'avviso in una
    // vista sopra la scheda, i cui pulsanti non passano da questo canale, che i siti raggiungono (#813.5).
    // → { ok, level:'safe'|'sospetto'|'pericoloso', message:{title,body}|null, registrable }
    SAFEBROWSE_GET: 'safebrowse_get',              // { url, hasPassword?, hasPayment?, insecureForm? }
    // #965 — i link che la pagina mostra, ai soli controlli locali: il verdetto resta nel main, per il clic. Aperto ai
    // siti di proposito (lo manda il content script della pagina); la pagina non ne riceve i verdetti, solo il conto.
    // Oltre LOTTO_MAX link → { ok:false, error:'troppi', max }; un esame già in coda → { ok:false, error:'occupato' }.
    SAFEBROWSE_LINKS: 'safebrowse_links',          // { urls: string[] } → { ok, esaminati }
    // #1310 — solo pagine filo:// (Sicurezza): il giudizio AI fermo per il limite di spesa del mese. Lo stesso stato
    // arriva in broadcast alle pagine di Filo quando cambia.
    SAFEBROWSE_GIUDIZIO_STATO: 'safebrowse_giudizio_stato', // {} → { ok, fermo, motivo?, finoAl? }; broadcast { fermo, motivo?, finoAl? }
    // #1004 — la pagina, o un suo riquadro (il modulo di pagamento di un altro sito), mostra un campo password o carta:
    // il sito della scheda diventa delicato. Il sito lo dà il main, dalla scheda.
    CAMPI_DELICATI: 'campi_delicati', // { hasPassword, hasPayment } (campi a schermo) → { ok }
    // Solo pagine filo:// (Sicurezza): i siti segnati per un campo password o carta, e quelli che l'utente ne ha tolto.
    PAGINE_DELICATE_CAMPI: 'pagine_delicate_campi', // {} → { ok, siti: [{ sito, tolto }] }
    // La pagina principale di una scheda ha una password scritta dall'utente (#758): una scrittura verso il sito che
    // segue è l'invio di un accesso, e il sito entra fra quelli dove sei entrato.
    ACCESSO_CREDENZIALI: 'accesso_credenziali',    // {} → { ok }
    // La home aperta dal tasto destro sull'avviso chiede cosa le ha lasciato il main: la domanda a Filo sul sito o la
    // segnalazione del falso allarme, una volta sola. Solo pagine filo://. → { ok, richiesta: { tipo, testo } | null }
    CASA_RICHIESTA: 'casa_richiesta',
    CASA_RICHIESTA_PRONTA: 'casa_richiesta_pronta', // dal main alla home già davanti: c'è una richiesta da prendere (#4023)
    // #967 — i siti di cui l'utente si fida, solo da pagine filo://: `indirizzo` (l'«Apri comunque» di «Non trovo»)
    // entra ridotto dal main; `voci` escono (Sicurezza, «Annulla»). → { ok, entrati, usciti, elenco }
    SITI_FIDATI_IMPOSTA: 'siti_fidati_imposta', // { fidato, indirizzo? | voci?, avvisa? }

    // Geo-block, proposta inline: un contenuto bloccato in Italia su un tab con login attivo non
    // si riprova in silenzio, si propone — «In questa tab dovrai rifare l'accesso», con Apri/No.
    GEO_PROPOSE: 'geo_propose',                     // → { url, country, countryLabel }
    // Cosa fanno le due risposte alla proposta: regola in src/main/tabs/tabGeoBlock.js.
    GEO_PROPOSE_ACCEPT: 'geo_propose_accept',       // { url, country } → { ok, country }
    GEO_PROPOSE_DISMISS: 'geo_propose_dismiss',     // { url } → { ok }

    // === Gestione cookie / consenso (src/content/cookies.js) ===
    // { url, frame: 'top'|'sub' } → { mode, off (su questo sito l'utente vuole i banner), index (rilevatori
    // Consent-O-Matic), cosmetic (solo 'top': regole EasyList Cookie del sito), seen ('hidden' se sul sito
    // Filo ha già nascosto un banner senza «rifiuta») }.
    COOKIES_CONFIG: 'cookies_config',
    // Broadcast main→content quando la modalità o i siti coi banner cambiano: il content rilegge la config.
    COOKIES_CONFIG_UPDATE: 'cookies_config_update', // → { mode }
    // Aperti alle pagine web di proposito: li chiede il content script di ogni sito, e non portano dati
    // dell'utente. La regola Consent-O-Matic è pubblica; l'esito vale solo per la scheda di chi lo manda.
    COOKIES_RULE: 'cookies_rule',                   // { name } → { ok, rule }
    COOKIES_OUTCOME: 'cookies_outcome',             // { outcome: 'rejected'|'hidden'|'unconfirmed'|'answer', cookies?, storage? } → { ok }
    COOKIES_BANNER_TOKENS: 'cookies_banner_tokens', // { ids, classes } → { ok, selectors } (quelli della lista)
    // Da qualunque frame della scheda: l'utente ha mandato una password scritta da lui. Decide il main se l'accesso è
    // riuscito e se proporre «Resta connesso» (tabs/tabRestaConnesso.js); vale per il sito della scheda.
    COOKIES_ACCESSO: 'cookies_accesso',             // {} → { ok }
    // Un riquadro con un banner che non ha «rifiuta» lo dice al main, che passa alla pagina l'indirizzo del riquadro
    // suo figlio da nascondere: fra frame si passa dal main, una postMessage la saprebbe scrivere anche il sito.
    COOKIES_FRAME_BANNER: 'cookies_frame_banner',   // (riquadro) {} → { ok }
    COOKIES_HIDE_FRAME: 'cookies_hide_frame',       // main → pagina { url, origin }
    // Il riquadro di un banner sta per premere: la pagina fotografa i suoi cookie, la risposta la scrive spesso lei (#1279.2).
    COOKIES_ANSWER_BASE: 'cookies_answer_base',     // (riquadro) {} → { ok } dopo la foto
    // #760 — riquadro di terzi rotto dai cookie che Filo rifiuta. Il riquadro dice cosa mostra; il servizio e la
    // pagina li ricava il main dal mittente, mai dal messaggio. La proposta la disegna la pagina, la risposta la
    // valida il main sul gettone che ha dato lui.
    RIQUADRO_COOKIE_SEGNALA: 'riquadro_cookie_segnala', // (riquadro) { testo, parole, media, password, larghezza, altezza } → { ok }
    RIQUADRO_COOKIE_STATO: 'riquadro_cookie_stato',     // (riquadro) {} → { ok, nome, consentito, proponibile }
    RIQUADRO_COOKIE_CAMBIA: 'riquadro_cookie_cambia',   // (riquadro, tasto destro) { attiva } → { ok }
    RIQUADRO_COOKIE_PROPONI: 'riquadro_cookie_proponi', // main → pagina { token, nome, url, origin }
    RIQUADRO_COOKIE_RITIRA: 'riquadro_cookie_ritira',   // main → pagina { token }
    RIQUADRO_COOKIE_AGGIORNA: 'riquadro_cookie_aggiorna', // main → riquadri: l'elenco o la modalità sono cambiati
    RIQUADRO_COOKIE_RISPOSTA: 'riquadro_cookie_risposta', // (pagina) { token, si } → { ok }
    // Solo pagine filo:// (Sicurezza): cosa Filo ha fatto coi banner, sito per sito, nel profilo della finestra.
    COOKIES_SITES: 'cookies_sites',                 // {} → { ok, sites: [{ site, rejected, hidden, at }] }
    // Solo pagine filo:// (Sicurezza): «Apri da un altro paese» ha un fornitore? E con quale host.
    PROXY_STATUS: 'proxy_status',                   // {} → { ok, configured, providerHost }

    // === Precarico dei link (#1985, src/content/precarico.js) ===
    // Aperti alle pagine web di proposito: il content script chiede se i link a schermo possono partire adesso
    // (interruttore, scaricamenti in corso, spina staccata) e quali link a schermo fanno un'azione. Il giudizio spende:
    // il main lo nega in incognito, sulle pagine che i livelli di privacy tengono a casa e oltre il tetto per scheda.
    PRECARICO_STATO: 'precarico_stato',             // {} → { ok, visibili, giudizio, motivo, pagina }
    // #1986 — il link su cui il mouse è fermo: il main ne costruisce la pagina nascosta. `url` vuoto: la butta.
    // `clic`: l'utente ha cliccato quel link (true), o con quel clic sta partendo un modulo (false).
    PRECARICO_PAGINA: 'precarico_pagina',           // { url, clic? } → { ok, motivo }
    PRECARICO_GIUDICA: 'precarico_giudica',         // { links: [{ url, testo }] } → { ok, giudizi: ['pagina'|'azione'|null], motivo }
    // #349.3 — il clic appena arrivato è caduto su un pulsante che dice un'azione: una lettura che parte subito dopo vale
    // come un invio. Nient'altro, e da sola non fa niente: la pagina può mandarla quando vuole.
    PRECARICO_AZIONE: 'precarico_azione',           // {} → { ok }
    // Solo dal main alle schede di un sito (#349.3): l'utente gli ha appena mandato qualcosa. Le pagine preparate si
    // buttano, e si rifanno quando `inCorso` è falso, a risposta arrivata.
    PRECARICO_SCADUTO: 'precarico_scaduto',         // { inCorso }

    // === Pubblicità dei video da saltare (#737, src/content/adSkip.js) ===
    // Aperti alle pagine web di proposito: li chiede il content script di ogni frame, e non portano dati dell'utente.
    // `clicVero` dice se questo frame può chiedere il clic vero: il frame principale di una scheda su YouTube, o il
    // lettore di YouTube incorporato (lì il clic parte quando ogni frame sopra di lui ha confermato il punto).
    // `veloce` è il selettore del lettore in pubblicità, da mandare avanti veloce: solo su YouTube, altrove vuoto.
    AD_SKIP_CONFIG: 'ad_skip_config',               // {} → { ok, enabled, clicVero, veloce }
    // Il «Salta» premuto dal main con un clic vero nel punto dato (px CSS del frame); il main ricontrolla
    // interruttore, frame e sito, e ne dà uno ogni 800 ms per scheda. Dal lettore incorporato porta anche il suo tag.
    AD_SKIP_CLICK: 'ad_skip_click',                 // { x, y, tag? } → { ok, code? }
    // Main→un solo frame sopra il lettore: dove cade nella tua vista il punto (x, y) del riquadro figlio con quel tag
    // e quell'origine? Il content script risponde con AD_SKIP_HERE.
    AD_SKIP_WHERE: 'ad_skip_where',                 // { id, tag, origine, x, y }
    AD_SKIP_HERE: 'ad_skip_here',                   // { id, x, y, tag } | { id, code } → { ok }
    // Broadcast main→content quando l'interruttore cambia: il content rilegge la config.
    AD_SKIP_CONFIG_UPDATE: 'ad_skip_config_update',

    // === La proposta sotto un campo: email dell'account (#1124) e dati salvati (#1762), src/content/propostaEmail.js ===
    // Aperto ai siti di proposito: lo manda il content script del frame dove l'utente è entrato in un campo. Porta il
    // campo (tipo di SN_CAMPO_CREDENZIALI, misure in px CSS della scheda, valore; di una password solo `pieno`) e non
    // riceve mai cosa si propone: lo disegna il main in una vista sopra la scheda. `segui:false` = qui non si propone.
    // Dentro un riquadro di un'altra origine `ancora` è il segno mandato al documento sopra, che risponde con 'riquadro'.
    PROPOSTA_EMAIL: 'proposta_email',               // { fase:'campo', campo, tipo, forma, utente, motivo, x, y, w, h, valore, digitato, pieno, ancora } | { fase:'via', campo } | { fase:'riquadro', ancora, x, y, s, su } → { ok, segui }
    // Main→il solo frame del campo, dopo la scelta dell'utente (clic o Invio sulla proposta): l'unico momento in cui il
    // valore arriva alla pagina, e solo quello di quel campo. `poi`: i tipi di campo dove portare il fuoco dopo.
    PROPOSTA_EMAIL_RIEMPI: 'proposta_email_riempi', // { campo, valori, poi }

    // === Password, indirizzi e carte salvati (#1762, src/main/services/cassaforte.js) ===
    // Aperti ai siti: la risposta non porta mai niente di salvato, solo se è andata, quante voci ci sono e se il sito è escluso.
    CREDENZIALI_INVIATE: 'credenziali_inviate',   // { fase:'inviato', accessi, indirizzi, carte } | { fase:'esito', andati, pagina }
    CREDENZIALI_STATO: 'credenziali_stato',       // { tipo } → { ok, genere, quante, escluso }
    CREDENZIALI_SITO: 'credenziali_sito',         // { fai:'apri'|'aggiungi'|'mai'|'riammetti', tipo } → { ok }
    // Main→pagina: c'è una proposta in attesa, il modulo è ancora lì? Risponde con CREDENZIALI_INVIATE fase 'esito'.
    CREDENZIALI_ESITO: 'credenziali_esito',
    // La risposta all'avviso della barra: solo dalla barra.
    CREDENZIALI_PROPOSTA: 'credenziali_proposta', // { id, fai:'salva'|'mai' }
    // Solo da filo://password/ (handlers/credenziali.js): l'unica porta da cui un segreto arriva a una pagina di Filo.
    PASSWORD_PAGINA: 'password_pagina',           // { op, … } → { ok, … }
    PASSWORD_CAMBIATE: 'password_cambiate',       // broadcast {} alle pagine di Filo: rileggete

    // === Il testo dei campi che non si perde (#2378, src/content/testoDeiCampi.js) ===
    // Aperto ai siti di proposito: lo manda il content script del frame, e la pagina la ricava il main dal frame che
    // parla, mai dal messaggio. `segui:false` = qui non si conserva niente. `valore` vuoto toglie il campo.
    // 'sospeso': testo scritto e non ancora spedito, la chiusura della scheda lo aspetta; 'ce': c'è testo per questo frame?
    // 'partito': il messaggio è stato inviato e la pagina è già un'altra, o si scopre dopo; con `valore` solo se è ancora quel testo.
    // Con `attesa` { da, testo, mandato, tolto } lo dice la risposta del sito: riuscita lo toglie, un no lo rimette se `tolto`.
    TESTO_CAMPI: 'testo_campi',                     // { fase:'partito', pagina, firme, valore, attesa } → { ok } | { fase:'leggi' } → { ok, segui, campi:[{ firma, valore }] } | { fase:'scrivi', campi:[{ firma, valore }] } → { ok, segui, troppo } | { fase:'sospeso' } → { ok, segui } | { fase:'ce' } → { ok, ce }
    // Dalle Preferenze (solo Filo): quanti testi ci sono, quali, via uno (e il suo annullo) o tutti.
    TESTO_CAMPI_STATO: 'testo_campi_stato',         // {} → { ok, pagine, campi }
    TESTO_CAMPI_ELENCO: 'testo_campi_elenco',       // {} → { ok, pagine, campi, testi: [{ pagina, firma, valore, t }] }
    TESTO_CAMPI_TOGLI: 'testo_campi_togli',         // { pagina, firma } → { ok, tolto, pagine, campi }
    TESTO_CAMPI_RIMETTI: 'testo_campi_rimetti',     // { pagina, firma, valore } → { ok, rimesso, pagine, campi }
    TESTO_CAMPI_CANCELLA: 'testo_campi_cancella',   // {} → { ok, pagine, campi }

    // === Il menu che un sito si disegna da sé (#975, src/preload/menu-del-sito.js) ===
    // Aperti ai siti di proposito: li manda il content script dal menu di Filo, e il sito lo ricava il main dal
    // frame che parla, mai dal messaggio. Da una superficie di Filo (Preferenze, l'avviso della proposta) `sito`
    // dice quale.
    MENU_DEL_SITO_SCELTO: 'menu_del_sito_scelto',   // (sito) {} → { ok, proposto }: «Menu di <sito>» ha aperto il suo menu
    MENU_DEL_SITO_IMPOSTA: 'menu_del_sito_imposta', // { attivo, sito? (solo da Filo), avvisa? } → { ok, sito, siti }
    ICONA_DEL_SITO: 'icona_del_sito',               // (sito) {} → { ok, icona: data:image/… } l'icona della scheda, per il menu a icone (#2555)
    // Filo spento o riacceso su un sito dal tasto destro (#843): da un sito vale per la sua scheda, che ricava il main.
    FILO_SPENTO_IMPOSTA: 'filo_spento_imposta', // { spento, siti? (solo da Filo), avvisa? } → { ok, sito, siti, cambiati }
    // Le eccezioni per sito (#1813): da un sito valgono per la sua scheda, che ricava il main; da Filo `tabId` o `url`.
    ECCEZIONE_SITO: 'eccezione_sito', // { chi: pubblicita|popup|bloccati|riquadro|bloccoSiti, dentro, tabId?, url?, voce? (solo da Filo), avvisa? } → { ok, sito, cambiata }
    ECCEZIONI_SITO_STATO: 'eccezioni_sito_stato', // { tabId? (solo da Filo) } → { web, sito, pubblicita, bloccato, bloccabile }
    RIQUADRO_NASCONDI: 'riquadro_nascondi', // (sito) { selettore, nota } | { incorporato: true } (da un riquadro incorporato) → { ok } il riquadro sotto il tasto destro, ricordato per il sito
    RIQUADRO_NEL_PUNTO: 'riquadro_nel_punto', // (main → pagina) { x, y } nasconde il riquadro incorporato in quel punto della pagina
    STRUMENTI_ISPEZIONA: 'strumenti_ispeziona', // (sito) {} → { ok } apre gli strumenti per sviluppatori sull'elemento sotto il tasto destro (#981)
    RIQUADRI_PER_TESTO: 'riquadri_per_testo', // (pagina) {} → { regole: [{ selettore, nota }] }; (main → pagina) { regole } quando cambiano

    // Azione di PAGINA invocata dal menu dentro un riquadro: il main la rilancia nel frame
    // principale. ORIGINE senza gate di proposito: resta nella STESSA scheda, voce già lì.
    RUN_IN_TOP_FRAME: 'run_in_top_frame',

    // La traduzione passa parola ai riquadri incorporati: passa dal main perché è l'unico a
    // conoscere l'albero dei frame — una postMessage la saprebbe scrivere anche il sito.
    TRANSLATE_FRAMES: 'translate_frames',
    // Il riquadro riferisce a chi lo ospita: `ack` che si è fatto vivo, `end` quanto è rimasto
    // in lingua originale. Senza, l'avviso finale non saprebbe se una parte è rimasta fuori. `aperta`: lì dentro l'utente
    // ha aperto una sezione, e la pagina indice un altro giro (#1290.5). Fuori da un giro, `nuovo` e `fatto`: il sito ha
    // scritto altro testo lì dentro, e non ce n'è più; lì `runId` è la chiave del riquadro.
    FRAME_TRANSLATE_DONE: 'frame_translate_done',

    // Contropartita di RUN_IN_TOP_FRAME: arriva SOLO al frame principale della
    // scheda e gli fa eseguire l'azione di pagina chiesta da un riquadro. { iconId }
    TOP_FRAME_COMMAND: 'top_frame_command',
    // Un altro frame della stessa scheda ha aperto il suo menu: chiudi il tuo. Gli eventi del
    // mouse non attraversano il confine di un iframe, e i due resterebbero aperti insieme.
    CLOSE_OTHER_MENUS: 'close_other_menus',
    // Contropartita di TRANSLATE_FRAMES: arriva a ogni riquadro della scheda e
    // gli fa tradurre (o riportare all'originale) se stesso. { mode, runId, daSola }
    FRAME_TRANSLATE: 'frame_translate',
    // Contropartita di FRAME_TRANSLATE_DONE: arriva al SOLO frame principale e
    // gli porta il resoconto di un riquadro. { runId, phase, frames, n, caricato, applied, left }
    FRAME_TRANSLATE_REPORT: 'frame_translate_report',
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
