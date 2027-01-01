# Android: aree e contratti

[← Tutti i pattern](../PATTERNS.md)

I pezzi di Filo per il telefono li costruiscono più lavori insieme. Ognuno ha una
cartella sua sotto `android/app/src/main/kotlin/red/filo/app/aree/`, e tutto ciò
che serve a due pezzi sta già in `comune/`. Due lavori paralleli non toccano gli
stessi file.

## Riempire un'area

La cartella c'è già, col suo oggetto vuoto. Si riempie quello, senza toccare
`aree/Elenco.kt`:

| Cosa porta l'area | Dove finisce |
|---|---|
| `fonti` | le righe della ricerca |
| `azioni` | ciò che il modello può scegliere e il filo può annullare |
| `proposte` | la riga sopra le quattro app |
| `vociDiPagina` | la pagina di Filo |
| `schermate` | una pagina intera, che le altre aree aprono per nome con `servizi.navigazione.apri("nome")` |
| `impostazioni` | valori con tipo e partenza, chiave `area.nome` |
| `modello` | chi risponde: lo porta un'area sola |
| `risultati` | le righe sopra la barra mentre si scrive: le porta la ricerca, le mostra chi ha una barra |
| `domande` | dove va una frase mandata a Filo, il menu di «Chiedi a Filo» e cosa sta sotto i messaggi: lo porta un'area sola |
| `capisci` | una frase dell'utente che diventa un'azione senza rete e senza modello: chi porta `domande` la prova davanti a ognuna, `PrimaLeFrasi` davanti a `servizi.modello` |
| `trovatore` | chi cerca fra cose troppo numerose per la tabella della ricerca (i file): risponde a ogni lettera, e dice anche menu, icona e apertura. Lo porta un'area sola |
| `argomenti` | chi apre, tiene e prepara per il modello ciò che si allega a una domanda: lo porta un'area sola |
| `correzioni` | le notifiche su cui l'utente ha corretto il filtro, da cui di notte si ricavano preferenze: già senza ciò che non può uscire dal telefono. Lo porta il filtro |
| `microfono` | chi ascolta dalla barra: la barra ne disegna lo stato e gli passa i tocchi. Lo porta un'area sola |
| `accesso` | il posto di chi non ha una chiave sua: se c'è, quanto resta, i modelli scelti dall'owner. Lo porta un'area sola, e lo usa chi manda le domande. Con `chiedi` chiama il server per le altre aree, con l'identità anonima del telefono |
| `registroNotifiche` | chi tiene le notifiche arrivate e ne scrive l'esito: lo porta l'ascolto |
| `filtro` | chi decide cosa suona: l'ascolto lo chiama prima di ogni altra cosa. Lo porta un'area sola |
| `segnalazioni` | chi manda a chi fa Filo una risposta segnalata: il menu della risposta mostra «Segnala» solo se c'è. Lo porta un'area sola |
| `riquadro` | il riquadro chiesto a parole: la casa gli dà lo spazio che avanza a riga, app e barra, e se non basta non si disegna. Lo porta un'area sola |
| `pagineGuidate` | le pagine web in cui Filo può agire da sé: le porta il browser, le usa chi ci lavora |
| `appGuidate` | le altre app in cui Filo può agire da sé, coi sì e la striscia: le porta `mani`, le usa chi ci lavora. Nullo dove l'edizione o il telefono non lo permettono |
| `sotto` | cosa sta sotto un messaggio nato da un lavoro dell'area («Ferma», una conferma), finché dura: si unisce a quello di `domande` |
| `avvia` | lavoro lanciato quando parte l'app, senza aspettarlo |

- Un'area non ne nomina un'altra (sentinella in `tests/unit/android.test.mjs`): si
  parlano coi `Servizi` e coi contratti. Se serve una cosa di un'altra area, va in
  `comune/`.
- Due nomi uguali fra fonti, azioni, schermate o impostazioni fermano l'app alla
  prima prova, invece di coprirsi.
- Un'area nuova è una cartella e una riga nell'elenco.
- **Ciò che il Play Store non ammette sta fuori da `src/main`**, col suo pezzo di manifesto: vedi
  «Le due edizioni». Le prove di `mani` usano l'app finta in `android/prova/`.
- **Un compito che Filo fa da sé** (in un sito, in un'app) è un `Giro` di `comune/lavoro/`: fermarsi, chiedere,
  raccontare, tetto e provenienza stanno lì una volta sola, e l'area porta solo come si legge e come si tocca.
  Quali nomi passano senza un sì lo dice `assets/lavoro/nomi_che_spostano.json`, per i siti e per le app insieme.
- **La pagina di Filo** si apre con `Navigazione.PAGINA_DI_FILO`: la casa lo fa con la
  pressione lunga su un punto vuoto. Se una voce porta in una pagina di Android, `prima`
  dice cosa toccare lì. Uso delle app, notifiche e persone hanno già la loro voce, che
  sta in `diventarecasa`; un'area che si rompe perde solo le sue voci.
  Una voce che per ora non può funzionare sparisce con `siVede`; ciò che manda fuori dal
  telefono sta scritto `sotto`, sempre in vista.
- **La notte impara dati, mai regole** (area `riflessione`): un argomento nuovo è un file in
  `assets/riflessione/`. Chi giudica le notifiche legge le preferenze da
  `archivio.riflessione().preferenze()`; una parola imparata sta nella tabella della ricerca
  con origine `MODELLO`, e non supera mai un nome vero.
- **Una funzione che chiede un permesso pesante nasce spenta**, e lo dice `comune/Partenze.kt`:
  chi la costruisce prende la partenza da lì.
- **Un passo del primo avvio** è una voce con `passo`: testo, quando è fatto, conferma.
  L'ordine lo decide `PassoDiAvvio.Quale`, e la riga ne mostra uno per volta. Chi disegna
  la riga scrive il rifiuto fra le scelte (`Dove.RIGA`, `RIFIUTATA`, la `chiave` della
  proposta in `cosa`): è da lì che un passo non torna. Un'area non propone mai un passo da
  sé, con una sua `Proposta`: si leggerebbe due volte, e un no non basterebbe.
- Una schermata sta da sé fra le barre di Android e sopra la tastiera. Con
  `finoAiBordi` disegna anche sotto, e fa posto lei a ciò che si tocca.

## Le due edizioni

Dallo stesso codice nascono «file», che si scarica dal sito, e «play» (`-PfiloEdizione=play`), con
lo stesso nome tecnico. In «play» mancano dal pacchetto, permessi compresi, le aree `mani` e
`usaleapp` (`app/src/mani/`), `aggiornamenti` e `file` (`app/src/soloFile/`): Google le fa rifiutare anche spente.

- **Niente in `src/main` nomina un'area separabile**: entra da `aree/Separabili.kt`, che ha una versione
  per edizione. Una voce che dipende da un permesso assente sparisce da sé.
- **Un permesso nuovo va nell'elenco di `ManifestoTest`** e, se sta anche in «play», in
  `android/play/permessi.md` con la sua ragione. Uno che Google non ammette va in
  `src/soloFile/AndroidManifest.xml` e fra le tracce di `scripts/lib/android-edizioni.mjs`.
- `android:test` costruisce e prova tutte e due, e cerca le tracce nel pacchetto «play».
- **Chi cambia cosa legge o cosa manda Filo rilegge `android/play/garanzie.md`**: collega ogni frase
  detta a Google e a chi scarica al codice che la rende vera.

Le prove comuni (`app/src/test/.../comune/`) girano con un'app senza aree: riempirne una
non le cambia mai, e se ne tocchi una stai rompendo un contratto. Le prove della tua area
stanno in `app/src/test/.../aree/<area>/`. Per provare una schermata dentro la finestra
vera si scrive un'app con le aree che servono e la si nomina in
`@Config(application = …)`: l'esempio è `ConAree` in `FinestraTest`. Senza, partono le
aree vere e scrivono nelle stesse preferenze della prova: chi prova uno stato salvato
nomina `SenzaAree`.

**Una prova non fa partire l'area `ingresso` vera con Internet acceso**: chiederebbe un posto
vero, e ne occuperebbe uno a ogni corsa. Chi vuole le aree vere usa `SenzaInternet` o
`AREE_SENZA_INTERNET`; sul telefono finto lo fa già `FiloDiProva`, e gli script che aprono
l'app vera usano `scripts/lib/android-rete.mjs`: mette la modalità aereo (`svc` dato a telefono
appena acceso non basta: la rete arriva dopo), controlla che resti spenta, e la riaccende solo dopo aver tolto Filo (#4444).

## I contratti

Stanno in `comune/contratti/`, e ogni file dice le sue regole. Ognuno ha la versione
finta in `app/src/debug/.../finti/`: un'area si prova da sola con
`ServiziFinti(contesto, listOf(LaMiaArea))`. `CasaFinta` è una casa con barra e
risultati, per ciò che si apre da lì. Dove c'è anche una versione vera (il
filo, la ricerca, le impostazioni) le stesse prove girano su tutte e due: un metodo
nuovo si aggiunge a vera, finta e prova insieme.

Le cose che non si vedono dal codice:

- **Annulla sopravvive alla chiusura.** Il filo salva il nome dell'azione e la sua
  ricevuta, non una funzione. Per questo il nome di un'azione non si cambia più.
- **Chi scrive una risposta o un'azione dice di quale domanda è** (il campo `domanda`, anche a
  ogni `aggiorna`). Due domande possono partire insieme: senza, il filo non sa di chi è la
  risposta e non la attribuisce a nessuna.
- **Un'azione parte solo da `servizi.esegui(...)`**, mai da `azione.esegui`: è lì che si
  scrive la riga nel filo. `daFuori = true` se fra ciò che il modello ha letto c'è un
  testo che l'utente non ha scritto (un allegato, una notifica, una pagina, l'esito di una
  ricerca): non parte niente, e resta la riga che aspetta il tocco. La stessa riga resta,
  senza testi di altri, per ciò che dura o non si annulla. `scritta` è quando l'utente ha
  scritto la frase, anche per una rimasta in coda. Un'azione che parte comunque, perché poi
  chiede lei, legge `PULITA` fra gli argomenti: falso, le parole possono essere di altri. Chi porta `domande` usa
  `azione.fai(...)`: decide prima se chiedere, e la riga la scrive all'ora della domanda.
- **Ciò che Filo scrive dopo un testo di altri vale come quel testo** (`haLetto` su
  `Risposta` e su `Azione`): lo può riportare, e resta nel filo quando la domanda che lo
  portava è tolta o ha più di tre giorni. Chi scrive nel filo ciò che ha detto o fatto il
  modello mette il segno, e chi lo rilegge lo passa a ciò che scrive. In una risposta col
  segno un link si apre al primo tocco solo se è fra le `fonti` date dalla ricerca: gli
  altri li può aver composti il modello ingannato, con dentro cose dell'utente. Mostrano
  l'indirizzo intero, e si aprono dopo un sì.
- **Le parole di una riga** («Cambia», «Apri», l'altra strada) sono dati, `Seguito`. Chi
  mostra il filo passa a `MessaggioDelFilo` un `alSeguito` che chiama
  `servizi.segui(evento, seguito)`: senza, le parole non si vedono.
- **Un avviso apre la sua schermata per nome**, con `AttivitaPrincipale.su(contesto, nome)`:
  col solo intento dell'attività, chi intanto ha premuto il tasto casa finisce in casa. La
  schermata riceve `DA_UN_AVVISO` come argomento.
- **Una voce di ricerca dice come si apre con un dato**, mai con una funzione: sta in
  tabella, e vale dopo un riavvio.
- **Una fonte che cresce senza fine risponde da sé** (`FonteDiRicerca.cerca`) invece di
  mettere tutto in tabella: chi disegna i risultati la chiama a ogni lettera, insieme
  alla tabella. Il filo lo fa col suo indice.
- **Una notifica porta al suo punto del filo con `versoIlFilo(contesto, id)`**, non con un
  intent scritto a mano: riaperta dalle app recenti non ci riporta una seconda volta.
- **`Azione.siAnnullaAncora`** dice se «Annulla» ha ancora senso (un timer già suonato no):
  senza, il filo lo offre sempre.
- **`Menu.inFondo`** è per ciò che va dopo «Chiedi a Filo», come «Togli dal filo».
- **Un testo scritto da altri fa nascere una proposta, mai un'azione**: `alTocco` è
  l'unica strada.
- **Una proposta `ADESSO` passa davanti a tutto**, anche a un problema di Filo: è solo per la
  risposta a un gesto che si sta facendo, e deve avere una scadenza o sparire col gesto. Con
  `alVia` i rifiuti li conta l'area: mandare via un codice non vuol dire non volerne altri.
  Quella che parla di una cosa messa nella barra dice `nellaBarra`: passa davanti alle altre
  dello stesso ordine, e i risultati non la coprono.
- **Una domanda parte solo da `servizi.aree.domande.manda(...)`**, con ciò che si è tolto
  dalla barra: Invio, la riga «Chiedi a Filo» e ogni altra strada chiamano quella. Ciò che
  non ha scritto l'utente (condiviso, incollato, trascinato) è un allegato, mai nel testo: è
  così che Filo sa di doversene fidare meno.
- **Un testo detto porta `aVoce` finché la barra non si svuota**: chi lo toglie, lo tiene da parte
  o lo rimette copia il `Contenuto` intero, o sotto la risposta manca «Ascolta».
- **Ciò che era nella barra e si scrive in un file passa da `senzaLeChiavi()`** (un testo solo
  da `senzaChiavi`): una chiave, di qualunque servizio, può esserci stata incollata per sbaglio.
- **Una chiave si salva chiusa con `Cifra`**, in un'impostazione `segreta` (le altre finiscono nel
  file dei dati), e ciò che si chiede al telefono (la rete che torna, se
  Filo è sullo schermo, gli appunti, un avviso breve) sta in `comune/AttornoAFilo.kt`.
- **Tre conti si fanno in un posto solo**: cosa è una chiave (`comune/contratti/Chiavi.kt`), quanti
  token pesa un testo (`Token.kt`: `diSolito` per il costo, `alMassimo` dove un conto sotto il
  vero farebbe rifiutare o sforare il tetto), la busta di ciò che hanno scritto altri (`comune/Busta.kt`).
  Una frase detta e mandata in ritardo porta `quando` è stata detta: con quell'ora si decide
  se ha ancora senso.
- **Chi disegna il filo passa `sotto = sotto[evento.id]`** (da `servizi.aree.sotto`, che unisce chi
  manda le domande e il microfono) a `MessaggioDelFilo`: ci stanno «parte appena c'è rete», il
  sì e il no, «Ferma», «Ascolta». Senza, una
  conferma non si può dare. La sua schermata si chiama `Navigazione.FILO`, e l'argomento è
  l'id dell'evento su cui aprirsi: ce lo porta il tocco sulla notifica.
- **Il costo di un'azione decide se chiede** (`comune/Regola.kt`, una regola sola per tutta
  l'app). Chi scrive un'azione dice anche `soloSubito` se in ritardo non ha senso (torcia,
  aprire un'app), `momento` se vale per un'ora precisa, `portaFuori` se partendo manda fuori dal telefono ciò
  che ha fra gli argomenti (un sito, una meta: con un testo di altri nel filo chiede sempre),
  `portaDentro` se il suo esito è scritto da altri (ciò che viene dopo vale come quel testo;
  se dipende da cosa ha toccato, `Fatta.diAltri` in quell'esito),
  e in `anteprima` (o in `cosaSuccede`, se basta una frase) la domanda di conferma. Lì si
  legge tutto, a chi e quale testo per intero: la conferma non aggiunge altro. La
  `descrizione` di un parametro invece è per il modello, e non si mostra.
- **Ciò che Filo chiede al modello di sua iniziativa porta `Richiesta.daSola`**: quando della
  settimana resta poco si ferma quello, mai la domanda dell'utente. Ciò che può lasciare il posto al filtro delle
  notifiche porta anche `cede`, e si ferma un decimo prima.
- **Sul web cerca Filo, non il modello** (`aree/chiedi/Ricerca.kt`): lo strumento di ricerca del
  servizio non sta mai nella chiamata con la conversazione, perché lì la frase esce prima che
  Filo la veda, e un testo di altri potrebbe metterci cose dell'utente. Il modello chiede la
  frase, Filo la controlla, e chi cerca riceve solo quella.
- **«Chiedi a Filo» non si scrive nei menu**: lo aggiunge `Menu` quando gli dici che
  cosa è la cosa premuta, e la stessa risposta la rende trascinabile sulla barra.
- **La barra è una per tutta l'app** (`servizi.bozza`), dovunque la si disegni. Ciò che
  c'è scritto si salva a ogni lettera, da sé.
- **Chi porta altrove svuota la barra**: aprire una cosa trovata scrivendo chiama
  `bozza.prendi()`. Lasciarla a metà chiama `servizi.mettiDaParte()`, mai quello della
  bozza: la frase la tiene chi porta `risultati`, o toccando la barra non si ritrova.
- **Un'app si apre con `servizi.app.apri(...)`**; chi ha una strada sua, come la ricerca,
  chiama `servizi.app.segnaAperta(...)`: è da lì che la casa impara quali mettere fra le
  quattro.
- **Il filo e «Tutte le app» sono lati della casa**: seguono il dito, quindi li disegna lei.
  Si aprono per nome come le altre schermate. Il filo lo riempie la sua area, con una
  schermata che si chiama `Navigazione.FILO`. Una parola scritta nella barra lo copre coi
  risultati; tolta, il filo è dov'era. Chiederlo per nome mette da parte ciò che si scriveva.
- **Dopo una domanda il filo lo apre chi l'ha mandata**: chi porta `domande` non naviga.
- **Una finestra di Filo sopra un'altra app** estende `comune/DentroUnAltraApp.kt`: «indietro»
  dalla base la chiude e riporta all'app di prima, invece che in casa.
- **`bozza.sopraUnApp`** dice che la barra è aperta sopra un'altra app: viaggia con la domanda,
  e chi risponde sa di non vedere lo schermo. Filo non lo legge mai, nemmeno se il telefono lo
  manda col gesto dell'assistente.
- **Una schermata che lascia vedere lo sfondo** lo dice con `sfondoDelTelefono`: i colori
  del testo li sceglie la chiarezza della foto, non il tema.
- **Gli allegati arrivano al modello solo da `servizi.argomenti.perIlModello`**: aspetta le
  copie, chiude in una busta ciò che hanno scritto altri e dice cosa resta fuori. Con
  almeno un allegato le istruzioni contengono `REGOLA_DEGLI_ARGOMENTI`. Quanto si paga a
  leggerli lo dice `servizi.argomenti.peso`, chiesto dopo: prima una copia può non essere finita.
- **La copia di un allegato resta finché qualcuno la nomina**: la barra, il filo, le frasi in
  attesa o le preferenze di un'area qualunque. Chi mette da parte un allegato lo scrive in
  uno di questi posti con `allegatiInTesto`; in un file o in una tabella sua la copia
  sparirebbe dopo un minuto.
- **`impostazioni.scrivi` dà il valore rimasto.** Un numero oltre i limiti si ferma al
  limite: se è diverso da quello chiesto, va detto all'utente.
- **Dimenticare una parola vuole la sua origine.** Annullare quella del modello non toglie
  la stessa parola insegnata dall'utente.
- **Un gruppo del filo `soloQui` non esce dal telefono**: chi manda il filo al modello lo
  salta, chi lo mostra non mette copia né condivisione, nemmeno fra i risultati della
  ricerca (`VoceDiRicerca.soloQui`). Con `schermata` il tocco apre
  quella pagina, e l'elenco lungo resta alla sua area invece che nel filo.
- **`Azione.soloQui`** è la stessa promessa per una riga sola: ciò che nomina una fonte delle
  notifiche. Con `EsitoAzione.Fatta.soloQui` l'esito non arriva nemmeno al modello che ha
  scelto l'azione: lo si legge nel filo. Vale per ciò che viene dalle notifiche a filtro
  spento, da una fonte da non mandare fuori o da un'app tolta dall'ascolto.
- **Un'area che fa scegliere un modello lo prende da `servizi.modello.offerti`**, col prezzo: i
  nomi e i prezzi stanno in un posto solo, in `chiedi`. `Richiesta.subito` spegne il
  ragionamento dove si può (oggi Haiku): sul filtro la risposta passa da circa 3 secondi a 1.
- **Il suono a una notifica di un'altra app si toglie togliendola**, e mettendo al suo posto una
  copia muta di Filo; se poi deve suonare, la copia passa sul canale che suona (`aree/filtro/Copie.kt`).
  Android non dà altro a chi ascolta: rimandarla la fa risuonare quando torna, il silenzio di
  tutto il telefono zittirebbe le fonti nuove. Tolta all'arrivo, sul telefono finto il suono
  dura da 2 a 6 millesimi di secondo invece di 1,8 secondi: Android aspetta mezzo secondo prima
  di farlo partire (`FiltroSulTelefonoTest`). La copia si pubblica prima di togliere
  l'originale, e un conto alla rovescia la fa suonare se il giudizio non arriva: a Filo fermo
  il telefono suona da sé.
- **Ciò che l'utente nasconde sulla schermata di blocco per una sola app sta sul canale di
  quell'app**, non nella notifica, e una copia lo perde (`Arrivo.riservata`). Un'app non può
  metterlo sui propri canali, e «privata» si copre solo se il telefono copre tutto: la copia
  va «segreta», e a telefono bloccato non compare.
- **Il permesso di mandare fuori un testo si riguarda un attimo prima di mandarlo**
  (`Giudice.prepara`), non quando si mette in coda: intanto l'utente può averlo tolto.
- **La notifica di una chat porta anche i messaggi di prima, e di più persone.** Toglierla li
  toglie tutti: si guarda se uno è ancora da leggere. Le regole si guardano messaggio per
  messaggio, mai solo sull'ultimo, anche negli esempi che vanno al modello.
- **Mandare via una proposta si conta fra i rifiuti**, e dopo due quel tipo tace. Se un no
  vuol dire altro (un permesso non ancora dato, una funzione da spegnere) lo decide la
  proposta con `alVia` e un `menu` suo. Un tipo che cambia a ogni volta non si somma mai a quello di prima.
- **Un messaggio a nome dell'utente parte solo dal suo tocco sul testo che ha davanti.**
  `RegistroDelleNotifiche.rispondi` vuole un `TestoToccato`, che nasce solo nel tasto di
  `TestoToccato.Campo` e vale una volta: né un'azione, né il modello, né un lavoro in sottofondo
  ne possono fare uno, a nessun livello di autonomia. Niente ritenta da sé, nemmeno quando torna la
  rete. «Mandato» si scrive solo se l'app mostra il messaggio fra quelli dell'utente
  (`aree/ascolto/Risposte.kt`); senza, si dice che non si sa.
- **«Togli dal filo» su un gruppo toglie anche il contenuto**: l'area che l'ha scritto se
  ne accorge da `filo.flusso()`, e lo rimette se l'evento torna.

## L'archivio

Un database solo (`comune/archivio/`), una tabella per file. Lo schema di ogni
versione sta nel repo, in `android/app/schemi/`. Per cambiare una tabella:

1. si alza `Archivio.VERSIONE` e si aggiunge un passo a `PASSI`;
2. la costruzione scrive lo schema nuovo, e va nel repo con quelli di prima;
3. `ArchivioTest` riempie ogni versione uscita, la apre con quella di adesso e
   confronta ogni riga;
4. una tabella nuova si dichiara in `aree/dati/Tabelle.kt`, o chi salva i dati in un
   file la perde. `CopiaTest` è rossa finché manca, e dice quale.

Un'impostazione che protegge l'utente lo dice con `rientro`: un tetto rientra solo se
abbassa quello di qui (`IL_PIU_BASSO`), ciò che manda dati fuori dal telefono non si
riaccende da un file (`DA_RIACCENDERE`). «Cancella tutto» svuota la cartella dell'app
alla partenza, dalla prima riga di `FiloApp.attachBaseContext`: niente apre un file
prima, e un'area non ha niente da aggiungere.

Le parole del filo hanno un indice (`eventi_cercati`) che Room tiene pari da sé: non ci si
scrive mai, e una cosa tolta ne esce nello stesso momento. A un indice si danno le parole con
gli accenti che hanno (`parolePerLIndice`): toglierli prima, con un'altra regola, fa sparire
gli altri alfabeti.

Uno schema già uscito non si riscrive. Senza il suo passo l'app si ferma e i dati
restano: `fallbackToDestructiveMigration` li cancellerebbe. Ciò che sta in una colonna
come JSON (`InTesto.kt`) si legge per sempre: un campo nuovo ha un valore di partenza.

I valori fissi (dove e come l'utente ha scelto, perché una frase aspetta, l'esito di una
notifica) sono elenchi chiusi accanto alla loro tabella, mai testo ricopiato. Si salvano
per nome: uno nuovo si aggiunge, uno vecchio non si rinomina (`InTestoTest`). Di una
proposta mandata via la tabella delle scelte tiene il nome, per non rifarla, e il tipo,
per contare i rifiuti.

Niente esce dal telefono da solo: `allowBackup` ferma il backup di Google, ma da
Android 12 non il passaggio a un telefono nuovo, che vuole `res/xml/regole_dati.xml`.

## Permessi e componenti

Sono dichiarati tutti nel manifesto, che le aree non toccano. I componenti (tasto casa,
ascolto delle notifiche, «Condividi», testo selezionato, assistente, link) nascono
spenti; `EsitoInstallazione` no, perché lo chiama solo Android quando Filo si aggiorna, e la
prova dell'aggiornamento lo cerca per nome. Nemmeno `AttivitaInvito`: chi tocca un invito non
ha ancora usato Filo. Un permesso si chiede con `servizi.permessi.chiedi(...)` da un tocco su una riga
che ne dice il motivo, mai all'avvio. Chi guarda solo immagini chiede `FOTO`: `FOTO_E_FILE`
apre tutti i file del telefono.

**Un permesso che legge qualcosa dell'utente ha una `dichiarazione`** (`comune/contratti/Permessi.kt`):
cosa legge, perché, dove va. `chiedi` la mostra prima della domanda di Android, e con «Non ora» la
domanda non parte: lo vuole Google. Ciò che manda dati fuori senza un permesso, come la notte, usa
`permessi.accetta(...)`.

Foto e documenti sono due permessi: `FOTO` può valere `IN_PARTE` (Android ne mostra solo
alcune), `FOTO_E_FILE` è l'accesso a tutti i file, e apre anche le foto. Chi li usa tiene
fuori le foto che l'utente non ha dato, anche quando l'altro permesso le farebbe vedere.

Chi accende un componente dipende da una cosa sola:

- **tasto casa, ascolto e assistente li accende la richiesta del loro permesso**, e li
  rispegne dopo un no. L'area non li tocca: un tasto casa acceso senza il sì fa ripetere
  ad Android la domanda a ogni pressione. Fa eccezione `diventarecasa`, che spegne il tasto
  casa per restituire il telefono alla casa di prima: Android non lascia dare il ruolo ad
  altri;
- **«Condividi», testo selezionato e link li accende la loro area**, con
  `servizi.componenti.accendi(...)`, quando sa fare la sua parte.

## I cinque tipi di oggetto

In `comune/componenti/`: `Barra`, `IconaColNome`, `RigaDiTesto`, `MessaggioDelFilo`,
`MenuLungo`. Una schermata si fa con questi. I gesti stanno in `premibile` e sono
uguali ovunque: tocco, pressione lunga, tieni premuto e muovi. Colori, carattere e
misure stanno in `Tema`; i colori sono quelli di `src/renderer/shell.css`.

- **Il testo scritto dal modello passa da `TestoDiFilo`**, che legge grassetto, elenchi,
  tabelle, codice, link e `{{termine|spiegazione}}` come `src/shared/filoMarkdown.js` sul
  PC. Il messaggio del filo lo fa già per le risposte. Un testo di altri resta semplice.
  Per un titolo c'è `senzaSegni`; per darlo a un'altra app `testoDaCopiare`, che tiene gli
  indirizzi e scrive una tabella riga per riga.
- **`RigaDiTesto` ha tre modi in più** per le schermate che chiedono una decisione:
  `intera` va a capo invece di tagliare, `comando` dice che lì succede qualcosa, `quanto`
  mostra un avanzamento.
- **Un testo tagliato si apre intero**: col tocco dove il tocco è libero, altrimenti con
  la pressione lunga. Toccarlo non toglie e non cambia niente.

## Guardare un'immagine

`npm run android:immagini` disegna le viste di `app/src/screenshotTest/` sul computer,
senza telefono, e dice la cartella dei PNG (`android/app/build/immagini/`, fuori da
git). Le fa anche `android:test`. Una vista è una funzione con `@PreviewTest` e
`@Aspetti`, che la disegna quattro volte: chiaro e scuro, caratteri normali e doppi.
Si aprono una per una: il comando è rosso se una vista non si disegna, non se è brutta.

Una cosa che dipende da Android vero (un permesso, il tasto casa, un gesto) ha anche la
sua prova in `app/src/androidTest/`: in routine qui si compila soltanto, e gira su un
telefono finto in GitHub, dal ramo (`gh workflow run android.yml --ref <ramo>`).

## Quando Filo si rompe

Due chiusure improvvise in un minuto e al terzo avvio c'è un elenco di app
(`aree/diventarecasa/Riserva.kt`). Lì `servizi` non si tocca, e `avvia` delle aree non
parte. Un'area che lancia un errore da `avvia` o da una lista (`schermate`, `fonti`…)
porta a quell'elenco: un errore che si può prevedere si gestisce dentro l'area.

Sotto l'elenco, nell'edizione «file», ci sono le uscite (`UsciteDiRiserva.kt`): una versione
corretta, o quella di prima. Usano solo viste e file, perché il resto può non aprirsi. La
copia di quella di prima si fa quando la nuova è pronta, mai se la casa di riserva è accesa.

Chi torna alla versione di prima salva i dati nello stesso formato di «Salva i dati in un
file» (`scriviCopiaDiRiserva`, `aree/dati/Copia.kt`): formato e lettore sono uno solo,
o il file non rientra. L'archivio si legge dal suo file, com'è rimasto: nessun passo di
aggiornamento parte da lì. Ciò che l'utente ha scritto e sta fuori dall'archivio (le frasi
a metà) va nella copia con lui.

## Le librerie, e perché queste

| Per cosa | Quale | Perché |
|---|---|---|
| archivio | Room 2 con SQLite dentro l'app | WorkManager porta già Room 2. Lo SQLite del telefono cambia con la versione di Android: con questo le prove valgono ovunque, per circa 2 MB |
| lavori in sottofondo | WorkManager | sopravvive al riavvio e aspetta la rete |
| rete a pezzi | OkHttp con le SSE | gli SDK dei fornitori portano il loro client e legano a uno solo |
| fotocamera | CameraX senza la sua vista | l'anteprima la disegna Compose |
| QR | ZXing, solo il cuore | libreria aperta, senza servizi di Google |
| pagine web | WebView con `androidx.webkit` | |
| JSON | `org.json`, già in Android | |
| impostazioni | `SharedPreferences`, già in Android | |
| immagini delle prove | il disegnatore di Android Studio | quello di Robolectric è un file da 165 MB che Maven Central rifiuta per ore |

Non ci sono Material, una libreria di navigazione, DataStore né un caricatore di
immagini: ciò che servirebbe sono poche righe in `comune/`.
