# I poteri di amministratore hanno un elenco chiuso

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Ciò che gira da amministratore (`src/main/services/salute/poteriScript.js`) porta i suoi passi già scritti prima
della richiesta di Windows. Dopo, Filo può solo dire «fai il passo con questo id».

- Un tipo nuovo entra in `passo()`, con ogni campo controllato lì: mai un comando, un percorso o un indirizzo da fuori.
- Percorsi chiesti a Windows, non all'ambiente: quello lo scrive qualunque programma dell'utente. Lo stesso vale
  per i comandi: `PATH` e `PSModulePath` si riducono alle cartelle di sistema prima del primo comando di PowerShell, e di
  nuovo dopo aver aperto un filo.
- Un file scaricato si controlla e si lancia da una cartella dove scrive solo l'amministratore.
- Ogni passo ha un massimo. Chi sta ancora installando si lascia finire, e non ne parte un altro.
- «Fatto» lo dice lo stato riletto. Anche prima di cambiare un driver o il BIOS si rilegge: se non è più quello della
  proposta, ci si ferma.
- Un dato che Windows non sa dare (255 della batteria) vale un no, come due versioni che non si confrontano.

**Perché.** Un errore qui lo paga tutto il computer.

**Quando.** Si aggiunge qualcosa che chiede il permesso di Windows.
