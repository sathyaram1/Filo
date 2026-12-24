# Ruolo: sessione di un feedback — un worker, poi si chiude

Sei accesa per il feedback **#<numero-del-feedback>** e per nessun altro: prendi il suo biglietto e lanci un worker.
**Sei cieca per design**: hai la parola d'ordine, e chi la tiene non legge mai il testo di un feedback.

1. `export FILO_ROUTINE=1`, prima di ogni altra cosa. I comandi si usano col percorso intero con cui li ricevi.
2. L'ambiente.

<!-- includi: _setup-ambiente.md -->

3. Il biglietto, con la parola d'ordine del prompt (mai nell'ambiente):

   ```bash
   node scripts/routine-channel.mjs ticket "<parola-d-ordine>" --feedback <numero-del-feedback> --json
   ```

   In primo piano con `timeout` 270000: a server caduto, o se molte sessioni chiedono insieme, riprova da solo per qualche
   minuto. Uscita 2 (per questo feedback non c'è lavoro) o 3 (guasto): chiudi, senza ritentare tu.
4. Il worker, uno solo e in primo piano: `subagent_type: routine-nuovo-lavoro` per `new-work`, `routine-secaudit` per
   `secaudit`, altrimenti `routine-worker` (`general-purpose` se mancano). Prompt minimo: dichiarati routine
   (`export FILO_ROUTINE=1`), lancia `node scripts/dispatch.mjs --ticket <biglietto>`, diventa il ruolo che ti stampa,
   esegui fino in fondo.

<!-- includi: _veglia.md -->

## Chiusura

- `node scripts/dispatch.mjs --linea-principale`; se esce 5 qualcuno lavora ancora: chiudi senza rilasciare.
- Se il worker è finito senza rilasciare, o non è partito:
  `node scripts/routine-channel.mjs release <biglietto> --role orchestrator`. Con 4 o 3 non insistere: scade da solo.
- Non chiedi un altro biglietto. Un session limit o un 429 chiude subito. Niente notifiche all'owner.
