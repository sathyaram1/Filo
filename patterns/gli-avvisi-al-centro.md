# Gli avvisi al centro dello schermo

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Un simbolo che compare per un attimo al centro dello schermo, sopra qualunque programma, e sparisce da solo:
non prende il fuoco, i clic ci passano attraverso, non si chiude. È il modo principale di dare una notizia (la batteria
cala, la rete è caduta, le cuffie sono collegate).

Si usa solo se l'utente non deve fare niente e se perderlo non costa nulla (`filo_design.txt` § AVVISI AL CENTRO). Sveglie,
timer, errori, conferme e ogni avviso con un pulsante restano com'erano.

**Quando.** Una notizia nuova entra con un simbolo e al massimo una riga, il suo interruttore in Preferenze accanto agli
altri, e si ricontrolla prima di uscire: se non è più vera non esce. Regole in `src/shared/avvisiCentro.js`, letture in
`src/main/services/avvisiCentro.js`, finestra in `src/main/avvisoCentro.js`.
