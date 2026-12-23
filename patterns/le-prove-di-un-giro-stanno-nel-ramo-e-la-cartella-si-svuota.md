# Le prove di un giro stanno nel ramo e la cartella si svuota

[← Tutti i pattern](../PATTERNS.md)

Le prove scritte durante un giro di verifica stanno nel ramo finché il lavoro non passa, in
`tests/verifica/<numero>/` (in locale, dove un numero non c'è, la cartella la dice il
compito che riceve chi verifica). Servono a una cosa sola: controllare, al giro dopo,
che le porte chiuse non si siano riaperte. Su main non arrivano.

## Quando il lavoro passa la cartella esce tutta

Fino al 23/12/2026 le prove dei giri restavano nel repo dopo la fusione: 415 cartelle, 963 file,
quasi tutte di lavori chiusi da mesi, che nessuno rilanciava più (#3419).

- **La toglie la registrazione del pass**, in un commit suo che nomina solo quei file
  (`togliProveDelGiro` in `scripts/lib/solo-tolte.mjs`; la chiamano `dispatch.mjs
  --record-verifier` e `verify-local.mjs`). È l'ultimo passo in cui un commit non fa decadere il
  verdetto, perché lì si può solo togliere. Se non ci riesce lo dice, e la toglie a mano chi ha
  verificato. Quelle di un lavoro server nel clone del server si tolgono a mano.
- Escono la cartella del giro e ogni prova che il ramo ha aggiunto; quelle di altri lavori
  arrivate da main no.
- **Prima del pass si guarda se una di loro va salvata.** Se ferma un guasto che conta
  (`patterns/una-prova-resta-solo-se-ferma-un-guasto-che-conta.md`) e nessuna prova del repo lo
  tiene, diventa un caso, o una riga di tabella, dello spec dell'area. Lo scrive chi corregge, nel
  commit della correzione; chi verifica fuori da questa cartella non scrive, e se manca lo dice
  con un rilievo.
- Il prezzo: se dopo il pass il lavoro torna indietro (un conflitto, il controllo di sicurezza),
  le prove dei giri passati non ci sono più da rilanciare. I loro rilievi restano nello storico
  delle critiche.

## Quante volte si corrono

**Una volta per giro.** Le rilancia chi verifica, in partenza. Chi corregge lancia solo
le prove dei rilievi che sta correggendo, e la chiusura non le rilancia affatto. Il
comando è `npx playwright test tests/verifica/<numero>`, con il percorso scritto
**relativo alla radice del repo e con le barre normali**: con le barre di Windows (la
forma che il completamento del terminale produce da solo) o per intero dalla radice del
disco, la risposta è «No tests found» anche a cartella piena, la stessa che dà una
cartella che non c'è. Prima di concludere che non c'era niente da rilanciare, si guarda
la cartella.

## La cartella si svuota invece di crescere

- La prova di un rilievo che esce dal giro in un feedback suo (esterno, o interno lasciato
  fuori) si CANCELLA: il testo del rilievo viaggia nel feedback, e una prova rossa lasciata
  indietro è un rosso da rispiegare a ogni giro.
- **La pulizia che non dipende dall'esito sta prima del verdetto** (#1555). Gli esterni e i
  `?` che contano al più 1 escono in ogni esito: le loro prove si tolgono nel commit della
  critica, e la registrazione (`dispatch.mjs --record-verifier`) rifiuta la critica che ne
  ha ancora una scritta in questa verifica. Quello che si sa già esce con la critica perché
  ogni commit dopo il verdetto è un passo in più che i cancelli devono controllare (lì si
  può solo togliere). Il lavoro non perde la fiducia per questo: quel commit lo spedisce la
  registrazione stessa prima di chiedere l'esito (il server confronta la punta leggendola da
  GitHub, e un commit rimasto in locale la faceva respingere come «stale», #2263), e il
  rilascio ne registra la punta nel registro del ramo (#2021). Se c'è da correggere restano da
  togliere le prove dei rilievi che il bilancio mette da parte, che la risposta del server elenca
  per numero: quelle non si possono sapere prima. Una critica con un `[3i?]` o un `[2i?!]` la cui domanda blocca ferma di
  sicuro il lavoro, e lì i `?` restano a chi riprende con la loro prova: esce solo quella
  degli esterni. Un `[2i?]` non ferma e si corregge con la consigliata: la sua prova resta
  (#1202). Con `"blocca": false` il lavoro va avanti, e lo sa già chi registra (#1555.1).
  Una prova che copre anche un rilievo che resta perde il caso di quello che esce e il suo
  numero dal nome: guardare solo le prove intere lasciava il caso rosso nel ramo.
- Si cancella anche quella di un rilievo corretto, nello stesso commit in cui si scrive la
  prova durevole che lo tiene chiuso. Una prova durevole si scrive solo se il guasto passa la
  domanda; se no la prova del giro resta, ed esce col resto quando il lavoro passa.
- Restano le prove dei rilievi che hanno fermato il lavoro: le tratta chi riprende.
- Una prova che copre anche un caso ancora aperto non si cancella: le si toglie il caso
  che se ne va.
- La consegna della correzione (`verify-local.mjs corretto`, `dispatch.mjs --record-fixed`)
  rilancia una volta le prove cancellate o cambiate, com'erano, sul codice nuovo: una ancora
  rossa la respinge (#679, una prova rossa cancellata insieme alla correzione; togliere il
  solo caso rosso e tenere il file è la stessa porta). Il rilancio gira in una copia del ramo,
  con la cartella del giro com'era al suo percorso di sempre: in una cartella rinominata una
  prova che cerca il proprio nome (una mappa prova → file) era rossa per costruzione, e chi
  correggeva doveva tenerla nel giro anche con la porta chiusa (#2753). Dopo un riallineamento contano solo
  le prove che ha toccato il ramo: quelle che main ha cambiato nel frattempo sono di altri
  lavori e non si rilanciano. Le prove dei rilievi messi da parte escono appena la risposta
  alla critica li elenca, in un commit che toglie solo quelle registrato da chi ha scritto la
  critica (`verify-local.mjs pulizia`, `dispatch.mjs --record-pulizia`): il confronto parte da lì,
  e una prova tolta ancora rossa ferma la consegna sempre (`scripts/lib/prove-tolte.mjs`).
  Dopo un «pass» la pulizia non si registra: la sigilla il rilascio di chi ha verificato (il punto fermo
  porta il ruolo), e un riallineamento confronta da quel punto fermo se dalla critica ha solo tolto prove
  del giro (#880). Il sigillo di un altro ruolo non vale come pulizia: una prova rossa tolta da chi
  riallinea ferma ancora, anche se il suo rilascio l'ha sigillata.
  La pulizia riconosce le prove dal nome, che porta il numero del rilievo riprodotto
  (`giro<k>-r<n>-<cosa>.spec.mjs`, il posto del rilievo nella critica): contare quante ne
  escono non bastava, perché un rilievo messo da parte senza prova sua lasciava uscire la
  prova rossa di uno da correggere.
- **Una prova che la pulizia ha dimenticato** (#747) e chi corregge toglie ancora rossa ferma
  la consegna lo stesso, ma il rifiuto la riconosce dallo stesso numero (nel nome, o nel titolo
  del caso rosso) e manda a pulirla, non a correggere un rilievo che sta in un feedback suo. Una
  pulizia dimenticata si registra più tardi: è l'ultimo commit da solo, toglie solo prove o
  loro casi di rilievi messi da parte (niente righe di supporto), com'erano alla base, e un caso
  di un rilievo da correggere non esce nemmeno verde. Non sposta la base: la consegna non rilancia
  le prove che ha tolto per intero, e quelle a cui ha tolto un caso le rilancia com'erano dopo di lei.
- **Una prova del giro con un difetto suo si ripara, non si toglie** (#2838: in #2798.1 una corsa
  nel corpo della prova la teneva rossa anche sul codice corretto, e ogni consegna era respinta).
  Chi corregge la cambia al suo posto, coi titoli dei casi com'erano, e le mette la riga
  `// prova riparata: <cosa aveva di sbagliato>`. La consegna la accetta solo se, com'è adesso, passa
  sul codice nuovo e, nella copia del ramo al commit della base, è rossa su ogni caso che lì era rosso
  com'era: riproduce ancora il rilievo. Una prova tolta, svuotata, coi casi rinominati, o rossa solo
  per un file di supporto cambiato, non lo è, e la porta di #679 resta chiusa. Il resto lo giudica una
  persona: a chi verifica dopo dispatch elenca le prove riparate della cartella, lui guarda il loro
  cambio, e se la prova nuova non riproduce più il rilievo scrive il rilievo; giudicata, toglie la riga
  nel commit della critica.
- **Una prova del giro sbagliata si contesta, non si tocca** (#1553: in #1054, giro 3, la prova
  cercava il menu nello strato sbagliato e usava un aiuto che la correzione aveva cambiato; rimessa
  com'era restava rossa, e il lavoro è rimasto fermo un'ora finché il biglietto è scaduto). Chi
  corregge consegna con `--contesta <prova> "<perché>"`, solo per le prove della cartella del giro
  del feedback, lasciate com'erano: la contestata si rilancia per dirne l'esito e non ferma, le
  altre rosse sì. Il report porta le contestazioni all'owner; a chi verifica dopo, a cui il report
  non arriva, le porta un commit vuoto con le righe `Filo-contesta:`, che dispatch gli elenca finché
  la cartella non cambia. Lui decide: prova sbagliata, la corregge tenendo la porta; porta aperta,
  rilievo. Il buco opposto lo chiude la critica: ogni prova di un giro passato che chi verifica
  cambia, rinomina o toglie da quando ha preso il ramo, o di cui cambia un aiuto, la registrazione
  la scrive in una riga in cima alla critica (`proveDeiGiriPassatiCambiate`).
- **Le prove dei giri di altri lavori, arrivate da main, non sono una porta del proprio giro**
  (#2931: in #794.2 il rilievo chiedeva una regola che trovava il titolo di una prova di un altro
  lavoro, e nessuna strada consegnava). Il ramo che le cambia o le toglie non le rilancia com'erano:
  la consegna le elenca, e dispatch le elenca a chi verifica, che ne giudica il cambio dal diff.
  Proprie restano la cartella del giro, quelle dove il ramo ha aggiunto un file e ogni file che main
  non aveva; senza main tutte (`giroAltrui`).
- **Un file di supporto della cartella** (un aiuto, una pagina, dei dati) non è una prova, ma
  le prove ne dipendono (#746): quale file carica una prova lo decide Playwright (un import
  senza estensione, una cartella col suo indice, un file nuovo che fa ombra), non il nome
  scritto. Quindi un file di supporto aggiunto, cambiato o tolto nella cartella rilancia, com'erano,
  TUTTE le prove di quella cartella: indebolire l'aiuto che controlla un caso rosso è la stessa
  porta che cancellare la prova. Gli aiuti comuni dei test fuori dal giro (fixture, helpers)
  rilanciano le prove che li nominano; la configurazione di Playwright, che le usa tutte, le
  rilancia tutte. Quelli si rimettono com'erano in una copia del ramo a parte, mai al loro posto,
  perché un rilancio interrotto non lasci un file vecchio da committare; uno aggiunto si toglie
  dalla copia. Un file sotto `tests/` che il ramo aveva già cambiato alla critica non è un aiuto
  ma il lavoro stesso (uno strumento come la prova da utente, #2546): rimesso com'era, la prova
  girerebbe sul codice da correggere e non passerebbe mai. Resta com'è, come il codice di `src/`;
  chi verifica fuori dal giro non scrive, quindi quei cambi sono di chi lavora. Il prezzo: un aiuto
  che il lavoro aveva già toccato non è più protetto dal rilancio, e lo guarda la lettura del diff.
  Nella pulizia un file di supporto non conta fra le prove tolte.
- **La pulizia non spegne un caso rosso.** Prima di registrarla si rilanciano, sul codice
  della critica, le prove a cui ha tolto un caso e quelle della cartella di un file di supporto
  a cui ha tolto righe: ogni caso rosso prima deve restare rosso dopo (il confronto è per titolo
  completo del caso, raggruppamenti compresi, dal rapporto JSON di Playwright: un omonimo in un altro
  describe è un altro caso, #746.1; le righe tolte di un describe intorno si reggono solo se il
  titolo del caso è unico prima e dopo), e la prova deve avere ancora un rosso. Si confronta caso
  per caso anche una prova tutta rossa prima e dopo: una voce tolta da un elenco di supporto le
  toglie un caso rosso senza spegnerne nessuno. Togliere col
  caso del rilievo messo da parte anche la riga che controlla quello da correggere la fa
  respingere, e così togliere per intero il caso rosso di un rilievo da correggere: in una prova
  che copre più rilievi il titolo di ogni caso porta il numero del suo (`r2 …`), ed esce solo un
  caso rosso che porta quello di un messo da parte. Quelle stesse prove la consegna le rilancia
  com'erano dopo la pulizia.

## Il rosso atteso

Il segno (`test.fail(true, '<motivo>')` in testa al corpo) va solo sulla prova di un
rilievo messo da parte che resta nel ramo, mai su quella di un rilievo che si corregge
nello stesso giro: chi verifica committa le sue prove rosse, e chi corregge le vede
diventare verdi. Pulizia e consegne leggono una prova per quello che fa il corpo, non per
il segno (#932): una segnata che passa («Expected to fail, but passed», rossa per
Playwright) è una porta chiusa, e le si toglie il segno o la si toglie con la prova
durevole; una segnata che fallisce come previsto (verde per Playwright) è una porta
ancora aperta, e tolta o cambiata ferma la consegna come ogni rossa. Prima la consegna rilanciava la
prova col segno e respingeva proprio chi aveva corretto: l'unica strada era rimetterla
com'era, rossa per il verificatore dopo. **Dopo un verdetto si può solo TOGLIERE**: una
riga aggiunta lì, segno compreso, fa decadere il verdetto e costa un giro intero, e i due
cancelli (la chiusura in locale, il cancello di fusione del server) lo controllano.

## Fuori dalla suite, davvero

La suite completa non le raccoglie (quelle di un solo feedback costano otto minuti e
mezzo); `FILO_TEST_VERIFICA=1` le include tutte. Ci vanno **davvero**, in una cartella
che porta il numero: una prova di giro lasciata nella radice di `tests/` entra nella
suite per sempre, e ogni spec riapre Filo (sessantadue erano già entrate così).

La sentinella è `tests/unit/proveDeiGiri.test.mjs`. Guarda il CONTENUTO, non il nome del
file (il nome è l'unica cosa che chi scrive può sbagliare): quello che sta nella suite
deve poter diventare rosso e non deve dichiararsi di passaggio, e l'elenco di cosa sta
nella suite lo chiede al raccoglitore invece di riscriverlo. Tiene anche il resto della
cartella: nessun byte NUL crudo nei sorgenti, ogni import relativo che risolve.
