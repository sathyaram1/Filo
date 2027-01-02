<p align="center"><img src="assets/icons/filo-logo.svg" alt="Il logo di Filo: un bottone cucito con una f" width="120"></p>

# Filo

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/sathyaram1/Filo/badge)](https://scorecard.dev/viewer/?uri=github.com/sathyaram1/Filo)

**Un'app la impari. Filo impara come lo usi.**

> **Filo è in alpha.** Funziona, ma è giovane: qualcosa si romperà e molto
> cambierà in fretta. Si scarica da [filo.red](https://filo.red). Per qualsiasi
> domanda: [hello@filo.red](mailto:hello@filo.red).
>
> Quali protezioni sono già attive e quali in arrivo lo dice
> [`SECURITY.md`](SECURITY.md).

Filo è un modo nuovo di usare il computer, costruito sull'intelligenza
artificiale, soprattutto sui modelli linguistici. L'interazione è pensata da
zero, senza le convenzioni nate da vecchi limiti tecnici e rimaste per
abitudine. Non è chi lo usa a dover imparare Filo. È Filo che impara a
conoscere chi lo usa, e prova a capire cosa vuole prima che lo dica.

- Tutto si ottiene scrivendo cosa si vuole, anche cambiare un'impostazione. I
  pulsanti sono scorciatoie: lo zoom della pagina si può chiedere a Filo o dare
  con un clic, che fa prima.
- Il tasto destro vuol dire «voglio fare qualcosa qui». Cambia secondo
  l'elemento e porta quello che ci si può fare.
- Le icone dei menu si dispongono trascinandole. L'aspetto, dai colori ai font
  alla durata delle animazioni, si cambia nelle impostazioni o chiedendolo a
  Filo.
- Deve reggere l'uso sbagliato, come un telefono regge una caduta. Chi non
  salva mai, non dà un nome ai file o sbaglia una parola su tre non deve
  trovarsi nei guai.

Oggi Filo gira sul computer, su Windows, Mac e Linux: è un browser con l'AI
dentro. Più avanti sarà un sistema solo, condiviso fra computer, telefono e TV.

Le scelte sono spiegate per esteso. I documenti in
[`transparency/`](transparency/) dicono quali modelli usa Filo e perché, cosa
resta sul computer e cosa esce, verso chi, e come si cercano i problemi di
sicurezza. Cosa sa fare oggi lo elenca voce per voce
[`src/shared/capabilities.js`](src/shared/capabilities.js): è la stessa lista
che Filo legge per rispondere a «puoi farlo?».

## Sistemi e aggiornamenti

- **Windows.** Un installatore. Filo scarica la versione nuova e la installa da
  solo: la prossima volta che lo apri, oppure in silenzio quando lo chiudi, a
  scelta nelle Preferenze. «Riavvia e aggiorna» la installa subito.
- **Mac.** Un'immagine disco universale, per Intel e Apple Silicon. Filo non ha
  una firma di Apple, e il Mac non lo lascia aggiornare da solo. Quando c'è una
  versione nuova Filo avvisa, e la si scarica da filo.red per sostituire l'app.
  Dentro l'immagine c'è «Se Filo non si apre», che spiega il primo avvio.
- **Linux.** Un AppImage. Se Filo può riscrivere il proprio file, la versione
  nuova si installa quando lo chiudi, o subito con «Riavvia e aggiorna». Se non
  può, per esempio perché la cartella del file non si può scrivere, Filo lo
  segnala e la versione nuova si scarica a mano da filo.red: prende il posto
  del file vecchio, e al file va ridato il permesso di esecuzione.

Su Windows, e su Linux dove può riscrivere il proprio file, Filo si aggiorna
anche mentre non usi il computer: dopo 10 minuti fermo si chiude, installa la
versione nuova senza mostrare niente e si riapre com'era. Se perderesti
qualcosa, aspetta. I minuti si cambiano nelle Preferenze.

Su Windows e Linux, con «Installa gli aggiornamenti da solo» spento nelle
Preferenze, la versione nuova arriva solo quando premi «Installa».

## Licenza

Il codice di Filo è distribuito sotto [licenza Apache 2.0](LICENSE): puoi
usarlo, modificarlo e ridistribuirlo, anche a scopo commerciale.

Il nome «Filo» e il logo NON sono coperti dalla licenza (è la sezione 6,
"Trademarks"): un fork deve presentarsi con un altro nome. È la stessa
distinzione di Firefox o VS Code: il codice è libero, l'identità no.

Per leggere gli archivi Filo usa **7-Zip**, Copyright (C) Igor Pavlov, nella
versione WebAssembly che GitHub costruisce dal
[codice ufficiale](https://github.com/ip7z/7zip) con la ricetta in
[`scripts/7-zip`](scripts/7-zip), nata da quella di
[`7z-wasm`](https://github.com/use-strict/7z-wasm). È coperto dalla [GNU LGPL 2.1 o successiva](src/vendor/7-zip/LICENSE) più la restrizione
di unRAR: la parte che legge i .rar viene da unRAR di Alexander Roshal, e quel
codice non si può usare per creare un programma che produce archivi .rar. Le
due note originali viaggiano nel pacchetto (`License.txt`, `unRarLicense.txt`).
Per usare un'altra versione di 7-Zip si sostituisce `filo-7-zip` in
`node_modules` e si ricostruisce Filo.

## Per chi sviluppa

### Avvio

```bash
npm install                     # installa Electron + Playwright
npm start                       # avvia Filo (apre la finestra)
npm run test:smoke              # smoke headless (verifica che la newtab carichi)
```

Prima di aprire la finestra `npm start` allinea il ramo a `origin/main` e
installa i pacchetti che mancano; il binario di Electron lo scarica il primo
avvio. I dettagli stanno in [`docs/sviluppo.md`](docs/sviluppo.md).

I pacchetti li costruisce electron-builder (`npm run build` per Windows,
`npm run build:mac`, `npm run build:linux`) e li pubblica
`.github/workflows/release.yml` nelle release di GitHub.

### Test

```bash
npm run test:smoke     # smoke headless con screenshot (tests/.smoke/)
npm run test:unit      # unit test Node (veloci)
npm test               # suite Playwright completa (quanto è grande: tests/suite-misura.json): non si lancia a mano, gira in GitHub a ogni fusione su main
npm run test:importanti # i cammini principali su un avvio solo, rossi sopra i 4 minuti
npm run finish:check   # in locale: unit test + prove importanti + al più circa 20 minuti degli spec più vicini al codice cambiato (l'elenco intero: node scripts/mappa-prove.mjs)
```

Le prove importanti decidono la pubblicazione: ogni notte esce il commit più
nuovo di main che le ha verdi, e una priorità 3 che ripara un guasto visibile
esce appena le passa. La suite completa gira solo in GitHub. Come
girano le due corse e cosa succede a un rosso lo racconta
[`docs/sviluppo.md`](docs/sviluppo.md); le regole per chi lavora stanno in
`CLAUDE.md`, § Verifica.

### Architettura

```
src/
├── main/         processo main di Electron: finestra, schede, filo://, IPC, scorciatoie, aggiornamenti
│   ├── services/ servizi, handler dei messaggi per dominio, provider dei modelli
│   └── shim/     le API chrome.* ricreate per il codice nato nell'estensione
├── preload/      i preload della shell, delle pagine filo://, delle pagine web e delle finestrelle native
├── renderer/     la shell della finestra (schede, barra degli indirizzi) e le finestrelle native
├── pages/        le pagine interne, servite da filo://
├── content/      gli script nelle pagine web (tasto destro, popup, barra laterale, evidenziatore…)
├── shared/       i moduli condivisi fra main e pagine, registrati su globalThis
├── styles/       i CSS condivisi
└── vendor/       codice e dati di terzi
tests/            unit test in tests/unit/, spec Playwright in tests/*.spec.mjs
scripts/          strumenti di sviluppo, rilascio e routine
docs/             le spec e i documenti di lavoro, con l'indice in docs/README.md
transparency/     i documenti di trasparenza, sorgente unica
site/             pagine web: la trasparenza generata da transparency/, le approvazioni
patterns/         le convenzioni, una per file, al massimo 150 parole
routines/         i ruoli degli agenti che lavorano su Filo in cloud
assets/           le icone dell'app
build/            i file che accompagnano i pacchetti
```

Il dettaglio di `src/` sta in `CLAUDE.md`, sezione Architettura.
`node scripts/mappa-moduli.mjs <cartella>` elenca i file di una cartella con la
prima frase della loro intestazione. Le spec e i documenti di lavoro sono
elencati in [`docs/README.md`](docs/README.md).

Le istruzioni per gli agenti che lavorano su Filo stanno in `CLAUDE.md`. Le
routine in cloud ricevono il loro ruolo da `scripts/dispatch.mjs`, che lo
prende da `routines/roles/`. Le convenzioni della UI stanno in `PATTERNS.md`,
quelle di sicurezza e privacy in `PATTERNS-SICUREZZA.md`: una riga per regola,
ognuna col suo file in `patterns/<slug>.md`.

### Com'è fatto il codice

Filo è nato come estensione di Chrome. L'estensione non poteva avere una vera
pagina nuova nativa, intercettare la navigazione prima che parta, o tenere dati
oltre le quote strette di `chrome.storage`. Su Electron Filo ha tutto questo.
Il porting è finito, e gran parte del codice di oggi è nata dopo.

Dall'estensione resta lo stile senza build, a moduli IIFE su `globalThis`:

```js
(function (global) {
  global.SN_MODULE = { ... };
})(typeof globalThis !== 'undefined' ? globalThis : self);
```

Nel processo main ogni file si carica con `require()`, si registra su
`globalThis`, e gli altri lo trovano lì. L'ordine di caricamento sta in
`src/main/services/loader.js`, e un modulo nuovo va aggiunto lì.

Le API `chrome.*` usate dal codice nato nell'estensione sono ricreate in tre
posti, uno per contesto: `src/main/shim/chrome-api.js` nel main,
`src/preload/chrome-shim.js` nelle pagine `filo://` (passa ogni chiamata
al main via IPC), `src/preload/page-preload.js` nelle pagine web. Lo storage è
un file JSON, `storage.json`, nella cartella dati dell'app
(`app.getPath('userData')`), che cambia da un sistema all'altro.

Un messaggio IPC nuovo:
1. si definisce in `src/shared/messages/<dominio>.js` (costante `MSG.*`);
2. si gestisce nel modulo di dominio giusto sotto `src/main/services/handlers/`,
   registrandolo con `on(MSG.X, fn)` (il registro sta in `handlers.js`);
3. se va dal main a tutte le pagine, parte con `broadcastToTabs` o
   `broadcastLiveUpdate` (in `handlers.js`).
