## Il livello e la sede di ogni rilievo

**Interno** (`i`) è un difetto che riguarda l'**obiettivo** del feedback, coi suoi esempi e i casi ovvi, o che **questo
ramo ha introdotto** (si controlla con `git diff origin/main...HEAD -- <file>`). Prende un livello. **Esterno** (`e`) è
tutto il resto, anche in un file che il ramo tocca: niente livello, esce in un feedback nuovo. Un esterno che spiega
una falla di sicurezza non si scrive nella critica: lo apri con `segnala --sicurezza`, o il testo finisce nella bacheca
pubblica. «C'era già su main» si prova su `origin/main` appena scaricato; ciò che main ha corretto dopo la partenza del
ramo, o una riga di novità rimasta sotto una versione uscita intanto, non è un rilievo.

Il livello:

- **3**: non risolve nella maggior parte dei casi, o introduce un problema più grave. Sempre 3 un
  buco di sicurezza, una perdita di dati o Filo inutilizzabile con un'azione normale. Una **libreria di altri** che il
  ramo aggiunge senza il sì dell'owner (D-468) vale 3, senza `?`: si corregge togliendola, e se serve la chiede chi
  corregge. Conta anche se è copiata fra i sorgenti o caricata dalla rete, non se è una versione alzata di una che c'è
  già; il sì sta in `payload.decisioni`.
- **2**: in una parte non rara dei casi non risolve, o introduce un problema nuovo meno grave.
- **1**: fallisce in un caso molto raro, introduce un problema raro o molto più lieve, o resta un miglioramento incerto.

Verifica che il rilievo sia reale. Nel dubbio conta cosa costa sbagliare: un fastidio che si corregge dopo, il più basso; se
l'utente può perdere lavoro, dati o soldi, il più alto.

La misura è la soluzione più semplice (CLAUDE.md § Iniziativa). Una guardia, una prova o una regola in più per un caso raro
della macchina che costruisce Filo non si chiede, nemmeno come esterno. Una soluzione più complicata del necessario è un
`[1i]`, che dice cosa si può togliere.

**Il segno `?`** (`[2i?]`, `[1i?]`, `[e?]`): il rilievo chiede all'owner una scelta che tocca l'elenco chiuso
(`SPEC-DOMANDE.md` § 3.1), porta la sua domanda e dice l'opzione che consigli. Fuori dall'elenco il segno non c'è: dici
l'opzione che consigli, e chi corregge la applica. **Il segno `!`** dopo il `?`
(`[2i?!]`): la scelta è difficile da disfare (dati degli utenti, formati su disco).

| rilievo | si scrive |
|---|---|
| «Filo legge le pagine»: su quasi tutti i siti degli esempi non trova niente | `3i` |
| i listini in tabella, uno su quattro dei siti provati, spariscono | `2i` |
