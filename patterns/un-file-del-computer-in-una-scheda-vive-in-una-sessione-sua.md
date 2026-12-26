# Un file del computer in una scheda vive in una sessione sua

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Un file locale si apre in una sessione `file-del-computer:<n>` tutta sua. Lì Filo serve da sé ogni richiesta
`file:`: passa solo la cartella concessa a quella scheda, con una CSP senza rete. La pagina mostra immagini e script
accanto ma non ne legge il contenuto. Per il main è un sito, con gli stessi cancelli. La provenienza la giudica chi apre,
prima di `openTab(…, { fileDelComputer: true })`.

**Perché.** Con le impostazioni di Electron una pagina locale legge ogni file dell'utente e lo spedisce in rete.

**Quando.** Si apre, si salva o si ricarica un file del disco in una scheda.
