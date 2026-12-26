# Un testo scritto in una casella si salva da solo, o lo perdi

[← Tutti i pattern](../PATTERNS.md)

Una casella dove l'utente scrive deve spedire quello che c'è dentro da
**qualunque uscita**: dopo una pausa mentre scrive, quando il cursore la lascia,
e prima di ogni azione che porta via il pannello. Se l'unica strada è il tasto
"Salva", tutte le altre buttano via il testo in silenzio.

Il caso: nella dashboard di gestione la riga per chi ha segnalato si spediva solo
col suo tasto. Scriverla e poi premere "Risolto" — il gesto più naturale che
esista, perché quella riga si scrive proprio mentre si chiude la segnalazione —
mandava via il solo cambio di stato: al mittente arrivava la chiusura senza
nessuna riga, e il testo appena scritto non esisteva più. Le porte erano tre, e
tutte finivano nello stesso punto: il pannello si ridipinge e riempie la casella
col valore salvato.

- **Ogni porta si chiude nello stesso punto.** Non basta far partire la frase
  insieme al tasto: portano via il pannello anche il clic sulla stessa scheda
  nella lista, il cambio di sezione, l'apertura di un'altra scheda. Il
  salvataggio va messo dove il pannello cambia padrone, prima che l'indirizzo
  di destinazione cambi: un istante dopo, quel testo finirebbe sull'elemento
  sbagliato.
- **L'azione che chiude aspetta la scrittura, e non parte se fallisce.** Se la
  frase non arriva a destinazione, cambiare stato la perde per sempre: meglio
  fermarsi, dirlo, e lasciare il testo davanti agli occhi.
- **"È cambiato qualcosa?" si chiede a quello che è PARTITO, non a quello che la
  pagina ricorda.** Finché la risposta non torna, il valore memorizzato è ancora
  quello di prima: un ripensamento scritto in quella finestra verrebbe
  inghiottito. E una scrittura fallita lascia il valore IGNOTO, che non combacia
  con niente: da lì si riprova.
- **Il salvataggio automatico tocca solo quello che l'utente ha scritto lui.**
  Senza questa guardia, girare fra gli elementi riscriverebbe testi che nessuno
  ha toccato, ripuliti degli spazi o tagliati al limite del campo.
- **Il tasto esplicito resta, e risponde sempre.** Premuto quando non c'è più
  niente da spedire dice che la riga è a destinazione, non "nessuna modifica":
  chi lo preme vuole sapere se il suo testo è arrivato.
- **Dove:** `salvaFraseSubito`, `salvaFraseAutomatico`, `fraseAlSicuro`,
  `applyAction` in `src/pages/manage/manage.js`. Test:
  `tests/manage-frase-non-si-perde.spec.mjs`.

## La stessa regola quando a ridipingere è qualcosa che arriva da fuori

Nella bacheca il form «Ancora rotto?» si apriva dentro una scheda, e la lista
delle schede si ricostruisce da zero a ogni `renderList()`. A chiamarlo non è
solo l'utente: lo chiamano anche il caricamento dei dati che finisce, un voto
che torna dal server e un login. Chi stava scrivendo la spiegazione si vedeva
sparire form e testo, senza un messaggio: nessuna «uscita» era stata premuta,
eppure il testo era perso lo stesso.

- **Quello che l'utente ha aperto e scritto vive FUORI dal nodo che muore.** Un
  form ricostruito rilegge apertura e testo da uno stato tenuto per id, e lo
  butta solo su «Annulla» o a invio riuscito.
- **Anche il cursore è roba dell'utente.** Ridipingere sposta il fuoco altrove:
  si salvano fuoco e selezione prima di svuotare, e si rimettono dopo.
- **Un caricamento partito prima e arrivato dopo è vecchio.** Se nel frattempo
  le schede sono state decise da qualcun altro, la risposta della rete non le
  sostituisce: vincerebbe l'ordine d'arrivo invece dell'intenzione.
- **Dove:** `bozzeRiapertura`, `renderReopen`, `renderList` e `loadData` in
  `src/pages/board/board.js`. Test: i due casi sul ridisegno in
  `tests/board-reopen.spec.mjs`.

## Quando l'uscita è chiudere la scheda

In Sicurezza le liste di domini si salvavano solo al `change`, cioè quando il
cursore lasciava il campo dentro la pagina. Chi scriveva un sito e passava a
un'altra scheda, o la chiudeva, perdeva la riga: la vedeva scritta, provava il
sito e concludeva che la lista non funzionava (#590.2).

- **Chiudere una scheda non dà alla pagina nessun evento.** Filo la chiude con
  `webContents.close()`: niente `beforeunload`, `pagehide` o `visibilitychange`.
  Per questo una pagina con caselle scritte e non spedite lo dice al main
  (`CASELLE_IN_SOSPESO`, al primo carattere e quando ha spedito): chiudendo la
  sua scheda il main toglie la vista, le manda `TAB_IN_VISTA` falso e chiude la
  pagina quando risponde «niente più», al più dopo due secondi
  (`src/main/tabs/chiusuraConCaselle.js`, #666). Chi spedisce manda il suo
  messaggio senza `await` davanti, così arriva prima del «niente più». Le prove
  chiudevano con `filoShell.tabs.close` senza nessun fuoco perso: prima di
  questo il numero si perdeva. Lo stesso vale per la finestra chiusa e per
  l'uscita da Filo (sezione in fondo).
- **Quindi il testo parte mentre si scrive**, dopo una pausa breve, e subito al
  primo segno di uscita: il Ctrl, Cmd o Alt premuto da solo (arriva alla pagina
  prima della lettera di Ctrl+W, Ctrl+Tab o Alt+cifra, che il main si tiene), il
  fuoco che esce dalla finestra, la scheda che esce di vista.
- **Il Ctrl non è sempre un segno nuovo.** Chi incolla e chiude tiene il Ctrl
  giù da prima dell'incolla (Ctrl+V e subito Ctrl+W, o Cmd+V e Cmd+Q): fra la
  modifica e la chiusura alla pagina non arriva niente. Aspetta la pausa solo chi
  batte un carattere; incolla, trascinamento, taglio, annulla e parola cancellata
  col Ctrl partono subito (si riconoscono dall'`inputType` dell'evento `input`).
- **In una scheda di Filo il cambio di scheda non è `visibilitychange`.**
  `document.hidden` resta falso anche in secondo piano: l'uscita e il ritorno
  li annuncia il main col broadcast `TAB_IN_VISTA`. `visibilitychange` scatta
  solo quando la pagina si ricarica o si naviga altrove.
- **L'avviso sulle righe sbagliate aspetta l'uscita vera, e si accende anche se
  il testo è già partito.** Mentre si scrive, «faceb» è una riga a metà; il
  fuoco che esce per un menu del tasto destro non è un'uscita.
- **Una riga scartata non sparisce.** Quello che non è un dominio non blocca
  niente, ma si salva a parte e torna nella casella con l'avviso: chi scrive
  «facebook» e chiude con Ctrl+W l'avviso non l'ha mai visto. Torna al posto in
  cui era scritta: si salva con quanti domini validi la precedevano.
- **Tutte le caselle della pagina passano dallo stesso punto.** Una casella si
  iscrive fra quelle da spedire e ne eredita pausa e uscite. La terza porta di
  #590.2 era una casella rimasta fuori: quella dei siti fidati per i cookie,
  perché aveva il suo «Aggiungi».
- **Una casella con «Aggiungi» è una casella anche lei.** Il sito scritto vale
  subito, anche senza il tasto; all'uscita vera passa nell'elenco, dove lo si
  ritrova riaprendo la pagina. Quello che non è un dominio si salva come bozza e
  torna nella casella con l'avviso.
- **Quello che parte mentre si scrive è uno stato a metà.** Chi lo riceve lo
  salva e lo usa per le aperture nuove, ma non ne trae effetti visibili altrove
  finché non tiene. Cancellata e riscritta l'ultima lettera di un sito, la
  scheda ferma sulla pagina «Sito bloccato» riapriva il sito e tornava
  bloccata; scritto «sito.it» con una pausa prima di «.br», la scheda aperta su
  sito.it veniva bloccata e ricaricata, perdendo quello che c'era dentro. La
  regola è una per le due direzioni: il salvataggio fatto mentre si scrive
  arriva marcato `mentreScrive`, e le schede aperte seguono la lista solo
  quando sta ferma per tre secondi, o subito quella che l'utente guarda. Una
  lista cambiata da ogni altra strada vale subito.
- **Nei test** la tastiera di Playwright non passa dal `before-input-event` e
  Playwright fa credere alla pagina di avere sempre il fuoco, quindi niente
  `blur`: Ctrl+W si prova con `sendInputEvent`, prima il Ctrl da solo e poi la
  lettera.
- **Dove:** pausa e uscite in `SN_CASELLE` (`src/shared/caselleAlSicuro.js`);
  `uscita`, `righe`, `save` e `saveCookies` in
  `src/pages/security/security.js`; `riapplicaListaBloccati`, `_seguiLista` e
  `activate` in `src/main/tabs.js`. Test:
  `tests/security-liste-non-si-perdono.spec.mjs` e i casi sulla riga a metà
  in `tests/siteBlock-strade.spec.mjs`.

## Le altre pagine delle impostazioni passano dallo stesso punto

In Altro, Modelli e Preferenze le caselle si salvavano solo al `change`, o dopo
una pausa che Ctrl+W tagliava: un dominio escluso, il limite di spesa, le
chiavi, le ore dell'archivio automatico tornavano com'erano (#590.5).

- **Una pagina, un modulo.** Ogni pagina crea il suo `SN_CASELLE.crea()`,
  iscrive chi salva e gli passa ogni `input`; pausa, Ctrl da solo, fuoco che
  esce, `TAB_IN_VISTA` e ricarica li ascolta il modulo. Una casella nuova non
  scrive i suoi ascoltatori di uscita: si iscrive.
- **Un valore che a metà ha effetto aspetta la pausa lunga** (tre secondi,
  `PAUSA_LUNGA_MS`) o l'uscita. Scrivendo «15» il limite di spesa passerebbe
  da «1» e fermerebbe le richieste di quell'istante; con una chiave tronca la
  richiesta verrebbe rifiutata e pagata coi crediti; un modello scritto a metà
  fallirebbe; il nome di una categoria a metà finirebbe nelle altre pagine.
  Senza nessuna pausa no: la scheda chiusa col mouse arriva alla pagina al più
  come fuoco che esce, e le prove non lo sanno riprodurre. Incollare parte
  subito.
  Un numero che serve a vedere l'effetto mentre lo si regola, come il colore
  delle schede, tiene la pausa breve.
- **Una scelta finita parte subito.** Nell'editor dei modelli per azione il
  segmento a metà arriva come `scrivendo`; la scelta dalla tendina, un
  segmento aggiunto o tolto e il valore confermato o respinto partono al
  momento.
- **Quello che parte prima della conferma passa dallo stesso controllo.** Un
  modello che l'azione respinge, lasciato col clic, torna indietro; salvato da
  pausa, Ctrl+W o cambio di scheda finiva salvato lo stesso. Chi salva prima
  legge il segmento a metà già controllato (respinto vale l'ultimo accettato),
  e all'uscita vera il segmento si conferma come al clic, avviso compreso.
- **Gli avvisi aspettano l'uscita anche qui.** Una riga nuova del registro dei
  modelli, scritta partendo dalla stringa, a metà non ha ancora il nickname:
  mentre si scrive una riga corretta si ripulisce ma una nuova non si accende,
  e il «Salvato» non compare finché una riga resta fuori.
- **Un effetto che non si disfa parte solo confermato.** Rinominare una
  categoria col nome di un'altra le fonde. Il nome a metà, partito da solo,
  passava da «Lavoro» togliendo una parola a «Lavoro vecchio», e le fondeva
  prima che si finisse di scrivere. Ora il nome salvato senza conferma arriva
  con `unisci: false`: un nome già preso resta in attesa, con l'avviso nella
  riga, e fonde solo col tasto o con Invio. La conferma va in fila dietro il
  `change` del suo stesso clic, così vede com'è finito.
- **All'uscita la casella dice il valore in uso.** Un numero fuori scala torna
  al valore salvato, un nome di categoria svuotato torna al nome che la
  categoria ha davvero.
- **Dove:** `caselle` in `src/pages/options/altro.js`,
  `src/pages/options/options.js`, `src/pages/preferences/preferences.js`. Test:
  `tests/impostazioni-caselle-non-si-perdono.spec.mjs`.

## Le manopole con «Salva» passano dallo stesso punto

Nella pagina «Inviti e utenti» le manopole dei crediti hanno il loro «Salva» e
partivano anche lasciando il campo, ma ricaricare la pagina o chiudere la
scheda col cursore dentro buttava via il numero (#666).

- **Un campo col suo «Salva» si iscrive lo stesso.** Il «Salva» resta la strada
  esplicita; pausa lunga, Ctrl da solo, ricarica e scheda chiusa li porta
  `SN_CASELLE`. Un numero storto non parte e lo dice all'uscita vera, non
  mentre si scrive.
- **La risposta di un salvataggio non cancella quello scritto dopo.** Se nel
  campo è cambiato qualcosa mentre il server rispondeva, il campo resta com'è
  (e resta da spedire); un salvataggio chiesto in quel mentre parte appena
  torna la risposta.
- **Dove:** `collega` in `src/shared/campoNumero.js`, `costruisciManopole` in
  `src/pages/manage/manageUtenti.js`. Test: `tests/wallet-owner-manopole.spec.mjs`.

## Il main aspetta la pagina anche alla finestra chiusa e all'uscita da Filo

Chiudere la finestra o uscire da Filo distrugge le schede senza passare dalla
chiusura della singola scheda: l'ultima modifica a metà pausa, o una rinomina
ancora aperta, si perdeva.

- **Una regola sola per le tre uscite.** Scheda, finestra (`close` in
  `src/main/window.js`) e uscita (`before-quit` in `src/main/main.js`, tutte le
  finestre) chiedono a `chiusuraConCaselle`; la pagina riceve lo stesso
  `TAB_IN_VISTA` falso e lo tratta come uscita vera.
- **Lo stato «in sospeso» è della pagina**, non dell'istanza: Opzioni e Altro
  stanno nella stessa scheda, e il «niente più» di una non deve far chiudere
  la pagina mentre l'altra ha ancora da spedire.
- **Prima di sparire c'è tempo per UN messaggio.** Chi salva all'uscita spedisce
  subito quello che ha in mano, senza rileggere prima lo storage: il Correttore
  rileggeva l'elenco e quel giro arrivava a scheda già distrutta.
- **Un campo che si conferma lasciandolo** (rinomina nell'Editor,
  riga del Correttore) a metà non deve partire, né alla pausa né al Ctrl:
  `SN_CASELLE.alVolo()` dice al main di aspettare e ne fa partire la conferma
  solo all'uscita vera.
- **«Salvato» parla dell'ultima modifica.** `spedita()` restituisce un biglietto;
  a risposta arrivata la pagina accende la conferma solo se `aggiornata()` dice
  che dopo non è cambiato niente, e `spegni` la toglie appena arriva una
  modifica.
- **Vale anche per le pagine web (#810.29).** Quello che l'utente scrive in un
  sito il preload lo dice a Filo dopo una breve attesa: finché aspetta, il frame
  è in sospeso con un motivo suo (`segna(wc, si, motivo, chiedi)`), e chi chiude
  scheda, finestra o Filo glielo chiede e aspetta, con lo stesso tetto.
- **Dove:** `src/main/tabs/chiusuraConCaselle.js`, `src/shared/caselleAlSicuro.js`.
  Test: `tests/unit/chiusuraConCaselle.test.mjs`, `tests/unit/caselleAlSicuro.test.mjs`,
  `tests/uscite-che-salvano.spec.mjs`, `tests/chiusura-scheda-salva.spec.mjs`.

## Sapere se un testo scritto in un sito è partito (#3727)

- **La prova è la richiesta riuscita che lo portava**, la stessa della protezione
  delle schede. Il gesto (Invio, clic su un pulsante vicino) è il ripiego per le
  chat che mandano senza una normale richiesta, e pesa solo se il pulsante sta
  allo stesso livello della casella: «Rispondi» sotto un altro commento non è un
  invio.
- **Un campo ancora pieno non è partito**, anche con la richiesta riuscita:
  ricevuto non vuol dire tenuto (#824.1).
- **Un testo che cambia senza la mano dell'utente è del sito**, e può essere di
  un'altra conversazione: non si conserva sotto la firma di prima.
- **Un testo si toglie da un editor solo con gli eventi dell'editor**: toccando la
  pagina, il suo modello resta com'era e l'utente manda ciò che non vede.
- **Rimettere sul disco è scrivere, e passa dagli stessi filtri.** Un no del sito
  rimette solo un testo che era già conservato, con le impostazioni del momento
  in cui arriva; il giudizio «è un segreto» resta col testo, perché allora il
  campo è vuoto. Cancellati i testi o spenta la funzione, le attese cadono.
- **Dove:** `src/content/testoDeiCampi.js`, `src/content/firmaDeiCampi.js`,
  `src/shared/testoScritto.js` (caratteri invisibili), `src/shared/campoTesto.js`
  (l'editor intero). Test: `tests/testo-dei-campi-partito.spec.mjs`,
  `tests/testo-dei-campi-editor-posto.spec.mjs`,
  `tests/testo-dei-campi-editor-bozza.spec.mjs`, `tests/unit/testoScritto.test.mjs`.
