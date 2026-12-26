# Azioni di Filo: livello di sicurezza statico nel registro, mai deciso dall'LLM

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Ogni azione sta in `src/shared/actionLevels.js` con costo, campo e `describe()`. Se legge dichiara la
`fonte`, se manda fuori dichiara l'`uscita`.

- Il livello guarda l'effetto, non il nome del comando o del flag. Una parola nel testo può alzarlo, mai abbassarlo.
- La conferma mostra il testo intero, dice il rischio e il contesto che nel comando non si legge, e nessun bottone è già
  scelto. Usa `SN_CONFIRM_UI`, mai `window.confirm`.
- L'esito, anche quello che arriva dopo la conferma, torna al modello e si vede nel diario.

**Perché.** Un modello ingannato da una pagina si darebbe da solo il permesso.

**Quando.** Si aggiunge o si cambia un'azione, un'impostazione che il modello può scrivere o un comando.
