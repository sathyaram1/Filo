# Le carte della home hanno un contratto unico

[← Tutti i pattern](../PATTERNS.md)

**La regola.** Ogni carta della home ha titolo, stato, un'azione principale, «apri nel filo» e un modo di
toglierla, e risponde al passaggio del puntatore e al tasto destro. A sinistra stanno le cose che
**accadono** (le spinge Filo e cambiano da sole: timer, sveglie, scaricamenti, avvisi, i lavori lunghi in corso in
un'altra scheda, la carta dei Crediti senza chiave); a destra quelle che l'utente **tiene** (le sceglie e le dispone lui). Una carta nuova entra
nel catalogo condiviso, non in un `if` della pagina.

## Perché

Nella home di prima la colonna sinistra erano i siti suggeriti, che cambiavano posto a ogni scheda e non si
usavano a memoria, e a destra stavano avvisi e timer insieme, senza distinguere quello che succede da quello
che si tiene (#870, dalla spec della home e del filo). La differenza fra i due lati è di **tempo**: a sinistra
l'ordine lo decide l'urgenza (prima quello che suona, poi quello che scorre, poi quello che è già successo),
a destra lo decide l'utente e resta dopo il riavvio. «Filo ti suggerisce» è una carta fra le altre, non la
colonna intera.

Ogni carta è anche una conversazione: «apri nel filo» riapre lo scambio che l'ha fatta nascere (il timer
ricorda la chat che l'ha chiesto) e, se non ce n'è uno, scrive nel filo una frase di Filo che entra nello
storico, così il modello sa di cosa si parla alla domanda dopo. Un pezzo di testo scelto da fuori (il nome di
un file scaricato) viaggia con la sua provenienza, come l'esito di un comando.

## Le scelte che reggono

- **Forma unica, una funzione sola.** `costruisci()` in `src/pages/dashboard/dashboard-carte.js` disegna
  tutte le carte dallo stesso oggetto (`titolo`, `stato`, `principale`, `secondaria`, `voci`, `filo`,
  `togli`); il menu del tasto destro nasce da quell'oggetto, quindi offre sempre le stesse azioni dei
  pulsanti più «Apri nel filo», «Sposta su/giù» e «Togli».
- **Si rifà solo quando cambia la forma.** Il conto alla rovescia riscrive il testo dello stato e basta: un
  clic che cade mentre il secondo scatta resta sul suo pulsante
  ([Un elenco che si aggiorna da solo non rifà i pulsanti](un-elenco-che-si-aggiorna-non-rifa-i-pulsanti.md)).
- **La disposizione la scrive il main, una mossa alla volta.** La pagina manda la mossa (`togli`,
  `aggiungi`, `sposta`, `ordina-sinistra`, `nascondi`), non la disposizione intera; il main le mette in fila
  (`src/main/services/carteHome.js`), perché due schede della home e la chat possono muovere nello stesso
  momento ([Chi rilegge tutto e riscrive tutto mette le scritture in fila](chi-rilegge-tutto-e-riscrive-tutto-mette-le-scritture-in-fila.md)).
  La stessa mossa arriva dalla chat con l'azione `CARTA_HOME` («togli la carta dei mazzi»).
- **Tolta non vuol dire persa.** Una carta di destra tolta diventa un'app della griglia, da cui si rimette col
  tasto destro o trascinandola nella colonna. Togliere una carta di sinistra toglie la
  cosa che racconta (il timer, l'avviso) o, se è solo un ricordo (i Crediti, uno scaricamento finito), la nasconde:
  finché la cosa c'è, la carta nascosta sta nel «+» (`nascosteSinistra`) e si rimette da sola (mossa
  `mostra`, anche a parole), senza passare da «come all'inizio», che disfa la disposizione dell'utente.
- **Lasciata sopra una carta, ne prende il posto.** In qualunque metà la si lasci: chi scende le passa sotto, chi
  sale o arriva dalla griglia le passa sopra; la linea si disegna dove la carta andrà. I Crediti e ciò che suona stanno
  in cima per regola (`fissa` in `SN_CARTE_HOME.sinistra`): non si spostano e non si scavalcano, e né il menu, né
  il trascinamento, né la chat lo offrono.
- **Clic e Invio fanno la stessa cosa.** A sinistra aprono nel filo; a destra aprono l'app della carta
  (`apri`), o nel filo se non ne ha una (`usaCarta`).
- **Un avviso che porta a una pagina lo dice nella notifica.** Il main scrive `action.apri` (solo un indirizzo
  `filo://`, `paginaDiAvviso` in `src/shared/carteHome.js`) ed `etichetta`: la carta ne fa il pulsante principale,
  con «Chiudi» accanto, e il clic sulla carta resta «apri nel filo». `action.titolo` sostituisce «Avviso», perché
  più avvisi insieme si distinguano senza leggerli. Gli avvisi senza questi campi restano come sono (#855).
- **La colonna di sinistra ha un ordine solo.** `SN_CARTE_HOME.sinistra` decide quali carte ci sono e in che
  ordine, e `trovaSinistra` le riconosce dalle parole dell'utente: la home la disegna da lì e la chat
  (`CARTA_HOME`) la legge da lì, così «metti il forno in cima» sposta la carta che l'utente vede in cima.
  Un nome di destra dalla chat vale solo esatto: «lo scaricamento del file» non è l'Editor. Quello che la chat
  racconta (la riga di attività, l'esito per il modello) nomina la carta toccata davvero, dall'esito, mai dalle
  parole del modello; e l'esito che serve a riprovare arriva intero, con le chiavi e la destra com'è.
- **Al primo incontro la home tiene solo la sinistra.** Finché l'accoglienza non si chiude e la strada per
  cominciare è una (i Crediti, poi l'intervista), a destra restano solo le voci del computer, nei loro posti (#1661);
  con un modello da
  scegliere restano, perché quella strada sta fra i suggerimenti. Lo decide il main (`primoIncontro`), che legge
  l'accoglienza dal disco anche per l'incognito, dove la pagina la vedrebbe da rifare. Tolta la carta dei Crediti
  la home torna intera: è dal «+» che la si rimette.
- **Un lavoro lungo è una carta finché dura.** Il main tiene i lavori in corso (`lavoriInCorso.js`: un turno
  di Filo, un comando del terminale) e li annuncia; `lavoriAltrove` decide quali sono carte (dopo qualche
  secondo, mai quello della conversazione che guarda: per la chat la richiesta in corso non è una carta), e
  «Vai» porta alla conversazione che li fa.
- **L'incognito ha le sue carte.** Un lavoro porta l'ambito della sua finestra (lo stesso degli scaricamenti) e
  ogni pagina riceve solo quelli del suo; una mossa fatta in incognito si annuncia solo alle finestre incognito,
  perché lì la disposizione vive in memoria. Parte però da quella dell'utente: la chiave sta fra quelle che
  l'incognito legge dal disco, come la disposizione delle icone. Un annuncio che dipende dalla finestra passa a
  `broadcastToFiloPages` una funzione dell'ambito, non un messaggio unico.
- **Una voce dentro una carta ha il suo tasto destro.** Un documento, un mazzo, un suggerimento: «Apri» quella
  voce e «Apri nel filo» con la sua frase; il menu della carta resta sul resto della carta.
- **La colonna destra comincia con la griglia delle app, il «+» non si muove (#2372, #2781).** Ricerca nel filo,
  app, Impostazioni, Profilo, le voci del computer (ora, rete, Bluetooth, volume, batteria) e le carte tolte sono app
  di una griglia sola, senza titolo e senza colori diversi: tre colonne per sette righe, venti posti (`griglia`,
  null è un posto vuoto voluto) e il «+» nel ventunesimo. `sposta` porta un'app in un posto (`cella`, il posto di
  `prima`, o un `verso` di una riga o di un posto) e chi c'era prende il posto lasciato, così nient'altro si muove;
  `togli` la mette nel «+» (`riposti`), `aggiungi` (o `sposta` senza posto, da fuori) nel primo posto libero. Colonne
  e posti sono `COLONNE` e `CELLE`: il CSS e lo strumento del modello li leggono da lì. I posti si vedono, leggeri, solo
  mentre si trascina qualcosa che ci può andare. Le voci del computer si mostrano e si nascondono con `homeSistema`,
  che decide anche se il main le legge: messe nel «+» si nascondono, e il «+» le rimette (anche la chat, `CARTA_HOME`,
  passa da lì); spostate in un posto, anche a parole, tornano a vedersi. Nascoste, stanno nel «+» col posto vuoto se il
  computer le dice: lo decide `vociNelPiu`, per la home e per il modello. Quelle che legge il computer prendono un posto
  solo quando il computer le dice (mossa `colloca`, dalla home), e quella che smette di dirle la registra la stessa
  mossa (`assenti`): la voce tiene il suo posto nella griglia salvata ma non lascia un buco, perché la home, le mosse e
  il modello contano i posti di `vista`, la griglia senza le assenti (#2781.1, #2781.2). Il buco lo chiudono solo le
  app che seguono la voce fino al primo posto vuoto: un'app messa dopo un vuoto non si muove (#2781.3). Un'app che fa
  posto a un'altra in una griglia piena finisce nel «+»: la mossa la dice in `spinte`, e chi la mostra lo dice con
  `fraseNelPiu`, la stessa frase del nuovo che non ci sta (#2711.2). Il «+» non è un tasto:
  non si trascina e non ha mosse, perché è la strada di ritorno garantita. Aperto, mostra tutto quello che è fuori
  vista. A parole un'app si riconosce solo dai suoi `nomi`, mai dal titolo («Download» detto in chat è lo
  scaricamento a sinistra), e una voce del computer solo dal nome intero. Voci e nomi stanno in `SN_SISTEMA.CATALOGO`
  (`src/shared/sistema.js`): griglia, Preferenze e pagina li prendono da lì.
- **I siti e i programmi dell'utente sono app della griglia (#2711).** L'id è `sito:` più quello della voce
  (`src/shared/barraSiti.js`, che tiene indirizzo, nome e icona); il posto lo tiene la disposizione. Quali esistono lo
  dice il main con la mossa `collegamenti`, dopo ogni voce aggiunta o eliminata e alla lettura della disposizione: un
  nuovo prende il primo posto libero (o il «+»), uno eliminato lascia il suo posto vuoto, e «come all'inizio» li tiene.
  Metterlo nel «+» è una mossa della griglia, eliminarlo una delle voci (con «Rimetti» nell'avviso). A parole lo
  sposta anche CARTA_HOME, col nome che l'utente vede: il main lo traduce nell'id dalla voce.
- **La ricerca prende la colonna, non un livello sopra.** Il tasto della ricerca la ridisegna (campo in cima,
  risultati sotto) e la lente in cima è il tasto stesso che la chiude; il risultato scelto si mostra al centro, nel filo.
- **Una carta nuova si aggiunge al catalogo.** `CARTE` e `APP` in `src/shared/carteHome.js`: chi aveva
  già salvato una disposizione la ritrova in fondo a destra, perché tolte sono solo quelle tolte da lui.
  Colori e misure passano dai token `--dash-*`
  ([Estetica: ogni variabile visiva è un token del registro, mai un valore sparso](estetica-ogni-variabile-visiva-e-un-token-del-registro.md)).

Prove: `tests/unit/carteHome.test.mjs` (mosse e catalogo), `tests/home-carte.spec.mjs` (la home vera) e
`tests/home-primo-incontro.spec.mjs` (il primo avvio).
