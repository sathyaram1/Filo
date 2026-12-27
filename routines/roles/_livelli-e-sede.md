## Il livello e la sede di ogni rilievo

**Interno** (`i`) è un difetto che riguarda l'**obiettivo** del feedback, coi suoi esempi e i casi ovvi, o che **questo
ramo ha introdotto** (si controlla con `git diff origin/main...HEAD -- <file>`). Prende un livello. **Esterno** (`e`) è
tutto il resto, anche in un file che il ramo tocca: niente livello, esce in un feedback nuovo. «C'era già su main» si
prova su `origin/main` appena scaricato; ciò che main ha corretto dopo la partenza del ramo, o una riga di novità rimasta
sotto una versione uscita intanto, non è un rilievo.

Il livello misura la modifica sul suo obiettivo:

- **3**: non risolve nella maggior parte dei casi, o introduce un problema più grave di quello che risolve. Sempre 3 un
  buco di sicurezza, una perdita di dati o Filo inutilizzabile con un'azione normale.
- **2**: risolve in meno dell'80% dei casi, o introduce un problema nuovo meno grave dell'originale.
- **1**: fallisce in un caso molto raro, introduce un problema raro o molto più lieve, o resta un miglioramento incerto
  (con pro e contro).

Verifica che il rilievo sia reale. Fra due livelli vale il più basso.

La misura è la soluzione più semplice (CLAUDE.md § Iniziativa). Una guardia, una prova o una regola in più per un caso raro
della macchina che costruisce Filo non si chiede, nemmeno come esterno. Una soluzione più complicata del necessario è un
`[1i]`, che dice cosa si può togliere.

**Il segno `?`** (`[2i?]`, `[1i?]`, `[e?]`): il rilievo chiede all'owner una scelta che non si misura, porta la sua
domanda e dice l'opzione che consigli. Un difetto o un trade-off di costo non lo portano. **Il segno `!`** dopo il `?`
(`[2i?!]`): la scelta è difficile da disfare (dati degli utenti, formati su disco).

| rilievo | si scrive |
|---|---|
| «Filo legge le pagine»: su quasi tutti i siti degli esempi non trova niente | `3i` |
| i listini in tabella, uno su quattro dei siti provati, spariscono | `2i` |
| una pagina col testo scritto al contrario non si legge | `1i` |
| gli allarmi salvati prendono una forma che le versioni vecchie non rileggono: tenerla? | `2i?!` |
| nella pagina che il ramo tocca un'etichetta è tagliata, e lo era già su main | `e` |
