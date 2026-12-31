# Il lettore video è la scheda del video, vestita

[← Tutti i pattern](../PATTERNS-SICUREZZA.md)

**Regola.** Un lettore di Filo per un file non è una pagina `filo://` che lo carica: la scheda resta all'indirizzo vero e
il content script veste il documento che Chromium fa per quel file (`document.contentType`).

- Così chat, cronologia, riapertura, «Apri con» e link ci arrivano da soli, senza una strada in più per ognuno.
- Lo strato è un'ombra chiusa e i gesti contano solo se veri (`UI.veroONostro`): il documento può venire dal web.
- Su un video del web l'utente non scrive nel lettore: la pagina che l'ha aperto con `window.open`, se è dello stesso sito,
  ne ha in mano il documento e con `execCommand` legge e cambia anche il testo dell'ombra chiusa. «Chiedi a Filo» lì è un
  tasto che apre la chat accanto, e il main rifiuta un testo che arriva da quel documento.
- Il main accetta un'operazione solo dalla scheda che ha aperto quel video, e lavora sul percorso che ha visto lui: dal
  lettore arrivano numeri e nomi da un elenco, mai un percorso.
- ffmpeg riconosce un file dal contenuto, non dal nome: davanti a ogni `-i` va `SOLO_IL_FILE` (`videoModifiche.js`). Senza,
  un elenco chiamato `.avi` gli fa aprire i file che nomina, anche su un altro computer. Contenitori e codec ammessi stanno
  lì: un tipo di video nuovo si aggiunge col suo campione in `tests/unit/videoCodec.test.mjs`.
- Il nome del video lo sceglie chi l'ha fatto: nell'esito di un comando dato in chat non entra.
- Uno strumento sta una volta nel catalogo dei pannelli (`src/shared/pannelliApp.js`, voce `video`), col nome che colonna,
  «+», menu e chat mostrano; l'icona e il tasto sono in `src/shared/lettoreVideo.js`.
- La colonna di icone è quella di ogni lettore di Filo (`src/shared/colonnaStrumenti.js`): dentro un'ombra chiusa le si
  passano `radice`, `vale` e `memoria`, perché da un documento del web la disposizione passa dal lettore, non dal pannello.

**Perché.** Con una pagina a sé ogni strada verso il file andava rifatta, e un sito poteva farle aprire un file qualunque.

**Quando.** Si aggiunge uno strumento al lettore video, o si fa il lettore di un altro tipo di file.
