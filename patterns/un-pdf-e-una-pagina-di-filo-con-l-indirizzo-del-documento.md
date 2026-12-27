# Un PDF è una pagina di Filo con l'indirizzo del documento

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Il lettore è `filo://pdf/`, ma `tab.url` resta quello del documento (`file:` o `https:`), come per la pagina
d'errore. `tab.isInternal` è vero: chi vuole le schede dei siti (salvare, contare, elencare, cambiare paese) chiede
`eSito(tab)` o `nonDiFilo(tab)` a `src/main/services/lettorePdf.js`, mai la regola riscritta; `originale(url)` traduce
l'indirizzo interno, che si compone e si riconosce solo con `SN_DOC_PDF`. Il documento lo serve solo il protocollo, con
la chiave data alla pagina: mai un percorso nell'indirizzo. Un PDF del web si scarica una volta sola, nella richiesta
della scheda; uno creato dalla pagina (`blob:`, `data:`) si prende appena parte, prima che la pagina lo liberi, e come la
risposta a un modulo non si riscarica. In Privacy massima la scheda del PDF conta ancora come scheda del suo sito
(`sitoDelPdf`). Dove resta il visore del browser (un riquadro, il lettore spento) il menu è quello di Filo, con una voce
in più: mai un secondo menu accanto. La frase di «p. 12» la scrive un modello: resta a Filo, all'indirizzo di un sito non si attacca.

**Perché.** Con l'indirizzo interno si perdono barra, cronologia, condivisione e riapertura; una seconda richiesta perde
i PDF dati una volta o solo a chi è entrato.

**Quando.** Si tocca il lettore, un altro lettore di documenti, o un `isInternal`.
