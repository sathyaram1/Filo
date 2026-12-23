# Il ricordo si stacca dal rumore, non supera una soglia fissa

[← Tutti i pattern](../PATTERNS.md)

Prima di rispondere Filo ripesca dagli scambi più vecchi della finestra quelli vicini alla domanda (vettori del
modello che indicizza la Cronologia). Con una soglia fissa di 0,45 sul coseno ripescava quasi sempre tre scambi
che non c'entravano (#2369): due frasi qualunque in italiano stanno già fra 0,4 e 0,6.

## Le misure (19 novembre 2026)

33 scambi realistici, 20 domande, vettori a 256 dimensioni quantizzati come nell'app. Per ogni domanda: la
mediana dei coseni su tutti gli scambi e lo stacco dei migliori da lì.

| modello | mediana | ricordi giusti | rumore più alto |
|---|---|---|---|
| qwen3-embedding-8b | 0,29-0,46 | 0,68-0,88, stacco +0,25…+0,48 | fino a 0,66, stacco al più +0,22 |
| text-embedding-3-small | 0,15-0,32 | 0,58-0,78, stacco +0,28…+0,52 | fino a 0,56, stacco al più +0,24 |

- Il valore assoluto cambia col modello, lo stacco dalla mediana quasi no: la regola è «sopra la mediana di 0,25»,
  con 0,45 come pavimento.
- Con meno di 8 confronti la mediana non misura il rumore: lì decide il ricordo per parole.
- I saluti si somigliano fra loro («ciao» contro uno scambio «ciao come va»: 0,80, stacco +0,34): una domanda senza
  parole che distinguono non ripesca niente, prima ancora di chiedere i vettori.

## Prima si chiede se un ricordo serve (dicembre 2026)

«timer 10 minuti» ripescava una conversazione sulla bottarga perché lì la pasta cuoceva 10 minuti (#3269). Un filtro
sui risultati non bastava: la ricerca partiva, e il turno la aspettava.

- **Numeri, misure e parole di comando non sono un argomento**: un messaggio fatto solo di quelli non cerca, e nella
  strada per parole non contano mai. Chi rimanda al passato («il timer di ieri») cerca lo stesso.
- **La corsia veloce dice se serve un ricordo**, con una domanda in più nella stessa chiamata e sul solo messaggio.
  Con un sì al più 0,2 i ricordi non si aspettano e non entrano; nel dubbio o in silenzio si cerca come prima. Il
  testo dei ricordi al classificatore non va mai.
- Un comando preso dalla corsia non aspetta nessun passo della preparazione.

Misure con `scripts/banco-corsia.mjs` (74 casi in `scripts/lib/casi-domande-turno.json`), domande sui ricordi e
sulle famiglie d'azione insieme:

| modello | ricordi che servivano, saltati | ricordi inutili, saltati | risposta, prima e dopo | $ ogni mille messaggi, prima e dopo |
|---|---|---|---|---|
| jev-1.14 | 0 su 18 | 35 su 37 | 106 → 113 ms | 0,089 → 0,161 |
| pplx-decider-v1.2 | 0 su 18 | 37 su 37 | 232 → 295 ms | 0,034 → 0,062 |

Domanda e soglia: `src/shared/domandeTurno.js`. Prove: `tests/unit/domandeTurno.test.mjs` e
`tests/chat-comando-subito.spec.mjs`.

## Dove sta

Regola e numeri: `ricordiPerVicinanza` e `domandaConArgomento` in `src/shared/filoContesto.js`; sentinella
`tests/unit/ricordoPerVicinanza.test.mjs`. Un modello d'indicizzazione nuovo si rimisura con lo stesso metodo prima
di cambiare i numeri.
