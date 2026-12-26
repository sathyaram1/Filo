# Una pagina di impostazioni aperta non è una fotografia

[← Tutti i pattern](../PATTERNS.md), dove tiene anche [Una pagina di impostazioni manda solo quello che l'utente ha toccato](una-pagina-di-impostazioni-manda-solo-quello-che-tocchi.md)

Una pagina che salva più impostazioni insieme legge lo stato una volta, quando
si apre, e da lì in poi i suoi controlli **sono** quello stato. Se nel
frattempo la stessa impostazione cambia da un'altra parte — Filo a parole, un
altro pannello, un'altra finestra — la pagina non lo sa: al primo tocco su una
manopola qualunque rispedisce l'intero blocco com'era all'apertura, e il
cambiamento arrivato da fuori sparisce. Nessun errore, nessun avviso: l'utente
scopre che il valore è tornato indietro giorni dopo, e non collega le due cose.

**La regola.** Ogni campo che un salvataggio riscrive va riallineato quando
quella stessa impostazione cambia da fuori: la pagina ascolta
`SETTINGS_UPDATED` e rimette nei controlli i valori arrivati. Vale per OGNI
salvataggio della pagina, non solo per quello principale, e per le copie in
memoria da cui un salvataggio riparte, non solo per i campi del DOM.

Il meccanismo (mandare solo i campi toccati, riscrivere gli altri dalla fonte
unica delle voci) sta in
[Una pagina di impostazioni manda solo quello che l'utente ha toccato](una-pagina-di-impostazioni-manda-solo-quello-che-tocchi.md).
Qui resta la regola su cosa si salta: solo ciò che l'utente ha sotto le dita
ADESSO, il campo in cui sta scrivendo e il controllo che tiene premuto
(`staUsandoAdesso` in `pageBootstrap.js`). **Il fuoco da solo non è
un'eccezione**: resta all'ultimo controllo usato per tutto il tempo che
l'utente passa altrove, ed è proprio quello su cui va a chiedere a Filo di
cambiare idea.

**Dove si salva premendo «Salva»** (la Gestione) una modifica resta sullo
schermo senza essere sul server, anche a cursore altrove: lì la rilettura salta
ogni campo con una bozza, cioè diverso dall'ultimo valore mostrato per vero, e
aggiorna gli altri. La regola è una sola per tutta la Gestione
(`src/pages/manage/manageBozze.js`): un campo di testo o numero nuovo si scrive
con `mostra`, mai con `.value =`. Prima ogni scheda aveva la sua eccezione (il
fuoco, un segno acceso scrivendo) e un cambio chiesto in chat cancellava la
bozza al clic su «Salva» (#2249).

Chi scrive un blocco intero partendo da una fotografia non è solo una pagina.
Il box che raffina un colore in chat si apre con la mappa dei token di quel
momento e la mappa si salva intera: deve dire QUALE token ha cambiato, e chi
persiste lo scrive sopra lo stato fresco. Altrimenti un colore cambiato altrove
mentre il box era aperto non torna al predefinito, sparisce.

## Il caso

Feedback #667, «il timer non suona». Il lavoro aveva aggiunto la manopola del
volume della suoneria, in Preferenze e a parole, e la nota della versione
invitava a chiederlo a Filo. Bastava avere Preferenze aperta in un'altra
scheda: si chiedeva a Filo di alzare il volume, si tornava sulla pagina, si
cambiava il tema — e il volume tornava a zero. Cioè di nuovo la segnalazione di
partenza, arrivata dalla strada che il lavoro stesso aveva aperto.

La stessa cosa era già successa una volta, sulla pagina Modelli: la chiave
OpenRouter messa dalla pagina Crediti spariva al primo cambio fatto in
Impostazioni. Lì era stata curata per quel solo campo, e la regola non era
stata scritta da nessuna parte — così la pagina Preferenze, che governa
diciannove manopole, l'ha ripetuta su tutte.

## Cosa non basta

- **Curare il campo che si è visto.** È quello che era stato fatto per la
  chiave OpenRouter: il difetto è del meccanismo, non del campo.
- **Curare il salvataggio che si è visto.** Preferenze salva in tre blocchi
  (le manopole, i token estetici, i colori delle schede) e curarne uno solo ha
  lasciato sparire i colori chiesti a Filo a parole; la pagina Sicurezza e
  privacy, con la stessa forma, non ascoltava affatto.
- **Mandare solo il campo toccato.** Toglie il danno ma lascia la pagina che
  mostra numeri falsi, e chi guarda una manopola per capire com'è messo ci
  crede.
- **Ricaricare tutta la pagina al messaggio.** Ricostruisce le sezioni, perde
  il fuoco e cancella quello che l'utente sta scrivendo.
- **Saltare il controllo che ha il fuoco.** Sembra prudente e invece è il caso
  peggiore: il volume della suoneria appena trascinato a zero teneva il fuoco,
  il volume rialzato a parole non compariva sulla manopola, e il primo altro
  tocco lo rimandava a zero. Timer di nuovo muto, cioè la segnalazione.
- **Ridisegnare tutta la griglia dei modelli per azione.** Porta via quello che
  la pagina sta dicendo in un'altra funzione, come il perché di un modello
  appena respinto (#667.7); e confrontando l'oggetto intero la ridisegnava
  anche al ritorno del proprio salvataggio. Si riscrive solo la catena che è
  cambiata, e si salta solo quella in cui si sta scrivendo.

## Dove sta

`src/shared/pageBootstrap.js` (`staUsandoAdesso`, la regola condivisa), il
`salta` di `riallineaPagina` in `src/pages/options/options.js` (che riscrive
anche le catene dei modelli per azione cambiate, con `imposta` di
`src/shared/modelChainEditor.js`) e, per il box in chat,
`src/shared/aestheticRefiner.js` con `src/pages/dashboard/dashboard-attivita.js`.
Sentinella: `tests/unit/paginaImpostazioniViva.test.mjs`. Le prove dal punto
di vista dell'utente sono `tests/preferences-pagina-viva.spec.mjs`,
`tests/options.spec.mjs` (gruppo `options-pagina-viva`), `tests/security-pagina-viva.spec.mjs`,
`tests/gestione-da-chat.spec.mjs` per la Gestione e, per il box in chat, `tests/filo-estetica-chat.spec.mjs`.
