# Un potere che legge testo di altri si dichiara prima di leggere

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Prima di leggere il primo testo scritto da altri, la richiesta dichiara le uscite che le servono
(`filo_su_di_se(dichiara)`). Dopo la lettura partono da sé solo quelle; le altre chiedono all'utente. Leggere e proporre
restano liberi.

- Chi dichiara non ha davanti testo di altri (`src/main/services/famiglieChieste.js`).
- La domanda di una famiglia (`src/shared/domandeTurno.js`) nomina le cose su cui agiscono i suoi strumenti, coi casi in
  `scripts/lib/casi-domande-turno.json`: se ne tace una, agirci chiede un OK di troppo (#3204).
- Un dato dell'utente dentro un indirizzo o una ricerca conta come uscita.
- Vale anche per l'Aiuto, che non passa dal giro della chat.

**Perché.** Un modello si può convincere: la difesa è il motore che non lascia partire ciò che la richiesta non
prevedeva.

**Quando.** Si aggiunge uno strumento che legge o che manda fuori. Controllo: `tests/unit/perimetroUscite.test.mjs`.
