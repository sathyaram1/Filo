# Il banco misura un passo senza compromessi

[← Tutti i pattern](../PATTERNS.md)

Un lavoro che vuole rendere Filo più veloce o più leggero si misura col banco delle prestazioni (#3182), prima e dopo:
il passo vale se **nessun numero peggiora oltre il rumore e almeno uno migliora**. Più veloce ma con più memoria non è
un passo senza compromessi: lo decide chi lavora, coi numeri del banco, e il report porta la scelta in una riga
(CLAUDE.md § Iniziativa, «Trade-off di costo»). Non è una domanda all'owner.

## Comandi

- `npm run banco -- [scenario …]`: corre gli scenari (tutti senza nomi) su un Filo vero e scrive l'esito in
  `tests/.banco/<commit>.json` (`-modificato-<impronta delle modifiche>` se l'albero ha modifiche non salvate: due
  prove diverse sullo stesso commit tengono ognuna il suo esito). In cloud e in locale, in sottofondo: la corsa intera
  dura decine di minuti (tetto in `TETTO_MINUTI` di `scripts/banco.mjs`, o `--tetto-minuti`). Esce rossa se uno
  scenario si rompe o se un conteggio esatto cambia fra due ripetizioni; i numeri degli altri restano scritti.
- **`npm run banco -- --contro origin/main [scenario …]`: il passo.** Corre questo albero e `origin/main` (un commit
  o una cartella) alternando le ripetizioni, poi stampa meglio, uguale o peggio per ogni numero; l'uscita è la regola
  del passo: 0 senza compromessi, 1 peggiora, 3 compromesso, 4 niente cambia, 2 errore. `--contro .` corre lo stesso
  albero contro sé stesso: è la misura del rumore.
- `npm run banco -- --commit <rev>` / `--app <cartella>`: un altro commit o albero, con le librerie e gli scenari di
  adesso. Serve un commit che abbia `src/main/misure.js`.
- `npm run banco:confronta -- <prima> <dopo>`: due esiti già fatti (file, o commit con esito locale o nello storico di
  GitHub), stesse uscite. Sono corse di momenti diversi: vedi sotto perché per un passo vale `--contro`.
- `npm run banco:storico -- [--giorni N]`: l'andamento per scenario su main e quale fusione ha peggiorato cosa, dalle
  righe `[registro-banco]` di `.github/workflows/banco.yml` (Windows, a ogni fusione, non blocca e non apre feedback).

## Scenari

Stanno in `tests/banco/scenari.json`: uno scenario è `prima` (non misurato) e `gesto` (misurato), fatti dei passi di
`tests/banco/passi.mjs`. Uno scenario nuovo è solo dati; un passo nuovo si scrive in `passi.mjs` e finisce quando
l'utente vedrebbe il suo effetto. Ogni ripetizione parte da un Filo nuovo col profilo finto di `tests/banco/profilo.mjs`
(venti schede, trecento scaricamenti, mille voci di cronologia, sessanta conversazioni; tremila feedback finti
cifrati davvero per la Gestione). Il profilo lo prepara ogni albero per sé, con la cache del codice compilato già scritta
(#3183): vale per la sola cartella dell'app che l'ha fatta, e senza si misurerebbe sempre il primo avvio. Gli scenari non entrano nelle prove importanti né nella suite.

## I numeri

Le famiglie e le soglie (ripetizioni, rumore, quiete) stanno in `NUMERI`, `RIPETIZIONI` e `QUIETE` di
`scripts/lib/banco.mjs`, l'unico posto: qui non si ricopiano.

- **Conteggi esatti**: richieste filo://, byte di script e di CSS serviti, messaggi pagina→main, numero dei processi a
  riposo. Due corse dello stesso commit li danno identici; se no lo scenario non è deterministico e si corregge lo
  scenario (il banco lo dice e la corsa esce rossa). I messaggi che partono da un orologio o da un frame (il colore
  della pagina campionato a ogni disegno, lo stato e le misure degli avvisi, le misure della barra a ogni resize) stanno in `messaggiDelTempo` di `scenari.json` e si
  confrontano con una fascia: per capire quale cambia, l'esito tiene i messaggi per canale e i processi per tipo.
- **Conteggi del motore** (layout, ricalcoli di stile, attività sopra i 50 ms): dipendono da come gli aggiornamenti
  cadono nei frame, quindi hanno una fascia come i tempi.
- **Tempi**: dal gesto al frame (due `requestAnimationFrame` dopo l'ultima condizione), CPU degli script delle pagine
  e del main. Mediana di N ripetizioni, con N che cresce finché la fascia sta sotto la soglia, fra un minimo e un
  massimo. Su una macchina carica la fascia dei tempi arriva al 20-80% e un'attesa di 100 ms in un clic non si vede;
  a macchina libera sì.
- **Memoria a riposo** dopo la raccolta: heap JS delle pagine e del main, memoria dei processi.

Il rumore lo misura il banco stesso: due passate sullo stesso commit (o, con `--contro`, le ripetizioni pari e
dispari di ogni lato), e la fascia di un numero è la più larga fra due volte l'errore della mediana e la distanza fra
le due passate. Una differenza conta solo oltre la somma delle fasce dei due lati (e oltre un minimo assoluto).

Fra due corse dello stesso commit fatte una dopo l'altra (14/12, nel contenitore delle routine) i conteggi sono usciti
identici, ma l'avvio è sceso del 24% e la CPU del main del 18%: la macchina era cambiata, non il codice. Per questo il
passo si misura alternando i due alberi nella stessa corsa, e lo storico di main aggiunge alle fasce due volte la
deriva di ogni numero (la mediana dei suoi salti fra corse vicine, da quattro corse in su).

## Perché è fatto così

- I contatori stanno nel main (`src/main/misure.js`), accesi solo da `FILO_BANCO=1`: il debugger si aggancia a ogni
  pagina alla nascita, perché `Performance.enable` conta solo da quando si accende e una pagina aperta dal gesto
  partiva da zero a metà strada. I messaggi senza risposta si contano sull'evento `ipc-message` di ogni pagina, che
  passa prima di ipcMain e della `ipc` della pagina (zoom, riquadri, menu): contati solo su ipcMain ne mancava una
  parte. Le richieste con risposta si contano su ipcMain e sulla `ipc` di ogni pagina. Nessun ascoltatore viene
  avvolto, così si toglie ancora. La prova che i contatori non escono a zero in un Filo vero è
  `tests/bancoContatori.spec.mjs`.
- Prima e dopo il gesto si aspetta la **quiete** (nessuna richiesta né messaggio per un tratto): con una finestra fissa
  di un secondo i messaggi dei timer dell'avvio cadevano dentro o fuori a caso, da 35 a 57 nello stesso scenario.
- La **CPU del main di un gesto** comprende quello che ci cade dentro per caso: una raccolta di memoria intera (75-90 ms)
  o una lettura dello stato del sistema (coi suoi processi). Un passo che alleggerisce l'avvio le sposta, e il gesto
  dopo sembra peggiorare (#3183). Prima di crederci si misura la CPU del main dall'avvio a un'ora fissa, gesto
  compreso: se il totale non cresce, il lavoro si è solo spostato, e il report lo dice coi due numeri.
- I processi si contano quando il loro numero è fermo: Chromium chiude il processo di una pagina lasciata, o ne
  prepara uno di scorta, qualche istante dopo la quiete dei messaggi.
- Il passo d'avvio aspetta la scheda attiva: alla nascita della finestra il gestore delle schede c'è ma la scheda
  attiva no, e due scenari su sedici si rompevano a caso.
- Gli elementi del DOM si contano dal documento, non dai nodi del motore: quelli comprendono gli staccati che la
  raccolta non ha ancora preso, e cambiavano di qualche unità a ogni corsa.
- Le finestre del banco si vedono (niente `FILO_HIDE_WINDOW`): una finestra coperta o trasparente disegna a scatti.
- Su Linux senza scheda grafica i tempi di disegno non dicono quelli dei tester: lo storico vero è quello di Windows.
  I confronti si fanno sempre fra corse della stessa macchina (il comando rifiuta piattaforme diverse).
