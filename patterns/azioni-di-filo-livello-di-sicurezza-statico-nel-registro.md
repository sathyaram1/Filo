# Azioni di Filo: livello di sicurezza statico nel registro, mai deciso dall'LLM

[← Tutti i pattern](../PATTERNS.md)

Ogni azione che Filo (l'AI) può intraprendere dichiara nel **registro**
`src/shared/actionLevels.js` il suo **costo** di sbagliarla (0 resta in chat,
1 si disfa, 2 dura o si vede fuori ma si rimedia, 3 irreversibile o costoso,
4 toglie un freno messo dall'utente o non torna più) e
il suo **campo** (posta, messaggistica, file, terminale, web, o nessuno). Se
l'azione parte da sola, chiede un OK, vuole le parole del riquadro («elimina
bolletta») o non parte lo decide **una funzione sola**, `decideDettaglio` in `src/shared/autonomia.js`
(#530), con cinque ingressi che il motore conosce senza chiederli al modello:
il livello di autonomia scelto dall'utente, lo stato del compito (pulito o
contaminato, dalla classe peggiore fra le fonti lette: le letture lo dichiarano
nel registro con `fonte`. Ciò che è stato letto vale per la **conversazione che
l'utente ha davanti**, mai per un contenitore: non per lo storico che la pagina
rimanda, che si perde riprendendo la chat e si ferma agli ultimi venti messaggi,
e non per la scheda. La chat lo tiene per targa, anche nel suo archivio; per
l'Aiuto ogni apertura del pannello, o pagina nuova, è una conversazione nuova), il costo,
il perimetro e l'origine. La tabella è quella decisa dall'owner il 30/09 (#1312):
ogni «sì» da costo 2 in su passa dal guardiano di uscita, che finché non c'è lo
trasforma in «chiede». Il **costo 4** vuole le parole a ogni livello, comunque
l'utente l'abbia detto, anche dopo una lettura: lì il riquadro ha la striscia
coi nomi di ciò che è stato letto (#1908). Un elenco di parole per riconoscere
«l'ha chiesto lui» sbagliava nei due versi (frasi dette per altro valevano come
richiesta, richieste vere ricevevano il no) e non si rimette. Il testo incollato
in chat conta come una lettura. Mai da un'automazione né su una proposta che
Filo fa da sé (`chiesta: false`). Sono costo 4 la **regola del freno** (una
preferenza con `allenta` che lo toglie; stringerla è costo 1, e a Sicurezza
sbloccare un sito o spegnere un interruttore è un freno tolto, #835.1), le
credenziali di un servizio, il cancellare per sempre (cancellare dentro Filo è
nascondere, costo normale) e un segreto in un'uscita: se l'ha scritto l'utente
vuole le parole, se no non esce. `parola` resta per un'azione che vuole le
parole a ogni livello senza essere un costo 4. Il comando del terminale che
cancella senza cestino invece è un costo 4, come eliminare un file per sempre
(#1909). Il resto dei comandi prende il costo dalla mappa del terminale (#1313,
`costoDettaglio` in `src/shared/cmdClassify.js`, parti `cmdCosto.js` e `cmdPacchetti.js`): il livello 1–3 resta per
perimetro e uscita, il costo 0–4 decide; scrivere sopra un file lo sposta prima nel cestino (2), la prima volta del
codice di un autore sconosciuto è 4 e dopo il sì 3. La tabella sa anche che lo stesso
testo a più di 5 destinatari nello stesso giorno chiede a ogni livello
(`molti`), ma oggi nessuna azione lo dichiara: Filo non spedisce a più persone,
e la prima azione che lo farà deve contarli e passarlo. Un lavoro che
non ha nessuno a cui chiedere (le lezioni automatiche) parte solo col «sì»
della tabella o, finché manca il guardiano, a compito pulito
(`parteSenzaChiedere`, scelta dell'owner su #1312.2). Il dispatch (`executeFiloAction` nel main) **rifiuta le azioni
non registrate o senza costo**, e nessuna superficie decide da sé: nemmeno le
azioni che l'agente sulla pagina fa nel content script, che dichiarano il costo
e chiedono la risposta al main (`MSG.FILO_DECIDI_PAGINA`), né i pannelli propri
della chat (riordino delle schede, svuota archivio), che chiedono come dice la
`domanda` arrivata dal main. Sentinella:
`tests/unit/autonomia.test.mjs`. Nelle regole che seguono, scritte prima del
#530, «livello 2» vuol dire «chiede» e «livello 3» vuol dire che si scrivono le parole.

- **Il riquadro non lo scrive il modello della conversazione (#1908).** Titolo, fatti, parole e bottone nascono nel main
  da modelli fissi: `src/shared/riquadriAzioni.js` (un modello per tipo, e chi riceve un segreto),
  `riquadroPreferenze.js` (i freni), `riquadroConferma.js` (la forma). Un tipo senza modello suo prende titolo e bottone
  dalla prima frase di `describe()`: comincia con un infinito («Dimenticare una rete»), o il bottone direbbe «Procedi».
  Le parole sono il verbo e il dato che una pagina avrebbe interesse a cambiare, mai una parola uguale per tutti. Un
  elenco si legge intero. Chi riceve si legge come lo legge la porta delle uscite: con due possibili destinatari non se ne
  nomina uno solo. Sentinelle: `tests/unit/riquadriAzioni.test.mjs`, `riquadroPreferenze.test.mjs`, `riquadroConferma.test.mjs`.

- **Regola operativa:** quando aggiungi un'azione Filo, registrala in
  `actionLevels.js` con costo, campo e `describe()` (la spiegazione in chiaro
  per il popup); se legge qualcosa dichiara la `fonte` con la sua classe, se
  manda testo fuori dichiara l'`uscita` (ci passano i controlli sui segreti).
  La `fonte` guarda **ogni uscita** dell'azione, errori compresi (i candidati di
  un nome non trovato) e l'attesa dell'OK (i nomi di una rinomina): conta ciò
  che è entrato nel contesto, non la forma dell'elenco (#530.6). Delle schede
  aperte il modello vede solo il nome del sito; un'immagine incollata è una
  lettura di classe 5 (#1312).
  Poi in `actionTools.js` con descrizione + parametri: è lì che il modello
  la vede, come strumento nativo (tool calling), non più in un elenco nel
  prompt. Il nome dello strumento È il tipo dell'azione. La sentinella
  `tests/unit/actionTools.test.mjs` pretende che i due elenchi combacino: uno
  strumento senza costo non si esegue, un costo senza strumento non si può
  chiamare. Le descrizioni che dipendono dal sistema (shell, percorsi) sono
  funzioni di `{ sistema }`, mai testo fisso con un esempio di Windows. Una
  descrizione non promette mai «il sistema chiede conferma»: dipende dal
  livello, quindi «se serve l'OK, lo chiede il sistema».
- **L'esito di un'azione ha due assi, non uno.** `executed` dice se è andata
  a buon fine; `kept` dice se in chat c'è qualcosa da CLICCARE (un bottone).
  Un appunto scritto o una lezione fissata sono `executed: true, kept: false`.
  Chi costruisce l'esito per il modello legge `executed` (e `rejected` per
  «non è un'azione»), mai `kept`: leggere `kept` come «fallita» faceva
  ritentare al modello appunti e lezioni già salvati, duplicandoli.
- **Il diario racconta TUTTO quello che Filo fa, e non promette il
  contrario.** `kept: false` non vuol dire invisibile: l'azione torna comunque
  alla chat marcata `_traccia` e diventa una riga. Prima sparivano appunto,
  lezione, spunta dell'accoglienza, proxy e stile della pagina: un turno di
  sole azioni «silenziose» non lasciava nemmeno il blocco, e l'utente non
  sapeva dove fosse finito il suo appunto. Ogni azione porta anche `_executed`:
  a `false` la riga dice cosa NON è riuscito e il riassunto non la conta —
  un documento inesistente diceva «Leggo il documento…» e si riassumeva in
  «letto un documento». Riga e bottone non si escludono: l'appunto ha la riga
  che racconta e il bottone che porta all'editor; un'azione in attesa di
  conferma ha la riga «Conferma chiesta …» e il bottone per rispondere (senza
  quella riga un turno di sola richiesta non lasciava blocco, e alla conferma
  non c'era più dove scrivere che era stata data). Un no della regola (`_output.no`) è
  un'azione che non è partita: la riga dice «non eseguito» col motivo e il
  blocco si apre da solo (un comando rifiutato si raccontava come eseguito,
  un «dimentica» rifiutato come «niente da dimenticare»).
- **Quello che succede DOPO la risposta deve arrivare al modello.** Una
  conferma data nel popup (livello 2 e 3) e le azioni già eseguite in un
  tentativo interrotto da un guasto non stanno in nessun messaggio: rientrano
  nel contesto del turno successivo come righe di sistema
  (`SN_AZIONI_PER_MODELLO.confermate` e `.interrotte`, in `src/shared/azioniPerModello.js`). Senza, a «l'hai
  attivato?» il modello tirava a indovinare, e un «Riprova» rifaceva il timer
  che aveva appena messo. Per le preferenze il costo è per-setter in `preferences.js`
  (`costo`, più `allenta` sui valori che spengono una difesa). La sospensione e la conferma
  passano da `needsConfirm` → bottone in chat → `MSG.FILO_CONFIRM_ACTION`; il
  main **riclassifica** alla conferma, non si fida del client.
- **Il popup di livello 2 spiega COSA Filo fa e i RISCHI (#183).** Non basta
  nominare la modifica: ogni setter di `preferences.js` di livello 2 **deve**
  dichiarare un campo `risk` — una frase in chiaro su cosa controlla
  l'impostazione e cosa si rischia a toccarla. `describe()` compone
  label + `risk`, e il popup mostra entrambi. Un setter di livello 2 senza
  `risk` è un bug: lo intercetta `tests/unit/preferences.test.mjs`.
- **Il livello guarda l'EFFETTO, non il nome del flag (#284 → #479).** Nei
  comandi shell (`src/shared/cmdClassify.js`) è la tentazione ricorrente:
  riconoscere il flag che si è visto nella segnalazione e chiamarla fatta. Ma
  `curl` senza `-o` stampa a schermo mentre `wget` senza flag scrive comunque un
  file, quindi la stessa regola sui due programmi lascia scoperta la strada
  equivalente. Formula la regola come invariante sull'effetto ("se scarica dalla
  rete e fa atterrare un file su disco, allora conferma rigorosa") e poi verifica
  che copra le strade che non hai visto: `-P` sceglie la cartella invece del
  nome, `-c`/`-N` accodano o sovrascrivono un file già lì, `-K` prende le opzioni
  da un file. Un check per flag si aggira con un altro flag.
- **Un comando che manda qualcosa fuori è costo 3 (#530).** Il comando dichiara
  anche la sua `uscita` (#530.3): una chiave in un curl o in un git clone ha la
  risposta di un link con la stessa chiave. Un comando di sola lettura (costo 1),
  o uno che non nomina altro che il computer stesso (un docker con la password del
  database, un `.env`, un database su localhost), resta sul computer e non dichiara
  niente: altrimenti ogni password scritta dal modello in locale era un «no» (#1312). Un client di database esce
  quando nomina un server che non è il computer (`-h`, `--host`, `PGHOST=`, `utente@server`), un login a un registro
  sempre, salvo verso localhost. Quando a Normale il costo 2 partirà
  da solo (col guardiano), «2» non vorrà più dire «popup»: un file caricato con
  `curl -F`, un `-X DELETE` sul server, un `git push` verso un indirizzo scritto
  nel comando o un remoto riscritto (`remote add`/`set-url`, `remote.*.url`) non
  tornano indietro. Il push verso il remoto già configurato resta 2.
- **Un'ESENZIONE non si decide leggendo il testo del comando (#479).** Alzare
  il livello guardando una parola è sicuro (al massimo costa attrito); ABBASSARLO
  perché una parola compare non lo è mai, perché il classificatore legge un
  testo mentre il programma legge un `argv` costruito dalla shell, e le due cose
  divergono ovunque: dopo `--` un'opzione diventa un operando
  (`wget -N -- <url> --spider` scarica), le virgolette incollano la parola in un
  argomento che non è un'opzione (`wget "<url>" " --spider "` scarica), e dentro
  l'URL non è nemmeno un token (`wget "<url>#  --spider "` scarica). Ricostruire
  "è davvero un'opzione?" vuol dire riprodurre getopt e il quoting — cioè il
  parsing di shell che `cmdClassify.js` si vieta per principio. Quindi: se la
  forma esente è rara, TOGLI l'esenzione (una conferma in più su un comando che
  quasi nessuno usa, e la porta è chiusa per costruzione); se è comune, indirizza
  l'utente alla forma equivalente già al livello giusto (per la sola verifica di
  un indirizzo, `curl -I` stampa a schermo e resta 2).
- **La conferma dice il CONTESTO che nel comando non si legge (#479).** La
  cartella di lavoro dell'assistente è persistente e la sposta lui con un `cd`
  (livello 1: nessuna conferma), quindi `wget http://x/authorized_keys` è
  innocuo nella home e sovrascrive una chiave dentro `~/.ssh` con lo stesso
  identico testo. Il main inietta la cartella come `_cwd` prima del gate e
  `describe()` la scrive nel popup, come già fa con `_targets`/`_illegible`. Due
  vincoli: il contesto è solo TESTO e non tocca mai il livello (quello lo decide
  il comando), e va abbreviato per la lettura (`~/.ssh`, non
  `/home/mario/.ssh`), che tiene anche il nome utente fuori da un popup disegnato
  dentro una pagina web qualsiasi.
- **Un comando si presenta a parole, scritte dal modello, sopra il comando vero
  (#892).** Chi non sa cos'è un terminale legge `spiegazione` per prima, su
  bottone e popup. È l'unico testo del modello che apre un popup, quindi: si
  ripulisce in un posto solo (`spiegazioneComando`, chiamata dal main prima del
  gate e idempotente, così la firma RUN/CONFIRM regge), si mostra come testo e
  non entra MAI nel livello. Quello che il sistema sa da sé (cartella, «perché
  te lo chiedo», «non è reversibile») resta sotto e non lo scrive il modello.
  Sentinella: `tests/unit/terminaleAccesoDiSerie.test.mjs`.
- **Leggere fuori da Filo chiede alla prima occhiata, non a ogni occhiata (#778).** `VEDI_SCHERMO` costa 0, ma la
  prima lettura di ogni finestra di un'altra app in una richiesta sta fuori dal `perimetro` e chiede a ogni livello;
  le finestre approvate le ricorda il main per la scheda finché l'utente non scrive di nuovo, e `_approvata` la scrive
  solo lui. La frase del popup la dà l'azione (`perchePerimetro`); un setter che vuole sempre un clic senza abbassare
  una difesa dichiara `chiede`. L'OK che risponde a una domanda rimasta aperta fa riprendere la richiesta da sola,
  dopo l'ultimo popup della fila. Sentinella: `tests/unit/vediSchermo.test.mjs`.
- **Il testo che torna dal filo porta la lettura da cui è nato (#1508).** Una risposta di Filo salva `classeLetta`, la
  classe peggiore che il compito aveva letto; riletta da un'altra conversazione (nel tratto, da CERCA_CHAT o da un
  ricordo) entra nelle fonti come `filo:altra-chat`, a catena. Le pagine visitate ritrovate sono classe 3 (titoli) o 5
  (riassunti), le parole scritte nell'Aiuto sopra un sito (`daPagina`) testo da fuori. Le risposte delle altre chat nel
  tratto hanno la forma di una CERCA_CHAT (`trattoComeAzione`), così stato, uscite e accoglienza le leggono uguali.
  Un tipo che le uscite trattano da non fidato dichiara una `fonte`. Sentinelle: `tests/unit/autonomia.test.mjs`,
  `tests/unit/fontiDelFilo.test.mjs`.
- **UI:** le conferme usano i componenti riusabili `SN_CONFIRM_UI.confirm`
  (livello 2) e `SN_CONFIRM_UI.confirmTyped` (livello 3) in
  `src/shared/confirmUi.js` — mai `window.confirm` nativo.
- **Sicurezza (#249):** il dialogo vive in uno **Shadow DOM chiuso** agganciato
  a un host neutro `.sn-confirm-host`: gli script della pagina non possono
  trovarne i bottoni (querySelector/MutationObserver) né auto-cliccare OK. NON
  tornare mai ad appendere i bottoni al DOM del documento. Nei test Playwright
  i locator non attraversano il root chiuso: usa `tests/helpers/confirm.mjs`
  (presenza → host `.sn-confirm-host`; contenuto/click/input → hook
  `SN_CONFIRM_UI._test` via `page.evaluate`, disponibili sulle pagine filo://).
- **Test:** `tests/unit/actionLevels.test.mjs`, `tests/filo-action-levels.spec.mjs`,
  `tests/audit-confirm-dom-bypass.spec.mjs`.

**Filo ESEGUE, non mostra bottoni inerti (#162/#159).** Quando l'utente chiede
un'azione, Filo la compie — non lascia un bottone "da cliccare per davvero":
- **NAVIGA apre subito** la scheda (in `executeFiloAction`, via `tm.openTab`); il
  chip che resta nella bolla è solo un riferimento per RIAPRIRE e ha SEMPRE
  un'etichetta (favicon + hostname), mai un favicon muto. Quando l'unica cosa che
  Filo fa è aprire un link, `text` resta vuoto: niente "(vuoto)" di riempimento
  (il fallback "(vuoto)" vale solo per la risposta davvero vuota, senza azioni).
  Per PROPORRE link tra cui scegliere si usano link markdown nel testo, non NAVIGA
  (che aprirebbe da solo).
- **Le impostazioni di livello 2 sono SEMPRE un popup, mai un chip inerte (#183).**
  `renderActions` riceve `autoConfirm:true` sulle risposte fresche e apre da sé il
  popup di conferma dei bottoni `IMPOSTA_PREFERENZA`/`IMPOSTA_ESTETICA` di livello 2.
  Se nella stessa risposta ce ne sono **più d'una**, i popup si aprono **uno alla
  volta** (`renderActions` attende `_runConfirm()` di ciascuno prima del successivo):
  niente stacking di modali, ma neanche bottoni lasciati lì da cliccare a mano. Il
  bottone resta solo come ripiego se l'utente **annulla**. Vale anche per la
  segnalazione che Filo propone da sé (`INVIA_FEEDBACK`, #414): il popup non invia
  nulla, mostra il testo e aspetta l'OK — è la stessa cosa che fa da sempre la
  sidebar, e lasciare un chip da cliccare aggiungeva un passaggio prima ancora di
  poter leggere cosa sarebbe partito. Restano a click esplicito solo le azioni
  distruttive (livello 3) e i comandi: niente auto-conferma di cose irreversibili.
- **Il popup di livello 2 mostra il testo INTERO, non un estratto (#414).** Se è
  lungo scorre dentro il box (`.sn-confirm-text` ha `max-height` + `overflow-y`),
  mai un `…` a metà frase: un consenso su un testo che l'utente non ha potuto
  leggere per intero non è un consenso. Vale in particolare per il feedback, che
  parte a nome suo.
- **Il popup di livello 2 non ha un bottone già scelto (#592).** Si apre da solo
  anche mentre l'utente scrive la domanda dopo: col fuoco su OK il primo spazio o
  invio battuto per la chat lo confermava senza che nessuno l'avesse letto. Il
  fuoco va al riquadro; da tastiera si arriva a OK col tabulatore.
- **Test:** `tests/filo-open-link-direct.spec.mjs`, `tests/filo-action-levels.spec.mjs`
  (più popup di livello 2 → si aprono in sequenza, nessun chip resta da cliccare).
