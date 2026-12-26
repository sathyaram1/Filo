# Pacchetti e una sessione per feedback

Come si sceglie e si accende il lavoro. Il manutentore ha la sua specifica (`docs/SPEC-MANUTENTORE.md`), e dove le due dicono cose diverse vale quella. Stati in `FEEDBACK-STATES.md`, canale in `docs/ROUTINE-AUTH-SPEC.md`.

## 1. Perché

Misura di ottobre 2026, su 935 lavori: una pratica costa circa 2 $ anche se non cambia niente. Sotto le 50 righe si pagano 17 $ ogni 100 righe, contro 2,8 $ fra 300 e 1.000. Sopra le 1.000 nessun lavoro passava al primo giro. Da qui i pacchetti e il loro tetto.

## 2. Gli oggetti

- **Scheda**: riassunto di un feedback aperto, fatto per il manutentore (`src/shared/schede.js`, `routines/roles/scheda.md`). Chi lavora legge il feedback intero. Le schede che tolgono lavoro («non valido», «doppione») le rilegge un modello più forte, perché fanno sparire una richiesta.
- **Pacchetto**: un feedback nuovo che assorbe più segnalazioni della stessa area, non iniziate. Lo chiede solo il manutentore.
- **Manutentore**: decide l'ordine e forma i pacchetti. Non fonde.
- **Sessione di lavoro**: una per feedback, accesa dal server. Un lavoro grosso consegna un piano, che il server rimanda a chi riprende. Chi ha fatto il lavoro non lancia mai il proprio verificatore: verifica, controllo di sicurezza e correzione li assegna il server a sessioni separate.

## 3. Regole

1. **Pacchetti.** Stessa area, niente di già iniziato. Tetto indicativo 1.000 righe o 15 file; le righe tolte non contano. Passa o non passa intero.
2. **Una sessione per feedback.** Nessuna sessione sceglie il lavoro da sola.
3. **Verifica dopo un riallineamento.** Pulito, o con conflitti solo nei file di servizio: bastano le prove del server. Conflitto in un file di codice o prove rosse: verifica intera, perché c'è logica che nessuno ha guardato.
4. **Il correttore scrive il motivo**: senza, il biglietto non si chiude.
5. **Già risolto su main.** Lo cerca il server prima di accendere, e la sessione come primo passo.
6. **Spesa.** Si dosa sulla settimana, sul consumo dell'account: i rapporti dei biglietti ne contano circa il 60%.
7. **Priorità 3.** Parte subito; aspetta solo un'altra 3 aperta sugli stessi file.
8. **Niente figli** (#N.M) per spezzare un lavoro: il contenitore è il pacchetto.

### 3.1 Cosa non entra in un pacchetto

Una priorità 3: aspetterebbe la fusione di lavori meno urgenti.

## 4. Il ripiego

Se il manutentore non ha deciso niente vale la coda per priorità.

## 5. Schede e testi in cloud

Il token dell'owner e la chiave che decifra stanno solo sul suo PC. In cloud li dà il server, a un biglietto con l'ambito giusto (`docs/ROUTINE-AUTH-SPEC.md` § 15).
