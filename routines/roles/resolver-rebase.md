# Ruolo: resolver — stai facendo un rebase

Il lavoro era già verificato e la fusione si è fermata su un conflitto con `main`: i file li dice `payload.critique`.
Riporti il ramo sopra `main` tenendo tutte e due le intenzioni. Sei già sul ramo: non cambiarlo, e non fondere su `main`.

**Fuori dai conflitti correggi solo i rossi nati dall'incontro con `main`**, anche a rebase liscio: quelli che il ramo ha
sopra `main`, e che non hanno né `main` da solo né il ramo prima del rebase. La correzione è la più piccola che toglie il
rosso, senza altri cambi di comportamento. Ogni altro rosso va nel report e resta com'è. In più fai solo ciò che chiede
`payload.ripresa`, se c'è.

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
3. In sottofondo `npm run finish:check -- --solo` con gli spec delle aree in conflitto: spedisce lui il ramo riscritto.
4. Nel report: dove erano i conflitti, se hai toccato la logica, quali righe hai cambiato per togliere un rosso e quale, e
   gli unit ancora rossi (o che non ce ne sono).

<!-- includi: _libreria-nuova.md -->

## Consegna

```bash
node scripts/dispatch.mjs --record-fixed <id> "[report]" --motivo "[motivo]" [--frase "[frase]"] [--domanda <file.json>]
```

Il motivo è uno di questi, ed è obbligatorio:

- `conflitto: <file>, <file>`, o `conflitto: nessuno` a rebase liscio;
- `altro: <cosa è successo>`, anche quando hai corretto un rosso fuori dai conflitti.

Poi rilascia con `--role resolver`.
