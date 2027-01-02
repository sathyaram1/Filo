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
riserva e si ferma se la prima ha pubblicato. Non aspetta la notte solo un
guasto che l'utente vede: un feedback a priorità 3 la cui fusione aggiunge una
riga fra le correzioni (`fixes`) di `src/shared/patchNotes.js`. Appena ha la
corsa verde, `.github/workflows/rilascio-subito.yml` lancia la pubblicazione,
che però non mostra il riquadro delle novità: quelle righe le raccontano i punti
del redattore nell'uscita della notte dopo.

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

Le librerie, Electron e 7-Zip li aggiorna ogni giorno `.github/workflows/librerie.yml`
(`patterns/le-librerie-si-aggiornano-da-sole.md`).

Sulla macchina di chi sviluppa Filo durerebbe quasi sette ore con un solo
worker. Si lancia `npm run finish:check`, più lo spec mirato della feature
toccata (`npx playwright test tests/<feature>.spec.mjs`). Vedi `CLAUDE.md`
§ Verifica.

Nelle routine `finish:check` manda unit e spec scelti in GitHub, divisi fra più macchine
(`.github/workflows/prove-ramo.yml`, `scripts/lib/prove-in-github.mjs`), e aspetta l'esito di quel commit: circa 5
minuti invece di mezz'ora. Ciò che GitHub non prova lo corre nel contenitore, e `FILO_PROVE_QUI=1` lo tiene tutto lì.
Con `-- --solo <spec…>` corre gli unit e quei soli spec: è il controllo di chi corregge o riallinea un lavoro già provato.
In fondo stampa la durata di ogni fase.

## Regole per prove e strumenti

Una per riga. Le altre stanno già in `CLAUDE.md`: fine
riga, quale prova resta, prove di un giro, prove che chiedono al sistema, letture delegate a Haiku.

- Una difesa si prova dove esce, sul prompt o sul corpo vero della richiesta.
- Un unit da solo si lancia con `npm run test:unit -- --solo <file>`: lì ogni richiesta fuori dalla macchina si rifiuta. `node --test <file>` a mano la chiude solo nei file che importano `senzaSessione.mjs` o `ingressoFinto.mjs`. Un file pubblico che serve alla prova per girare si prende con `tests/helpers/scaricaPerLeProve.mjs`.
- Chi misura uno scorrimento clicca con `page.mouse` o con la tastiera: `locator.click` scorre da sé se il bersaglio si muove.
- Un controllo guarda dentro il file, non il nome, e l'insieme che sorveglia se lo fa dare da chi lo costruisce.
- [Una suite accorpata riparte pulita a ogni prova](../patterns/una-suite-accorpata-riparte-pulita-a-ogni-prova.md): `appCondivisa()`; chi dipende da ciò che non si azzera resta in un file suo.
- [Il banco misura un passo senza compromessi](../patterns/il-banco-misura-un-passo-senza-compromessi.md): velocità e memoria si misurano con `npm run banco`; nessun numero peggiora oltre il rumore e almeno uno migliora.
- [Il motore si tiene fra le ultime tre major di Electron](../patterns/il-motore-si-tiene-fra-le-ultime-tre-major-di-electron.md): controllo `tests/unit/electronSupportato.test.mjs`.
- [Android esce in una release sua](../patterns/android-esce-in-una-release-sua.md): il numero non si alza a mano; cosa cambia si scrive in `android/novita.txt`.
- Prima di potare i testi della prima richiesta si pesa ogni pezzo: `scripts/prima-richiesta.mjs`. Uno strumento che nessun ruolo usa si spegne nelle routine con `STRUMENTI_SPENTI` (`scripts/lib/orchestratore-cieco.mjs`): Skill è spento, quindi una skill del repo si legge come file.
