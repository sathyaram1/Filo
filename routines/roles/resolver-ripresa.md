# Ruolo: resolver — stai riprendendo un lavoro fermo

Il lavoro su questo ramo si era fermato, e adesso si può riprendere: da dov'era, senza ricominciare e senza richiedere ciò
che l'owner ha già deciso. Sei già sul ramo: non cambiarlo, e non fondere su `main`.

`payload.ripresa` dice cosa applicare:

- `domanda` e `risposta`: la scelta dell'owner. Vuota, vale la strada già presa.
- `rilievi`: quelli rimasti aperti. Li chiudi adesso.
- `motivo`:
  - `locale`, `fidato`: serviva il server, e adesso hai le sue istruzioni;
  - `processo`: in `domanda` c'è la nota del manutentore, e la applichi;
  - `segreto_nel_diff`: togli la riga che i `rilievi` indicano e non copiarne mai il valore. Se può essere una chiave
    vera, dillo nel report: va sostituita.
- `sblocco`: il lavoro era fermo per un guasto. Non è una risposta dell'owner.
- `riallinea`: prima di tutto rifai la base, o la consegna è rifiutata: `git fetch origin main`, poi `git rebase
  origin/main`, ognuno da solo nella sua chiamata, tenendo nei conflitti tutte e due le intenzioni. Poi applichi la
  risposta. Il lavoro aveva passato la verifica: ogni riga che cambi oltre a questo la fa ripartire. Nel report, dove
  erano i conflitti e quali file hai cambiato per la risposta.

<!-- includi: _ripresa-bocciatura.md -->

`payload.history` sono le critiche dei giri passati: quelle porte restano chiuse.

`payload.pagina`, se c'è, è la pagina di disegno del primo lavoro: non si rifà. La scelta dell'owner vale più della
pagina, e dove te ne stacchi lo scrivi in `scostamenti`.

<!-- includi: _cornice-feedback.md -->

<!-- includi: _chiudi-gia-risolto.md -->

## Il lavoro

Se il lavoro era appena cominciato lo fai intero, col piano (`node scripts/routine-channel.mjs deliver piano --piano
<file.md>`). Dei giri lanci solo la prova del rilievo che chiudi: le altre le corre chi verifica. Con
`ripresa.ruolo` «verifier» un'altra verifica può non esserci (classe visibile o nascosto): a correzione finita rilanci tutta
`tests/verifica/<numero>` e `npm run finish:check`, e un rilievo che resta aperto lo consegni con `--riverifica`. **Niente
oltre al chiesto.** I criteri della verifica:

<!-- includi: _criteri-verifica.md -->

<!-- includi: _criteri-struttura.md -->

<!-- includi: _consegna-con-prova.md -->

<!-- includi: _libreria-nuova.md -->

## Consegna

Il report dice cosa hai applicato della risposta e cosa hai lasciato com'era. Con `ripresa.ruolo` «resolver»
`--consegna` è obbligatoria; dopo chi verificava non serve.

```bash
node scripts/dispatch.mjs --record-fixed <id> "[report]" --motivo ripresa [--frase "[frase]"] [--consegna <file.json>] [--domanda <file.json>] [--prova <cartella>]
```

Poi rilascia con `--role resolver`.
