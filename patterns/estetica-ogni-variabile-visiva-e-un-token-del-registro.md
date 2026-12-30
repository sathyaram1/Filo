# Estetica: ogni variabile visiva è un token del registro, mai un valore sparso

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Colori, misure e font si prendono dalle variabili `--sn-*`; una manopola nuova si aggiunge a
`src/shared/themeTokens.js` e a `src/styles/theme.css`.

- Le durate sono `calc(<durata> * var(--sn-motion, 1))`; in JS `SN_THEME_TOKENS.motionMs()`.
- L'alfa di un'ombra si moltiplica per `var(--sn-ombra, 1)`.
- Una vista che non carica `theme.css` riceve le variabili dalla shell (`VAR_BARRA`, `VAR_TEMA`): una nuova va aggiunta lì.
- Ogni valore scritto dall'utente passa da `validate`: finisce in uno `<style>` anche nei siti.

**Perché.** Un valore scritto a mano non si può personalizzare, né dalle Preferenze né chiedendo a Filo.

**Quando.** Si scrive CSS o un'animazione.
