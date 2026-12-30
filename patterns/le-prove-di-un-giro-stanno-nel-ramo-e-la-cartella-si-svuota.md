# Le prove di un giro stanno nel ramo e la cartella si svuota

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Stanno in `tests/verifica/<numero>/` e le corre chi verifica, una volta per giro:
`npx playwright test tests/verifica/<numero>`, percorso relativo e barre normali. In un lavoro fidato, visibile o nascosto,
dopo la correzione non c'è un'altra verifica: le rilancia chi corregge.

- Quando il lavoro passa, o corretto va al controllo di sicurezza, le toglie la registrazione; prima, quella che conta diventa un caso dello spec dell'area.
- La prova di un rilievo esterno esce col commit della critica, quella di uno messo da parte dopo il verdetto.
- Una prova con un difetto suo si ripara; una sbagliata si contesta, non si tocca.
- Il rosso atteso (`test.fail`) va solo su quella di un rilievo messo da parte che resta.
- Una pulizia non spegne un caso rosso.

**Perché.** Mostrano se una porta chiusa si riapre; accumulate, fermano gli altri.

**Quando.** Si verifica o si corregge. Con le barre di Windows: «No tests found» a cartella piena.
