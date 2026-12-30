# Il tasto destro è a icone, e ogni sua azione sta nell'elenco unico

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Una voce nuova entra in `VERBI` (`src/shared/disposizioneIcone.js`) con nome breve, icona, verbo e tasto, e
in `CONTESTI` se è del tasto destro.

- Un verbo, un'icona, un disegno. Lo stesso verbo su più oggetti è un'icona sola, con gli altri nel suo menu.
- Il clic fa quello che dice il nome. Copia è la cosa, Condividi il suo indirizzo.
- Il nome sta nella riga fissa del menu, senza ritardo e senza spostare le icone.
- Scelte alla pari non si nascondono fra le varianti. Un nome o una parola resta scritto (`dato: true`), un
  numero va nel disegno (`posponi5`).
- Un'icona messa a mano resta ferma. L'anteprima disegna sopra la pagina.

**Perché.** Due elenchi danno alla stessa azione due nomi e due disegni.

**Quando.** Si aggiunge una voce a un menu del tasto destro. Controllo: `tests/unit/azioniDelMenu.test.mjs`.
