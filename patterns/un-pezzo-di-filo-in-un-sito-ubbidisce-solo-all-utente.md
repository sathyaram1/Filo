# Un pezzo di Filo dentro un sito ubbidisce solo all'utente

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Appunti, password, microfono e invii che spendono stanno in una vista sopra la scheda, mai nel documento del
sito. Ciò che resta nel documento reagisce solo a eventi `isTrusted` (`SN_FILO_UI.gestoVero`) e tiene il testo in uno
shadow root chiuso. Solo chiudere resta aperto ai finti: al sito non dà niente.

- Una bozza resta al sito dov'è nata, e lo decide il main.
- Il correttore controlla solo il testo scritto dall'utente, non quello messo dal sito.
- Gli appunti di sistema li legge il main, solo per lo strato del menu.

**Perché.** Il mondo isolato separa gli oggetti JavaScript, non il DOM: il sito preme, copre e legge i nodi di Filo.

**Quando.** Un content script disegna o ascolta qualcosa in una pagina web.
