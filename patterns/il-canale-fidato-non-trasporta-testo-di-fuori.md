# Il canale fidato non trasporta testo di fuori

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Le note di Filo al modello si scrivono solo con parole di Filo. Tutto ciò che viene da fuori (pagina, web,
file, uscita di un comando, titoli, etichette, un altro utente) viaggia a parte, imbustato da `SN_ESTERNO` e dichiarato
come dati.

- Nessuna busta scritta a mano. Se il modulo manca ci si ferma con un errore, non si prosegue senza.
- Vale per ogni agente e per ogni strada gemella, anche per il modello che fa da guardia.
- La busta non riscrive il contenuto: la pulizia tocca solo ciò che forgia la struttura.
- Un testo che un utente scrive e un altro riceve passa prima da una funzione del server che lo ripulisce.

**Perché.** Quattro parole di un'etichetta nella voce di Filo sono già un ordine.

**Quando.** Si compone un prompt o un messaggio al modello.
