# Chi rilegge tutto e riscrive tutto mette le scritture in fila

[← Tutti i pattern](../PATTERNS.md)

**Regola.** In un magazzino tenuto in una chiave sola ogni scrittura parte quando la precedente ha finito di salvare;
le letture restano libere. La fila sta dentro il modulo, così chi chiama non può dimenticarla. Una pagina manda la sua
modifica, mai la copia intera che ha in mano. Se chi scrive sta su più computer la fila non basta: serve una
transazione, o una condizione sul server.

**Perché.** Due aggiornamenti insieme leggono la stessa lista e il secondo cancella il primo, senza un errore.

**Quando.** Si aggiorna una lista o un oggetto salvato leggendolo, cambiandolo e riscrivendolo. La prova usa un
magazzino finto con la scrittura lenta.
