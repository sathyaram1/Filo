# Il quaderno delle memorie è l'indice del filo

[← Tutti i pattern](../PATTERNS.md)

**La regola.** Ogni riga della memoria (chi è l'utente, preferenze con le lezioni, memorie per argomento) ricorda gli
eventi del filo da cui è nata, e l'utente la legge, la corregge e la toglie in una pagina sola, il quaderno
(`filo://quaderno/`), che lo porta con un clic al messaggio d'origine. Togliere una riga la nasconde: esce dal prompt
dal messaggio dopo, resta fra le «Nascoste» e non torna dallo stesso tratto del filo. Cancellarla per sempre butta il
testo e tiene solo gli id del tratto.

## Perché

- La memoria entra in ogni conversazione, e prima si poteva solo cancellare intera o riga per riga senza sapere da
  dove veniva una riga. «Da dove l'hai preso?» ha una risposta solo se la fonte viaggia con la nota.
- La spec della home (#872, «Le memorie e le loro fonti») vuole un'app sola per il passato: le chat e le schede chiuse
  stanno nel filo, e la Cronologia come pagina a sé non serve più. Il quaderno ne prende il posto, e ogni strada che
  portava lì (barra laterale, «altro» nella home, i tasti delle pagine, la barra dei menu) porta al quaderno; il
  vecchio indirizzo rimanda.
- Togliere a parole costa 1 perché si disfa (decisione dell'owner): la riga resta fra le nascoste. Il «per sempre» è
  il costo più alto del registro.

## Come è fatto

- **Gli eventi hanno un indirizzo.** `src/shared/filoEventi.js` piega l'id di ogni evento-messaggio accanto al
  messaggio (`dove(stato, id)`, `copiaChat(c, { ids: true })`); `FiloChats.append` torna gli `eids` del turno.
- **Memoria → fonti, subito.** memoria(scrivi) e la compattazione scrivono la riga nel suo modulo
  (`scriviLezione(testo, { fonti, argomento })`, regole del modulo in `src/shared/memorie.js`) con gli eventi da cui
  nasce e un segno (`lezioni`), che la × di «Ho imparato» usa per ritrovarla (#592.5). Non c'è più un buffer di
  lezioni da riordinare (#1565): quelle di prima sono diventate righe delle preferenze (`migraLezioni`).
- **Il riordino sposta, non riscrive.** Quando chi è e preferenze passano il loro tetto, il modello vede le righe coi
  segni (`[R3]`) e risponde solo con spostamenti verso memorie per argomento: ogni riga viaggia con fonti, data e
  correzione, e nessuna si perde. Il modello non vede mai un id del filo.
- **Le fonti stanno a parte** (`FILO_MEMORY_FONTI`), indicizzate dal testo della riga: i moduli restano testo, come li
  legge il prompt.
- **Una riga tolta non torna dallo stesso tratto** (`tornaDaTolta`): una riga nuova che le somiglia e viene solo da
  eventi di quella riga resta fuori. Un messaggio nuovo che la ridice la riporta. Dalla chat, memoria(scrivi) con una riga
  che dice la stessa cosa di una tolta si respinge prima del riquadro (`somigliaATolta`): la rimette l'utente dal
  quaderno. Le altre scritture del modello passano dal riquadro col testo esatto, come vuole la tabella dell'autonomia.
- **Le scritture della memoria vanno in fila** (`inCodaMemoria`), e il riordino si applica alla memoria di adesso:
  una memoria scritta o una riga corretta mentre il modello lavorava restano. Un campo aperto su una riga che intanto
  è stata spostata resta aperto, e la correzione va alla riga nata da lei (stesse fonti, stesso senso: `erede`), mai a
  una che ne ha assorbite altre.
- **Due righe uguali in un modulo sono una** (`setMemory`): il quaderno riconosce le righe dal testo.
- **Il campo della correzione.** Invio, la spunta o uscire dalla riga salvano; Esc e la × accanto annullano; salvata
  vuota la riga si toglie (fra le nascoste, ritrovata dalle fonti anche dopo un riordino). Un clic dentro la riga o nel
  menu del tasto destro di Filo non è uscire: salverebbe prima di fare quello che l'utente ha chiesto (#872.4).
- **Il salto**: il quaderno apre la home con `?evento=<id>`, la home chiede `FILO_DOVE` e va al messaggio
  (`SN_DASH_CODA.vaiA`). Le fonti che il filo non ha più (una chat tolta) spariscono dalla riga.
- **Le schede chiuse di prima del filo** entrano nel filo alla loro data, legate alla loro voce d'archivio, che tiene
  riassunto e vettore (`entranoSchedeChiuse` in `src/main/services/ilFilo.js`, una volta, e dopo ogni import).

## Il diario delle conversazioni

Le righe che la compattazione scrive guidano le risposte quanto la memoria, quindi stanno nel quaderno con gli stessi
gesti (decisione dell'owner, D-277). Le tiene `src/main/services/compattazioneFilo.js`, in `livelli.json`.

- **Il quaderno mostra le righe che il modello ha davanti** (`righeInVista`, la stessa funzione del CONTESTO): i giorni,
  e le ore che nessun giorno riassume. Un'ora già dentro un giorno non si mostra.
- **Un giorno non dice più quello che un'ora non dice.** Corretta o tolta un'ora, la riga del suo giorno esce subito e si
  rifà dalle ore che restano; tolto un giorno, le sue ore vanno via con lui e con lui tornano.
- **Una riga corretta dall'utente non si riscrive.** Se arrivano ore nuove di quel giorno, al modello si chiede solo
  l'aggiunta e il codice la mette in coda alle parole dell'utente (`conAggiunta`): «corretta da te» non finisce mai su
  un testo suo a metà. L'ora o il giorno in testa alla riga restano anche se la correzione li toglie, e un numero che
  apre la correzione («10:30…», «12.50 euro») non prende il loro posto (`conTesta`).
- **Un errore corretto in un giorno non torna dalle sue ore.** Dopo la correzione un modello riscrive le ore che il
  giorno copre (`correggiOre`, motivo `correzione`): così, cancellata o nascosta una conversazione, delle altre resta la
  versione corretta. Finché non l'ha fatto quelle ore non vanno al modello (`vive`); se il giorno cade prima, finiscono
  fra le nascoste e l'utente le ritrova.
- **«Cancella tutto quello che sai di me»** svuota ore, giorni, nascoste e memorie in attesa (`svuota`), e il tratto da
  riassumere riparte da quella richiesta: se no il primo riassunto dopo riscriverebbe tutto. Una compattazione in corso
  butta quello che ha letto. Le conversazioni restano, e la conferma lo dice.
- **Le nascoste del diario seguono il filo** come le altre righe: cancellata la conversazione, spariscono.
- **Cancellare per sempre è una strada sola**, `dimenticaMemoria(righe, { diario })`, per memoria e diario: turni passati,
  cose successe, Cronologia AI, risposte salvate. Ci passa anche una riga che cade perché la sua conversazione è stata
  cancellata, con tutti i testi che ha avuto (`prima`).
- **A parole** `memoria(dimentica)` e `memoria(correggi)` guardano il diario solo se nella memoria non trovano la riga.
  Tutti e due cercano nei pezzi (le ore sotto un giorno, `aParole`): si toglie o si corregge l'ora nominata e il giorno si
  riscrive dalle altre. Quando se ne andrebbe di più di quello che la frase nomina (un giorno corretto che dice anche
  altro, più righe) `dimentica` chiede all'utente, `correggi` ridà le righe al modello, che richiama con quella intera; il
  riquadro di una riga di giorno sostituita intera lo dice.

## Cosa non fare

- Non ricomporre una riga dal suo testo dopo una correzione: la correzione tiene le fonti della riga che sostituisce.
- Non far scegliere al modello quale riga è «la stessa» di una tolta: lo decide il codice, con le fonti.

Sentinella: `tests/unit/quaderno.test.mjs`. Prove dell'app: `tests/quaderno-delle-memorie.spec.mjs`. Per il diario:
`tests/unit/diarioNelQuaderno.test.mjs` e `tests/quaderno-diario.spec.mjs`.
