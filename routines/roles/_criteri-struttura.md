- **Un conto, un posto.** Una regola che il lavoro aggiunge o cambia (calcolo, soglia, elenco, formato) vive in un punto
  solo e gli altri la chiamano. La copia che resta indietro di solito sta fuori dal diff: si cerca nel codice.
- **Prove che bastano, e nessuna di troppo.** Un comportamento cambiato il cui guasto passa la domanda di
  `patterns/una-prova-resta-solo-se-ferma-un-guasto-che-conta.md` ha una prova che ne asserisce il successo, rossa senza
  il lavoro, sul codice che l'app usa davvero. Gli altri vanno bene senza, e una prova nuova che viola quel file è un
  rilievo. Le conta `node scripts/conta-prove.mjs` (`--base <commit>`, `--server <clone>`).
