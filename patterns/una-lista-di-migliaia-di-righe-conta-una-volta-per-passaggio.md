# Una lista di migliaia di righe conta una volta per passaggio

[← Tutti i pattern](../PATTERNS.md)

Una pagina che tiene in mano migliaia di documenti non si blocca per un calcolo
lungo, ma per un calcolo corto ripetuto per ogni riga: un `find` dentro un
ciclo, un comparatore che riclassifica i due elementi a ogni confronto, una
sezione che per una riga riconta tutte le altre. Con cento righe non si vede,
con seimila la pagina resta ferma più di un secondo.

**La regola.**

- **Prima si misura**, con righe grandi quanto quelle vere: la causa più pesante
  di #3413 non era in nessuna delle letture del codice fatte prima.
- **Un passaggio, un conto.** Il giudizio su una riga (scheda, blocco, livello)
  si calcola una volta per passaggio sincrono, con un memo che si butta alla
  fine: i documenti si modificano anche sul posto, e un memo che sopravvive
  darebbe la scheda di prima. Le ricerche per id passano da un indice.
- **Le chiavi d'ordine** si calcolano prima di ordinare, una per riga.
- **Gli inneschi automatici si sommano**: quelli dello stesso fotogramma fanno un
  ridisegno solo, e uno che non cambia l'impronta dei dati mostrati non ne fa.
  Il gesto dell'utente invece disegna subito.
- **Le prime righe subito, il resto a fette**, col nodo già al suo posto: finché è
  vuoto è alto quanto una riga media di quella lista, o la barra di scorrimento
  salta mentre si riempie.
- **Niente `content-visibility: auto` su migliaia di righe.** Il browser le
  controlla tutte a ogni fotogramma: 24 ms contro 2, per risparmiare meno di 20
  ms all'apertura della scheda.
- **Nel main** un file grande si legge e si scrive a fette, e un giro ci
  aggiunge le sole righe cambiate (`copiaRighe.js` e `mappaSuDisco.js`, tutti e
  due sopra `righeSuDisco.js`), e una ricerca nei testi interi va a fette anche
  lei: il main smista l'input di tutte le finestre, e intanto non scorre niente.
  Un thread non aiuta: passargli le righe costa quanto serializzarle. Aiuta dove
  il lavoro è altrove, come aprire le buste cifrate.
- **All'elenco un estratto**, al dettaglio e alla ricerca il testo intero, che il
  main ha già in mano. Un estratto porta il suo segno (`_ridotta`), così nessuno
  lo scambia per il testo.

Le righe restano al loro posto:
[Una lista che si rilegge da sola](una-lista-che-si-rilegge-da-sola-aggiorna-le-righe-al-loro-posto.md).

## Il caso

Feedback #3413: la Gestione con circa 6.000 segnalazioni. Misure e tetti in
`tests/manage-seimila.spec.mjs`, che le stampa nella riga «[misura #3413]».
