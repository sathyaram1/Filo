# Il gusto che costa poco si mette in prova

[← Tutti i pattern](../PATTERNS.md)

Un dubbio di estetica, disposizione o movimento in cui le due forme costano poco
e possono convivere non diventa una domanda all'owner. Le costruisci tutte e due
come impostazione, scegli la partenza, aggiungi la prova a `src/shared/prove.js`
(la sezione «In prova» delle Preferenze la mostra a tutti) e lo scrivi nel report
in una riga.

Restano domande i dubbi sui dati dell'utente, sulla sicurezza, sulla direzione del
prodotto, e i casi in cui la seconda forma costa quasi quanto il lavoro.

Al massimo due prove per pacchetto: oltre, è il design a non essere chiaro, e si
chiede. Il tetto lo conta la sentinella dell'elenco.

## Perché

Certe scelte di gusto l'owner non sa giudicarle senza usarle (#3073). Chiederle
prima le accumula fra le domande; costruirle tutte e due e lasciarle «in prova»
le fa decidere usandole. L'elenco unico serve a non dimenticarle: la sezione
pubblica le mostra, e il manutentore nel recap conta quelle aperte e quelle
ferme da più di tre settimane (`node scripts/prove-aperte.mjs`).

## Dove vive

- elenco e regole delle prove: `src/shared/prove.js`, sentinella
  `tests/unit/prove.test.mjs`;
- la sezione: `src/pages/preferences/preferences-in-prova.js`;
- la regola nelle istruzioni: CLAUDE.md § Iniziativa, «Gusto che si prova», e i
  ruoli delle routine che parlano di trade-off vero.
