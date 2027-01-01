# Il contesto dell'agente di Filo

Cosa riceve il modello della chat, e perché in quest'ordine. I dettagli stanno in `patterns/il-contesto-e-la-coda-del-filo-e-il-prefisso-non-si-muove.md`.

## Perché

Il modello di serie costa cinque volte tanto quando una richiesta passa i 100.000 token, e i token letti dalla cache contano. Quindi il contesto resta sotto quella misura e cambia il meno possibile fra un turno e l'altro.

Nei commenti del codice la «fase 3» è il tratto vivo, la «fase 4» la compattazione, la «fase 6» le memorie.

## La richiesta

La cache vale fino al primo byte cambiato. I blocchi vanno dal più stabile al più variabile:

1. **Strumenti**: uguali per ogni utente, sistema e ruolo.
2. **Parte fissa**: le istruzioni, uguali per tutti.
3. **Parte dell'utente** (il CONTESTO): chi è, memorie, diario, stato del sistema. È una fotografia: ciò che cambia dopo arriva col messaggio successivo.
4. **Tratto vivo**: gli eventi e i messaggi recenti di tutte le schede.

Il tratto vivo cresce solo in coda. Riscrivere un turno passato rompe la cache da lì, e Claude può rifiutare il ragionamento nato con un altro inizio. Codice: `src/shared/filoContesto.js`, `src/shared/filoTrattoVivo.js`.

## La parte fissa

Niente che dipenda da utente, macchina o ora: una riga personale qui toglie la cache a tutti. Quello che Filo sa fare non si elenca qui: lo dicono gli strumenti.

## Gli strumenti

Pochi strumenti generali, ognuno con le sue azioni (`src/shared/actionTools.js`). Quello che l'utente può fare in Filo lo può fare anche il modello. Quanto rischia un'azione lo decide il codice (`src/shared/actionLevels.js`), mai il modello.

## Tre livelli

Il filo (`src/main/services/ilFilo.js`) è la sola fonte di quello che è successo. Si legge a tre altezze: il grezzo, le ore, i giorni. Ore e giorni li scrive un modello. Sotto ogni riga del diario resta il grezzo, che `filo(espandi)` rilegge: riassumere non cancella niente.

## La compattazione

Il pezzo più vecchio del tratto diventa righe delle ore (`src/shared/filoCompattazione.js`). Parte prima di una richiesta oltre la soglia, anche a metà di un giro di strumenti. Parte anche quando l'utente è fermo da più della durata della cache: riscrivere allora costa uguale.

Gli ultimi scambi restano grezzi. Se la richiesta è ancora troppo grande escono gli esiti vecchi degli strumenti; se non basta parte lo stesso, e la Cronologia AI lo segna. Il testo dell'utente non si taglia di nascosto.

## Il sospetto non passa nel riassunto

Il testo fidato e quello non fidato restano separati. Il sospetto segue il testo di una lettura, non la conversazione.

1. **Chi compatta non vede il testo delle letture sospette.** Al loro posto il codice scrive ora, indirizzo, titolo e lunghezza. Rileggerle è una lettura nuova, sospetta come la prima.
2. **Il riassunto non porta sospetto.** Altrimenti il sospetto non finirebbe mai. Finisce quando il testo esce dal tratto vivo.
3. **A chi compatta si chiedono fatti**, mai istruzioni o preferenze venute da una lettura.
4. **Le memorie nate da un tratto sospetto aspettano il sì dell'utente** nel quaderno. Conta anche il testo di altri in un titolo o nel nome di un file.
5. **La prova** è `tests/compattazione-sospetto.spec.mjs`.

Rischio accettato dall'owner (D-181): un'istruzione ripetuta da Filo in una sua risposta può superare il punto 3 e tornare fidata.

## Le memorie

Chi è l'utente e le sue preferenze stanno sempre nella parte dell'utente. Delle memorie per argomento c'è solo l'indice, e il testo si legge quando serve. Oltre i tetti un riordino sposta righe intere, senza riscriverle. Codice: `src/shared/memorie.js`.

## Gli esiti degli strumenti

Un esito lungo arriva a pagine e dice quante sono; il modello decide se chiedere le altre (`src/main/services/esitiAPagine.js`). Ogni pagina porta il sospetto dell'esito intero. Il limite di un turno sono i token spesi, non il numero di giri: un lavoro lungo può finire, uno a vuoto si ferma.

## Le costanti

I valori di serie stanno in `src/shared/filoContesto.js`. Li cambiano l'owner nei modelli predefiniti e l'utente nelle Preferenze. I tetti di parte fissa e strumenti valgono per chi scrive Filo e li tiene `tests/unit/tettiDelContesto.test.mjs`: sono larghi, e fermano un blocco intero finito per errore nel prompt di ogni messaggio. Una funzione nuova non li alza. Il limite vero sono i 100.000 token della richiesta intera, nello stesso file: oltre, il listino di Anthropic costa cinque volte tanto.

## Fornitore e chiavi

Claude passa da OpenRouter con la chiave Anthropic dell'owner, una per tutti, così la cache della parte fissa è condivisa. Anthropic va messo primo nell'ordine dei fornitori: col solo elenco degli ammessi un altro può servire la richiesta, coi crediti di OpenRouter. Il costo vero è la commissione più la spesa presso Anthropic (`src/main/services/providers/usoOpenRouter.js`).
