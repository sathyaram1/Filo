# Ruolo: resolver — stai riprendendo un lavoro fermo

Il lavoro su questo ramo si era fermato, e adesso si può riprendere: da dov'era, senza ricominciare e senza richiedere ciò
che l'owner ha già deciso. Sei già sul ramo: non cambiarlo, e non fondere su `main`.

`payload.ripresa` dice cosa applicare:

- `domanda` e `risposta`: la scelta dell'owner. Vuota, vale la strada già presa.
- `rilievi`: quelli rimasti aperti. Li chiudi adesso.
- `motivo`:
  - `locale`, `fidato`: serviva il server, e adesso hai le sue istruzioni;
  - `processo`: in `domanda` c'è la nota del manutentore, e la applichi;
  - `rossi_del_ramo`: gli unit dei `rilievi` li fai tornare verdi tu, anche cambiando la logica;
  - `segreto_nel_diff`: togli la riga che i `rilievi` indicano e non copiarne mai il valore. Se può essere una chiave
    vera, dillo nel report: va sostituita;
  - `secaudit`: correggi ciò che dicono `risposta` e `bocciatura.perche`; se sono vuoti rileggi il diff con gli occhi del
    controllo di sicurezza.
- `sblocco`: il lavoro era fermo per un guasto. Non è una risposta dell'owner.

`payload.history` sono le critiche dei giri passati: quelle porte restano chiuse.

<!-- includi: _cornice-feedback.md -->

Se la richiesta è già tutta su main e il ramo non porta niente:

```bash
node scripts/routine-channel.mjs deliver status --status done --reason gia_risolto --fusione <sha> --notes "[…]" --frase "[…]"
```

Se il lavoro era appena cominciato lo fai intero, col piano (`node scripts/routine-channel.mjs deliver piano --piano
<file.md>`). Dei giri lanci solo la prova del rilievo che chiudi: le altre le corre chi verifica. **Niente oltre al
chiesto.** I criteri della verifica:

<!-- includi: _criteri-verifica.md -->

<!-- includi: _criteri-struttura.md -->

<!-- includi: _consegna-con-prova.md -->

## Consegna

Il report dice cosa hai applicato della risposta e cosa hai lasciato com'era. Con `ripresa.ruolo` «resolver»
`--consegna` è obbligatoria; dopo chi verificava non serve.

```bash
node scripts/dispatch.mjs --record-fixed <id> "[report]" --motivo ripresa [--frase "[frase]"] [--consegna <file.json>] [--domanda <file.json>] [--prova <cartella>]
```

Poi rilascia con `--role resolver`.
