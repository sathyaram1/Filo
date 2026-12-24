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
