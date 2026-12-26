# Leggere in blocco i file dell'utente: il cloud resta nel cloud

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Chi legge da sé tanti file non apre quelli che stanno solo nel cloud (`soloNelCloud` in
`src/main/services/documentiIndice.js`). Su Mac non tocca Documenti, Scrivania e Download prima che l'utente chieda
qualcosa che li riguarda. Della Libreria legge solo iCloud Drive e le cartelle di Dropbox, OneDrive e Google Drive
(`aperteDentro`), il resto solo se l'utente lo chiede. Una cartella chiesta una volta resta nell'indice, o la richiesta
dopo rilegge tutto.

**Perché.** Aprire un segnaposto di OneDrive o iCloud lo scarica, a gigabyte; su Mac compare una richiesta di permesso
che nessuno ha provocato.

**Quando.** Si scrive un indice, un'anteprima o un giro in sottofondo sui file del computer.
