# Le prove di un giro stanno nel ramo e la cartella si svuota

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Le prove di un giro di verifica stanno in `tests/verifica/<numero>/` e si corrono una volta per giro, da chi
verifica: `npx playwright test tests/verifica/<numero>`, percorso relativo e barre normali.

- La prova di un rilievo esterno esce col commit della critica, quella di uno messo da parte dopo il verdetto.
- Una prova con un difetto suo si ripara; una sbagliata si contesta, non si tocca.
- Il rosso atteso (`test.fail`) va solo sulla prova di un rilievo messo da parte che resta nel ramo.
- Una pulizia non spegne un caso rosso.

**Perché.** Servono a vedere se una porta chiusa si riapre; accumulate, fermano le consegne degli altri.

**Quando.** Si verifica o si corregge. Con le barre di Windows il comando dice «No tests found» a cartella piena.
