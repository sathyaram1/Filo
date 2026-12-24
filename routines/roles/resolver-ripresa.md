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
- `unisciMain`, se c'è: il ramo è molto indietro e il server non è riuscito a fonderci main. Lo unisci tu, prima di
  toccare altro, come dice il campo. `conflittiConMain` elenca i file in conflitto; vuoto vuol dire che il server non li
  ha potuti leggere. Se non ci riesci dichiaralo nel rilascio, `--guasto "guasto: ramo vecchio: <quali file, e perché>"`:
  il lavoro si ferma e lo guarda il manutentore.

<!-- includi: _ripresa-bocciatura.md -->

`payload.history` sono le critiche dei giri passati: quelle porte restano chiuse.

`payload.pagina`, se c'è, è la pagina di disegno del primo lavoro: non si rifà. La scelta dell'owner vale più della
pagina, e dove te ne stacchi lo scrivi in `scostamenti`.

<!-- includi: _cornice-feedback.md -->

<!-- includi: _chiudi-gia-risolto.md -->

## Il lavoro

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
