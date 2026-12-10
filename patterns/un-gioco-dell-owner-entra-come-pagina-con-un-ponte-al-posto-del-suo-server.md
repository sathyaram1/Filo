# Un gioco dell'owner entra come pagina, con un ponte al posto del suo server

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Un gioco dell'owner (Scacchissimi, #1378; poi Organum) entra in `giochi/<gioco>/` come copia del suo repo,
servito come `filo://<gioco>/` (l'elenco `SERVITI` in `src/main/giochi.js`, che il protocollo legge), con il minimo di
modifiche: niente Vite (`import.meta.env`, `import.meta.glob`), niente script inline (la CSP delle pagine `filo://` li
blocca), caratteri e video dentro il pacchetto, e accesso e partite online tolti dall'HTML (una voce che non può
funzionare non compare). Audio e video `filo://` li serve a pezzi (`src/main/services/rispostaAPezzi.js`): senza, un
video non si sposta (#1378.1).
Il suo server (Firebase) non c'è: lo sostituisce un modulo ponte della pagina (`js/filo.js`) che offre la stessa forma
che il gioco già usa, e la manda al main.

## Perché fuori da `src/`

Il codice del gioco ha le sue regole (commenti lunghi, il corsivo e le animazioni del suo foglio, un'intestazione
per file che non c'è): le sentinelle di Filo su `src/` lo costringerebbero a riscriverlo, e la copia si
allontanerebbe dal repo del gioco. Fuori da `src/` un aggiornamento resta una copia, più i pochi file toccati
(l'HTML, `js/filo.js`, `js/constants.js`, `js/menu-llm.js`, `js/engine-registry.js`, `js/tutorial.js`).
I pezzi di Filo (il cancello, l'elenco dei modelli, le stime, la carta, il menu) stanno in `src/` con le regole di
Filo. `package.json` → `build.files` porta `giochi/**/*` nel pacchetto.

## Il caso

Scacchissimi viveva su Vite e su un progetto Firebase: le chiamate ai modelli passavano da una Cloud Function
`callLLM` verso OpenRouter, con l'accesso anonimo davanti e un elenco di modelli scritto nel codice. In Filo la
chiamata passa dal cancello, con la politica sui modelli e i crediti di chi gioca, e i modelli sono quelli di Filo:
un modello scritto nel codice non lo cambierebbe né l'utente né l'owner.

## Come è fatto

- `js/filo.js` mette su `window.firebaseFunctions` un `httpsCallable('callLLM')` che manda `MSG.SCACCHISSIMI_CHIEDI`.
  `game.js` e `ui.js` restano quasi identici a quelli del gioco.
- Il menu dei modelli del gioco mostra il registro di Filo (`MSG.SCACCHISSIMI_STATO`, con le regole della Chat pura
  giudicate per la funzione «Scacchissimi»): per primo quello di partenza, cioè il modello della funzione, o della
  chat se è vuota o non può partire (`funzioneDiPartenza` in `chatPura.js`, la stessa regola per la chat d'aiuto).
  Il modello scelto passa dagli stessi cancelli della Chat pura (`modelloScelto` in `chiamateModello.js`). Il main
  accetta solo la pagina del gioco.
- Senza rete, senza crediti o dopo un errore che non passa da solo (402, nessuna chiave) la sfida ai modelli si
  spegne col motivo: nel menu una riga lo dice (con la via per i Crediti o i Modelli quando serve), in partita il
  Nero lo muove l'AI del gioco e la chat lo dice una volta. Un modello tolto da Filo a partita iniziata spegne lui
  solo. Il resto del gioco non cambia.
- Accanto a ogni modello: il costo di una mossa dal listino di Filo (`SN_STIMA_COSTO`, funzione «mossa») e il tempo
  medio misurato sulle partite di chi gioca, un trattino finché non c'è.
- Il gioco tiene la sua partita in `localStorage` dell'origine `filo://scacchissimi`: chiusa la scheda, riaprendo
  il gioco la riprende. La home quel `localStorage` non lo vede: il ponte segue la chiave del salvataggio e manda al
  main un riassunto (`MSG.SCACCHISSIMI_PARTITA`: contro chi, quanti turni), che la carta mostra con «Riprendi».
  L'incognito non lascia traccia.

## Per il prossimo gioco

Stessa forma: cartella in `giochi/` e il suo nome in `SERVITI` (`src/main/giochi.js`), ponte al posto del server, una
carta in `CARTE` (`src/shared/carteHome.js`) col costruttore in `dashboard-carte.js` che dice la partita da riprendere,
una voce nel menu App
(`src/renderer/shell.js`, icona in `src/shared/icons.js` e nella copia di `src/main/popup-menu.js`), la capacità
con il suo strumento, e lo spec che apre il gioco dalla home e lo gioca (`tests/scacchissimi.spec.mjs`). Se il gioco
chiama modelli, una funzione sua nel registro (`modelUsage.js`) e i modelli di Filo, mai un elenco scritto nel codice.
