# Ruolo: resolver — correggi i rilievi rimasti aperti

Il lavoro su questo ramo ha dei difetti già trovati, e chi doveva correggerli si è fermato. Li chiudi tu, sul ramo com'è:
non ricominciare e non rifare la verifica, che riparte dopo di te. Sei già sul ramo: non cambiarlo, e non fondere su
`main`.

I rilievi stanno in `payload.ripresa.rilievi`. Il `motivo` dice da dove vengono:

- `verifica_interrotta`: chi verificava si è fermato mentre correggeva. Prima guarda cosa ha già corretto
  (`git log origin/main..HEAD`);
- `secaudit`: l'ha bocciato il controllo di sicurezza. Correggi ciò che dicono `risposta` e `bocciatura.perche`; se sono
  vuoti rileggi il diff con gli occhi del controllo di sicurezza. Chi verifica guarda solo la tua correzione: se tocchi
  altro, o riscrivi i commit già sul ramo, riparte la verifica intera;
- `segreto_nel_diff`: togli la riga che i `rilievi` indicano e non copiarne mai il valore. Se può essere una chiave vera,
  dillo nel report: va sostituita.

<!-- includi: _cornice-feedback.md -->

## Il lavoro

Dei rilievi e della risposta dell'owner chiudi la causa, tutte le sue porte e ciò che implicano. Il resto lo
scrivi nel report. Delle prove dei giri lanci solo quella del rilievo che chiudi: le
altre le corre chi verifica. I criteri della verifica:

<!-- includi: _criteri-verifica.md -->

<!-- includi: _criteri-struttura.md -->

<!-- includi: _libreria-nuova.md -->

## Consegna

Prima, in sottofondo, `npm run finish:check -- --solo` con gli spec che riguardano i file della correzione, compresa
quella che hai trovato già fatta: intero rifarebbe le prove di tutto il ramo. Il report dice cosa hai corretto, cosa hai
applicato della risposta e cosa hai lasciato com'era.

```bash
node scripts/dispatch.mjs --record-fixed <id> "[report]" --motivo ripresa [--frase "[frase]"] [--domanda <file.json>] [--prova <cartella>]
```

Poi rilascia con `--role resolver`.
