# La riflessione ha argomenti di testo e promesse nel codice

[← Tutti i pattern](../PATTERNS.md)

Una volta al giorno, a utente fermo, un modello rilegge la giornata (#3450). Il
meccanismo è uno solo e cresce per **argomenti**: un argomento nuovo è un file in
`src/argomenti/<id>.txt`, non codice. Quelli che scrive l'utente sono i
[compiti ricorrenti](i-compiti-ricorrenti-tornano-solo-col-nuovo.md).

```
titolo: come lo legge l'utente in Preferenze
fonti: giornata, barra, correzioni, impostazioni   (riceve solo queste)
serve: barra            (facoltativo: se questa fonte non ha niente, il modello non si chiama)
azioni: IMPOSTA_PREFERENZA(paroleBarra)            (tipo di actionLevels.js; una preferenza vuole le voci fra parentesi)
fatto: una frase per uno | una per # cose          (la riga del mattino)
---
istruzioni
```

Con il file va la voce `riflessione.argomenti.<id>` in `cambi.js`: porta il titolo,
e senza di lei i contatori anonimi non dicono quale argomento si spegne
(`tests/unit/argomentiRiflessione.test.mjs`). Un campo scritto male spegne
l'argomento, non lo allarga.

**Chi decide cosa.** Il modello decide cosa vale la pena fare. Tutto ciò che
l'interfaccia promette lo tiene il codice, qualunque cosa il modello abbia letto:

- *quando parte*: `SN_RIFLESSIONE.decidi`, pura, con l'ora e il sistema passati da
  fuori. Il telefono userà la stessa funzione con altri numeri.
- *cosa può fare*: prima l'elenco dell'argomento (`permessa`, sulle voci che il
  setter scrive davvero, mai sulla chiave detta dal modello), poi l'autonomia, con
  la giornata dichiarata come letta da fuori. Quello che di giorno chiederebbe una
  conferma diventa una proposta, e l'azione resta nel main: la pagina ne sa l'id. Al
  «Approva» l'elenco e la frase si ricontrollano, perché la proposta salvata può
  arrivare da un filo importato.
- *cosa vale il dato scritto*: un controllo per voce (`CONTROLLI` in
  `src/main/services/riflessione.js`). Una parola si impara solo se era davvero in
  una ricerca a vuoto, se adesso trova qualcosa e se l'utente non l'ha già tolta. Un
  argomento che scrive un'altra preferenza aggiunge il suo controllo qui. Un
  controllo che non sa leggere il valore rifiuta. Prima passa
  `SN_ACTION_TOOLS.allaLettera`, anche all'«Approva»: tiene solo i campi dello
  strumento, perché gli esecutori capiscono anche nomi alternativi («value») e il
  controllo guarderebbe un campo mentre l'esecutore ne usa un altro.
- *quali pagine legge*: parte da sola, quindi vale quello che vale per ogni lavoro
  automatico. Ogni fonte che nomina una pagina la passa da
  `contestoFilo.vociDiPagine(…, { chiuse: true })` e la scrive con
  `SN_TRATTO_VIVO.frasePagina`: di una delicata il sito, di una di casa niente. La
  ricerca della home (`codaFilo.cerca`) dà i dati grezzi del disco e da sola non basta.
  Con «Manda al modello le pagine visitate» spento le pagine restano fuori da tutte le
  fonti (`pagine` nel contesto).
- *quanto spende*: il tetto si guarda prima di ogni chiamata, sulla stima della
  richiesta vera, e la spesa si segna prima di partire. Un tetto troppo basso per
  una chiamata lo dice Preferenze, accanto al campo.

**Il già fatto non si rifà.** Ogni argomento salva il suo esito, ogni voce entra nel
filo appena scritta. Chi torna interrompe la chiamata entro un secondo; il giro dopo
riparte dall'argomento interrotto, col già fatto scritto nel messaggio.

**La riga del mattino** è un evento `riflessione` riscritto intero a ogni passo: vale
l'ultimo della giornata. Lo stato delle voci non si salva, si legge dal registro dei
cambi (`righeRiflessione` in `filoCoda.js`), così «Annulla» dato da qualunque posto si
vede qui. Un annullo di una voce non aggiunge una riga sua. Cancellare la cronologia di
un periodo porta via le righe già scritte che lo raccontano, non quelle scritte dopo.

**Il modello scrive dati, non regole.** Le parole imparate sono una preferenza
(`paroleBarra`): si vedono, si tolgono e si annullano come le altre. La loro forma la
sa solo `paroleBarra.js` (`leggi`, `chiaveDi`, `senza`).

**«Non ha trovato niente» non si misura rifacendo la ricerca.** Chi cerca «bollette» a
vuoto lo scrive subito in chat o su Google, e da lì la ricerca trova la domanda. Quindi
una parola a vuoto resta da guardare finché una imparata non la copre, il modello legge
cosa trova adesso, e le parole imparate si aggiungono sempre ai risultati, in fondo e
con la loro nota, invece di aspettare che la ricerca torni vuota.
