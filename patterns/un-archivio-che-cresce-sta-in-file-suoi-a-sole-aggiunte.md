# Un archivio che cresce sta in file suoi, a sole aggiunte

[← Tutti i pattern](../PATTERNS.md), dove tiene anche [Il filo cresce solo in coda, e cancellare è un evento](il-filo-cresce-solo-in-coda-e-cancellare-e-un-evento.md)

`storage.json` è un file unico che si riscrive per intero a ogni modifica di
qualunque chiave. Un archivio che cresce per anni lì dentro rende più lenta
ogni scrittura di Filo, voce dopo voce. L'archivio delle schede ci stava, e
per tenerlo piccolo aveva due tetti ereditati dai 10 MB di
`chrome.storage.local` (che in Filo non esistono): oltre 5000 schede si
tagliavano le più vecchie, oltre le ultime 2000 si toglievano i vettori. Le
schede sparivano senza avviso, e ogni ricerca ripagava l'indicizzazione dei
vettori appena tolti (#825).

- **Ciò che cresce con l'uso** (schede chiuse, chat, registri) non vive in una
  chiave di `chrome.storage.local`. Si usa `creaDeposito`
  (`src/main/services/depositoAggiunte.js`) con una cartella propria sotto la
  cartella dati (`app.getPath('userData')`, `$FILO_USER_DATA` nei test).
- **Aggiungere e aggiornare accodano una riga** a un file per mese. Costano uguale
  con dieci voci o centomila, e dopo un arresto quello che era già scritto c'è.
  Una riga troncata non si incolla alla successiva: al caricamento il file
  riprende da capo riga.
- **Cancellare riscrive solo i mesi toccati** (file temporaneo e rinomina), senza
  la voce e senza le sue righe di aggiornamento: il dato sparisce davvero dal
  disco. Se altre voci contengono un rimando a quella cancellata (per le schede
  sono gli indirizzi delle «aperte insieme»), il rimando si toglie nella stessa
  riscrittura. Lo stesso vale per una correzione che toglie un testo (la
  Cronologia AI quando si cancella una chat, #866): si usa `riscrivi`, non una
  riga di aggiornamento, che lascerebbe il testo vecchio nella riga di prima.
- **Un archivio che pesa più di quanto la pagina mostra non resta intero in
  memoria** (Cronologia AI, #1259: 100 MB su disco erano 93 MB nel processo
  principale). `creaDeposito({ leggero, ricomponi })` tiene la forma corta e la
  posizione della riga; l'intero si rilegge (`intero`, `tuttiInteri`), e togliere
  o ripulire vanno dal disco a pezzi (`togliAPezzi`, `riscriviAPezzi`), cedendo
  il ciclo degli eventi: una ripulitura sincrona su 20 MB fermava schede e menu
  per secondi. Chi ripulisce dice cosa può scartare senza leggere (`grezza`,
  `dalMese`). Prove: `tests/unit/depositoLeggero.test.mjs`,
  `tests/cronologia-ai-cancellazione.spec.mjs`.
- **Nessun tetto.** Se un limite serve davvero, deve essere alto e avvisare chi
  manda (CLAUDE.md § Limiti).
- **Un dato derivato che costa** (riassunto, vettore) si salva con la voce e dura
  quanto lei. Se lo si pota per risparmiare spazio, la lettura dopo lo ripaga.
  Quello che manca si calcola in sottofondo, non alla prima lettura: chi cerca
  trova l'indice fatto invece di aspettarlo. La regola sta sulla causa, non
  sulle strade: una voce senza il dato arriva quando entra (chiusura,
  migrazione, importazione: tutte passano dall'unico annuncio del deposito,
  `suEntrate`) o quando cambia il modello, e l'avvio ripesca i tentativi falliti
  (#825, tre giri per tre strade). Una voce che il dato lo riceve già dal suo
  arricchimento non si paga due volte. La ricerca aspetta solo una corsa già
  partita, con un tetto breve, e senza un tetto sul numero di voci.
- **L'incognito va rifatto a mano.** `storage.json` lo garantisce con
  l'allowlist fail-closed; un file proprio no. Ogni funzione pubblica chiede
  `inIncognito()` allo shim (`src/main/shim/storage.js`): se la chiamata arriva
  dall'incognito, non legge e non scrive su disco. Se l'incognito vedeva le sue
  voci quando stavano nell'overlay di `storage.json` (la Cronologia AI), le tiene
  in RAM e le butta con `resetIncognito`, insieme all'overlay.
- **Migrazione dalla chiave vecchia.** Il deposito si apre solo fuori
  dall'incognito, perché lì la vista di `storage.json` è vuota. Le voci si
  scrivono nei file nuovi e solo dopo si toglie la chiave: se un arresto
  interrompe la migrazione, all'avvio dopo si rifà, e gli id già presenti non si
  duplicano.
- **Le strade «tutti i dati» lo devono includere.** Esporta e Importa
  (`EXPORT_DATA`, `IMPORT_DATA_APPLY` in `handlers/storage.js`) rimettono
  l'archivio sotto la sua chiave di sempre, così i backup vecchi e nuovi si
  leggono uguali (la lista sta in `conIDepositi`, `src/main/services/esportazione.js`,
  che esportazione e importazione chiamano tutte e due). `chrome.storage.local.clear()`
  (shim del main) svuota anche il deposito.
- **Pesante ma col suo tetto, fuori anche lei** (#1258). Una lista che non
  cresce per anni ma pesa (gli appunti con le immagini intere, la cache delle
  risposte) non sta in `storage.json` per lo stesso motivo: ogni impostazione
  cambiata la riscriverebbe. Gli appunti, 200 voci riscritte insieme, stanno in un
  JSON solo (`cronologiaAppunti.js`, scrittura atomica in fila); la cache, migliaia
  di voci che cambiano una alla volta, in un file a righe (`mappaSuDisco.js`) che
  accoda e si riscrive solo prima di superare il tetto in byte o quando un testo
  deve sparire. Chi scrive un altro file a righe parte da `righeSuDisco.js`
  (lettura e riscrittura a fette, riga strappata, copie a metà). Migrazione, incognito e strade «tutti i dati» come sopra.
- **Dove:** `src/main/services/archivedTabs.js`, `src/main/services/historyStore.js`
  (Cronologia AI, #1065), `src/main/services/segnalazioniMie.js`. Prove:
  `tests/unit/depositoAggiunte.test.mjs`, `tests/unit/archivedTabsStore.test.mjs`,
  `tests/archive-store-unlimited.spec.mjs`, `tests/unit/historyStore.test.mjs`,
  `tests/ai-history-store.spec.mjs`.
