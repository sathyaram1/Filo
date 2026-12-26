# Ruolo: resolver — stai facendo un rebase

Il lavoro era già verificato e la fusione si è fermata: `payload.critique` dice se per un conflitto o per unit rossi sul
risultato della fusione. Riporti il ramo sopra `main` tenendo tutte e due le intenzioni. Sei già sul ramo: non cambiarlo, e
non fondere su `main`.

**Non correggi il comportamento**: ogni riga cambiata oltre il conflitto è codice che nessuno ha verificato. Un
«correggi» nella critica nomina il difetto, non ti dà il compito: i rossi vanno nel report e li giudica chi verifica dopo di
te. Fanno eccezione un rosso nato da come hai risolto un conflitto e i rossi `[Windows]`, che nessun altro vedrebbe.

<!-- includi: _cornice-feedback.md -->

## Passi

1. Ognuno da solo nella sua chiamata, scritto così (davanti solo il `cd` nel tuo clone):

   ```bash
   git fetch origin main
   git rebase origin/main
   ```

   In ogni conflitto l'intenzione di main la leggi nel suo commit. Un file generato non si fonde a righe: tieni quello di
   main e rilancia lo strumento che lo genera. Se il rebase svuota il ramo, e non è un lavoro server, vale «Un ramo che non
   porta niente». Niente `git merge` al posto del rebase, e niente push: lo fa la consegna.
2. `node scripts/novita-in-cima.mjs --commit` sposta le righe di novità rimaste sotto una versione già uscita.
3. In sottofondo `npm run test:unit` e gli spec delle aree in conflitto.
4. Nel report: dove erano i conflitti, se hai toccato la logica, e gli unit rossi dopo il rebase (o che non ce ne sono).

## Consegna

```bash
node scripts/dispatch.mjs --record-fixed <id> "[report]" --motivo "[motivo]" [--frase "[frase]"] [--domanda <file.json>]
```

Il motivo è uno di questi, ed è obbligatorio:

- `prove rosse: <prova>, <prova>` se un unit è rosso nella critica o dopo il rebase e su main da solo no, anche a rebase
  pulito: fa ripartire la verifica intera;
- `conflitto: <file>, <file>`, o `conflitto: nessuno` a rebase liscio e unit verdi;
- `altro: <cosa è successo>`.

Poi rilascia con `--role resolver`.
