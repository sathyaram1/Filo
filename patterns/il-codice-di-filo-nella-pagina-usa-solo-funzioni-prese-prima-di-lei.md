# Il codice di Filo nella pagina usa solo funzioni prese prima di lei

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Il codice che gira nel mondo della pagina prende ogni funzione nativa all'avvio, prima degli script del sito,
e la chiama con `Reflect.apply`, preso anche lui all'avvio: `R(mapGet, m, [k])`, mai `m.get(k)`. I getter si prendono dai
descrittori. Gli oggetti passati a un nativo nascono senza prototipo. I worker non hanno preload: li prepara il main.

**Perché.** Il sito può riscrivere qualunque prototipo: riconosce Filo dalle chiamate in più, o spegne una protezione.

**Quando.** Si tocca la guardia anti-fingerprint, la sonda del menu del sito o un altro script iniettato nel mondo della
pagina.
