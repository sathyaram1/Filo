# Un collegamento dice dove porta

[← Tutti i pattern](../PATTERNS.md)

**Regola.** La scritta di un collegamento che viene da fuori nomina il sito dove si finisce. Si accorcia il percorso, mai
la coda del sito; se il sito è troppo lungo si taglia dalla testa. L'indirizzo si legge con `new URL`, non con una regex,
così sottodomini e credenziali prima della chiocciola non ingannano. La funzione è `SN_FEEDBACK.linkLabel`.

**Perché.** Tagliato dalla coda, `filo.app.aggiornamento.sito-di-un-estraneo` si legge come un indirizzo di Filo.

**Quando.** Filo trasforma in collegamento un indirizzo scritto da altri.
