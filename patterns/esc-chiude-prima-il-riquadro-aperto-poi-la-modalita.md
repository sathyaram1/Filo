# Esc chiude prima il riquadro aperto, poi la modalità

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Un Esc che il main intercetta per uscire da una modalità, come lo schermo intero, resta in attesa finché la
pagina non ha finito col tasto. L'uscita parte solo se nessun riquadro si è chiuso. Lo si vede da fuori: un pezzo
segnato con `SN_FILO_UI.mark()` è sparito o, su una pagina di Filo, la pagina si è alleggerita. Un tetto di Esc
trattenuti impedisce di restare chiusi dentro.

**Perché.** Un elenco di riquadri da avvisare ne dimentica sempre uno, e l'Esc spegne lo schermo intero lasciandolo
aperto.

**Quando.** Si aggiunge un riquadro disegnato da Filo (su un sito passa da `mark()`) o una modalità da cui si esce con Esc.
