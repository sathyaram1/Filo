# Un gioco dell'owner entra come pagina, con un ponte al posto del suo server

**Regola.** Un gioco dell'owner (Scacchissimi, #1378; poi Organum) entra in `src/pages/<gioco>/` come copia del suo
repo, con il minimo di modifiche: niente Vite (`import.meta.env`, `import.meta.glob`), niente script inline (la CSP
delle pagine `filo://` li blocca), caratteri e video dentro il pacchetto, e accesso e partite online tolti dall'HTML
(una voce che non può funzionare non compare). Il suo server (Firebase) non c'è: lo sostituisce un modulo ponte della
pagina (`js/filo.js`) che offre la stessa forma che il gioco già usa, e la manda al main.

## Il caso

Scacchissimi viveva su Vite e su un progetto Firebase: le chiamate ai modelli passavano da una Cloud Function
`callLLM` verso OpenRouter, con l'accesso anonimo davanti. In Filo la chiamata deve passare dal cancello, con la
politica sui modelli e i crediti di chi gioca. Riscrivere il gioco perché parlasse con Filo avrebbe allontanato la
copia dal repo del gioco, e ogni aggiornamento sarebbe diventato un lavoro a mano.

## Come è fatto

- `js/filo.js` mette su `window.firebaseFunctions` un `httpsCallable('callLLM')` che manda `MSG.SCACCHISSIMI_CHIEDI`.
  `game.js` e `ui.js` restano quasi identici a quelli del gioco.
- Il main (`src/main/services/handlers/scacchissimi.js`) accetta solo la pagina del gioco e solo i modelli
  dell'elenco del gioco (`src/shared/scacchissimi.js`, l'unico elenco: la pagina lo legge da lì). Il modello scelto
  nel gioco passa dagli stessi cancelli della Chat pura (`modelloScelto` in `chiamateModello.js`).
- Senza rete, senza crediti o dopo un errore che non passa da solo (402, nessuna chiave) la sfida ai modelli si
  spegne col motivo: nel menu dei modelli una riga lo dice (con la via per i Crediti quando serve), in partita il
  Nero lo muove l'AI del gioco e la chat lo dice una volta. Il resto del gioco non cambia.
- Accanto a ogni modello: il costo di una mossa dal listino di Filo (`SN_STIMA_COSTO`, funzione «mossa») e il tempo
  medio misurato sulle partite di chi gioca, un trattino finché non c'è.
- Il gioco tiene la sua partita in `localStorage` dell'origine `filo://scacchissimi`: chiusa la scheda, riaprendo
  il gioco la riprende.

## Per il prossimo gioco

Stessa forma: cartella in `src/pages/`, ponte al posto del server, una carta in `CARTE` (`src/shared/carteHome.js`),
una voce nel menu App (`src/renderer/shell.js`, icona in `src/shared/icons.js` e nella copia di
`src/main/popup-menu.js`), la capacità, e lo spec che apre il gioco dalla home e lo gioca
(`tests/scacchissimi.spec.mjs`). Se il gioco chiama modelli, una funzione sua nel registro (`modelUsage.js`) e i
suoi modelli in un elenco condiviso che il main controlla.
