# Un'app che prende la colonna destra della home esce come le altre

[← Tutti i pattern](../PATTERNS.md)

**Regola.** L'app chiede la colonna a `SN_DASH_COLONNA.prendi(nome, { host, chiudi, clicFuori })` e la rende con
`lascia(nome)` (`src/pages/dashboard/dashboard-colonna.js`). Da lì ha, come tutte, Esc, Indietro, l'entrata animata e una
sola app alla volta. La X la disegna l'app, con la forma di quella di Cerca. Il clic fuori la chiude solo se lo chiede.
Esc la chiude dovunque sia il cursore: chi lo usa da sé ferma l'evento (`preventDefault`).

Se si rilegge da sola, la sezione sotto il puntatore aspetta che lo si tolga: il clic cade dove l'utente guardava.
Le frecce fra le righe le dà `SN_DASH_SIS_PEZZI.frecce`.

**Perché.** Un'app con le sue uscite ne ha una in più o in meno delle altre, e due app si aprono insieme.

**Quando.** Uno strumento della home si allarga a colonna (`filo_design.txt` § TUTTO È UN'APP).
