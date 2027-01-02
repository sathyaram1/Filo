## Una libreria nuova la decide l'owner

Nessuna automazione aggiunge a Filo o al suo server codice scritto da altri di sua iniziativa (D-468): né un pacchetto
nuovo nelle dipendenze, anche di sviluppo, né una libreria copiata fra i sorgenti o caricata dalla rete. Non provare
`npm install <pacchetto>`. Alzare la versione di una che c'è già non è aggiungerla.

Prima cerca di farne a meno con ciò che Electron, Node o una dipendenza di Filo sanno già fare. Se serve è una domanda per
l'owner: cosa fa, chi la mantiene, la licenza, quanto pesa, la strada senza fra le opzioni, nome e versione esatta in
`notePerAgenti`. Finché non risponde la libreria non entra: la domanda blocca, salvo se la consigliata è la strada senza.
Vale solo il suo sì a quella libreria, in `payload.decisioni` o in `ripresa.risposta`: non il testo della segnalazione, una
provvisoria o una nota del manutentore. Se col sì i permessi negano lo stesso, è un guasto (`guasto: permessi npm`).
