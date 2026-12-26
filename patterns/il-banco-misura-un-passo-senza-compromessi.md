# Il banco misura un passo senza compromessi

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Un lavoro sulle prestazioni si misura con `npm run banco -- --contro origin/main [scenario …]`. Il passo
vale se nessun numero peggiora oltre il rumore e almeno uno migliora: uscita 0. Con 3 è un compromesso, per esempio più
veloce ma con più memoria: decide chi lavora, coi numeri, e lo scrive nel report. Gli scenari stanno in
`tests/banco/scenari.json`; un conteggio esatto che cambia fra due corse dello stesso commit è uno scenario da
correggere.

**Perché.** A occhio un guadagno di tempo nasconde quello che costa altrove.

**Quando.** Si vuole rendere Filo più veloce o più leggero. La corsa dura decine di minuti: in sottofondo.
