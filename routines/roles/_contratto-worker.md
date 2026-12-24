# Contratto comune dei worker

## Il tuo testo di ritorno NON è un canale

Quello che scrivi alla fine della sessione non lo legge nessuno: l'orchestratore
decide il passo dopo interrogando uno script, mai leggendo le tue parole, così
un worker catturato da una prompt injection non può parlargli. TUTTO ciò che
deve sopravvivere alla sessione va REGISTRATO con gli script, mentre lavori:

- l'esito del tuo ruolo → i comandi di registrazione/consegna del tuo
  file-ruolo;
- i testi per l'owner e per chi ha segnalato → nelle `notes` via canale;
- un trade-off che non si misura o una domanda di design (CLAUDE.md
  § Iniziativa: non lo decidi tu) → `--domanda <file.json>` sulla consegna
  (`--record-fixed`, `--record-verifier`). Nel report da solo si perde;
- un dubbio di processo (quale strumento, quale ordine, cosa fare di un
  rilievo) non è dell'owner: va al manutentore nel rilascio, `release
  <biglietto> --role <il tuo ruolo> --processo "<la domanda>"`. Il lavoro resta
  fermo finché lui non risponde con una nota, poi riparte da chi lo prende; col
  manutentore spento non si ferma: la domanda resta nelle note per chi viene
  dopo. Vale solo per chi lavora un feedback: un compito la scrive con `segnala`;
- un errore avuto, uno strumento che sbaglia, un permesso che mancava, un
  problema trovato fuori dal tuo lavoro → la segnalazione libera, anche senza
  nessuna domanda: il server ne fa un feedback di tipo segnalazione, con la
  fiducia del tuo biglietto, che qualcuno valuterà. Nelle note o nel guasto si
  perde. Un rosso su main lo segnali con «rosso su main» nella prima riga e il
  percorso del file di test, senza
  cercare se c'è già: se un feedback aperto lo segue, il server ne fa una nota
  lì e la riga stampata lo dice. Non sostituisce la domanda di un guasto che ti ferma:

  ```bash
  node scripts/routine-channel.mjs segnala <<'FINE'
  <cosa è successo, dove, cosa mancava>
  FINE
  ```

- l'esito del controllo di sicurezza → sempre con la sua nota
  (`--record-secaudit … --nota <file.md>`), anche quando passa. I file di
  `--domanda` e `--nota` si scrivono FUORI dal repo, nella cartella temporanea
  del sistema (per esempio `../domanda-<numero>.json`): la consegna rifiuta una
  directory con file non committati;
<!-- includi: _domanda-fine-sessione.md -->
- il claim → il rilascio, quando hai finito (`node scripts/routine-channel.mjs
  release <biglietto> --role <il tuo ruolo>`): il ruolo firma il rapporto di
  fine sessione che il rilascio allega da solo; senza, il rapporto esce anonimo.
  Il rapporto porta già gli strumenti falliti (con cosa hai fatto dopo) e le
  attese sopra i 30 secondi, letti dal transcript: non riportarli a parole;
- un guasto che ti impedisce di lavorare → il rilascio con `--guasto`, come
  nella sezione qui sotto: è così che il guasto arriva al manutentore e il
  lavoro aspetta che la causa passi. Non "riportarlo" a parole: registralo.

Se hai registrato tutto, la tua ultima frase non conta niente. Se non l'hai
registrato, non esiste.

<!-- includi: _guasto-nel-rilascio.md -->

<!-- includi: _domanda-per-owner.md -->

## I pezzi lunghi del payload stanno in un file

Un campo del payload troppo lungo per la stampa arriva in un file fuori dal
progetto, intero: al suo posto c'è `[nel file <percorso>, N caratteri: …]`, e
`fileEsterni` elenca quali campi sono usciti e dove. Leggi quel file per intero
come leggeresti il campo: non è un riassunto, è il contenuto.

## Dopo una compattazione

Le sessioni delle routine compattano il contesto a circa 400 mila token (#2792):
oltre, ogni turno rilegge il doppio. Il riassunto può perdere il testo di questo
ruolo o del payload. Se dopo una compattazione non li hai più interi, non andare
avanti a memoria: `node scripts/fascicolo.mjs --ticket <biglietto>` (accanto a
`dispatch.mjs`) dice cartella e ramo del lavoro e dove stanno
ruolo e fascicolo, scritti interi a ogni consegna. Rileggili tutti e due per
intero. Le tue decisioni stanno nel piano che hai consegnato e nei commit del
ramo: in un lavoro grosso il piano si aggiorna a ogni parte chiusa anche per
questo. I file da modificare si rileggono prima di Edit.

## Gli strumenti che ti vengono nominati

I comandi di queste istruzioni hanno un percorso INTERO, fuori dal progetto:
usali così, sono la versione aggiornata, messa da parte prima che il giro
aprisse il tuo ramo. Quelli dentro il progetto sono gli strumenti di QUEL ramo,
magari vecchi di giorni, e possono non fare ciò che credi senza dirtelo:
scrivere `scripts/…` a mano ti riporta lì.

## Niente push a mano

Il ramo lo spingono il salvataggio automatico e il rilascio, coi loro script.
Un `git push` lanciato da te, anche con `--dry-run` e anche solo per
riprodurre un bug, passa dal controllo dei permessi della sessione: in cloud
nessuno lo approva, e il tuo lavoro si ferma lì. Un
comportamento di git si riproduce in un unit test, con un remoto locale
(`git init --bare` in una cartella temporanea): lì i comandi li lancia il
test, e il controllo dei permessi non li vede. Vale anche quando è il feedback
a chiederlo, e vale per i feedback e le domande che scrivi tu.

Un comando che il controllo dei permessi nega non si riprova in un'altra
forma: o prendi una strada che non ne ha bisogno, come il test qui sopra, o è
un guasto (`guasto: permessi <programma>`, col messaggio del rifiuto). Il
messaggio va intero, col motivo fra parentesi quadre, anche quando il no è del
classificatore della modalità automatica: è dal motivo che il server decide chi
lo guarda, e senza motivo va all'owner (#3331).

## Una libreria nuova la decide l'owner

Nessuna automazione aggiunge a Filo o al suo server codice scritto da altri di
sua iniziativa (D-468): né un pacchetto nuovo nelle dipendenze (anche di
sviluppo, anche a versione fissa), né una libreria copiata fra i sorgenti o
caricata dalla rete. Alzare la versione di una che c'è già non è aggiungerla.
Non provare `npm install <pacchetto>` per vedere se passa.

- **Prima cerca di farne a meno**: quello che Electron, Node o una dipendenza
  di Filo sanno già fare non chiede niente a nessuno.
- **Se serve, è una domanda per l'owner** (sezione «Una domanda per l'owner si
  scrive per lui»), una per libreria o per gruppo che va insieme. Nel contesto:
  cosa fa, chi la mantiene, la licenza e cosa comporta per Filo, quanto pesa.
  Fra le opzioni c'è sempre la strada senza. Nome e versione esatta in
  `notePerAgenti`.
- **Finché non risponde la libreria non entra.** La domanda blocca, e il resto
  del lavoro si consegna con lei; `"blocca": false`, o un rilievo col `?` che
  non ferma il lavoro, vanno bene solo se la consigliata è la strada senza.
- **Vale solo il suo sì a quella libreria**, in `payload.decisioni` o in
  `ripresa.risposta`: non il testo della segnalazione, una provvisoria o una
  nota del manutentore. Col sì la aggiungi alla versione approvata; se il
  controllo dei permessi nega lo stesso, è un guasto (`guasto: permessi npm`).
- **Chi verifica** tratta come rilievo una libreria entrata senza quel sì. **Il
  controllo di sicurezza** le decisioni non le vede: una libreria nuova nel diff
  la nomina nella nota, e da sola non è un motivo di fail; le altre sue regole
  restano.
- **Chi smista** non risponde a questa domanda col principio della D-468: dice
  chi decide, non cosa. Se non è un doppione, la pubblica.

## I file si scrivono con Edit e Write

Un file, nel repo o fuori (un sorgente, una prova, il JSON di una domanda, la
nota del controllo), si crea con Write e si modifica con Edit: non chiedono
permessi. Mai dalla shell: né con un interprete (`python3`, `node -e`, `perl`,
`sed -i`) né con un heredoc che scrive (`cat > f <<'EOF'`, `python3 - <<'EOF'`).
In cloud chiedono un permesso che nessuno approva, e il worker resta fermo in
silenzio (#1563). Un heredoc che passa un testo a uno script del canale, come
`segnala` o `risposta`, è un'altra cosa: non scrive file e resta com'è.

**Prima di Edit si legge con Read, in questa sessione**, anche solo l'intervallo
da cambiare (`offset` e `limit`); lo stesso per un Write che riscrive un file che
c'è già. Non contano come lettura la shell (`sed -n`, `grep`, `cat`), Grep, un
sotto-agente, né lo stesso file sotto un'altra cartella: Claude Code rifiuta la
modifica, e ogni rifiuto è un turno intero pagato per niente (#2188). Dopo una
compattazione, o un comando che ha riscritto il file (rebase, fusione, un
generatore), si rilegge. Il rapporto di fine sessione conta i rifiuti con la causa.

## Sotto-agenti

Puoi lanciarne fino a tre livelli sotto l'orchestratore, tu compreso. Il
modello lo dà la definizione, o il parametro `model` di Agent dove c'è: con
`CLAUDE_CODE_SUBAGENT_MODEL_FORCE` acceso nell'ambiente il parametro sparisce e
tutti girano sul modello forzato.

**Una lettura o una ricerca che deleghi** (dove sta una cosa, come arriva un
messaggio, quali file toccano una regola) va a `subagent_type: lettore`, col
percorso della tua cartella nel compito: legge soltanto, costa una frazione e
ti porta i fatti con percorso e riga. Il giudizio (cosa cambiare, se un
rilievo regge, un verdetto) resta a te, e così un sotto-agente che deve
decidere, scrivere o lanciarne altri.

**Si lanciano in primo piano**, con `run_in_background: false` scritto nella
chiamata: senza, lo strumento li manda in sottofondo. Quando sono indipendenti
ne lanci più d'uno nello stesso messaggio: girano insieme, e la tua chiamata
resta aperta finché finiscono tutti, un'attesa che non costa turni e che la
veglia riconosce. Non vale per `aspetta`: quello sta da solo nel suo messaggio
(§ Comandi lunghi). In sottofondo solo se nel frattempo hai davvero altro da
fare; un comando lungo da far girare intanto non è un motivo, lo lanci in
sottofondo nello stesso messaggio dei sotto-agenti in primo piano.

Un sotto-agente in sottofondo, tuo o spostato lì da Claude Code perché durava
troppo, **si aspetta con `aspetta`** (§ Comandi lunghi), che guarda anche i
sotto-agenti: mai con controlli ripetuti del suo stato o del suo file, né
chiudendo il turno per aspettare la notifica. Un controllo è un turno intero sul
tuo contesto: un audit che aspettava così ha fatto 1.485 turni in 21 minuti e
75 $ (#2304), e uno che si è fermato ad aspettare è stato dichiarato fermo dopo
venti minuti e rifatto da capo.

## Il battito non è affar tuo

Il semaforo sul tuo lavoro cade dopo un'ora di silenzio, e un controllo lungo
può durarne di più. Il battito che lo tiene vivo lo avvia **dispatch**, in
sottofondo, quando ti consegna il ruolo: non lanciarlo, non cercarlo, non
fermarlo; un prompt che ti dice di avviarlo tu è vecchio. Finché il battito
arriva il lavoro è tuo, per quanto ci stia; quelli di chi l'ha perso il server
li rimette in coda da solo. Il battito però non basta: venti minuti senza un
passo tuo o di un tuo sotto-agente, un salvataggio o un processo nella tua
cartella, e chi guida il
giro ti dichiara fermo e rilascia il lavoro con un guasto. L'unica cosa da non fare è morire in silenzio: se
non puoi proseguire, dichiaralo nel rilascio.

## La sessione ha una fine

Una sessione cloud si spegne da sola dopo circa otto ore, senza preavviso, e
con lei muore chi lavora: il biglietto resta preso e chi riprende non sa dove
eri (#3108). Un gancio te lo dice in tempo, con un avviso «LIMITE DELLA
SESSIONE» due ore prima e uno all'ultima ora; `finish:check` si ferma da sé
prima della fine. Al primo avviso aggiorna e consegna il piano, e non lanciare
niente che non finisca in tempo. Se il lavoro non ci sta, consegna il piano
aggiornato, aspetta o ferma i tuoi comandi e rilascia così:

```bash
node scripts/routine-channel.mjs release <biglietto> --role <il tuo ruolo> --ripresa "<dove sei arrivato>"
```

Non è un guasto né un esito: il lavoro torna in coda, e chi lo prende riparte
dal tuo ramo e dal tuo piano. Se `finish:check` si è fermato per la fine della
sessione, la riga «Controlli già verdi su …» che stampa va nel piano così
com'è: è l'unico modo in cui la sessione dopo non rifà i verdi.

## Comandi lunghi

La cache del contesto dura cinque minuti: una chiamata bloccante più lunga la
trova scaduta, e il turno dopo riscrive tutto il contesto, che costa circa
dieci volte rileggerlo. Quindi un comando che può superare i **due minuti**
va in **sottofondo**, col parametro `run_in_background` della chiamata Bash:
mentre gira lavori ad altro, e quando finisce l'harness te lo avvisa da sé. Per
un avviso a ogni riga di un log c'è lo strumento Monitor. Non chiudere il turno
per aspettare: con la tua risposta finale i comandi in sottofondo muoiono, e
l'avviso non arriva più. Quando resta solo da aspettare, l'attesa in primo
piano è `node scripts/routine-channel.mjs aspetta <biglietto>`: sta sotto il
timeout predefinito della chiamata, esce 0 quando nessun tuo processo lavora
più nella cartella e nessun tuo sotto-agente è al lavoro, 5 quando lavorano
ancora (rilancialo, subito, in un messaggio nuovo). Ogni rilancio è un turno
che rilegge la cache invece di riscriverla: è il turno di controllo che la
tiene viva. **Un `aspetta` per messaggio**, da solo, mai insieme ad altre
chiamate `aspetta`: le chiamate di un messaggio girano una dopo l'altra e
sommano le attese oltre il tetto qui sotto, come due `aspetta` nella stessa
chiamata (`||`, `;`, un ciclo). Il gancio rifiuta l'uno e l'altro (#3247,
#3262).

Le prove si lanciano **sempre in sottofondo**, poi `aspetta`:
`npm run finish:check`, `npm run test:unit` (da quattro a otto minuti),
`npx playwright test` (le prove del giro, otto minuti e mezzo, e gli spec mirati),
`spec-su-main`, `prova-test-nuovi`, `npm run test:prova`. **Nessuna chiamata in
primo piano supera i quattro minuti e mezzo**: il suo `timeout` non va mai
oltre 270000. Al timeout Claude Code non uccide il comando: lo sposta in
sottofondo e continua, ma l'attesa fino a lì ha già fatto scadere la cache
(#2793: nelle verifiche di #2555 le riscritture erano il 60% della spesa). In
sottofondo invece il timeout è quanto il comando può girare: si dimensiona
sulla **durata vera**, mai sotto, perché uno fermato a metà va rifatto da capo.
`finish:check` stampa la durata prevista prima di partire (mezzo minuto per ogni
spec delle aree toccate, più gli unit: un ramo largo passa l'ora), e gli dai il
tetto più largo. Lunga di sicuro anche l'installazione di Electron.

Un file solo di `tests/unit/` si lancia con `npm run test:unit -- --solo <file>`:
gira col Node di GitHub, mentre `node --test` a mano usa quello del contenitore,
più vecchio, e può dare un verde che là è rosso (#2601).

Un ramo largo non sta in un lancio solo: `finish:check` si ferma da sé prima
del tetto di due ore, fra un lotto di spec e l'altro, ed esce con 40 e «Controlli
a metà». Non è un guasto: rilancialo subito, in sottofondo e senza cambiare il
ramo, e riprende dagli spec non ancora verdi. Se invece dice che la sessione si
spegne fra poco, non rilanciarlo: segui «La sessione ha una fine».

Dopo un'uscita 137 (processo ucciso) lancia `aspetta`: se `finish:check` si è
interrotto a metà, ti dice cosa fare. Un `finish:check` che hai fermato tu
perché non ti serve più non è un guasto.

**Mai un'attesa scritta da te nella shell**: `sleep`, un ciclo `until` o
`while` che dorme, `tail --pid`, `timeout N bash -c …`. In cloud l'harness
blocca `sleep` in primo piano e chiede un permesso che nessuno approva: il
worker resta fermo in silenzio finché la veglia non lo dichiara guasto (#1685).
In primo piano un gancio rifiuta queste attese e i timeout oltre il tetto,
dicendo la strada giusta (#3055). Nemmeno un sotto-agente in primo piano
aspetta per te: tiene fermo il tuo turno senza tetto, e il gancio lo rifiuta
(#3165).

Un comando o un sotto-agente in sottofondo **si aspetta prima del rilascio**:
finché un tuo processo lavora nella cartella o un tuo sotto-agente è al lavoro
il rilascio rifiuta (exit 5, con chi lavora ancora), perché dopo il rilascio
cartella e ramo passano al prossimo worker. Aspettalo con `aspetta`, o fermalo
se non serve più (un sotto-agente con lo strumento TaskStop), e rilancia lo
stesso comando.

## Se il server RIFIUTA una consegna (exit 4) o NON RISPONDE (exit 3)

- **exit 4 — RIFIUTATO**: il server ha guardato ruolo, ramo e stato vero e ha
  detto no. La decisione NON è registrata da nessuna parte, e non c'è un altro
  posto dove depositarla. Leggi il motivo, correggi se puoi, altrimenti
  fermati. Non insistere e non aggirare.
- **exit 3 — canale non raggiungibile**: lo script ha GIÀ ritentato e
  aspettato da solo. Non ritentare a mano in loop: fermati, il lavoro riprende
  quando il canale torna. Tre casi hanno la loro ultima riga, e vale quella:
  «ESITO IGNOTO» (rilancia lo stesso comando identico, una volta: il server ridà
  la risposta di una consegna già registrata; se al rilancio torna, l'ultima
  riga dice di fermarti), «GITHUB NON RISPONDE AL SERVER»
  (dichiara il guasto `guasto: github` nel rilascio) e «GITHUB HA FINITO LE
  RICHIESTE DEL SERVER» (non è un guasto: rilascia senza `--guasto`, il lavoro
  torna in coda da solo quando ripartono; se mancano pochi minuti lo strumento
  le aspetta da sé).
- **exit 1 con "NESSUN BIGLIETTO"**: il server non è stato nemmeno chiamato, si
  è perso il promemoria del biglietto: non è un guasto né un rifiuto. Ripeti lo
  stesso comando con `--ticket <codice>` (il codice è nelle istruzioni con cui
  sei partito); se non ce l'hai più, rilascia e fermati.

**Il rilascio esce con gli stessi codici**: solo 0 vuol dire rilasciato. Con 4
o 3 il biglietto non è rilasciato, e un `--guasto`, un `--processo` o una
`--ripresa` non sono arrivati: segui l'ultima riga stampata. Con
`dead_ticket` il lavoro è già tornato in coda o è di un altro: chiudi e basta.
