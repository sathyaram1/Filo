# Un file del computer in una scheda vive in una sessione sua

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Un file locale si apre in una scheda solo in una sessione `file-del-computer:<n>` tutta sua, dove Filo
serve da sé ogni richiesta `file:` (`protocol.handle`): passa solo ciò che la scheda ha avuto in concessione, e a ogni
risposta, di qualunque tipo, va una CSP che carica solo `file:`, `data:` e `blob:`. La concessione è della scheda e si
toglie quando si chiude. Mai un `file://` in un'altra sessione, nemmeno in quella del proxy.

Cosa si concede: la cartella del file, con le sottocartelle, senza file o cartelle nascoste e solo tipi da pagina
(immagini, stili, script, caratteri, media). Se quella cartella è la casa, una che la contiene o la radice di un
disco, solo il file e i file che nomina. Conta il percorso vero: un collegamento simbolico vale per il file a cui
punta, e il nome e il file vero devono passare tutti e due.

Un file che la concessione lascia leggere si segue da ogni strada, con una regola sola (`_fileDaFile` in `tabs.js`):
nella stessa scheda, in una nuova (target, Ctrl/Cmd+clic, clic centrale, `window.open`, il tasto destro, l'«Apri» del
popup bloccato), e lì la scheda nuova o la copia nasce con la stessa concessione di quella da cui viene, così un
capitolo in una sottocartella vede ancora le immagini accanto all'indice (#1905.2). Vale anche il collegamento
trascinato sulla fila delle schede (`fileSullaFila`): lo giudica la pagina davanti, e la scheda che lo riceve prende una
concessione nata da quella (#1905.15). Uno che non si segue lo dice da ogni strada con una regola sola
(`_avvisaFermato`): se sta nella cartella concessa, non nascosto, il perché vero (una cartella, un tipo che la scheda
non mostra, col bottone per il suo programma se è un documento), altrimenti «bloccato per sicurezza».

La concessione ricorda il file da cui è nata (`base`, `baseDi`): chiusa la scheda, pila, archivio e sessione salvata
lo tengono, e riaperta (Ctrl+Shift+T, archivio, riavvio) la scheda riprende la concessione della base se copre il
file, mai una più larga. La cronologia della scheda tiene le pagine del computer (`storia.js`), e Indietro da una vista
ricreata ci torna nella sessione della scheda; un file della cronologia che la concessione non copre ne ha una sua
(`_recreateView`, solo dalla cronologia). Una scheda senza concessione sta in `senzaConcessione()`: la sessione c'è e
ogni file risponde 403 (#1905.11).

## La pagina del computer non ha rete

Quello che una pagina legge non deve avere dove andare. Tre strati, perché ognuno ha buchi che l'altro chiude:

- la CSP: niente `http(s):` né `ws(s):` per nessun tipo di risorsa, niente worker né invii di moduli; riquadri solo
  `file:`, cioè della concessione, che la pagina mostra ma non legge, come i file accanto (#1905.13);
- la sessione: `onBeforeRequest` annulla ogni richiesta web, e un proxy che non risponde (anche per il loopback)
  prende preconnessioni e WebRTC, che la CSP non vede; WebRTC solo via proxy (`_applySecurity` in `tabs.js`);
- i salti: `will-navigate` e `setWindowOpenHandler` in `tabs.js` non portano mai la scheda del file sul web. Un
  collegamento a un sito seguito con un clic vero dell'utente (uno per clic) si apre in una scheda normale nuova,
  fuori dalla sessione (`_webDaFile`, #1905.12): da quando la pagina non legge i file accanto (#1905.1) l'indirizzo
  porta solo quello che porterebbe in un browser. Senza clic la pagina resta ferma. Dentro una cornice la CSP
  (`frame-src file:`) ferma il salto prima di `will-frame-navigate`: lo vede `did-start-navigation`, che apre la
  scheda allo stesso modo, e la pagina d'errore della cornice si toglie con un passo indietro (#2886.2).

Ogni rifiuto lo dice una volta per pagina (`_senzaRete`: la CSP lo riferisce dal preload, i salti dal main). Non c'è
un «Apri con la rete»: scelta dell'owner, per ora.

## Il contenuto dei file accanto resta chiuso, come in un browser

Immagini, stili e script della cartella si vedono e girano, ma la pagina non ne legge il contenuto: la tela si sporca,
le regole CSS non si leggono, gli errori degli script arrivano come «Script error.» (#1905.1). Lo fa il fusibile
`GrantFileProtocolExtraPrivileges` spento (`scripts/lib/fusibili-electron.js`): con quello acceso la pagina è della
stessa origine dei suoi file e legge tutto. Una CSP `sandbox` non basta: in un'origine opaca Chromium non mostra
più le immagini `file:` (provato in #1905). In più `nosniff` su ogni risposta: un `.txt` o un `.json` non gira come
script, così le sue righe non diventano variabili della pagina.

Il prezzo è quello di un browser: uno script `type="module"` e ogni risorsa marcata `crossorigin` chiedono un permesso
fra origini che un file non dà, e non si caricano. Un sito costruito (Vite e simili) aperto dal disco resta vuoto; la
novità lo dice, e la prova «un sito costruito e aperto dal disco» lo tiene. Riaprire quel permesso riaprirebbe anche
la tela (`<img crossorigin>`).

Il fusibile è del binario, non della sessione, e va spento dappertutto:

- nel pacchetto, in `scripts/after-pack.js`, su ogni sistema, prima della firma del Mac e del lanciatore di Linux;
  del Mac universale solo il risultato fuso, che porta i fili delle due copie; un binario senza filo ferma la
  costruzione;
- nelle prove, dal globalSetup: sul posto se `node_modules/electron` è di questo checkout, altrimenti (i cloni delle
  routine usano i moduli della cartella della sessione) una copia spenta nella cache dell'utente, passata con
  `ELECTRON_OVERRIDE_DIST_PATH`; sul Mac la copia o il binario modificato si rifirmano in locale;
- in `npm start` e `npm run dev`, dal lanciatore `scripts/avvia-electron.mjs`, con la stessa regola delle prove: chi
  prova a mano da un'altra cartella di lavoro vede quello che riceve l'utente.

Un motore rimasto acceso (un `test:shoot` fuori da Playwright) non apre buchi verso fuori: la rete che manca resta, e
per questo nessuno dei tre strati si toglie.

## Perché

Electron, con la sua impostazione di fabbrica (`GrantFileProtocolExtraPrivileges` acceso), lascia a una pagina
`file://` leggere con `fetch` qualunque file del disco: provato nel lavoro di #1905, una pagina locale leggeva un
file di un'altra cartella e poteva mandarlo fuori. Un browser non lo permette, e un HTML scaricato da internet aperto
in Filo diventerebbe un ladro di file. In più un `file://server/...` su Windows consegna l'hash NTLM: nella sessione
sua quella richiesta non parte nemmeno.

Il confine è la cartella, non il file, perché una pagina locale vera (un report, un sito salvato) si porta dietro
immagini, stili e script accanto a sé. Fetch e XHR non li leggono come dati, la tela non li legge (#1905.1), e la
rete non c'è comunque (controllo di sicurezza di #1905). La CSP va su tutto perché anche un `.xml` nel namespace XHTML, o un file senza estensione
che Chromium riconosce come HTML, esegue script (controllo di sicurezza di #1905).

## Chi decide se si apre

La sessione non giudica la provenienza. Quella la decide chi apre, prima di `openTab(..., { fileDelComputer: true })`:
il percorso scritto dall'utente in chat, un suo clic su una pagina di Filo, la sua sessione salvata, le sue schede
chiuse (pila, archivio, «Riapri» della pulizia) o la copia di una sua scheda di file (Duplica). Un percorso che l'utente non ha scritto passa dal suo OK (costo 2 di NAVIGA). Il percorso di rete lo ferma
`concedi`, la porta comune di tutte le strade.

## Un file che non c'è ha la sua pagina d'errore

Un file che manca (collegamento a un capitolo che non c'è, ricarica dopo averlo spostato, sessione riaperta) fa fallire
il caricamento in `servi`, e `did-fail-load` mostra `filo://error` col codice `file` (#1905.3). Il file sta nel campo
`file` della pagina, mai in `target`: vale solo dentro la sessione di un file (`fileDellErrore`), perché la pagina
d'errore si apre anche altrove con un indirizzo qualunque. Chromium non lascia andare da `filo:` a `file:`: «Riprova»
chiede la pagina stessa con `riprova=1` e il main carica il file (`riprovaDellErrore`). La scheda resta sul file per
barra, sessione salvata e ricarica.

## La pagina del computer si legge dalla sua scheda

Per la chat una scheda di file vale come un sito (`schedaDiFile` in `handlersComuni.js`): la lettura la trova per
percorso e la legge dal DOM, testo degli script compreso; un file non aperto non si legge così (né dal disco né dalla
rete), ma coi documenti. Le azioni solo web (proxy, salva per dopo, cerca immagine) la rifiutano invece di ripiegare
sull'ultimo sito. Un file senza titolo suo (un testo, un HTML senza `<title>`) si chiama col suo nome, sulla linguetta e
nell'elenco delle schede della chat (`titoloDelFile`, #1905.14).

## Una pagina del computer chiede come un sito

Aperta, la pagina locale esegue script e ha il preload delle pagine, Aiuto compreso: per il main è un sito. I cancelli
che distinguono «da un sito» da «da Filo» (memoria, conversazioni, fonti del compito, segnalazioni fidate, «questo
sito», porta delle uscite) chiedono a `daPaginaNonDiFilo` in `src/main/services/handlers/origine.js`, mai allo schema
`http(s):` di chi manda: con quel test un `file://` passava per Filo (controllo di sicurezza di #1905). Sentinella in
`tests/unit/fileDelComputer.test.mjs`.

Codice: `src/main/services/fileDelComputer.js`; prove: `tests/file-del-computer.spec.mjs`,
`tests/unit/fileDelComputer.test.mjs`.
