# Una pagina si guida coi nomi che vede chi la usa

[← Tutti i pattern](../PATTERNS.md)

Quando Filo legge o guida una pagina per l'utente (la posta di Gmail) la tratta come la
tratterebbe una persona: il testo che si vede, gli elementi per il nome che portano, i gesti di una persona.
Non si aggancia alle classi o alla struttura interna, che il sito cambia senza dirlo.

Il caso (#534). Le API di Gmail vogliono un esame di sicurezza annuale a pagamento, la password per app fa
paura; la scheda in cui l'utente è già entrato no. Ma Gmail rinomina le sue classi a ogni rilascio: un
lettore costruito su `.zA` o `.a3s` smette di funzionare in silenzio. «Posta in arrivo», «Cerca nella posta»,
«Rispondi» e «Invia» invece sono le parole che l'utente legge, e restano.

## La regola

- **Si legge quello che si vede**: il testo visibile, senza i pezzi nascosti a chi guarda (grandezza zero,
  fuori dalla pagina, trasparenti). È lì che una pagina ostile mette le istruzioni per l'agente.
- **Si trova un elemento per nome**: etichetta accessibile, testo, segnaposto, suggerimento. Una parola intera
  vale più di un pezzo: «Invia» è il pulsante, non la cartella «Inviati».
- **Gesti costruiti, mai veri**: eventi del mouse e testo inserito dallo script, che non regalano alla pagina
  il gesto dell'utente (vedi [Un clic vero dato a una pagina è un gesto regalato](un-clic-vero-dato-a-una-pagina-e-un-gesto-regalato.md)).
- **Il copione della posta non spedisce**: compila la bozza e non ha un gesto per Invia. Chi passa dal clic nelle
  pagine (`azioni/pagina.js`) trova la conferma coi destinatari, come in ogni sito.
- **Le pagine dell'account Google non si toccano**: sono le più sorvegliate, e il modo in cui va male è un
  avviso di sicurezza all'utente.
- **Chi ha scritto quello che si legge lo dice Filo, fuori dalla busta**: ogni mail entra imbustata con la
  classe del suo mittente, scritta in una riga di Filo con l'indirizzo già ripulito. Un mittente che si
  chiama «Marco (fidato)» resta dentro la busta, e lì non conta. Gmail non vale mai come sito fidato.
- **Il corpo di una mail può imitare tutto**, nomi e ruoli compresi. Un comando di Gmail non si preme mai se è un link o
  sta in un link o in un modulo; un messaggio è l'elemento più esterno; il suo mittente è l'attributo `email` che apre
  il messaggio, prima di ogni testo. Una discussione nell'elenco vale quanto il partecipante peggiore.
- **Si scrive solo nella bozza appena aperta da Filo** (o nella risposta dentro la conversazione), mai in una finestra
  che c'era già: ha un altro destinatario. Quella bozza entra nel registro di `motorePagina.js`, che chiede il sì.
- **La scheda di dietro si allarga sotto quella davanti** mentre Filo ci lavora (`alLavoro` in
  `src/main/tabs/attivazione.js`): a zero per zero la pagina non si disegna e non risponde.

Dove vive: il copione in `src/main/services/paginaGuidata.js`, l'interruttore e le pagine vietate in
`schedeAperte.js`, Gmail in `postaGmail.js`. Prove: `tests/schede-aperte.spec.mjs`, `tests/posta-gmail.spec.mjs` (con un Gmail
finto: quello vero non si prova in cloud).
