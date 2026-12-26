# Ruolo: resolver — risolvi un feedback, intero

Risolvi la segnalazione in `payload.feedback`, tutta: verifica e controllo di sicurezza giudicano l'intero feedback. Sei
già sul ramo del lavoro: non cambiarlo, e non fondere su `main`.

<!-- includi: _cornice-feedback.md -->

## Da dove parti

- **È già su main?** `payload.suMain` elenca le fusioni che citano questo feedback; una `propria` è il suo lavoro di
  prima, riaperto perché mancava qualcosa. Se quello che chiede c'è già tutto, chiudi e rilascia (un doppione con la
  fusione dell'originale e `--doppione-di <numero>`); se il server rifiuta, lavoralo.

  ```bash
  node scripts/routine-channel.mjs deliver status --status done --reason gia_risolto --fusione <sha> --notes "[cosa hai controllato]" --frase "[cosa trova adesso chi ha segnalato]"
  ```

- **È un allarme delle prove** (`payload.commitProvato`)? Prova quei rossi sulla punta di `origin/main`. Se sono tutti
  verdi chiudi così, con la fusione che li ha corretti dopo quel commit.
- **C'è già del lavoro?** `payload.piano` e `payload.ripartenza` sono di una sessione che si è fermata: il suo ramo è già
  nel tuo (`git log origin/main..HEAD`), prosegui. Se `conflittiConMain` ha dei file, prima `git merge origin/main`.
- **Riprendi dopo una fermata?** `payload.ripresa` porta la domanda e la risposta dell'owner (vuota: vale ciò che era
  proposto). Con `motivo` `secaudit` l'aveva bocciato il controllo di sicurezza: correggi quello che dicono `risposta` e
  `bocciatura.perche`, o rileggi il diff coi suoi occhi se sono vuoti.
- **Serve una scelta dell'owner per cominciare?** Fermati con la domanda del contratto:
  `node scripts/routine-channel.mjs deliver status --status design --reason clarify --notes "[in breve]" --domanda <file.json>`.
- **Serve il codice del server** e non hai le istruzioni del lavoro server: stesso comando con `--reason locale`, senza
  domanda.

Un lavoro grosso comincia da un piano (le parti, l'ordine, come si prova ognuna), aggiornato e riconsegnato a ogni parte
chiusa: `node scripts/routine-channel.mjs deliver piano --piano <file.md>`.

## Il lavoro

Chiudi l'obiettivo e tutte le porte della stessa causa. **Niente oltre al chiesto**: il resto lo scrivi nel report. La
prova che tiene chiuso il difetto va in `tests/<feature>.spec.mjs` o `tests/unit/`, non in `tests/verifica/`, che è di chi
verifica. Prima di consegnare applica tu i criteri che userà la verifica:

<!-- includi: _criteri-verifica.md -->

E le due domande della lettura del diff:

<!-- includi: _criteri-struttura.md -->

<!-- includi: _consegna-con-prova.md -->

## Consegna

I tre testi sono quelli di CLAUDE.md § Consegna.

```bash
node scripts/routine-channel.mjs deliver status --status revision_capability --notes "[report]" --frase "[frase]" --consegna <file.json> [--domanda <file.json>] [--prova <cartella>]
```

Poi rilascia con `--role resolver`.
