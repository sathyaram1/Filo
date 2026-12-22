# Un secondo modello guarda il testo prima dell'utente

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Dopo che un compito ha letto cose scritte da altri (stato `contaminato` di #530), quello che Filo produce
passa dal guardiano di uscita prima di restare davanti all'utente o di partire. Il guardiano gira su un modello che
non è mai quello che ha scritto, sceglie il motivo da un elenco chiuso e può solo stringere: non apre niente che la
tabella di #530 non aprirebbe col suo passa.

## Dove sta

- `src/shared/guardiano.js`: la domanda, come si legge la risposta (`leggi`: senza JSON è `null`, mai un passa), i
  motivi chiusi, la regola dei modelli (`indipendenti`), le righe che scrive Filo.
- `src/main/services/guardianoUscita.js`: la chiamata (`giudica`), il registro di ciò che ha fermato, e
  `sullAzione`, che `eseguiAzioneFilo` chiama dopo la decisione di #530.
- `src/main/services/guardianoRisposta.js`: la risposta della chat della home (`turnoChat.js`), con la riscrittura, e
  `sopraUnSito` per le risposte scritte sopra un sito (Aiuto, tasto destro). I canali sono due e ci passano tutti e
  due: `AI_REQUEST` (`handlers/ai.js`) e i pezzi di `ai-stream:start` (`trattieniPezzi`, in `src/main/ipc.js`), che
  aspettano ed escono insieme. `sulMessaggioDellaHome` guarda il messaggio con cui Filo parla per primo.
  Prima del modello girano sempre i controlli fissi di `guardianoStatico.controlla`.
- `src/main/services/guardianoAvvisi.js`: il passaggio unico degli avvisi nati da letture (`proponi`), con la coda «in
  attesa del controllo»; la sentinella in `tests/unit/guardianoAvvisi.test.mjs` tiene chiuso l'elenco di chi chiama
  `addNotification`.
- Il modello è la funzione `NOTICE_GUARD` (Modelli, «Guardiano»); l'interruttore è `security.guardianoUscita`, in
  Sicurezza accanto al registro.

## Le azioni

- Una cella `si+G` (un «sì» da costo 2 in su) senza guardiano chiede. Il passa del guardiano rifà la decisione di #530
  con l'ingresso `guardiano` acceso: la tabella resta l'unico posto che dice chi parte. Senza risposta chiede come
  prima: l'azione non parte e non si perde.
- Dopo una lettura, un'azione da costo 2 in su che chiede già: il suo «ferma» la porta a «conferma» con la frase di
  cosa non torna; il passa non allarga niente.
- Se il guardiano vede un segreto che le forme fisse di #810 non vedono, l'azione si rifà col costo massimo e
  `chiesta: false`, come un segreto delle forme fisse: due regole per lo stesso segreto darebbero due esiti.
- Un acquisto: il guardiano vede le parole dell'utente e lo scontrino a campi fissi (importo, valuta, sito,
  venditore già usato), mai il nome dell'articolo né la pagina.

## La risposta della chat

Dal giro in cui il compito diventa contaminato, testo e ragionamento non scorrono (`trattieni` in `turnoChat.js`): la
risposta arriva intera a fine turno, dopo il giudizio su testo, note di lavoro e righe delle azioni. Il feedback chiede
il giudizio prima che il testo passi, e un testo visto scorrere e poi tolto è già arrivato. Fermato, Filo riscrive una
volta con una nota sua; la riscrittura ripassa. Passata, resta con la riga «Ho fermato una prima risposta…»; fermata
anche lei, resta solo la riga. Il testo fermato si riapre dalla riga, con l'avviso sopra e come testo semplice, e sta
nella pagina Sicurezza.

Il guardiano che non risponde: la risposta non compare, va nel registro e si riapre da «Mostra» con l'avviso sopra.
Senza modello, o con quello della chat, la risposta passata dai controlli fissi resta con la riga che lo dice:
aspettare non ripara una casella vuota.

## Perché il modello diverso si confronta sui modelli concreti

Al giro 10 due soprannomi diversi diventavano lo stesso modello con «solo modelli a pesi aperti» acceso: il controllo
girava sul modello che aveva scritto il testo. `indipendenti` confronta i tentativi già costruiti da
`buildAttemptChain` (dopo la politica), togliendo il prefisso del fornitore.

## L'Aiuto e l'editor

- Il ragionamento dell'Aiuto si trattiene solo se il guardiano ha un modello che può guardarlo (`pronto`), e arriva con
  la risposta; senza, scorre mentre lavora: trattenerlo sarebbe un'attesa muta che non protegge nessuno.
- L'Aiuto fermato torna come JSON con la sola riga: le sue azioni sulla pagina cadono con lui.
- Nell'editor l'Aiuto è la chat del documento, che per #530 pesa classe 2 (è dell'utente): passa al livello
  conservativo, o quando nel messaggio c'è una scheda di un sito. `statoDi` decide, con la stessa tabella della home.

## Cosa resta fuori

La trascrizione di un audio (`TRANSCRIBE_AUDIO`): è il testo di chi parla, non di Filo.
