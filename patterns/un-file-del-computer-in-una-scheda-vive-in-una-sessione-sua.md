# Un file del computer in una scheda vive in una sessione sua

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Un file locale si apre nella sessione della sua cartella, `persist:file-del-computer-<impronta>`. Lì Filo serve
da sé ogni richiesta `file:`: passa solo quella cartella, con una CSP senza rete. La pagina mostra immagini e script
accanto ma non ne legge il contenuto. Per il main è un sito, con gli stessi cancelli. La provenienza la giudica chi apre,
prima di `openTab(…, { fileDelComputer: true })`.

Quello che la pagina salva per sé resta fra un'apertura e l'altra, comune alle pagine della cartella. Dove la cartella non
si concede (la casa, la radice di un disco) la memoria è del file solo. In incognito sta nella finestra e muore con lei.
IndexedDB lo tiene Chromium; `localStorage` e `sessionStorage`, che il fusibile spento nega, `memoriaPagineLocali.js`.

**Perché.** Con le impostazioni di Electron una pagina locale legge ogni file dell'utente e lo spedisce in rete.

**Quando.** Si apre, si salva o si ricarica un file del disco in una scheda.
