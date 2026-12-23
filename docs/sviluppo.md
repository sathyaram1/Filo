# Sviluppare Filo: avvio e prove

I dettagli che nel README stanno in una riga. Le regole per chi lavora su Filo
stanno in `CLAUDE.md`.

## Cosa fa `npm start` prima di aprire la finestra

`npm start` (e `npm run dev`) prova ad allineare il ramo in cui sei a
`origin/main` (`git pull --rebase --autostash`). Se non ci riesce, per esempio
offline o con un conflitto, annulla e apre Filo comunque. Poi installa i
pacchetti che `package-lock.json` chiede e `node_modules` non ha. Se va
aggiornato Electron mentre un Filo è acceso, aspetta il prossimo avvio: su
Windows un Electron acceso non si sostituisce. Le prove (`npm run test:unit`,
gli spec Playwright, `npm run finish`) fanno lo stesso controllo prima di
partire, nella cartella da cui arrivano i pacchetti.

Il binario di Electron non lo scarica `npm install`: lo scarica il primo
`npm start`, o il primo lancio dei test. Per scaricarlo subito:

```bash
node node_modules/electron/install.js
```

## Le prove importanti e la suite completa

Le prove importanti (`tests/importanti.spec.mjs`) decidono la pubblicazione
(decisione owner 2026-11-14): `.github/workflows/importanti.yml` le corre a ogni
fusione su main, con la catena intera degli aggiornamenti e gli unit test su
Windows che rifà anche il cancello di pubblicazione, e un rosso lì diventa un
feedback. Ogni notte `.github/workflows/release.yml` pubblica il commit più
nuovo di main con quella corsa verde; una seconda corsa, quattro ore dopo, fa da
riserva e si ferma se la prima ha pubblicato. Un feedback a priorità 3 non
aspetta la notte: `.github/workflows/rilascio-subito.yml` lancia la
pubblicazione appena la sua fusione ha la corsa verde.

La suite completa non la lancia più nessuno a mano (decisione owner
2026-09-15): gira in GitHub a ogni fusione su main, in
`.github/workflows/suite.yml` (Linux senza schermo, divisa in quattro parti che
girano insieme su macchine diverse; sugli esiti uniti `scripts/suite-verdict.mjs`
toglie dal conto i rossi noti del contenitore, `tests/rossi-noti.json`). Un suo
rosso non apre feedback: lo registra, e una volta a settimana un compito solo
la riporta verde (`node scripts/rossi-della-suite.mjs` dà l'elenco, con la
fusione che ha rotto ogni prova). A suite verde la versione costruita da quel
commit si segna «stabile» (`scripts/segna-stabile.mjs`). Per provare la suite
su un ramo: `gh workflow run suite.yml --ref <ramo>`.

Sulla macchina di chi sviluppa Filo durerebbe quasi sette ore con un solo
worker. Si lancia `npm run finish:check`, più lo spec mirato della feature
toccata (`npx playwright test tests/<feature>.spec.mjs`). Vedi `CLAUDE.md`
§ Verifica.
