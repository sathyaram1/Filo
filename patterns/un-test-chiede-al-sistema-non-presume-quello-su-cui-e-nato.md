# Un test chiede al sistema, non presume quello su cui è nato

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Quando l'esito dipende dal sistema, la prova lo chiede al sistema.

- Cartelle: `cartellaTemporanea()` e `togliCartella`. Un percorso usato come chiave ha le barre normali; un import passa da
  `pathToFileURL(…).href`.
- Tempo del codice provato: orologio finto (`tests/helpers/orologio.mjs`). Un processo vero si aspetta con `aspettaChe`,
  mai «entro N secondi».
- Il ramo di un altro sistema si prova dichiarando la piattaforma, non presumendola.
- Si aspetta il valore salvato, non la scritta «Salvato» né un `change` nato dal fuoco.

**Perché.** Routine, PC dell'owner (Windows, schermo al 125%, spazio nel nome utente) e GitHub danno risposte diverse, e il
rosso esce settimane dopo.

**Quando.** Si scrive una prova che tocca disco, processi, tempo, fuoco o misure.
