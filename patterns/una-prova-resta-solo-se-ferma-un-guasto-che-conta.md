# Una prova resta solo se ferma un guasto che conta

[← Tutti i pattern](../PATTERNS.md)

Il 18/12/2026 il repo aveva 988 file di prove con l'app (7.360 casi) e 1.232 di prove veloci
(circa 13.500 casi), e a dicembre ne nascevano 25 al giorno. La suite completa non era verde dal
27/11 e non arrivava in fondo: fra il 19% e il 25% dei casi non girava. Di 80 file presi a caso e
letti caso per caso (874 casi), circa il 40% non fermava nessun guasto che conti. Quasi tutti
erano nati da un feedback o da un giro di verifica: ogni lavoro aggiungeva prove e nessuno ne
toglieva (#3419).

Qui sta la regola intera; CLAUDE.md § Verifica ne porta il riassunto, i ruoli rimandano qui.

## 1. Eseguire non vuol dire lasciare una prova

Il codice toccato si esegue sempre, e se ne osserva l'esito. La prova con cui lo si è fatto
**resta** nel repo solo se chi la scrive sa rispondere in una riga a questa domanda:

> Quale guasto che un utente noterebbe, o che tocca sicurezza, dati o soldi dell'utente,
> passerebbe inosservato senza questa prova?

Senza risposta la verifica si fa lo stesso, con una prova usa e getta: uno spec chiamato
`tests/_audit-<cosa>.spec.mjs` (git lo ignora, quindi non arriva nel ramo), `npm run test:shoot`,
un comando lanciato a mano. Prima della consegna si cancella, e nella consegna si scrive cosa si è
fatto e cosa si è visto.

## 2. Prima si allarga, poi si aggiunge

- Una correzione su un cammino già provato modifica il caso che c'è.
- Un caso nuovo serve solo a un cammino nuovo.
- Le varianti dello stesso cammino (un'altra lingua, un altro tasto, un altro ingresso) sono righe
  di una tabella dentro **un** caso, con **un** avvio dell'app.

## 3. La logica pura si prova senza aprire Filo

Uno spec Playwright serve quando la cosa provata ha bisogno della finestra vera: fuoco, tastiera,
IPC vero, pagina web, geometria. Il resto sta in `tests/unit/`.

## 4. Il macchinario interno si prova su tre cose

Gestione, pagine dell'owner, feedback, routine, dispatch, verify-local, strumenti da riga di
comando: si prova chi è autorizzato, cosa viene scritto (server, disco) e i soldi. Niente prove su
frasi, numero di schede, colori, disposizione, testo di `--help`.

## 5. Una prova controlla l'effetto, non la forma

Niente frasi intere in `toHaveText`, `assert.equal` o `deepEqual`, niente valori di stile, niente
`innerHTML`: basta una parola chiave o un attributo di dato. L'eccezione è il testo che **è** la
promessa: un avviso di sicurezza, una conferma di spesa.

## 6. Una sentinella che legge il sorgente come testo è l'ultima strada

Vale solo per una guardia di sicurezza che non si può provare eseguendo. Cerca un nome, mai una
riga intera. Mai sul testo di documenti, ruoli o pattern (`.md`), mai per vietare una frase
vecchia.

## Cosa vale per quello che c'è già

- Un comportamento cambiato di proposito si porta dietro la sua prova: quella vecchia si aggiorna
  o, se non passa la domanda, si toglie, nello stesso lavoro. Lasciarla rossa è un rilievo.
- Le prove già nel repo che violano questi punti non si tolgono di passaggio: la purga è un lavoro
  a parte. Chi ne modifica una per il suo lavoro la lascia a posto con la regola.
- Le prove di un giro di verifica escono tutte prima della fusione:
  `patterns/le-prove-di-un-giro-stanno-nel-ramo-e-la-cartella-si-svuota.md`.
