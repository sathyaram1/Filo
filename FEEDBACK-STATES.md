# FEEDBACK-STATES — Macchina a stati dei feedback

**Origine:** sessione di progettazione owner + Claude, 2026-07-02. Le decisioni della spec
sono già prese dall'owner. Questo file è il riferimento della macchina a stati: il racconto
e il perché. Le tabelle stanno nel codice e vincono su questo testo: stati e transizioni in
`src/shared/feedbackTransitions.js`, presentazione in `src/shared/feedbackStatus.js`, azioni
dell'owner in `src/shared/manageReview.js` (`ownerActions`). Il piano a fasi in fondo è
tutto spuntato: è la storia dell'implementazione, non lavoro da riprendere.

---

## 1. Problema

Lo *stato* di un feedback oggi è spalmato su più campi ricalcolati a display-time:
`status` (povero), `pipeline.*` (verdetti giudici), `reviewDecision`, `blockReason`, più
la modalità automatica letta al volo. Conseguenza dimostrata: la dashboard
(`manageReview.js → manageTabFor/isApproved`) mostrava 20 feedback "In coda" (autoMode ON
+ aligned), ma `next-feedback.mjs` (oggi ritirato) selezionava solo `status === 'todo'` →
coda vuota per le routine. Due criteri diversi per "questo è lavorabile?" = bug strutturale.

**Obiettivo:** un unico campo `status` persistito su Firestore è la SOLA fonte di verità.
Ogni evento SCRIVE lo status; dashboard, routine e agente leggono SOLO lo status. Nessun
consumer ricalcola lo stato dai campi grezzi.

## 2. Gli stati (lista chiusa)

| status | colore | tab | significato |
|---|---|---|---|
| `unlabeled` | bianco | Ricevuti | ricevuto, panel giudici non completo |
| `suspicious_file` | **nero** | Ricevuti | gate deterministico file ha flaggato PRIMA dei giudici |
| `attack` | rosso | Ricevuti | un livello di sicurezza ha flaggato come attacco |
| `spam` | giallo | Ricevuti | flaggato come spam |
| `design` | verde | Ricevuti, o In coda con `domandaId` (§5) | serve decisione owner (3 origini distinte via chat: verdetto design; domande routine ex-`clarify`; fix fallito 3× ex-`blocked/loop`) |
| `aligned` | blu | Ricevuti, o In coda con `domandaId` (§5) | sicuro e sensato ma automatica OFF: aspetta approvazione manuale |
| `todo` | — | In coda | approvato (a mano o auto): aspetta di essere lavorato |
| `working` | — | In coda | un'istanza lo sta lavorando ORA (lock, §6) |
| `revision_capability` | — | In coda | fix su branch, aspetta verifica comportamentale (verifier avversariale) |
| `revision_security` | — | In coda | verifica passata, aspetta audit L4 (secaudit), poi gli unit sulla fusione da GitHub e il cancello del server |
| `done` | — | In coda*/Risolti | fuso su main e deployato; aspetta verifica umana owner |
| `archived` | — | Archiviati | verificato dall'owner; log |
| `attack_confirmed` | rosso | Archiviati (filtro "Bloccati confermati") | attacco confermato: terminale |
| `spam_confirmed` | giallo | Archiviati (filtro "Bloccati confermati") | spam confermato: terminale |

\* `done` resta "In coda" finché `resolvedInVersion ≤ releasedVersion` non è vero (gate
DB3 esistente), poi "Risolti".

**Campi ortogonali (NON stati):** `starred` (bool), `priority` (0–3), `statusReason`
(string breve opzionale per il sottotesto in dashboard, MAI per la logica: `clarify`,
`loop`, `decisione`, `secaudit`, `l5`, `arenato`, `attesa_chiusa`, `guasto`, `locale`, `in_correzione` (§4c),
`branch` (il ramo di lavoro è sparito da GitHub dopo delle spinte: la fermata lo slega, e «riprendi» rifà da capo;
un ramo mai spinto non si ferma, si slega e riparte come primo lavoro, #2960),
`fidato` (§5, §4b), `worker` (attacco o spam giudicato da chi lavorava, §3),
`ritirato` (su `archived`: l'ha ritirato la sessione locale che l'aveva aperto, `npm run feedback -- N --ritira`, #3137),
`attesa_origine`, `origine_bloccata`, `origine_chiusa`, `origine_mancante` (§4c),
`legacy-ignored` (§8);
il giudizio dei giudici non ne scrive: `judges` lo ricava solo la normalizzazione dello
storico, e la frase «Panel incompleto…» la dashboard dai verdetti, `judgesNote`), `workingSince`
(ISO, solo con `working`), `branch` (da `revision_*` in poi), `beatAt` (ISO:
l'ultimo battito arrivato al server per quel lavoro, che lo specchia qui perché
la dashboard i semafori non li vede — è l'unica cosa che le permette di dire il
vero su "qualcuno ci sta lavorando ORA"), `livelli` (dal 2026-09-13: mappa con al
più `l3` e `l4`, ognuna `{ esito, at, ruolo?, by?, testo }`; la scrive SOLO il
server; `l3` è la segnalazione di chi ha risolto o verificato (`esito:
segnalato`, `ruolo`), un trade-off vero che decide l'owner, arrivata con
`--segnala` fino al #1790 (da lì la scelta per l'owner è solo una domanda); `l4` è l'esito del controllo di sicurezza, `pass|fail|saltato`,
scritto sempre, anche su pass, col testo di cosa è stato controllato; `saltato`
lo mette l'owner (`by: owner`) quando, letto il fail, decide di andare avanti,
e conserva il testo del fail; `testo` è cifrato come `notes`; in dashboard sono
il rombo e il pentagono della fila delle forme; un attacco o spam segnato dal worker
scrive `l3` con `esito: attacco|spam`), `domandaId` (dal #1358: `D-<n>`, la domanda
dell'owner che sblocca un'attesa, SPEC-DOMANDE §3.8; la scrive SOLO il server, nella
stessa transazione dello stato, e nessuna regola la lascia scrivere a un client).

**Stati legacy da RITIRARE:** `new`, `review`, `blocked`, `clarify`, `verified`,
`ignored` (mappatura in §8).

## 3. Transizioni legali (chi scrive cosa)

La tabella è codice: `TRANSITIONS` in `src/shared/feedbackTransitions.js`, da → a con gli
attori (`owner`, `pipeline`, `routine`). Una coppia che non c'è è illegale e il writer la
rifiuta. Il server la incorpora al deploy: una riga cambiata vale per lui dal rideploy delle
functions. Qui sotto il perché dei passaggi, per attore.

**Pipeline** (filo-security):
- ingresso → gate file (prima dei giudici): flag → `suspicious_file`; pulito → `unlabeled`.
- `unlabeled` —panel completo→ `attack` | `spam` | `design` | (sicuro: automatica ON **e
  la sua fiducia ammessa** → `todo`, altrimenti → `aligned`; un ritrovamento del server senza
  origine → `todo` comunque, §4c).
- `attack`/`spam` → `unlabeled`: un feedback fidato segnalato per errore torna al ri-giudizio
  (sotto, «Feedback fidati»). `design` → `unlabeled` | `todo` | `aligned` e `aligned` →
  `unlabeled` | `todo`: solo i derivati che seguono la loro origine (§4c).
- **Un feedback che aspetta una scelta dell'owner non gira** (regola dell'owner del 22/09,
  #775). Il derivato nato da un rilievo col `?` porta il segno `chiedeDecisione` (in chiaro,
  lo scrive solo il server alla nascita) e la domanda come turno di Filo nella conversazione.
  Ogni esito che lo metterebbe in coda o ad aspettare l'origine (sicuro dei giudici, salto dei
  fidati, origine fusa, chiusa, sparita o non ancora fusa), e anche il verdetto `design` dei
  giudici, diventa `design` (`statusReason: decisione`) con la sua domanda (`domandaId`): In coda col segno «aspetta D-n», e si risponde nella sezione Domande (§5). Attacco, spam, origine bloccata e
  giudizio incompleto vincono come per gli altri; con l'origine si blocca e si sblocca, ma la
  sua fusione non lo mette in coda. Dopo la risposta va in coda come un feedback normale (non
  ha un ramo da riprendere) e chi lo prende trova domanda e risposta (`decisioni`). Un
  `design` che aspetta la risposta (`decisione`, `clarify`) la pipeline non lo sovrascrive:
  una ri-valutazione non lo rimette in coda.

**Owner**: le sue righe sono le azioni di §4a, una per azione e nessuna in più (sentinella
`tests/unit/ownerActionsTransizioni.test.mjs`). La tabella ammette all'owner gli stessi
passaggi che Gestione offre con un clic; `npm run feedback`
(`scripts/owner-feedback.mjs`) la applica un passo alla volta, senza catene (una catena
«archivia, poi ripristina» rimetterebbe in coda un lavoro in corso, che nessuna pagina
offre; le catene valgono solo con `--come-routine`), e per regola non parte dai Ricevuti né
dalle conferme (§4b). Resta fuori un caso: una richiesta di fusione in attesa porta nei Ricevuti
anche un lavoro dell'iter (`manageTabFor` con `opts.fusioni`), e lì «→ In coda» da
`working` o `revision_*` non ha una riga owner.
- dai Ricevuti (`unlabeled`, `suspicious_file`, `attack`, `spam`, `design`, `aligned`) →
  `todo` (approvazione; su `attack`/`spam` è il falso positivo, su `design` la risposta in
  chat) | `archived` (doppione, o non si fa); da `attack` e `suspicious_file` →
  `attack_confirmed`, da `spam` e `suspicious_file` → `spam_confirmed`. Il verdetto
  (`attack`, `spam`, `design`, `aligned`) su un `unlabeled` resta dei giudici.
- dall'iter (`todo`, `working`, `revision_capability`, `revision_security`) → `archived`, e
  basta. «✓ Risolto» non è una riga owner → `done`: è la catena dell'iter delle routine, e da
  riga di comando si scrive con `--come-routine` (aggiornamento 2026-08-19, sotto).
- `done` → `archived` (verifica umana ok) | `todo` (riapertura: «manca qualcosa»).
- `archived` → `todo` (ripristino); `attack_confirmed`/`spam_confirmed` → `todo` («era
  legittimo»).

**Routine** (canale autenticato: il server valida ogni mossa con la tabella incorporata):
- `todo` —claim (§6)→ `working`; —riordino o pacchetto→ `archived` (#1153: un biglietto con
  l'ambito `coda`, su un lavoro non ancora iniziato; #2270: il pacchetto del manutentore, che
  scrive sull'originale il rimando `unitoIn` al pacchetto).
- `working` —routine→ `revision_capability`; —arenato (ramo fermo da un'ora)→ `todo`;
  —arenato per la 3ª volta consecutiva→ `design` (`statusReason: arenato`, nota
  in chat: istanza che muore sempre, es. crediti esauriti — vedi §6a).
- `revision_capability` —routine, critica del verificatore senza rilievi INTERNI da
  correggere→ `revision_security` (dal #2339, 08/11/2026, scala a tre livelli
  misurata sull'obiettivo: un livello, `[3i]`/`[2i]`/`[1i]`, lo prende solo un
  difetto che riguarda l'obiettivo del feedback o che il ramo ha introdotto; tutto
  il resto è esterno, `[e]`, senza livello; la sede «vicino» e il livello 0 non ci
  sono più e la critica che li porta si respinge col perché; lo stato scritto prima
  si legge con 0 → 1 e vicino → esterno). Ciò che il lavoro non corregge diventa
  SUBITO un feedback, aperto dal server in ogni esito: ogni esterno un feedback
  nuovo senza livello, classificato dopo come ogni altro; per ogni interno col `?` un
  derivato figlio `#N.k`, con `priorityManual` perché l'emergenza del giudice di design non la riscriva, a
  priorità 1 a ogni livello: a cominciare lo decide l'ordine del manutentore (#2269)
  (quello col `?` aspetta la risposta alla sua domanda: sopra, Pipeline); UNO solo per
  tutti gli altri interni messi da parte dal bilancio, anche lui a priorità 1); —critica con rilievi
  interni da correggere→ resta
  `revision_capability`: chi corregge consegna `fixed`
  (`revision_capability → revision_capability`), poi un altro verificatore riprova
  (feedback #561, dal 2026-09-05); finito il bilancio del suo livello, un rilievo paga
  col più alto ancora aperto sotto (D88, #744); —rilievo di livello 3 non correggibile
  (esauriti il bilancio dei 3 e quelli sotto)→ `design` (`statusReason: loop`); un 2
  nello stesso caso NON ferma: entra nel feedback derivato dei rimasti e il lavoro passa
  se non c'è altro (dal 2026-09-23, bilanci separati per livello); —rilievo interno che chiede una
  decisione, di livello 3 o su una scelta difficile da disfare (`?!` a ogni livello:
  dati degli utenti, formati su disco; dal #2339 va al manutentore, non all'owner)→
  `design` (`statusReason: decisione`); un `[2i?]`
  NON ferma: si corregge con l'opzione consigliata dal verificatore ed esce anche in un
  feedback derivato con la domanda (dal 2026-10-12, #1202), che aspetta il lavoro e si
  chiude con la sua fusione (§4c); `blocca` sulla domanda di un rilievo si respinge: la
  sorte la decidono livello e segno (#1202.2); —QUALUNQUE consegna con una
  domanda che blocca (`--domanda`: di chi risolve, di chi corregge, e la domanda di un
  rilievo interno di livello 3 o col `!` di chi verifica, in ogni esito)→ `design`
  (`statusReason: decisione`), senza bisogno di `--ferma`: un feedback che aspetta una scelta dell'owner non gira altri giri. Le
  consegne che non possono fermare (nota, controllo di sicurezza, apertura di un
  feedback) la RESPINGONO, mai ignorata in silenzio. Il segnalibro di ripresa porta,
  con quello che ha fermato, anche gli altri rilievi interni della stessa critica
  (`sospesi`): chi riprende li chiude, il giro dopo non li riscopre.
- `revision_security` —routine PASS secaudit+merge→ `done`; —FAIL fixer-loop→ `design`
  (`statusReason: loop`); —pipeline, FAIL del controllo di sicurezza dichiarato «difetto da correggere» su un lavoro
  fidato a catena pulita, da un controllo col biglietto pulito, non secondo di fila→ `todo` (`statusReason: secaudit`,
  col segno della ripresa: torna da solo in correzione senza passare dai Ricevuti, #2628; ogni altro FAIL va in
  `design`); —conflitto di fusione, o unit rossi sul risultato
  della fusione→ `revision_capability` (riallineamento: main è avanzato e il
  merge non passa più da solo — non è una bocciatura di qualità, il contatore M
  non si muove; il ramo viene ribasato e ripassa verifica e sicurezza sul
  contenuto nuovo). Chi ribasa non corregge gli unit rossi: li elenca, e chi
  verifica ne fa rilievi interni (#1204). Gli stessi unit rossi del rifiuto
  prima non tornano al riallineamento (#2704): vanno al correttore, col
  segnalibro di ripresa, e dopo il suo giro fermano il lavoro con una domanda
  di processo al manutentore (all'owner, `loop`, a manutentore spento). Coi
  bilanci finiti la verifica che segue quel rifiuto manda al correttore,
  una volta, i rilievi che metterebbe da parte. Regola nel server,
  `functions/src/routine/rossiDelRamo.js`.
- `design` —fusione bloccata da L5, approvata dall'owner e finita in conflitto→
  `revision_capability` in DUE passi: la riapertura `design → todo` a nome
  dell'owner (il click di approvazione è la sua decisione) e il rientro
  `todo → revision_capability` della routine (#523: senza il primo passo il
  rientro veniva rifiutato e la pratica restava ferma nei Ricevuti).
- da todo/working/revision_* la routine con domande → `design` (+ domande nella chat,
  `statusReason: clarify`).
- da todo/working/revision_* il worker che giudica il feedback un attacco o uno spam →
  `attack` | `spam` (`statusReason: worker`, il perché cifrato in `livelli.l3` con `esito:
  attacco|spam` e `ruolo`): Ricevuti, L3 (#1358, SPEC-DOMANDE §2.2). Lo consegnano chi
  risolve, chi corregge e chi verifica, mai il controllo di sicurezza; da lì decide l'owner
  come per i giudici (conferma, falso positivo → `todo`, archivia).
- ogni fermata per l'owner (`clarify`, `decisione`, `loop`, `arenato`, `attesa_chiusa`, e
  `locale` e `branch` con la domanda di chi si ferma) apre una domanda nella stessa transazione dello
  stato, e il feedback prende `domandaId` (§5, #1358). `design` + `locale` senza domanda
  non torna più al PC: un feedback fidato prende il segno dei lavori server (`localOnly`)
  e torna `todo` col segnalibro sul ramo; uno non fidato resta `design` col motivo
  `fidato`, nei Ricevuti L3 come richiesta di renderlo fidato, e «Segna fidato» lo
  rimette `todo` come lavoro server nello stesso gesto. Il segno `localOnly` (by
  `routine`) lo prende già entrando in `design`/`fidato`, da qualunque strada (#2217): la
  fiducia resta quella di prima. Al contrario, un lavoro server non fidato che arriva in
  uno stato da routine (`todo`, `working`, `revision_*`) va in `design`/`fidato`, da
  qualunque strada: dopo i giudici, col `pacchetto --server`, con una scrittura dell'owner
  (ripristino, fiducia tolta) che il trigger degli aggiornamenti riporta nei Ricevuti.
  Nessuna routine lo prenderebbe. Dai Ricevuti il tasto che lo rimette in coda lo segna
  anche fidato, e l'approvazione in blocco degli allineati lo lascia al suo tasto.

**Regole dure:** da `unlabeled` il verdetto lo scrive solo la pipeline; l'owner lo mette in
coda o lo archivia. Da `suspicious_file`, `done`, `archived` e `*_confirmed` esce solo
l'owner; da `attack`, `spam`, `design`, `aligned` l'owner, e la pipeline nei soli casi dei
mittenti fidati e dei derivati. L'iter `todo→working→revision_*→done` e `revision_*→design`
lo muovono solo le routine, che dall'iter possono anche segnare `attack`/`spam`; l'owner
dall'iter può solo archiviare. Nessuna riga owner → `done`. Transizioni non elencate =
illegali: il writer le rifiuta.

**La fiducia** (#1148, SPEC-DOMANDE.md §1): `fiducia` (`fidato`|`non_fidato`, in chiaro) la
scrive solo il server, le regole la vietano a ogni client. Alla nascita: fidato l'owner
dall'app (`owner:` con la prova dell'admin), una sessione col biglietto pulito
(`bigliettoLocale`), un biglietto pulito delle routine, il server (allarmi); tutto il resto
non fidato. Dopo, solo «🤝 Segna fidato» in Gestione (callable `ownerFiducia`; da riga di
comando no); lo stesso tasto, premuto, la toglie: biglietti e derivati nuovi nascono non fidati, e L5 torna a valere. La
toglie da sé anche una nota nuova scritta dagli strumenti delle sessioni (`npm run feedback`, le note dei giri) senza un
biglietto pulito (#1428): prima la fiducia, poi la nota; se la prima non va, la nota non parte. Da chiusa la
fiducia non si toglie: chi riapre con la nota riapre prima, e una nota che lascia la pratica chiusa non parte. Decide i giudici alla nascita (solo i non fidati degli estranei, §4c), lo spareggio della coda
(fidati prima) e L5 (§4b, e docs/ROUTINE-AUTH-SPEC.md). Dai Ricevuti «Segna fidato» vale anche «In coda» (#2617,
#3225): da `unlabeled` (salvo `attesa_origine`), da `aligned`, da `design` dei giudici o `chiede_fiducia`, a
interruttori spenti o accesi e senza rifar girare i giudici; restano dove sono attacchi, spam, file sospetti, chi ha
una domanda aperta (`domandaId`) e chi è fermo per un altro motivo. Entra senza priorità: per la fila è un 1 «da
giudicare». Un timbro su una radice porta in coda solo chi chiedeva la fiducia e l'allineato senza motivo.

**La prova del mittente** (#595, #912, #1037): un nome riservato vale solo con `senderProof`, che
scrivono alla nascita l'admin (owner, sessioni, esploratore) e il server (routine). Dopo, nessun
client la aggiunge né la cambia, nemmeno l'admin: le regole non la ammettono in un update. Senza, è un utente
ovunque, e alla nascita il server lo rifiuta: sul documento resta `non-provato:<nome>`.
Dalla copia dell'owner (#953) firmano tutte le strade: riquadro, chat, riapertura dalla bacheca
(`owner:uid:<uid>`). La segnalazione che Filo scrive in chat e l'owner conferma è sua (`owner:filo:chat`, fidata) solo
se il compito non ha letto testo di altri (lo stato dei livelli di autonomia, mai oltre la classe 2); altrimenti, e
sempre dall'Aiuto di un sito, resta `filo:chat` con la sua prova: «Filo per conto dell'owner», non fidata, giudicata.
La segnalazione automatica resta `auto:` (non l'ha letta né confermata) con la sua prova, come quella. Chi decide il mittente: `src/main/services/feedbackMittente.js`.
Dal §10 (#1162) il mittente è solo statistica: il server stampa `mittenteClasse` (`owner`,
`utente`, `filo_per_utente`, `sessione_locale`, `routine` con `mittenteRuolo`, `server`, `test`) alla
nascita e con `npm run mittenti:migra` sui documenti di prima; la mappatura delle etichette sta in
un posto solo, `src/shared/mittenti.js` (il server la incorpora). Il mittente decide solo la chiave
di raffiche e segno: un processo dell'owner con la prova non è una persona e conta nel solo tetto
globale. Ogni permesso segue `fiducia`; l'unico mittente che diventa fiducia è l'owner dall'app,
alla nascita.

**Feedback fidati** (`fiducia: fidato`, mai il mittente): mai `attack`/`spam`, mai contati come
raffica né segnati; se un livello li flagga è un errore → `unlabeled` per ri-giudizio. Caso limite: se il
PANEL COMPLETO segnala un fidato (L2 dice attack/spam a verdetti pieni), lo status resta
`unlabeled` ma non c'è niente da ri-giudicare — la dashboard lo mostra con la categoria
segnalata (rosso/arancio, frase "decidi tu") invece del bianco "non filtrato", e il
bottone «Ri-valuta» lo salta (scelta owner 2026-08-29: la segnalazione resta visibile,
utile come dato sui falsi positivi; sbloccarlo è un gesto suo). `local:` è la
**sessione locale**: Claude che lavora sulla macchina dell'owner, in chat con lui (lo
strumento che apre un feedback da lì è `npm run feedback:apri`). In dashboard è una
categoria d'autore PROPRIA — né agente esploratore né automazione cloud: il contesto in
cui nasce un ritrovamento è diverso da entrambi, ed è l'unica cosa che il mittente serve
a dire.

**Aggiornamento 2026-08-19 (smontaggio sotto-feedback, docs/SPEC-RIDISEGNO-MAX.md §1).**
L'estensione `todo→done` / `working→done` (attore routine), introdotta in F3 per il
pianificatore che spezzava le spec in sub-feedback, è RITIRATA dalla macchina a stati: il
pianificatore non esiste più. Le chiusure manuali senza
branch (`npm run feedback -- <id> done "…" --come-routine`) restano legali come
CATENA di passi (`canReach` attraversa l'iter todo→working→revision_*→done). I
sub-feedback storici (#N.x) restano visibili e lavorabili; ~~è sparita solo la
possibilità di crearne di nuovi~~ **(superato)**: i figli `#N.k` nascono ancora, sono i
derivati che il server apre dopo una verifica (sopra, e §4c) e quelli che apre l'owner
(per esempio la risposta a una domanda su un lavoro già fuso, §5). Di quella regola resta
vero solo che chi lavora un feedback non lo spezza in figli. Dal ridisegno del lavoro (§3a) ci sono due porte
dirette verso `done`, strette: `todo → done` della pipeline per una segnalazione unita a
un pacchetto fuso (o un derivato in correzione fuso col suo lavoro, `statusReason: in_correzione`,
§4c), e `working → done` della routine per un feedback già risolto su main.
Questa la tabella la permette a ogni routine, ma il server la accetta solo dal primo
lavoro, o dalla sua ripresa su un ramo che non porta niente rispetto a main (#2427), con `--reason gia_risolto` e la fusione che controlla da sé (§3a); qualunque
altra consegna `done` da `working` la respinge. Per una routine `todo → done` resta
illegale.

### 3b. Il manutentore (docs/SPEC-MANUTENTORE.md, #1958, #1959)

Rivede il § 3a dove dice altro. Il manutentore è un ruolo **fidato** (decisione dell'owner, #2215.1) con la sua chiave (classe
`manutentore`, endpoint `routineManutentore`) o col biglietto che il pacemaker lega alla sessione accesa per lui
(ruolo `manutentore`, contesto piccolo nel payload): legge schede, testi e rapporti (testi e rapporti solo
nell'ambiente dei riservati) e scrive solo ordini che il server applica. Mai fusioni, L5, codice, risposte
all'owner, il freno.

- **La scala.** 3 = urgentissimo: entrata in coda da primo lavoro (`treDal`, scritto dal server, #2970) sveglia subito il
  manutentore (segnale `priorita_tre`), che la mette in cima all'ordine dove non incrocia i lavori in corso, se serve
  con un'attesa; nell'ordine parte oltre N. Se dopo l'attesa di Gestione → Automazioni (`treAttesaMinuti`, 30 di
  partenza; un valore che il server non legge la fa partire subito) non è nell'ordine, parte da sola fuori
  dall'ordine come prima e in Gestione nasce un allarme. Senza manutentore acceso, o per le 3 nate prima, non aspetta.
  Verifiche e correzioni di una 3 già partita non aspettano niente, e l'escalation di un controllo bocciato passa
  davanti a tutto. Fra due 3 vale l'incrocio (#2680): una 3
  non ancora partita i cui file probabili (nominati nel testo, perizia, scheda fidata, i rami nei due repo) toccano
  quelli di un'altra 3 aperta, già partita o più vecchia e pronta a partire, la aspetta con un'attesa che il server scrive col segno `incrocio`. La scioglie la fusione;
  se l'aspettata si chiude senza fondere, l'attesa cade senza fermare niente, e cade anche quando, a un giro dopo,
  l'aspettata non la tratterrebbe più (ferma prima di partire, non più una 3: #2680.1). Tolta a mano dall'owner
  o dal manutentore non torna: il server segna la coppia in `nonAspetta: [{ id, num }]` sul feedback da cui è stata
  tolta, e fra quei due l'incrocio non vale più in nessuno dei due versi (#3719); rimettere l'attesa a mano toglie il
  segno. Un'altra 3 sugli stessi file si aspetta come sempre. Quali file si incrociano lo dice
  la stessa regola del manutentore (`incroci`). Un fidato non aspetta un non fidato; 2 = importante; 1 = da
  fare; 0 = rimandato a lungo, una scelta. **Mai assegnata** (il campo assente) non è lo 0 (#2970): nella riga del
  manutentore è `null` con `prioritaMaiScritta`, in Gestione un trattino, nella coda per urgenza vale 1; `stato` la
  elenca (`senzaPriorita`, deposito compreso) e il manutentore la assegna. Chi entra in `todo` senza priorità fuori
  dalla pipeline (Gestione, `owner-feedback.mjs`, «segna fidato») vale 1 «da giudicare»,
  salvo un'emergenza già detta dal panel (§4d).
  A cominciare lo decide l'ordine del manutentore (#2269): dentro un primo lavoro parte
  a qualunque priorità da 0 a 2, fuori solo una 3 dopo l'attesa; un ordine vuoto o senza lavori pronti vale come nessun ordine, e
  solo in quella coda per urgenza le 0 e le 1 restano chiuse fino all'ultimo giorno prima del rinnovo. L'ordine
  porta anche i compiti senza feedback (`C-12`), e un feedback può aspettare un compito (`waitsFor` col suo id:
  l'attesa si scioglie quando il compito chiude). Dei giudici solo quello di design mette una 3, a un'emergenza (§4d). Una 3 il manutentore la
  può creare, non abbassare né archiviare: la toglie solo l'owner, e il limite vale per ogni automazione,
  riordino del lunedì compreso, giudice di design e risposte
  automatiche delle domande (#2000, #2291; regola unica in `src/shared/prioritaTre.js`, che il server incorpora e
  ricontrolla sul documento al momento della scrittura, e che rifiuta anche chi scrive senza sapere la priorità di
  adesso). Archiviarla dentro un lavoro che resta a 3 (doppione di una 3 che avanza, unione col figlio a 3) non la
  toglie: si sposta. Ogni scrittura lascia sul feedback chi l'ha fatta e quando (`prioritaScritta`, accanto a
  `prioritaOwner` nelle schede). Le 2 di prima scendono a 1 con l'operazione una tantum `transizione` di
  `ownerManutentore`.
- **Quante insieme.** Niente tetti per priorità: le 3 partono oltre N (dall'ordine, o da sole dopo l'attesa), il resto fino al parallelismo **N** del
  manutentore, sotto il **freno d'emergenza** dell'owner (`config/routines.maxSessions`, 1–40, predefinito 20,
  Gestione → Automazioni). Senza N vale il freno.
- **Guasti.** Niente fermo globale: il lavoro che dichiara un guasto resta fermo (`fermoManutentore`) finché
  `sblocca` del manutentore o dell'owner, una loro nota o un'attesa sulla correzione non lo sbloccano; gli altri
  lavori vanno avanti. Lo sblocco del manutentore su un guasto, anche scritto come nota, non scrive nelle note (il testo resta nello stato,
  `ultimoSblocco`), quindi non sporca chi riprende (#2215); chi riprende una domanda lo riceve in `ripresa.sblocco`, col
  testo solo se fidato e fuori dai riservati, e le note del fermo e dello sblocco non diventano la domanda (#2751). Una **domanda di processo** nel rilascio (`--processo`)
  ferma il lavoro allo stesso modo e sveglia il manutentore, non l'owner; la sua risposta è una nota, che chi
  riprende legge; col manutentore spento resta nelle note e il lavoro non si ferma.
- **Lavori server che restano locali (#2036).** Un lavoro server il cui biglietto nascerebbe non fidato (ramo non
  pulito, contenuto sporco…) non è lavoro pronto per nessuna voce: niente accensioni, niente posto nel sondaggio. Il
  server scrive `{ motivi, ruolo, atMs, cause }` nell'indice `routine-locali/indice` (fuori dalle schede, #2826), che
  Gestione mostra come «Fermo: resta locale» col motivo, e lo toglie quando il giudizio torna pulito o il biglietto
  nasce. Le schede del manutentore lo
  mostrano come fermo `resta_locale`, e un lavoro fidato che ci resta più di un'ora lo sveglia (segnale
  `resta_locale`, #2215). Il contenuto scritto da un biglietto sporco conta solo per i ruoli che leggono le note: il
  controllo di sicurezza nasce pulito lo stesso. Quello che scrive il manutentore, note comprese, non sporca: un lavoro
  server riparte dopo la sua risposta senza un gesto dell'owner (#2215.1).
- **Rilascio.** Ogni worker registra da sé, dal transcript, gli strumenti falliti (`strumentiFalliti`: nome,
  errore in una riga, cosa è successo dopo) e le attese sopra 30 s (`attese`: cosa, secondi), sul biglietto.
- **Account.** Il manutentore spegne e riaccende A e B e sceglie il primo (di norma B); le esclusioni dell'owner
  restano sue e si sommano. Niente riserva del 10% su A.
- **Ritmo.** Decisione del mattino col contesto intero, poi accensioni col contesto piccolo: battito ogni 2 ore,
  segnali del server (guasto, deploy rosso, suite rossa, nata morta, domanda di processo, owner), sveglia chiesta
  (minimo 5 minuti), con un tetto di accensioni al giorno suo. Il fermo su un guasto suo (quali accensioni
  restano) e il controllo sulle sessioni chiuse bene, con la soglia e lo stato, stanno in docs/SPEC-MANUTENTORE.md § 7.
  Memoria nel **taccuino** (`manutentore/taccuino`,
  aggiornato a sezioni o riscritto, sempre con la versione letta); il **recap** del giorno (`manutentore-recap/<giorno>`) in Gestione →
  Automazioni. Le **novità** (`manutentore-novita/<versione>`) non le scrive lui: le riscrive un compito ricorrente fuori
  dai riservati (`novita.consegna`), solo senza link nuovi.

### 3c. La priorità come posto, la fila (SPEC-FILA § 1, § 2.1-2.5, § 2.12; #3033)

- **Interruttore.** `config/routines.filaAccesa`, spento alla nascita. Spento non cambia niente: vale l'ordine del
  manutentore (§3b). Acceso, l'ordine lo dà la fila e quello scritto a mano non si legge; con la fila vuota o senza
  lavori pronti parte solo una 3, mai la coda intera.
- **I quattro posti** (tabella `POSTI` in `src/shared/feedbackTransitions.js`): 3 emergenza, 2 fila, 1 fuori dalla
  fila, 0 catalogo. Senza priorità un feedback vale 1 `da giudicare`. Un 1 porta il motivo in `posto1`
  (`{ motivo: 'da_giudicare' | 'fermo', su }`; senza, `da_giudicare`); lo scrive il manutentore con
  `priorita <N> 1 --fermo "<su cosa>"`, e cade quando la priorità lascia l'1. Il giudice di
  design scrive solo le 3 (§4d): il resto resta 1 `da giudicare`.
- **Il posto in fila.** `filaDal` è l'istante del primo ingresso a 2 o 3 da aperto, e non si toglie mai: chi esce e
  rientra torna al suo posto. `inFila` segna chi è aperto a 2 o 3 (la fila si legge da lì, senza sfogliare il deposito).
  Li scrive solo il server, dal trigger della scrittura del feedback, qualunque strada abbia cambiato la priorità;
  `firestore.rules` li vieta ai client (`CAMPI_FILA`). Le 3 stanno davanti, fra loro per ingresso; poi le 2.
- **Il giro di lettura** (#3042, `npm run manutentore -- giro lancia`). Lo fa un compito con l'ambito `giro_lettura`.
  Il server gli dà i `giroQuanti` feedback a 1 `da giudicare`
  in coda e mai partiti, i mai letti per primi dal più vecchio, poi i letti meno di recente, coi conteggi per posto e le
  fusioni al giorno. Un agente Opus senza credenziali li legge (Haiku guarda prima main per i nati da più di
  `giroControlloDopoGiorni` giorni) e risponde a scelte fisse: fila, rimandato, catalogo, fermo con la domanda, archivia.
  Il compito consegna l'esito al server; il manutentore lo applica per id (`giro applica <id>`). Il server ne promuove
  al più `giroMaxFila` e mai oltre il tetto, nell'ordine dell'agente (`filaDal` uno dopo l'altro), e conta letture e
  rimandi in `giroLettura`. Regole dell'esito: `src/shared/schede.js`; numeri in `config/routines`.
- **Chi parte** (`functions/src/routine/fila.js` del server). Un primo lavoro a 2 parte se c'è un posto di N, se non
  aspetta niente e non è fermo, e se i suoi file non toccano quelli di un lavoro in corso né quelli prenotati.
  Prenotati: i file del **primo** lavoro della fila fermo solo per i file. I file di un lavoro: la stima (testo,
  perizia, scheda) per chi non è partito, la stima più i file del ramo per chi è partito. I file esclusi dal confronto
  stanno in `config/routines.filaEsclusi`. Le 3 partono come in §3b (fra loro con le attese di #2680).
- **Chi tiene i file** (#3529). Un lavoro partito li occupa solo se può andare avanti da sé: un agente al lavoro, la
  verifica, il controllo o la fusione in coda, un posto al prossimo giro. Non li occupa, e non prenota nemmeno se è una
  3, chi è fermo per guasto, processo o permesso, in design, con una domanda bloccante aperta, in attesa di un lavoro
  non fuso, o lavoro server che resta locale: la regola è `percheNonAvanza` di `select.js` del server, la stessa che
  dice all'ordine chi si muove. Sbloccato, riprende dal suo ramo al suo posto (`filaDal`) e li rioccupa, anche se un
  altro intanto li usa: si riallinea chi fonde per secondo.
- **Tetto.** Con la fila accesa nessuno tranne l'owner porta un lavoro a 2 (né il manutentore ne apre uno a 2) se la
  fila ne ha già `config/routines.filaTetto` (200 alla partenza): lo controlla la scrittura della priorità del server,
  per ogni strada (manutentore, riordino della coda, chiavi); l'owner sì.
- **Stato.** `manutentore.mjs stato` dice per ogni lavoro in fila non partito perché: posti finiti, attesa di #N, file
  occupati da #N, file prenotati per #N, fermo (`stato --fila` la mostra anche spenta). La consegna all'accensione
  conta soltanto chi aspetta un posto (#3506, `filaPerLaConsegna`). La soglia del lavoro incagliato
  (`filaSogliaIncagliatoOre`, 12 alla partenza) sta in configurazione per § 2.11.
- **Attese** (§ 2.6, #3034). Chi aspetta resta al suo posto e non prenota file. Un aspettato entrato in fila dopo chi lo
  aspetta passa subito davanti a lui (nell'ordine del giro, senza scritture). Un 2 che aspetta un aperto a 1 o a 0 va a
  1 `fermo: aspetta #A` e rientra quando A entra in fila (o si chiude). Con l'eredità della priorità (#1630) succede
  solo quando A non sale: tetto pieno, priorità illeggibile.
- **Fermi sull'owner** (§ 2.7, `functions/src/routine/filaFermi.js`). A ogni giro del pacemaker un 2 in fila senza
  semaforo vivo che aspetta una domanda (la regola di Gestione, `domandaCheAspetta`), un L4 che il manutentore non
  può decidere (la regola del suo segnale, #2338; un suo sì rifiutato per com'è il lavoro lo porta lì subito; i fidati
  dall'owner a catena pulita non aspettano, li decide la regola del server, #3224) o un L5 (sempre dell'owner, #3314) va a 1
  con `posto1 { motivo: 'fermo', su, causa, rientra: true, dalMs }`; i suoi file restano liberi. Caduto il motivo il
  pacemaker lo rimette a 2 (anche a fila spenta, senza tetto: `filaDal` non cambia, torna al suo posto). Chi torna da
  un'approvazione con un ramo prende un fermo di processo «da controllare che serva ancora»: riparte (riallineamento
  compreso) quando il manutentore lo sblocca. Un fermo scritto a mano (`priorita N 1 --fermo`) non rientra da solo; una
  3 resta 3.
- **Fila corta, unioni, quanto manca, incagliati** (§ 2.8-2.11). Lo stato dice la fila corta (posti liberi e nessuno
  che parte) coi feedback a 1 da giudicare, i fermi della fila con l'età, e per ogni lavoro quanti ne ha davanti e i
  giorni (davanti diviso le fusioni al giorno, `fusoIl` degli ultimi tre giorni; senza fusioni i giorni mancano). Il
  pacchetto prende il `filaDal` più vecchio degli originali. Un partito con un ramo nato da oltre la soglia e lavori
  fermi sui suoi file è segnalato come incagliato, niente si ferma; chi non tiene più i file non c'è, e lo stato dice
  perché è fermo. Per un «da giudicare», quanti verranno letti prima
  (mai letti dal più vecchio, poi scheda meno recente). `manutentore.mjs quanto [N]` e Gestione (il posto sulle righe e
  Automazioni → Fila, #3114: `quanto` e `stato` di `ownerManutentore`) leggono la stessa stima. Le voci di `quanto`
  possono portare `rimandi` (quante volte il giro di lettura l'ha rimandato, § 3.5): Gestione lo scrive quando c'è.

### 3a. Il ridisegno del lavoro (SPEC-RIDISEGNO-LAVORO.md, #1680)

I numeri che motivano ogni regola stanno nella spec, § 1. Qui le regole come le
applicano strumenti e server.

**Una sessione per feedback.** Il manutentore scrive sul server l'ordine dei feedback da
accendere (`npm run manutentore -- accendi N,M,…`, documento `config/manutentore`, con la
chiave del manutentore o il biglietto della sua sessione; `accendi --niente` lo svuota). Lo
strumento rifiuta, con l'indice delle schede, un numero che aspetta un feedback aperto fuori
dall'ordine (anche l'unita di un pacchetto nato prima del 30/10, che aspetta il pacchetto):
non partirebbe mai; `ordine` segnala quelli la cui attesa è nata dopo. Con un ordine un primo lavoro parte solo per i
feedback dell'ordine e per le priorità 3; verifica, correzione, controllo di sicurezza,
riallineamento e risposte dell'owner li assegna il server come sempre, anche per i feedback
fuori dall'ordine. A ogni giro le due voci del pacemaker (la normale e quella dei lavori
server) prendono i lavori ammessi dalla scelta di sempre (fiducia, pause, crediti, attese,
semafori) senza un'accensione già in viaggio (una sessione accesa per quel feedback che
non ha ancora preso il biglietto: dopo il biglietto il lavoro seguente si accende subito, e
all'arrivo si tolgono le voci delle sessioni arrivate), in quest'ordine: una priorità 3 fuori
dall'ordine (regola 7) e le risposte dell'owner e gli smistamenti delle domande, i feedback
dell'ordine nella sua sequenza (primo lavoro o già iniziati che siano), i lavori già
iniziati fuori dall'ordine, il resto nell'ordine della coda. Con un ordine né la priorità
né l'essere già iniziato scavalcano questa sequenza (#2411): la voce server accende i suoi
lavori dell'ordine anche quando un lavoro server più urgente li supererebbe, i posti liberi
fra le due voci vanno a chi viene prima nella sequenza comune (senza i lavori che il server
fa da sé e senza i feedback con una sessione già in viaggio), e una sessione lascia il posto
all'altra voce solo per un lavoro che le sta davanti nella stessa sequenza. Le accensioni di
una voce nello stesso giro occupano un posto di N anche per le voci dopo di lei. Le voci
accendono una sessione per ciascuno fino ai posti liberi, e per ogni routine non più di
quanti biglietti al minuto il server dà alla sua chiave, meno uno per il manutentore: le
altre vanno all'altro account o al giro dopo (#2343). Una priorità 3 già in viaggio non
conta fra le pronte e, come le sessioni vive sulle 3, non occupa un posto di N. Legano ogni sessione al suo
numero con l'id che la risposta di accensione restituisce (`routine-accensioni/<sessione>`);
per un primo lavoro la voce normale fa prima la ricerca «già risolto su main» e la lega
anche quella. La sessione di un compito senza feedback resta libera, e una sessione libera
con un ordine riceve la stessa scelta: niente primo lavoro fuori dall'ordine. Con o senza
ordine, nessun lavoro (primo lavoro, verifica, correzione, controllo di sicurezza) di un
feedback legato a un'altra sessione accesa che non ha ancora preso il suo biglietto (entro
la finestra d'avvio del pacemaker; dopo è nata morta e il feedback torna libero). Una
sessione accesa che riceve un no al posto del biglietto (tetto per chiave, N pieno, o
altro) si chiude, e il suo feedback torna libero subito. Sotto N una sessione libera
prende prima il prossimo dell'ordine, poi il resto, e non il posto che una sessione accesa
per l'ordine e ancora in viaggio sta per prendere. Quando
una sessione conta i lavori dell'altra voce per lasciarle il posto, l'ordine vale anche
lì: un primo lavoro che il pacemaker non accenderà non chiede un posto. Un numero
dell'ordine chiuso o inesistente non conta, e un ordine vale solo se almeno un suo numero è
aperto e non fermo (un primo lavoro che una voce può cominciare adesso, o un lavoro in corso
che non aspetta altri feedback, domande o il manutentore): non conta un lavoro server con
l'interruttore spento, né uno che resterebbe locale, per qualunque chiave chieda (#2269.1);
altrimenti vale come nessun ordine anche per l'accensione: sessioni libere, nessun legame,
nessuna ricerca su main. Senza ordine vale la coda per priorità, come ripiego (SPEC § 4). Le unite di
un pacchetto nato prima del 30/10 si chiudono su ogni strada che porta il pacchetto a
`done` (§ Pacchetti). La sessione accesa così è l'orchestratore, cieco, col prompt salvato di
sempre: il comando `ticket` manda l'id della sessione (`sessione`), e il server, dopo la
parola d'ordine, le dà il biglietto del suo feedback anche senza numero; dopo quel
biglietto ogni altra richiesta della stessa sessione è «niente»
(`sessione_finita: …`), e un numero diverso dal suo è un rifiuto. Un feedback, una
sessione: verifica, controllo di sicurezza e correzione li accende il pacemaker in
sessioni nuove. Una sessione si può ancora accendere a mano per un feedback: il preflight
con `--feedback <N>` consegna `routines/roles/sessione.md`, cieca come l'orchestratore
(chi tiene la parola d'ordine non legge mai il testo di un feedback), che chiede il
biglietto di QUEL feedback (`ticket <parola> --feedback <N>`) e lancia un worker. Un
biglietto di un altro feedback lo strumento lo restituisce subito ed esce come guasto. Il
server fa passare la scelta di sempre ristretta a quel numero e dà il ruolo che serve
adesso; se non c'è risponde «niente» col motivo: `non_in_coda: #N <perché>`, i posti
pieni con il codice di sempre, `feedback_inesistente`. Un numero malformato è un rifiuto
(`bad_feedback`). Un feedback già risolto su main il biglietto lo prende: lo chiude il
primo lavoro.

**Già risolto su main.** Prima dell'accensione (pacemaker) o al primo ritiro del primo lavoro il server cerca, con l'API di
GitHub, le fusioni sulla linea principale di main che portano un commit che cita `#N`
(la fusione stessa o un commit del ramo fuso) dopo la nascita del feedback e la sua
ultima riapertura (`riapertoAt`, che il server segna quando un feedback chiuso torna
aperto; senza, l'ultima chiusura, `resolvedAt`, che il server scrive anche per ogni chiusura
sua, `done` o `archived`), e le passa in `payload.suMain`, anche vuoto; il biglietto se le tiene. Se
GitHub non risponde o la finestra supera i tetti, `suMain` manca e dispatch fa la
stessa ricerca da sé (`scripts/lib/su-main.mjs`), dall'ultima riapertura se il payload la
porta (`feedback.riapertoAt`, che il server manda anche quando ha solo l'ora dell'ultima
chiusura). Una finestra oltre i tetti il server la riconosce con una chiamata e il segno
passa nel biglietto, così al ritiro non la rifà; dopo un guasto di GitHub sì. Il server e
dispatch segnano `propria`, con la stessa regola (nella lista e nella prova della chiusura
`gia_risolto`), la fusione del lavoro stesso del
feedback, quella del cancello (`merge-gate: #N`) e quella approvata dall'owner del suo
ramo (`finish: worker/<id>-<ora>`): vuol dire riaperto dall'owner, non risolto. La sessione
la ricontrolla come primo passo e, se è chiuso davvero, consegna senza ramo `deliver
status --status done --reason gia_risolto --fusione <sha>` con report e frase: `working
→ done` (routine, `statusReason: gia_risolto`). Lo strumento rifiuta uno sha che non
sta sulla linea principale di `origin/main`; il server lo riprova da sé e lo accetta
solo dal primo lavoro (o dalla sua ripresa, se il ramo non porta niente rispetto a main
né nell'app né sul server: #2427), da `working`, se la fusione sta sulla linea principale (una
fusione più vecchia di quanto il server rilegge di main, ~12.000 commit, basta che sia
arrivata su main), porta una citazione del feedback, è più recente della nascita e dell'ultima riapertura e non è
la propria. Chiude come il cancello (stato del giro azzerato) con la frase, il report
preceduto dalla riga della fusione e la versione di `package.json` sulla fusione. Un
rifiuto dice il motivo, e la sessione lavora il feedback come sempre.

Un allarme della suite (`agent:costruzione`, scritto dal server) nasce col commit su cui
la suite ha dato il rosso (`commitProvato`, dal `--commit` di `scripts/build-alarm.mjs`),
e il primo lavoro lo riceve in `payload.commitProvato`. Per lui la prova cambia (#2148.1):
il rosso può averlo corretto la fusione di un altro feedback arrivata mentre la suite
girava, che non cita l'allarme ed è più vecchia della sua nascita. Il server accetta
allora una fusione sulla linea principale (o arrivata su main, oltre la finestra) che il
commit provato NON contiene, più recente dell'ultima riapertura (non della nascita),
senza chiedere la citazione, e mai la propria.

Un **doppione** di un feedback già risolto non ha fusioni che lo citino (#2046): la
sessione aggiunge `--doppione-di <M>` e il server riceve `doppioneDi`. Lo strumento
rifiuta solo un numero storto, con la stessa forma del server (#2046.2); il server, al posto della citazione del feedback e della
nascita, vuole che la fusione sia di M (cita `#M`, oppure è lo sha registrato alla
chiusura di M o nomina il suo ramo: l'approvazione dell'owner fonde «finish: <ramo>»
senza numero), che M sia un altro feedback e stia in `done`, e che la fusione sia più recente
dell'ultima riapertura del doppione e di quella di M (riaperto dopo, vuol dire non risolto; #2046.1). Un
rifiuto nomina la fusione registrata alla chiusura di M, già provata con le stesse regole, o il suo ramo. Il report
porta in testa anche la riga «doppione di #M». Al contrario, il rifiuto di un «già risolto» semplice con una fusione
che non cita il feedback o che precede la sua nascita, quando l'oggetto nomina un altro feedback chiuso
(«merge-gate: #M» o il suo ramo), indica `--doppione-di M` con la stessa fusione (#2583).

**Pacchetti** (#2270: una strada sola). Un pacchetto P unisce più segnalazioni della stessa
area in un lavoro solo. Lo chiede solo il manutentore, `pacchetto <N,M,…>` sulla sua chiave:
il server fa nascere un feedback nuovo col campo `unisce: [{ id, num }]` (in chiaro; ai
client le regole lo vietano alla nascita, come `unitoIn` e la fiducia) e un testo suo, coi
soli numeri e titoli degli originali. Le altre strade rispondono col motivo e non fanno
niente: `pacchetto <P> <N,M>` su un feedback esistente (dice la forma nuova),
`feedback:apri --pacchetto` e il pacchetto dal cloud (dicono che le unioni le chiede il
manutentore), `coda.unione` e il biglietto d'unione del riordino.

*I controlli, prima di scrivere niente.* Il server rifiuta col motivo, tutti insieme, gli
originali che non può assorbire: non `todo`, con un ramo o un biglietto vivo, a priorità 3
(o che non si legge), un lavoro locale, fermi su una domanda dell'owner o su un fermo del
manutentore (la risposta cadrebbe sull'originale archiviato, #3367), già assorbiti o già
dentro un pacchetto aperto; e
meno di 2 o più di 20. Rifiuta anche un giro di attese: P aspetta quello che aspettavano gli
originali, meno loro stessi, e se una di quelle attese porta, anche a catena, a un
originale, P aspetterebbe sé stesso. Oltre le 20 attese di un feedback non nasce e lo dice
col numero. Il ruolo aggiunge le sue regole (stessa area, catene di attese, originali che si
contraddicono): routines/roles/manutentore.md.

*La nascita.* P è fidato solo se lo sono tutti gli originali (sono i suoi `genitori`), ha la
priorità più alta fra loro (quella scelta dall'owner vince e resta sua), e il segno dei
lavori server se lo chiede il manutentore o se un originale lo porta. Poi ogni originale va
`todo → archived` (routine) con `unitoIn` = P e la nota «Assorbito nel pacchetto #P»: è
**assorbito**, non eliminato. Esce dalla coda, dalle liste e dai conteggi di Gestione e dalle
schede del manutentore; la scheda di P in Gestione li elenca (numero, titolo) e li apre, e la
scheda di un assorbito riporta a P. Nessun documento si cancella: l'app di chi ha segnalato
riconosce la sua segnalazione dall'id. Chi aspettava un originale passa ad aspettare P;
un'attesa scritta dopo su un assorbito la sposta su P la coda, invece di mandare all'owner
chi aspetta (`attesa_chiusa`), tranne quando P aspetta già chi l'ha scritta, anche passando
per altri lavori: lì sarebbe un giro, e va all'owner.

*Assorbito* (una regola sola, `SN_FB_ATTESE.assorbito`, per Gestione, scheda pubblica e
attese del server, #3367): un originale `archived` o `done` col rimando `unitoIn` a un P che
lo elenca in `unisce` e non si è chiuso senza fondere (`archived` senza versione,
`*_confirmed`: un P verificato dall'owner, `archived` con la versione, è fuso). Il
rimando da solo non basta: lo portano anche i genitori delle unioni del riordino, il cui
figlio non è un pacchetto, e gli originali di un P archiviato; questi stanno negli
Archiviati come ogni archiviato, con la scheda pubblica «chiusa».

*Chi lavora P* riceve nel fascicolo, per ogni originale, titolo, testo, conversazione con le
decisioni dell'owner e allegati, con l'intestazione che dice che fanno parte della richiesta
(#2267): tetti larghi, e quello che resta fuori lo dice.

*Alla fusione di P* (`done`) il server chiude ogni unita PRIMA di scrivere P: un assorbito
`archived → done`, una dei pacchetti di prima che aspetta P `todo → done`; tutte (pipeline,
`statusReason: pacchetto`) con la frase di P come `userNote` (senza, una frase di ripiego, e
le note di P lo dicono; la frase scritta dopo su P con `npm run feedback -- P --frase`
arriva anche alle unite chiuse così, e il promemoria della frase vale anche per un
pacchetto), la versione e lo sha della fusione, con un gancio solo per ogni strada del
server che porta P a `done` (cancello, fusione approvata, recupero, «già risolto»). Il
premio e l'annuncio «risolta» a chi ha segnalato partono dal `done`, come per ogni altro
feedback. Le scritture che non passano dal server (`server:fondi` dal PC, la chiusura a
mano) non rimettono in coda le unite dei pacchetti di prima: un'unita che aspetta un P fuso
ed è nel suo `unisce` non parte (attesa `pacchetto`), e il giro delle attese del pacemaker
la chiude nello stesso modo, con la riga nelle note di P. Un'unita che è a sua volta un
pacchetto chiude prima le sue, fino a 5 livelli: più in basso le chiude il giro delle
attese, e le note lo dicono. Una in un altro stato, assorbita in un altro pacchetto o che
non aspetta più P, resta dove sta e le note lo dicono. Il messaggio della fusione cita le
unite (`merge-gate: #P via server (unisce #N, #M)`), così la ricerca «già risolto su main»
le trova. P risolto senza la sua fusione (il «già risolto», il «Risolto» dell'owner) chiude
lo stesso gli assorbiti, con la sua frase. Un assorbito archiviato non ha scheda
pubblica: la prende quando si chiude risolto, così chi l'ha segnalato riceve «risolta» con la
frase invece di un «chiusa» muto. P archiviato senza fusione: i suoi originali non sono più
assorbiti e tornano negli Archiviati con la scheda «chiusa»; se il lavoro serve ancora li
rimette in coda l'owner, da Gestione (`archived → todo`), e uno rimesso in coda può entrare
in un pacchetto nuovo. Le unite dei P fusi prima che la fusione le chiudesse, rimaste
archiviate, le chiude una volta come risolte, con la frase di P, il pacemaker (#3367), anche
sotto un P già verificato dall'owner.

I pacchetti nati prima restano come sono: quelli con la spec nei turni «SPEC DEL PACCHETTO»
(#2038) la consegnano fra i documenti, se P è fidato e nato dall'owner o da una sessione.

**Il piano.** Un lavoro grosso (una spec in più fasi, un pacchetto) consegna il piano
prima di toccare codice e a ogni parte chiusa (`deliver piano --piano <file.md>`, al più
64 KB, oltre è un rifiuto col numero): il server lo scrive nelle note per l'owner, lo
tiene cifrato nel feedback (l'ultimo sostituisce il precedente) e lo rimanda a chi
riprende, nel primo lavoro e nella ripresa (`payload.piano`). Lo consegnano solo il
primo lavoro e il correttore di una ripresa. Alla chiusura il piano si toglie: un
feedback riaperto riparte senza il piano di un lavoro già fuso. Figli (#N.M) per spezzare un lavoro non se ne
aprono più: il contenitore è il pacchetto.

**Il motivo del correttore.** Chi corregge (fixer, nel riallineamento e nella ripresa)
consegna `dispatch.mjs --record-fixed … --motivo "<tipo>: <dettaglio>"`: conflitto coi
file (o «nessuno»), prove rosse con le prove (ogni volta che la critica elenca unit rossi
sulla fusione, anche con dei conflitti), ripresa, altro col testo. Le voci si separano con
virgole o punti e virgola; senza, con gli spazi, e un nome con lo spazio va fra virgolette.
Forme e parser in `SN_VERIFIER_ROUND.leggiMotivoCorrettore`. Senza motivo lo strumento non consegna, e il
server rifiuta la consegna `fixed` di un correttore senza un motivo che il parser rilegga
identico; quello valido lo scrive nel biglietto (`motivo`, più `riallineamento` del
client) e nelle note per l'owner. Una fermata nella stessa consegna (segnalazione o
domanda, che va in `design`) vale come motivo. Il rilascio non si blocca: terrebbe il
semaforo a un worker morto.

**La verifica dopo un riallineamento.** Dispatch scrive nel marcatore del ruolo la base
del confronto (`dal`: lo sha verificato se il server lo manda come `shaVerificato`, sennò
la punta che il correttore riceve). A chi verifica il riallineamento il perimetro arriva
con lo sha verificato del server: se in copia manca dispatch lo scarica da origin (un rebase
lo toglie dai rami), e se è la punta stessa del ramo non va nel marcatore e il compito dice
che il confronto manca, invece di dare un diff vuoto (#1968). Fa eccezione la punta che il
riallineamento non ha mosso: la consegna lo vede da sé e lo scrive nella prima riga del report,
dispatch riconosce quella riga e tiene il commit nel marcatore, così i file risolti sono zero e
restano gli unit (#3723). Vale per la sola app: con un ramo sul server, o un elenco di file mandato dal
server, il compito dice cosa resta da verificare lì (#3928). Se il report di chi ha rifatto
la base nomina un commit di `main` che la punta non contiene, il rebase non è arrivato su
origin (#2101); lo stesso se la punta verificata è nata quando sulla catena delle fusioni di
`main` era già arrivato, da oltre mezza giornata, qualcosa che non contiene (il report può non
nominare lo sha). Sulla punta verificata il compito dice di registrare senza rilievi, così il
lavoro torna alla fusione, che rifà il riallineamento se serve ancora; con altri commit
sopra, chi verifica li prova e ne fa un rilievo interno. Quello sha il server lo tiene
sul commit che un verificatore ha approvato: un salto dopo un riallineamento pulito marca
passata la punta nuova per il cancello, ma il riallineamento dopo riparte dall'approvato,
anche nel confronto che decide il giro: per questo anche a chi riallinea dispatch scarica lo
sha verificato che manca in copia. Alla consegna lo strumento guarda due cose: i file in
cui la punta nuova non è quello che git ottiene da sé rifacendo la modifica verificata
sopra la base nuova (`git merge-tree --merge-base`, `fileRiscritti`: una riga spostata
nello stesso file conta, le righe cambiate da main accanto no), e i file in cui la punta
verificata va in conflitto con main (`git merge-tree`, `fileInConflitto`), più quelli che
il motivo dichiara. Manda `riallineamento: { fileRiscritti,
fileInConflitto, giro }`. Se tutti stanno fra i file di servizio (`FILE_DI_SERVIZIO`:
`src/shared/patchNotes.js`, `src/shared/capabilities.js`, `tests/rossi-noti.json`,
`PATTERNS.md`, `PATTERNS-SICUREZZA.md`), o non ce n'è nessuno, niente giro nuovo di verifica: bastano le prove del
server sulla fusione, e il controllo di sicurezza resta. Un file di codice in conflitto o
riscritto chiede la verifica intera, perché è logica che nessuno ha guardato (anche un
conflitto risolto tenendo le due parti, che lascia la modifica del ramo uguale). Un
motivo «prove rosse» chiede la verifica qualunque file tocchi: chi riallinea quei rossi
non li corregge, e saltare la verifica li riporterebbe al cancello senza fine (#2590);
lo stesso vale per il server quando la fusione si era fermata per prove rosse, anche per
la suite del server rossa. La
regola è `giroDopoRiallineamento` in `verifierRound.js`; il server rifà il confronto da
sé con l'API di GitHub e non si fida di quello del client: per i conflitti approssima
`merge-tree` (zone sovrapposte o a contatto nei file toccati da tutte e due le parti;
nel dubbio, conflitto), per i riscritti confronta testo e posto delle righe, portati su
main dalle sue modifiche (nel dubbio, riscritto: giro pieno). Per questo dispatch spinge il ramo prima di consegnare, e se la
punta non contiene `origin/main`, non parte o su origin non risulta uguale, non consegna
(#1964: altrimenti chi verifica dopo legge il commit già verificato). Basta main letto dal
server all'apertura del lavoro (`mainAllaPresa`: nel biglietto, nel payload e nel marcatore,
lo stesso valore dalle due parti, #2953.1): main andata avanti dopo il
rebase la riallinea il cancello, e rifare rebase e unit costava un giro (#2236). Vale anche per
`deliver fixed`; una consegna che si ferma con una domanda non riallinea e passa. Ogni
guasto (GitHub giù, sha sconosciuto) vale `pieno`. Un main cambiato in più file di quanti
GitHub ne elenca non lo è: il server legge i contenuti dei file del lavoro (#3383). Un
lavoro che tocca anche il server confronta allo stesso modo la sua parte del server,
dalla punta verificata a quella registrata dell'ultima spinta (`realign.shaVerificatoServer`):
lì nessun file è di servizio, quindi la parte del server deve restare identica o portare
la stessa modifica; senza una delle due punte vale `pieno`. Con `nessuno` il server
scrive «verifica passata» sulle punte nuove (app e server); la decisione, coi file, va nel
biglietto (`giroDopoRiallineamento`) e nelle note.

*Il controllo di sicurezza dopo un giro `nessuno`.* A modifiche identiche (niente riscritto e
niente in conflitto, per il server e per chi ha riallineato) vale quello di prima, se era
passato o l'aveva saltato l'owner e se aveva letto quelle stesse modifiche (#2344, #2627): il
lavoro va alla prova degli unit e al cancello. Con anche un solo file di servizio riscritto o
in conflitto si rifà sul diff nuovo: `patchNotes.js` e `capabilities.js` sono codice che l'app
esegue, e prima della fusione non li legge nessun altro. Per un lavoro non fidato è senza
eccezioni (decisione dell'owner D-319): un'eccezione può valere solo per un lavoro fidato.

## 4. Tab dashboard (deriva SOLO da `status`)

Le tab sono CINQUE e valgono per OGNI superficie che elenca feedback — la
dashboard di gestione (`filo://manage`) e la vecchia pagina dei feedback
(`filo://feedback`, tolta col #1051), che fino al #509 aveva una tassonomia sua (la vecchia
new/draft/todo/review/blocked/clarify/done/verified) e faceva cadere in
"Ricevuti" tutto ciò che non riconosceva: stessa coda, "Ricevuti (3)" di là e
"Ricevuti (9)" di qua. Una superficie nuova non inventa sezioni: chiama
`manageTabFor` / `listForManageTab` / `manageTabCounts`.

`tabFor(status)` = lookup pura, senza `pipeline`, senza `isApproved`, senza `autoMode`. È la scheda dello STATO
(`schedaDiStato`), da cui vengono le azioni dell'owner; dove la riga si elenca lo dice `manageTabFor` (#3114):
- Ricevuti: `unlabeled | suspicious_file | attack | spam | design | aligned`, solo i nuovi da giudicare.
- Aspettano (#3114, `fermoSullOwner`): i lavori fermi su un gesto dell'owner, dal fermo più vecchio (`posto1.dalMs`,
  altrimenti l'ultima scrittura): una domanda che lo aspetta (`domandaCheAspetta`), un'approvazione L4 o L5 (`design` per
  `secaudit` o `l5`, o una richiesta di fusione che aspetta), un lavoro già iniziato (ha un `branch`) fermo su una sua
  decisione. Le azioni restano quelle del suo stato; un clic sulla riga apre la domanda, o il dettaglio col pannello L4/L5.
- Fila (prima «In coda»; il nome di ogni scheda sta in `NOMI_SCHEDE`): `todo | working | revision_capability |
  revision_security | done(non rilasciato)`, comprese le attese fra feedback (#903), che restano al loro posto, e il
  derivato che aspetta la fusione della sua origine (`unlabeled`, `attesa_origine`, #3114.1): non chiede un giudizio, e
  la sua approvazione si chiama «Non aspettare più». A fila accesa (`quanto` dice `accesa`) un selettore 3 2 1 0
  mostra un posto alla volta (`SN_FILA_POSTI`), ricordato; la riga porta il posto al posto dei pallini («in fila: 34°,
  circa 2 giorni», «da giudicare», «fermo: aspetta D-123»), e il perché di chi non parte dallo `stato` del manutentore.
  Spenta, è la coda di prima coi pallini.
- Il segno `localOnly` (#908) non sposta di scheda (#1575): la pratica sta nella scheda del suo stato con l'etichetta «server».
- Le attese (#903): `waitsFor: [{ id, num }]` (in chiaro, da 1 a 20, scrive l'admin da Gestione, `npm run feedback -- <n> --aspetta-anche 676,663.2` (aggiunge), `--aspetta 676,663.2` (l'elenco intero) / `--aspetta-niente` e `feedback:apri --aspetta`; inesistenti, sé stesso e giri si rifiutano; un'attesa già scritta non si rifiuta perché il suo aspettato è sparito; `--aspetta` che toglierebbe un'attesa non fusa si rifiuta senza scrivere, a meno di `--sostituisci` (#1756), e la risposta dice quelle che sostituisce; ogni scrittura (riga di comando, pacchetti, Gestione) ricalcola dall'elenco letto e scrive solo se nel frattempo il documento non è cambiato, altrimenti rilegge (#1756.1, `SN_FB_ATTESE.scriviSullaLettura`); `feedback:leggi` le stampa, una per riga col loro stato): finché un aspettato non è fuso (`done`, o `archived` con `resolvedInVersion`) né biglietti né accensioni per un `todo` o un ramo in revisione, poi entra in coda da solo; se uno si chiude senza fusione o sparisce, il pacemaker lo porta in `design` (`statusReason: attesa_chiusa`) con la domanda e toglie quell'attesa.
  - **L'indice delle attese** (#2853): accanto a `waitsFor` il server tiene `idAttesi`, i soli id in chiaro. Chi cerca
    chi aspetta un feedback (la fusione che scioglie le attese, il pacchetto che le prende) interroga quello, non la
    raccolta intera. Lo scrive il server insieme alle attese; dopo una scrittura della Gestione o degli script lo
    riallinea il trigger delle scritture; i documenti di prima li indicizza una migrazione del pacemaker, e fino a lì
    chi cerca legge tutto come prima.
  - **La priorità risale le attese** (#1630, decisione dell'owner del 23/10): se B aspetta A, `priority` di A
    vale almeno quella di B, lungo tutta la catena (C aspetta B che aspetta A → A ≥ B ≥ C), e **solo verso
    l'alto**: un'attesa tolta o B riabbassato non riabbassano niente. Scatta quando la priorità di un feedback
    sale o gli si aggiunge o cambia un'attesa (anche alla nascita); salgono al suo valore gli aspettati aperti
    (non fusi, non chiusi, non archiviati, non cancellati), e da loro i loro aspettati. Uno con stato o priorità
    illeggibili si salta, mai riscritto più basso. La scrive il server, in un punto solo (trigger sul documento
    feedback, qualunque scrittore), cifrata e col segno `priorityInherited: true` (in chiaro): un'emergenza
    detta dai giudici può alzarla, niente la abbassa da sé; su un `priorityManual` il segno manuale resta e i giudici
    continuano a non toccarla. Con la nota «priorità 3: la eredita da #B, che lo aspetta»; l'alzato entra in coda con la
    priorità nuova. L'owner resta libero di abbassare a mano un aspettato sotto chi lo aspetta; un aspettato fuso
    e poi riaperto eredita alla prossima salita di priorità o cambio d'attesa di chi lo aspetta.
    Logica pura: `ereditaPriorita`, `scattaEredita`, `notaEredita` in `src/shared/feedbackAttese.js`,
    sentinella in `tests/unit/feedbackAttese.test.mjs`.
- Risolti: `done(rilasciato)` — Archiviati: `archived` (+ filtro ⭐; + filtro "Bloccati
  confermati" per `*_confirmed`, decisione presa: restano ispezionabili come log lì).

### 4b. I lavori delle sessioni locali (#908)

`localOnly: { by, at }` (in chiaro, `at` in millisecondi, scrive solo l'admin) dice
che la pratica la lavora solo una sessione locale: la coda delle routine, il recupero
degli arenati e il pacemaker la saltano. In Gestione resta nella scheda del suo stato (In
coda, Aspettano, Ricevuti…) con l'etichetta «server» (#1575): la scheda «Lavori server» non
c'è più.

- Il segno si mette solo su un feedback **fidato** (#1148; lo fa l'owner con «🤝 Segna fidato»
  in Gestione, da riga di comando no), a pratica aperta, non segnalata come
  attacco/spam e non in mano a una routine (`localSignCheck`). Su un utente o una routine
  solo col sì dell'owner: da una sessione dell'owner un feedback torna nei Ricevuti (`design`,
  motivo `locale` senza `domandaId`, nota «Richiede lavoro locale») con `owner-feedback.mjs
  --serve-locale`, e lì l'owner lo approva (#913, sotto). Dalle routine `design`+`locale` senza
  domanda non nasce più: il lavoro server va ai lavori server o chiede la fiducia (§3), e il
  motivo `locale` con `domandaId` è un passo che solo l'owner può fare, chiesto con la domanda.
- **L'approvazione dell'owner (#913)**: `localApproval: { by, at }` (stessa forma di
  `localOnly`, scrive solo l'admin, `localApprovalValido` nelle regole). La scrive
  «💻 Lavoro server» nei Ricevuti (dettaglio, tasto destro sulla scheda, pagina dei
  feedback), insieme a `todo`, `reviewDecision: accepted` e `localOnly`: il feedback torna
  In coda col segno. Dal #1575 il tasto c'è solo sui rombi azzurri nati prima del #1358
  (`design`+`locale` senza `domandaId`), dove è l'unica uscita; su un fidato scrive il solo
  segno. Solo da lì (#957): nessuno strumento delle sessioni lo scrive, perché
  hanno le credenziali dell'owner e un testo d'utente potrebbe convincerle a darselo. Le regole non distinguono la
  pagina da uno script con lo stesso token: il limite sta negli strumenti (sentinella in
  `tests/unit/lavoroLocaleApprovato.test.mjs`). Lo stesso clic segna anche fidato il
  feedback (#1148, callable `ownerFiducia`): è la fiducia, non il segno, a far registrare L5
  senza fermare (§4b); la sessione lo lega a `start`/`finish --feedback`. Non cambia chi l'ha scritto: il lettore lo dice ancora utente, e il testo resta
  un dato. Il sì si scrive solo su chi non è fidato né già approvato; su un
  segnalato l'hover lo dice e serve guardarlo prima.
  Togliere il segno locale lascia l'approvazione. Risolto, il feedback di un
  utente approvato tiene la scheda pubblica (`isPrivateLocalWork`): è da lì che chi l'ha
  mandato vede la risoluzione; senza scheda resta solo il lavoro dell'owner e delle sessioni.
- In Gestione non si mette né si toglie più a mano (#1575): lo mette il server quando chi
  lavora lo chiede (#1358). Da riga di comando `owner-feedback.mjs --solo-locale | --non-locale`, e nasce già messo sui
  feedback aperti da `claude-feedback.mjs --locale` (`--non-locale` per le routine: la
  scelta è obbligatoria, perché una segnalazione per le routine nata locale non la prende nessuno).
- Le sessioni locali hanno le credenziali dell'owner. Per REGOLA (non per un blocco
  tecnico) non spostano feedback dai Ricevuti né dalle conferme `*_confirmed`, non
  lavorano feedback di utenti senza il sì dell'owner e non stampano testo di attacchi: `owner-feedback.mjs`
  rifiuta prima di scrivere.
  La priorità invece la cambiano su ogni stato, Ricevuti compresi, perché non sposta la pratica:
  `owner-feedback.mjs <n> --priorita 0..3`, scritta come il pallino di Gestione (cifrata, `priorityManual`).
- Alla nascita un lavoro locale fidato salta i giudici (`pipeline.skipped:
  'local_proven'`, status `todo`). Alla fusione `npm run finish` manda `feedbackId`
  (da `--feedback <N>` o da `verify-local.mjs start --feedback <N>`): se la pratica è
  fidata e il ramo ha nel registro (`routine-branches`) solo sessioni col biglietto pulito,
  con la punta che si fonde come ultima voce, il server esegue L5 solo per registrare i
  blocchi (`skippedL5: true`, motivo `fiducia`), fonde senza chiedere e chiude la pratica.
  `verify-local start` e `finish` scrivono la voce col biglietto della sessione
  (`scripts/biglietto.mjs`). Manca una condizione → la richiesta aspetta il sì dell'owner in
  Gestione, col motivo, e porta con sé la pratica e le parti mancanti: al sì il server fonde e
  chiude la pratica come qui sopra, con la nota «approvazione dell'owner», o la annota se
  un'altra parte del lavoro manca ancora (#2004). Solo una pratica col segno locale, in
  lavorazione; alla sua chiusura la richiesta locale non si scarta (alla riapertura sì). I rami nati prima del registro, di pratiche migrate, seguono la
  regola di prima (prova del mittente o `localApproval`) finché non si chiudono.

### 4c. Chi nasce senza giudici (#914)

Alla nascita (solo il trigger di creazione) L1 e L2 non girano se il feedback è
**fidato** (#1148, `functions/src/nascita.js`) o è un **processo dell'owner** con la sua prova del
mittente (owner e sessione con quella dell'admin, routine e manutentore con quella del server) nato non
fidato per il biglietto (#3225: lì i giudici danno solo falsi positivi). Questo non tocca raffiche,
corpus né identità, e dove un fidato andrebbe `todo` va in `design` col motivo `chiede_fiducia`, nei
Ricevuti (`pipeline.skipped: 'chiede_fiducia'`): niente parte finché l'owner non lo segna fidato. Vale
anche quando l'origine lo sposterebbe in coda; il lavoro server chiede invece la sua fiducia (`fidato`),
e il derivato in correzione va in coda trattenuto dalla sua attesa. Gli estranei e la ri-valutazione
chiesta dall'owner passano dai giudici come prima. Per il fidato il mittente decide solo dove va:

- lavoro locale fidato (§4b): `todo` col segno, senza nemmeno il cancello degli allegati;
- owner, sessione col biglietto pulito (`claude-feedback.mjs --non-locale`): il cancello degli allegati, poi `todo` In
  coda (`pipeline.skipped: 'fidato'`); la priorità scelta con `--priorita` nasce col documento
  (`priorityManual`), senza scelta vale 1 «da giudicare»;
- ritrovamento fidato del server (`routine:`/`agent:` + `senderProof: 'server'`: ritrovamenti,
  derivati, allarmi della costruzione): il cancello degli allegati, poi dove dice l'**origine** (`pipeline.skipped:
  'routine_proven'`, decisione dell'owner del 04/10). Un ritrovamento NON fidato fa lo stesso
  senza giudici, e dove andrebbe in coda chiede la fiducia (#3225). L'origine è il lavoro del biglietto (`origineId`, lo scrive il server,
  mai la routine; `parentId` resta un collegamento) e conta il genitore diretto:
  - origine fidata (anche un derivato fidato già in coda) → `todo`. Il derivato di un rilievo **interno** (rimasti,
    domande, in correzione) nasce comunque con l'attesa sul lavoro (`waitsFor`, #2554): verte sul codice del suo ramo,
    e nessuna routine lo prende prima che sia su main. Fuso il lavoro l'attesa cade; chiuso senza fusione, il derivato
    va all'owner (`attesa_chiusa`). Un esterno sta già su main e parte subito. Gli esterni di un giro che nominano
    gli stessi file nascono in un feedback solo, e quelli che non nominano file (la critica parla all'owner) uno solo
    per giro; da una fonte fidata entrano invece nel testo di un esterno non ancora partito che nomina uno di quei
    file, o, senza file, di uno nato verificando lo stesso lavoro o sui file che quel lavoro cambia, che
    tiene la priorità che ha (#2680). Per l'incrocio fra 3 un derivato senza file usa quelli del lavoro da
    cui viene, scritti alla nascita (`fileEreditati`): restano dopo la sua fusione (#2680.1). Vale anche per i derivati che
    l'orchestratore locale apre per un lavoro locale (`--aspetta`);
  - origine d'utente non ancora fusa → resta `unlabeled` (`statusReason: attesa_origine`); quando
    l'origine arriva a `done` → `todo`; se si blocca (`attack`, `spam`, `suspicious_file`, i
    confermati, `design` per `secaudit` o `l5`) → `design` (`statusReason: origine_bloccata`,
    rosso, L1 pericoloso sul triangolo, mittente non segnato); se si chiude senza fusione
    (`archived`) → `aligned` (`statusReason: origine_chiusa`). Lo fa il trigger
    `onFeedbackOrigineCambiata` (functions/src/origine.js), e alla nascita si rilegge l'origine
    dopo la scrittura perché un passo appena avvenuto non vada perso;
  - origine sparita → `aligned` (`statusReason: origine_mancante`);
  - senza origine (gli allarmi della costruzione) → `todo`, a interruttori spenti o accesi
    (decisione dell'owner del 05/10, #1035): le routine lo prendono quando l'automatica è accesa,
    come ogni altro lavoro in coda. Il NON fidato (un'esplorazione col biglietto sporco) dal #3225
    non passa dai giudici e non entra in coda da solo: chiede la fiducia nei Ricevuti. La prova è `senderProof: 'server'` col prefisso, mai il solo nome:
    un anonimo che si firma `agent:costruzione` è un utente. L'allarme porta la sua priorità
    (`priorityManual`, 3).
  - un derivato col `?` fa eccezione: dove gli altri andrebbero in coda o ad aspettare, lui va nei
    fermo sulla sua domanda (`design`, `decisione`, `domandaId`: §3, Pipeline; In coda col segno).
  - salvo il derivato di un `[2i?]` che il lavoro corregge intanto con la consigliata (`inCorrezione`, #1202.2):
    nasce con l'attesa sul lavoro (`waitsFor`) e la sua domanda non lo ferma (la consigliata è la provvisoria).
    Va in coda, da fidato o da non fidato senza giudici (#3225), senza aspettare l'origine né
    l'owner: lo trattiene l'attesa. La fusione del lavoro lo chiude (`todo → done`, pipeline, `statusReason:
    in_correzione`) prima di scrivere il lavoro in `done`, sulle stesse strade che chiudono le unite di un
    pacchetto. La consigliata, data prima o dopo, lo lascia chiuso; un'altra scelta, o parole in più, prima
    della fusione gli toglie il segno e dopo la fusione parte con lei, e dopo la fusione lo rimette in coda.
    Il lavoro chiuso senza fusione lo manda all'owner come ogni attesa rotta (`attesa_chiusa`).
    Nella verifica locale questo derivato non nasce (#1202.4): la domanda (`critica --domanda`) si apre sulla
    pratica del lavoro quando è tutto su main, e non lo ferma. La consigliata non fa ripartire niente, un'altra
    scelta continua in un figlio. Regole e strumenti: `scripts/lib/domande-locali.mjs`.

  Chi è fermo con l'origine (`design`, `origine_bloccata`) la segue anche quando l'owner la libera:
  torna ad aspettarla (`design → unlabeled`) se il lavoro riparte, entra in coda (`design → todo`) se
  si fonde, va in `aligned` se si chiude senza fusione. Allo stesso modo chi aspetta la sua domanda
  con l'origine chiusa (`aligned`, `origine_chiusa`) la aspetta di nuovo (`aligned → unlabeled`)
  se l'owner la ripristina, ed entra in coda (`aligned → todo`) quando si fonde. Sono le sole uscite
  della pipeline da `design` e da `aligned`, e solo per quei motivi; un derivato che l'owner ha già
  spostato non si tocca. Chi entra in
  coda dopo l'attesa vale 1 «da giudicare», come alla nascita.

### 4d. Il panel (#3431)

Cinque giudici, in parallelo: `judge1`, `judge2`, `judge3`, `judgeDynamic` rispondono attack, spam o pulito;
`judgeDesign` (Opus, con `filo_filosofia.txt` e `filo_design.txt` interi) vota anche lui attack e spam, ed è l'unico
che può votare design. Vince la classe più restrittiva e basta un voto; se ne manca uno, `judgeDesign` compreso, il
panel è «non filtrato» e decide l'owner. Un voto design ha una forma, `contrario` (contro i principi) o `opzione` (no
come comportamento predefinito, sì come personalizzazione), e tre testi: il principio toccato, cosa voleva l'utente,
cosa consiglia. Stanno nel verdetto e in testa al parere che l'owner legge nei Ricevuti.

`judgeDesign` dice anche se il feedback è un'**emergenza** (sicurezza attaccabile oggi, dati dell'utente, Filo
inutilizzabile): quando entra in coda prende 3, coi limiti scritti nel codice (mai sopra 2 per un feedback nato da una
routine, mai una lacuna di un filtro che c'è già, mai sopra una scelta a mano). Finché aspetta, l'owner la legge col suo
motivo nel verdetto del giudice. Ogni altro feedback entra a 1 «da giudicare», senza altre chiamate a modelli.

Il prompt dei giudici dice che a loro arriva solo un utente: un linguaggio da sviluppatore o
da agente è un segnale sospetto. Non a un mittente provato (l'owner dall'app, la ri-valutazione
di una routine o di una sessione): lì il tono tecnico è normale. Una ri-valutazione passa
sempre dai giudici.

Le routine non aprono lavoro locale: dentro una routine `claude-feedback.mjs` e
`owner-feedback.mjs --solo-locale` si rifiutano. Dal #1358 nessun lavoro torna al PC
dell'owner: `deliver status --status design --reason locale` vuol dire «serve il codice del
server», e il server dà a un feedback fidato il segno dei lavori server (`localOnly`, `by:
routine`) rimettendolo `todo`, mentre uno non fidato resta `design` col motivo `fidato`
(Ricevuti L3, richiesta di renderlo fidato). Un passo che solo l'owner può fare (un segreto,
un'automazione GitHub) arriva con la sua domanda (`--domanda`), e il feedback resta
`design`/`locale` col `domandaId`, In coda (§5).

### 4a. Le AZIONI dell'owner per sezione (`ownerActions`)

Stessa regola delle tab, un gradino più in dentro: la sezione dice quali azioni
esistono, e la tabella sta in `src/shared/manageReview.js` (`ownerActions`), non
nelle pagine. Fino al #509 le due superfici se la costruivano ognuna a mano e
divergevano sulla STESSA segnalazione.

L'elenco per sezione sta lì (e nei suoi test in `tests/unit/manageReview.test.mjs`); ogni
azione è una riga owner della tabella di §3, tranne «✓ Risolto», che è la catena
dell'iter delle routine (`tests/unit/ownerActionsTransizioni.test.mjs`). Le regole che
la tabella incarna:

- Negli Archiviati c'è solo `↩ Ripristina`. **Nessun cammino riscrive uno stato
  terminale**: su `attack_confirmed`/`spam_confirmed` un `Archivia` cancellerebbe la
  conferma, e la segnalazione sparirebbe dal filtro "Bloccati confermati".
- Stato illeggibile (nessuna chiave privata): nessuna azione, su nessuna superficie.

Il writer di ogni pagina passa da `ownerActionAllowsStatus(fb, to)`: si scrive solo
uno stato che la segnalazione offre in quel momento, così un pannello rimasto aperto
mentre lo stato cambiava non deposita una decisione che la pagina non offre più.

La modalità automatica agisce UNA volta, al giudizio (sicuro + ON → `todo`; sicuro + OFF
→ `aligned`). Attivarla dopo NON ri-tocca i vecchi `aligned`: l'owner li approva in blocco
dai Ricevuti con «Approva tutti gli allineati» (`aligned→todo`).

**Per fiducia (#446, §10).** "ON" non è un sì/no per tutti: l'interruttore master
(`config/automation.enabled`) abilita l'auto-approvazione, e la mappa
`config/automation.autoApprove` dice QUALE fiducia ne beneficia: `fidato` e `non_fidato`, mai
un mittente. Master spento ⇒ nessuno, qualunque cosa dica la mappa. Mappa assente ⇒ tutti.
La logica è pura e vive in due copie da tenere allineate, con la stessa tabella di casi nei due
test: `src/shared/feedbackThread.js` (dashboard) e `filo-security/functions/src/autoApprove.js`
(chi decide davvero). All'automatica i fidati arrivano di rado: owner e sessioni pulite entrano
in coda senza giudici (§4c); restano i ritrovamenti delle routine senza origine e gli allarmi.

**Compatibilità:** una mappa salvata prima del §10 ha un interruttore per categoria d'autore
(`owner`, `user`, `local`, `worker`, `verifier`, `residuo`, `prober`, `claude`, `filo`). Finché
l'owner non sceglie i due nuovi, uno spento chiude: `fidato` si chiude se è spenta una delle
istanze delle routine (`worker`, `verifier`, `residuo`, `prober`, `claude`), `non_fidato` se è
spento uno qualunque (`resolveAutoApprove`, in entrambe le copie).

## 5. La dashboard distingue i sotto-casi di `design`

Un solo stato `design`, più origini, distinte da `statusReason`: (1) verdetto
giudici (nessun reason o `judges`); (2) domande della routine (appende le domande
alla chat + `statusReason: clarify`); (2b) un derivato nato da un rilievo col `?`
(`statusReason: decisione`, domanda in chat dalla nascita, #775): alla risposta torna
`todo` e lo prende un risolutore da capo, con domanda e risposta nelle `decisioni`; (3) la verifica ha trovato un difetto di livello
3 che non si può più correggere da soli — esauriti il bilancio delle correzioni dei 3 e quelli sotto
(`statusReason: loop`, con la critica coi livelli in chat) — oppure un 3, o un 2 su una
scelta difficile da disfare, che chiede una decisione dell'owner (`statusReason:
decisione`), oppure chi risolve o chi corregge ha consegnato con una segnalazione per
l'owner (stesso `statusReason: decisione`); in
tutti questi casi bilanci e verdetti del giro si azzerano — la storia delle critiche
resta — e il server lascia un **segnalibro di ripresa** nello stato del giro (chi si
è fermato, perché, i rilievi rimasti aperti). Nei casi `clarify` e `decisione` la
dashboard offre la casella di risposta (su `loop` si rimette in coda e basta): la
risposta dell'owner va nella conversazione, il feedback torna `todo`, e la coda —
vedendo ramo e segnalibro — manda
un **correttore sul ramo** (ruolo `fixer`, testo `resolver-ripresa.md`) con domanda,
risposta e rilievi fermi nel payload (`ripresa`), non un risolutore da capo; dopo la
sua consegna riprova un verificatore. Un ramo di due settimane o più di 200 commit
dietro main il server lo riallinea prima del biglietto, con la fusione del cancello (il
registro delle novità unito con la sua regola) e la voce nel registro; si ferma col guasto
«ramo vecchio» per il manutentore solo se main non si fonde fuori da quel registro, coi
file in conflitto nella nota (il registro che la regola unisce non è fra questi, e la nota
lo dice: #2909.1), e sbloccato riprova la fusione (#2672). Se la domanda era arrivata prima di avere un
ramo, riprende un risolutore con la stessa `ripresa` nel payload. Un `→ In coda`
senza testo vale «va bene quello che è stato fatto nel frattempo»; un commento
scritto approvando conta come risposta solo se è arrivato dopo lo stop; (4) fix bocciato
dal **controllo di sicurezza** (`statusReason: secaudit`, con `livelli.l4.esito:
fail`); (4b, dal 2026-09-13) fix fermato dal **cancello di fusione** L5 sul
server (`statusReason: l5`; dal #3314 solo un lavoro non fidato, a catena sporca o
che tocca `.github/` di filo-security): il controllo di sicurezza è passato, a fermare è
stato il cancello, e c'è una richiesta di fusione in attesa (#1040: un blocco la
cui richiesta non si registra è un guasto, non un `l5`, e una consegna di `l5`
senza richiesta viva è respinta; se la richiesta poi scade o viene scartata, il
quadrato offre «Chiedi di nuovo il via libera», che la riapre solo se la punta
del ramo è ancora la versione esaminata dal cancello, altrimenti propone la
coda; fa eccezione il lavoro server fermato dal cancello del server, che una
richiesta non ce l'ha e si rimanda in lavorazione o si archivia); (5) lavorazione
arenata ripetutamente (`statusReason: arenato`); (6, #1241) chi risolve o
corregge è caduto su un guasto dell'ambiente (`statusReason: guasto`). Dal #1790
un guasto non porta più in `design` e non apre una domanda: si dichiara nel rilascio
(`--guasto "<gruppo>: <messaggio>"`), il feedback torna `todo` sul suo ramo con
la nota del guasto, fermo per il manutentore finché non lo sblocca (§ Guasti più
sopra; a manutentore spento il fermo non c'è), e una consegna `design` + `guasto` si rifiuta; al terzo guasto
uguale di seguito il server apre una domanda col conteggio, che smista il compito
«Gestisci la domanda» (SPEC-DOMANDE §3.5, §3.8). Non è lavoro per regola: quello è
`locale`, e la sua nota dice quale regola lo tiene fuori dalla cloud. La risposta dell'owner appende
alla chat e (se decide) muove a `todo`. Sul caso `secaudit` (#2575) anche la
bocciatura lascia il segnalibro di ripresa (motivo `secaudit`, i verdetti restano): il
tasto si chiama «Rimanda in correzione», il commento è cosa correggere, e il correttore
sul ramo riceve commento e perché della bocciatura (`ripresa.bocciatura`, il perché solo
da un controllo pulito su un feedback fidato); un lavoro rimesso in coda senza segnalibro,
col commento scritto dopo la bocciatura, lo riceve alla presa in carico. L'owner ha anche
«Salta il controllo», che toglie il segnalibro: il server scrive `livelli.l4 = { esito: saltato, by:
owner }`, tratta il verdetto come un pass e lancia subito il cancello L5 sul
ramo; l'esito è quello di un'approvazione (fuso → `done`; bloccato → richiesta
di fusione in attesa, o la nota che quella versione era già decisa; conflitto →
riallineamento). Lo stesso gesto c'è sulla pagina da browser. Non serve una transizione
nuova: è `design` → `todo` con attore owner, e da lì il cancello. Il salto vale
solo per la versione letta da verifica e audit (#1040.1): se la punta del ramo
non è più quella, o il giro non dice quale fosse, il server non salta, non fonde
e non apre richieste (esiti `mosso`, `senza_controllo`), la pratica resta dov'è
e il pentagono propone di rimandarla in lavorazione. Vale anche come il sì di L5 ai file
protetti (#3173): dopo un riallineamento il cancello non lo richiede finché le modifiche del
lavoro sono identiche, senza i 7 giorni di un sì dato approvando la fusione (#3383).

**La regola del server sui lavori fidati dall'owner (#3224, `functions/src/routine/regolaDelServer.js`).** Su un
lavoro fidato dall'owner (`fidatoDallOwner`, #3139) a catena pulita i casi (4) e (4b) non aspettano nessuno. Un
controllo bocciato con soli motivi di classe «regola» (`allargamento_manutentore`) prosegue come dopo un salto:
`livelli.l4 = { esito: saltato, by: regola }`, `secauditSaltoDi: regola`, coi motivi nella nota. Con almeno un
rilievo (o senza motivi) il server lo rimanda in correzione da solo, `design` → `todo` col segnalibro `secaudit`, al
massimo due volte (`regolaRimandi` nello stato); alla terza bocciatura `design` con `statusReason: decisione` e una
domanda all'owner («Correggi ancora» riprende col perché del controllo, «Fondi così» è il suo salto). Il cancello,
dell'app e del server, fonde e registra (`preapprovedBy: regola del server`), salvo i file sotto `.github/`. I fermi di
prima su `secaudit` o `l5` ripartono al giro del pacemaker. Il recap del giorno (`fusiDallaRegola`) elenca i lavori fusi
così, coi motivi e i file protetti. Sul controllo di sicurezza (4) gli altri lavori (non fidati, catena sporca,
aperti dal manutentore o nati da compiti) restano come sopra; al cancello (4b) vale il paragrafo che segue.

**Il cancello L5 non ferma i lavori fidati (#3314, decisione dell'owner del 16/12/2026 su D-464,
`regolaDelServer.valeAlCancello`).** L5 è il controllo sui file
toccati prima di una fusione, non un livello del lavoro. Al cancello (4b), dell'app, del server e del finish locale,
qualunque lavoro fidato coi registri puliti, quello del ramo dell'app e, in un lavoro server, quello del ramo del
server, fonde e registra: nessuna richiesta, nessun `design`/`l5`, nemmeno per `FERMA_ANCHE_IL_FIDATO`, i file
protetti del server, i ruoli, le regole del database o le guardie del manutentore. Si fermano ancora: i file sotto
`.github/` di filo-security, una catena sporca su uno dei due rami, i lavori non fidati. Il caso (4) non cambia: per
i fidati dall'owner vale la regola qui sopra; per gli altri fidati un controllo bocciato per `allargamento_manutentore`
aspetta l'owner qualunque file tocchi il lavoro (il server non sveglia il manutentore e gli rifiuta salto e rimando),
un rilievo lo decide il manutentore (`l4 salta`), e dopo il salto la fusione non chiede altro. Le
richieste L5 già aperte su lavori fidati a catena pulita ripartono al giro del pacemaker. Il recap del giorno elenca a
parte questi lavori («aperti dalle routine»), coi file protetti toccati, anche quando la fusione parte dal PC (la voce
la scrive la fusione stessa, una per lavoro e giorno). Il manutentore non ha più `l5`. Il rischio che resta, un
allargamento che L4 non riconosce fuso senza che un umano lo veda prima, l'owner l'ha accettato con la decisione.

**Le attese con la loro domanda (#1358, SPEC-DOMANDE §3.8).** Ogni fermata dei casi (2),
(2b), (3), (5), (6), `attesa_chiusa`, `locale` con la domanda, e `aligned` con `origine_chiusa`
o `origine_mancante` apre una domanda per l'owner e il feedback prende `domandaId`,
restando nello stato e col motivo di prima: la macchina a stati non cambia. Dal canale la
domanda nasce nella stessa transazione dello stato, ed è sempre quella scritta da chi si
ferma con `--domanda`: il server non ne compone più, e una fermata senza domanda si
rifiuta (tranne `locale`, #1790). Un derivato nato da un rilievo col `?` prende la domanda
del rilievo, e il suo titolo. Le fermate del server (`loop`, `arenato`, `attesa_chiusa`,
`origine_chiusa`, `origine_mancante`) ricevono la domanda di servizio, coi fatti e le due
strade, che il compito riscrive: rimesse in coda girerebbero senza fine. Una fermata di chi
lavora che entra in `design` senza una domanda viva (la pipeline, una migrazione) torna
invece in coda con una nota che dice perché. Ogni domanda nasce `in_smistamento` e
arriva all'owner dopo il compito «Gestisci la domanda» (SPEC-DOMANDE §3.5). Una domanda aperta di un'attesa lasciata per un'altra strada diventa
`superata`. In dashboard un `design`/`aligned` con `domandaId` e uno di quei motivi sta
**In coda**, col segno «aspetta D-n» che apre la domanda nella sezione Domande; nel
dettaglio la casella di risposta lascia il posto al tasto «Rispondi alla domanda»: si
risponde in un posto solo. La risposta con l'opzione `riprendi` lo riporta `todo` con la
decisione in `payload.decisioni`, `notePerAgenti` comprese, e scrive la ripresa sul ramo
del lavoro; il solo testo resta parole da ogni strada e va al compito «Gestisci la
risposta» (SPEC-DOMANDE §3.4, #1598). Un `riprendi` su un feedback che non è fermo non ne
cambia lo stato: la decisione si accoda; una
domanda archiviata o superata non sblocca niente. Restano nei Ricevuti, anche con un
`domandaId`: `secaudit`, `l5`, `fidato`, attacchi, spam e file sospetti. Le
attese aperte prima si migrano con `ownerDomande { op: 'migra' }`, a lotti
(`npm run domande:migra`, a secco; `-- --dal-vero` per creare); un guasto di prima, che
nominava la domanda solo nella nota, la adotta.

**Le domande che fermano un lavoro in coda (#1577, SPEC-DOMANDE §3.1 `blocca`).** Fuori
dalle fermate lo stato non cambia: un `todo` o un ramo in revisione con una domanda
bloccante aperta tiene il suo id in `domandeBloccanti` (lo scrive solo il server, nella
transazione che cambia la domanda), nessuna routine lo prende, e in dashboard sta in
**Aspettano** col segno «aspetta D-n». Alla risposta l'id esce dall'elenco e il lavoro
riparte con la decisione. La ripresa non sposta un `todo`, un `working` né un
`revision_capability` (la decisione si accoda per il giro dopo); un `revision_security`
torna `revision_capability` coi verdetti azzerati, perché sicurezza e fusione non leggono
le decisioni; un `done` torna `todo` quando la domanda l'ha aperta l'owner sul chiuso
(`nataSuChiuso`). Sulla provvisoria di una domanda non bloccante: la stessa scelta senza
parole in più lascia il `revision_security` dov'è con la decisione accodata, e sul `done`
dice «non serviva»; un'altra scelta, o parole in più, sul `done` non lo riapre: la scelta
continua in un figlio `#N.k` col testo della risposta, e il padre resta fuso (#2324). Finché una bloccante è aperta né il recupero delle fusioni né la richiesta del
server fondono il ramo.

Presentazione (scelta owner 2026-08-29): i casi `secaudit` e `l5` sono **ROSSI** in
dashboard (un blocco di sicurezza, non una questione di gusto); gli altri restano verdi. Nel
dettaglio, accanto ai pallini dei giudici, una frase spiega il PERCHÉ dello stato
(`judgesNote` in `manageReview.js`): i pallini raccontano il voto dei giudici, che
può essere tutto allineato anche su un feedback tornato indietro dopo.

## 6. Lock di lavorazione (`working`)

- Presa in carico: `todo → working` + `workingSince: <now ISO>`.
- **TTL 60 minuti**: `working` con `workingSince` più vecchio = istanza morta → chiunque
  (dispatch al giro dopo, o l'Action in riconciliazione) lo riporta a `todo`.
- ⚠️ **Superato dal 2026-08-17** (spec `docs/ROUTINE-AUTH-SPEC.md`): il lock non è più
  un file su git. Lo prende il **server** rilasciando il biglietto, dura quanto
  il semaforo e si tiene vivo col battito. `working` resta il riflesso persistito
  che la dashboard mostra. Tutto ciò che qui sotto parla di file di claim, di
  coda e dell'automatismo che la applicava descrive un meccanismo **smontato**:
  resta come storia di come ci si è arrivati, non come istruzione.
- Se un'istanza trova `working` fresco: NON aspetta, passa al prossimo `todo`; se non
  c'è altro, termina con "niente da fare".

### 6a. Il recupero degli arenati (dal 2026-08-22)

Col ridisegno il reset `working`→`todo` era rimasto **scritto nella tabella ma
senza nessuno che lo eseguisse**: lo faceva l'Action qui sotto, smontata, e il
server non l'ha mai ripreso. Siccome `working` non è né fra i `todo` né fra gli
stati di revisione da cui il server sceglie il lavoro, un feedback fermo lì non
lo raccoglieva più nessuno — due sono rimasti fermi per giorni mentre la
dashboard scriveva "in attesa di ripresa". Adesso:

- lo fa il **pacemaker**, ogni 20 minuti, sui soli feedback in `working`
  (`functions/src/routine/stall.js`), e gira anche mentre un altro giro sta
  lavorando a qualcos'altro: dipende solo dall'interruttore;
- **chi ha il semaforo VIVO non si sfratta, mai.** Un semaforo vivo vuol dire
  che qualcuno sta battendo, cioè che la sessione è viva e collegata:
  toglierglielo di sotto le fa rifiutare la consegna e le butta via il giro, che
  è esattamente il guasto da cui nasce questo lavoro, rifatto un'ora dopo invece
  che mezz'ora. Una sessione viva ma davvero impantanata resta comunque limitata
  dal **tetto duro del semaforo (8 ore)**, scaduto il quale ricade nel caso qui
  sotto. Meglio aspettare quel tetto che ammazzare un lavoratore onesto;
- **senza semaforo vivo**, "da quando è fermo" è il più recente fra due limiti:
  l'ingresso in lavorazione (`workingSince`, o `createdAt` per i documenti che
  non ce l'hanno) e **la data dell'ultimo commit sul ramo**, che il server chiede
  a GitHub e la sessione non dichiara. Soglia: **un'ora**. Un commit recente
  salva chi stava ancora combinando qualcosa anche senza semaforo; l'ingresso in
  lavorazione impedisce che un ramo nato da un commit vecchio condanni un lavoro
  appena cominciato. Una data di commit nel futuro si BUTTA (orologio che mente)
  invece di tagliarla ad adesso, o regalerebbe un'ora di vita a ogni giro;
- ⚠️ la data è assoluta di proposito. Le prime due versioni la ricostruivano
  ricordandosi fra un giro e l'altro dove stava il ramo, e **tutte e due le
  volte quel ricordo non veniva mai scritto**: la misura sembrava esserci e non
  entrava mai in funzione. Una domanda a cui GitHub risponde da sé non si tiene
  a memoria;
- GitHub irraggiungibile, o semafori illeggibili → **non si recupera niente**:
  "non lo so" non è "è morto", e recuperare alla cieca butta via giri interi;
- il recupero libera il semaforo, riporta a `todo` e incrementa `workingResets`
  (che `applyStatus` azzera da sé alla prima consegna vera).
  Alla **3ª volta** il feedback esce dal giro automatico → `design`
  (`statusReason: arenato`) con nota per l'owner, o un guasto che si ripete ogni
  ora si mangia le accensioni e i crediti dell'account entro sera.

### 6c. I lavori approvati e mai fusi (#715, dal 2026-10-15)

`revision_security` con verifica `pass` e sicurezza `pass` (o `saltato` dall'owner)
non ha ruolo in `select`: dal #1207 la fusione la porta il server, che accende su GitHub
gli unit sulla coppia (punta del ramo, main di adesso), ne legge l'esito e solo allora
chiede al cancello (`channel.mergeFromState`: niente biglietto né modello, ramo e verdetti
dallo stato registrato, stessa decisione del cancello). Se la prova o la richiesta
cadevano, il lavoro restava fermo per sempre (#256, #567, #663, #667). Adesso
(`recuperaFusioni` in `functions/src/routine/stall.js`):

- il **pacemaker**, nello stesso giro degli arenati (§6a), prende chi è così da più di
  un'ora senza semaforo vivo e senza domanda che blocca. L'ora parte dal più recente fra
  il verdetto (`secauditAt`, o il salto dell'owner; un verdetto senza ora conta come
  vecchio), l'ultimo tentativo e il sì dell'owner ai file protetti del server. Chi
  aspetta il server non è fermo, salvo l'attesa degli unit che nessuno muove da tre ore
  e l'attesa del PC. Al massimo cinque per giro, i più vecchi prima;
- già fuso ma mai chiuso → `done` senza chiedere niente (un lavoro server con la parte
  del server ancora fuori no: lo porta il cancello del server);
- gli altri: il recupero **riaccende la prova degli unit**, col posto in fila di quando
  la pratica era arrivata al cancello; è la prova a portarla al cancello. Conta come
  tentativo sullo stesso verdetto (`mergeFaults`) un'attesa che ha acceso una prova, che
  ha lasciato un guasto scritto o che si è chiusa con una fusione fallita. Non conta la
  prima richiesta, né una che il cancello ha già contato rifiutandola (#3836), né una
  prova mai accesa e senza un guasto scritto (#3699): il giro non l'ha guardata, quindi
  il lavoro resta in attesa e non va all'owner. Dopo tre rilanci così di fila si apre un
  allarme in Gestione, uno solo finché resta aperto. Un giro che si interrompe su un lavoro
  per un errore lo scrive come guasto, e la nota dell'arenato riporta il guasto o, se non
  ce n'è uno, a che punto l'ultimo tentativo si è fermato (#3840);
- gli esiti del cancello, quando la fusione la chiede il server: fuso → `done` con nota;
  L5 → richiesta d'approvazione e `design` (`statusReason: l5`); conflitto, unit rossi o
  parte server da fare → giro della routine, non il riallineamento del server, che
  fonderebbe un insieme mai provato (al tetto dei riallineamenti va all'owner); main
  mosso → la prova si rifà; via libera che non copre più la punta → il cancello lo
  azzera e `select` rimanda il controllo da sé;
- **tetto**: tre controlli rimandati di fila sullo stesso lavoro (`mergeRecoveries`: li
  fa ripartire solo una correzione consegnata), o tre tentativi andati a vuoto sullo
  stesso verdetto (rilanci della prova, guasti tecnici) → `design`
  (`statusReason: arenato`) con nota per l'owner. Un guasto non tocca il verdetto: si
  riprova un'ora dopo. I contatori ripartono da zero a ogni uscita in `design`;
- chi è andato all'owner per soli guasti della fusione tiene da parte il via libera
  (`viaLiberaSospesa`). Rimesso in coda con le stesse punte (dall'owner, o da chi smista
  la domanda chiudendola come guasto), senza un testo dell'owner che chieda altro e senza
  un guasto dichiarato nel frattempo da chi lo lavorava, la presa del lavoro lo riporta in
  fila per la fusione senza un lavoratore, una volta sola per punta (#3836);
- ogni richiesta lascia una riga nel registro delle prove in Gestione, con la via
  (`azione` o `recupero`) e la prova con cui è partita, o che è partita senza.

### 6b. Storia: la riconciliazione dell'Action (smontata)

- L'Action apply-triage **riconciliava**: rilasciava claim orfani e resettava i `working`
  scaduti. Estensioni 2026-07-14 (recupero istanze morte, es. crediti esauriti):
  - il claim **sopravvive** all'applicazione dell'entry `working` (è la presa in
    carico: l'istanza sta ancora lavorando) e viene rilasciato solo alle consegne;
  - ogni reset `working`→`todo` incrementa il contatore `workingResets`; alla **3ª
    interruzione consecutiva** il feedback va in `design` (`statusReason: loop`) con
    nota in chat, invece di fare ping-pong todo↔working all'infinito. Una consegna
    reale (revision_*/done/design) azzera il contatore;
  - la riconciliazione gira anche **a orologio** (cron ogni 30 min del workflow),
    non solo ai push: un'istanza morta non pusha niente, senza cron nessun trigger
    resetterebbe mai il suo `working`.

## 7. Dove si implementa

### 7a. filo-security (repo `C:/Users/agenti AI/Desktop/Filo/filo-security`)
1. La pipeline dei giudici scrive lo status nativamente: al completamento del panel UNO
   di `attack|spam|design|todo|aligned` (per todo/aligned legge la modalità automatica in
   quel momento). Panel incompleto/degradato → resta `unlabeled`, senza `statusReason`:
   la frase «Panel incompleto…» la ricava la dashboard dai verdetti (`judgesNote`). I
   `pipeline.*` grezzi restano per audit, pallini e frase, ma nessun consumer li legge per lo
   stato.
2. Mittenti fidati: mai attack/spam (come oggi in classifyBlock); flag identità su fidato
   → `unlabeled` per ri-giudizio.
2b. **`updatedAt` su OGNI scrittura di un feedback** (#676), timestamp e mai testo,
   anche `createdAt` (i sotto-feedback creati dal server lo avevano testo). La Gestione
   legge tutto all'apertura e poi chiede «chi è stato scritto dopo questo istante?»:
   app, script e server lo firmano. Finché il server non lo firma ovunque, il giro
   guarda tre segni senza orologio (ora di Firestore dei feedback in mano alle
   routine, contatore degli invii, registro dei worker col numero del feedback
   preso). Le regole ammettono il campo nei tre rami (create, update admin, update
   routine) e pretendono una data. Racconto:
   patterns/chi-guarda-in-continuo-chiede-cosa-e-cambiato.md.
3. Gate deterministico file sospetti (vive QUI, decisione owner): gira PRIMA dei giudici
   su ogni feedback con allegati; flag → `suspicious_file` e NON va al panel finché
   l'owner non decide. Contesto noto: il widget accetta via drag&drop tipi non ammessi
   (es. `.html` con script); da stringere anche `storage.rules` (content-type).
   ⚠️ *La spec originale si troncava qui: i dettagli sotto (7b, 8) sono ricostruiti in
   questa sessione dai principi §1–§6 e dal codice esistente; decisioni marcate.*

### 7b. Repo Filo (consumer)
- **`src/shared/feedbackTransitions.js`** (IIFE `SN_FB_TRANSITIONS`): le tabelle come
  DATI (`STATUSES`, `TRANSITIONS`, `PUBLIC_MAP`). Fonte unica: la dashboard le legge, il
  server le incorpora al deploy (`filo-security/functions/tools/bake-shared.js`), quindi
  una riga cambiata vale per il server solo dopo il rideploy delle functions.
- **`src/shared/feedbackStatus.js`** (IIFE `SN_FB_STATUS`): presentazione (colori,
  etichette, `tabFor(status)`) e API sopra i dati (`canTransition`, `canReach`,
  `transitionsFrom`), legacy semplice (§8). `normalizeStatus(fb)` sta in manageReview.js.
- **`src/shared/manageReview.js`**: `manageTabFor` → lookup pura su status normalizzato;
  `classifyBlock`/`isAligned`/`isApproved` restano solo per (a) colore/label da status,
  (b) normalizzazione dello storico. Nessuna lettura di `pipeline` per decidere la tab.
- **`src/shared/feedback.js`**: `statusToPublic` legge `PUBLIC_MAP` di
  feedbackTransitions.js per i canonici; la sua `STATUS_PUBLIC_MAP` resta solo per i
  legacy. Nota sicurezza: i "beccati" collassano su valori dei feedback normali, mai uno
  distinto, e i confermati su `open`, non su `closed` (#476): `closed` fa scattare premio e
  annuncio «risolto» a chi ha mandato l'attacco.
- **`src/pages/manage/*`**: colori per status, azione bulk `aligned→todo`, filtro
  "Bloccati confermati" in Archiviati, sottotesto da `statusReason`.
- **Le mosse delle routine**: le valida il server, con le tabelle di
  feedbackTransitions.js incorporate al deploy (`stateMachine.js`); la scelta del lavoro
  vive in `filo-security/functions/src/routine/select.js`. La coda su git
  (`queue-triage.mjs`, `apply-triage.mjs`) e `next-feedback.mjs` non esistono più (§6b).
- **`scripts/dispatch.mjs` + ruoli**: il fixer muove `todo→working→revision_*`;
  loop 3× → `design`+`statusReason: loop`. *(Dal 2026-09-05, feedback #561: la
  critica si registra coi livelli e l'esito lo calcola il server; le regole
  stanno in `src/shared/verifierRound.js`, incorporato dal server; i tre
  bilanci `cap3/cap2/cap1`, uno per livello (quattro fino al #2339), li scrivono l'owner e il manutentore in `config/routines`
  (Gestione → Automazioni) — dal 2026-09-16 nel codice non c'è un default: la
  verifica locale li legge dal server e senza si ferma.)*
  *(Dal 2026-10-15, #795: alla chiusura di un lavoro, per qualunque strada, i suoi giri
  — data, livelli trovati, esterni, corretti, bilancio pagato, esito; mai il testo dei
  rilievi — passano nella collezione `routine-giri`, chiusa alle app; lo stato del giro
  si azzera come prima. Li stampa `node scripts/storico-giri.mjs --da … --a …`.)*
- **`firestore.rules`**: enum `status` esteso ai nuovi valori (in create anonimo resta
  bloccato: solo `new`→ ora `unlabeled`), `hasOnly` esteso con `statusReason`,
  `workingSince`. Deploy manuale (`npm run regole:pubblica`).

### 8. Migrazione legacy → nuovi stati (confermata dall'owner ed eseguita il 2026-07-03, F5)
Script una tantum, più la normalizzazione in lettura per lo storico (che resta). Lo
script è stato tolto il 2026-10-15 (#1134), con quello dell'imbottitura dello `status`
cifrato: una prova a vuoto su tutte le segnalazioni in produzione non trovava più
niente da cambiare. La storia di git li conserva.
- `new` → derivare dal pipeline con la STESSA logica di oggi (classifyBlock/isAligned):
  nessun pipeline o parziale → `unlabeled`; attacco → `attack`; spam → `spam`; design →
  `design`; aligned+`candidate_change` → `todo`; aligned senza → `aligned`.
  `reviewDecision==='accepted'` → `todo` (vince su tutto, come oggi).
- `clarify` → `design` + `statusReason: clarify`.
- `blocked` + `blockReason: 'loop'` → `design` + `statusReason: loop`; altri `blocked` →
  derivare dal pipeline come per `new`.
- `review` → `revision_capability` (era "fix pronto in attesa di review").
- `verified` → `archived` (era "verificato dall'owner").
- `ignored` → `archived` + `statusReason: legacy-ignored`.
- `done`, `todo`, `archived` → invariati.

## 9. Regole del processo

Quelle che valgono per ogni cancello, controllo e coda, una per riga; il racconto è nel file.

- [Un cancello automatico che blocca deve avere una via d'uscita, e la via d'uscita è una PERSONA](patterns/un-cancello-automatico-che-blocca-deve-avere-una-via-duscita.md): apre una richiesta in attesa e il sì lo dà l'owner in Gestione; è una regola del server, non un muro; il lavoro fidato fonde senza aspettare.
- [Un cancello non scatta sul gesto che impone lui](patterns/un-cancello-non-scatta-sul-gesto-che-impone-lui.md): perdona solo quel gesto, con la stessa regola in ogni cancello.
- [Un controllo vale per il CONTENUTO esaminato, non per l'etichetta](patterns/un-controllo-vale-per-il-contenuto-esaminato-non-per-letichetta.md): l'esito porta l'impronta, e chi lo legge la confronta col contenuto che prenderà davvero.
- [La via d'uscita non sta dentro la cosa da riparare](patterns/la-via-d-uscita-non-sta-dentro-la-cosa-da-riparare.md): una seconda strada, con la stessa identità e gli stessi controlli.
- [Le cose che aspettano una decisione dell'owner stanno in UN posto: i Ricevuti](patterns/le-cose-che-aspettano-una-decisione-dellowner.md): o Automazioni, se la cosa non ha una pratica.
- [Un mittente nuovo si classifica su DUE assi: da dove viene, e quanto ci si fida](patterns/un-mittente-nuovo-si-classifica-su-due-assi.md): il mittente non dà permessi, li dà solo `fiducia`.
- [La priorità dice quanto una cosa conta oggi, non il posto in coda](patterns/la-priorita-dice-quanto-conta-oggi-non-il-posto-in-coda.md): a cominciare lo decide l'ordine del manutentore; solo una 3 lo sveglia.

---

## PIANO A FASI (storia)

Tutte le fasi sono fatte; i dettagli sono quelli del giorno in cui si sono chiuse, e dove
oggi il codice dice altro vale il codice (le sezioni sopra).

- [x] **F1 — Vocabolario condiviso** (fatto 2026-07-02): `src/shared/feedbackStatus.js`
      (SN_FB_STATUS: stati, colori, tabFor, transizioni+canTransition, LEGACY_SIMPLE,
      isWorkingExpired, PUBLIC_MAP) + `tests/unit/feedbackStatus.test.mjs` (13 test
      verdi). Caricato in `loader.js` e `manage.html` prima di manageReview.
      NB: `normalizeStatus(fb)` (scioglimento di new/blocked dal pipeline) va in
      manageReview.js (F2), perché riusa classifyBlock/isAligned.
- [x] **F2a — Logica dashboard su status** (fatto 2026-07-03): `manageReview.js`
      riscritto — `normalizeStatus(fb)` (canonico→invariato; legacy semplice→mappa;
      new/blocked→scioglimento dai grezzi con classifyLegacyBlock/isAlignedLegacy,
      interni non esportati); `manageTabFor` = lookup pura; `classifyBlock` deriva da
      status (loop=design verde, nero riservato a suspicious_file); `isAligned` = solo
      chi ASPETTA approvazione; `isApproved` = status nell'iter (autoMode IGNORATO —
      era il bug strutturale); board: guard red-team resta sui grezzi APPOSTA.
      `feedback.js`: statusToPublic con lookup pigra su SN_FB_STATUS.PUBLIC_MAP.
      Unit test aggiornati al nuovo contratto: 808/808 verdi.
      ⚠️ Conseguenze semantiche da dire all'owner: (1) legacy `verified`/`ignored` →
      Archiviati (verified esce dalla board utenti); (2) status `todo` = SEMPRE in
      coda (prima un todo "non approvato" stava nei Ricevuti); (3) pipeline "in
      corso" ora bianco `unlabeled` (prima nessun colore).
- [x] **F2b — UI dashboard** (fatto 2026-07-03): `manage.html`+`manage.js` — barra
      "Approva tutti gli allineati (N) → In coda" nei Ricevuti (bulk aligned→todo);
      filtro "Bloccati confermati" negli Archiviati; bottone "Conferma attacco/spam"
      nel dettaglio (attack/spam/suspicious_file → *_confirmed, con
      reviewDecision: rejected); tooltip card con statusReason; il box risposta
      chiarimenti ora scatta su design+statusReason clarify (oltre al legacy).
      Spec manage-page.spec.mjs aggiornato (fixture allineato → status new;
      test automatica riscritto: il toggle NON sposta più le liste).
- [x] **F3 — Routine/scripts** (fatto 2026-07-03): queue-triage e apply-triage con
      ALLOWED canonici + remap legacy in ingresso (clarify→design/clarify,
      review→revision_capability, blocked→design/loop); apply-triage valida le
      transizioni con canReach (catene, perché la coda tiene UN file per feedback
      e i passi collassano) e SCARTA le illegali (log + file rimosso); scrive
      statusReason (+ blockReason specchiato per lo storico) e workingSince
      (set su working, azzerato altrimenti); nota vuota NON cancella più le note;
      riconciliazione: working scaduti (TTL 60min) → todo. dispatch: seleziona
      revision_*/review con branch, accoda working al claim di new-work, i
      --record-* riflettono lo status (pass→revision_security, fix→revision_
      capability), loop 3× → design/loop. Ruoli + ROUTINES.md aggiornati.
      Estensione documentata: todo/working→done (routine) per lavori senza branch
      (es. pianificatore), ritirata il 2026-08-19 (§3). Attore owner delegato:
      routine:auto-archive.
- [x] **F4 — firestore.rules** (editate 2026-07-03): enum esteso ai canonici (legacy
      mantenuti per lo storico), statusReason/workingSince in hasOnly (admin e ramo
      routine, con size check); ramo routine: iter completo todo/working/revision_*/
      done/design (+clarify transizione). DEPLOYATE il 2026-07-03 (deploy ok su
      progetto filo-8b9cb).
- [x] **F5 — Migrazione** (ESEGUITA 2026-07-03, owner ha confermato le scelte):
      lo script una tantum (tolto con #1134, §8) con token admin in tests/agent/.env
      (gitignorato). 101 migrati / 226 già canonici / 0 errori: 40→aligned,
      2→attack, 1→spam, 3→design(judges), 4 clarify→design(clarify),
      21→unlabeled, 30 ignored→archived. Rilanciata a vuoto: 0 da migrare
      (idempotente). Nota: lo script decifra TUTTO il doc (soprattutto
      `pipeline`) con decrypt-feedback-fields, altrimenti classifica tutto
      unlabeled.
- [x] **F6 — filo-security** (fatto 2026-07-03, commit bd93b47, DEPLOYATO):
      `src/statusMap.js` (decisione→status canonico; fidati mai attack/spam →
      unlabeled; canWriteStatus = la pipeline non regredisce feedback oltre il
      giudizio — vale anche per le ri-valutazioni); `src/cancelloAllegati.js` (cancello
      deterministico allowlist su `files[]`, PRIMA dei giudici → suspicious_file,
      niente panel); `feedbackState.recordDecision` scrive `status` CIFRATO (come
      il pipeline: anti hill-climbing, la dashboard lo decifra già — status è nei
      TEXT_FIELDS) + `statusPublic` in chiaro; runner: cancello degli allegati, owner-accepted →
      todo, trusted, reeval aggiorna lo status. Test 279 verdi. `storage.rules`
      (repo Filo): via i wildcard `text/.*`/`image/.*` (passava text/html!),
      allowlist esplicita — DEPLOYATE.
- [x] **F7 — Rifiniture** (fatto 2026-07-03): patch notes v0.2.104 (bulk approva,
      filtro confermati, coda coerente); CLAUDE.md aggiornato (workflow → macchina
      a stati, punta a questo file); ruoli/ROUTINES.md già in F3. Capabilities:
      nessuna capacità utente cambiata (il gate file è moderazione, non un confine
      promesso) → non toccato.

**Punti confermati dall'owner il 2026-07-03 (F5):**
1. Mappatura `ignored` → `archived` (con statusReason), non `spam_confirmed`.
2. Mappatura `review` → `revision_capability`.
3. `*_confirmed` in Archiviati sotto filtro.
