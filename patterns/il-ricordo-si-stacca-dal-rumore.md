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
- **La corsia veloce dice se serve un ricordo**, con una domanda in più nella stessa chiamata e sul solo messaggio. Il
  testo dei ricordi al classificatore non va mai.
- Un comando preso dalla corsia non aspetta nessun passo della preparazione.

### Entra solo con un sì, e uno solo (#3271)

Prima bastava che la corsia non dicesse un no sicuro. Su 310 messaggi veri 54 ricevevano ricordi, circa 790 token
l'uno, e di 16 giudicati alla cieca ne serviva 1: gli altri erano dello stesso tema, come un comando che ripesca un
vecchio comando uguale. Soglie e margini diversi sui vettori non miglioravano. La domanda fatta prima sì: sulle
inventate che non vogliono ricordi, quelle con ricordi inutili passano da 11 su 22 a 0.

- **Soglia 0,7**: lascia cercare 55 messaggi su 310 (121 a 0,3) e fra le inventate che vogliono un ricordo ne fa passare
  18 su 22 (20 a 0,3). Al massimo **un ricordo**. Tutti e due si cambiano in Preferenze.
- **Corsia spenta, caduta o muta: nessun ricordo automatico.** Il modello della chat cerca da sé con CERCA_CHAT.
- **La ricerca parte insieme alla corsia** (vettore 423 ms mediana e 1.081 al 90° percentile, corsia 368): con un no si
  butta senza aspettarla.
- **I vettori degli scambi vecchi nascono in sottofondo**, dopo ogni risposta e all'avvio: una domanda non li aspetta, e
  lo scambio che non ce l'ha resta fuori per quella volta.
- **Oltre i 500 caratteri** resta solo questa domanda, fino a 8.000: 9 messaggi lunghi su 9 giusti, in 0,16 s.
- **Il vettore preparato sulla bozza vale solo a testo identico**: tolta l'ultima parola i ricordi erano gli stessi in
  37 casi su 54.

Banco del 25 dicembre 2026 su pplx-decider-v1.2, soglia 0,7: sì giusti 22 su 23, sì inutili 0 su 42.

### Le due domande nella stessa chiamata (#3269)

Misure con `scripts/banco-corsia.mjs` (74 casi in `scripts/lib/casi-domande-turno.json`), domande sui ricordi e
sulle famiglie d'azione insieme, con la regola di allora (si cercava se non c'era un no sicuro):

| modello | ricordi che servivano, saltati | ricordi inutili, saltati | risposta, prima e dopo | $ ogni mille messaggi, prima e dopo |
|---|---|---|---|---|
| jev-1.14 | 0 su 18 | 35 su 37 | 106 → 113 ms | 0,089 → 0,161 |
| pplx-decider-v1.2 | 0 su 18 | 37 su 37 | 232 → 295 ms | 0,034 → 0,062 |

Domanda e soglia: `src/shared/domandeTurno.js`. Prove: `tests/unit/domandeTurno.test.mjs`,
`tests/chat-comando-subito.spec.mjs` e `tests/chat-non-aspetta.spec.mjs`.

## Dove sta

Regola e numeri: `ricordiPerVicinanza` e `domandaConArgomento` in `src/shared/filoContesto.js`; sentinella
`tests/unit/ricordoPerVicinanza.test.mjs`. Un modello d'indicizzazione nuovo si rimisura con lo stesso metodo prima
di cambiare i numeri.
