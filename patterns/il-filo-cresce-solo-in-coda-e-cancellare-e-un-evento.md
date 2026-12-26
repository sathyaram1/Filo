# Il filo cresce solo in coda, e cancellare è un evento

[← Tutti i pattern](../PATTERNS.md)

**Regola.** La linea del tempo (chat, pagine visitate, cambi, accaduti) è un file suo, scritto solo in coda e solo da
`src/main/services/ilFilo.js`. Una cancellazione è una riga in coda; subito dopo il file si riscrive senza le righe che
copre e con le altre identiche. Dall'incognito non arriva niente su disco. Le chat delle altre app entrano come una riga
sola, mai con lo scambio.

**Perché.** Riscrivere tutto a ogni messaggio costa sempre di più col passare degli anni, e un arresto improvviso perde
l'ultimo pezzo.

**Quando.** Si aggiunge un tipo di evento, una lettura del filo o un modo di cancellare.
