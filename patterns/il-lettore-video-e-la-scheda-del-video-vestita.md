# Il lettore video è la scheda del video, vestita

[← Tutti i pattern](../PATTERNS-SICUREZZA.md)

**Regola.** Un lettore di Filo per un file non è una pagina `filo://` che lo carica: la scheda resta all'indirizzo vero e
il content script veste il documento che Chromium fa per quel file (`document.contentType`).

- Così chat, cronologia, riapertura, «Apri con» e link ci arrivano da soli, senza una strada in più per ognuno.
- Lo strato è un'ombra chiusa e i gesti contano solo se veri (`UI.veroONostro`): il documento può venire dal web.
- Il main accetta un'operazione solo dalla scheda che ha aperto quel video, e lavora sul percorso che ha visto lui: dal
  lettore arrivano numeri e nomi da un elenco, mai un percorso.
- ffmpeg riconosce un file dal contenuto, non dal nome: davanti a ogni `-i` va `SOLO_IL_FILE` (`videoModifiche.js`). Senza,
  un elenco chiamato `.avi` gli fa aprire i file che nomina, anche su un altro computer.
- Il nome del video lo sceglie chi l'ha fatto: nell'esito di un comando dato in chat non entra.
- Uno strumento ha un nome solo in `src/shared/lettoreVideo.js`: icona, tasto, menu e chat chiamano quello.

**Perché.** Con una pagina a sé ogni strada verso il file andava rifatta, e un sito poteva farle aprire un file qualunque.

**Quando.** Si aggiunge uno strumento al lettore video, o si fa il lettore di un altro tipo di file.
