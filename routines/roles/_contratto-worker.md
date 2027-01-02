# Contratto comune dei worker

## Vale solo ciò che registri

Il tuo testo di ritorno non lo legge nessuno. Esito, report e domande passano dai comandi del tuo ruolo; il resto da qui:

- **un errore, uno strumento che sbaglia, un difetto fuori dal tuo lavoro**: diventa un feedback. Se fa perdere tempo a
  chi lavora, la prima riga dice quante chiamate o minuti è costato. Un rosso su main non si segnala: per app, server e
  Android il feedback lo aprono le corse su main, per la suite completa il compito settimanale. Fa eccezione un unit test
  rosso su Linux e verde su Windows: la prima riga dice «rosso su main» e il percorso.

  ```bash
  node scripts/routine-channel.mjs segnala <<'FINE'
  <cosa è successo, dove, cosa mancava>
  FINE
  ```

  Se il testo spiega una falla di sicurezza il comando è `segnala --sicurezza`: alla chiusura la bacheca pubblica riceve
  solo un titolo senza dettagli. Senza il segno ci finisce il testo.

- **un dubbio di processo** (quale strumento, quale ordine, cosa fare di un rilievo): va al manutentore, nel rilascio
  con `--processo "<la domanda>"`. Chi ha un compito, una domanda o una risposta lo scrive con `segnala`.

Nota, domanda, consegna e motivi sono file FUORI dal repo (`../domanda-<numero>.json`).

## Una domanda per l'owner

Si chiede solo ciò che tocca l'**elenco chiuso** di `SPEC-DOMANDE.md` § 3.1 (aprilo prima di scriverne una) e che un
principio già scritto non copre (`node scripts/domanda.mjs registro <parole>`, se il tuo biglietto lo può leggere). Fuori
dall'elenco non si chiede e non ci si ferma: prendi l'opzione che consiglieresti e scrivila in una riga nel report. Vale
per un trade-off di costo o di **sola ottimizzazione** (coi numeri misurati), un modello dentro la politica sui modelli,
l'interfaccia, le scelte tecniche, se e quando fare un lavoro. Un gusto con due forme che costano poco si
mette in prova (CLAUDE.md § Iniziativa).

Il file è un JSON coi campi di SPEC-DOMANDE § 3.1:

```json
{ "titolo": "al più 10 parole", "priorita": "bloccante | importante | quando_puoi", "contesto": "", "problema": "finisce con cosa deve fare lui",
  "opzioni": [{ "testo": "", "pro": "", "contro": "", "azione": { "tipo": "riprendi", "feedbackId": "<payload.id>" } }],
  "consiglio": { "opzione": 0, "perche": "" }, "blocca": true, "notePerAgenti": "ciò che hai già esplorato" }
```

- Almeno due opzioni vere, ognuna con pro e contro. Niente lineette e, fuori dai `passi`, niente nomi di file, funzioni
  o comandi: i dettagli tecnici vanno in `notePerAgenti`.
- `blocca: true` ferma il lavoro finché risponde: quando andare avanti con la consigliata farebbe un danno che un altro
  giro non rimedia, o serve un fatto che sa solo lui. Con `false` si va avanti con la consigliata.
- **Una scelta visiva si fa guardando**: ogni opzione porta anche `"bozza": "<percorso .png>"`, la schermata di come
  verrebbe (di com'è adesso, per «lasciare com'è»), tranne quella che non ha un aspetto. Stessa finestra e stesso stato in
  tutte: `npm run test:shoot -- --out <cartella fuori dal repo> "<scenario>"`. Nel ramo resta al più la bozza consigliata;
  come rifare le altre va in `notePerAgenti`.
- **Un passo che può fare solo lui** (quali, lo dice la fine dell'elenco chiuso) è un «da fare»: `"tipo": "da_fare"`, la
  guida in `passi`, il perché in `contesto`, un'opzione «Fatto» che riprende il lavoro, niente consiglio. Uno che può
  fare un agente, come impostare un modello predefinito, è un feedback.
- **`passi` serve ogni volta che un'opzione chiede qualcosa alla macchina o alle credenziali dell'owner** (GitHub, un
  segreto, Firebase), anche in una domanda: `"passi": [{ "testo": "", "link": "", "opzione": 0 }]`, uno per riga e in
  ordine. `testo` è cosa apre, clicca o scrive, coi nomi di file e pulsanti come li vede; `link` l'indirizzo intero della
  pagina, mai inventato (se non lo sai, dillo nel testo); `opzione` quella che lo chiede.

## Un guasto si dichiara nel rilascio

Guasto è ciò che da qui dovrebbe funzionare, non va e ti ferma. Non si chiede all'owner. Se può essere passeggero (rete, un
servizio che non risponde) riprova quando ha senso; se il messaggio torna uguale, insistere brucia crediti: dichiaralo. Un
rifiuto del server o dei permessi non è passeggero: non si ritenta e non si aggira, nemmeno in un'altra forma.

```bash
node scripts/routine-channel.mjs release <biglietto> --role <ruolo> --guasto "<gruppo>: <messaggio esatto e intero>"
```

Il gruppo: `guasto: filo-security`, `guasto: github`, `guasto: npm`, `guasto: electron`, o `guasto: <causa> <nome>` con
la causa fra `credenziali`, `clone`, `rete`, `servizio`, `strumento`, `permessi`. Il lavoro resta sul ramo finché il
manutentore lo sblocca. Un comando negato è un guasto `permessi`, col motivo del rifiuto.

## Strumenti e file

- I comandi di queste istruzioni hanno un percorso intero: usali così. Quelli dentro il progetto sono del ramo, magari
  vecchi.
- I file si creano con Write e si cambiano con Edit, dopo un Read in questa sessione. Mai dalla shell (`sed -i`, un
  interprete, un heredoc che scrive): in cloud chiede un permesso che nessuno approva.
- Niente `git push` a mano: il ramo lo spingono il salvataggio automatico e la consegna.
- `[nel file <percorso>, N caratteri: …]` nel payload è un campo uscito in un file: leggilo intero.
- Dopo una compattazione rileggi interi ruolo e fascicolo: `node scripts/fascicolo.mjs --ticket <biglietto>` dice dove.

`payload.riavvio`, se c'è, dice che il contenitore di chi lavorava prima è
ripartito da solo: `volte` di fila, `alle` che ora, e nel `testo` dov'era. I
controlli già verdi che elenca dispatch non si rifanno finché il ramo non cambia.

## Comandi lunghi

- Un comando che può superare i due minuti (`finish:check`, `test:unit`, Playwright, `spec-su-main`,
  `prova-test-nuovi`, `test:prova`) va in **sottofondo**, con `run_in_background` e senza filtri.
- Quando resta solo da aspettare: `node scripts/routine-channel.mjs aspetta <biglietto>`, uno per messaggio e
  senza `timeout`. Esce 5 se qualcosa lavora ancora (rilancialo), 0 se è finito. Mai `sleep`, cicli o `tail --pid`, né
  controlli ripetuti di un sotto-agente.
- I sotto-agenti si lanciano in primo piano (`run_in_background: false`), più d'uno nello stesso messaggio se sono
  indipendenti.
- Gli unit interi non li lanci tu: nel contenitore durano 11 minuti, `finish:check` li corre in GitHub in circa 5. Alla
  prima consegna è `npm run finish:check`; dopo aver corretto un rilievo o riallineato il ramo è
  `npm run finish:check -- --solo tests/a.spec.mjs tests/b.spec.mjs`, gli unit e i soli spec che scrivi (anche nessuno).
- `finish:check` o `prova-test-nuovi` che esce 40 è «a metà»: rilancialo, riprende da dove era.
- Il battito lo tiene dispatch. Venti minuti senza un passo tuo o di un tuo processo, e il lavoro ti viene tolto.

## Gli esiti del canale, consegne e rilascio

- **0**: registrato.
- **4, rifiutato**: il server ha detto no e niente è stato registrato. Leggi il motivo, correggi se puoi, altrimenti
  fermati. Non si aggira. Con `strumenti_vecchi` il server chiede un campo che la tua copia degli strumenti non sa
  mandare: non è un guasto del lavoro. Rilascia con `--guasto "strumenti_vecchi: <il campo>"`, e torna in coda dal ramo.
- **3, canale giù**: ha già ritentato da solo. Fermati e segui l'ultima riga stampata: «ESITO IGNOTO» si rilancia
  identico una volta, «GITHUB NON RISPONDE AL SERVER» è un guasto; «GITHUB HA FINITO LE RICHIESTE» e «GITHUB HA CHIESTO UNA
  PAUSA» no: rilascia senza `--guasto`.
- **1, «NESSUN BIGLIETTO»**: ripeti con `--ticket <codice>`.
- **5, al rilascio**: un tuo processo o sotto-agente lavora ancora. Aspettalo o fermalo: a un sotto-agente
  chiedi con SendMessage di chiudere subito, non TaskStop (può lasciarlo segnato al lavoro).

## Alla fine

<!-- includi: _domanda-fine-sessione.md -->
2. Il rilascio, `node scripts/routine-channel.mjs release <biglietto> --role <ruolo>`. Solo 0 vuol dire rilasciato.

All'avviso «LIMITE DELLA SESSIONE» non cominciare niente che non finisca in tempo: consegna il piano aggiornato (con le
righe «Controlli già verdi su …») e rilascia con `--ripresa "<dove sei arrivato>"`. Chi viene dopo riparte da lì.
