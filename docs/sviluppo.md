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
feedback. Ogni sei ore `.github/workflows/release.yml` pubblica il commit più
nuovo di main con quella corsa verde.

La suite completa non la lancia più nessuno a mano (decisione owner
2026-09-15): gira in GitHub a ogni fusione su main, in
`.github/workflows/suite.yml` (Linux senza schermo, divisa in parti su
macchine diverse, tante quante ne chiede la misura della suite,
`scripts/parti-suite.mjs`; sugli esiti uniti `scripts/suite-verdict.mjs` toglie
dal conto i rossi noti del contenitore, `tests/rossi-noti.json`, e di una corsa
non arrivata in fondo elenca i file di prova non raggiunti). Un suo
rosso non apre feedback: lo registra, e una volta a settimana un compito solo
la riporta verde (`node scripts/rossi-della-suite.mjs` dà l'elenco, con la
fusione che ha rotto ogni prova). A suite verde la versione costruita da quel
commit si segna «stabile» (`scripts/segna-stabile.mjs`). Per provare la suite
su un ramo: `gh workflow run suite.yml --ref <ramo>`.

Sulla macchina di chi sviluppa Filo durerebbe quasi sette ore con un solo
worker. Si lancia `npm run finish:check`, più lo spec mirato della feature
toccata (`npx playwright test tests/<feature>.spec.mjs`). Vedi `CLAUDE.md`
§ Verifica.

## Regole per prove e strumenti

Una per riga, col racconto nel file. Le altre stanno già in `CLAUDE.md`: fine
riga, prove di un giro, prove che chiedono al sistema, letture delegate a Haiku.

- [Due estremi verdi non fanno un filo](../patterns/due-estremi-verdi-non-fanno-un-filo.md): una difesa si prova dove esce, sul prompt o sul corpo vero della richiesta.
- [`locator.click` scorre da sé se il bersaglio si muove](../patterns/locator-click-scorre-da-se-se-il-bersaglio-si-muove.md): chi misura uno scorrimento clicca con `page.mouse` o con la tastiera.
- [Un controllo che regge alla smemoratezza guarda DENTRO il file, non il nome](../patterns/un-controllo-che-regge-alla-smemoratezza-guarda-dentro-il-file.md): e l'insieme che sorveglia se lo fa dare da chi lo costruisce.
- [Una suite accorpata riparte pulita a ogni prova](../patterns/una-suite-accorpata-riparte-pulita-a-ogni-prova.md): `appCondivisa()`; chi dipende da ciò che non si azzera resta in un file suo.
- [Il banco misura un passo senza compromessi](../patterns/il-banco-misura-un-passo-senza-compromessi.md): velocità e memoria si misurano con `npm run banco`; nessun numero peggiora oltre il rumore e almeno uno migliora.
- [Il motore si tiene fra le ultime tre major di Electron](../patterns/il-motore-si-tiene-fra-le-ultime-tre-major-di-electron.md): controllo `tests/unit/electronSupportato.test.mjs`.
- [Android esce in una release sua](../patterns/android-esce-in-una-release-sua.md): il numero non si alza a mano; cosa cambia si scrive in `android/novita.txt`.
- [La prima richiesta si misura strumento per strumento](../patterns/la-prima-richiesta-si-misura-strumento-per-strumento.md): prima di potare i testi si pesa ogni pezzo.
