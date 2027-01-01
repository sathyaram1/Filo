# I segreti salvati escono solo nel campo scelto

[← Tutti i pattern](../PATTERNS.md)

**La regola.** Password, indirizzi e carte salvate (#1762) stanno in `src/main/services/cassaforte.js`, cifrate col
portachiavi, e ne escono da due porte sole: il campo che l'utente ha scelto con un gesto, e la pagina `filo://password`
una voce alla volta quando preme «Mostra» o «Copia». Un modello non ha una porta: non perché glielo si chiede nel
prompt, ma perché nessun messaggio e nessuno strumento gliela apre.

**Verso un sito.**
- L'origine la legge il main dal frame, mai dal messaggio: schema, host e porta esatti, e tutti i frame che lo
  contengono della stessa origine (`origineAmmessa` in `src/main/proposteCredenziali.js`).
- La pagina non sa cosa c'è: la proposta è una vista di Filo sopra la pagina, e al content script arriva solo il valore
  scelto. Clic e Invio valgono solo se vengono da tastiera e mouse veri, dentro la vista.
- Si riempie un campo per scelta. Il fuoco passa al campo dopo con la stessa voce evidenziata: Invio la conferma.
  Riempirli tutti insieme metterebbe la password dove l'utente non ha guardato.
- La proposta compare solo nel campo cliccato e si sceglie dopo mezzo secondo da ferma, come per l'email
  (`una-conferma-su-un-sito-sta-fuori-dal-suo-documento.md`). L'eccezione è il campo dove il fuoco l'ha portato Filo dopo
  una scelta: a farla comparire è stato l'utente, quindi vale come cliccato (per quel fuoco solo, e se niente lo copre)
  e la tastiera non aspetta finché la proposta non si sposta. Il mouse aspetta sempre.
- Una carta solo su https, e il codice di sicurezza non si salva.

**Verso un modello.**
- `filo://password` non carica content script, non si fotografa (`fotoDellaPagina.js`, anteprime delle schede,
  miniature) e al main può mandare solo le sue domande (`vietatoAllaPassword` in `handlers/origine.js`).
- Un campo in cui ha scritto Filo resta riservato per questo, qualunque nome o tipo prenda dopo: chi legge la pagina
  chiede `campoSegreto` (`src/shared/campiSegreti.js`), e al modello arriva solo che il campo è riempito.
- Il valore scritto dall'utente in un sito è della pagina: lì valgono le coperture della foto e l'oscuramento dei messaggi
  (`segretiCustoditi.js`). Una password corta o di una parola sola non si oscura: toglierebbe parole comuni ovunque.
- Copiata dalla pagina e incollata da Filo in un'altra applicazione, il testo degli appunti lo legge l'utente nel
  riquadro di conferma e basta: al modello arriva che gli appunti c'erano (`senzaAppunti` in
  `src/shared/riquadroAltraApp.js`), e nella chat salvata resta la riga senza il testo e senza il bottone.

**Che campo è.** Si pesano tutte le parole dell'etichetta e del nome interno (`src/shared/campoCredenziali.js`), mai la
prima trovata: l'etichetta conta più del nome, una parola che raggruppa («address», «indirizzo») perde contro una precisa,
e una che parla d'altro (nascita, IP, progetto, file) toglie il campo. Un nome nuovo di campo password va
nell'elenco di `campiSegreti.js`, che è lo stesso che lo copre ai modelli.

**Quando si salva.** Mai da soli: la domanda arriva se il modulo manca da quattro secondi dopo l'invio (una rotella lo
nasconde anche quando la password è sbagliata), si ritira se il modulo torna, e si scrive al «Salva». Un clic che non
manda il modulo non è un accesso: nel dubbio non si chiede. Mai in incognito, mai senza portachiavi (lo si dice). Una
voce coperta da una nuova o cancellata resta 30 giorni fra le cancellate.

**Di chi è, e di quale sito.** Il campo di testo appena prima della password è il nome utente anche quando il suo nome
non dice niente. `www.esempio.it` ed `esempio.it` sono due siti: le frasi e l'elenco lo mostrano (`nomeDelSito`), e chi
scrive il sito a mano legge per quale vale.

**Se il sito non tiene il valore** (una tendina senza quella voce, un campo che taglia) Filo lo dice e si ferma lì.

**Portarle da un altro browser** (#4261, `src/main/services/portaPassword/`).
- È l'unica eccezione al divieto di toccare i gestori di password, e vale per un giro: dopo il clic su una vista di Filo,
  sulla pagina delle impostazioni del gestore, coi soli cinque gesti di `chromePagina.js`. Un controllo non riconosciuto
  con certezza ferma i gesti e passa alla strada guidata: accanto a «Scarica file» c'è «Elimina dati».
- Il modello può aprire la scheda dalla chat, mai da un sito o da una scheda osservata; non preme mai il sì, e riceve solo
  com'è finita.
- Il file ha dentro tutto in chiaro: si elimina alla fine, a ogni errore e all'avvio dopo, e «eliminato» si scrive solo se
  è vero. Si elimina solo un file nato dopo il sì e prima della fine del giro, con l'intestazione dell'esportazione: uno
  che l'utente aveva già resta dov'è, e la scheda offre il cestino. A giro finito Filo svuota solo la sua cartella.
- Si aggiunge e basta: ogni password diversa da quella di Filo le resta accanto (`altre`), e non si propone nei siti.

**Chi aggiunge una strada** (esportare, generare, sincronizzare) la mette fra gli handler di
`handlers/credenziali.js`, non in un'azione della chat. Le sentinelle stanno in
`tests/unit/cassaforteConfine.test.mjs`: elenco chiuso di chi apre la cassaforte, dei messaggi ammessi, niente foto.
