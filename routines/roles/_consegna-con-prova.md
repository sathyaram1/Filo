## La consegna porta la prova accanto

`--consegna <file.json>` (la controlla `src/shared/consegna.js`, e il rifiuto dice quale riga manca):

```json
{ "criteri": [{ "criterio": 1, "esito": "fatto", "prova": "tests/x.spec.mjs, caso «salva col titolo vuoto»" },
              { "criterio": 5, "esito": "non si applica", "motivo": "nessun elemento grafico toccato" }],
  "elementi": [{ "elemento": "Bottone Riprova", "perche": "senza, l'errore non ha uscita", "clic": "rifà la chiamata",
                 "destro": "menu della riga", "trascina": "non serve: è un'azione", "hover": "«Riprova»" }],
  "classe": { "valore": "nascosto", "motivo": "cambia cosa si manda al modello, non i dati salvati" } }
```

- `criteri`: una riga per ognuno dei dodici, con una prova che un altro può controllare (un test e il caso, una
  schermata, un comando e cosa ha stampato, un elenco di almeno due voci dopo i due punti o a righe) o il motivo per cui
  non si applica.
  «L'ho guardato», in qualunque parola, non è una prova: la consegna lo rifiuta.
- `elementi`: ogni elemento nuovo dell'interfaccia; se non ce ne sono, `[]` e `"nessunElemento": "<perché>"`.
- `scostamenti`, solo se il lavoro finito non è quello della pagina di disegno: `[{ "cosa": "il «+» sta in alto, non in
  basso", "perche": "…" }]`, una voce per ogni oggetto, gesto o proposta diversa, tolta o aggiunta. Una differenza taciuta
  a chi verifica risulta un difetto.
- `classe`: la conseguenza peggiore di un difetto. `visibile`: lo nota il primo che la usa. `nascosto`: può restare
  sbagliato per giorni o costare soldi, ma si sistema. `irreparabile`: dati salvati, conferme, ciò che esce dalla
  macchina, crediti, aggiornamento, chi può fondere. Il server può solo alzarla.

Prima di consegnare, in sottofondo: `npm run finish:check` e `node scripts/prova-test-nuovi.mjs` (i casi nuovi devono
essere rossi senza il lavoro; quello che non lo è si corregge o si spiega nel criterio 1).
Gli unit interi li corre già lui, in GitHub, in circa 5 minuti: nel contenitore ne durano 11, prima non si lanciano.
`node scripts/mappa-prove.mjs` (pochi secondi) stampa, col tempo previsto, gli spec che `finish:check` lancia e sotto
gli altri che passano dalle righe cambiate, e dice quanti la mappa non ne conosce. Fra gli altri lancia tu quelli del
comportamento che hai cambiato, e aggiorna quelli rimasti indietro.
Una funzione che si prova usandola si dà anche a `npm run test:prova -- --compito "<cosa deve riuscire a fare un
utente>"`; la cartella che lascia va con la consegna, `--prova <cartella>`.
