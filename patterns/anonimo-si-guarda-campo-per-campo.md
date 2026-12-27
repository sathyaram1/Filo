# Anonimo si guarda campo per campo, non a colpo d'occhio

[← Tutti i pattern](../PATTERNS.md)

**Regola.** «Dice chi è stato?» si chiede a ogni campo che esce. Quello che viene dalla pagina, dall'indirizzo,
dall'utente o da un modello si ripulisce, con una pulizia sola per tutti i campi (`src/shared/pathsSafety.js`).

- Di un indirizzo si tiene la sezione e si toglie l'identità.
- Un nome scritto a lettere lo riconosce solo un modello, non un'espressione regolare.
- Un campo che non si può riscrivere, come il nome del sito usato come percorso, si rifiuta.
- Cosa viene pubblicato lo dice il testo che l'utente legge quando sceglie.

**Perché.** Il campo che nessuno ha guardato è quello che porta il nome.

**Quando.** Un documento diventa pubblico o passa a un altro utente.
