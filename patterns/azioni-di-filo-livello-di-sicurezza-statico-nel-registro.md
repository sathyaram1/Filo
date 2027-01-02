# Azioni di Filo: livello di sicurezza statico nel registro, mai deciso dall'LLM

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Ogni azione sta nel pezzo della sua area (`src/shared/actionLevels<Area>.js`, uniti da `actionLevels.js`) con
costo da 0 a 4 (`SN_AUTONOMIA.COSTI`) e `describe()`. Se manda fuori dichiara l'`uscita`; se il codice può non riconoscerla,
`ignota`, che la fa rivedere al guardiano. Chi decide se parte è uno solo: la tabella costo per livello, poi
`src/main/services/azioniGuardate.js`. Una superficie non ha regole sue.

- Il guardiano vede le parole dell'utente, l'azione e i `fatti` del registro: mai testo letto da Filo.
- Il codice che un comando lancia lo legge un secondo guardiano (`src/main/services/scriptGuardati.js`), e passa solo se
  passano tutti e due. Il suo motivo lo compone il programma: un pezzo del codice non torna mai alla chat.
- Il livello guarda l'effetto, non il nome del comando o del flag. Una parola nel testo può alzarlo, mai abbassarlo.
- Un comando che cancella vale 4; battuto a mano nella home o nell'Esegui dell'Editor (`ctx.aMano`, che passa solo il
  main) vale 3. Incollato, o senza `daFuori: false` dichiarato dalla pagina, resta 4, e così se fa anche altro da 4.
- La conferma mostra il testo intero, dice il rischio e il contesto che nel comando non si legge, e nessun bottone è già
  scelto. Usa `SN_CONFIRM_UI`, mai `window.confirm`.
- L'esito, anche quello che arriva dopo la conferma, torna al modello e si vede nel diario.

**Perché.** Un modello ingannato da una pagina si darebbe da solo il permesso.

**Quando.** Si aggiunge o si cambia un'azione, un'impostazione che il modello può scrivere o un comando.
