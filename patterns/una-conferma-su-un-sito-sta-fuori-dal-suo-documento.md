# Una conferma su un sito sta fuori dal suo documento

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Chi chiede un sì chiama `SN_CONFIRM_UI`; su un sito la domanda la disegna il main in una vista sopra la scheda
(`src/main/confermeSopraPagina.js`).

- Si vede solo sulla scheda che l'ha fatta, vale dopo mezzo secondo, e una pagina che cambia equivale a un Annulla.
- Un documento o l'email proposti a un sito li mostra il main; partono solo quando l'utente li sceglie, e l'email va
  solo a quel frame. Alla pagina e al modello non arrivano percorsi.
- La proposta dell'email compare solo nel campo che l'utente ha cliccato e vede.

**Perché.** Il sito rende trasparente il popup e ne disegna uno finto: l'utente conferma altro.

**Quando.** Una funzione chiede un consenso, o porge un dato dell'utente, su una pagina web.
