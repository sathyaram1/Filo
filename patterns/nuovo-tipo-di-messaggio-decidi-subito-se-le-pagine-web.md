# Nuovo tipo di messaggio: decidi SUBITO se le pagine web possono chiamarlo

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Da un sito passano solo le domande in `DOMANDE_WEB` e i canali in `CANALI_WEB`
(`src/main/services/impostazioniPerOrigine.js`), ognuna col suo confine: scheda in vista, gesto recente, solo i dati del
sito che chiede. Un canale nuovo di `ipc.js` passa da `handle` o `ascolta`. L'origine si controlla nel main, prima
dell'identità, e si legge dal frame, mai dal messaggio. Filo è la vista, non l'indirizzo: una pagina `filo://` in una
scheda del web non lo è.

**Perché.** `filo:message` è uno solo: un gestore senza confine è aperto a ogni sito visitato.

**Quando.** Si aggiunge un messaggio, un canale o una risposta con dati in più. Controllo:
`tests/unit/domandeDaiSiti.test.mjs`.
