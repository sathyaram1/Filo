# Un riquadro posato in un punto divide per lo zoom del testo

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Un riquadro che si apre dove l'utente ha cliccato, o accanto a un elemento, si mette con
`SN_PUNTI_FINESTRA.posa()` (`src/shared/puntiFinestra.js`) e si misura con `misura()`. Ciò che ricalca una cosa già sullo
schermo (una cornice, un velo) usa `annulla()`. Mai `left = clientX + 'px'`.

**Perché.** Il testo ingrandito dalle Preferenze è uno `zoom` su `<html>`: un clic e `getBoundingClientRect` danno punti
della finestra, i px dello stile e `offsetWidth` no. Al 150% il riquadro finisce mezza finestra più in là.

**Quando.** Menu, spiegazioni, riquadri a comparsa, segnaposto, trascinamenti; e un `max-height` in `vh`, che si divide
per `var(--sn-zoom, 1)`.
